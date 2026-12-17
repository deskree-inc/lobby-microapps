// src/notes.ts
var KINDS = ["note", "next", "blocker"];
var KEY = "notes";
var MAX_NOTES = 1e3;
var MAX_TEXT = 2e3;
function cleanProject(project) {
  const p = project.trim().replace(/\\/g, "/");
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}
function projectName(project) {
  const p = cleanProject(project);
  const last = p.split("/").filter(Boolean).pop();
  return last ?? p;
}
function sameProject(a, b) {
  const x = cleanProject(a).toLowerCase(), y = cleanProject(b).toLowerCase();
  if (x === "" || y === "") return false;
  if (x === y) return true;
  const xPath = x.includes("/"), yPath = y.includes("/");
  if (xPath && yPath) return x.startsWith(y.endsWith("/") ? y : y + "/") || y.startsWith(x.endsWith("/") ? x : x + "/");
  if (xPath) return projectName(x) === y;
  if (yPath) return projectName(y) === x;
  return false;
}
function isNote(v) {
  if (typeof v !== "object" || v === null) return false;
  const n = v;
  return typeof n.id === "string" && typeof n.project === "string" && typeof n.text === "string" && KINDS.includes(n.kind) && typeof n.at === "number" && typeof n.by === "string" && (n.done === void 0 || typeof n.done === "number");
}
async function readNotes() {
  const value = await window.lobby.state.get(KEY);
  return Array.isArray(value) ? value.filter(isNote) : [];
}
function newestFirst(notes) {
  return [...notes].sort((a, b) => b.at - a.at);
}
var queue = Promise.resolve();
function change(fn) {
  const run = queue.then(async () => {
    const { notes, result } = fn(await readNotes());
    await window.lobby.state.set(KEY, notes);
    return result;
  });
  queue = run.catch(() => void 0);
  return run;
}
var EVENTS = { added: "note-added", changed: "note-changed" };
function publish(event, data) {
  void window.lobby.events?.publish(event, data).catch(() => void 0);
}
var announceAdded = (n) => publish(EVENTS.added, { id: n.id, project: n.project, projectName: projectName(n.project), kind: n.kind, text: n.text, by: n.by, at: n.at });
var announceChanged = (ids, change2) => {
  if (ids.length > 0) publish(EVENTS.changed, { ids, change: change2 });
};
function onNotesChanged(cb) {
  const events = window.lobby.events;
  if (!events) return false;
  events.on("handoff-notes", EVENTS.added, cb);
  events.on("handoff-notes", EVENTS.changed, cb);
  return true;
}
function newId() {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
function addNote(input) {
  const project = cleanProject(input.project), text = input.text.trim();
  if (project === "") return Promise.reject(new Error("Name the project the note is for."));
  if (text === "") return Promise.reject(new Error("The note is empty."));
  if (text.length > MAX_TEXT) return Promise.reject(new Error(`A note holds at most ${MAX_TEXT} characters.`));
  const note = { id: newId(), project, text, kind: input.kind ?? "note", at: Date.now(), by: (input.by ?? "").trim().slice(0, 80) };
  return change((notes) => {
    let kept = notes;
    if (kept.length >= MAX_NOTES) {
      const closed = kept.filter((n) => n.done !== void 0).sort((a, b) => (a.done ?? 0) - (b.done ?? 0));
      const drop = new Set(closed.slice(0, kept.length - MAX_NOTES + 1).map((n) => n.id));
      kept = kept.filter((n) => !drop.has(n.id));
      if (kept.length >= MAX_NOTES) throw new Error(`There are ${MAX_NOTES} open notes. Close some before adding more.`);
    }
    return { notes: [...kept, note], result: note };
  }).then((n) => (announceAdded(n), n));
}
function setDone(id, done) {
  return change((notes) => {
    let found = null;
    const next = notes.map((n) => {
      if (n.id !== id) return n;
      const { done: _, ...open } = n;
      found = done ? { ...open, done: n.done ?? Date.now() } : open;
      return found;
    });
    return { notes: next, result: found };
  }).then((n) => (n && announceChanged([n.id], done ? "closed" : "reopened"), n));
}
function forAgent(n) {
  return { id: n.id, project: n.project, kind: n.kind, text: n.text, written: new Date(n.at).toISOString(), ...n.by ? { by: n.by } : {}, ...n.done !== void 0 ? { closed: new Date(n.done).toISOString() } : {} };
}
async function toolAdd(input) {
  const note = await addNote(input);
  const open = (await readNotes()).filter((n) => n.done === void 0 && sameProject(n.project, note.project)).length;
  return { added: forAgent(note), openNotesForProject: open };
}
async function toolList(input) {
  const limit = Math.max(1, Math.min(200, Math.floor(input.limit ?? 50)));
  const all = await readNotes();
  const picked = newestFirst(all.filter((n) => (input.project === void 0 || sameProject(n.project, input.project)) && (input.kind === void 0 || n.kind === input.kind) && (input.includeClosed === true || n.done === void 0)));
  const result = { notes: picked.slice(0, limit).map(forAgent), total: picked.length };
  if (picked.length > limit) result.more = picked.length - limit;
  if (picked.length === 0 && input.project !== void 0) {
    const projects = [...new Set(all.filter((n) => n.done === void 0).map((n) => n.project))];
    result.projectsWithOpenNotes = projects.slice(0, 50);
  }
  return result;
}
async function toolClose(input) {
  const note = await setDone(input.id, input.reopen !== true);
  if (note === null) throw new Error("There is no note with that id.");
  return { note: forAgent(note) };
}
function serveTools(after) {
  const then = (p) => p.then((v) => (after(), v));
  document.modelContext.registerTool({ name: "add_note", execute: (input) => then(toolAdd(input)) });
  document.modelContext.registerTool({ name: "list_notes", execute: (input) => toolList(input) });
  document.modelContext.registerTool({ name: "close_note", execute: (input) => then(toolClose(input)) });
}
function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

// src/widget.ts
serveTools(() => void refresh());
var $ = (s) => document.querySelector(s);
var widget = $(".widget");
var count = $(".count");
var sub = $(".sub");
var latestProject = $(".latest-project");
var latestText = $(".latest-text");
async function refresh() {
  let open;
  try {
    open = (await readNotes()).filter((n) => n.done === void 0);
  } catch (e) {
    count.textContent = "";
    sub.textContent = e instanceof Error ? e.message : "The notes could not be read.";
    return;
  }
  count.textContent = String(open.length);
  const blockers = open.filter((n) => n.kind === "blocker").length, next = open.filter((n) => n.kind === "next").length;
  const projects = new Set(open.map((n) => n.project.toLowerCase())).size;
  sub.classList.toggle("blocked", blockers > 0);
  sub.textContent = open.length === 0 ? "No open notes" : blockers > 0 ? plural(blockers, "blocker", "blockers") : next > 0 ? plural(next, "next step", "next steps") : `open in ${plural(projects, "project", "projects")}`;
  const newest = newestFirst(open)[0];
  latestProject.textContent = newest ? projectName(newest.project) : "";
  latestText.textContent = newest ? newest.text : "Agents leave notes here for the next session.";
}
widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") void window.lobby.openPage();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
if (!onNotesChanged(() => void refresh())) {
  setInterval(() => {
    if (document.visibilityState === "visible") void refresh();
  }, 15e3);
}
void refresh();
