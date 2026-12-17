// The standup page: opens or joins a session, shows the room host.js keeps, shares this person's update, runs the
// voice call, and hands blockers and questions to Handoff notes and Ask-me desk on a click.
// Names, updates and what is raised are other people's words, so every piece of text goes on the page with
// textContent, and reaches another microapp only when this person clicks.

import { forgetPast, keepPast, readPast, serveTool } from './past';
import { SECONDS, UPDATE_MAX, clock, kindName, pastOf, summaryText, type Ask, type Item, type Past, type Room } from './protocol';
import { Voice } from './voice';

// The tool comes first, before anything waits, so a page loaded unseen for a call registers it in time.
serveTool();

const lobby = window.lobby;
const shared = lobby.shared;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const B = HTMLButtonElement;
type Btn = InstanceType<typeof B>;

const ui = {
  net: $('.net'), netText: $('.net-text'), copy: $<Btn>('.copy'), leave: $<Btn>('.leave'),
  start: $('.start'), host: $<Btn>('.host'), join: $<Btn>('.join'), problem: $('.problem'),
  room: $('.room'), label: $('.stage-label'), timer: $('.timer'), speaker: $('.speaker'), said: $('.said'), upnext: $('.upnext'),
  each: $('.each'), seconds: $<HTMLSelectElement>('.seconds'), shuffleLine: $('.shuffle-line'), shuffle: $<HTMLInputElement>('.shuffle'),
  begin: $<Btn>('.begin'), handover: $<Btn>('.handover'), next: $<Btn>('.next'), finish: $<Btn>('.finish'), summary: $<Btn>('.summary'), again: $<Btn>('.again'),
  stageNote: $('.stage-note'), stage: $('.stage'),
  update: $<HTMLTextAreaElement>('.update'), bring: $<Btn>('.bring'), share: $<Btn>('.share'), mineNote: $('.mine-note'),
  raise: $<HTMLFormElement>('.raise'), kind: $<HTMLSelectElement>('.kind'), whom: $<HTMLSelectElement>('.whom'), raiseText: $<HTMLInputElement>('.raise-text'),
  none: $('.none'), things: $('.things'),
  call: $('.call'), callLine: $('.call-line'), talk: $<Btn>('.talk'), mute: $<Btn>('.mute'), hangup: $<Btn>('.hangup'), callNote: $('.call-note'),
  crowd: $('.crowd'), seats: $('.seats'), project: $<HTMLInputElement>('.project'),
  past: $('.past-list'), empty: $('.empty'), forget: $<Btn>('.forget'),
};

let now: SharedNow | undefined;
let room: Room | null = null;
let skew = 0;                 // the host's clock minus this one
let asking = 0;
let unseen = false;           // loaded by Lobby with nobody looking: no voice, nothing asked of the person
let front = false;            // this is the full page the person opened, the one place the call can live
let radioed = '';             // the standup Crew radio was already asked about
const notes = new Map<string, string>();   // what happened to an item this person handed on
const kept = new Set<string>();
let sharedText: string | null = null;   // what host.js holds as this person's update
let joining = false;

for (const s of SECONDS) ui.seconds.append(new Option(s < 120 ? `${s} seconds` : `${s / 60} minutes`, String(s)));
ui.seconds.value = '90';

const send = (m: Ask) => shared.send(m as never).then((r) => { if (!r.ok) say(r.reason); return r.ok; }, () => false);
const say = (text: string) => { (now ? ui.stageNote : ui.problem).textContent = text; };
const runs = () => now?.role === 'host';
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const button = (text: string, cls: string, on: () => void) => {
  const b = el('button', `c-btn ${cls}`, text);
  b.type = 'button';
  b.addEventListener('click', on);
  return b;
};

const voice = new Voice(
  () => now?.you ?? -1,
  (to, d) => { void shared.send({ t: 'rtc', to, d } as never).catch(() => undefined); },
  () => drawCall(),
);
// For tests of the call in a browser.
(window as unknown as { standupVoice: Voice }).standupVoice = voice;

// Until host.js answers, ask again every second: the first ask can go before host.js counts this person in.
function askUntilAnswered() {
  clearInterval(asking);
  void send({ t: 'ask' });
  asking = window.setInterval(() => { if (room || !now) { clearInterval(asking); return; } void send({ t: 'ask' }); }, 1000);
}

function onSession(next: SharedNow | undefined) {
  const joined = next !== undefined && now === undefined;
  now = next;
  if (!now) { room = null; sharedText = null; notes.clear(); if (voice.state.on) voice.leave(); voice.state.problem = ''; }
  if (joined) { ui.problem.textContent = ''; ui.stageNote.textContent = ''; askUntilAnswered(); }
  draw();
}

shared.onChange(onSession);
shared.onMessage((data) => {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return;
  const m = data as Record<string, unknown>;
  if (m.t === 'room' && Array.isArray(m.seats) && Array.isArray(m.order) && Array.isArray(m.items) && typeof m.now === 'number') {
    room = data as unknown as Room;
    skew = room.now - Date.now();
    onRoom(room);
    draw();
  } else if (m.t === 'rtc' && typeof m.from === 'number' && typeof m.d === 'object' && m.d !== null) {
    void voice.signal(m.from, m.d as Record<string, unknown>);
  }
});

function onRoom(r: Room) {
  const me = r.seats.find((s) => s.p === now?.you);
  // The call follows who host.js says is in it. If host.js lost this person's place in it, say it again.
  if (voice.state.on) {
    if (me && (!me.voice || me.quiet !== voice.state.quiet)) void send({ t: 'voice', on: true, quiet: voice.state.quiet });
    voice.setPeers(r.seats.filter((s) => s.voice && s.p !== now?.you).map((s) => s.p));
  } else if (front && me?.voice && !joining) {
    // host.js still counts this person in a call that ended with an earlier page: take them out.
    void send({ t: 'voice', on: false, quiet: false });
  }
  // A finished standup is kept on every Mac that was in it.
  if (r.phase === 'done') void keepPast(pastOf(r)).then(() => { if (!kept.has(r.id)) { kept.add(r.id); void drawPast(); } });
  if (r.phase === 'running' && radioed !== r.id) { radioed = r.id; void askCrewRadio(); }
}

// When the standup starts, each person's Crew radio says whether agents are working in the same place. A missing or
// switched-off Crew radio is skipped without a word.
async function askCrewRadio() {
  try {
    const got = await lobby.tools.call('crew-radio', 'who_is_touching', {}) as { collisions?: unknown } | null;
    const list = Array.isArray(got?.collisions) ? got!.collisions as Record<string, unknown>[] : [];
    const side = (v: unknown) => {
      const x = (v ?? {}) as { person?: unknown; agent?: unknown };
      return [x.person, x.agent].filter((s) => typeof s === 'string' && s).join(' · ') || 'An agent';
    };
    const lines = list.slice(0, 5).map((c) => {
      const [a, b] = Array.isArray(c.between) ? c.between : [];
      const where = Array.isArray(c.where) ? c.where.filter((w) => typeof w === 'string').slice(0, 3).join(', ') : '';
      return `${side(a)} and ${side(b)} are both working in ${where || 'the same place'}.`;
    });
    if (lines.length > 0) void send({ t: 'heads', lines });
  } catch { /* no Crew radio here */ }
}

// --- drawing --------------------------------------------------------------------------------------------------

const leftMs = (r: Room) => (r.startedAt === null ? 0 : r.seconds * 1000 - (Date.now() + skew - r.startedAt));

function draw() {
  const inside = now !== undefined;
  ui.start.hidden = inside;
  ui.room.hidden = !inside;
  ui.crowd.hidden = !inside;
  ui.call.hidden = !inside || unseen;
  ui.copy.hidden = !runs();
  ui.leave.hidden = !inside;
  ui.leave.textContent = runs() ? 'End session' : 'Leave';
  ui.net.hidden = !inside;
  if (now) {
    ui.net.classList.toggle('is-down', now.state === 'reconnecting');
    ui.netText.textContent = now.state === 'reconnecting' ? 'Reconnecting' : `${now.people.length} here`;
  }
  if (!inside) return;
  drawStage();
  drawMine();
  drawRaised();
  drawSeats();
  drawCall();
}

function drawStage() {
  const r = room;
  const host = runs();
  const phase = r?.phase ?? 'gathering';
  const at = r && phase === 'running' ? r.seats.find((s) => s.p === r.order[r.turn]) : undefined;
  const mine = at !== undefined && at.p === now?.you;
  ui.stage.dataset.phase = phase;
  ui.stage.classList.toggle('is-mine', mine);

  for (const b of [ui.each, ui.shuffleLine, ui.begin]) b.hidden = !(host && phase === 'gathering' && r);
  ui.handover.hidden = !mine;
  ui.next.hidden = !(host && phase === 'running' && !mine);
  ui.finish.hidden = !(host && phase === 'running');
  ui.summary.hidden = phase !== 'done';
  ui.again.hidden = !(host && phase === 'done');
  ui.said.hidden = true;
  ui.upnext.textContent = '';

  if (!r) {
    ui.label.textContent = 'Getting ready';
    ui.speaker.textContent = 'Waiting for the room…';
  } else if (phase === 'gathering') {
    const ready = r.seats.filter((s) => s.update).length;
    ui.label.textContent = 'Getting ready';
    ui.speaker.textContent = `${ready} of ${r.seats.length} shared an update`;
    ui.upnext.textContent = host ? 'Start when everyone is here. Each person gets a turn, with their update on screen.' : 'The host starts the standup.';
  } else if (phase === 'running') {
    ui.label.textContent = mine ? 'Your turn' : 'Speaking now';
    ui.speaker.textContent = at?.name ?? '';
    ui.said.hidden = false;
    ui.said.textContent = at?.update || 'No written update.';
    ui.said.classList.toggle('is-blank', !at?.update);
    const after = r.order.slice(r.turn + 1).map((p) => r.seats.find((s) => s.p === p)).find((s) => s);
    ui.upnext.textContent = after ? `Up next: ${after.name}` : 'Last one.';
  } else {
    ui.label.textContent = 'Done';
    const took = r.began !== null && r.ended !== null ? r.ended - r.began : 0;
    const spoke = r.seats.filter((s) => s.spoke).length;
    ui.speaker.textContent = `Standup done in ${clock(took)}`;
    ui.upnext.textContent = `${spoke} ${spoke === 1 ? 'person' : 'people'} spoke, ${r.items.length} raised. It is kept under Past standups, and your agents can read it with list_standups.`;
  }
  ui.next.textContent = r && r.turn >= r.order.length - 1 ? 'Finish' : 'Next person';
  tick();
}

function tick() {
  const r = room;
  const on = now !== undefined && r?.phase === 'running' && r.startedAt !== null;
  ui.timer.hidden = !on;
  if (!on) return;
  const left = leftMs(r!);
  ui.timer.textContent = left >= 0 ? clock(left) : `+${clock(-left)}`;
  ui.timer.classList.toggle('is-over', left < 0);
  ui.timer.classList.toggle('is-near', left >= 0 && left < 15000);
}
setInterval(tick, 250);

function drawMine() {
  const me = room?.seats.find((s) => s.p === now?.you);
  if (me) {
    if (sharedText === null && me.update && !ui.update.value) ui.update.value = me.update;
    sharedText = me.update;
  }
  const typed = ui.update.value.replace(/\r/g, '').trim().slice(0, UPDATE_MAX);
  const same = typed === (sharedText ?? '');
  ui.share.disabled = !room || same;
  ui.share.textContent = sharedText ? 'Share changes' : 'Share';
  ui.share.classList.toggle('primary', !same && typed !== '');
  if (!ui.mineNote.dataset.kept) ui.mineNote.textContent = sharedText && same ? 'Shared with everyone here.' : sharedText ? 'Edited, not shared yet.' : '';
}

function drawRaised() {
  const r = room;
  const question = ui.kind.value === 'question';
  ui.whom.hidden = !question;
  ui.raiseText.placeholder = question ? 'What do you want to ask?' : 'What blocks you?';
  // Who a question can be for: kept in step with who is here, without losing the pick.
  const others = (r?.seats ?? []).filter((s) => s.p !== now?.you);
  const want = ['', ...others.map((s) => String(s.p))];
  const have = [...ui.whom.options].map((o) => o.value);
  if (want.join() !== have.join() || others.some((s, i) => ui.whom.options[i + 1]?.textContent !== s.name)) {
    const picked = ui.whom.value;
    ui.whom.replaceChildren(new Option('For everyone', ''), ...others.map((s) => new Option(`For ${s.name}`, String(s.p))));
    ui.whom.value = want.includes(picked) ? picked : '';
  }
  const items = r?.items ?? [];
  ui.none.hidden = items.length > 0;
  ui.things.replaceChildren(...items.map(drawItem));
}

function drawItem(i: Item) {
  const li = el('li', `thing is-${i.kind}`);
  const head = el('div', 'thing-head');
  head.append(el('span', 'tag', kindName(i.kind)), el('span', 'thing-who', i.kind === 'question' ? `${i.fromName} to ${i.to === null ? 'everyone' : i.to === now?.you ? 'you' : i.toName}` : i.kind === 'heads-up' ? `Crew radio, from ${i.fromName}` : i.fromName));
  li.append(head, el('p', 'thing-text', i.text));
  const acts = el('div', 'thing-acts');
  if (i.kind === 'question') {
    if (i.from !== now?.you && (i.to === null || i.to === now?.you)) acts.append(button('Send to my Ask-me desk', '', () => void toDesk(i)));
  } else acts.append(button('Save to Handoff notes', '', () => void toNotes(i)));
  if (i.from === now?.you || runs()) acts.append(button('Remove', 'ghost', () => void send({ t: 'drop', id: i.id })));
  const note = notes.get(i.id);
  if (note) acts.append(el('span', 'thing-note', note));
  li.append(acts);
  return li;
}

function drawSeats() {
  const r = room;
  if (!r) { ui.seats.replaceChildren(); return; }
  const at = r.phase === 'running' ? r.order[r.turn] : undefined;
  // In speaking order once there is one, else as they came in.
  const rank = (p: number) => { const i = r.order.indexOf(p); return i < 0 ? 1e6 + p : i; };
  const seats = [...r.seats].sort((a, b) => rank(a.p) - rank(b.p));
  ui.seats.replaceChildren(...seats.map((s) => {
    const li = el('li', 'seat');
    li.dataset.p = String(s.p);
    li.classList.toggle('is-me', s.p === now?.you);
    li.classList.toggle('is-up', s.p === at);
    li.classList.toggle('is-talking', voice.state.talking.has(s.p));
    const mic = el('span', `mic${s.voice ? (s.quiet ? ' is-quiet' : ' is-on') : ''}`);
    mic.title = s.voice ? (s.quiet ? 'In the call, muted' : 'In the call') : 'Not in the call';
    mic.setAttribute('role', 'img');
    mic.setAttribute('aria-label', mic.title);
    const state = s.took !== null ? clock(s.took) : s.p === at ? 'speaking' : s.update ? 'ready' : '';
    li.append(mic, el('span', 'who', s.p === now?.you ? `${s.name} (you)` : s.name), el('span', 'seat-state', state));
    return li;
  }));
}

function drawCall() {
  if (!now || unseen) return;
  const v = voice.state;
  const others = (room?.seats ?? []).filter((s) => s.voice && s.p !== now?.you);
  ui.talk.hidden = v.on;
  ui.mute.hidden = ui.hangup.hidden = !v.on;
  ui.mute.textContent = v.quiet ? 'Unmute' : 'Mute';
  ui.mute.setAttribute('aria-pressed', String(v.quiet));
  ui.mute.classList.toggle('primary', v.quiet);
  if (!v.on) {
    ui.callLine.textContent = others.length > 0 ? `${others.length} in the call. Join to talk with them.` : 'Talk with the others while you go round.';
    ui.callNote.textContent = v.problem || 'Your Macs connect to each other directly for voice, so the others can see your network address.';
  } else {
    const live = others.filter((s) => v.links.get(s.p) === 'connected').length;
    const failed = others.filter((s) => v.links.get(s.p) === 'failed' || v.links.get(s.p) === 'disconnected').length;
    ui.callLine.textContent = others.length === 0 ? 'You are in the call. Nobody else is yet.' : live === others.length ? `In the call with ${others.length === 1 ? others[0]!.name : `${others.length} others`}.` : `Connecting to ${others.length - live} of ${others.length}…`;
    ui.callNote.textContent = failed > 0 ? 'A connection dropped. Trying again. Some networks block direct voice.' : v.quiet ? 'Your microphone is off.' : '';
  }
  // Who is talking, without redrawing the list.
  for (const li of ui.seats.children) (li as HTMLElement).classList.toggle('is-talking', v.talking.has(Number((li as HTMLElement).dataset.p)));
}

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function drawPast() {
  const past = await readPast();
  ui.empty.hidden = past.length > 0;
  ui.forget.hidden = past.length === 0;
  ui.past.replaceChildren(...past.map((p: Past) => {
    const li = el('li', 'was');
    const text = el('div', 'was-text');
    text.append(el('span', 'was-when', when(p.at)), el('span', 'was-facts', `${p.people.length} ${p.people.length === 1 ? 'person' : 'people'} · ${clock(p.took)}${p.items.length ? ` · ${p.items.length} raised` : ''}`));
    const b = button('Copy', 'ghost', () => void copy(summaryText(p)).then((ok) => { b.textContent = ok ? 'Copied' : 'Couldn’t copy'; window.setTimeout(() => { b.textContent = 'Copy'; }, 1500); }));
    li.append(text, b);
    return li;
  }));
}

// --- what the person does -------------------------------------------------------------------------------------

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* no clipboard for this page: select and copy */ }
  const t = el('textarea', 'offscreen');
  t.value = text;
  document.body.append(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  t.remove();
  return ok;
}

const project = () => ui.project.value.trim() || 'Standup';
const missing = (name: string, e: unknown) => `Couldn’t reach ${name}: ${e instanceof Error && e.message ? e.message : `add ${name} and turn on its tools for Standup room in settings`}`;

async function toNotes(i: Item) {
  notes.set(i.id, 'Saving…');
  drawRaised();
  try {
    await lobby.tools.call('handoff-notes', 'add_note', { project: project(), text: i.text, kind: i.kind === 'blocker' ? 'blocker' : 'note', by: `${i.fromName}, in standup` });
    notes.set(i.id, `Saved to Handoff notes, on ${project()}.`);
  } catch (e) { notes.set(i.id, missing('Handoff notes', e)); }
  drawRaised();
}

async function toDesk(i: Item) {
  notes.set(i.id, 'Sending…');
  drawRaised();
  try {
    await lobby.tools.call('ask-me-desk', 'ask_person', { project: project(), question: i.text, by: `${i.fromName}, in standup`, context: 'Asked in Standup room.' });
    notes.set(i.id, 'On your Ask-me desk.');
  } catch (e) { notes.set(i.id, missing('Ask-me desk', e)); }
  drawRaised();
}

ui.host.addEventListener('click', async () => {
  ui.problem.textContent = '';
  const r = await shared.open().catch(() => ({ ok: false as const, reason: 'Lobby could not open a session.' }));
  if (!r.ok) ui.problem.textContent = r.reason;
});
ui.join.addEventListener('click', async () => {
  ui.problem.textContent = '';
  const r = await shared.join().catch(() => ({ ok: false as const, reason: 'Lobby could not show its join box.' }));
  if (!r.ok && r.reason !== 'The person did not join.') ui.problem.textContent = r.reason;
});
ui.copy.addEventListener('click', async () => {
  const r = await shared.copyInvitation().catch(() => ({ ok: false as const, reason: '' }));
  ui.copy.textContent = r.ok ? 'Copied' : 'Couldn’t copy';
  window.setTimeout(() => { ui.copy.textContent = 'Copy invitation'; }, 1500);
});
ui.leave.addEventListener('click', () => { void shared.leave().catch(() => undefined); });

ui.begin.addEventListener('click', () => void send({ t: 'start', seconds: Number(ui.seconds.value), shuffle: ui.shuffle.checked }));
ui.handover.addEventListener('click', () => void send({ t: 'done' }));
ui.next.addEventListener('click', () => void send({ t: 'next' }));
ui.finish.addEventListener('click', () => void send({ t: 'end' }));
ui.again.addEventListener('click', () => void send({ t: 'again' }));
ui.summary.addEventListener('click', async () => {
  if (!room) return;
  const ok = await copy(summaryText(pastOf(room)));
  ui.summary.textContent = ok ? 'Copied' : 'Couldn’t copy';
  window.setTimeout(() => { ui.summary.textContent = 'Copy summary'; }, 1500);
});

const mineSay = (text: string) => {
  ui.mineNote.dataset.kept = '1';
  ui.mineNote.textContent = text;
  window.setTimeout(() => { delete ui.mineNote.dataset.kept; drawMine(); }, 4000);
};
ui.update.addEventListener('input', drawMine);
ui.share.addEventListener('click', () => void send({ t: 'update', text: ui.update.value.slice(0, UPDATE_MAX) }));
ui.bring.addEventListener('click', async () => {
  ui.bring.disabled = true;
  try {
    const got = await lobby.tools.call('agent-standup', 'today', {}) as { text?: unknown } | null;
    const text = typeof got?.text === 'string' ? got.text.trim() : '';
    if (!text) mineSay('Agent standup had nothing for today.');
    else {
      ui.update.value = text.slice(0, UPDATE_MAX);
      mineSay('Brought from Agent standup. Edit it, then share.');
    }
  } catch (e) { mineSay(missing('Agent standup', e)); }
  ui.bring.disabled = false;
  drawMine();
});

ui.kind.addEventListener('change', drawRaised);
ui.raise.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = ui.raiseText.value.trim();
  if (!text) return;
  const kind = ui.kind.value === 'question' ? 'question' : 'blocker';
  void send({ t: 'item', kind, text, to: kind === 'question' && ui.whom.value !== '' ? Number(ui.whom.value) : null }).then((ok) => { if (ok) ui.raiseText.value = ''; });
});

ui.talk.addEventListener('click', async () => {
  ui.talk.disabled = joining = true;
  // Lobby's own dialog turns the switch on when it is off; when it is on already this resolves at once.
  await lobby.permissions?.request(['microphone']).catch(() => false);
  if (await voice.join()) {
    await send({ t: 'voice', on: true, quiet: false });
    if (room) onRoom(room);
  }
  ui.talk.disabled = joining = false;
});
ui.mute.addEventListener('click', () => {
  voice.setQuiet(!voice.state.quiet);
  void send({ t: 'voice', on: true, quiet: voice.state.quiet });
});
ui.hangup.addEventListener('click', () => {
  voice.leave();
  void send({ t: 'voice', on: false, quiet: false });
});

ui.project.addEventListener('change', () => { void lobby.state.set('project', ui.project.value.trim().slice(0, 200)).catch(() => undefined); });
ui.forget.addEventListener('click', () => void forgetPast().then(drawPast));

// --- start ----------------------------------------------------------------------------------------------------

void lobby.surface?.().then((s) => { unseen = s === 'background'; front = s === 'page'; draw(); }, () => undefined);
// Closing the page ends the call: tell the room, so nobody waits on a link that is gone.
addEventListener('pagehide', () => { if (voice.state.on) void shared.send({ t: 'voice', on: false, quiet: false } as never).catch(() => undefined); });
void lobby.state.get('project').then((v) => { if (typeof v === 'string') ui.project.value = v; }, () => undefined);
void shared.current().then(onSession, () => draw());
void drawPast();
draw();
