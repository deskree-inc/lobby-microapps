// The page: today's agent sessions, project by project, each project's summary written by the person's agent on a
// click, and the whole standup as text to copy. Every piece of text goes on with textContent.
import {
  STATUSES, STATUS_LABEL, countByStatus, countsText, dayKey, dayTitle, forgetOldSummaries, harnessName, lastAt, pointsOf,
  readStandup, REWRITE_MAX, rewritePrompt, sessionTitle, standupText, summaryData, summaryKey, summaryPrompt,
} from "./standup.js";

// The tool comes first, before anything waits, so an unseen load registers it in time.
document.modelContext.registerTool({ name: "today", execute: async () => ({ text: await todayText() }) });
async function todayText() {
  const s = await readStandup(window.lobby);
  return s.granted ? standupText(s.groups, s.summaries) : "Agent standup cannot see your agent sessions: its sessions permission is off.";
}

const lobby = window.lobby;
const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

let standup = { granted: true, groups: [], summaries: new Map() };
let day = dayKey();
// Per project id: { taskId, text (the answer so far), message (its number), error, needsAllow, rewrite }.
const tasks = new Map();
// The project whose summary's session Lobby keeps open for a rewrite (keep: true): { id, taskId, until }. One at a
// time; it closes 10 minutes after its last turn.
let talk = null;
const KEPT_FOR = 10 * 60_000;
// What the person has typed in a project's rewrite box, kept across redraws (sessions change often).
const drafts = new Map();

// ---- Reading -------------------------------------------------------------------------------------------------------

let reading = Promise.resolve();
function refresh() {
  reading = reading.then(async () => {
    if (dayKey() !== day) {
      day = dayKey();
      tasks.clear();
      endTalk();
      await forgetOldSummaries(lobby);
    }
    standup = await readStandup(lobby);
    render();
  }).catch(() => undefined);
  return reading;
}

// ---- Drawing -------------------------------------------------------------------------------------------------------

function render() {
  $(".day").textContent = dayTitle();
  document.body.classList.toggle("off", !standup.granted);
  document.body.classList.toggle("empty", standup.granted && standup.groups.length === 0);
  $(".copy").disabled = !standup.granted;

  const all = standup.groups.flatMap((g) => g.sessions);
  const counts = countByStatus(all);
  $(".totals").replaceChildren(
    el("span", "total", `${all.length} ${all.length === 1 ? "session" : "sessions"} in ${standup.groups.length} ${standup.groups.length === 1 ? "project" : "projects"}`),
    ...STATUSES.filter((s) => counts[s] > 0).map((s) => {
      const chip = el("span", `chip ${s}`);
      chip.append(el("span", "dot"), el("span", "n", String(counts[s])), el("span", "", STATUS_LABEL[s]));
      return chip;
    }),
  );

  // (the rewrite box is drawn afresh: keep the caret where the person is typing)
  const typing = document.activeElement?.classList.contains("rewrite-field") ? document.activeElement.dataset.project : null;
  $(".projects").replaceChildren(...standup.groups.map(projectCard));
  if (typing) {
    const field = [...document.querySelectorAll(".rewrite-field")].find((f) => f.dataset.project === typing);
    if (field) { field.focus(); field.setSelectionRange(field.value.length, field.value.length); }
  }

  const text = standupText(standup.groups, standup.summaries);
  const box = $(".text");
  if (box.value !== text) box.value = text;
}

function projectCard(g) {
  const card = el("section", "project");
  const head = el("header", "project-head");
  const titles = el("div", "titles");
  titles.append(el("h2", "", g.name), el("span", "counts", countsText(g.counts)));
  head.append(titles);

  const task = tasks.get(g.id);
  const kept = standup.summaries.get(g.id);
  const actions = el("div", "actions");
  if (task?.taskId) {
    const cancel = el("button", "c-btn ghost", "Stop");
    cancel.type = "button";
    cancel.addEventListener("click", () => lobby.agent.cancel(task.taskId).catch(() => undefined));
    actions.append(cancel);
  } else {
    const go = el("button", `c-btn${kept ? "" : " primary"}`, kept ? "Summarize again" : "Summarize");
    go.type = "button";
    go.disabled = !g.folder;
    go.title = g.folder ? "Your agent reads this project's git history and writes a few lines on today's work" : "This folder is not on Lobby's project list, so your agent can't read it";
    go.addEventListener("click", () => summarize(g));
    actions.append(go);
  }
  head.append(actions);
  card.append(head);

  const summary = el("div", "summary");
  if (task?.taskId) {
    summary.append(el("p", "working", task.rewrite ? "Your agent is rewriting it…" : task.text ? "Your agent is writing…" : "Your agent is reading today's work…"));
    if (task.text) summary.append(pointsList(task.text));
  } else if (kept) {
    summary.append(pointsList(kept.text), el("p", "meta", `Written by your agent at ${lastAt(kept.at)}`));
    if (talk && Date.now() > talk.until) talk = null;
    if (talk?.id === g.id && talk.taskId) summary.append(rewriteBox(g));
  } else if (!g.folder) {
    summary.append(el("p", "meta", "Not on Lobby's project list, so only its sessions are listed."));
  } else {
    summary.append(el("p", "meta", "No summary yet. Summarize has your agent read today's commits; it never changes a file."));
  }
  if (task?.error) {
    const err = el("p", "error", task.error);
    summary.append(err);
    if (task.needsAllow) {
      const allow = el("button", "c-btn", "Allow");
      allow.type = "button";
      allow.addEventListener("click", async () => {
        if (await lobby.permissions.request(["agent-read", "agent-projects"]).catch(() => false)) {
          tasks.delete(g.id);
          render();
        }
      });
      summary.append(allow);
    }
  }
  card.append(summary);

  const list = el("ul", "sessions");
  for (const r of g.sessions) {
    const li = el("li", `session ${r.status}`);
    li.append(
      el("span", "dot"),
      el("span", "title", sessionTitle(r)),
      el("span", "harness", harnessName(r.harness)),
      el("span", "status", STATUS_LABEL[r.status] ?? r.status),
      el("span", "time", lastAt(r.lastEventAt)),
    );
    list.append(li);
  }
  card.append(list);
  return card;
}

// Under a summary just written: the person says how to change it, and the same agent rewrites it.
function rewriteBox(g) {
  const row = el("div", "rewrite");
  const field = el("input", "c-input rewrite-field");
  field.type = "text";
  field.maxLength = REWRITE_MAX;
  field.placeholder = "Change it: shorter, or mention the tests";
  field.setAttribute("aria-label", `How to change ${g.name}'s summary`);
  field.dataset.project = g.id;
  field.value = drafts.get(g.id) ?? "";
  field.addEventListener("input", () => drafts.set(g.id, field.value));
  const go = el("button", "c-btn", "Rewrite");
  go.type = "button";
  const send = () => { if (field.value.trim()) rewrite(g, field.value.trim()); };
  go.addEventListener("click", send);
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } });
  row.append(field, go);
  return row;
}

function pointsList(text) {
  const ul = el("ul", "points");
  for (const p of pointsOf(text)) ul.append(el("li", "", p));
  return ul;
}

// ---- Summarizing ---------------------------------------------------------------------------------------------------

// Started straight from the click: a task that reads a project starts only right after one.
async function summarize(g) {
  const task = { taskId: null, text: "", message: -1, error: null, needsAllow: false };
  tasks.set(g.id, task);
  const key = summaryKey(g.id);
  // keep: Lobby keeps the session open after the answer, so the person can have it rewritten (see Rewriting).
  const started = await lobby.agent.run({ prompt: summaryPrompt(g.folder), data: summaryData(g), project: g.folder, keep: true }, (e) => {
    if (e.type === "text") {
      // Only the highest-numbered message is the answer; what came before is the agent on its way.
      if (e.message > task.message) {
        task.message = e.message;
        task.text = "";
      }
      if (e.message === task.message) task.text += e.text;
      render();
      return;
    }
    if (e.type !== "done") return;
    const taskId = task.taskId;
    task.taskId = null;
    task.finished = true;
    if (e.outcome === "completed" && task.text.trim()) {
      const kept = { at: Date.now(), text: task.text.trim() };
      standup.summaries.set(g.id, kept);
      tasks.delete(g.id);
      lobby.state.set(key, kept).catch(() => undefined);
      // The newest summary's session is the one kept open; an older one closes. (The done event can come before
      // run's answer names the task: then it is named just below.)
      if (talk && talk.taskId !== taskId) endTalk();
      talk = { id: g.id, taskId, until: Date.now() + KEPT_FOR };
    } else if (e.outcome === "failed") {
      task.error = e.reason ?? "Your agent stopped before it finished. Try again.";
    } else if (e.outcome === "completed") {
      task.error = "Your agent gave no answer. Try again.";
    } else {
      tasks.delete(g.id);
    }
    render();
  });
  if (started.ok) {
    if (talk?.id === g.id && !talk.taskId) talk.taskId = started.taskId;
    else if (!task.finished) task.taskId = started.taskId;
  } else {
    task.error = started.reason;
    task.needsAllow = /switched off/.test(started.reason);
  }
  render();
}

// ---- Rewriting -----------------------------------------------------------------------------------------------------

// Closes the kept session, if there is one.
function endTalk() {
  if (talk?.taskId) lobby.agent.end(talk.taskId).catch(() => undefined);
  talk = null;
}

// A follow-up turn on the session that wrote the summary: the agent still has the project and what it read, and
// rewrites the note as the person asks. The answer replaces the summary.
async function rewrite(g, words) {
  const t = talk;
  if (!t || t.id !== g.id || !t.taskId || tasks.get(g.id)?.taskId) return;
  const task = { taskId: null, text: "", message: -1, error: null, needsAllow: false, rewrite: true };
  tasks.set(g.id, task);
  render();
  const started = await lobby.agent.followUp(t.taskId, { prompt: rewritePrompt(words) }, (e) => {
    if (e.type === "text") {
      if (e.message > task.message) { task.message = e.message; task.text = ""; }
      if (e.message === task.message) task.text += e.text;
      render();
      return;
    }
    if (e.type !== "done") return;
    const taskId = task.taskId;
    task.taskId = null;
    if (e.outcome === "completed" && task.text.trim()) {
      const kept = { at: Date.now(), text: task.text.trim() };
      standup.summaries.set(g.id, kept);
      tasks.delete(g.id);
      drafts.delete(g.id);
      lobby.state.set(summaryKey(g.id), kept).catch(() => undefined);
      talk = { id: g.id, taskId, until: Date.now() + KEPT_FOR };
    } else if (e.outcome === "completed") {
      task.error = "Your agent gave no answer. Try again.";
      talk = { id: g.id, taskId, until: Date.now() + KEPT_FOR };
    } else {
      // A failed or stopped turn closes the session; the summary stays as it was.
      talk = null;
      if (e.outcome === "failed") task.error = e.reason ?? "Your agent stopped before it finished. Summarize again to change it.";
      else tasks.delete(g.id);
    }
    render();
  });
  if (started.ok) task.taskId = started.taskId;
  else {
    talk = null;
    task.error = `${started.reason} Summarize again to change it.`;
  }
  render();
}
window.addEventListener("pagehide", endTalk);

// ---- Copying -------------------------------------------------------------------------------------------------------

// The page's origin is opaque, so the clipboard API may be refused; copying the selected text is the fallback, and
// the text stays selected for ⌘C when both are.
async function copy() {
  const box = $(".text");
  const note = $(".copied");
  let ok = false;
  try {
    // (a refusal can come late, or not at all: give it a second)
    await Promise.race([navigator.clipboard.writeText(box.value), new Promise((_, no) => setTimeout(no, 1000))]);
    ok = true;
  } catch {
    box.focus();
    box.select();
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
  }
  note.textContent = ok ? "Copied" : "Selected: press ⌘C to copy";
  clearTimeout(copy.timer);
  copy.timer = setTimeout(() => { note.textContent = ""; }, 3000);
}

// ---- Wiring --------------------------------------------------------------------------------------------------------

$(".copy").addEventListener("click", copy);
$(".allow-sessions").addEventListener("click", async () => {
  await lobby.permissions.request(["sessions"]).catch(() => false);
  refresh();
});
lobby.sessions.onChange(() => refresh());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
setInterval(refresh, 60_000);
forgetOldSummaries(lobby).finally(refresh);
