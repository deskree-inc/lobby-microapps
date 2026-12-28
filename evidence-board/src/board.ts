// The board: its documents, the facts pinned from them, and the strings between facts. Everything here is plain data
// and plain functions, saved in this microapp's own state in Lobby.

/** A document the facts came from. problem says why it could not be read, in words for the person. */
export type Doc = { id: string; name: string; date?: string; problem?: string };
/** found: the quote is in the document word for word. missing: it was looked for and is not. unchecked: nobody looked. */
export type Check = "found" | "missing" | "unchecked";
/** doc is absent on a note the person wrote; source names where an agent outside the board says it read the fact. */
export type Fact = {
  id: string; quote: string; doc?: string; source?: string; where?: string; date?: string; around?: string;
  check: Check; x: number; y: number;
};
/** trust: the fact the person chose to believe, or "both" when they say the two do not really disagree. */
export type Link = { id: string; a: string; b: string; kind: "link" | "clash"; text: string; trust?: string; doubt?: string };
export type Question = { q: string; a: string; facts: string[] };
export type Board = {
  id: string; title: string; updatedAt: number; folder?: true; next: number;
  docs: Doc[]; facts: Fact[]; links: Link[]; questions: Question[];
};
export type BoardEntry = { id: string; title: string; updatedAt: number; facts: number; open: number };
export type Texts = Record<string, string>;

export const MAX_FACTS = 120;
export const MAX_LINKS = 240;

const clip = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
export const newId = (): string => Math.random().toString(36).slice(2, 10);
export const openClashes = (b: Board): Link[] => b.links.filter((l) => l.kind === "clash" && !l.trust);
export const factOf = (b: Board, id: string): Fact | undefined => b.facts.find((f) => f.id === id);
export const docOf = (b: Board, f: Fact): Doc | undefined => b.docs.find((d) => d.id === f.doc);
/** The facts the person decided against: the other side of each settled disagreement. */
export function distrusted(b: Board): Set<string> {
  return new Set(b.links.filter((l) => l.kind === "clash" && l.trust && l.trust !== "both").map((l) => (l.trust === l.a ? l.b : l.a)));
}
export function sourceLine(b: Board, f: Fact): string {
  const name = docOf(b, f)?.name ?? f.source ?? "Your note";
  return f.where ? `${name}, ${f.where}` : name;
}

export function emptyBoard(title: string): Board {
  return { id: newId(), title, updatedAt: Date.now(), next: 1, docs: [], facts: [], links: [], questions: [] };
}

// ---- dates -------------------------------------------------------------------------------------------------------

/** A real day written YYYY-MM-DD, or undefined: an agent's date is only text until it is checked. */
export function day(v: unknown): string | undefined {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? undefined : v;
}
export function dayWords(v: string): string {
  return new Date(`${v}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
export function dayShort(v: string): string {
  return new Date(`${v}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
/** Each day something on the board happened, oldest first. */
export const days = (b: Board): string[] => [...new Set(b.facts.flatMap((f) => (f.date ? [f.date] : [])))].sort();

// ---- finding a quote in its document -----------------------------------------------------------------------------

// What a PDF or a spreadsheet does to a sentence and a person would not call a change: line breaks, curly quotes,
// dashes of any length, a word split at a line's end, the bars this app puts between cells, and its page marks.
function flatten(s: string): { text: string; at: number[] } {
  let text = "";
  const at: number[] = [];
  const put = (c: string, i: number) => { for (const u of c) { text += u; for (let k = 0; k < u.length; k++) at.push(i); } };
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "[") {
      const mark = /^\[(?:page|slide|sheet) [^\]\n]{1,80}\]/.exec(s.slice(i, i + 100));
      if (mark) { i += mark[0].length - 1; if (!text.endsWith(" ")) put(" ", i); continue; }
    }
    if (c === "\u00ad") continue;
    if (c === "-" && /[A-Za-z]/.test(s[i - 1] ?? "") && /^-[ \t]*\r?\n[ \t]*[a-z]/.test(s.slice(i, i + 40))) {
      while (/[\s-]/.test(s[i + 1] ?? "")) i++;
      continue;
    }
    if (/[\s|\u00a0]/.test(c)) { if (!text.endsWith(" ")) put(" ", i); continue; }
    if (/[\u2018\u2019\u201b\u2032]/.test(c)) put("'", i);
    else if (/[\u201c\u201d\u201f\u2033]/.test(c)) put('"', i);
    else if (/[\u2010-\u2015\u2212]/.test(c)) put("-", i);
    else put(c.toLowerCase(), i);
  }
  return { text, at };
}

/** Where a quote stands in a document's text, as start and end, or null when it is not there word for word. */
export function findQuote(doc: string, quote: string): [number, number] | null {
  const q = flatten(quote).text.trim();
  if (q === "") return null;
  const d = flatten(doc);
  const edge = (c: string | undefined) => c === undefined || !/[\p{L}\p{N}]/u.test(c);
  for (let i = d.text.indexOf(q); i >= 0; i = d.text.indexOf(q, i + 1)) {
    // Not in the middle of a word or a number: "$48,200" is not evidence for "8,200".
    if ((edge(q[0]) || edge(d.text[i - 1])) && (edge(q[q.length - 1]) || edge(d.text[i + q.length]))) {
      return [d.at[i]!, d.at[i + q.length - 1]! + 1];
    }
  }
  return null;
}

/** The quote with the words before and after it, for reading it in its place. */
export function inPlace(doc: string, quote: string, room = 220): { before: string; quote: string; after: string } | null {
  const hit = findQuote(doc, quote);
  if (!hit) return null;
  const from = Math.max(0, hit[0] - room), to = Math.min(doc.length, hit[1] + room);
  let before = doc.slice(from, hit[0]), after = doc.slice(hit[1], to);
  if (from > 0) before = `…${before.replace(/^\S*\s/, "")}`;
  if (to < doc.length) after = `${after.replace(/\s\S*$/, "")}…`;
  return { before, quote: doc.slice(hit[0], hit[1]), after };
}

// ---- what the agent writes -----------------------------------------------------------------------------------------

/** Cuts an agent's text into whole lines as it arrives. Each message starts a line of its own. */
export class Lines {
  #rest = "";
  #message = -1;
  constructor(private readonly on: (line: string) => void) {}
  push(text: string, message = 0): void {
    if (message !== this.#message) { this.end(); this.#message = message; }
    this.#rest += text;
    for (let i = this.#rest.indexOf("\n"); i >= 0; i = this.#rest.indexOf("\n")) {
      const line = this.#rest.slice(0, i);
      this.#rest = this.#rest.slice(i + 1);
      this.on(line);
    }
  }
  end(): void {
    if (this.#rest.trim()) this.on(this.#rest);
    this.#rest = "";
  }
}

export function parseLine(line: string): Record<string, unknown> | null {
  const t = line.trim().replace(/,$/, "");
  if (!t.startsWith("{") || !t.endsWith("}")) return null;
  try {
    const v: unknown = JSON.parse(t);
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export type Added = { facts: Fact[]; links: Link[]; changed: boolean };

/**
 * Takes what one agent run writes, line by line, onto a board. The run's own names for facts ("f1") are kept apart
 * from the board's, so two runs never mix; `known` are the board's names the run was told and may string to.
 */
export class Reader {
  #names = new Map<string, string>();
  constructor(private readonly board: Board, private readonly texts: Texts, known: readonly string[] = []) {
    for (const id of known) this.#names.set(id, id);
  }

  id(name: unknown): string | undefined {
    return typeof name === "string" ? this.#names.get(name) : undefined;
  }

  take(row: Record<string, unknown>): Added {
    const b = this.board, none: Added = { facts: [], links: [], changed: false };
    if (typeof row["title"] === "string") {
      const title = clip(row["title"], 80);
      if (!title || b.facts.length > 0) return none;
      b.title = title;
      return { ...none, changed: true };
    }
    if (typeof row["unread"] === "string") {
      const doc = this.#doc(row["unread"]);
      if (!doc || b.facts.some((f) => f.doc === doc.id)) return none;
      doc.problem = isOffice(doc.name) ? "Your agent can't open this kind of file, but this app can: drop it on the board." : clip(row["why"], 160) || "Your agent could not read it.";
      return { ...none, changed: true };
    }
    if ("fact" in row) return this.#fact(row) ?? none;
    if (Array.isArray(row["link"])) return this.#link(row["link"], "link", clip(row["why"], 60)) ?? none;
    if (Array.isArray(row["clash"])) return this.#link(row["clash"], "clash", clip(row["ask"], 100)) ?? none;
    if (typeof row["question"] === "string") {
      const q = clip(row["question"], 90), a = clip(row["answer"], 600);
      const facts = this.ids(row["facts"]);
      if (!q || !a || b.questions.length >= 12 || b.questions.some((o) => o.q === q)) return none;
      b.questions.push({ q, a, facts });
      return { ...none, changed: true };
    }
    if (typeof row["doc"] === "string") {
      const doc = this.#doc(row["doc"]), date = day(row["date"]);
      if (doc && date) doc.date = date;
      return { ...none, changed: doc !== undefined };
    }
    return none;
  }

  ids(v: unknown): string[] {
    return Array.isArray(v) ? [...new Set(v.flatMap((n) => this.id(n) ?? []))] : [];
  }

  // A document by its id, or by its file name; a name nobody gave is a file the agent found in the folder.
  #doc(name: string): Doc | undefined {
    const b = this.board, byId = b.docs.find((d) => d.id === name);
    if (byId) return byId;
    const file = clip(name, 200).split("/").pop() ?? "";
    const same = b.docs.find((d) => d.name === file);
    if (same || !b.folder || !file || b.docs.length >= 200) return same;
    const doc: Doc = { id: `d${b.next++}`, name: file };
    b.docs.push(doc);
    return doc;
  }

  #fact(row: Record<string, unknown>): Added | undefined {
    const b = this.board, name = row["fact"], quote = clip(row["quote"], 240);
    const doc = typeof row["doc"] === "string" ? this.#doc(row["doc"]) : undefined;
    if (typeof name !== "string" || !quote || !doc || this.#names.has(name) || b.facts.length >= MAX_FACTS) return undefined;
    // The same words from the same document are the card already there.
    const twin = b.facts.find((f) => f.doc === doc.id && f.quote.toLowerCase() === quote.toLowerCase());
    if (twin) { this.#names.set(name, twin.id); return undefined; }
    const text = this.texts[doc.id];
    const fact: Fact = { id: `f${b.next++}`, quote, doc: doc.id, check: text === undefined ? "unchecked" : findQuote(text, quote) ? "found" : "missing", x: 0, y: 0 };
    const where = clip(row["where"], 60), date = day(row["date"]), around = clip(row["around"], 500);
    if (where) fact.where = where;
    if (date) fact.date = date;
    if (around && text === undefined) fact.around = around;
    b.facts.push(fact);
    delete doc.problem;
    this.#names.set(name, fact.id);
    return { facts: [fact], links: [], changed: true };
  }

  #link(pair: unknown[], kind: Link["kind"], text: string): Added | undefined {
    const [a, b] = [this.id(pair[0]), this.id(pair[1])];
    if (pair.length !== 2 || !a || !b) return undefined;
    const link = connect(this.board, a, b, kind, text);
    return link ? { facts: [], links: [link], changed: true } : undefined;
  }
}

/** Files an agent refuses to open, and this app reads by itself. */
export const isOffice = (name: string): boolean => /\.(docx|xlsx|xlsm|pptx)$/i.test(name);

/** Ties a string between two facts, or gives undefined when they are the same, unknown, or already tied. */
export function connect(b: Board, from: string, to: string, kind: Link["kind"], text: string): Link | undefined {
  if (from === to || !factOf(b, from) || !factOf(b, to) || b.links.length >= MAX_LINKS) return undefined;
  const old = b.links.find((l) => (l.a === from && l.b === to) || (l.a === to && l.b === from));
  if (old) {
    if (kind !== "clash" || old.kind === "clash") return undefined;
    old.kind = "clash";
    old.text = text || "Can both be true?";
    return old;
  }
  const link: Link = { id: `l${b.next++}`, a: from, b: to, kind, text: text || (kind === "clash" ? "Can both be true?" : "") };
  b.links.push(link);
  return link;
}

export function removeFact(b: Board, id: string): void {
  b.facts = b.facts.filter((f) => f.id !== id);
  b.links = b.links.filter((l) => l.a !== id && l.b !== id);
  for (const q of b.questions) q.facts = q.facts.filter((f) => f !== id);
}

// ---- the board as text ---------------------------------------------------------------------------------------------

/** The board as the agent reads it: the facts by their ids, and what the person has decided. */
export function describe(b: Board): string {
  const lost = distrusted(b);
  return [
    `Board: ${b.title}`,
    ...b.facts.map((f) => JSON.stringify({ fact: f.id, quote: f.quote, from: sourceLine(b, f), ...(f.date ? { date: f.date } : {}), ...(lost.has(f.id) ? { person: "does not trust this one" } : {}) })),
    ...b.links.map((l) => JSON.stringify({ [l.kind]: [l.a, l.b], note: l.text, ...(l.trust ? { settled: l.trust === "both" ? "both can be true" : `trusts ${l.trust}` } : {}) })),
  ].join("\n");
}

/** The board as a report to paste: what disagrees, the story by day, and every source. */
export function report(b: Board): string {
  const say = (f: Fact) => `"${f.quote}" (${sourceLine(b, f)}${f.check === "missing" ? "; NOT found word for word" : ""})`;
  const pair = (l: Link) => [factOf(b, l.a), factOf(b, l.b)] as [Fact, Fact];
  const clashes = b.links.filter((l) => l.kind === "clash"), open = clashes.filter((l) => !l.trust), done = clashes.filter((l) => l.trust);
  const out = [b.title, ""];
  if (open.length) out.push("STILL TO SETTLE", ...open.flatMap((l) => [`- ${l.text}`, ...pair(l).map((f) => `    ${say(f)}`)]), "");
  if (done.length) out.push("SETTLED", ...done.map((l) => {
    const [x, y] = pair(l);
    return l.trust === "both" ? `- ${l.text} Both can be true: ${say(x)} and ${say(y)}` : `- ${l.text} Trusted: ${say(l.trust === x.id ? x : y)}. Not trusted: ${say(l.trust === x.id ? y : x)}`;
  }), "");
  const dated = b.facts.filter((f) => f.date).sort((x, y) => x.date!.localeCompare(y.date!)), rest = b.facts.filter((f) => !f.date);
  if (dated.length) out.push("THE STORY BY DAY", ...dated.map((f) => `- ${dayWords(f.date!)}: ${say(f)}`), "");
  if (rest.length) out.push("OTHER FACTS", ...rest.map((f) => `- ${say(f)}`), "");
  if (b.docs.length) out.push("DOCUMENTS", ...b.docs.map((d) => `- ${d.name}${d.problem ? ` (not read: ${d.problem})` : ""}`));
  return out.join("\n").trim();
}

// ---- saving ----------------------------------------------------------------------------------------------------------

const state = () => window.lobby.state;
export const boardKey = (id: string) => `board.${id}`;
const textKey = (id: string) => `text.${id}`;

export const entry = (b: Board): BoardEntry => ({ id: b.id, title: b.title, updatedAt: b.updatedAt, facts: b.facts.length, open: openClashes(b).length });

// Version 1.0.0 opened on a made-up case and kept it like a board. As long as nothing on it was changed but where its
// cards hang, which this mark of its words tells, it is not a board of the person's; once it was, it is.
const OLD = "sample", OLD_MARK = 1544696318;
function leftOver(b: Board): boolean {
  const words = JSON.stringify([b.title, b.docs, b.facts.map((f) => ({ ...f, x: 0, y: 0 })), b.links, b.questions]);
  let mark = 0;
  for (let i = 0; i < words.length; i++) mark = (Math.imul(mark, 31) + words.charCodeAt(i)) | 0;
  return b.updatedAt === 0 || mark === OLD_MARK;
}
export async function listBoards(): Promise<BoardEntry[]> {
  const all = ((await state().get("boards")) as BoardEntry[] | undefined) ?? [], old = all.some((e) => e.id === OLD) ? await loadBoard(OLD) : undefined;
  return old && leftOver(old) ? all.filter((e) => e.id !== OLD) : all;
}
/** Takes that made-up case out of the state, unless the person changed it. */
export async function clearSample(): Promise<void> {
  const old = await loadBoard(OLD);
  if (old && leftOver(old)) await deleteBoard(OLD);
}
export async function loadBoard(id: string): Promise<Board | undefined> {
  return (await state().get(boardKey(id))) as Board | undefined;
}
export async function loadTexts(id: string): Promise<Texts> {
  return ((await state().get(textKey(id))) as Texts | undefined) ?? {};
}
export async function saveBoard(b: Board, touch = true): Promise<void> {
  if (touch) b.updatedAt = Date.now();
  await state().set(boardKey(b.id), b);
  await state().set("boards", [entry(b), ...(await listBoards()).filter((e) => e.id !== b.id)].sort((x, y) => y.updatedAt - x.updatedAt));
}
export async function saveTexts(id: string, texts: Texts): Promise<void> {
  await state().set(textKey(id), texts);
}
export async function deleteBoard(id: string): Promise<void> {
  await state().set("boards", (await listBoards()).filter((e) => e.id !== id));
  await state().remove(boardKey(id));
  await state().remove(textKey(id));
}
export async function currentId(): Promise<string | undefined> {
  const id = (await state().get("current")) as string | undefined, all = await listBoards();
  return all.some((e) => e.id === id) ? id : all[0]?.id;
}
export const setCurrent = (id: string): Promise<unknown> => state().set("current", id);
