// The rehearsals: what one holds, how it is saved, the tries as a tree of moments, and the tools agents call.
import { CUTS, FEELINGS, HAIRS, SKINS, TOPS, clamp, feelingOf, randomLook, type Feeling, type Look } from "./face";
import { SAMPLES, type Sample } from "./samples";

export type Toughness = "gentle" | "realistic" | "tough";
/** A suggested line. script: the sample's turn and line whose answer was written in advance. */
export type Option = { label: string; line: string; script?: [number, number] };
/** One moment: what the person said (line, "" at the start), what the character answered, and where it left them. */
export type Moment = {
  id: number; parent: number; label: string; line: string; reply: string; thought: string; coach: string;
  mood: number; feeling: Feeling; options: Option[]; over: boolean;
};
export type Review = { headline: string; worked: string[]; turn: { at: number; why: string; better: string } | null; say: string[]; secret: string };
export type Scene = {
  id: string; title: string; name: string; role: string; goal: string; situation: string; secret: string; toughness: Toughness;
  lang: string; look: Look; moments: Moment[]; at: number; review: Review | null; changed: number;
};

export const MAX_SCENES = 60, MAX_MOMENTS = 150;
/** Straight quotes as curly ones: in Lobby's font a straight one looks like a closing quote. */
export const quotes = (s: string) => s.replace(/(^|[\s([{—–-])"/g, "$1“").replace(/"/g, "”").replace(/(^|[\s([{—–-])'([^']*(?:\w'\w[^']*)*)'(?=[\s.,;:!?)”]|$)/g, "$1‘$2’");
export const text = (v: unknown, max: number): string => (typeof v === "string" ? quotes(v.replace(/\s+/g, " ").trim()).slice(0, max) : "");

/** Reads what an agent, a tool call or an older version gave as a look, filling in what is missing or odd. */
export function readLook(v: unknown): Look {
  const o = (v ?? {}) as Record<string, unknown>, any = randomLook();
  const n = (x: unknown, len: number, or: number) => (Number.isInteger(x) && (x as number) >= 0 && (x as number) < len ? (x as number) : or);
  return {
    skin: n(o.skin, SKINS.length, any.skin), hair: n(o.hair, HAIRS.length, any.hair), top: n(o.top, TOPS.length, any.top),
    cut: CUTS.find((c) => c === o.cut) ?? any.cut, beard: o.beard === true, glasses: o.glasses === true,
  };
}
export const readFeeling = (v: unknown, mood: number): Feeling => FEELINGS.find((f) => f === v) ?? feelingOf(mood);
export function readOptions(v: unknown): Option[] {
  if (!Array.isArray(v)) return [];
  return v.map((o) => ({ label: text(o?.label, 40), line: text(o?.line, 400) })).filter((o) => o.line).slice(0, 3);
}

export const moment = (s: Scene, id: number): Moment => s.moments.find((m) => m.id === id) ?? s.moments[0]!;
export const here = (s: Scene): Moment => moment(s, s.at);
/** The moments from the start to this one. */
export function pathTo(s: Scene, id: number): Moment[] {
  const out: Moment[] = [];
  for (let m: Moment | undefined = moment(s, id); m; m = m.parent < 0 ? undefined : s.moments.find((x) => x.id === m!.parent)) out.unshift(m);
  return out;
}
export const childWith = (s: Scene, parent: number, line: string): Moment | undefined =>
  s.moments.find((m) => m.parent === parent && m.line.toLowerCase() === line.toLowerCase());
/** The ends of every try: moments nothing was said after. */
export const tries = (s: Scene): Moment[] => s.moments.filter((m) => m.parent >= 0 && !s.moments.some((x) => x.parent === m.id));

/** Adds a moment after the one the person is at and goes to it. A full rehearsal drops its oldest unused try's end. */
export function addMoment(s: Scene, m: Omit<Moment, "id" | "parent">): Moment {
  if (s.moments.length >= MAX_MOMENTS) {
    const keep = new Set(pathTo(s, s.at).map((x) => x.id)), old = tries(s).find((x) => !keep.has(x.id));
    if (old) s.moments = s.moments.filter((x) => x !== old);
  }
  const added = { ...m, id: Math.max(...s.moments.map((x) => x.id)) + 1, parent: s.at };
  s.moments.push(added);
  s.at = added.id;
  return added;
}

/* ---- the samples ---- */
const scripted = (p: Sample, turn: number): Option[] => (p.turns[turn] ?? []).map((l, i) => ({ label: l.label, line: l.line, script: [turn, i] }));
/** Says a sample's prepared line, whose answer needs no agent. False for a line that has none. */
export function playScript(s: Scene, o: Option): boolean {
  const p = SAMPLES.find((x) => x.id === s.id), l = o.script && p?.turns[o.script[0]]?.[o.script[1]];
  if (!p || !l) return false;
  const turn = o.script![0], mood = clamp(here(s).mood + l.shift, -1, 1), last = turn === p.turns.length - 1;
  const coach = last ? `${l.coach} ${p.ends[mood > 0.45 ? 0 : mood > -0.1 ? 1 : 2]}` : l.coach;
  addMoment(s, { label: l.label, line: l.line, reply: l.reply, thought: l.thought, coach, mood, feeling: l.feeling, options: scripted(p, turn + 1), over: false });
  return true;
}
/** A sample as it opens: three moments already tried, so the tree shows what going back does. */
export function sampleScene(p: Sample): Scene {
  const s: Scene = {
    id: p.id, title: p.title, name: p.name, role: p.role, goal: p.goal, situation: p.situation, secret: p.secret, toughness: "realistic", lang: "en",
    look: p.look, at: 0, review: null, changed: 0,
    moments: [{ id: 0, parent: -1, label: "", line: "", reply: p.opener, thought: p.thought, coach: "Pick a line, or say it your way.", mood: p.mood, feeling: p.feeling, options: scripted(p, 0), over: false }],
  };
  playScript(s, here(s).options[1]!);
  playScript(s, here(s).options[1]!);
  s.at = 0;
  playScript(s, here(s).options[0]!);
  return s;
}
export const isSample = (id: string) => SAMPLES.some((p) => p.id === id);

/* ---- saved state: one key per rehearsal, so two frames never overwrite each other's ---- */
const KEY = "scene.";
const ok = (v: unknown): v is Scene => !!v && typeof v === "object" && Array.isArray((v as Scene).moments) && (v as Scene).moments.length > 0 && typeof (v as Scene).name === "string";
export async function readScene(id: string): Promise<Scene | null> {
  const v = await window.lobby.state.get(KEY + id);
  if (ok(v)) return v;
  const p = SAMPLES.find((x) => x.id === id);
  return p ? sampleScene(p) : null;
}
/** The person's own rehearsals, latest first, then the samples. */
export async function readScenes(): Promise<Scene[]> {
  const ids = (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY)).map((k) => k.slice(KEY.length)).filter((id) => !isSample(id));
  const own = (await Promise.all(ids.map(readScene))).filter((s) => s !== null).sort((a, b) => b.changed - a.changed);
  return [...own, ...(await Promise.all(SAMPLES.map(async (p) => (await readScene(p.id))!)))];
}
export async function saveScene(s: Scene): Promise<void> {
  s.changed = Date.now();
  await window.lobby.state.set(KEY + s.id, s as unknown as JsonValue);
}
export const removeScene = (id: string) => window.lobby.state.remove(KEY + id);
export const newId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A new rehearsal from what an agent wrote, or null when it holds no character or no first words. */
export function sceneFrom(v: unknown, base: { id: string; situation: string; toughness: Toughness }): Scene | null {
  const o = (v ?? {}) as Record<string, unknown>, name = text(o.name, 40), opener = text(o.opener, 600);
  if (!name || !opener) return null;
  const mood = readMood(o.mood, -0.1);
  return {
    ...base, title: text(o.title, 44) || `Talk to ${name}`, name, role: text(o.role, 60), goal: text(o.goal, 120), secret: text(o.secret, 400),
    lang: /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(String(o.lang)) ? String(o.lang) : "en", look: readLook(o.look), at: 0, review: null, changed: Date.now(),
    moments: [{ id: 0, parent: -1, label: "", line: "", reply: opener, thought: text(o.thought, 200), coach: text(o.coach, 300), mood, feeling: readFeeling(o.feeling, mood), options: readOptions(o.options), over: false }],
  };
}
/** A mood from -100 to 100 as an agent gives it, as -1 to 1. */
export const readMood = (v: unknown, or: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v / 100, -1, 1) : or);

export const moodWords = (s: Scene, mood: number) => `${s.name} ${mood < -0.4 ? "is closing up" : mood < 0 ? "is guarded" : mood < 0.4 ? "is listening" : "is with you"}`;

/* ---- tools ---- */
/** Serves the tools. changed: a rehearsal was added, for a frame that shows them. */
export function serveTools(changed: (s: Scene) => void): void {
  const serve = (name: string, execute: (input: any) => Promise<unknown>) => document.modelContext.registerTool({ name, execute });
  serve("create_rehearsal", async (i) => {
    if ((await window.lobby.state.keys()).filter((k) => k.startsWith(KEY)).length >= MAX_SCENES) return { ok: false, reason: `There are already ${MAX_SCENES} rehearsals. The person can delete some in Rehearsal.` };
    const s = sceneFrom({ ...i, secret: i.hidden_motive, options: i.suggested_lines, coach: "" }, { id: newId(), situation: text(i.situation, 2000), toughness: i.toughness ?? "realistic" });
    if (!s) return { ok: false, reason: "A rehearsal needs a name and an opener that are not empty." };
    await saveScene(s);
    await window.lobby.state.set("last", s.id);
    changed(s);
    return { ok: true, id: s.id, title: s.title, note: "Saved. The person opens Rehearsal in Lobby to practise it." };
  });
  serve("list_rehearsals", async () => ({
    rehearsals: (await readScenes()).filter((s) => !isSample(s.id)).map((s) => ({ id: s.id, title: s.title, with: `${s.name}, ${s.role}`, goal: s.goal, tries: tries(s).length, reviewed: !!s.review })),
  }));
  serve("get_rehearsal", async ({ id }) => {
    const s = await readScene(id);
    if (!s) return { ok: false, reason: "There is no rehearsal with that id. list_rehearsals gives the ids." };
    const talk = pathTo(s, s.at).slice(-40).map((m) => ({ ...(m.line && { person: m.line }), [s.name]: m.reply, mood: Math.round(m.mood * 100) }));
    return { ok: true, id: s.id, title: s.title, with: `${s.name}, ${s.role}`, goal: s.goal, situation: s.situation, tries: tries(s).length, conversation: talk, review: s.review };
  });
}
