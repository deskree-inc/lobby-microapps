// The page: every open question across projects, urgent and longest-waiting first, each answered in place with a click
// on an option, a written answer, or "Your call". Answered and withdrawn ones fold up below. On the side: sharing the
// tools, a line for agents' instructions, whether a session still runs in each project, and the decision log. Every
// piece of text goes on the page as text, never as markup.
import {
  ago, answerAndLog, clearClosed, closedAt, inDeskOrder, isOpen, onDeskChange, plural, projectName, Question, readQuestions, readSettings,
  remind, remove, sameProject, saveSettings, serveTools, statusOf,
} from "./questions";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools(() => void refresh());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const summary = $(".summary"), filters = $(".filters"), problem = $(".problem");
const openList = $(".open-questions"), empty = $(".empty"), emptyTitle = $(".empty-title"), emptyText = $(".empty-text");
const closed = $<HTMLDetailsElement>(".closed"), closedTitle = $(".closed-title"), closedList = $(".closed-questions");
const setupStatus = $(".setup-status"), logBox = $<HTMLInputElement>(".log-decisions"), logStatus = $(".log-status");
const showSessions = $<HTMLButtonElement>(".show-sessions"), sessionsText = $(".sessions-text");

const TIP = "When a choice is mine to make but need not stop you, ask it with ask-me-desk__ask_person (your own name for it may start with lobby_ or mcp__lobby__) and keep working on your assumption. " +
  "Call ask-me-desk__get_answer with the id at natural breaks and before you finish. When you start, call get_answer with your working directory to pick up answers left for you. " +
  "Only when you cannot go on without the answer, give ask_person a wait of 45 seconds, then call get_answer with a wait of 45 until the answer is there.";
$(".tip").textContent = TIP;

let questions: Question[] = [];
let filter = "";
let sessions: { cwd: string; status: string }[] | null = null;
/** Codex and OpenCode only say that a turn ended, so Lobby has their open sessions as finished: for an hour they count as idle. */
const openStill = (r: SessionRecord) => r.status === "finished" && (r.harness === "codex" || r.harness === "opencode") && Date.now() - r.lastEventAt < 60 * 60_000;
/** Answers being written, by question id, so a re-render keeps what the person typed. */
const drafts = new Map<string, string>();
/** Questions whose context the person unfolded. */
const unfolded = new Set<string>();
/** What was last drawn, so a read that changed nothing leaves the page alone (and a minute later redraws the times). */
let drawn = "", drawnAt = 0;

function liveIn(project: string): { label: string; cls: string } | null {
  if (sessions === null) return null;
  const here = sessions.filter((s) => sameProject(s.cwd, project) && (s.status === "running" || s.status === "waiting" || s.status === "idle"));
  if (here.some((s) => s.status === "running")) return { label: "Session running", cls: "live" };
  if (here.some((s) => s.status === "waiting")) return { label: "Session waiting for you", cls: "waiting" };
  if (here.length > 0) return { label: "Session idle", cls: "live" };
  return { label: "No session open: the next one picks it up", cls: "" };
}

function render(): void {
  const open = questions.filter(isOpen);
  const projects = new Map<string, { name: string; count: number }>();
  for (const q of open) {
    const key = projectName(q.project).toLowerCase();
    const p = projects.get(key) ?? { name: projectName(q.project), count: 0 };
    p.count++;
    projects.set(key, p);
  }
  if (filter && !projects.has(filter) && !questions.some((q) => projectName(q.project).toLowerCase() === filter)) filter = "";
  const mine = (q: Question) => filter === "" || projectName(q.project).toLowerCase() === filter;

  const urgent = open.filter((q) => q.urgent).length;
  summary.textContent = open.length === 0 ? "Nothing waits for you."
    : `${plural(open.length, "question waits", "questions wait")} for you` + (urgent ? `, ${urgent} urgent.` : ".");

  // The project filters, only when there is more than one project.
  const chip = (key: string, label: string, count?: number) => {
    const b = el("button", "filter" + (filter === key ? " on" : ""));
    b.type = "button";
    b.append(el("span", "", label));
    if (count) b.append(el("span", "filter-count", String(count)));
    b.addEventListener("click", () => { filter = key; render(); });
    return b;
  };
  filters.replaceChildren(...(projects.size > 1 ? [chip("", "All", open.length), ...[...projects].map(([k, p]) => chip(k, p.name, p.count))] : []));

  const ordered = inDeskOrder(questions.filter(mine));
  const shownOpen = ordered.filter(isOpen), shownClosed = ordered.filter((q) => !isOpen(q));
  openList.replaceChildren(...shownOpen.map(openItem));
  empty.classList.toggle("hidden", shownOpen.length > 0);
  emptyTitle.textContent = questions.length === 0 ? "No questions yet" : "All answered";
  emptyText.textContent = questions.length === 0
    ? "When an agent has a choice for you that need not stop it, it asks here with ask_person and keeps working. You answer when you look; it picks the answer up with get_answer."
    : "Your answers wait below until the agents pick them up.";
  closed.classList.toggle("hidden", shownClosed.length === 0);
  closedTitle.textContent = plural(shownClosed.length, "answered or withdrawn question", "answered or withdrawn questions");
  closedList.replaceChildren(...shownClosed.map(closedItem));
}

function meta(q: Question): HTMLElement {
  const m = el("div", "q-meta");
  m.append(el("span", "q-project", projectName(q.project)));
  m.lastElementChild!.setAttribute("title", q.project);
  if (q.urgent && isOpen(q)) m.append(el("span", "q-urgent", "Urgent"));
  const when = el("span", "", [q.by, "asked " + ago(q.at)].filter(Boolean).join(" · "));
  when.title = new Date(q.at).toLocaleString();
  m.append(when);
  const live = isOpen(q) || (statusOf(q) === "answered" && q.pickedAt === undefined) ? liveIn(q.project) : null;
  if (live) m.append(el("span", "c-pill q-live " + live.cls, live.label));
  return m;
}

/** Whether the agent's assumption is this option: the option itself, or the option then more words ("Stripe, for now"). */
function assumes(assumption: string, option: string): boolean {
  const a = assumption.trim().toLowerCase(), o = option.trim().toLowerCase();
  return o !== "" && (a === o || (a.startsWith(o) && /^[\s,.;:(-]/.test(a.slice(o.length))));
}

function failed(e: unknown): void {
  problem.textContent = e instanceof Error ? e.message : String(e);
}

function openItem(q: Question): HTMLLIElement {
  const li = el("li", "question" + (q.urgent ? " urgent" : ""));
  li.dataset.id = q.id;
  li.append(meta(q), el("p", "q-text", q.text));
  if (q.context) {
    const d = el("details", "q-context");
    d.open = unfolded.has(q.id);
    d.addEventListener("toggle", () => (d.open ? unfolded.add(q.id) : unfolded.delete(q.id)));
    d.append(el("summary", "", "Context"), el("p", "", q.context));
    li.append(d);
  }
  if (q.assumption) {
    const p = el("p", "q-assume");
    p.append(el("b", "", "Meanwhile: "), document.createTextNode(q.assumption));
    li.append(p);
  }
  const busy = (on: boolean) => li.querySelectorAll("button, textarea").forEach((b) => ((b as HTMLButtonElement).disabled = on));
  const send = (text: string, yourCall = false) => {
    problem.textContent = "";
    busy(true);
    answerAndLog(q.id, text, yourCall).then(() => { drafts.delete(q.id); return refresh(); }, (e) => { busy(false); failed(e); });
  };
  if (q.options.length) {
    const opts = el("div", "q-options");
    for (const o of q.options) {
      const assumed = assumes(q.assumption, o);
      const b = el("button", "c-btn q-option" + (assumed ? " assumed" : ""), o);
      b.type = "button";
      if (assumed) b.title = "What the agent is going with meanwhile";
      b.addEventListener("click", () => send(o));
      opts.append(b);
    }
    li.append(opts);
  }
  const reply = el("div", "q-reply");
  const field = el("textarea", "c-textarea");
  field.maxLength = 2000;
  field.placeholder = q.options.length ? "Or write your own answer" : "Your answer";
  field.setAttribute("aria-label", "Answer to: " + q.text);
  field.value = drafts.get(q.id) ?? "";
  field.addEventListener("input", () => drafts.set(q.id, field.value));
  field.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(field.value); }
  });
  const go = el("button", "c-btn primary q-send", "Answer");
  go.type = "button";
  go.addEventListener("click", () => send(field.value));
  const yours = el("button", "c-btn ghost q-yours", "Your call");
  yours.type = "button";
  yours.title = "Leave it to the agent";
  yours.addEventListener("click", () => send("", true));
  reply.append(field, go, yours);
  li.append(reply);
  return li;
}

function closedItem(q: Question): HTMLLIElement {
  const li = el("li", "question is-closed");
  li.dataset.id = q.id;
  li.append(meta(q), el("p", "q-text", q.text));
  const s = statusOf(q);
  if (s === "answered") li.append(el("p", "q-answer", q.yourCall ? "Your call" : (q.answer ?? "")));
  const foot = el("div", "q-foot");
  foot.append(el("span", "", s === "withdrawn"
    ? `Withdrawn ${ago(closedAt(q))}${q.withdrawn ? `: ${q.withdrawn}` : ""}`
    : `Answered ${ago(closedAt(q))} · ${q.pickedAt !== undefined ? `picked up ${ago(q.pickedAt)}` : "not picked up yet"}`));
  foot.append(el("span", "spacer"));
  const del = el("button", "c-btn ghost", "Delete");
  del.type = "button";
  del.addEventListener("click", () => { del.disabled = true; remove(q.id).then(refresh, failed); });
  foot.append(del);
  li.append(foot);
  return li;
}

async function refresh(): Promise<void> {
  try {
    questions = await readQuestions();
  } catch (e) {
    failed(e);
  }
  await showLog();
  const sig = JSON.stringify([questions, sessions, filter]);
  if (sig === drawn && Date.now() - drawnAt < 60_000) return;
  drawn = sig;
  drawnAt = Date.now();
  // (keep focus and the cursor in a field being written in across the re-render)
  const active = document.activeElement as HTMLTextAreaElement | null;
  const focusId = active?.closest<HTMLElement>(".question")?.dataset.id, isField = active?.tagName === "TEXTAREA";
  const caret = isField ? active!.selectionStart : 0;
  render();
  if (focusId && isField) {
    const f = openList.querySelector<HTMLTextAreaElement>(`.question[data-id="${CSS.escape(focusId)}"] textarea`);
    if (f) { f.focus(); f.setSelectionRange(caret, caret); }
  }
}

async function showLog(): Promise<void> {
  try {
    const s = await readSettings();
    logBox.checked = s.logDecisions;
    logStatus.classList.toggle("bad", s.lastLog?.ok === false);
    logStatus.textContent = !s.logDecisions ? "Answers stay here only."
      : s.lastLog === undefined ? "Each answer becomes a note on its project, so the next session knows what you decided."
      : s.lastLog.ok ? `Last decision logged ${ago(s.lastLog.at)}.`
      : `The last decision was not logged: ${s.lastLog.reason ?? "Handoff notes did not answer"}. Install Handoff notes and leave its switch on.`;
  } catch {
    // (the settings could not be read; the box keeps what it shows)
  }
}

async function readSessions(): Promise<void> {
  try {
    const feed = await window.lobby.sessions.read();
    sessions = feed.granted ? feed.records.map((r) => ({ cwd: r.cwd, status: openStill(r) ? "idle" : r.status })) : null;
  } catch {
    sessions = null;
  }
  showSessions.classList.toggle("hidden", sessions !== null);
  sessionsText.textContent = sessions !== null
    ? "Each question shows whether a session still runs in its project."
    : "See whether a session still runs in each question's project, so you know whether the answer lands now or with the next one.";
  await refresh();
}

logBox.addEventListener("change", async () => {
  try {
    await saveSettings({ ...(await readSettings()), logDecisions: logBox.checked });
  } catch (e) {
    failed(e);
  }
  await showLog();
});

$(".clear").addEventListener("click", () => { clearClosed().then(refresh, failed); });

$(".share").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["outside-tools"]);
  setupStatus.textContent = yes ? "Shared. New sessions of an agent can ask you here once that agent's own switch is on in Settings › Agents." : "Not shared. You can switch it on in Lobby's settings.";
});
showSessions.addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["sessions"]);
  if (yes) await readSessions();
  else setupStatus.textContent = "Sessions stay hidden. Questions still work without them.";
});
$(".copy-tip").addEventListener("click", () => {
  // (the page's origin is opaque, so the clipboard API is not there; copy through a selected field)
  const t = el("textarea");
  t.value = TIP;
  document.body.append(t);
  t.select();
  const ok = document.execCommand("copy");
  t.remove();
  setupStatus.textContent = ok ? "Copied." : "Select the text above and copy it.";
});

$(".notify-me").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["notifications", "background"]);
  setupStatus.textContent = yes ? "You'll get a notification when an agent asks, and a reminder for questions left waiting." : "No notifications. You can switch them on in Lobby's settings.";
});

// Every change, from any frame, is published: redraw at once. Lobby wakes the desk every half hour to remind.
onDeskChange(() => void refresh());
if (typeof window.lobby.onWake === "function") window.lobby.onWake(() => { void remind().then(refresh); });

window.lobby.sessions.onChange((feed) => {
  sessions = feed.granted ? feed.records.map((r) => ({ cwd: r.cwd, status: openStill(r) ? "idle" : r.status })) : null;
  showSessions.classList.toggle("hidden", sessions !== null);
  void refresh();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
// (changes are published, but an older Lobby has no events, and a frame can miss one: read again now and then)
setInterval(() => {
  if (document.visibilityState === "visible") void refresh();
}, 10_000);

void refresh();
void readSessions();
