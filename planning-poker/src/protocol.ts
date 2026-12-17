// The messages between the pages and host.js. Everything a page receives was sent by host.js, which only passes on
// what it checked, but it still holds other people's words (names, the story): pages show them as text only.

import type { DeckId, Summary } from './deck';

export type Phase = 'voting' | 'revealed';

export type Seat = {
  p: number;              // participant number; 0 is the host
  name: string;
  watching: boolean;      // sits this one out: not counted as a voter
  voted: boolean;
  card: string | null;    // only once revealed
};

export type Past = {
  id: string;             // unique across sessions on the host's Mac: session start, then round
  story: string;
  estimate: string | null;
  votes: [string, number][];
  at: number;             // when it was recorded, Date.now() ms
};

export type Table = {
  t: 'table';
  deck: DeckId;
  story: string;
  phase: Phase;
  round: number;          // goes up on every new vote, so a page can tell its own vote is from this round
  seats: Seat[];
  summary: Summary | null; // only once revealed
  estimate: string | null; // the host's pick once revealed; null until they pick
  history: Past[];         // newest first
};

export type Mine = { t: 'mine'; round: number; card: string | null };

// Page -> host.js. Only the host's own page (participant 0) may run the table: story, deck, reveal, again, next, pick.
export type Ask =
  | { t: 'ask' }
  | { t: 'vote'; round: number; card: string | null }
  | { t: 'watch'; on: boolean }
  | { t: 'story'; text: string }
  | { t: 'deck'; deck: DeckId }
  | { t: 'reveal' }
  | { t: 'again' }
  | { t: 'next' }
  | { t: 'pick'; card: string | null };
