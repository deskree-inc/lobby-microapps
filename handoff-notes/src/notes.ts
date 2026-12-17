// The notes, kept in the microapp's state under one key, and the rules both the page and the widget follow to read,
// add, close and remove them. Each frame changes the notes one call at a time, and each change reads them afresh,
// since the page and the widget (and a tool call in either) may each have changed them since.

export type Kind = "note" | "next" | "blocker";
export const KINDS: readonly Kind[] = ["note", "next", "blocker"];
export const KIND_LABEL: Record<Kind, string> = { note: "Note", next: "Next step", blocker: "Blocker" };

export interface Note {
  id: string;
  /** The project the note is for: a folder, as an agent's working directory gives it, or a name. */
  project: string;
  text: string;
  kind: Kind;
  /** When it was written, in ms since 1970. */
  at: number;
  /** Who wrote it, in their own words ("Claude Code", "me"); empty when not given. */
  by: string;
  /** When it was closed, in ms; absent while it is open. */
  done?: number;
}

const KEY = "notes";
export const MAX_NOTES = 1000;
export const MAX_TEXT = 2000;

// --- Projects ---

/** A project as written, trimmed and without a trailing slash (a lone "/" stays). */
export function cleanProject(project: string): string {
  const p = project.trim().replace(/\\/g, "/");
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

/** The project's last folder name, for showing it: "/a/b/shop" is "shop", and a plain name is itself. */
export function projectName(project: string): string {
  const p = cleanProject(project);
  const last = p.split("/").filter(Boolean).pop();
  return last ?? p;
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

function isNote(v: unknown): v is Note {
  if (typeof v !== "object" || v === null) return false;
  const n = v as Record<string, unknown>;
  return typeof n.id === "string" && typeof n.project === "string" && typeof n.text === "string" && KINDS.includes(n.kind as Kind) &&
    typeof n.at === "number" && typeof n.by === "string" && (n.done === undefined || typeof n.done === "number");
}

/** Every note kept; anything saved that is not a note is left out. */
export async function readNotes(): Promise<Note[]> {
  const value = await window.lobby.state.get(KEY);
  return Array.isArray(value) ? (value as unknown[]).filter(isNote) : [];
}

/** Newest first. */
export function newestFirst(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => b.at - a.at);
}

// --- Changing ---

let queue: Promise<unknown> = Promise.resolve();
/** Runs one change at a time in this frame, each on the notes as saved now, and saves what it gives back. */
function change<T>(fn: (notes: Note[]) => { notes: Note[]; result: T }): Promise<T> {
  const run = queue.then(async () => {
    const { notes, result } = fn(await readNotes());
    await window.lobby.state.set(KEY, notes as unknown as Parameters<typeof window.lobby.state.set>[1]);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

// --- Events ---

/** What the events carry. note-added: the note as written. note-changed: which notes, and what happened to them. */
export type Change = "closed" | "reopened" | "removed";
export const EVENTS = { added: "note-added", changed: "note-changed" } as const;

/** Tells every frame of this microapp, and each microapp that hears these events, that the notes changed. Nothing is
 *  kept: a frame that is not running misses it and reads the notes when it starts. An older Lobby has no events. */
function publish(event: string, data: Parameters<NonNullable<typeof window.lobby.events>["publish"]>[1]): void {
  void window.lobby.events?.publish(event, data).catch(() => undefined);
}
const announceAdded = (n: Note) =>
  publish(EVENTS.added, { id: n.id, project: n.project, projectName: projectName(n.project), kind: n.kind, text: n.text, by: n.by, at: n.at });
const announceChanged = (ids: string[], change: Change) => { if (ids.length > 0) publish(EVENTS.changed, { ids, change }); };

/** Calls back on every change any frame of this microapp makes, so a widget and a page stay current. Returns
 *  false when this Lobby has no events, so the caller keeps reading now and then instead. */
export function onNotesChanged(cb: () => void): boolean {
  const events = window.lobby.events;
  if (!events) return false;
  events.on("handoff-notes", EVENTS.added, cb);
  events.on("handoff-notes", EVENTS.changed, cb);
  return true;
}

function newId(): string {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

export interface AddInput { project: string; text: string; kind?: Kind; by?: string }

/** Adds one note. When the notes are full, the oldest closed ones make room; with none closed, it is refused. */
export function addNote(input: AddInput): Promise<Note> {
  const project = cleanProject(input.project), text = input.text.trim();
  if (project === "") return Promise.reject(new Error("Name the project the note is for."));
  if (text === "") return Promise.reject(new Error("The note is empty."));
  if (text.length > MAX_TEXT) return Promise.reject(new Error(`A note holds at most ${MAX_TEXT} characters.`));
  const note: Note = { id: newId(), project, text, kind: input.kind ?? "note", at: Date.now(), by: (input.by ?? "").trim().slice(0, 80) };
  return change((notes) => {
    let kept = notes;
    if (kept.length >= MAX_NOTES) {
      const closed = kept.filter((n) => n.done !== undefined).sort((a, b) => (a.done ?? 0) - (b.done ?? 0));
      const drop = new Set(closed.slice(0, kept.length - MAX_NOTES + 1).map((n) => n.id));
      kept = kept.filter((n) => !drop.has(n.id));
      if (kept.length >= MAX_NOTES) throw new Error(`There are ${MAX_NOTES} open notes. Close some before adding more.`);
    }
    return { notes: [...kept, note], result: note };
  }).then((n) => (announceAdded(n), n));
}

/** Closes a note, or opens it again. Resolves to the note, or null when there is no note with that id. */
export function setDone(id: string, done: boolean): Promise<Note | null> {
  return change((notes) => {
    let found: Note | null = null;
    const next = notes.map((n) => {
      if (n.id !== id) return n;
      const { done: _, ...open } = n;
      found = done ? { ...open, done: n.done ?? Date.now() } : open;
      return found;
    });
    return { notes: next, result: found as Note | null };
  }).then((n) => (n && announceChanged([n.id], done ? "closed" : "reopened"), n));
}

/** Removes a note for good. Resolves to whether there was one. */
export function removeNote(id: string): Promise<boolean> {
  return change((notes) => {
    const next = notes.filter((n) => n.id !== id);
    return { notes: next, result: next.length !== notes.length };
  }).then((gone) => (gone && announceChanged([id], "removed"), gone));
}

/** Removes every closed note of the notes that pass `mine`. Resolves to how many went. */
export function clearDone(mine: (n: Note) => boolean): Promise<number> {
  return change((notes) => {
    const next = notes.filter((n) => n.done === undefined || !mine(n));
    const kept = new Set(next.map((n) => n.id));
    return { notes: next, result: notes.filter((n) => !kept.has(n.id)).map((n) => n.id) };
  }).then((ids) => (announceChanged(ids, "removed"), ids.length));
}

// --- Tools ---

/** A note as a tool gives it back: its time as an ISO date, and no field that is empty. */
function forAgent(n: Note) {
  return { id: n.id, project: n.project, kind: n.kind, text: n.text, written: new Date(n.at).toISOString(), ...(n.by ? { by: n.by } : {}), ...(n.done !== undefined ? { closed: new Date(n.done).toISOString() } : {}) };
}

export async function toolAdd(input: { project: string; text: string; kind?: Kind; by?: string }) {
  const note = await addNote(input);
  const open = (await readNotes()).filter((n) => n.done === undefined && sameProject(n.project, note.project)).length;
  return { added: forAgent(note), openNotesForProject: open };
}

export async function toolList(input: { project?: string; kind?: Kind; includeClosed?: boolean; limit?: number }) {
  const limit = Math.max(1, Math.min(200, Math.floor(input.limit ?? 50)));
  const all = await readNotes();
  const picked = newestFirst(all.filter((n) => (input.project === undefined || sameProject(n.project, input.project)) &&
    (input.kind === undefined || n.kind === input.kind) && (input.includeClosed === true || n.done === undefined)));
  const result: Record<string, unknown> = { notes: picked.slice(0, limit).map(forAgent), total: picked.length };
  if (picked.length > limit) result.more = picked.length - limit;
  if (picked.length === 0 && input.project !== undefined) {
    // (no note matched: say which projects do have open notes, so the agent can try another name)
    const projects = [...new Set(all.filter((n) => n.done === undefined).map((n) => n.project))];
    result.projectsWithOpenNotes = projects.slice(0, 50);
  }
  return result;
}

export async function toolClose(input: { id: string; reopen?: boolean }) {
  const note = await setDone(input.id, input.reopen !== true);
  if (note === null) throw new Error("There is no note with that id.");
  return { note: forAgent(note) };
}

/** Serves the microapp's three tools from this frame. Called first thing, before anything waits. */
export function serveTools(after: () => void): void {
  const then = <T>(p: Promise<T>) => p.then((v) => (after(), v));
  document.modelContext.registerTool({ name: "add_note", execute: (input) => then(toolAdd(input as Parameters<typeof toolAdd>[0])) });
  document.modelContext.registerTool({ name: "list_notes", execute: (input) => toolList(input as Parameters<typeof toolList>[0]) });
  document.modelContext.registerTool({ name: "close_note", execute: (input) => then(toolClose(input as Parameters<typeof toolClose>[0])) });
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
