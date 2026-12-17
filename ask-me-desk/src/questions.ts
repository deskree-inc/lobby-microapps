// The questions, kept in the microapp's state under one key, and the rules the page, the widget and the tools follow
// to ask, answer, pick up and withdraw them. Each frame changes them one call at a time, and each change reads them
// afresh, since the page, the widget and a tool call in either (or in a page loaded unseen) may each have changed them.

export interface Question {
  id: string;
  /** The project it is about: a folder, as an agent's working directory gives it, or a name. */
  project: string;
  text: string;
  /** Answers the person can pick with one click; may be empty. */
  options: string[];
  /** What the agent does meanwhile; empty when not given. */
  assumption: string;
  context: string;
  urgent: boolean;
  /** Who asked, in their own words; empty when not given. */
  by: string;
  /** When it was asked, in ms since 1970. */
  at: number;
  /** The person's answer, once they gave one. */
  answer?: string;
  /** True when the person left it to the agent ("Your call"). */
  yourCall?: boolean;
  answeredAt?: number;
  /** Why the agent took it back, once it did (may be empty). */
  withdrawn?: string;
  withdrawnAt?: number;
  /** When an agent first picked up the answer. */
  pickedAt?: number;
  /** When a wake reminded the person of it, while it was still open. */
  remindedAt?: number;
}

export type Status = "open" | "answered" | "withdrawn";
export function statusOf(q: Question): Status {
  return q.withdrawnAt !== undefined ? "withdrawn" : q.answeredAt !== undefined ? "answered" : "open";
}
export const isOpen = (q: Question) => statusOf(q) === "open";

const KEY = "questions";
const SETTINGS = "settings";
export const MAX_QUESTIONS = 500;
export const MAX_ANSWER = 2000;
export const YOUR_CALL = "Your call: go with what you think is best.";

// --- Projects (the same rules as Handoff notes, so a project matches in both) ---

/** A project as written, trimmed and without a trailing slash (a lone "/" stays). */
export function cleanProject(project: string): string {
  const p = project.trim().replace(/\\/g, "/");
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

/** The project's last folder name, for showing it. */
export function projectName(project: string): string {
  const p = cleanProject(project);
  return p.split("/").filter(Boolean).pop() ?? p;
}

/** Whether two ways of naming a project name the same one: the same folder, one folder inside the other, or a name
 *  that is the other's last folder name. Letter case is ignored, as macOS ignores it. */
export function sameProject(a: string, b: string): boolean {
  const x = cleanProject(a).toLowerCase(), y = cleanProject(b).toLowerCase();
  if (x === "" || y === "") return false;
  if (x === y) return true;
  const xPath = x.includes("/"), yPath = y.includes("/");
  if (xPath && yPath) return x.startsWith(y.endsWith("/") ? y : y + "/") || y.startsWith(x.endsWith("/") ? x : x + "/");
  if (xPath) return projectName(x) === y;
  if (yPath) return projectName(y) === x;
  return false;
}

// --- Reading ---

function isQuestion(v: unknown): v is Question {
  if (typeof v !== "object" || v === null) return false;
  const q = v as Record<string, unknown>;
  return typeof q.id === "string" && typeof q.project === "string" && typeof q.text === "string" && Array.isArray(q.options) &&
    q.options.every((o) => typeof o === "string") && typeof q.assumption === "string" && typeof q.context === "string" &&
    typeof q.urgent === "boolean" && typeof q.by === "string" && typeof q.at === "number";
}

/** Every question kept; anything saved that is not a question is left out. */
export async function readQuestions(): Promise<Question[]> {
  const value = await window.lobby.state.get(KEY);
  return Array.isArray(value) ? (value as unknown[]).filter(isQuestion) : [];
}

/** Open ones first, urgent before the rest, oldest first (it has waited longest); then the closed ones, newest first. */
export function inDeskOrder(qs: Question[]): Question[] {
  const open = qs.filter(isOpen).sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.at - b.at);
  const closed = qs.filter((q) => !isOpen(q)).sort((a, b) => closedAt(b) - closedAt(a));
  return [...open, ...closed];
}
export function closedAt(q: Question): number {
  return q.answeredAt ?? q.withdrawnAt ?? q.at;
}

// --- Settings ---

export interface Settings {
  /** Log each answer to Handoff notes as a decision. Default true. */
  logDecisions: boolean;
  /** How the last log went, to show on the page. */
  lastLog?: { ok: boolean; at: number; reason?: string };
}

export async function readSettings(): Promise<Settings> {
  const v = (await window.lobby.state.get(SETTINGS)) as Partial<Settings> | undefined;
  return { logDecisions: v?.logDecisions !== false, ...(v?.lastLog ? { lastLog: v.lastLog } : {}) };
}

export async function saveSettings(s: Settings): Promise<void> {
  await window.lobby.state.set(SETTINGS, s as unknown as Parameters<typeof window.lobby.state.set>[1]);
}

// --- Telling others: events, and notifications ---

export type DeskEvent = "question-asked" | "question-answered" | "question-withdrawn";
export const DESK_EVENTS: readonly DeskEvent[] = ["question-asked", "question-answered", "question-withdrawn"];
const ID = "ask-me-desk";

/** Publishes a change to every frame of this microapp (so a waiting call and the page hear it at once) and to the
 *  microapps the person let hear it. Never throws: on an older Lobby, or when refused, the frames read state instead. */
function publish(event: DeskEvent, q: Question): void {
  const events = window.lobby.events;
  if (typeof events?.publish !== "function") return;
  const data: JsonValue = event === "question-asked"
    ? { id: q.id, project: q.project, question: q.text, urgent: q.urgent, by: q.by, options: q.options }
    : event === "question-answered"
      ? { id: q.id, project: q.project, question: q.text, answer: q.answer ?? "", yourCall: q.yourCall === true }
      : { id: q.id, project: q.project, question: q.text, reason: q.withdrawn ?? "" };
  events.publish(event, data).catch(() => undefined);
}

/** Calls cb whenever this microapp publishes a change; the function it returns stops it. Nothing on an older Lobby. */
export function onDeskChange(cb: () => void): () => void {
  const events = window.lobby.events;
  if (typeof events?.on !== "function") return () => {};
  const stops = DESK_EVENTS.map((e) => events.on(ID, e, () => cb()));
  return () => stops.forEach((stop) => stop());
}

/** Shows a macOS notification when the person let the microapp do that. Resolves to whether it was shown. */
async function notify(title: string, body: string): Promise<boolean> {
  if (typeof window.lobby.notify !== "function") return false;
  const one = (t: string, n: number) => { const x = t.replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n - 1) + "…" : x; };
  try {
    return (await window.lobby.notify({ title: one(title, 80), body: one(body, 240) })).ok;
  } catch {
    return false;
  }
}

/** Tells the person a new question came in. */
function notifyAsked(q: Question): void {
  // (not while the person is working in this very frame: they see it come in)
  if (document.hasFocus()) return;
  const who = q.by || "An agent";
  void notify(`${q.urgent ? "Urgent: " : ""}${who} asks about ${projectName(q.project)}`, q.text);
}

export const REMIND_AFTER = 30 * 60_000;

/** On a wake: one notification for the open questions that have waited half an hour and were not yet reminded of.
 *  Each question is reminded of once. Resolves to how many it named. */
export async function remind(now = Date.now()): Promise<number> {
  // (claim the questions first, so a second frame woken at the same time finds nothing left to remind of)
  const due = await change((qs) => {
    const picked = qs.filter((q) => isOpen(q) && q.remindedAt === undefined && now - q.at >= REMIND_AFTER);
    const ids = new Set(picked.map((q) => q.id));
    return { questions: qs.map((q) => (ids.has(q.id) ? { ...q, remindedAt: now } : q)), result: picked };
  });
  if (due.length === 0) return 0;
  const first = inDeskOrder(due)[0];
  await notify(due.length === 1 ? "A question still waits for you" : `${due.length} questions still wait for you`, `${projectName(first.project)}: ${first.text}`);
  return due.length;
}

// --- Changing ---

let queue: Promise<unknown> = Promise.resolve();
/** Runs one change at a time in this frame, each on the questions as saved now, and saves what it gives back. */
function change<T>(fn: (qs: Question[]) => { questions: Question[]; result: T }): Promise<T> {
  const run = queue.then(async () => {
    const { questions, result } = fn(await readQuestions());
    await window.lobby.state.set(KEY, questions as unknown as Parameters<typeof window.lobby.state.set>[1]);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

function newId(): string {
  return "q" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export interface AskInput { project: string; question: string; options?: string[]; assumption?: string; context?: string; urgent?: boolean; by?: string }

/** Adds a question, or gives back the open one already asked in the same words for the same project. When the desk is
 *  full, the oldest closed questions make room; with none closed, it is refused. */
export function ask(input: AskInput): Promise<{ question: Question; again: boolean }> {
  const project = cleanProject(input.project), text = input.question.trim();
  if (project === "") return Promise.reject(new Error("Name the project the question is about."));
  if (text === "") return Promise.reject(new Error("The question is empty."));
  const options = [...new Set((input.options ?? []).map((o) => o.trim()).filter(Boolean))].slice(0, 6);
  return change<{ question: Question; again: boolean }>((qs) => {
    const same = qs.find((q) => isOpen(q) && q.text.toLowerCase() === text.toLowerCase() && sameProject(q.project, project));
    if (same) return { questions: qs, result: { question: same, again: true } };
    let kept = qs;
    if (kept.length >= MAX_QUESTIONS) {
      const closed = kept.filter((q) => !isOpen(q)).sort((a, b) => closedAt(a) - closedAt(b));
      const drop = new Set(closed.slice(0, kept.length - MAX_QUESTIONS + 1).map((q) => q.id));
      kept = kept.filter((q) => !drop.has(q.id));
      if (kept.length >= MAX_QUESTIONS) throw new Error(`There are ${MAX_QUESTIONS} open questions. The person has to answer some first.`);
    }
    const question: Question = {
      id: newId(), project, text, options,
      assumption: (input.assumption ?? "").trim(), context: (input.context ?? "").trim(),
      urgent: input.urgent === true, by: (input.by ?? "").trim().slice(0, 80), at: Date.now(),
    };
    return { questions: [...kept, question], result: { question, again: false } };
  });
}

/** The person answers an open question, or answers one again. Resolves to the question, or null when there is none. */
export function answer(id: string, text: string, yourCall = false): Promise<Question | null> {
  const a = yourCall ? YOUR_CALL : text.trim();
  if (a === "") return Promise.reject(new Error("Write an answer, or pick one."));
  if (a.length > MAX_ANSWER) return Promise.reject(new Error(`An answer holds at most ${MAX_ANSWER} characters.`));
  return change((qs) => {
    let found: Question | null = null;
    const next = qs.map((q) => {
      if (q.id !== id || q.withdrawnAt !== undefined) return q;
      const { pickedAt: _, yourCall: __, ...rest } = q;
      found = { ...rest, answer: a, answeredAt: Date.now(), ...(yourCall ? { yourCall: true } : {}) };
      return found;
    });
    return { questions: next, result: found as Question | null };
  }).then((q) => { if (q) publish("question-answered", q); return q; });
}

/** An agent takes a question back. Resolves to the question, or null when there is none. An answered one stays answered. */
export function withdraw(id: string, reason: string): Promise<Question | null> {
  return change((qs) => {
    let found: Question | null = null;
    const next = qs.map((q) => {
      if (q.id !== id) return q;
      found = isOpen(q) ? { ...q, withdrawn: reason.trim().slice(0, 400), withdrawnAt: Date.now() } : q;
      return found;
    });
    return { questions: next, result: found as Question | null };
  }).then((q) => { if (q && statusOf(q) === "withdrawn") publish("question-withdrawn", q); return q; });
}

/** Marks answers as picked up by an agent. */
function markPicked(ids: string[]): Promise<void> {
  if (ids.length === 0) return Promise.resolve();
  const set = new Set(ids), now = Date.now();
  return change((qs) => ({ questions: qs.map((q) => (set.has(q.id) && q.pickedAt === undefined ? { ...q, pickedAt: now } : q)), result: undefined }));
}

/** Removes a question for good. */
export function remove(id: string): Promise<boolean> {
  return change((qs) => {
    const next = qs.filter((q) => q.id !== id);
    return { questions: next, result: next.length !== qs.length };
  });
}

/** Removes every closed question. Resolves to how many went. */
export function clearClosed(): Promise<number> {
  return change((qs) => {
    const next = qs.filter(isOpen);
    return { questions: next, result: qs.length - next.length };
  });
}

// --- Handoff notes ---

/** The decision as a handoff note's text. */
export function decisionText(q: Question): string {
  const say = q.yourCall ? `left it to the agent${q.assumption ? ` (${q.assumption})` : ""}` : `"${q.answer ?? ""}"`;
  const text = `Decided: ${q.text} The person answered ${say}.`;
  return text.length > 2000 ? text.slice(0, 1999) + "…" : text;
}

/** Logs an answered question to Handoff notes when the person wants that, and saves how it went. Never throws. */
export async function logDecision(q: Question): Promise<void> {
  let settings: Settings;
  try {
    settings = await readSettings();
  } catch {
    return;
  }
  if (!settings.logDecisions) return;
  let lastLog: Settings["lastLog"];
  try {
    await window.lobby.tools.call("handoff-notes", "add_note", { project: q.project, text: decisionText(q), kind: "note", by: "Ask-me desk" });
    lastLog = { ok: true, at: Date.now() };
  } catch (e) {
    lastLog = { ok: false, at: Date.now(), reason: e instanceof Error ? e.message : String(e) };
  }
  try {
    await saveSettings({ ...(await readSettings()), lastLog });
  } catch {
    // (the log itself went or not; only its record is lost)
  }
}

/** Answers a question and logs the decision. */
export async function answerAndLog(id: string, text: string, yourCall = false): Promise<Question | null> {
  const q = await answer(id, text, yourCall);
  if (q) await logDecision(q);
  return q;
}

// --- Tools ---

/** A question as a tool gives it back: times as ISO dates, and no field that is empty. */
export function forAgent(q: Question) {
  const iso = (t: number) => new Date(t).toISOString();
  const s = statusOf(q);
  return {
    id: q.id, project: q.project, status: s, question: q.text,
    ...(q.options.length ? { options: q.options } : {}),
    ...(q.assumption ? { assumption: q.assumption } : {}),
    ...(q.urgent ? { urgent: true } : {}),
    ...(q.by ? { by: q.by } : {}),
    asked: iso(q.at),
    ...(s === "answered" ? { answer: q.answer, answered: iso(q.answeredAt!), ...(q.yourCall ? { yourCall: true } : {}) } : {}),
    ...(s === "withdrawn" ? { withdrawn: iso(q.withdrawnAt!), ...(q.withdrawn ? { reason: q.withdrawn } : {}) } : {}),
  };
}

export async function toolAsk(input: AskInput & { wait?: number }) {
  const { question, again } = await ask(input);
  if (!again) {
    publish("question-asked", question);
    notifyAsked(question);
  }
  if ((input.wait ?? 0) > 0) {
    // (the agent cannot go on without it: hold the call until the answer comes, as get_answer does)
    const got = await toolGet({ id: question.id, wait: input.wait });
    return { ...got, askedBefore: again };
  }
  const open = (await readQuestions()).filter((q) => isOpen(q) && sameProject(q.project, question.project)).length;
  return {
    id: question.id, status: statusOf(question), askedBefore: again, openQuestionsForProject: open,
    next: "Keep working on your assumption. Call get_answer with this id at a natural break, or before you finish.",
  };
}

export const MAX_WAIT = 3600;
/** How often a waiting call reads the questions again, in case it missed an event (or Lobby has none). */
export const RECHECK_MS = 2000;

/** Waits until this microapp publishes a change or `ms` pass, whichever comes first. */
function nap(ms: number): Promise<void> {
  return new Promise((resolve) => {
    let stop = () => {};
    const timer = setTimeout(() => { stop(); resolve(); }, ms);
    stop = onDeskChange(() => { clearTimeout(timer); stop(); resolve(); });
  });
}

export async function toolGet(input: { id?: string; project?: string; wait?: number }) {
  if (input.id === undefined && input.project === undefined) throw new Error("Give the id from ask_person, or your project.");
  const until = Date.now() + Math.max(0, Math.min(MAX_WAIT, Math.floor(input.wait ?? 0))) * 1000;
  for (;;) {
    const all = await readQuestions();
    if (input.id !== undefined) {
      const q = all.find((x) => x.id === input.id);
      if (!q) throw new Error("There is no question with that id. list_questions shows the ones there are.");
      const s = statusOf(q);
      if (s !== "open" || Date.now() >= until) {
        if (s === "answered") await markPicked([q.id]);
        return {
          ...forAgent(q),
          ...(s === "open" ? { next: q.assumption ? `No answer yet. Keep going with: ${q.assumption}` : "No answer yet. Keep working, and ask again later." } : {}),
          ...(q.yourCall ? { next: "The person left it to you: go with what you think is best." } : {}),
        };
      }
    } else {
      const fresh = all.filter((q) => statusOf(q) === "answered" && q.pickedAt === undefined && sameProject(q.project, input.project!));
      if (fresh.length > 0 || Date.now() >= until) {
        await markPicked(fresh.map((q) => q.id));
        const open = all.filter((q) => isOpen(q) && sameProject(q.project, input.project!)).length;
        return { answers: fresh.sort((a, b) => a.answeredAt! - b.answeredAt!).map(forAgent), stillOpen: open };
      }
    }
    await nap(Math.min(RECHECK_MS, Math.max(0, until - Date.now())));
  }
}

export async function toolList(input: { project?: string; includeClosed?: boolean; limit?: number }) {
  const limit = Math.max(1, Math.min(100, Math.floor(input.limit ?? 30)));
  const all = await readQuestions();
  const picked = all.filter((q) => (input.project === undefined || sameProject(q.project, input.project)) && (input.includeClosed === true || isOpen(q)))
    .sort((a, b) => b.at - a.at);
  const result: Record<string, unknown> = { questions: picked.slice(0, limit).map(forAgent), total: picked.length };
  if (picked.length > limit) result.more = picked.length - limit;
  return result;
}

export async function toolWithdraw(input: { id: string; reason?: string }) {
  const q = await withdraw(input.id, input.reason ?? "");
  if (q === null) throw new Error("There is no question with that id.");
  return { question: forAgent(q) };
}

/** Serves the microapp's tools from this frame. Called first thing, before anything waits. */
export function serveTools(after: () => void): void {
  const then = <T>(p: Promise<T>) => p.then((v) => (after(), v));
  document.modelContext.registerTool({ name: "ask_person", execute: (input) => then(toolAsk(input as unknown as AskInput & { wait?: number })) });
  document.modelContext.registerTool({ name: "get_answer", execute: (input) => then(toolGet(input as Parameters<typeof toolGet>[0])) });
  document.modelContext.registerTool({ name: "list_questions", execute: (input) => toolList(input as Parameters<typeof toolList>[0]) });
  document.modelContext.registerTool({ name: "withdraw_question", execute: (input) => then(toolWithdraw(input as Parameters<typeof toolWithdraw>[0])) });
}

// --- Words ---

/** "just now", "5 min ago", "3 h ago", "2 days ago", or the date. */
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
