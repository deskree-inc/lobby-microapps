// The messages of a race, where a crew plays the host's card of the day in a shared session. Each Lobby ticks the
// squares from its own work and says which it has; host.js keeps everyone's, decides who got bingo first, and tells
// everyone. Shared by host.js and the pages. Names come from other people: they are only ever shown as text.

import { FREE, score, squareOf, type Card } from './squares';

export interface Player { participant: number; name: string; done: string[]; bingoAt: number | null }
export interface Winner { participant: number; name: string; at: number }

/** From a page to host.js. Only the host's own page (participant 0) may set the card. */
export type Ask =
  | { t: 'card'; card: Card }
  | { t: 'ticks'; day: string; done: string[] };

/** From host.js to the pages. */
export type Tell =
  | { t: 'race'; card: Card | null; players: Player[]; winner: Winner | null }
  | { t: 'ticks?' };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A card as it came over the wire, checked: known squares only, the right count, no repeats. */
export function cleanCard(v: unknown): Card | undefined {
  if (!isObj(v) || typeof v.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.day)) return undefined;
  const size = v.size;
  if (size !== 3 && size !== 4 && size !== 5) return undefined;
  if (!Array.isArray(v.cells) || v.cells.length !== size * size) return undefined;
  const cells = v.cells.map(String);
  const seen = new Set<string>();
  for (const [i, c] of cells.entries()) {
    const free = size % 2 === 1 && i === Math.floor((size * size) / 2);
    if (free ? c !== FREE : !squareOf(c) || seen.has(c)) return undefined;
    seen.add(c);
  }
  return { day: v.day, size, cells, seed: typeof v.seed === 'string' ? v.seed.slice(0, 40) : '' };
}

/** The squares of `done` that are on the card, with no repeats. */
export function onCard(card: Card, done: unknown): string[] {
  if (!Array.isArray(done)) return [];
  const cells = new Set(card.cells.filter((c) => c !== FREE));
  return [...new Set(done.map(String))].filter((c) => cells.has(c));
}

/** The players, best first: bingo first by time, then by most squares, then by who joined first. */
export function standings(card: Card | null, players: Player[]): (Player & { ticked: number; toGo: number })[] {
  return players.map((p) => {
    const s = card ? score(card, new Set(p.done)) : { ticked: 0, toGo: 0 };
    return { ...p, ticked: s.ticked, toGo: s.toGo };
  }).sort((a, b) => {
    if ((a.bingoAt === null) !== (b.bingoAt === null)) return a.bingoAt === null ? 1 : -1;
    if (a.bingoAt !== null && b.bingoAt !== null && a.bingoAt !== b.bingoAt) return a.bingoAt - b.bingoAt;
    return b.ticked - a.ticked || a.toGo - b.toGo || a.participant - b.participant;
  });
}
