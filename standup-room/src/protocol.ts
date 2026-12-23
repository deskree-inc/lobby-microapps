// The messages between the pages and host.js, and the limits both sides hold to. Everything a page receives was sent
// by host.js, which only passes on what it checked, but it still holds other people's words (names, updates, blockers,
// questions): pages show them as text only, and hand them to other microapps only on the person's click.

export const UPDATE_MAX = 4000;     // a person's update, in characters
export const ITEM_MAX = 500;        // a task, blocker or question
export const ITEMS_MAX = 100;       // blockers, questions and heads-ups in one standup
export const HEADS_MAX = 5;         // heads-ups one person's Crew radio may add
export const SIGNAL_MAX = 20000;    // one voice set-up message, as JSON
export const SECONDS = [60, 90, 120, 180, 300] as const;
export const PAST_MAX = 30;         // standups each Lobby keeps
export const LINE_MAX = 600;        // one thing someone said, in characters
export const LINES_MAX = 2000;      // what one standup's transcript holds, in lines
export const QUESTION_MAX = 500;    // a question for the note taker
export const ANSWER_MAX = 6000;     // its answer
export const NOTES_MAX = 60;        // questions in one standup
export const NAME_MAX = 20;         // the name the note taker answers to
export const NAME = 'Lobby';        // that name, until the host picks another
export const KEPT_NOTES = 12;       // answers kept with a finished standup
export const KEPT_ANSWER = 2500;    // each of them, in characters

export type Phase = 'gathering' | 'running' | 'done';
export type Kind = 'task' | 'blocker' | 'question' | 'heads-up';

export type Seat = {
  p: number;               // participant number; 0 is the host
  name: string;
  update: string;          // what they shared, '' until they do
  voice: boolean;          // in the voice call
  quiet: boolean;          // in the call with the microphone off
  screen?: boolean;        // showing their screen in the call (absent from an older host)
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

// One thing a person said in the call, as the host's note taker heard it. live: still being said, and replaced by the
// next line with the same id.
// aside: said to the note taker while its button was held and the notes were off. Only the person who said it is
// sent it, and it is not kept.
export type Line = { id: string; p: number; name: string; text: string; at: number; live: boolean; aside?: boolean };

// A question for the note taker and its answer. spoken: asked aloud, by holding the button; else typed.
export type Note = {
  id: string;
  from: number;
  fromName: string;
  text: string;
  spoken: boolean;
  answer: string;
  status: 'waiting' | 'answering' | 'answered' | 'failed' | 'stopped';
  reason: string | null;
  at: number;
  hush?: boolean;          // someone told it to stop: whatever it is saying aloud ends here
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
  // The host's note taker: writing the call down or not, whether a question can be asked aloud (the host's Mac
  // then writes down whoever holds the button, for as long as they hold it), the name it answers to, and the
  // project it may read: always '' now that standups open with no project.
  scribe: { on: boolean; asks: boolean; name: string; project: string };
  asking?: number[];        // who holds the button that asks the note taker just now (absent from an older host)
  talking?: string | null;  // the question whose answer the note taker's voice is saying just now, on the host's Mac
};

// host.js -> pages: the summary of the meeting so far, written again as it goes. writing: a new one is on its way;
// reason: why the last one could not be written.
export type Summary = { t: 'summary'; text: string; at: number; writing: boolean; reason: string | null };

// host.js -> the host's page: with the notes off, write down this person's voice (they hold the button), or stop.
export type Ear = { t: 'ear'; p: number; on: boolean };

// host.js -> one page: a voice set-up message from another person in the call.
export type Signal = { t: 'rtc'; from: number; d: Record<string, unknown> };
// host.js -> pages: one line of what was said; a question and where its answer stands; and, for someone who just
// arrived, what was said before, a batch at a time.
export type Said = { t: 'said'; line: Line };
export type Noted = { t: 'note'; note: Note };
export type Heard = { t: 'heard'; lines: Line[] };
// host.js -> the host's page: who waits at the door; -> someone there: wait until the host lets you in.
export type Door = { t: 'door'; at: { p: number; name: string }[] };
export type Wait = { t: 'wait' };

// Page -> host.js. Only the host's own page (participant 0) may start, move on for someone else, change who is next,
// end and reset.
export type Ask =
  | { t: 'ask' }
  | { t: 'bye' }                                   // this person's page is closing: unless it comes back, they leave (the host ends it)
  | { t: 'update'; text: string }
  | { t: 'voice'; on: boolean; quiet: boolean }
  | { t: 'talk'; on: boolean; cancel?: boolean }     // holding the button that speaks to the note taker; cancel: let go at once, nothing said
  | { t: 'share'; on: boolean }                       // showing their screen in the call, or no longer
  | { t: 'rtc'; to: number; d: Record<string, unknown> }
  | { t: 'item'; kind: 'task' | 'blocker' | 'question'; text: string; to: number | null }
  | { t: 'heads'; lines: string[] }
  | { t: 'drop'; id: string }
  | { t: 'done' }
  | { t: 'start'; seconds: number; shuffle: boolean }
  | { t: 'next' }
  | { t: 'order'; order: number[] }                 // who speaks after the one speaking now, in the host's new order
  | { t: 'end' }
  | { t: 'again' }
  | { t: 'letin'; p: number | 'all' }               // the host lets in one person at the door, or everyone there
  | { t: 'deny'; p: number }                        // the host turns away one person at the door
  // The note taker. Only the host's own page turns it on and says what each person said: the call's sound reaches
  // the note taker through the host's Mac. Anyone asks it something; whoever asked, or the host, stops an answer.
  | { t: 'scribe'; on: boolean; name: string }
  | { t: 'asks'; on: boolean }                      // the host's page can write down one voice when asked to, notes on or not
  | { t: 'line'; id: string; p: number; text: string; live: boolean }
  | { t: 'q'; text: string }
  | { t: 'stopq'; id: string }
  | { t: 'talking'; id: string | null }              // the host's page: the answer its voice is saying, or none
  | { t: 'hush' };                                  // whoever asked it, or the host: stop the voice now

export const cut = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/\r/g, '').trim().slice(0, max);

export type Past = {
  id: string;
  at: number;
  took: number;            // the whole standup, ms
  people: { name: string; update: string; took: number | null }[];
  items: { kind: Kind; from: string; to: string; text: string }[];
  notes?: { by: string; asked: string; answer: string }[];   // what the note taker was asked and answered
  summary?: string;        // the summary it kept as the meeting went, in its little markdown
  lines?: { name: string; text: string; at: number }[];      // what was said, in order, where it was written down
};

/** What the note taker writes when there is nothing to summarise. */
export const NOTHING = 'NOTHING';

export function pastOf(room: Room, notes: Note[] = [], summary = '', heard: Line[] = []): Past {
  const answered = notes.filter((n) => n.status === 'answered' && n.answer).slice(-KEPT_NOTES);
  // What was said, without the half-said lines and without words that were only a question to the note taker.
  const lines = heard.filter((l) => !l.live && !l.aside).sort((a, b) => a.at - b.at).slice(-LINES_MAX).map((l) => ({ name: l.name, text: l.text, at: l.at }));
  return {
    id: room.id,
    at: room.ended ?? room.now,
    took: room.began !== null && room.ended !== null ? room.ended - room.began : 0,
    people: room.seats.filter((s) => s.spoke || s.update).map((s) => ({ name: s.name, update: s.update, took: s.took })),
    items: room.items.map((i) => ({ kind: i.kind, from: i.fromName, to: i.toName, text: i.text })),
    ...(summary.trim() && summary.trim() !== NOTHING ? { summary: summary.trim() } : {}),
    ...(answered.length > 0 ? { notes: answered.map((n) => ({ by: n.fromName, asked: n.text, answer: n.answer.slice(0, KEPT_ANSWER) })) } : {}),
    ...(lines.length > 0 ? { lines } : {}),
  };
}

/** A kept standup as the three files a person keeps: each is Markdown, readable as plain text. */
export type Docs = { summary: string; transcript: string; tasks: string };
export function docsOf(p: Past, name: string): Docs {
  const d = new Date(p.at);
  const day = d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const when = `${day}, ${time}${p.took ? ` (${clock(p.took)})` : ''}`;
  const sum = [`# ${name}`, when];
  if (p.summary) sum.push('', p.summary);
  if (p.people.length > 0) {
    sum.push('', '## Updates');
    for (const x of p.people) {
      sum.push('', `**${x.name}**${x.took === null ? '' : ` (${clock(x.took)})`}`);
      sum.push(...(x.update ? x.update.split('\n').map((l) => l.trimEnd()).filter(Boolean) : ['Spoke, with no written update.']));
    }
  }
  if (p.notes?.length) {
    sum.push('', '## Asked of the agent');
    for (const n of p.notes) sum.push('', `**${n.by}:** ${n.asked}`, ...n.answer.split('\n').map((l) => l.trimEnd()));
  }
  const tasks = [`# Tasks: ${name}`, when, ''];
  if (p.items.length === 0) tasks.push('Nothing was raised.');
  for (const i of p.items) tasks.push(`- [ ] ${kindName(i.kind)}, ${i.from}${i.kind === 'question' && i.to ? ` to ${i.to}` : ''}: ${i.text}`);
  const said: string[] = [];
  let last = '';
  for (const l of p.lines ?? []) {
    if (l.name === last && said.length > 0) said[said.length - 1] += ` ${l.text}`;
    else said.push(`**${l.name}:** ${l.text}`);
    last = l.name;
  }
  const words = [`# Transcript: ${name}`, when, '', said.length > 0 ? said.join('\n\n') : 'Transcription was off.'];
  return { summary: `${sum.join('\n')}\n`, transcript: `${words.join('\n')}\n`, tasks: `${tasks.join('\n')}\n` };
}

/** A kept standup's transcript as text: one paragraph for each stretch one person spoke. */
export function pastTranscript(p: Past): string {
  const out: string[] = [];
  let last = '';
  for (const l of p.lines ?? []) {
    if (l.name === last && out.length > 0) out[out.length - 1] += ` ${l.text}`;
    else out.push(`${l.name}: ${l.text}`);
    last = l.name;
  }
  return out.join('\n\n');
}

/**
 * Whether a question opens with the note taker's name: "Hey Lobby, what is left?", "OK Lobby what is left", or the
 * name first with a pause after it, "Lobby, what is left?". Gives back what follows the name, '' when only the name
 * was said, or null when it does not open with it. The name alone in a sentence ("Lobby crashed again") is not one.
 */
const OPENERS = 'who|whose|what|what\'s|when|where|why|how|which|can you|could you|would you|will you|do you|did you|are you|tell|show|give|list|summari[sz]e|remind|read|find|check|explain|go on|say more|stop|never ?mind|cancel|quiet|thanks|thank you|please';
export function calledBy(text: string, name: string): string | null {
  // It answers to what it is, too: "note taker, what is left?".
  const own = name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const mine = own ? calledAs(text, own) : null;
  return mine !== null ? mine : calledAs(text, 'note[\\s-]*taker');
}

// n is the name as a pattern.
function calledAs(text: string, n: string): string | null {
  // Speech is often written down with no comma after the name, so the name followed by a word that opens a question
  // or a request counts too ("Lobby who is blocked today"); "Lobby is down" and "Lobby crashed" still do not.
  const m = new RegExp(`(?:^|[.!?]\\s+)(?:(?:hey|hi|ok|okay)[,\\s]+${n}(?![\\w'])[\\s,.!?:]*|${n}\\s*[,:]\\s*|${n}\\s+(?=(?:${OPENERS})\\b))([^]*)$`, 'i').exec(text.trim());
  return m ? m[1]!.trim() : null;
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * A few words said to the note taker that need no thinking: what it says back at once, and whether it should stop
 * what it is answering. Null for anything that is a question.
 */
export function smallTalk(text: string): { say: string; stop: boolean } | null {
  const t = plain(text);
  if (/^(stop|never ?mind|cancel( that)?|that's enough|that is enough|be quiet|quiet|shush|not now)( please)?$/.test(t)) return { say: 'Okay.', stop: true };
  if (/^((ok|okay|great|perfect|got it|nice) )?(thanks|thank you|thanks a lot|thank you very much|cheers|appreciate it)$/.test(t)) return { say: 'Anytime.', stop: false };
  if (/^(hi|hello|good (morning|afternoon|evening)|are you there|you there|can you hear (me|us))$/.test(t)) return { say: 'I’m here.', stop: false };
  return null;
}

/** About how long a voice takes to say a text, in milliseconds: people hear about 160 words a minute. */
export const speakMs = (text: string) => Math.round((text.split(/\s+/).filter(Boolean).length / 160) * 60_000);

/** What was said, as text to paste: one paragraph for each stretch one person spoke. */
export function transcriptText(lines: Line[]): string {
  const out: string[] = [];
  let last = -1;
  for (const l of lines) {
    if (l.live) continue;
    if (l.p === last) out[out.length - 1] += ` ${l.text}`;
    else out.push(`${l.name}: ${l.text}`);
    last = l.p;
  }
  return out.join('\n\n');
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const KIND: Record<Kind, string> = { task: 'Task', blocker: 'Blocker', question: 'Question', 'heads-up': 'Heads-up' };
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
  for (const n of p.notes ?? []) lines.push('', `Note taker, asked by ${n.by}: ${n.asked}`, ...n.answer.split('\n').map((l) => l.trimEnd()));
  return lines.join('\n');
}
