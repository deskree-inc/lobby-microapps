// The messages of a live quiz, between the pages and host.js. What a page receives holds other people's words (names,
// questions from someone else's notes): pages show them as text only.

export const MAX_ASKED = 20;
export const SECONDS = [10, 20, 40] as const;

/** One question as host.js holds it. Only host.js and the host's own page know `answer` before it is shown. */
export type Asked = { q: string; options: string[]; answer: number; why: string; quote: string; from: string };
export type Player = {
  p: number;               // participant number; 0 is the host
  name: string;
  score: number;
  answered: boolean;       // this question
  gained: number | null;   // points for this question, once it is shown; null when they did not answer
};
export type Phase = "lobby" | "question" | "shown" | "end";
export type View = {
  t: "quiz";
  id: string;              // a new one for each quiz, in every session, so a page can tell a new one started
  phase: Phase;
  title: string;
  n: number;               // which question, from 0
  total: number;
  seconds: number;
  left: number;            // ms left when this was sent
  q: string;
  options: string[];
  players: Player[];       // best first
  // Only once the answer is shown:
  answer: number | null;
  counts: number[];
  why: string;
  quote: string;
  from: string;
};
/** What this person picked for question n, told only to them. */
export type Mine = { t: "mine"; id: string; n: number; pick: number | null };

// Page -> host.js. Only the host's own page (participant 0) may set, start, move on, show and clear.
export type Ask =
  | { t: "ask" }
  | { t: "set"; title: string; seconds: number; questions: Asked[] }
  | { t: "start" }
  | { t: "pick"; n: number; pick: number }
  | { t: "show" }
  | { t: "next" }
  | { t: "clear" };

/** A right answer is worth 1,000, less at most 300 for time: knowing it matters more than being fast. */
export const points = (left: number, all: number) => 700 + Math.round(300 * Math.max(0, Math.min(1, left / all)));
