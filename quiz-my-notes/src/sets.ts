// The sets of questions, when each question comes back, and the saved state. No page code here, so the unit tests, the
// page and the widget run the same rules.

/** Days until a question comes back, one step further each time it is answered right on the day it is due. */
export const STEPS = [1, 3, 7, 14, 30, 60] as const;
export const STEP_NAMES = ["1 day", "3 days", "1 week", "2 weeks", "1 month", "2 months"] as const;
/** From this step on, a question counts as learned. */
export const LEARNED = 3;
export const NEW_PER_DAY = 10;
export const ROUND = 10;
export const COLORS = 6;

export type Question = {
  id: string;
  q: string;
  right: string;
  wrong: string[];
  why: string;
  /** The line of the notes the answer rests on, with a little of what stands around it. Empty when it has none. */
  quote: string;
  around: [string, string];
  /** Where the line is: a file name, with its page. */
  from: string;
  /** Which of STEPS it is on, or null while it has never been answered. */
  step: number | null;
  due: string | null;
  misses: number;
  seen: number;
  /** Set when it did not come from the person's own notes. */
  by?: "agent" | "quiz";
};
export type NoteFile = { path: string; modified: number };
export type StudySet = { id: string; name: string; color: number; made: number; files: NoteFile[]; doubts: { quote: string; why: string; from: string }[]; qs: Question[]; sample?: true };
/** How many new questions were started on a day. */
export type Day = { date: string; fresh: number };
export type Grade = "right" | "guess" | "wrong";

const two = (n: number) => String(n).padStart(2, "0");
/** The person's own calendar day, as YYYY-MM-DD, which sorts as text. */
export const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

export const isNew = (q: Question) => q.step === null;
export const isDue = (q: Question, today: string) => q.due !== null && q.due <= today;

/** The question after an answer. Answering ahead of its day never moves it further, so cramming cannot fake it. */
export function graded(q: Question, how: Grade, today: string): Question {
  const at = { ...q, seen: q.seen + 1 };
  if (how === "wrong") return { ...at, misses: q.misses + 1, step: 0, due: addDays(today, STEPS[0]) };
  if (q.step !== null && !isDue(q, today)) return at;
  // A lucky guess is seen again tomorrow, without counting as a miss.
  const step = how === "guess" ? 0 : q.step === null ? 1 : Math.min(q.step + 1, STEPS.length - 1);
  return { ...at, step, due: addDays(today, STEPS[step]!) };
}

export type Card = { set: string; q: Question };
const cards = (sets: readonly StudySet[]): Card[] => sets.flatMap((s) => s.qs.map((q) => ({ set: s.id, q })));
export function shuffled<T>(list: readonly T[], random: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** What waits today: every question due, and new ones up to the day's allowance, taken from each set in turn. */
export function waiting(sets: readonly StudySet[], today: string, day: Day | undefined): Card[] {
  const due = cards(sets).filter((c) => isDue(c.q, today)).sort((a, b) => a.q.due!.localeCompare(b.q.due!) || b.q.misses - a.q.misses);
  const left = Math.max(0, NEW_PER_DAY - (day?.date === today ? day.fresh : 0));
  const news = sets.map((s) => s.qs.filter(isNew).map((q) => ({ set: s.id, q }))), fresh: Card[] = [];
  for (let i = 0; fresh.length < left && news.some((n) => i < n.length); i++) for (const n of news) if (n[i] && fresh.length < left) fresh.push(n[i]!);
  return [...due, ...fresh];
}
/** For practising one set when nothing in it is due: of the ones asked before, those missed most, then those on the shortest wait. */
export const weakest = (s: StudySet): Card[] => cards([s]).filter((c) => !isNew(c.q)).sort((a, b) => b.q.misses / (b.q.seen + 1) - a.q.misses / (a.q.seen + 1) || (a.q.step ?? -1) - (b.q.step ?? -1));

/** How many questions stand on each step, new ones first. */
export function spread(qs: readonly Question[]): number[] {
  const n = [0, ...STEPS.map(() => 0)];
  for (const q of qs) n[q.step === null ? 0 : q.step + 1]!++;
  return n;
}
export const learned = (s: StudySet) => s.qs.filter((q) => q.step !== null && q.step >= LEARNED).length;

// ---- making and checking questions -----------------------------------------------------------------------------------

export const newId = () => Math.random().toString(36).slice(2, 10);
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export type Draft = { q: unknown; right: unknown; wrong: unknown; why?: unknown; quote?: string; around?: [string, string]; from?: unknown; by?: "agent" | "quiz" };
/** A question fit to ask, or undefined: it needs one right answer and three others that all differ. Letter case only tells
 *  short signs apart, such as CO and Co. */
export function question(d: Draft): Question | undefined {
  const q = line(d.q, 300), right = line(d.right, 160), wrong = (Array.isArray(d.wrong) ? d.wrong : []).map((w) => line(w, 160)).filter(Boolean).slice(0, 3);
  if (!q || !right || wrong.length !== 3 || new Set([right, ...wrong].map((s) => (s.length < 3 ? s : s.toLowerCase()))).size !== 4) return undefined;
  return { id: newId(), q, right, wrong, why: line(d.why, 300), quote: d.quote ?? "", around: d.around ?? ["", ""], from: line(d.from, 160), step: null, due: null, misses: 0, seen: 0, ...(d.by ? { by: d.by } : {}) };
}
const same = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}+\-=<>*/^#%\u2200-\u22ff]+/gu, " ").trim();
export const asksTheSame = (qs: readonly Question[], q: Question) => qs.some((x) => same(x.q) === same(q.q));

// ---- finding a quote in the notes ------------------------------------------------------------------------------------

// Notes copied by an agent keep their words and lose their looks: letter case, line breaks, Markdown marks and the
// shape of quotes. Only words, numbers and the signs that change what a formula says are compared. The signs people
// type in another shape (a dot or a star for times, a bar, a tilde, dots left out) are not.
const KEEP = /[\p{L}\p{N}\p{M}+=<>×÷±√→←↔^/%°\u2200-\u2214\u2218\u221a-\u2222\u2224-\u2235\u2237-\u223b\u223d-\u22c4\u22c6-\u22ed\u22f2-\u22ff-]/u;
// One letter as a reader sees it, with its accents, whether the file holds it as one sign or as several (Korean too).
const LETTER = /[\u1100-\u115f][\u1160-\u11a7]?[\u11a8-\u11ff]?|[\s\S]\p{M}*/uy;
// Scripts that put no space between words, where a word's edge cannot be told from the letters.
const UNSPACED = /[\p{sc=Han}\p{sc=Hira}\p{sc=Kana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;
const WORD = /[\p{L}\p{N}\p{M}]/u, DASH = /[-\u2010-\u2015\u2212\u207b\u208b]/, HANGUL = /\p{sc=Hang}/u, ENDS = /[.,:;!?)\]"'\u2019\u201d\u3002\uff01\uff1a\uff1f]/;
const BULLET = /[ \t]*(?:[-*>#\u2013\u2014]+[ \t]+)+/y, ADDRESS = /\]\([^)\s]{1,400}\)/y, SPACES = /[\s*_`]*/y;
/** The address of a Markdown link, and not the call of a function in code. */
const isAddress = (s: string) => /[:/.#]/.test(s);
/** `at` and `end` say where each sign kept starts and stops in the text. */
type Plain = { s: string; at: number[]; end: number[] };
function plain(text: string): Plain {
  let s = "", last = "";
  const at: number[] = [], end: number[] = [];
  const here = (re: RegExp, i: number) => { re.lastIndex = i; return re.exec(text)?.[0] ?? ""; };
  for (let i = 0; i < text.length; ) {
    const c = text[i]!, before = text[i - 1] ?? "";
    // The dash or number sign that opens a line, and the address in a link.
    const bullet = i === 0 || before === "\n" ? here(BULLET, i) : "", address = c === "]" ? here(ADDRESS, i) : "";
    if (bullet) { i += bullet.length; continue; }
    if (address && isAddress(address)) { i += address.length; continue; }
    const letter = here(LETTER, i), after = i + letter.length;
    // A list copied on one line: its dash, or a quoted line's mark, stands alone after a sentence, a colon or at the start.
    if ((DASH.test(c) || c === ">") && /^\s?$/.test(before) && /^\s?$/.test(text[after] ?? "") && (!last || ENDS.test(last))) { i = after; continue; }
    if (DASH.test(c)) {
      // A dash counts before a number and where a formula starts with it. After a word it is a hyphen, a line's cut or punctuation.
      const next = text[after + here(SPACES, after).length] ?? "";
      if ((WORD.test(last) && /\p{L}|[\ud800-\udfff]/u.test(next)) || (/\p{L}|\p{M}/u.test(before) && !/\d/.test(next))) { i = after; last = c; continue; }
    }
    const point = (c === "." || c === ",") && /\d/.test(before) && /\d/.test(text[after] ?? "");
    for (const x of DASH.test(c) ? "-" : /[\u2044\u2215]/.test(c) ? "/" : letter.normalize("NFKC").toLowerCase()) if (point || KEEP.test(x)) { for (let k = 0; k < x.length; k++) { at.push(i); end.push(after); } s += x; }
    if (c.trim()) last = c;
    i = after;
  }
  return { s, at, end };
}
/** Whether a quote that starts or stops at `i` cuts a word or a number, so it is not one. A letter beside a digit may be
 *  the mark of a footnote, and Korean joins its endings to the word before them. */
function insideWord(text: string, i: number, stops: boolean): boolean {
  const a = /[\s\S]$/u.exec(text.slice(Math.max(0, i - 2), i))?.[0] ?? "", b = /^[\s\S]/u.exec(text.slice(i, i + 2))?.[0] ?? "";
  if (WORD.test(a) && WORD.test(b)) return /\p{N}/u.test(a) === /\p{N}/u.test(b) && !UNSPACED.test(a) && !UNSPACED.test(b) && !(stops && HANGUL.test(a) && HANGUL.test(b));
  // What stands right beside it would turn the meaning round: "non-toxic", "-5 °C", "10⁻³".
  if (stops ? /\d/.test(a) && /^[\u207b^]/.test(b) : /\b(?:non|anti|un)[-\u2010\u2011]$/i.test(text.slice(Math.max(0, i - 5), i)) || (/\d/.test(b) && /(?:^|[^\p{L}\p{N}\p{M})])[-\u2212]$/u.test(text.slice(Math.max(0, i - 2), i)))) return true;
  return (/\d[.,]$/.test(text.slice(Math.max(0, i - 2), i)) && /\d/.test(b)) || (/\d/.test(a) && /^[.,]\d/.test(text.slice(i, i + 2)));
}
export type Doc = { name: string; text: string };
export type Found = { quote: string; around: [string, string]; from: string };
const MARK = /\[(page|slide) (\d+)\]\n/g;
const read = new WeakMap<Doc, Plain>();
/** The notes' own words from one place to another, on one line, without the marks that only shape them. */
const flat = (text: string, from: number, to: number) => (from === 0 || text[from - 1] === "\n" ? "\n" : "").concat(text.slice(from, to)).replace(MARK, "").replace(/\n[ \t]*(?:[-*>#\u2013\u2014]+[ \t]+)+/g, "\n")
  .replace(/(?<![\w)])\*\*|\*\*(?![\w(])|`/g, "").replace(/(?<!\w)__([^_\n]+ [^_\n]+)__(?!\w)/g, "$1")
  .replace(/\[([^[\]]+)(\]\([^)\s]{1,400}\))/g, (m, words: string, address: string) => (isAddress(address) ? words : m)).replace(/\]\([^)\s]{1,400}\)/g, (m) => (isAddress(m) ? "" : m))
  .replace(/([\p{L}\p{M}])[-\u2010\u00ad][ \t]*\r?\n\s*(?=\p{Ll})/gu, "$1").replace(/([\p{L}\p{M}\p{N}][-\u2010])[ \t]*\r?\n\s*(?=\p{L})/gu, "$1").replace(/\s+/g, " ").replace(/^ /, from === 0 || text[from - 1] === "\n" ? "" : " ");

/** Looks a quote up in the notes, word for word, and gives it back as the notes have it, with the words around it. */
export function findQuote(docs: readonly Doc[], wanted: string, first?: string): Found | undefined {
  const w = plain(wanted.trim()).s;
  if (w.length < (UNSPACED.test(w) ? 4 : 8)) return undefined;
  const ordered = first ? [...docs].sort((a, b) => Number(b.name === first) - Number(a.name === first)) : docs;
  for (const d of ordered) {
    const p = read.get(d) ?? plain(d.text.replace(MARK, (m) => " ".repeat(m.length - 1) + "\n"));
    read.set(d, p);
    for (let i = p.s.indexOf(w); i >= 0; i = p.s.indexOf(w, i + 1)) {
      const from = p.at[i]!;
      let to = p.end[i + w.length - 1]!;
      if (insideWord(d.text, from, false) || insideWord(d.text, to, true)) continue;
      // (the full stop or bracket that closes it belongs to it)
      to += /^[*_`]*[.,;:!?)\]”’"']*/.exec(d.text.slice(to, to + 12))![0].length;
      const mark = [...d.text.matchAll(MARK)].filter((m) => m.index <= from).at(-1);
      const before = flat(d.text, Math.max(0, from - 160), from), after = flat(d.text, to, Math.min(d.text.length, to + 160));
      return {
        quote: flat(d.text, from, to).trim().slice(0, 400),
        // (back to the start of the sentence, or to a whole word)
        around: [from > 160 ? before.replace(/^.*[.!?]\s(?=\S)|^\S*\s/, "") : before, d.text.length - to > 160 ? after.replace(/([.!?])\s.*$|\s\S*$/, "$1") : after],
        from: mark ? `${d.name}, ${mark[1]} ${mark[2]}` : d.name,
      };
    }
  }
  return undefined;
}

// ---- the saved state -------------------------------------------------------------------------------------------------

const KEY = "set.";
const isSet = (v: unknown): v is StudySet => typeof v === "object" && v !== null && Array.isArray((v as StudySet).qs) && typeof (v as StudySet).name === "string";
export async function readSet(id: string): Promise<StudySet | undefined> {
  const v = await window.lobby.state.get(KEY + id);
  return isSet(v) ? v : undefined;
}
/** Every set, newest first. */
export async function readSets(): Promise<StudySet[]> {
  const keys = (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY));
  return (await Promise.all(keys.map((k) => readSet(k.slice(KEY.length))))).filter((s) => s !== undefined).sort((a, b) => b.made - a.made);
}
export async function readDay(): Promise<Day | undefined> {
  const v = await window.lobby.state.get("day") as Day | undefined;
  return v && typeof v.date === "string" && typeof v.fresh === "number" ? v : undefined;
}

// One change at a time, each on a fresh read: the page, a round and a tool call may all write the same set.
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const p = last.then(job, job);
  last = p.catch(() => undefined);
  return p;
}
const write = (s: StudySet) => window.lobby.state.set(KEY + s.id, s as never);
export const saveSet = (s: StudySet) => inTurn(() => write(s));
export const removeSet = (id: string) => inTurn(() => window.lobby.state.remove(KEY + id));
export const changeSet = (id: string, change: (s: StudySet) => StudySet) => inTurn(async () => {
  const s = await readSet(id);
  if (!s) return undefined;
  const next = change(s);
  await write(next);
  return next;
});
/** Saves an answer to a question as it stood before it, so an answer changed to a guess replaces the first one. A new
 *  question counts against the day's allowance, once. */
export async function saveAnswer(set: string, before: Question, how: Grade, today: string, correction = false): Promise<StudySet | undefined> {
  const next = await changeSet(set, (s) => ({ ...s, qs: s.qs.map((q) => (q.id === before.id ? graded(before, how, today) : q)) }));
  if (isNew(before) && !correction) await inTurn(async () => { const d = await readDay(); await window.lobby.state.set("day", { date: today, fresh: (d?.date === today ? d.fresh : 0) + 1 }); });
  return next;
}
/** The highlighter used least so far. */
export function nextColor(sets: readonly StudySet[]): number {
  const n = Array.from({ length: COLORS }, (_, c) => sets.filter((s) => s.color === c).length);
  return n.indexOf(Math.min(...n));
}
export const makeSet = (name: string, sets: readonly StudySet[], more: Partial<StudySet> = {}): StudySet => ({ id: newId(), name: line(name, 80) || "My notes", color: nextColor(sets), made: Date.now(), files: [], doubts: [], qs: [], ...more });
