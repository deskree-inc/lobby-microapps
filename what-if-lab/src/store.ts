// The decisions, kept in the microapp's own state: one key each, so two frames changing two decisions never undo each
// other. The tools other agents call are here too, since they change the same things.
import { EXAMPLES } from "./examples";
import {
  bake, clamp, fitNow, futures, length, mattersMost, middle, Model, Now, odds, openChoice, readModel, readSurprise, show, startOf, Surprise, swings,
} from "./model";

export interface Line { who: "you" | "agent"; text: string; at: number }
export interface Decision {
  id: string;
  example?: boolean;
  created: number;
  changed: number;
  model: Model;
  now: Now;
  talk: Line[];
  /** The decision before the agent last changed it, for Undo. */
  before?: { model: Model; now: Now };
}
export const MAX = 60;
const KEY = "d:", LAST = "last", SEEDED = "seeded", EVENT = "decision-changed";
const state = () => window.lobby.state;
type Json = Parameters<typeof window.lobby.state.set>[1];
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Json;

/** What was saved, or null when it is not a decision this version can read. */
function revive(v: unknown): Decision | null {
  try {
    const d = v as Decision, model = readModel(d.model);
    let before: Decision["before"];
    try { if (d.before) { const m = readModel(d.before.model); before = { model: m, now: fitNow(m, d.before.now) }; } } catch { /* nothing to go back to */ }
    return {
      id: String(d.id), ...(d.example ? { example: true } : {}), created: Number(d.created) || 0, changed: Number(d.changed) || 0, model, now: fitNow(model, d.now),
      talk: (Array.isArray(d.talk) ? d.talk : []).filter((l) => l && typeof l.text === "string").map((l) => ({ who: l.who === "you" ? "you" as const : "agent" as const, text: l.text, at: Number(l.at) || 0 })),
      ...(before ? { before } : {}),
    };
  } catch { return null; }
}

/** Every decision: the person's own first, the last made first, then the examples. Puts the examples in the first time. */
export async function readAll(): Promise<Decision[]> {
  if (!(await state().get(SEEDED))) {
    for (const e of EXAMPLES) await state().set(KEY + e.id, json(fromExample(e)));
    await state().set(SEEDED, true);
  }
  const all = await Promise.all((await state().keys()).filter((k) => k.startsWith(KEY)).map((k) => state().get(k)));
  const order = EXAMPLES.map((e) => e.id);
  return all.map(revive).filter((d) => d !== null)
    .sort((a, b) => Number(!!a.example) - Number(!!b.example) || (a.example ? order.indexOf(a.id) - order.indexOf(b.id) : b.created - a.created));
}
const fromExample = (e: { id: string; model: Model }): Decision => ({ id: e.id, example: true, created: 0, changed: 0, model: e.model, now: startOf(e.model), talk: [] });
export async function read(id: string): Promise<Decision | null> { return revive(await state().get(KEY + id)); }

/** Saves a decision and tells the microapp's other frames. from: a name for the frame, so it can skip its own news. */
export async function save(d: Decision, from: string): Promise<void> {
  d.changed = Date.now();
  d.talk = d.talk.slice(-30);
  await state().set(KEY + d.id, json(d));
  tell(d.id, from);
}
export async function add(model: Model, from: string, talk: Line[] = []): Promise<Decision> {
  if ((await state().keys()).filter((k) => k.startsWith(KEY)).length >= MAX) throw new Error(`The lab holds ${MAX} decisions. Delete one first.`);
  const at = Date.now(), d: Decision = { id: `${at.toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, "0")}`, created: at, changed: at, model, now: { ...startOf(model), choice: openChoice(model) }, talk };
  await save(d, from);
  return d;
}
export async function remove(id: string, from: string): Promise<void> { await state().remove(KEY + id); tell(id, from); }
export const lastOpened = async () => (await state().get(LAST)) as string | undefined;
export async function setLast(id: string, from: string): Promise<void> { await state().set(LAST, id); tell(id, from); }

// An older Lobby has no events: the page and the widget then read again when they come back into view.
function tell(id: string, from: string): void { void window.lobby.events?.publish(EVENT, { id, from }).catch(() => undefined); }
export function onChanged(cb: (id: string, from: string) => void): void {
  window.lobby.events?.on("what-if-lab", EVENT, (e) => { const d = e as { id?: string; from?: string }; cb(String(d?.id), String(d?.from)); });
}

// --- What a decision says, for an agent ---

export function results(d: Decision) {
  const { model: m, now } = d, fs = futures(m, now), s = swings(m, now.goal, fs), mid = middle(fs), most = mattersMost(s);
  return {
    odds_in_100: odds(m, now.goal, fs),
    goal: `${m.outcome.label} ${m.outcome.better === "less" ? "at or below" : "at or above"} ${show(now.goal, m.outcome)} after ${length(m)}`,
    middle_half_ends_between: [show(mid.low, m.outcome), show(mid.high, m.outcome)],
    ...(m.choices ? { choices: m.choices.map((c, i) => ({ label: c.label, odds_in_100: odds(m, now.goal, futures(m, now, i)), chosen: i === now.choice })) } : {}),
    matters_most: most < 0 ? null : m.doubts[most].label,
    doubts: m.doubts.map((x, k) => ({ id: x.id, label: x.label, low: now.ranges[x.id][0], high: now.ranges[x.id][1], odds_if_low: s[k].moves ? s[k].low : null, odds_if_high: s[k].moves ? s[k].high : null })),
    surprises: m.surprises.map((x, i) => ({ label: x.label, thrown_in: now.on.some((o) => o.i === i) })),
  };
}

/** The decision as text to paste somewhere. */
export function asText(d: Decision): string {
  const r = results(d), m = d.model;
  return [
    m.question,
    `${r.odds_in_100} in 100 futures reach the goal: ${r.goal}.`,
    `Half of them end between ${r.middle_half_ends_between[0]} and ${r.middle_half_ends_between[1]}.`,
    ...(r.choices ? ["", ...r.choices.map((c) => `${c.label}: ${c.odds_in_100} in 100`)] : []),
    "", "Not sure about:",
    ...m.doubts.map((x) => `- ${x.label}: ${show(d.now.ranges[x.id][0], x)} to ${show(d.now.ranges[x.id][1], x)}${x.label === r.matters_most ? " (matters most)" : ""}`),
    ...(d.now.on.length ? ["", "What happens along the way:", ...d.now.on.map((o) => `- ${m.surprises[o.i].label}`)] : []),
    "", "Worked out from these guesses in What-if lab. It is not a forecast.",
  ].join("\n");
}

/** Puts a surprise on a decision and throws it in; one with the same label is replaced. */
export function putSurprise(d: Decision, s: Surprise): void {
  let i = d.model.surprises.findIndex((x) => x.label.toLowerCase() === s.label.toLowerCase());
  const surprises = [...d.model.surprises];
  if (i < 0) {
    if (surprises.length >= 12) throw new Error("This decision has 12 surprises already.");
    i = surprises.push(s) - 1;
  } else surprises[i] = s;
  d.model = { ...d.model, surprises };
  d.now = { ...d.now, on: [...d.now.on.filter((o) => o.i !== i), { i, shift: 0 }] };
}

/** Serves the tools of lobby.json. Registered before anything waits. */
export function serveTools(from: string): void {
  const found = async (id: unknown): Promise<Decision> => {
    const d = await read(String(id));
    if (!d) throw new Error("There is no decision with that id. Call list_decisions.");
    return d;
  };
  const serve = (name: string, run: (input: Record<string, unknown>) => Promise<unknown>) =>
    document.modelContext.registerTool({
      name,
      // Lobby hides why a call failed, so what the agent can put right is an answer, not an error.
      execute: async (input) => { try { return await run(input as Record<string, unknown>); } catch (e) { return { ok: false, problem: e instanceof Error ? e.message : String(e) }; } },
    });
  serve("create_decision", async (input) => {
    const d = await add(readModel(input), from);
    await setLast(d.id, from);
    return { ok: true, id: d.id, ...results(d) };
  });
  serve("list_decisions", async () => ({
    decisions: (await readAll()).filter((d) => !d.example).map((d) => ({ id: d.id, question: d.model.question, odds_in_100: odds(d.model, d.now.goal, futures(d.model, d.now)), changed: new Date(d.changed).toISOString() })),
  }));
  serve("get_decision", async ({ id }) => { const d = await found(id); return { ok: true, id: d.id, question: d.model.question, ...results(d), model: bake(d.model, d.now) }; });
  serve("add_surprise", async ({ id, label, effects }) => {
    const d = await found(id), was = results(d).odds_in_100;
    putSurprise(d, readSurprise({ label, effects }, d.model));
    await save(d, from);
    return { ok: true, odds_before: was, ...results(d) };
  });
  serve("set_doubt", async ({ id, doubt, low, high }) => {
    const d = await found(id), was = results(d).odds_in_100;
    setRange(d, String(doubt), Number(low), Number(high));
    await save(d, from);
    return { ok: true, odds_before: was, ...results(d) };
  });
}

/** Sets a doubt's range, making room on its slider when the numbers are past its ends. */
export function setRange(d: Decision, id: string, low: number, high: number): void {
  const x = d.model.doubts.find((y) => y.id === id);
  if (!x) throw new Error(`There is no doubt "${id}". There are: ${d.model.doubts.map((y) => y.id).join(", ")}.`);
  if (![low, high].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e15)) throw new Error("low and high must be numbers.");
  const lo = Math.min(low, high), hi = Math.max(low, high);
  if (lo < x.min || hi > x.max) d.model = { ...d.model, doubts: d.model.doubts.map((y) => (y === x ? { ...x, min: Math.min(x.min, lo), max: Math.max(x.max, hi) } : y)) };
  d.now = { ...d.now, ranges: { ...d.now.ranges, [id]: [lo, hi] } };
}
export { clamp };
