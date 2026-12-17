// The playbooks and their runs, kept in the microapp's state, and the rules both the page and the widget follow to
// read and change them. Each change reads the saved value afresh, since the page, the widget and a tool call in
// either may each have changed it since.

export interface Playbook {
  id: string;
  name: string;
  /** One line on what it is for; may be empty. */
  summary: string;
  /** The steps, in order, each a plain instruction. */
  steps: string[];
  /** When it was last saved, in ms since 1970. */
  updated: number;
  /** When it was last run from the page, in ms; absent when never. */
  lastRun?: number;
}

export interface Run {
  id: string;
  playbookId: string;
  playbookName: string;
  /** The project's folder, and its name for showing. */
  folder: string;
  project: string;
  at: number;
  outcome: "completed" | "failed" | "cancelled";
  /** The agent's answer, or Lobby's reason when it failed. */
  text: string;
}

const KEY = "playbooks", RUNS = "runs";
export const MAX_PLAYBOOKS = 200, MAX_STEPS = 40, MAX_STEP = 500, MAX_NAME = 80, MAX_SUMMARY = 200, MAX_RUNS = 30, MAX_RUN_TEXT = 20_000;

// --- Starters: what a new library holds, until the person changes it ---

const STARTERS: Omit<Playbook, "id" | "updated">[] = [
  {
    name: "Release check",
    summary: "Is this project ready to ship? Version, changelog, tests and loose ends.",
    steps: [
      "Find the current version and the last release tag, and list what changed since.",
      "Check that the changelog or release notes cover every user-facing change.",
      "Find how the tests and the build are run, and say whether anything would stop them passing.",
      "Look for leftover debug code, TODOs added since the last release, and secrets or local paths in the code.",
      "Check that new dependencies are pinned and their licenses fit the project.",
      "End with Ready or Not ready, and the list of what to fix first.",
    ],
  },
  {
    name: "Triage a bug",
    summary: "From a symptom to the likely cause, the files involved and a fix to try.",
    steps: [
      "Restate the bug in one sentence, and what should happen instead.",
      "Find the code paths that produce this behaviour, naming files and functions.",
      "List the likely causes, most likely first, with the evidence for each.",
      "Say how to reproduce it in the smallest way, as a test if one fits.",
      "Propose the smallest fix for the most likely cause, and what else it could affect.",
    ],
  },
  {
    name: "Write tests",
    summary: "Where tests are missing, and the cases worth writing first.",
    steps: [
      "Find the test framework, where tests live and how they are run.",
      "List the modules with no tests or thin tests, most important first.",
      "For the top three, list the cases to write: the normal path, edges and failures.",
      "Write out the first test in the project's own style, ready to paste.",
    ],
  },
  {
    name: "Review my changes",
    summary: "A second pair of eyes on what changed since the main branch.",
    steps: [
      "Find what changed on the current branch since it left the main branch.",
      "Look for bugs: wrong conditions, missing error handling, off-by-one, races.",
      "Look for changes that break callers, the public interface or saved data.",
      "Check that the changes have tests, and name the ones missing.",
      "List findings by importance, each with its file and line, and say which must be fixed before merging.",
    ],
  },
  {
    name: "Explain this project",
    summary: "A short tour for someone new: what it does, how it runs and where things are.",
    steps: [
      "Say in two sentences what the project does and who uses it.",
      "List its main parts and the folder each lives in.",
      "Say how to install it, run it and run its tests.",
      "Trace one typical request or action through the code, file by file.",
      "Name three places a newcomer should read first, and why.",
    ],
  },
  {
    name: "Security pass",
    summary: "The usual suspects: secrets, injection, unchecked input and risky dependencies.",
    steps: [
      "Look for secrets, keys or tokens in the code and config.",
      "Find where outside input enters (requests, files, arguments) and whether it is checked.",
      "Look for injection: SQL, shell commands, HTML and paths built from input.",
      "Check how authentication and permissions are enforced on each entry point.",
      "List dependencies with known risks or no recent releases.",
      "List findings by severity, each with its file and a fix.",
    ],
  },
];

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "playbook";
}
function newId(name: string): string {
  return `${slug(name)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** The starters, with ids that are the same every time (so the page and the widget agree before anything is saved). */
export function starters(): Playbook[] {
  return STARTERS.map((s) => ({ ...s, steps: [...s.steps], id: slug(s.name), updated: 0 }));
}

// --- Reading ---

function isPlaybook(v: unknown): v is Playbook {
  if (typeof v !== "object" || v === null) return false;
  const p = v as Record<string, unknown>;
  return typeof p.id === "string" && typeof p.name === "string" && typeof p.summary === "string" && Array.isArray(p.steps) &&
    p.steps.every((s) => typeof s === "string") && typeof p.updated === "number" && (p.lastRun === undefined || typeof p.lastRun === "number");
}

function isRun(v: unknown): v is Run {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.playbookId === "string" && typeof r.playbookName === "string" && typeof r.folder === "string" &&
    typeof r.project === "string" && typeof r.at === "number" && typeof r.text === "string" && ["completed", "failed", "cancelled"].includes(r.outcome as string);
}

/** Every playbook kept. A library never saved starts with the starters, which are saved the first time anything changes. */
export async function readPlaybooks(): Promise<Playbook[]> {
  const value = await window.lobby.state.get(KEY);
  return Array.isArray(value) ? (value as unknown[]).filter(isPlaybook) : starters();
}

/** Every run kept, newest first. */
export async function readRuns(): Promise<Run[]> {
  const value = await window.lobby.state.get(RUNS);
  return Array.isArray(value) ? (value as unknown[]).filter(isRun).sort((a, b) => b.at - a.at) : [];
}

/** By name, A to Z. */
export function byName(list: Playbook[]): Playbook[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/** Finds one playbook by id or name, ignoring case; a part of a name finds it when only one playbook has that part. */
export function findPlaybook(list: Playbook[], name: string): Playbook | undefined {
  const q = name.trim().toLowerCase();
  if (q === "") return undefined;
  const exact = list.find((p) => p.id.toLowerCase() === q || p.name.toLowerCase() === q);
  if (exact) return exact;
  const part = list.filter((p) => p.name.toLowerCase().includes(q));
  return part.length === 1 ? part[0] : undefined;
}

/** Whether every word of the query is in the playbook's name, summary or steps. */
export function matches(p: Playbook, query: string): boolean {
  const hay = [p.name, p.summary, ...p.steps].join("\n").toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

// --- Changing ---

type Json = Parameters<typeof window.lobby.state.set>[1];
let queue: Promise<unknown> = Promise.resolve();
/** Runs one change at a time in this frame, each on the value as saved now, and saves what it gives back. */
function change<T, V>(read: () => Promise<V>, key: string, fn: (value: V) => { value: V; result: T }): Promise<T> {
  const run = queue.then(async () => {
    const { value, result } = fn(await read());
    await window.lobby.state.set(key, value as unknown as Json);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

/** id: the playbook to change; "" for a new one, whose name must be free; left out to replace the one with that name. */
export interface Draft { id?: string; name: string; summary?: string; steps: string[] | string }

/** Steps from a list, or from text with one step per line; list marks ("1.", "-", "[ ]") are taken off. */
export function cleanSteps(steps: string[] | string): string[] {
  const lines = typeof steps === "string" ? steps.split(/\r?\n/) : steps;
  return lines.map((s) => s.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+|\[[ xX]?\]\s+)+/, "").trim()).filter(Boolean);
}

/** Checks a draft and gives back its parts, or throws the sentence that says what is wrong. */
function checked(d: Draft): { name: string; summary: string; steps: string[] } {
  const name = d.name.trim().replace(/\s+/g, " "), summary = (d.summary ?? "").trim().replace(/\s+/g, " "), steps = cleanSteps(d.steps);
  if (name === "") throw new Error("Give the playbook a name.");
  if (name.length > MAX_NAME) throw new Error(`A name holds at most ${MAX_NAME} characters.`);
  if (summary.length > MAX_SUMMARY) throw new Error(`A summary holds at most ${MAX_SUMMARY} characters.`);
  if (steps.length === 0) throw new Error("Write at least one step.");
  if (steps.length > MAX_STEPS) throw new Error(`A playbook holds at most ${MAX_STEPS} steps.`);
  if (steps.some((s) => s.length > MAX_STEP)) throw new Error(`A step holds at most ${MAX_STEP} characters.`);
  return { name, summary, steps };
}

/** Saves a playbook: the one with the draft's id, or with no id the one with the same name, else a new one. */
export function savePlaybook(d: Draft): Promise<Playbook> {
  let parts: ReturnType<typeof checked>;
  try { parts = checked(d); } catch (e) { return Promise.reject(e); }
  return change(readPlaybooks, KEY, (list) => {
    const same = d.id !== undefined ? (d.id === "" ? undefined : list.find((p) => p.id === d.id)) : list.find((p) => p.name.toLowerCase() === parts.name.toLowerCase());
    const clash = list.find((p) => p.name.toLowerCase() === parts.name.toLowerCase() && p.id !== same?.id);
    if (clash) throw new Error(`There is already a playbook named ${clash.name}.`);
    if (!same && list.length >= MAX_PLAYBOOKS) throw new Error(`The library holds at most ${MAX_PLAYBOOKS} playbooks. Delete one first.`);
    const saved: Playbook = { ...(same ?? {}), id: same?.id ?? newId(parts.name), ...parts, updated: Date.now() };
    return { value: same ? list.map((p) => (p.id === same.id ? saved : p)) : [...list, saved], result: saved };
  });
}

/** Deletes a playbook. Resolves to whether there was one. */
export function deletePlaybook(id: string): Promise<boolean> {
  return change(readPlaybooks, KEY, (list) => {
    const value = list.filter((p) => p.id !== id);
    return { value, result: value.length !== list.length };
  });
}

/** Adds back each starter whose name the library no longer has. Resolves to how many came back. */
export function restoreStarters(): Promise<number> {
  return change(readPlaybooks, KEY, (list) => {
    const names = new Set(list.map((p) => p.name.toLowerCase())), ids = new Set(list.map((p) => p.id));
    const back = starters().map((s) => (ids.has(s.id) ? { ...s, id: newId(s.name) } : s)).filter((s) => !names.has(s.name.toLowerCase())).slice(0, Math.max(0, MAX_PLAYBOOKS - list.length));
    return { value: [...list, ...back], result: back.length };
  });
}

/** Keeps a finished run, and marks its playbook as run. The oldest runs make room past MAX_RUNS. */
export async function keepRun(run: Omit<Run, "id">): Promise<Run> {
  const kept: Run = { ...run, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: run.text.slice(0, MAX_RUN_TEXT) };
  await change(readRuns, RUNS, (runs) => ({ value: [kept, ...runs].slice(0, MAX_RUNS), result: null }));
  await change(readPlaybooks, KEY, (list) => ({ value: list.map((p) => (p.id === run.playbookId ? { ...p, lastRun: run.at } : p)), result: null }));
  return kept;
}

/** Adds a follow-up question and its answer to the end of a kept run; past MAX_RUN_TEXT the end is cut. */
export function addToRun(id: string, question: string, answer: string): Promise<Run | null> {
  return change(readRuns, RUNS, (runs) => {
    let found: Run | null = null;
    const value = runs.map((r) => (r.id === id ? (found = { ...r, text: `${r.text}\n\nYou asked: ${question}\n\n${answer}`.slice(0, MAX_RUN_TEXT) }) : r));
    return { value, result: found as Run | null };
  });
}

/** Removes every run of one playbook. */
export function clearRuns(playbookId: string): Promise<number> {
  return change(readRuns, RUNS, (runs) => {
    const value = runs.filter((r) => r.playbookId !== playbookId);
    return { value, result: runs.length - value.length };
  });
}

// --- Words ---

/** The playbook as a numbered checklist, for an agent or to paste. */
export function checklist(p: Playbook): string {
  return [p.name + (p.summary ? ` — ${p.summary}` : ""), "", ...p.steps.map((s, i) => `${i + 1}. ${s}`)].join("\n");
}

/** What to paste into an agent session to have it follow the playbook. */
export function pastePrompt(p: Playbook): string {
  return `Follow this playbook, step by step and in order. Tell me what you found or did at each step.\n\n${checklist(p)}`;
}

/** The instructions for a run from the page: the agent reads the project and reports on each step. */
export function runPrompt(folder: string): string {
  return [
    `Carry out the playbook given as data, on the project in the folder ${folder}.`,
    "You can read the files there but you cannot change anything, so do each step by reading, and where a step asks for a change, say exactly what to change and where.",
    "Answer in plain text, one short section per step in the playbook's order, each starting with the step's number and a few words of it.",
    "End with a line that starts with Result: and sums up in one sentence.",
  ].join(" ");
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", or the date. */
export function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  if (d < 14) return d === 1 ? "yesterday" : `${d} days ago`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

// --- Tools ---

function forAgent(p: Playbook) {
  return { id: p.id, name: p.name, ...(p.summary ? { summary: p.summary } : {}), steps: p.steps, checklist: checklist(p) };
}

export async function toolList(input: { query?: string }) {
  const all = byName(await readPlaybooks());
  const picked = input.query ? all.filter((p) => matches(p, input.query as string)) : all;
  return {
    playbooks: picked.map((p) => ({ id: p.id, name: p.name, ...(p.summary ? { summary: p.summary } : {}), steps: p.steps.length })),
    total: picked.length,
  };
}

export async function toolGet(input: { name: string }) {
  const all = await readPlaybooks();
  const p = findPlaybook(all, input.name);
  if (!p) {
    const q = input.name.trim().toLowerCase();
    const near = byName(all).filter((x) => x.name.toLowerCase().includes(q) || matches(x, q)).map((x) => x.name);
    throw new Error(near.length > 1 ? `More than one playbook matches: ${near.slice(0, 10).join(", ")}.` : "There is no playbook by that name. list_playbooks names them all.");
  }
  return { playbook: forAgent(p) };
}

export async function toolSave(input: { name: string; summary?: string; steps: string[] }) {
  const saved = await savePlaybook({ name: input.name, summary: input.summary, steps: input.steps });
  return { saved: forAgent(saved) };
}

/** Serves the microapp's three tools from this frame. Called first thing, before anything waits. */
export function serveTools(after: () => void): void {
  document.modelContext.registerTool({ name: "list_playbooks", execute: (input) => toolList(input as { query?: string }) });
  document.modelContext.registerTool({ name: "get_playbook", execute: (input) => toolGet(input as { name: string }) });
  document.modelContext.registerTool({ name: "save_playbook", execute: (input) => toolSave(input as Parameters<typeof toolSave>[0]).then((v) => (after(), v)) });
}
