// The page: the library on the left, one playbook on the right with its steps, a way to run it on a project, and its
// past runs. Every piece of text goes on the page as text, never as markup.
import {
  addToRun, ago, byName, clearRuns, deletePlaybook, keepRun, matches, pastePrompt, Playbook, plural, readPlaybooks, readRuns,
  restoreStarters, Run, runPrompt, savePlaybook, serveTools, checklist,
} from "./playbooks";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools(() => void refresh());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const search = $<HTMLInputElement>(".search"), list = $(".list"), listEmpty = $(".list-empty"), setupStatus = $(".setup-status");
const view = $(".view"), editor = $(".editor"), nothing = $(".nothing");
const title = $(".title"), summary = $(".summary"), steps = $(".steps"), copied = $(".copied"), copyBox = $<HTMLTextAreaElement>(".copy-box");
const projectField = $<HTMLSelectElement>(".project"), go = $<HTMLButtonElement>(".go"), stop = $<HTMLButtonElement>(".stop"), allow = $<HTMLButtonElement>(".allow");
const runStatus = $(".run-status"), output = $(".output");
const follow = $(".follow"), askField = $<HTMLTextAreaElement>(".ask"), askGo = $<HTMLButtonElement>(".ask-go"), askEnd = $<HTMLButtonElement>(".ask-end");
const history = $<HTMLDetailsElement>(".history"), historyTitle = $(".history-title"), runsList = $(".runs");
const editorTitle = $(".editor-title"), nameField = $<HTMLInputElement>("#name"), sumField = $<HTMLInputElement>("#sum"), stepsField = $<HTMLTextAreaElement>("#stepsField");
const problem = $(".problem"), saveButton = $<HTMLButtonElement>(".save");

let playbooks: Playbook[] = [];
let runs: Run[] = [];
let projects: { name: string; folder: string }[] = [];
let selected: string | null = null;
/** The playbook being edited: its id, or "" for a new one; null when not editing. */
let editing: string | null = null;

/** The one task running from this page, if any, and what it has written so far. ask: the question, for a follow-up. */
interface Active { playbookId: string; folder: string; project: string; taskId: string | null; text: string; message: number; at: number; ask?: string }
let active: Active | null = null;
/** The last finished run, whose session Lobby keeps open for follow-up questions: the kept run it adds to, the id of
 *  its last turn, and when Lobby closes it (10 minutes after that turn). One at a time. */
interface Talk { playbookId: string; runId: string; taskId: string; folder: string; project: string; until: number }
let talk: Talk | null = null;
const KEPT_FOR = 10 * 60_000;
/** What the last run of each playbook ended with, shown until another starts: an error or a note. */
/** Whether a run was refused because a permission is off, so the page offers to ask for it. */
let needsAllow = false;
/** The past runs shown open: those the person opened, and each run this page finished. */
const openRuns = new Set<string>();
const lastStatus = new Map<string, { text: string; error: boolean }>();

// --- Drawing ---

function render(): void {
  const all = byName(playbooks);
  const q = search.value.trim();
  const shown = q ? all.filter((p) => matches(p, q)) : all;
  if (selected === null || !playbooks.some((p) => p.id === selected)) selected = all[0]?.id ?? null;
  const current = playbooks.find((p) => p.id === selected);

  list.replaceChildren(...shown.map((p) => {
    const li = el("li"), b = el("button", "item" + (p.id === selected && editing === null ? " on" : "") + (active?.playbookId === p.id ? " running" : ""));
    b.type = "button";
    b.append(el("span", "item-name", p.name), el("span", "item-meta",
      active?.playbookId === p.id ? `Running on ${active.project}` : [plural(p.steps.length, "step", "steps"), p.lastRun ? `ran ${ago(p.lastRun)}` : ""].filter(Boolean).join(" · ")));
    b.addEventListener("click", () => { selected = p.id; editing = null; copied.textContent = ""; render(); });
    li.append(b);
    return li;
  }));
  listEmpty.textContent = shown.length ? "" : q ? "No playbook matches." : "";

  editor.classList.toggle("hidden", editing === null);
  view.classList.toggle("hidden", editing !== null || !current);
  nothing.classList.toggle("hidden", editing !== null || !!current);
  if (editing !== null || !current) return;

  title.textContent = current.name;
  summary.textContent = current.summary;
  steps.replaceChildren(...current.steps.map((s) => el("li", "step", s)));
  renderRun(current);
  renderHistory(current);
}

function renderRun(p: Playbook): void {
  const mine = active?.playbookId === p.id;
  const kept = projectField.value;
  projectField.replaceChildren(...(projects.length ? projects.map((pr) => {
    const o = el("option", "", pr.name);
    o.value = pr.folder;
    o.title = pr.folder;
    return o;
  }) : [Object.assign(el("option", "", "No projects to show"), { value: "" })]));
  if (projects.some((pr) => pr.folder === kept)) projectField.value = kept;
  projectField.disabled = projects.length === 0 || active !== null;
  allow.classList.toggle("hidden", projects.length > 0 && !needsAllow);
  allow.textContent = projects.length ? "Allow" : "Show my projects";
  go.classList.toggle("hidden", mine);
  go.disabled = projects.length === 0 || active !== null;
  stop.classList.toggle("hidden", !mine);

  const status = lastStatus.get(p.id);
  runStatus.classList.toggle("error", !mine && status?.error === true);
  runStatus.textContent = mine && active!.ask !== undefined ? `Your agent is answering about ${active!.project}…`
    : mine ? `Your agent is working through ${plural(p.steps.length, "step", "steps")} on ${active!.project}…`
    : active ? `${playbooks.find((x) => x.id === active!.playbookId)?.name ?? "Another playbook"} is running. One runs at a time.`
    : status?.text ?? (projects.length ? "" : "Lobby lists the projects your agents worked in. Show my projects lets this page see them.");
  output.classList.toggle("hidden", !mine || active!.text === "");
  if (mine) output.textContent = active!.text;
  if (talk && Date.now() > talk.until) talk = null;
  follow.classList.toggle("hidden", talk?.playbookId !== p.id || active !== null);
}

/** Closes the kept session, if there is one: a new run, Done, or leaving the page. */
function endTalk(): void {
  if (talk) void window.lobby.agent.end(talk.taskId);
  talk = null;
}

function renderHistory(p: Playbook): void {
  const mine = runs.filter((r) => r.playbookId === p.id);
  history.classList.toggle("hidden", mine.length === 0);
  historyTitle.textContent = plural(mine.length, "past run", "past runs");
  runsList.replaceChildren(...mine.map((r) => {
    const li = el("li"), d = el("details", "run-item"), s = el("summary");
    // (kept open across redraws: the page reads the library again every few seconds)
    d.open = openRuns.has(r.id);
    d.addEventListener("toggle", () => { if (d.open) openRuns.add(r.id); else openRuns.delete(r.id); });
    s.append(el("span", "run-project", r.project), el("span", "run-when", ago(r.at)),
      el("span", `run-outcome ${r.outcome}`, r.outcome === "completed" ? "" : r.outcome === "failed" ? "Failed" : "Stopped"));
    (s.children[1] as HTMLElement).title = `${new Date(r.at).toLocaleString()} · ${r.folder}`;
    d.append(s, el("div", "run-text", r.text || "No answer."));
    li.append(d);
    return li;
  }));
}

// --- Reading ---

async function refresh(): Promise<void> {
  try {
    [playbooks, runs] = await Promise.all([readPlaybooks(), readRuns()]);
  } catch (e) {
    setupStatus.textContent = message(e);
  }
  render();
}

async function readProjects(): Promise<void> {
  try {
    const all = await window.lobby.sessions.projects();
    projects = all.flatMap((p) => p.places.map((pl, i) => ({
      name: p.places.length > 1 && i > 0 ? `${p.name} (${pl.branch ?? pl.folder.split("/").pop()})` : p.name,
      folder: pl.folder,
    })));
  } catch {
    projects = [];
  }
  render();
}

// --- Running ---

// Started straight from the click, before anything waits: a task that reads a project starts only right after one.
go.addEventListener("click", () => {
  const p = playbooks.find((x) => x.id === selected), folder = projectField.value;
  const pr = projects.find((x) => x.folder === folder);
  if (!p || !pr || active) return;
  endTalk();
  const task: Active = { playbookId: p.id, folder, project: pr.name, taskId: null, text: "", message: -1, at: Date.now() };
  active = task;
  lastStatus.delete(p.id);
  // keep: Lobby keeps the session open after the answer, so the person can ask about it (see Asking about a run).
  const started = window.lobby.agent.run({ prompt: runPrompt(folder), data: checklist(p), project: folder, keep: true }, (e) => {
    if (e.type === "text") {
      // Only the highest-numbered message is the answer; what came before is the agent on its way.
      const n = e.message ?? 0;
      if (n > task.message) { task.message = n; task.text = ""; }
      if (n === task.message) task.text += e.text;
      if (active === task) render();
      return;
    }
    if (e.type !== "done") return;
    if (active === task) active = null;
    const text = e.outcome === "failed" ? (e.reason ?? "Your agent stopped before it finished. Try again.") : task.text.trim();
    if (e.outcome === "completed" && text === "") lastStatus.set(p.id, { text: "Your agent gave no answer. Try again.", error: true });
    else if (e.outcome === "failed") lastStatus.set(p.id, { text, error: true });
    else if (e.outcome === "cancelled") lastStatus.set(p.id, { text: "Stopped.", error: false });
    keepRun({ playbookId: p.id, playbookName: p.name, folder, project: pr.name, at: task.at, outcome: e.outcome, text })
      .then(async (kept) => {
        history.open = true;
        openRuns.add(kept.id);
        // (a failed or stopped turn closes the session; the done event can come before run's answer names the task)
        const taskId = task.taskId ?? await started.then((r) => (r.ok ? r.taskId : null), () => null);
        if (e.outcome === "completed" && text !== "" && taskId) talk = { playbookId: p.id, runId: kept.id, taskId, folder, project: pr.name, until: Date.now() + KEPT_FOR };
        return refresh();
      }, (err) => { lastStatus.set(p.id, { text: message(err), error: true }); render(); });
  });
  render();
  started.then((r) => {
    if (r.ok) { task.taskId = r.taskId; return; }
    if (active === task) active = null;
    lastStatus.set(p.id, { text: r.reason, error: true });
    needsAllow = /switched off/.test(r.reason);
    render();
  }, (err) => {
    if (active === task) active = null;
    lastStatus.set(p.id, { text: message(err), error: true });
    render();
  });
});

// --- Asking about a run ---

// A follow-up turn on the kept session: the agent still has the project, the playbook and its answer. The question
// is the person's own, so it goes as the prompt. Its answer is added to the run it asks about.
function ask(): void {
  const question = askField.value.trim(), t = talk;
  if (!question || !t || active) return;
  const task: Active = { playbookId: t.playbookId, folder: t.folder, project: t.project, taskId: null, text: "", message: -1, at: Date.now(), ask: question };
  active = task;
  lastStatus.delete(t.playbookId);
  const closed = (text: string, error: boolean) => { talk = null; lastStatus.set(t.playbookId, { text, error }); };
  window.lobby.agent.followUp(t.taskId, { prompt: question }, (e) => {
    if (e.type === "text") {
      const n = e.message ?? 0;
      if (n > task.message) { task.message = n; task.text = ""; }
      if (n === task.message) task.text += e.text;
      if (active === task) render();
      return;
    }
    if (e.type !== "done") return;
    if (active === task) active = null;
    const answer = task.text.trim();
    if (e.outcome === "completed" && answer !== "") {
      askField.value = "";
      if (task.taskId) talk = { ...t, taskId: task.taskId, until: Date.now() + KEPT_FOR };
      void addToRun(t.runId, question, answer).then(() => { openRuns.add(t.runId); history.open = true; return refresh(); });
      return;
    }
    // A failed or stopped turn closes the session.
    if (e.outcome === "failed") closed(e.reason ?? "Your agent stopped before it answered. Run the playbook again.", true);
    else if (e.outcome === "cancelled") closed("Stopped.", false);
    else {
      if (task.taskId) talk = { ...t, taskId: task.taskId, until: Date.now() + KEPT_FOR };
      lastStatus.set(t.playbookId, { text: "Your agent gave no answer. Ask again.", error: true });
    }
    render();
  }).then((r) => {
    if (r.ok) { task.taskId = r.taskId; return; }
    if (active === task) active = null;
    closed(`${r.reason} Run the playbook again to ask about it.`, true);
    render();
  }, (err) => {
    if (active === task) active = null;
    closed(message(err), true);
    render();
  });
  render();
}
askGo.addEventListener("click", ask);
askField.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); ask(); }
});
askEnd.addEventListener("click", () => { endTalk(); render(); });
window.addEventListener("pagehide", endTalk);

stop.addEventListener("click", () => {
  if (active?.taskId) void window.lobby.agent.cancel(active.taskId);
});

allow.addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["agent-read", "agent-projects"]).catch(() => false);
  if (selected) lastStatus.delete(selected);
  if (yes) { needsAllow = false; await readProjects(); }
  else { if (selected) lastStatus.set(selected, { text: "Not allowed. You can switch it on in Lobby's settings.", error: false }); render(); }
});

// --- Copying ---

// The page's origin is opaque, so the clipboard API may be refused; copying the selected text is the fallback.
$(".copy").addEventListener("click", async () => {
  const p = playbooks.find((x) => x.id === selected);
  if (!p) return;
  const text = pastePrompt(p);
  let ok = false;
  try {
    await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(no, 1000))]);
    ok = true;
  } catch {
    copyBox.value = text;
    copyBox.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
  }
  copied.textContent = ok ? "Copied. Paste it into any agent session." : "Could not copy. Press ⌘C now.";
});

// --- Editing ---

function openEditor(p: Playbook | null): void {
  editing = p ? p.id : "";
  editorTitle.textContent = p ? `Edit ${p.name}` : "New playbook";
  nameField.value = p?.name ?? "";
  sumField.value = p?.summary ?? "";
  stepsField.value = p ? p.steps.join("\n") : "";
  problem.textContent = "";
  render();
  nameField.focus();
}

$(".new").addEventListener("click", () => openEditor(null));
$(".edit").addEventListener("click", () => openEditor(playbooks.find((x) => x.id === selected) ?? null));
$(".cancel").addEventListener("click", () => { editing = null; render(); });

function save(): void {
  problem.textContent = "";
  saveButton.disabled = true;
  savePlaybook({ id: editing ?? "", name: nameField.value, summary: sumField.value, steps: stepsField.value })
    .then((p) => { selected = p.id; editing = null; search.value = ""; return refresh(); }, (e) => { problem.textContent = message(e); })
    .finally(() => { saveButton.disabled = false; });
}
saveButton.addEventListener("click", save);
editor.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); }
  if (e.key === "Escape") { editing = null; render(); }
});

$(".delete").addEventListener("click", async (e) => {
  const b = e.currentTarget as HTMLButtonElement;
  const p = playbooks.find((x) => x.id === selected);
  if (!p) return;
  // (a second press within a few seconds deletes: no dialog in a microapp's page)
  if (b.dataset.sure !== p.id) {
    b.dataset.sure = p.id;
    b.textContent = "Press again to delete";
    setTimeout(() => { delete b.dataset.sure; b.textContent = "Delete"; }, 4000);
    return;
  }
  delete b.dataset.sure;
  b.textContent = "Delete";
  try {
    await deletePlaybook(p.id);
    await clearRuns(p.id);
    selected = null;
  } catch (err) {
    copied.textContent = message(err);
  }
  await refresh();
});

$(".clear-runs").addEventListener("click", () => {
  if (selected) clearRuns(selected).then(refresh, (e) => { setupStatus.textContent = message(e); });
});

// --- The library ---

search.addEventListener("input", render);
search.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const first = list.querySelector<HTMLButtonElement>(".item");
    first?.click();
  }
});

$(".restore").addEventListener("click", () => {
  restoreStarters().then((n) => {
    setupStatus.textContent = n ? `${plural(n, "starter", "starters")} added back.` : "Every starter is already in your library.";
    return refresh();
  }, (e) => { setupStatus.textContent = message(e); });
});

$(".share").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["outside-tools"]).catch(() => false);
  setupStatus.textContent = yes
    ? "Shared. Ask your agent to run a playbook by name: it calls playbooks__get_playbook."
    : "Not shared. You can switch it on in Lobby's settings.";
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") { void refresh(); void readProjects(); }
});
// (a tool call served by the widget may change the library; read again now and then while on show)
setInterval(() => {
  if (document.visibilityState === "visible" && editing === null) void refresh();
}, 5_000);

void refresh();
void readProjects();
