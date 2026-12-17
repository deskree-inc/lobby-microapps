// The squares a card is dealt from, how a day's card is dealt, and how lines are counted. Pure: no window.lobby.
// Every square ticks itself from something real: a session Lobby watches, or what another microapp says.

/** Where a square's facts come from: Lobby's own session feed, or another microapp by its id. */
export type Source = 'sessions' | 'handoff-notes' | 'ask-me-desk' | 'pr-radar' | 'spend-meter' | 'crew-radio' | 'code-city' | 'planning-poker' | 'standup-room';

export interface Square {
  id: string;
  /** At most 12 characters: it shows on the widget. */
  short: string;
  /** What it takes, in a sentence. */
  text: string;
  source: Source;
}

export const SOURCES: Record<Source, string> = {
  sessions: 'your agent sessions',
  'handoff-notes': 'Handoff notes',
  'ask-me-desk': 'Ask-me desk',
  'pr-radar': 'PR radar',
  'spend-meter': 'Spend meter',
  'crew-radio': 'Crew radio',
  'code-city': 'Code city',
  'planning-poker': 'Planning poker',
  'standup-room': 'Standup room',
};

export const SQUARES: readonly Square[] = [
  { id: 'quick-draw', short: 'Quick draw', text: 'Answer an agent waiting on a permission within 1 minute.', source: 'sessions' },
  { id: 'hot-streak', short: 'Hot streak', text: 'Get three agents going again in a row, each within 2 minutes of it needing you.', source: 'sessions' },
  { id: 'next-please', short: 'Next please', text: 'Send an agent its next prompt within 2 minutes of it finishing a turn.', source: 'sessions' },
  { id: 'ten-turns', short: 'Ten turns', text: 'Agents finish ten turns today.', source: 'sessions' },
  { id: 'full-house', short: 'Full house', text: 'Three agents running at once.', source: 'sessions' },
  { id: 'crowded', short: 'Crowded', text: 'Four agents running at once.', source: 'sessions' },
  { id: 'globetrotter', short: 'Globetrotter', text: 'Agents work in three different projects today.', source: 'sessions' },
  { id: 'hands-free', short: 'Hands free', text: 'An agent works 20 minutes straight without needing you.', source: 'sessions' },
  { id: 'calm-hour', short: 'Calm hour', text: 'A whole hour with agents running and none waiting on you.', source: 'sessions' },
  { id: 'early-bird', short: 'Early bird', text: 'An agent is at work before 9 AM.', source: 'sessions' },
  { id: 'note-left', short: 'Note left', text: 'An agent leaves a handoff note.', source: 'handoff-notes' },
  { id: 'blocker-busted', short: 'Unblocked', text: 'Close a blocker note.', source: 'handoff-notes' },
  { id: 'tidy-up', short: 'Tidy up', text: 'Close three handoff notes today.', source: 'handoff-notes' },
  { id: 'fast-answer', short: 'Fast answer', text: 'Answer an agent’s question on Ask-me desk within 5 minutes of it asking.', source: 'ask-me-desk' },
  { id: 'desk-clear', short: 'Desk clear', text: 'Answer every question asked today, with at least two asked.', source: 'ask-me-desk' },
  { id: 'your-call', short: 'Your call', text: 'Leave a question to your agent’s own judgment.', source: 'ask-me-desk' },
  { id: 'all-green', short: 'All green', text: 'Every pull request of yours passes its checks.', source: 'pr-radar' },
  { id: 'reviewed', short: 'Reviewed', text: 'A review someone asked of you is done.', source: 'pr-radar' },
  { id: 'shipped', short: 'Shipped', text: 'One of your pull requests leaves the radar: merged or closed.', source: 'pr-radar' },
  { id: 'under-budget', short: 'Under budget', text: 'Still under your daily budget after 5 PM.', source: 'spend-meter' },
  { id: 'lean-morning', short: 'Lean start', text: 'Less than a quarter of your daily budget spent by noon.', source: 'spend-meter' },
  { id: 'heads-up', short: 'Heads up', text: 'Crew radio catches two agents about to edit the same files.', source: 'crew-radio' },
  { id: 'city-tour', short: 'City tour', text: 'An agent flies Code city to the file it means.', source: 'code-city' },
  { id: 'sightseer', short: 'Sightseer', text: 'Fly Code city to a file yourself.', source: 'code-city' },
  { id: 'estimated', short: 'Estimated', text: 'Settle an estimate in Planning poker.', source: 'planning-poker' },
  { id: 'stood-up', short: 'Stood up', text: 'Hold a standup in Standup room.', source: 'standup-room' },
];

export const FREE = 'free';
export const BY_ID = new Map(SQUARES.map((s) => [s.id, s]));
export const squareOf = (id: string): Square | undefined => BY_ID.get(id);

/** The local day, as YYYY-MM-DD. */
export function dayOf(t: number | Date = Date.now()): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Midnight at the start of the local day `t` falls in. */
export function startOfDay(t: number = Date.now()): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
/** The local hour (0 to 23.99) of `t`. */
export const hourOf = (t: number) => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60; };

// A small seeded generator, so a day and a seed always deal the same card: everyone in a race sees the same one.
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed: string) {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Card {
  day: string;
  /** 3, 4 or 5 squares a side. */
  size: number;
  /** Square ids, row by row; FREE in the middle of an odd card. */
  cells: string[];
  seed: string;
}

/** The side of the biggest card `n` squares can fill: 5 needs 24, 4 needs 16, 3 needs 8. 0 when too few. */
export function sizeFor(n: number): number {
  return n >= 24 ? 5 : n >= 16 ? 4 : n >= 8 ? 3 : 0;
}

/** Deals a card for `day` from the squares whose source is available. Undefined when there are too few. */
export function deal(day: string, available: readonly Source[], seed = ''): Card | undefined {
  const have = new Set(available);
  const pool = SQUARES.filter((s) => have.has(s.source)).map((s) => s.id);
  const size = sizeFor(pool.length);
  if (!size) return undefined;
  const r = rng(`${day}|${seed}`);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const free = size % 2 === 1;
  const picked = pool.slice(0, size * size - (free ? 1 : 0));
  if (free) picked.splice(Math.floor((size * size) / 2), 0, FREE);
  return { day, size, cells: picked, seed };
}

/** Every line of a card, as lists of cell indexes: rows, columns, then the two diagonals. */
export function lines(size: number): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < size; r++) out.push([...Array(size)].map((_, c) => r * size + c));
  for (let c = 0; c < size; c++) out.push([...Array(size)].map((_, r) => r * size + c));
  out.push([...Array(size)].map((_, i) => i * size + i));
  out.push([...Array(size)].map((_, i) => i * size + (size - 1 - i)));
  return out;
}

export interface Score {
  ticked: number;
  total: number;
  /** The lines complete, as indexes into lines(size). */
  bingos: number[];
  /** The fewest squares still needed for a line. */
  toGo: number;
  /** The cells that would finish the closest lines. */
  wanted: number[];
  blackout: boolean;
}

/** How a card stands, given the set of square ids done. */
export function score(card: Pick<Card, 'size' | 'cells'>, done: ReadonlySet<string>): Score {
  const on = (i: number) => card.cells[i] === FREE || done.has(card.cells[i]);
  const all = lines(card.size);
  const bingos: number[] = [];
  let toGo = card.size;
  let wanted = new Set<number>();
  all.forEach((line, n) => {
    const missing = line.filter((i) => !on(i));
    if (missing.length === 0) bingos.push(n);
    if (missing.length < toGo) { toGo = missing.length; wanted = new Set(missing); }
    else if (missing.length === toGo) missing.forEach((i) => wanted.add(i));
  });
  const real = card.cells.filter((c) => c !== FREE);
  const ticked = real.filter((c) => done.has(c)).length;
  return { ticked, total: real.length, bingos, toGo, wanted: [...wanted].sort((a, b) => a - b), blackout: ticked === real.length };
}

/** A line's name, for people: "Row 2", "Column 4", "Diagonal". */
export function lineName(size: number, n: number): string {
  if (n < size) return `Row ${n + 1}`;
  if (n < size * 2) return `Column ${n - size + 1}`;
  return 'Diagonal';
}
