// The messages between the pages and host.js, and the limits both sides hold to. Everything a page receives was sent
// by host.js, which only passes on what it checked, but it still holds other people's words (names, updates, blockers,
// questions): pages show them as text only, and hand them to other microapps only on the person's click.

export const UPDATE_MAX = 4000;     // a person's update, in characters
export const ITEM_MAX = 500;        // a blocker or question
export const ITEMS_MAX = 100;       // blockers, questions and heads-ups in one standup
export const HEADS_MAX = 5;         // heads-ups one person's Crew radio may add
export const SIGNAL_MAX = 20000;    // one voice set-up message, as JSON
export const SECONDS = [60, 90, 120, 180, 300] as const;
export const PAST_MAX = 30;         // standups each Lobby keeps

export type Phase = 'gathering' | 'running' | 'done';
export type Kind = 'blocker' | 'question' | 'heads-up';

export type Seat = {
  p: number;               // participant number; 0 is the host
  name: string;
  update: string;          // what they shared, '' until they do
  voice: boolean;          // in the voice call
  quiet: boolean;          // in the call with the microphone off
  spoke: boolean;          // had their turn in this standup
  took: number | null;     // how long their turn took, ms
};

export type Item = {
  id: string;
  kind: Kind;
  from: number;
  fromName: string;
  to: number | null;       // who a question is for; null is everyone
  toName: string;
  text: string;
  at: number;
};

export type Room = {
  t: 'room';
  id: string;              // this standup's id, new on every "New standup"
  phase: Phase;
  seconds: number;         // each person's time
  seats: Seat[];
  order: number[];         // who speaks, in order
  turn: number;            // index into order; -1 before the first turn
  startedAt: number | null; // when this turn began, on the host's clock
  began: number | null;    // when the standup began, on the host's clock
  ended: number | null;
  now: number;             // the host's clock when this was sent, so a page can show the time left on its own clock
  items: Item[];
};

// host.js -> one page: a voice set-up message from another person in the call.
export type Signal = { t: 'rtc'; from: number; d: Record<string, unknown> };

// Page -> host.js. Only the host's own page (participant 0) may start, move on for someone else, end and reset.
export type Ask =
  | { t: 'ask' }
  | { t: 'update'; text: string }
  | { t: 'voice'; on: boolean; quiet: boolean }
  | { t: 'rtc'; to: number; d: Record<string, unknown> }
  | { t: 'item'; kind: 'blocker' | 'question'; text: string; to: number | null }
  | { t: 'heads'; lines: string[] }
  | { t: 'drop'; id: string }
  | { t: 'done' }
  | { t: 'start'; seconds: number; shuffle: boolean }
  | { t: 'next' }
  | { t: 'end' }
  | { t: 'again' };

export const cut = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/\r/g, '').trim().slice(0, max);

export type Past = {
  id: string;
  at: number;
  took: number;            // the whole standup, ms
  people: { name: string; update: string; took: number | null }[];
  items: { kind: Kind; from: string; to: string; text: string }[];
};

export function pastOf(room: Room): Past {
  return {
    id: room.id,
    at: room.ended ?? room.now,
    took: room.began !== null && room.ended !== null ? room.ended - room.began : 0,
    people: room.seats.filter((s) => s.spoke || s.update).map((s) => ({ name: s.name, update: s.update, took: s.took })),
    items: room.items.map((i) => ({ kind: i.kind, from: i.fromName, to: i.toName, text: i.text })),
  };
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const KIND: Record<Kind, string> = { blocker: 'Blocker', question: 'Question', 'heads-up': 'Heads-up' };
export const kindName = (k: Kind) => KIND[k] ?? 'Note';

/** The standup as plain text, to paste into a channel. */
export function summaryText(p: Past): string {
  const day = new Date(p.at).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const lines = [`Standup, ${day}${p.took ? ` (${clock(p.took)})` : ''}`];
  for (const x of p.people) {
    lines.push('', x.name);
    lines.push(...(x.update ? x.update.split('\n').map((l) => l.trimEnd()).filter(Boolean) : ['(spoke, no written update)']));
  }
  if (p.items.length > 0) {
    lines.push('', 'Raised');
    for (const i of p.items) lines.push(`- ${kindName(i.kind)}, ${i.from}${i.kind === 'question' && i.to ? ` to ${i.to}` : ''}: ${i.text}`);
  }
  return lines.join('\n');
}
