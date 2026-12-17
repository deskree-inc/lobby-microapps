// The messages between the pages and host.js, and the limits both sides keep. Everything a page receives was sent by
// host.js, which only passes on what it checked, but it still holds other people's words (names, questions, the
// agent's answers to them): pages show them as text only.

export const QUESTION_MAX = 1000;   // characters in one question
export const ANSWER_MAX = 16000;    // characters of an answer sent and shown; a message stays well under 60,000 bytes
export const TOPIC_MAX = 60;        // the host's label for what to ask about
export const PENDING_MAX = 3;       // questions one person may have waiting at once
export const CAP_DEFAULT = 20;      // answers an hour, until the host sets another
export const CAP_MAX = 100;
export const SHOWN_MAX = 40;        // questions a newcomer is sent, newest
export const HOUR = 3600_000;

export type Status =
  | 'waiting'     // the host hasn't let it through yet
  | 'queued'      // let through, waits its turn (or for the hourly cap)
  | 'answering'   // the agent is reading the code
  | 'answered'
  | 'declined'
  | 'withdrawn'
  | 'stopped'     // the host stopped the agent
  | 'failed';

export const OPEN: Status[] = ['waiting', 'queued', 'answering'];

export type Item = {
  id: string;
  p: number;              // who asked; 0 is the host
  name: string;
  text: string;
  about: string | null;   // the question this one follows up
  status: Status;
  answer: string;         // the agent's answer so far, then in full
  reading: boolean;       // the agent is still looking around (what it wrote so far is on the way, not the answer)
  reason: string | null;  // why it failed or was declined, in Lobby's or the host's words
  at: number;             // when it was asked, Date.now() ms
  done: number | null;    // when it ended
  saved: boolean;         // the host saved it to Handoff notes
};

export type Room = {
  t: 'room';
  taking: boolean;        // the host takes new questions
  auto: boolean;          // questions go to the agent without the host letting each through
  cap: number;            // answers an hour
  used: number;           // answers started in the last hour
  topic: string;
  project: string;        // the name of the project the host opened office hours on, or ''
  people: { p: number; name: string }[];
};

// host.js -> a page
export type ToPage =
  | Room
  | { t: 'item'; item: Item }
  | { t: 'nope'; reason: string };   // the ask was refused, only to the one who asked

// A page -> host.js. Only the host's own page (participant 0) may approve, decline, stop, save or change the room.
export type ToHost =
  | { t: 'hello' }
  | { t: 'ask'; text: string; about?: string | null }
  | { t: 'withdraw'; id: string }
  | { t: 'approve'; id: string }
  | { t: 'decline'; id: string }
  | { t: 'stop'; id: string }
  | { t: 'saved'; id: string }
  | { t: 'room'; taking?: boolean; auto?: boolean; cap?: number; topic?: string };

// A string from someone else, trimmed and cut to a length; anything else becomes ''.
export const cut = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+$/u, '').replace(/^\s+/u, '').slice(0, max) : '');

export const isItem = (v: unknown): v is Item => {
  if (typeof v !== 'object' || v === null) return false;
  const x = v as Record<string, unknown>;
  return typeof x.id === 'string' && typeof x.p === 'number' && typeof x.name === 'string' && typeof x.text === 'string'
    && typeof x.status === 'string' && typeof x.answer === 'string' && typeof x.at === 'number';
};
