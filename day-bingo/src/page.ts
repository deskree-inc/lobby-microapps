// The Day bingo page: today's card, what each square takes and how it was ticked, the race when a crew plays, where
// the squares come from, and past days. Names in a race are other people's words, so all text goes on with textContent.

import { standings } from './race';
import { FREE, SOURCES, dayOf, lineName, lines, score, squareOf, type Card, type Source } from './squares';
import { clock } from './facts';
import {
  PROBES, activeCard, askAll, link, lookAtSessions, onChange, readApps, readDay, readHistory, run, serveTools,
  sessionsGranted, streak, type Race,
} from './store';

// The tool comes first, before anything waits, so a page loaded unseen for a call registers it in time.
serveTools();

const L = window.lobby;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const ui = {
  date: $('.date'), streak: $('.streak'), net: $('.net'), netText: $('.net-text'),
  host: $<HTMLButtonElement>('.host'), join: $<HTMLButtonElement>('.join'), copy: $<HTMLButtonElement>('.copy'), leave: $<HTMLButtonElement>('.leave'),
  banner: $('.banner'), board: $('.board'), empty: $('.empty'), allow: $<HTMLButtonElement>('.allow-sessions'), problem: $('.problem'),
  scoreTitle: $('.score-title'), scoreSub: $('.score-sub'),
  detailTitle: $('.detail-title'), detailText: $('.detail-text'), detailHow: $('.detail-how'), detailFrom: $('.detail-from'),
  race: $('.race'), raceSub: $('.race-sub'), standings: $('.standings'),
  sources: $('.source-list'), bg: $<HTMLButtonElement>('.bg'), settings: $<HTMLButtonElement>('.settings'),
  past: $('.past'), days: $('.days'),
};
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

let picked: number | null = null;
let lastTicked = new Set<string>();
let drawing = false, again = false;

async function draw() {
  if (drawing) { again = true; return; }
  drawing = true;
  try {
    do {
      again = false;
      const [{ card, race }, day, history, apps] = await Promise.all([activeCard(), readDay(), readHistory(), readApps()]);
      const done = new Set(day.day === dayOf() ? Object.keys(day.got) : []);
      drawTop(race, card, done, history);
      drawBoard(card, done, day.got);
      drawScore(card, done, race);
      drawDetail(card, done, day.got);
      drawRace(race);
      drawSources(apps);
      drawPast(history);
      lastTicked = done;
    } while (again);
  } finally { drawing = false; }
}

function drawTop(race: Race, card: Card | null, done: Set<string>, history: Awaited<ReturnType<typeof readHistory>>) {
  ui.date.textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const bingo = card ? score(card, done).bingos.length > 0 : false;
  const n = streak(history, bingo);
  ui.streak.hidden = n < 2;
  ui.streak.textContent = `${n} days in a row`;
  ui.host.hidden = race.live;
  ui.join.hidden = race.live;
  ui.copy.hidden = race.role !== 'host';
  ui.leave.hidden = !race.live;
  ui.leave.textContent = race.role === 'host' ? 'End race' : 'Leave race';
  ui.net.hidden = !race.live;
  ui.netText.textContent = race.live ? `Racing with ${race.people.length - 1 === 0 ? 'nobody yet' : race.people.filter((_, i) => i !== race.you).join(', ') || plural(race.people.length - 1, 'person', 'people')}` : '';
}

function drawBoard(card: Card | null, done: Set<string>, got: Record<string, { at: number; note: string }>) {
  ui.empty.hidden = !!card;
  ui.board.hidden = !card;
  ui.allow.hidden = sessionsGranted() !== false;
  if (!card) { ui.board.replaceChildren(); return; }
  const s = score(card, done);
  const inLine = new Set(s.bingos.flatMap((n) => lines(card.size)[n]));
  const wanted = new Set(s.bingos.length ? [] : s.wanted);
  ui.board.dataset.size = String(card.size);
  ui.board.replaceChildren(...card.cells.map((id, i) => {
    const free = id === FREE;
    const sq = free ? undefined : squareOf(id);
    const on = free || done.has(id);
    const b = el('button', 'cell');
    b.type = 'button';
    b.setAttribute('role', 'gridcell');
    b.classList.toggle('is-on', on);
    b.classList.toggle('is-free', free);
    b.classList.toggle('is-line', inLine.has(i));
    b.classList.toggle('is-wanted', wanted.has(i));
    b.classList.toggle('is-picked', picked === i);
    b.classList.toggle('is-new', !free && on && !lastTicked.has(id) && lastTicked.size > 0);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', free ? 'Free square' : `${sq!.short}: ${sq!.text}${on ? ' Done.' : ''}`);
    b.append(el('span', 'cell-label', free ? 'Free' : sq!.short));
    if (!free) b.append(el('span', 'cell-from', SOURCES[sq!.source] === 'your agent sessions' ? 'Sessions' : SOURCES[sq!.source]));
    if (!free && on && got[id]) b.append(el('span', 'cell-when', clock(got[id].at)));
    b.addEventListener('click', () => { picked = picked === i ? null : i; void draw(); });
    return b;
  }));
}

function drawScore(card: Card | null, done: Set<string>, race: Race) {
  if (!card) { ui.scoreTitle.textContent = 'No card yet'; ui.scoreSub.textContent = ''; ui.banner.hidden = true; return; }
  const s = score(card, done);
  const name = s.bingos.map((n) => lineName(card.size, n));
  ui.scoreTitle.textContent = s.blackout ? 'Blackout! Every square done' : s.bingos.length ? `Bingo! ${name.join(', ')}` : `${plural(s.toGo, 'square')} to bingo`;
  ui.scoreSub.textContent = `${s.ticked} of ${s.total} squares ticked${race.live ? ' on the race card' : ' today'}. A new card comes at midnight.`;
  ui.banner.hidden = !s.bingos.length;
  ui.banner.textContent = s.bingos.length ? (race.live && race.winner ? (race.winner.participant === race.you ? 'Bingo! You won the race.' : `Bingo! ${race.winner.name} got there first.`) : `Bingo! ${name[0]} is done.`) : '';
}

function drawDetail(card: Card | null, done: Set<string>, got: Record<string, { at: number; note: string }>) {
  const id = card && picked !== null ? card.cells[picked] : undefined;
  if (!id) {
    ui.detailTitle.textContent = 'Pick a square';
    ui.detailText.textContent = 'Click a square to see what it takes and how it was ticked. Squares tick themselves: there is nothing to click to tick one.';
    ui.detailHow.textContent = '';
    ui.detailFrom.textContent = '';
    return;
  }
  if (id === FREE) {
    ui.detailTitle.textContent = 'Free';
    ui.detailText.textContent = 'The middle square comes ticked.';
    ui.detailHow.textContent = ''; ui.detailFrom.textContent = '';
    return;
  }
  const sq = squareOf(id)!;
  ui.detailTitle.textContent = sq.short;
  ui.detailText.textContent = sq.text;
  ui.detailHow.textContent = done.has(id) && got[id] ? `Done at ${clock(got[id].at)}: ${got[id].note}.` : 'Not yet.';
  ui.detailFrom.textContent = `From ${SOURCES[sq.source]}.`;
}

function drawRace(race: Race) {
  ui.race.hidden = !race.live;
  if (!race.live) return;
  const card = race.card;
  ui.raceSub.textContent = !card ? 'Waiting for the host’s card.' : race.winner ? `${race.winner.participant === race.you ? 'You' : race.winner.name} got bingo first, at ${clock(race.winner.at)}.` : 'Everyone plays the host’s card of the day. First to a line wins.';
  ui.standings.replaceChildren(...standings(card, race.players).map((p) => {
    const li = el('li', p.bingoAt !== null ? 'player is-bingo' : 'player');
    li.append(el('span', 'player-name', p.participant === race.you ? `${p.name} (you)` : p.name));
    li.append(el('span', 'player-score', p.bingoAt !== null ? `Bingo at ${clock(p.bingoAt)}` : card ? `${p.ticked} ticked · ${plural(p.toGo, 'to go', 'to go')}` : ''));
    return li;
  }));
}

function drawSources(apps: Awaited<ReturnType<typeof readApps>>) {
  const rows: [Source, boolean | null, string][] = [['sessions', sessionsGranted(), sessionsGranted() ? 'watching' : 'not allowed yet']];
  for (const p of PROBES) {
    const a = apps[p.source];
    rows.push([p.source, a ? a.ok : null, a ? (a.ok ? 'answering' : a.why ?? 'not answering') : 'not asked yet']);
  }
  ui.sources.replaceChildren(...rows.map(([src, ok, word]) => {
    const li = el('li', ok ? 'src is-ok' : ok === false ? 'src is-off' : 'src');
    li.append(el('span', 'src-dot'), el('span', 'src-name', SOURCES[src] === 'your agent sessions' ? 'Agent sessions' : SOURCES[src]), el('span', 'src-word', word));
    return li;
  }));
}

function drawPast(history: Awaited<ReturnType<typeof readHistory>>) {
  const shown = history.slice(0, 7);
  ui.past.hidden = shown.length === 0;
  ui.days.replaceChildren(...shown.map((p) => {
    const li = el('li', p.bingo ? 'pday is-bingo' : 'pday');
    li.append(el('span', 'pday-name', new Date(`${p.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })));
    li.append(el('span', 'pday-score', `${p.ticked} of ${p.total}${p.bingo ? ' · bingo' : ''}`));
    return li;
  }));
}

// --- buttons -----------------------------------------------------------------------------------------------------

const say = (t: string) => { ui.problem.textContent = t; };
ui.host.addEventListener('click', async () => {
  say('');
  const r = await L.shared.open();
  if (!r.ok) say(r.reason);
});
ui.join.addEventListener('click', async () => {
  say('');
  const r = await L.shared.join();
  if (!r.ok && !/did not join/.test(r.reason)) say(r.reason);
});
ui.copy.addEventListener('click', async () => {
  const r = await L.shared.copyInvitation();
  say(r.ok ? 'Invitation copied. Send it to your crew; they press Join a race.' : r.reason);
});
ui.leave.addEventListener('click', () => void L.shared.leave());
ui.allow.addEventListener('click', async () => {
  if (await L.permissions.request(['sessions'])) { await lookAtSessions(); await askAll(true); void draw(); }
});
ui.bg.addEventListener('click', async () => { if (await L.permissions.request(['background'])) ui.bg.hidden = true; });
ui.settings.addEventListener('click', () => void L.openSettings());
ui.bg.hidden = false;

onChange(() => void draw());
link();
run();
void draw();
setInterval(() => void draw(), 30_000);
