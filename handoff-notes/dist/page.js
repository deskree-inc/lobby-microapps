// src/notes.ts
var KINDS = ["note", "next", "blocker"];
var KIND_LABEL = { note: "Note", next: "Next step", blocker: "Blocker" };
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
function newestFirst(notes2) {
  return [...notes2].sort((a, b) => b.at - a.at);
}
var queue = Promise.resolve();
function change(fn) {
  const run = queue.then(async () => {
    const { notes: notes2, result } = fn(await readNotes());
    await window.lobby.state.set(KEY, notes2);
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
  return change((notes2) => {
    let kept = notes2;
    if (kept.length >= MAX_NOTES) {
      const closed2 = kept.filter((n) => n.done !== void 0).sort((a, b) => (a.done ?? 0) - (b.done ?? 0));
      const drop = new Set(closed2.slice(0, kept.length - MAX_NOTES + 1).map((n) => n.id));
      kept = kept.filter((n) => !drop.has(n.id));
      if (kept.length >= MAX_NOTES) throw new Error(`There are ${MAX_NOTES} open notes. Close some before adding more.`);
    }
    return { notes: [...kept, note], result: note };
  }).then((n) => (announceAdded(n), n));
}
function setDone(id, done) {
  return change((notes2) => {
    let found = null;
    const next = notes2.map((n) => {
      if (n.id !== id) return n;
      const { done: _, ...open } = n;
      found = done ? { ...open, done: n.done ?? Date.now() } : open;
      return found;
    });
    return { notes: next, result: found };
  }).then((n) => (n && announceChanged([n.id], done ? "closed" : "reopened"), n));
}
function removeNote(id) {
  return change((notes2) => {
    const next = notes2.filter((n) => n.id !== id);
    return { notes: next, result: next.length !== notes2.length };
  }).then((gone) => (gone && announceChanged([id], "removed"), gone));
}
function clearDone(mine) {
  return change((notes2) => {
    const next = notes2.filter((n) => n.done === void 0 || !mine(n));
    const kept = new Set(next.map((n) => n.id));
    return { notes: next, result: notes2.filter((n) => !kept.has(n.id)).map((n) => n.id) };
  }).then((ids) => (announceChanged(ids, "removed"), ids.length));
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
function ago(at, now = Date.now()) {
  const s = Math.max(0, Math.round((now - at) / 1e3));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  if (d < 14) return d === 1 ? "yesterday" : `${d} days ago`;
  return new Date(at).toLocaleDateString(void 0, { month: "short", day: "numeric" });
}
function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

// src/page.ts
serveTools(() => void refresh());
var $ = (s) => document.querySelector(s);
var el = (tag, cls = "", text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== void 0) e.textContent = text;
  return e;
};
var projectsList = $(".projects");
var title = $(".title");
var path = $(".path");
var composeProject = $(".compose-project");
var projectField = $("#project");
var known = $("#known");
var textField = $("#text");
var kindField = $(".kind");
var addButton = $(".add");
var problem = $(".problem");
var openList = $(".open-notes");
var empty = $(".empty");
var closed = $(".closed");
var closedTitle = $(".closed-title");
var closedList = $(".closed-notes");
var setupStatus = $(".setup-status");
var ALL = "all";
var notes = [];
var lobbyProjects = [];
var selected = ALL;
var granted;
function groupsOf(all) {
  const groups = lobbyProjects.map((p) => ({ key: "p:" + p.id, name: p.name, folders: p.places.map((pl) => pl.folder), notes: [] }));
  const loose = /* @__PURE__ */ new Map();
  for (const n of all) {
    const g = groups.find((g2) => g2.folders.some((f) => sameProject(n.project, f)) || sameProject(n.project, g2.name));
    if (g) {
      g.notes.push(n);
      continue;
    }
    const key = "n:" + cleanProject(n.project).toLowerCase();
    let lg = loose.get(key);
    if (!lg) loose.set(key, lg = { key, name: projectName(n.project), folders: [cleanProject(n.project)], notes: [] });
    lg.notes.push(n);
  }
  const newest = (g) => Math.max(0, ...g.notes.filter((n) => n.done === void 0).map((n) => n.at));
  return [...groups, ...loose.values()].sort((a, b) => newest(b) - newest(a) || a.name.localeCompare(b.name));
}
function openCount(g) {
  return g.notes.filter((n) => n.done === void 0).length;
}
function render() {
  const groups = groupsOf(notes);
  if (selected !== ALL && !groups.some((g) => g.key === selected)) selected = ALL;
  const current = groups.find((g) => g.key === selected) ?? { key: ALL, name: "All projects", folders: [], notes };
  const row = (g, label) => {
    const li = el("li"), b = el("button", "project" + (g.key === selected ? " on" : ""));
    b.type = "button";
    b.title = g.folders[0] ?? label;
    const open2 = openCount(g), blockers = g.notes.filter((n) => n.done === void 0 && n.kind === "blocker").length;
    b.append(el("span", "project-name", label), el("span", "project-count" + (blockers ? " blocked" : ""), open2 ? String(open2) : ""));
    b.addEventListener("click", () => {
      selected = g.key;
      problem.textContent = "";
      render();
    });
    li.append(b);
    return li;
  };
  projectsList.replaceChildren(row({ key: ALL, name: "All projects", folders: [], notes }, "All projects"), ...groups.map((g) => row(g, g.name)));
  known.replaceChildren(...groups.map((g) => {
    const o = el("option");
    o.value = g.folders[0] ?? g.name;
    return o;
  }));
  title.textContent = current.name;
  path.textContent = current.key !== ALL && current.folders[0]?.includes("/") ? current.folders[0] : "";
  composeProject.classList.toggle("hidden", current.key !== ALL);
  const showProject = current.key === ALL;
  const open = newestFirst(current.notes.filter((n) => n.done === void 0));
  const done = newestFirst(current.notes.filter((n) => n.done !== void 0));
  openList.replaceChildren(...open.map((n) => noteItem(n, showProject)));
  empty.textContent = open.length > 0 ? "" : notes.length === 0 ? "No notes yet. Agents leave them here with add_note at the end of a session, and read them with list_notes at the start of the next. You can add one above." : "No open notes here.";
  closed.classList.toggle("hidden", done.length === 0);
  closedTitle.textContent = plural(done.length, "closed note", "closed notes");
  closedList.replaceChildren(...done.map((n) => noteItem(n, showProject)));
}
function noteItem(n, showProject) {
  const li = el("li", `note ${n.kind}${n.done !== void 0 ? " is-closed" : ""}`);
  const meta = el("div", "note-meta");
  meta.append(el("span", "note-kind", KIND_LABEL[n.kind]));
  if (showProject) meta.append(el("span", "", projectName(n.project)));
  meta.append(el("span", "", [n.by, ago(n.at)].filter(Boolean).join(" \xB7 ")));
  const time = meta.lastElementChild;
  time.title = new Date(n.at).toLocaleString();
  meta.append(el("span", "spacer"));
  const act = (label, cls, fn) => {
    const b = el("button", "c-btn " + cls, label);
    b.type = "button";
    b.addEventListener("click", () => {
      b.disabled = true;
      fn().then(refresh, (e) => {
        problem.textContent = e instanceof Error ? e.message : String(e);
        b.disabled = false;
      });
    });
    meta.append(b);
  };
  if (n.done === void 0) act("Close", "", () => setDone(n.id, true));
  else act("Reopen", "ghost", () => setDone(n.id, false));
  act("Delete", "ghost", () => removeNote(n.id));
  li.append(el("p", "note-text", n.text), meta);
  return li;
}
async function refresh() {
  try {
    notes = await readNotes();
  } catch (e) {
    problem.textContent = e instanceof Error ? e.message : "The notes could not be read.";
  }
  render();
}
async function readProjects() {
  try {
    const feed = await window.lobby.sessions.read();
    granted = feed.granted;
    document.querySelectorAll(".more-projects").forEach((e) => e.classList.toggle("hidden", feed.granted));
    lobbyProjects = feed.granted ? await window.lobby.sessions.projects() : [];
  } catch {
    lobbyProjects = [];
  }
  render();
}
function add() {
  const group = groupsOf(notes).find((g) => g.key === selected);
  const project = group ? group.folders[0] ?? group.name : projectField.value;
  const kind = KINDS.includes(kindField.value) ? kindField.value : "note";
  problem.textContent = "";
  addButton.disabled = true;
  addNote({ project, text: textField.value, kind, by: "you" }).then(() => {
    textField.value = "";
    if (!group) projectField.value = "";
    return refresh();
  }, (e) => {
    problem.textContent = e instanceof Error ? e.message : String(e);
  }).finally(() => {
    addButton.disabled = false;
  });
}
addButton.addEventListener("click", add);
textField.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    add();
  }
});
$(".clear").addEventListener("click", () => {
  const group = groupsOf(notes).find((g) => g.key === selected);
  const ids = new Set((group ? group.notes : notes).map((n) => n.id));
  clearDone((n) => ids.has(n.id)).then(refresh, (e) => {
    problem.textContent = e instanceof Error ? e.message : String(e);
  });
});
$(".share").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["outside-tools"]);
  setupStatus.textContent = yes ? "Your agent sessions outside Lobby can now use add_note, list_notes and close_note." : "Not shared. You can switch it on in Lobby's settings.";
});
$(".show-projects").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["sessions"]);
  if (yes) await readProjects();
  else setupStatus.textContent = "Your projects stay hidden. Notes still group by the project agents name.";
});
window.lobby.sessions.onChange((feed) => {
  if (feed.granted !== granted) void readProjects();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    void refresh();
    void readProjects();
  }
});
if (!onNotesChanged(() => void refresh())) {
  setInterval(() => {
    if (document.visibilityState === "visible") void refresh();
  }, 5e3);
}
void refresh();
void readProjects();
