// The planning poker page: opens or joins a session, shows the table host.js keeps, and sends this person's vote.
// The host's page also runs the table (story, deck, reveal, vote again, next) by asking host.js, like every page.
// Names and stories are other people's words, so every piece of text goes on the page with textContent.

import { BREAK, DECKS, STORY_MAX, UNSURE, isDeck, type DeckId } from './deck';
import { forget, keep, readKept, serveTool } from './history';
import type { Ask, Mine, Past, Table } from './protocol';

// The tool comes first, before anything waits, so a page loaded unseen for a call registers it in time.
serveTool();

const shared = window.lobby.shared;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;

const ui = {
  net: $('.net'), netText: $('.net-text'), copy: $<HTMLButtonElement>('.copy'), leave: $<HTMLButtonElement>('.leave'),
  start: $('.start'), host: $<HTMLButtonElement>('.host'), join: $<HTMLButtonElement>('.join'), problem: $('.problem'),
  table: $('.table'), storyInput: $<HTMLInputElement>('.story-input'), storyText: $('.story-text'),
  seats: $('.seats'), tally: $('.tally'),
  result: $('.result'), estimate: $('.estimate'), facts: $('.facts'), pick: $('.pick'),
  deck: $<HTMLSelectElement>('.deck'), reveal: $<HTMLButtonElement>('.reveal'), again: $<HTMLButtonElement>('.again'),
  next: $<HTMLButtonElement>('.next'), sit: $<HTMLButtonElement>('.sit'), hand: $('.hand'),
  past: $('.past-list'), empty: $('.empty'), forget: $<HTMLButtonElement>('.forget'),
};

let now: SharedNow | undefined;
let table: Table | null = null;
let mine: Mine = { t: 'mine', round: 0, card: null };
let asking = 0;

for (const [id, d] of Object.entries(DECKS)) ui.deck.append(new Option(d.name, id));

const send = (m: Ask) => shared.send(m as never).then((r) => { if (!r.ok) say(r.reason); return r.ok; }, () => false);
// A refusal goes where the person is looking: under the start buttons, or under the seats in a session.
const say = (text: string) => { (now ? ui.tally : ui.problem).textContent = text; };
const runs = () => now?.role === 'host';
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

// Until host.js answers, ask again every second: the first ask can go before host.js counts this person in.
function askUntilAnswered() {
  clearInterval(asking);
  void send({ t: 'ask' });
  asking = window.setInterval(() => { if (table || !now) { clearInterval(asking); return; } void send({ t: 'ask' }); }, 1000);
}

function onSession(next: SharedNow | undefined) {
  const joined = next !== undefined && now === undefined;
  now = next;
  if (!now) { table = null; mine = { t: 'mine', round: 0, card: null }; }
  if (joined) { ui.problem.textContent = ''; askUntilAnswered(); }
  draw();
}

shared.onChange(onSession);
shared.onMessage((data) => {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return;
  const m = data as Record<string, unknown>;
  if (m.t === 'table' && isDeck(m.deck) && Array.isArray(m.seats) && Array.isArray(m.history)) {
    table = data as unknown as Table;
    // The host's own Lobby keeps the rounds it ran, for the list_estimates tool and for next time.
    if (runs() && table.history.length > 0) void keep(table.history).then(drawPast);
    draw();
  } else if (m.t === 'mine' && typeof m.round === 'number' && (m.card === null || typeof m.card === 'string')) {
    mine = data as unknown as Mine;
    draw();
  }
});

// --- drawing --------------------------------------------------------------------------------------------------

function draw() {
  const inside = now !== undefined;
  ui.start.hidden = inside;
  ui.table.hidden = !inside;
  ui.copy.hidden = !runs();
  ui.leave.hidden = !inside;
  ui.leave.textContent = runs() ? 'End session' : 'Leave';
  ui.net.hidden = !inside;
  if (now) {
    ui.net.classList.toggle('is-down', now.state === 'reconnecting');
    ui.netText.textContent = now.state === 'reconnecting' ? 'Reconnecting' : `${now.people.length} here`;
  }
  if (!inside) { void drawPast(); return; }
  drawTable();
  drawPast();
}

function drawTable() {
  const t = table;
  const host = runs();
  const revealed = t?.phase === 'revealed';
  const me = t?.seats.find((s) => s.p === now?.you);
  const deck: DeckId = t?.deck ?? 'fibonacci';

  // The story: the host types it, everyone else reads it.
  ui.storyInput.hidden = !host;
  ui.storyText.hidden = host;
  if (t && draft !== null && t.story === draft.slice(0, STORY_MAX).trim()) draft = null;
  if (host && t && draft === null && document.activeElement !== ui.storyInput) ui.storyInput.value = t.story;
  ui.storyText.textContent = t?.story || (t ? 'The host hasn’t named the story yet.' : 'Waiting for the table…');
  ui.storyText.classList.toggle('is-blank', !t?.story);

  // The seats: a face-down card once someone voted, the card itself once revealed.
  ui.seats.replaceChildren(...(t?.seats ?? []).map((s) => {
    const li = el('li', 'seat');
    const face = el('span', 'face');
    if (s.watching) { face.classList.add('is-out'); face.textContent = '–'; }
    else if (revealed && s.card) {
      face.classList.add('is-up');
      face.textContent = s.card;
      // The lowest and highest votes stand out, unless most people voted them, so their voters can say why.
      const sum = t?.summary;
      const most = Math.max(0, ...(sum?.tally ?? []).map(([, n]) => n));
      const count = sum?.tally.find(([c]) => c === s.card)?.[1] ?? 0;
      if (sum && sum.low !== sum.high && (s.card === sum.low || s.card === sum.high) && count < most) face.classList.add('is-edge');
    }
    else if (s.voted) face.classList.add('is-down');
    li.classList.toggle('is-me', s.p === now?.you);
    face.setAttribute('aria-hidden', 'true');
    const label = s.watching ? 'sitting out' : revealed ? (s.card ? `voted ${s.card}` : 'did not vote') : s.voted ? 'has voted' : 'thinking';
    li.setAttribute('aria-label', `${s.name}${s.p === now?.you ? ' (you)' : ''}, ${label}`);
    li.append(face, el('span', 'who', s.p === now?.you ? `${s.name} (you)` : s.name));
    return li;
  }));

  const voters = (t?.seats ?? []).filter((s) => !s.watching);
  const voted = voters.filter((s) => s.voted).length;
  ui.tally.hidden = !t || revealed;
  ui.tally.textContent = !t ? '' : revealed ? '' : voters.length === 0 ? 'Nobody is voting.' : voted === voters.length ? 'Everyone has voted.' : `${voted} of ${voters.length} voted.`;

  // The result, once revealed.
  ui.result.hidden = !revealed;
  if (revealed && t?.summary) {
    const s = t.summary;
    const chosen = t.estimate ?? s.suggest;
    ui.estimate.textContent = chosen ?? '–';
    const facts: string[] = [];
    if (s.consensus) facts.push('Everyone agrees.');
    else if (s.low !== null && s.high !== null && s.low !== s.high) facts.push(`Votes run from ${s.low} to ${s.high}.`);
    if (s.average !== null) facts.push(`Average ${s.average}.`);
    if (t.estimate === null && s.suggest !== null && !s.consensus) facts.push('Suggested from the votes.');
    const unsure = s.tally.find(([c]) => c === UNSURE)?.[1] ?? 0;
    const breaks = s.tally.find(([c]) => c === BREAK)?.[1] ?? 0;
    if (unsure) facts.push(`${unsure} unsure.`);
    if (breaks) facts.push(breaks === 1 ? 'Someone wants a break.' : `${breaks} want a break.`);
    if (s.counted === 0) facts.push('No vote gave a size.');
    ui.facts.textContent = facts.join(' ');
    ui.pick.hidden = !host;
    if (host) {
      ui.pick.replaceChildren(el('span', 'c-label', 'Settle on'), ...DECKS[deck].cards.filter((c) => c !== UNSURE && c !== BREAK).map((c) => {
        const b = el('button', 'chip', c);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(c === chosen));
        b.addEventListener('click', () => void send({ t: 'pick', card: c }));
        return b;
      }));
    }
  }

  // The host's controls.
  ui.deck.hidden = !host;
  ui.deck.value = deck;
  ui.reveal.hidden = !host || revealed;
  ui.reveal.disabled = !t || voted === 0;
  ui.again.hidden = !host || !revealed;
  ui.next.hidden = !host;
  ui.next.textContent = revealed ? 'Save and next story' : 'Next story';

  // Sitting out.
  const out = me?.watching === true;
  ui.sit.setAttribute('aria-pressed', String(out));
  ui.sit.textContent = out ? 'Join the vote' : 'Sit this one out';
  ui.sit.disabled = !t;

  // This person's hand: one card held at a time; a second click on it takes the vote back.
  const held = t && mine.round === t.round ? mine.card : null;
  ui.hand.replaceChildren(...DECKS[deck].cards.map((c) => {
    const b = el('button', 'card', c);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(c === held));
    if (c === UNSURE) b.title = 'Not sure';
    if (c === BREAK) { b.title = 'I need a break'; b.setAttribute('aria-label', 'Coffee: I need a break'); }
    b.disabled = !t || revealed || out;
    b.addEventListener('click', () => vote(c === held ? null : c));
    return b;
  }));
  ui.hand.classList.toggle('is-off', !t || revealed || out);
}

async function drawPast() {
  const list: Past[] = now ? table?.history ?? [] : await readKept();
  ui.empty.hidden = list.length > 0;
  ui.forget.hidden = now !== undefined || list.length === 0;
  ui.past.replaceChildren(...list.map((x) => {
    const li = el('li', 'past-item');
    li.append(el('span', 'past-story', x.story || 'Untitled story'), el('b', 'past-estimate', x.estimate ?? '–'));
    const votes = x.votes.map(([c, n]) => (n > 1 ? `${c}×${n}` : c)).join(' ');
    const when = new Date(x.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    li.append(el('small', 'past-votes', now ? votes : `${when} · ${votes}`));
    return li;
  }));
}

// --- actions ----------------------------------------------------------------------------------------------------

function vote(card: string | null) {
  if (!table) return;
  // Shown at once; host.js's answer (mine) confirms or undoes it.
  mine = { t: 'mine', round: table.round, card };
  draw();
  void send({ t: 'vote', round: table.round, card });
}

ui.host.addEventListener('click', async () => {
  ui.problem.textContent = '';
  const r = await shared.open();
  if (!r.ok) say(r.reason);
});
ui.join.addEventListener('click', async () => {
  ui.problem.textContent = '';
  const r = await shared.join();
  if (!r.ok && r.reason !== 'The person did not join.') say(r.reason);
});
ui.copy.addEventListener('click', async () => {
  const r = await shared.copyInvitation();
  ui.copy.textContent = r.ok ? 'Copied' : 'Copy invitation';
  if (!r.ok) say(r.reason);
  window.setTimeout(() => { ui.copy.textContent = 'Copy invitation'; }, 1500);
});
ui.leave.addEventListener('click', () => void shared.leave());

// The story is sent a moment after the host stops typing, on Enter, and when the box loses focus. Until host.js has
// it, the box keeps what was typed: a table that arrives in between doesn't put the old story back.
let typing = 0;
let draft: string | null = null;
function sendStory() {
  clearTimeout(typing);
  if (draft === null) return;
  const text = draft.slice(0, STORY_MAX);
  void send({ t: 'story', text });
}
ui.storyInput.addEventListener('input', () => {
  draft = ui.storyInput.value;
  clearTimeout(typing);
  typing = window.setTimeout(sendStory, 300);
});
ui.storyInput.addEventListener('blur', sendStory);
ui.storyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') ui.storyInput.blur(); });
ui.deck.addEventListener('change', () => { if (isDeck(ui.deck.value)) void send({ t: 'deck', deck: ui.deck.value }); });
ui.reveal.addEventListener('click', () => void send({ t: 'reveal' }));
ui.again.addEventListener('click', () => void send({ t: 'again' }));
ui.next.addEventListener('click', () => { clearTimeout(typing); draft = null; ui.storyInput.value = ''; void send({ t: 'next' }); ui.storyInput.focus(); });
ui.sit.addEventListener('click', () => {
  const me = table?.seats.find((s) => s.p === now?.you);
  void send({ t: 'watch', on: !me?.watching });
});
ui.forget.addEventListener('click', async () => { await forget(); void drawPast(); });

void shared.current().then(onSession, () => onSession(undefined));
