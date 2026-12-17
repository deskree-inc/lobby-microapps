// The page: the projects on the left, with how many notes each has open, and one project's notes on the right, with a
// field to add one. Lobby's own list of projects joins in once the person lets the page see their sessions. Every piece
// of text goes on the page as text, never as markup.
import { addNote, ago, clearDone, cleanProject, KIND_LABEL, Kind, KINDS, newestFirst, Note, onNotesChanged, plural, projectName, readNotes, removeNote, sameProject, serveTools, setDone } from "./notes";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools(() => void refresh());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const projectsList = $(".projects"), title = $(".title"), path = $(".path");
const composeProject = $(".compose-project"), projectField = $<HTMLInputElement>("#project"), known = $("#known");
const textField = $<HTMLTextAreaElement>("#text"), kindField = $<HTMLSelectElement>(".kind"), addButton = $<HTMLButtonElement>(".add"), problem = $(".problem");
const openList = $(".open-notes"), empty = $(".empty"), closed = $<HTMLDetailsElement>(".closed"), closedTitle = $(".closed-title"), closedList = $(".closed-notes");
const setupStatus = $(".setup-status");

/** A project on the left: one of Lobby's (its folders), or the name a note gave that no project of Lobby's matched. */
interface Group { key: string; name: string; folders: string[]; notes: Note[] }
const ALL = "all";

let notes: Note[] = [];
let lobbyProjects: { id: string; name: string; places: { folder: string }[] }[] = [];
let selected = ALL;
let granted: boolean | undefined;

function groupsOf(all: Note[]): Group[] {
  const groups: Group[] = lobbyProjects.map((p) => ({ key: "p:" + p.id, name: p.name, folders: p.places.map((pl) => pl.folder), notes: [] }));
  const loose = new Map<string, Group>();
  for (const n of all) {
    const g = groups.find((g) => g.folders.some((f) => sameProject(n.project, f)) || sameProject(n.project, g.name));
    if (g) { g.notes.push(n); continue; }
    const key = "n:" + cleanProject(n.project).toLowerCase();
    let lg = loose.get(key);
    if (!lg) loose.set(key, (lg = { key, name: projectName(n.project), folders: [cleanProject(n.project)], notes: [] }));
    lg.notes.push(n);
  }
  const newest = (g: Group) => Math.max(0, ...g.notes.filter((n) => n.done === undefined).map((n) => n.at));
  return [...groups, ...loose.values()].sort((a, b) => newest(b) - newest(a) || a.name.localeCompare(b.name));
}

function openCount(g: { notes: Note[] }) {
  return g.notes.filter((n) => n.done === undefined).length;
}

function render(): void {
  const groups = groupsOf(notes);
  if (selected !== ALL && !groups.some((g) => g.key === selected)) selected = ALL;
  const current: Group = groups.find((g) => g.key === selected) ?? { key: ALL, name: "All projects", folders: [], notes };

  // The projects.
  const row = (g: Group, label: string) => {
    const li = el("li"), b = el("button", "project" + (g.key === selected ? " on" : ""));
    b.type = "button";
    b.title = g.folders[0] ?? label;
    const open = openCount(g), blockers = g.notes.filter((n) => n.done === undefined && n.kind === "blocker").length;
    b.append(el("span", "project-name", label), el("span", "project-count" + (blockers ? " blocked" : ""), open ? String(open) : ""));
    b.addEventListener("click", () => { selected = g.key; problem.textContent = ""; render(); });
    li.append(b);
    return li;
  };
  projectsList.replaceChildren(row({ key: ALL, name: "All projects", folders: [], notes }, "All projects"), ...groups.map((g) => row(g, g.name)));
  known.replaceChildren(...groups.map((g) => { const o = el("option"); o.value = g.folders[0] ?? g.name; return o; }));

  // The header and the field.
  title.textContent = current.name;
  path.textContent = current.key !== ALL && current.folders[0]?.includes("/") ? current.folders[0] : "";
  composeProject.classList.toggle("hidden", current.key !== ALL);

  // The notes.
  const showProject = current.key === ALL;
  const open = newestFirst(current.notes.filter((n) => n.done === undefined));
  const done = newestFirst(current.notes.filter((n) => n.done !== undefined));
  openList.replaceChildren(...open.map((n) => noteItem(n, showProject)));
  empty.textContent = open.length > 0 ? "" : notes.length === 0
    ? "No notes yet. Agents leave them here with add_note at the end of a session, and read them with list_notes at the start of the next. You can add one above."
    : "No open notes here.";
  closed.classList.toggle("hidden", done.length === 0);
  closedTitle.textContent = plural(done.length, "closed note", "closed notes");
  closedList.replaceChildren(...done.map((n) => noteItem(n, showProject)));
}

function noteItem(n: Note, showProject: boolean): HTMLLIElement {
  const li = el("li", `note ${n.kind}${n.done !== undefined ? " is-closed" : ""}`);
  const meta = el("div", "note-meta");
  meta.append(el("span", "note-kind", KIND_LABEL[n.kind]));
  if (showProject) meta.append(el("span", "", projectName(n.project)));
  meta.append(el("span", "", [n.by, ago(n.at)].filter(Boolean).join(" · ")));
  const time = meta.lastElementChild as HTMLElement;
  time.title = new Date(n.at).toLocaleString();
  meta.append(el("span", "spacer"));
  const act = (label: string, cls: string, fn: () => Promise<unknown>) => {
    const b = el("button", "c-btn " + cls, label);
    b.type = "button";
    b.addEventListener("click", () => {
      b.disabled = true;
      fn().then(refresh, (e) => { problem.textContent = e instanceof Error ? e.message : String(e); b.disabled = false; });
    });
    meta.append(b);
  };
  if (n.done === undefined) act("Close", "", () => setDone(n.id, true));
  else act("Reopen", "ghost", () => setDone(n.id, false));
  act("Delete", "ghost", () => removeNote(n.id));
  li.append(el("p", "note-text", n.text), meta);
  return li;
}

async function refresh(): Promise<void> {
  try {
    notes = await readNotes();
  } catch (e) {
    problem.textContent = e instanceof Error ? e.message : "The notes could not be read.";
  }
  render();
}

async function readProjects(): Promise<void> {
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

// Adding a note.
function add(): void {
  const group = groupsOf(notes).find((g) => g.key === selected);
  const project = group ? (group.folders[0] ?? group.name) : projectField.value;
  const kind = KINDS.includes(kindField.value as Kind) ? (kindField.value as Kind) : "note";
  problem.textContent = "";
  addButton.disabled = true;
  addNote({ project, text: textField.value, kind, by: "you" }).then(() => {
    textField.value = "";
    if (!group) projectField.value = "";
    return refresh();
  }, (e) => {
    problem.textContent = e instanceof Error ? e.message : String(e);
  }).finally(() => { addButton.disabled = false; });
}
addButton.addEventListener("click", add);
textField.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); add(); }
});

$(".clear").addEventListener("click", () => {
  const group = groupsOf(notes).find((g) => g.key === selected);
  const ids = new Set((group ? group.notes : notes).map((n) => n.id));
  clearDone((n) => ids.has(n.id)).then(refresh, (e) => { problem.textContent = e instanceof Error ? e.message : String(e); });
});

// The two asks: share the tools with agents outside Lobby, and see Lobby's projects.
$(".share").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["outside-tools"]);
  setupStatus.textContent = yes ? "Your agent sessions outside Lobby can now use add_note, list_notes and close_note." : "Not shared. You can switch it on in Lobby's settings.";
});
$(".show-projects").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["sessions"]);
  if (yes) await readProjects();
  else setupStatus.textContent = "Your projects stay hidden. Notes still group by the project agents name.";
});
// (sessions change often; the projects are read again only when the switch turns, or when the page comes back)
window.lobby.sessions.onChange((feed) => {
  if (feed.granted !== granted) void readProjects();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") { void refresh(); void readProjects(); }
});
// A tool call served by the widget, or a note added in another window, reaches the page as an event at once. An
// older Lobby has no events, so there the page reads again now and then while on show.
if (!onNotesChanged(() => void refresh())) {
  setInterval(() => {
    if (document.visibilityState === "visible") void refresh();
  }, 5_000);
}

void refresh();
void readProjects();
