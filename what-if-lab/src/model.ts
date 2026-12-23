// A decision as a model: what is unsure, what could happen, and the sums that turn both into an outcome over time.
// The person's agent writes it, so everything about it is checked here before it is used, and hundreds of futures are
// drawn from it with the same random numbers every time: a change on screen is the change made, never a new roll.
import { languageOf } from "./language";
import { BUILT_INS, compile, Fn, Frame, FUNCTIONS } from "./formula";

export interface Doubt { id: string; label: string; before?: string; after?: string; min: number; max: number; low: number; high: number; whole?: boolean; why?: string }
export interface Setting { id: string; label: string; value: number; before?: string; after?: string }
export interface Choice { label: string; set: Setting[] }
export interface Part { id: string; label: string; start?: string; formula: string }
export interface Effect { on: string; times?: number; plus?: number; from: number; to: number }
export interface Surprise { label: string; effects: Effect[] }
export interface Model {
  title: string;
  question: string;
  time: { unit: "day" | "week" | "month" | "quarter" | "year"; steps: number };
  outcome: { label: string; before?: string; after?: string; better: "more" | "less"; start: string; formula: string };
  goal: { value: number; name: string; words: string };
  doubts: Doubt[];
  choices?: Choice[];
  parts?: Part[];
  surprises: Surprise[];
  notes?: string[];
}
/** What the person has set on a model: each doubt's range, the goal, the choice, and the surprises thrown in, each
 *  with how many steps later (or sooner) than the model says it hits. */
export interface Now { ranges: Record<string, [number, number]>; goal: number; choice: number; on: { i: number; shift: number }[] }

/** How many futures are drawn. */
export const N = 400;
const LIMITS = { doubts: 8, choices: 4, parts: 16, surprises: 12, effects: 6, steps: 120 };

// --- Reading what an agent wrote ---

type Raw = Record<string, unknown>;
const obj = (v: unknown, what: string): Raw => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error(`${what} must be an object.`);
  return v as Raw;
};
const list = (v: unknown, what: string, max: number, min = 0): unknown[] => {
  if (v === undefined || v === null) v = [];
  if (!Array.isArray(v)) throw new Error(`${what} must be a list.`);
  if (v.length < min) throw new Error(`${what} must hold at least ${min}.`);
  if (v.length > max) throw new Error(`${what} may hold at most ${max}.`);
  return v;
};
const text = (v: unknown, what: string, max: number): string => {
  if (typeof v !== "string" || v.trim() === "") throw new Error(`${what} must be a text.`);
  const s = v.replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
};
const maybe = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() !== "" ? v.replace(/\s+/g, " ").trim().slice(0, max) : undefined);
const num = (v: unknown, what: string): number => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > 1e15) throw new Error(`${what} must be a number.`);
  return n;
};
const formula = (v: unknown, what: string): string => {
  const s = typeof v === "number" ? String(v) : v;
  if (typeof s !== "string" || s.trim() === "") throw new Error(`${what} must be a formula.`);
  if (s.length > 600) throw new Error(`${what} is too long.`);
  return s.trim();
};
const units = (r: Raw): { before?: string; after?: string } => {
  const before = maybe(r.before, 6), after = maybe(r.after, 16);
  return { ...(before ? { before } : {}), ...(after ? { after } : {}) };
};

export function readSurprise(v: unknown, model: Pick<Model, "time" | "doubts" | "choices" | "parts">, what = "The surprise"): Surprise {
  const r = obj(v, what), label = text(r.label, `${what}'s label`, 48);
  const known = new Set(["outcome", ...model.doubts.map((d) => d.id), ...(model.choices?.[0]?.set ?? []).map((s) => s.id), ...(model.parts ?? []).map((p) => p.id)]);
  const effects = list(r.effects, `${what}'s effects`, LIMITS.effects, 1).map((e) => {
    const x = obj(e, `An effect of "${label}"`), on = text(x.on, `"on" in "${label}"`, 40);
    if (!known.has(on)) throw new Error(`"${label}" acts on "${on}", which is not a doubt, a setting, a part or "outcome".`);
    const times = x.times === undefined || x.times === null ? undefined : num(x.times, `"times" in "${label}"`);
    const plus = x.plus === undefined || x.plus === null ? undefined : num(x.plus, `"plus" in "${label}"`);
    if (times === undefined && plus === undefined) throw new Error(`An effect of "${label}" needs "times" or "plus".`);
    const from = Math.round(clamp(x.from === undefined || x.from === null ? 1 : num(x.from, `"from" in "${label}"`), 1, model.time.steps));
    // Left out, a change to the outcome itself is one jump, and a change to anything else lasts.
    const to = Math.round(clamp(x.to === undefined || x.to === null ? (on === "outcome" ? from : model.time.steps) : num(x.to, `"to" in "${label}"`), from, model.time.steps));
    return { on, ...(times !== undefined ? { times } : {}), ...(plus !== undefined ? { plus } : {}), from, to };
  });
  return { label, effects };
}

/** Reads a model, or throws with a sentence that says what is wrong with it, for the agent that wrote it. */
export function readModel(v: unknown): Model {
  const r = obj(v, "The model"), names = new Set<string>();
  const id = (x: unknown, what: string): string => {
    if (typeof x !== "string" || !/^[a-z][a-zA-Z0-9_]{0,39}$/.test(x)) throw new Error(`${what} needs an id of letters, digits and underscores that starts with a small letter.`);
    if (x === "outcome" || BUILT_INS.includes(x) || Object.hasOwn(FUNCTIONS, x)) throw new Error(`"${x}" is a name the formulas already use; call it something else.`);
    if (names.has(x)) throw new Error(`Two things are called "${x}".`);
    names.add(x);
    return x;
  };
  const time = obj(r.time, "time");
  if (!["day", "week", "month", "quarter", "year"].includes(time.unit as string)) throw new Error('time.unit must be "day", "week", "month", "quarter" or "year".');
  const steps = Math.round(num(time.steps, "time.steps"));
  if (steps < 4 || steps > LIMITS.steps) throw new Error(`time.steps must be from 4 to ${LIMITS.steps}.`);
  const o = obj(r.outcome, "outcome"), g = obj(r.goal, "goal");

  const doubts = list(r.doubts, "doubts", LIMITS.doubts, 1).map((x): Doubt => {
    const d = obj(x, "A doubt"), did = id(d.id, "A doubt"), label = text(d.label, `The label of "${did}"`, 48);
    let [min, max, low, high] = (["min", "max", "low", "high"] as const).map((k) => num(d[k], `${k} of "${did}"`));
    if (low > high) [low, high] = [high, low];
    min = Math.min(min, low); max = Math.max(max, high);
    if (min === max) throw new Error(`"${did}" needs a max above its min.`);
    return { id: did, label, ...units(d), min, max, low, high, ...(d.whole === true ? { whole: true } : {}), ...(maybe(d.why, 200) ? { why: maybe(d.why, 200) } : {}) };
  });
  const rawChoices = list(r.choices, "choices", LIMITS.choices);
  if (rawChoices.length === 1) throw new Error("choices needs at least two, or leave it out.");
  let keys: string[] | undefined;
  const choices = rawChoices.map((x): Choice => {
    const c = obj(x, "A choice"), label = text(c.label, "A choice's label", 44);
    const set = list(c.set, `"set" of "${label}"`, 12, 1).map((y): Setting => {
      const s = obj(y, `A setting of "${label}"`);
      const sid = keys ? String(s.id) : id(s.id, `A setting of "${label}"`);
      return { id: sid, label: text(s.label ?? sid, "A setting's label", 72), value: num(s.value, `The value of "${sid}"`), ...units(s) };
    });
    const mine = set.map((s) => s.id);
    if (!keys) keys = mine;
    else if (mine.length !== keys.length || new Set(mine).size !== mine.length || !mine.every((k) => keys!.includes(k))) throw new Error(`Every choice must set the same ids: ${keys.join(", ")}.`);
    // (in the first choice's order, which is the order the names are kept in)
    return { label, set: keys.map((k) => set.find((s) => s.id === k)!) };
  });
  const parts = list(r.parts, "parts", LIMITS.parts).map((x): Part => {
    const p = obj(x, "A part"), pid = id(p.id, "A part");
    return { id: pid, label: text(p.label ?? pid, `The label of "${pid}"`, 48), ...(p.start !== undefined && p.start !== null ? { start: formula(p.start, `The start of "${pid}"`) } : {}), formula: formula(p.formula, `The formula of "${pid}"`) };
  });
  const model: Model = {
    title: text(r.title ?? r.question, "title", 32),
    question: text(r.question, "question", 140),
    time: { unit: time.unit as Model["time"]["unit"], steps },
    outcome: { label: text(o.label, "outcome.label", 40), ...units(o), better: o.better === "less" ? "less" : "more", start: formula(o.start ?? 0, "outcome.start"), formula: formula(o.formula, "outcome.formula") },
    goal: { value: num(g.value, "goal.value"), name: text(g.name, "goal.name", 28), words: text(g.words ?? g.name, "goal.words", 60) },
    doubts,
    ...(choices.length ? { choices } : {}),
    ...(parts.length ? { parts } : {}),
    surprises: [],
  };
  model.surprises = list(r.surprises, "surprises", LIMITS.surprises).map((s) => readSurprise(s, model, "A surprise"));
  const notes = list(r.notes, "notes", 8).map((n) => text(n, "A note", 240));
  if (notes.length) model.notes = notes;

  // Worked out once, so a formula that cannot be read, or that runs away, is found now and not on screen.
  const run = futures(model, startOf(model));
  const all = run.flatMap((f) => [...f.path]);
  if (all.some((n) => Math.abs(n) > 1e15)) throw new Error("The outcome grows without end. Check the outcome's formula.");
  const wide = futures(model, { ...startOf(model), ranges: Object.fromEntries(doubts.map((d) => [d.id, [d.min, d.max] as [number, number]])) }).map(end);
  if (wide.every((n) => n === wide[0])) throw new Error("The outcome is the same in every future. Its formula must use the doubts.");
  return model;
}

export const startOf = (m: Model): Now => ({ ranges: Object.fromEntries(m.doubts.map((d) => [d.id, [d.low, d.high] as [number, number]])), goal: m.goal.value, choice: 0, on: [] });

/** Fits saved settings to a model that may have changed under them. */
export function fitNow(m: Model, now: Partial<Now> | undefined): Now {
  const start = startOf(m);
  if (!now) return start;
  for (const d of m.doubts) {
    const r = now.ranges?.[d.id];
    if (Array.isArray(r) && r.length === 2 && r.every(Number.isFinite)) start.ranges[d.id] = [Math.min(r[0], r[1]), Math.max(r[0], r[1])];
  }
  if (Number.isFinite(now.goal)) start.goal = now.goal!;
  start.choice = clamp(Math.floor(Number(now.choice) || 0), 0, Math.max(0, (m.choices?.length ?? 1) - 1));
  start.on = (now.on ?? []).filter((o, k, all) => m.surprises[o.i] && all.findIndex((x) => x.i === o.i) === k).map((o) => ({ i: o.i, shift: Math.round(o.shift) || 0 }));
  return start;
}

/** The model with what the person set written into it, for the agent to read. */
export function bake(m: Model, now: Now): Model {
  return {
    ...m,
    goal: now.goal === m.goal.value ? m.goal : { value: now.goal, name: "Your goal", words: `end ${m.outcome.better === "less" ? "at or below" : "at or above"} ${show(now.goal, m.outcome)}` },
    doubts: m.doubts.map((d) => { const [low, high] = now.ranges[d.id]; return { ...d, low, high, min: Math.min(d.min, low), max: Math.max(d.max, high) }; }),
  };
}

// --- The futures ---

/** One future: where each doubt fell, by its place in the model, and the outcome at every step from 0. */
export interface Future { u: number[]; x: number[]; path: Float64Array }

/** A number from 0 to 1 that depends only on its three seeds. */
export function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const seedOf = (s: string) => { let h = 7; for (const c of s) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return h; };

/** A doubt's draws, one per future, spread evenly over its range (one in each 400th) and shuffled, then bent so the
 *  middle of a range is likelier than its ends. Kept by the doubt's id, so another doubt never moves them. */
const drawn = new Map<string, Float64Array>();
function draws(id: string): Float64Array {
  let d = drawn.get(id);
  if (!d) {
    const s = seedOf(id), order = Array.from({ length: N }, (_, j) => j).sort((a, b) => hash(s, a, 1) - hash(s, b, 1));
    d = new Float64Array(N);
    order.forEach((j, k) => { const u = (k + hash(s, j, 2)) / N; d![j] = u < 0.5 ? Math.sqrt(u / 2) : 1 - Math.sqrt((1 - u) / 2); });
    drawn.set(id, d);
  }
  return d;
}
const lucky = new Map<number, Float32Array>();
function luck(j: number): Float32Array {
  let l = lucky.get(j);
  if (!l) lucky.set(j, l = Float32Array.from({ length: LIMITS.steps + 1 }, (_, t) => Math.sqrt(-2 * Math.log(1 - hash(j, t, 11))) * Math.cos(2 * Math.PI * hash(j, t, 12))));
  return l;
}

interface Ready { names: Map<string, number>; parts: { at: number; start: Fn | null; fn: Fn }[]; start: Fn; fn: Fn; out: number }
const compiled = new WeakMap<Model, Ready>();
function ready(m: Model): Ready {
  const had = compiled.get(m);
  if (had) return had;
  const names = new Map<string, number>();
  for (const id of [...m.doubts.map((d) => d.id), ...(m.choices?.[0]?.set ?? []).map((s) => s.id), ...(m.parts ?? []).map((p) => p.id), "outcome"]) names.set(id, names.size);
  let sites = 0;
  const read = (source: string, what: string) => {
    try { return compile(source, names, () => sites++); } catch (e) { throw new Error(`The formula of ${what} cannot be read: ${(e as Error).message}. It is: ${source}`); }
  };
  const r: Ready = {
    names, out: names.get("outcome")!,
    parts: (m.parts ?? []).map((p) => ({ at: names.get(p.id)!, start: p.start === undefined ? null : read(p.start, `the start of ${p.id}`), fn: read(p.formula, p.id) })),
    start: read(m.outcome.start, "the outcome's start"), fn: read(m.outcome.formula, "the outcome"),
  };
  compiled.set(m, r);
  return r;
}

/** When an effect of a surprise is on, with the person's shift: it keeps its length and stays in the time there is,
 *  and one that lasts to the end still does. */
export function span(m: Model, e: Effect, shift: number): [number, number] {
  const from = clamp(e.from + shift, 1, m.time.steps);
  return [from, e.to >= m.time.steps ? m.time.steps : Math.min(m.time.steps, e.to - e.from + from)];
}

/** Every future of the model as the person has it set. count: how many to draw, for a quick look. */
export function futures(m: Model, now: Now, choice = now.choice, count = N): Future[] {
  const r = ready(m), T = m.time.steps, sets = (m.choices?.[choice]?.set ?? []).map((s) => s.value), D = m.doubts.length;
  const effects = now.on.flatMap(({ i, shift }) => m.surprises[i].effects.map((e) => {
    const [from, to] = span(m, e, shift);
    return { at: r.names.get(e.on)!, times: e.times ?? 1, plus: e.plus ?? 0, from, to };
  }));
  // A surprise on a doubt or a setting changes it while it lasts; on a part or the outcome, it changes what came out.
  const inputs = effects.filter((e) => e.at < D + sets.length), later = effects.filter((e) => e.at >= D + sets.length);
  const base = new Float64Array(D + sets.length);
  const all: Future[] = [];
  for (let j = 0; j < count; j++) {
    const u = m.doubts.map((d) => draws(d.id)[j]);
    const x = m.doubts.map((d, k) => { const [a, b] = now.ranges[d.id], v = a + (b - a) * u[k]; return d.whole ? Math.round(v) : v; });
    x.forEach((v, k) => { base[k] = v; });
    sets.forEach((v, k) => { base[D + k] = v; });
    const f: Frame = { v: new Float64Array(r.names.size), t: 0, steps: T, luck: 0, draw: (s) => hash(j, f.t, 100 + s) }, luckOf = luck(j);
    f.v.set(base);
    for (const p of r.parts) if (p.start) f.v[p.at] = sane(p.start(f), 0);
    const path = new Float64Array(T + 1);
    f.v[r.out] = path[0] = sane(r.start(f), 0);
    for (let t = 1; t <= T; t++) {
      f.t = t; f.luck = luckOf[t];
      f.v.set(base);
      for (const e of inputs) if (t >= e.from && t <= e.to) f.v[e.at] = f.v[e.at] * e.times + e.plus;
      const settle = (at: number, v: number) => {
        let n = sane(v, f.v[at]);
        for (const e of later) if (e.at === at && t >= e.from && t <= e.to) n = n * e.times + e.plus;
        f.v[at] = n;
      };
      for (const p of r.parts) settle(p.at, p.fn(f));
      settle(r.out, r.fn(f));
      path[t] = f.v[r.out];
    }
    all.push({ u, x, path });
  }
  return all;
}
const sane = (n: number, instead: number) => (Number.isFinite(n) ? n : instead);

// --- What they say ---

export const end = (f: Future) => f.path[f.path.length - 1];
export const good = (m: Model, goal: number, v: number) => (m.outcome.better === "less" ? v <= goal : v >= goal);
/** Out of 100 futures, how many reach the goal. A few that do or do not are never rounded away to none or all. */
export const odds = (m: Model, goal: number, fs: Future[]): number => share(m, goal, fs.map(end));
function share(m: Model, goal: number, ends: number[]): number {
  const n = ends.filter((v) => good(m, goal, v)).length / ends.length * 100;
  return n > 0 && n < 1 ? 1 : n > 99 && n < 100 ? 99 : Math.round(n);
}
/** The middle half of where futures end, and the middle one. */
export function middle(fs: Future[]): { low: number; mid: number; high: number } {
  const e = fs.map(end).sort((a, b) => a - b), at = (q: number) => e[Math.min(e.length - 1, Math.floor(q * e.length))];
  return { low: at(0.25), mid: at(0.5), high: at(0.75) };
}
/** Where every future ends with one doubt held at the low end of its range, and at the high end, for each doubt. All
 *  else stays as it was in each future, so the difference is that doubt's own doing: none at all when nothing uses it. */
export type Held = { low: number[]; high: number[] }[];
export const held = (m: Model, now: Now): Held => m.doubts.map((_, k) => holdOne(m, now, k));
export function holdOne(m: Model, now: Now, k: number): Held[number] {
  const { id } = m.doubts[k], [a, b] = now.ranges[id], at = (v: number) => futures(m, { ...now, ranges: { ...now.ranges, [id]: [v, v] } }).map(end), low = at(a);
  return { low, high: a === b ? low : at(b) };
}
/** For each doubt: the odds if it is at its low end and at its high end, and how far that moves the middle of the ends. */
export function swings(m: Model, goal: number, h: Held): { low: number; high: number; moves: number }[] {
  const mean = (e: number[]) => e.reduce((t, v) => t + v, 0) / e.length;
  return h.map(({ low, high }) => ({ low: share(m, goal, low), high: share(m, goal, high), moves: Math.abs(mean(high) - mean(low)) }));
}
/** Whether a doubt changes the odds enough to say so. */
export const sways = (s: { low: number; high: number }) => Math.abs(s.high - s.low) >= 4;
/** Which doubt matters most: the one that changes the odds most, or, where none does (a goal met or missed in every
 *  future), the one that moves the end furthest. -1 when none is unsure. */
export function mattersMost(s: { low: number; high: number; moves: number }[]): number {
  const by = s.some(sways) ? (x: (typeof s)[number]) => Math.abs(x.high - x.low) : (x: (typeof s)[number]) => x.moves, most = Math.max(...s.map(by));
  return most > 0 ? s.findIndex((x) => by(x) === most) : -1;
}

// --- Words ---

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** A number with its unit, short enough to read at a glance: $18.5k, 240 pages, 3.5. */
export function show(v: number, unit: { before?: string; after?: string } = {}): string {
  const a = Math.abs(v);
  const n = a >= 999_500 ? `${trim(a / 1e6, a >= 1e7 ? 0 : 1)}M` : a >= 9_950 ? `${trim(a / 1e3, a >= 99_950 ? 0 : 1)}k` : a >= 100 ? Math.round(a).toLocaleString("en-US") : trim(a, a >= 10 ? 1 : 2);
  const after = unit.after ? (/^[\p{L}]/u.test(unit.after) ? ` ${unit.after}` : unit.after) : "";
  return `${v < 0 && n !== "0" ? "−" : ""}${unit.before ?? ""}${n}${after}`;
}
const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)));
/** A step a hand can feel: 1, 2 or 5 times a power of ten, near one hundredth of the span. */
export function niceStep(range: number, parts = 100): number {
  const raw = Math.max(range, 1e-9) / parts, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}
export const snap = (v: number, step: number) => Number((Math.round(v / step) * step).toPrecision(12));
export const stepOf = (d: Doubt) => (d.whole ? 1 : niceStep(d.max - d.min, 150));
const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** How long the futures run, in words: two years, 26 weeks. */
export function length(m: Model, steps = m.time.steps): string {
  let { unit } = m.time as { unit: string }, n = steps;
  if (unit === "month" && n >= 12 && n % 12 === 0) { unit = "year"; n /= 12; }
  if (unit === "quarter" && n % 4 === 0) { unit = "year"; n /= 4; }
  return `${COUNT[n] ?? n} ${unit}${n === 1 ? "" : "s"}`;
}
/** The odds as a sentence after the number: "in 100 futures earn it all back after two years". */
export function goalWords(m: Model, goal: number): string {
  if (goal !== m.goal.value) return ` end ${m.outcome.better === "less" ? "at or below" : "at or above"} ${show(goal, m.outcome)} after ${length(m)}`;
  // The app speaks English: words in another language stand on their own, as a quote, and not inside its sentence.
  const other = (languageOf(m.question) ?? languageOf(m.goal.words) ?? "English") !== "English";
  return other ? `, after ${length(m)}: “${m.goal.words}”` : ` ${m.goal.words} after ${length(m)}`;
}

/** What one future was, as a short story. */
export function story(m: Model, now: Now, f: Future): string {
  const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
  const facts = m.doubts.map((d, k) => `${lower(d.label)} ${show(f.x[k], d)}`).join(", ");
  const unit = m.time.unit, last = end(f), ok = good(m, now.goal, last);
  const worst = m.outcome.better === "less" ? Math.max(...f.path) : Math.min(...f.path), when = f.path.indexOf(worst);
  const reached = f.path.findIndex((v, t) => t > 0 && good(m, now.goal, v));
  const low = when > 0 && when < f.path.length - 1 ? `It is at its worst in ${unit} ${when}, at ${show(worst, m.outcome)}. ` : "";
  const first = good(m, now.goal, f.path[0]) ? "" : reached > 0 ? (ok ? `It reaches your goal in ${unit} ${reached}` : `It touches your goal in ${unit} ${reached}, slips back`) : "It never reaches your goal";
  return `In this future: ${facts}. ${low}${first ? `${first} and ends at` : "It ends at"} ${show(last, m.outcome)}.`;
}
