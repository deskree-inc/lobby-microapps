// The decision on the table and the rules for where everyone stands: no page and no agent here, so the page, the
// widget, the tools and the unit tests all count the same way. A lean runs from -100 (against) to 100 (for).

export const FACES = ["dana", "omar", "ines", "kai", "ivo"] as const;
export type FaceName = (typeof FACES)[number];
export const SEATS = 5, MAX_QUESTION = 300, MAX_DETAILS = 4000, MAX_FACT = 300, MAX_NAME = 24, MAX_CARES = 200, MAX_FACTS = 40, MAX_TABLES = 40;

/** Something the person said to one adviser, the answer, and how far it moved them. */
export interface Talk { you: string; say: string; shift: number; at: number }
export interface Seat {
  id: string;
  face: FaceName;
  name: string;
  /** What this adviser looks after, in one line. */
  cares: string;
  /** Still at the table: someone who left keeps their place but is not asked or counted. */
  in: boolean;
  /** Where they stood at the start; null until they have answered. */
  base: number | null;
  say: string;
  why: string;
  talk: Talk[];
}
export interface Move { shift: number; say: string }
export interface Fact {
  id: string;
  text: string;
  /** Who brought it: the person, the person's agent, an adviser (their seat's id), or a round of hearing each other. */
  by: "you" | "agent" | "round" | (string & {});
  source?: string;
  /** When it went on the table, in ms; 0 while it is off. */
  on: number;
  /** How each adviser took it, by seat id. Kept when the fact comes off, so putting it back asks nobody again. */
  moves: Record<string, Move>;
  /** What the adviser who asked for this fact said it would do to them. */
  forecast?: { seat: string } & Move;
}
export type Choice = "yes" | "no" | "wait";
export interface Table {
  id: string;
  question: string;
  details: string;
  seats: Seat[];
  facts: Fact[];
  created: number;
  updated: number;
  /** The sample every new person sees: its first answers were written by hand. */
  example?: true;
  decided?: { choice: Choice; why: string; at: number };
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const tidy = (s: string, max: number) => s.trim().replace(/\s+/g, " ").slice(0, max);
export const onTable = (t: Table) => t.facts.filter((f) => f.on).sort((a, b) => a.on - b.on);

/** The sum of everything that moved this adviser, before it is held to the ends of the line. `without`: leave one fact out. */
function raw(t: Table, s: Seat, without?: string): number {
  return (s.base ?? 0) + s.talk.reduce((n, x) => n + x.shift, 0) +
    t.facts.reduce((n, f) => n + (f.on && f.id !== without ? f.moves[s.id]?.shift ?? 0 : 0), 0);
}
export const lean = (t: Table, s: Seat, without?: string) => clamp(raw(t, s, without), -100, 100);
export const stands = (v: number): "for" | "against" | "undecided" => (v > 10 ? "for" : v < -10 ? "against" : "undecided");

/** Records how an adviser took a fact, from where they say they stand now. */
export function took(t: Table, s: Seat, f: Fact, now: number, say: string): void {
  f.moves[s.id] = { shift: clamp(now, -100, 100) - raw(t, s, f.id), say };
}
export function answered(t: Table, s: Seat, you: string, now: number, say: string): void {
  s.talk.push({ you, say, shift: clamp(now, -100, 100) - raw(t, s), at: Date.now() });
}

/** The last thing an adviser said that still counts, and what it answered. */
export function lastWords(t: Table, s: Seat): { say: string; about?: string; you?: string } {
  let best: { say: string; about?: string; you?: string; at: number } = { say: s.say, at: -1 };
  for (const f of t.facts) {
    const m = f.moves[s.id];
    if (f.on && m?.say && f.on > best.at) best = { say: m.say, about: f.text, at: f.on };
  }
  for (const x of s.talk) if (x.at >= best.at) best = { say: x.say, you: x.you, at: x.at };
  const { at: _, ...words } = best;
  return words;
}

/** Puts a fact on the table. The adviser who asked for it moves at once, as they said they would. */
export function putOn(t: Table, f: Fact, now = Date.now()): void {
  f.on = Math.max(now, ...t.facts.map((x) => x.on + 1));
  const c = f.forecast;
  if (c && !f.moves[c.seat]) f.moves[c.seat] = { shift: c.shift, say: c.say };
}

/** The advisers at the table who have not answered: a fact, or the opening question when none is given. */
export function missing(t: Table, f?: Fact): Seat[] {
  return t.seats.filter((s) => s.in && (f ? s.base !== null && !f.moves[s.id] : s.base === null));
}

export function count(t: Table): { yes: number; no: number; open: number; all: number } {
  const v = t.seats.filter((s) => s.in && s.base !== null).map((s) => stands(lean(t, s)));
  return { yes: v.filter((x) => x === "for").length, no: v.filter((x) => x === "against").length, open: v.filter((x) => x === "undecided").length, all: v.length };
}

/** How far a fact is known to move the people at the table, and whom it moves most. */
export function reach(t: Table, f: Fact): { total: number; most?: Seat; shift: number } {
  let total = 0, most: Seat | undefined, shift = 0;
  for (const s of t.seats) {
    if (!s.in) continue;
    const d = f.moves[s.id]?.shift ?? (f.forecast?.seat === s.id ? f.forecast.shift : 0);
    total += Math.abs(d);
    if (Math.abs(d) > Math.abs(shift)) { most = s; shift = d; }
  }
  return { total, most, shift };
}

/** The unknown most worth finding out: the fact off the table that would move people furthest. */
export function nextToCheck(t: Table): { fact: Fact; most: Seat } | undefined {
  const [best] = t.facts.filter((f) => !f.on && f.by !== "round").map((fact) => ({ fact, ...reach(t, fact) })).sort((a, b) => b.total - a.total);
  return best?.most && best.total >= 10 ? { fact: best.fact, most: best.most } : undefined;
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Adds a fact beside the table, or gives back the one that already says the same. */
export function addFact(t: Table, f: Pick<Fact, "text" | "by"> & Partial<Fact>): Fact {
  const text = tidy(f.text, MAX_FACT).replace(/\.$/, "");
  if (!text) throw new Error("Write the fact first.");
  const same = f.by === "round" ? undefined : t.facts.find((x) => plain(x.text) === plain(text));
  if (same) return same;
  if (t.facts.length >= MAX_FACTS) throw new Error(`A table holds at most ${MAX_FACTS} facts. Remove one first.`);
  const added: Fact = { on: 0, moves: {}, ...f, id: newId(), text };
  t.facts.push(added);
  return added;
}

export interface Role { name: string; cares: string }
export const ROLES: Role[] = [
  { name: "Money", cares: "What it costs, what it brings in, and what happens if the numbers are wrong." },
  { name: "Law", cares: "Rules, contracts, permits and who is liable." },
  { name: "People", cares: "The people who will live with this every day, and how they will take it." },
  { name: "Practical", cares: "Whether it can really be done: time, hands, tools and the order of steps." },
  { name: "Skeptic", cares: "What everyone else is too hopeful about, and how this fails." },
  { name: "Customers", cares: "What the people who pay will notice, like or leave over." },
  { name: "Team", cares: "The workload, morale and skills of the people doing the work." },
  { name: "Family", cares: "Home life: time together, stress, and who picks up the slack." },
  { name: "Health", cares: "Safety, rest, and what this does to body and mind." },
  { name: "Future you", cares: "How this will look in ten years, and what you would regret." },
  { name: "Ethics", cares: "Whether it is fair, and to whom it is not." },
  { name: "Safety", cares: "What could hurt someone, how likely it is and how to prevent it." },
  { name: "Neighbors", cares: "Everyone nearby who has no vote but feels the effects." },
  { name: "Reputation", cares: "How this looks from outside, and whether trust grows or shrinks." },
];

export function newTable(question: string, details: string, roles: Role[]): Table {
  const at = Date.now();
  return {
    id: newId(), question: tidy(question, MAX_QUESTION), details: details.trim().slice(0, MAX_DETAILS), facts: [], created: at, updated: at,
    seats: Array.from({ length: SEATS }, (_, i) => roles[i] ?? ROLES[i]).map((r, i) => ({
      id: `s${i}`, face: FACES[i], name: tidy(r.name, MAX_NAME) || ROLES[i].name, cares: tidy(r.cares, MAX_CARES), in: true, base: null, say: "", why: "", talk: [],
    })),
  };
}

/** Fills a short list of roles up to five with the usual ones that are not on it yet. */
export function fiveRoles(given: { name: string; cares?: string }[] = []): Role[] {
  const named = given.map((r) => ({ name: tidy(r.name, MAX_NAME), cares: tidy(r.cares ?? "", MAX_CARES) })).filter((r) => r.name).slice(0, SEATS);
  const has = new Set(named.map((r) => plain(r.name)));
  return [...named, ...ROLES.filter((r) => !has.has(plain(r.name)))].slice(0, SEATS);
}

export const CHOICES: Record<Choice, string> = { yes: "Go ahead", no: "Don't do it", wait: "Not yet" };

/** One line that sums the table up. */
export function verdict(t: Table): string {
  const c = count(t);
  if (!c.all) return "";
  return c.yes === c.all ? (c.all === 1 ? "The only adviser left is for it." : `All ${c.all} are for it.`) : c.no === c.all ? (c.all === 1 ? "The only adviser left is against it." : `All ${c.all} are against it.`) : `${c.yes} of ${c.all} ${c.yes === 1 ? "is" : "are"} for it.`;
}

/** The whole table as plain text, to paste into a message or a document. */
export function writeUp(t: Table): string {
  const lines = [t.question, ""];
  if (t.decided) lines.push(`Decision: ${CHOICES[t.decided.choice]}${t.decided.why ? `. ${t.decided.why}` : ""}`, "");
  lines.push(verdict(t), "", "Where the advisers stand");
  for (const s of t.seats.filter((x) => x.in && x.base !== null)) lines.push(`- ${s.name} (${stands(lean(t, s))}): ${lastWords(t, s).say}`);
  const on = onTable(t).filter((f) => f.by !== "round");
  if (on.length) {
    lines.push("", "Taken as true");
    for (const f of on) {
      const { most, shift } = reach(t, f);
      lines.push(`- ${f.text}${f.source ? ` (${f.source})` : ""}${most && Math.abs(shift) >= 5 ? `. Moved ${most.name} ${shift > 0 ? "towards" : "away from"} yes.` : ""}`);
    }
  }
  const off = t.facts.filter((f) => !f.on && f.by !== "round");
  if (off.length) lines.push("", "Still to find out", ...off.map((f) => `- ${f.text}?`));
  if (t.example) lines.push("", "This is the sample table: its first answers were written by hand.");
  return lines.join("\n");
}
