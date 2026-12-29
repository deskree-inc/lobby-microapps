// src/questions.ts
function statusOf(q) {
  return q.withdrawnAt !== void 0 ? "withdrawn" : q.answeredAt !== void 0 ? "answered" : "open";
}
var isOpen = (q) => statusOf(q) === "open";
var KEY = "questions";
var SETTINGS = "settings";
var MAX_QUESTIONS = 500;
var MAX_ANSWER = 2e3;
var YOUR_CALL = "Your call: go with what you think is best.";
function cleanProject(project) {
  const p = project.trim().replace(/\\/g, "/");
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}
function projectName(project) {
  const p = cleanProject(project);
  return p.split("/").filter(Boolean).pop() ?? p;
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
function isQuestion(v) {
  if (typeof v !== "object" || v === null) return false;
  const q = v;
  return typeof q.id === "string" && typeof q.project === "string" && typeof q.text === "string" && Array.isArray(q.options) && q.options.every((o) => typeof o === "string") && typeof q.assumption === "string" && typeof q.context === "string" && typeof q.urgent === "boolean" && typeof q.by === "string" && typeof q.at === "number";
}
async function readQuestions() {
  const value = await window.lobby.state.get(KEY);
  return Array.isArray(value) ? value.filter(isQuestion) : [];
}
function inDeskOrder(qs) {
  const open = qs.filter(isOpen).sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.at - b.at);
  const closed2 = qs.filter((q) => !isOpen(q)).sort((a, b) => closedAt(b) - closedAt(a));
  return [...open, ...closed2];
}
function closedAt(q) {
  return q.answeredAt ?? q.withdrawnAt ?? q.at;
}
async function readSettings() {
  const v = await window.lobby.state.get(SETTINGS);
  return { logDecisions: v?.logDecisions !== false, ...v?.lastLog ? { lastLog: v.lastLog } : {} };
}
async function saveSettings(s) {
  await window.lobby.state.set(SETTINGS, s);
}
var DESK_EVENTS = ["question-asked", "question-answered", "question-withdrawn"];
var ID = "ask-me-desk";
function publish(event, q) {
  const events = window.lobby.events;
  if (typeof events?.publish !== "function") return;
  const data = event === "question-asked" ? { id: q.id, project: q.project, question: q.text, urgent: q.urgent, by: q.by, options: q.options } : event === "question-answered" ? { id: q.id, project: q.project, question: q.text, answer: q.answer ?? "", yourCall: q.yourCall === true } : { id: q.id, project: q.project, question: q.text, reason: q.withdrawn ?? "" };
  events.publish(event, data).catch(() => void 0);
}
function onDeskChange(cb) {
  const events = window.lobby.events;
  if (typeof events?.on !== "function") return () => {
  };
  const stops = DESK_EVENTS.map((e) => events.on(ID, e, () => cb()));
  return () => stops.forEach((stop) => stop());
}
async function notify(title, body) {
  if (typeof window.lobby.notify !== "function") return false;
  const one = (t, n) => {
    const x = t.replace(/\s+/g, " ").trim();
    return x.length > n ? x.slice(0, n - 1) + "\u2026" : x;
  };
  try {
    return (await window.lobby.notify({ title: one(title, 80), body: one(body, 240) })).ok;
  } catch {
    return false;
  }
}
function notifyAsked(q) {
  if (document.hasFocus()) return;
  const who = q.by || "An agent";
  void notify(`${q.urgent ? "Urgent: " : ""}${who} asks about ${projectName(q.project)}`, q.text);
}
var REMIND_AFTER = 30 * 6e4;
async function remind(now = Date.now()) {
  const due = await change((qs) => {
    const picked = qs.filter((q) => isOpen(q) && q.remindedAt === void 0 && now - q.at >= REMIND_AFTER);
    const ids = new Set(picked.map((q) => q.id));
    return { questions: qs.map((q) => ids.has(q.id) ? { ...q, remindedAt: now } : q), result: picked };
  });
  if (due.length === 0) return 0;
  const first = inDeskOrder(due)[0];
  await notify(due.length === 1 ? "A question still waits for you" : `${due.length} questions still wait for you`, `${projectName(first.project)}: ${first.text}`);
  return due.length;
}
var queue = Promise.resolve();
function change(fn) {
  const run = queue.then(async () => {
    const { questions: questions2, result } = fn(await readQuestions());
    await window.lobby.state.set(KEY, questions2);
    return result;
  });
  queue = run.catch(() => void 0);
  return run;
}
function newId() {
  return "q" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function ask(input) {
  const project = cleanProject(input.project), text = input.question.trim();
  if (project === "") return Promise.reject(new Error("Name the project the question is about."));
  if (text === "") return Promise.reject(new Error("The question is empty."));
  const options = [...new Set((input.options ?? []).map((o) => o.trim()).filter(Boolean))].slice(0, 6);
  return change((qs) => {
    const same = qs.find((q) => isOpen(q) && q.text.toLowerCase() === text.toLowerCase() && sameProject(q.project, project));
    if (same) return { questions: qs, result: { question: same, again: true } };
    let kept = qs;
    if (kept.length >= MAX_QUESTIONS) {
      const closed2 = kept.filter((q) => !isOpen(q)).sort((a, b) => closedAt(a) - closedAt(b));
      const drop = new Set(closed2.slice(0, kept.length - MAX_QUESTIONS + 1).map((q) => q.id));
      kept = kept.filter((q) => !drop.has(q.id));
      if (kept.length >= MAX_QUESTIONS) throw new Error(`There are ${MAX_QUESTIONS} open questions. The person has to answer some first.`);
    }
    const question = {
      id: newId(),
      project,
      text,
      options,
      assumption: (input.assumption ?? "").trim(),
      context: (input.context ?? "").trim(),
      urgent: input.urgent === true,
      by: (input.by ?? "").trim().slice(0, 80),
      at: Date.now()
    };
    return { questions: [...kept, question], result: { question, again: false } };
  });
}
function answer(id, text, yourCall = false) {
  const a = yourCall ? YOUR_CALL : text.trim();
  if (a === "") return Promise.reject(new Error("Write an answer, or pick one."));
  if (a.length > MAX_ANSWER) return Promise.reject(new Error(`An answer holds at most ${MAX_ANSWER} characters.`));
  return change((qs) => {
    let found = null;
    const next = qs.map((q) => {
      if (q.id !== id || q.withdrawnAt !== void 0) return q;
      const { pickedAt: _, yourCall: __, ...rest } = q;
      found = { ...rest, answer: a, answeredAt: Date.now(), ...yourCall ? { yourCall: true } : {} };
      return found;
    });
    return { questions: next, result: found };
  }).then((q) => {
    if (q) publish("question-answered", q);
    return q;
  });
}
function withdraw(id, reason) {
  return change((qs) => {
    let found = null;
    const next = qs.map((q) => {
      if (q.id !== id) return q;
      found = isOpen(q) ? { ...q, withdrawn: reason.trim().slice(0, 400), withdrawnAt: Date.now() } : q;
      return found;
    });
    return { questions: next, result: found };
  }).then((q) => {
    if (q && statusOf(q) === "withdrawn") publish("question-withdrawn", q);
    return q;
  });
}
function markPicked(ids) {
  if (ids.length === 0) return Promise.resolve();
  const set = new Set(ids), now = Date.now();
  return change((qs) => ({ questions: qs.map((q) => set.has(q.id) && q.pickedAt === void 0 ? { ...q, pickedAt: now } : q), result: void 0 }));
}
function remove(id) {
  return change((qs) => {
    const next = qs.filter((q) => q.id !== id);
    return { questions: next, result: next.length !== qs.length };
  });
}
function clearClosed() {
  return change((qs) => {
    const next = qs.filter(isOpen);
    return { questions: next, result: qs.length - next.length };
  });
}
function decisionText(q) {
  const say = q.yourCall ? `left it to the agent${q.assumption ? ` (${q.assumption})` : ""}` : `"${q.answer ?? ""}"`;
  const text = `Decided: ${q.text} The person answered ${say}.`;
  return text.length > 2e3 ? text.slice(0, 1999) + "\u2026" : text;
}
async function logDecision(q) {
  let settings;
  try {
    settings = await readSettings();
  } catch {
    return;
  }
  if (!settings.logDecisions) return;
  let lastLog;
  try {
    await window.lobby.tools.call("handoff-notes", "add_note", { project: q.project, text: decisionText(q), kind: "note", by: "Ask-me desk" });
    lastLog = { ok: true, at: Date.now() };
  } catch (e) {
    lastLog = { ok: false, at: Date.now(), reason: e instanceof Error ? e.message : String(e) };
  }
  try {
    await saveSettings({ ...await readSettings(), lastLog });
  } catch {
  }
}
async function answerAndLog(id, text, yourCall = false) {
  const q = await answer(id, text, yourCall);
  if (q) await logDecision(q);
  return q;
}
function forAgent(q) {
  const iso = (t) => new Date(t).toISOString();
  const s = statusOf(q);
  return {
    id: q.id,
    project: q.project,
    status: s,
    question: q.text,
    ...q.options.length ? { options: q.options } : {},
    ...q.assumption ? { assumption: q.assumption } : {},
    ...q.urgent ? { urgent: true } : {},
    ...q.by ? { by: q.by } : {},
    asked: iso(q.at),
    ...s === "answered" ? { answer: q.answer, answered: iso(q.answeredAt), ...q.yourCall ? { yourCall: true } : {} } : {},
    ...s === "withdrawn" ? { withdrawn: iso(q.withdrawnAt), ...q.withdrawn ? { reason: q.withdrawn } : {} } : {}
  };
}
async function toolAsk(input) {
  const { question, again } = await ask(input);
  if (!again) {
    publish("question-asked", question);
    notifyAsked(question);
  }
  if ((input.wait ?? 0) > 0) {
    const got = await toolGet({ id: question.id, wait: input.wait });
    return { ...got, askedBefore: again };
  }
  const open = (await readQuestions()).filter((q) => isOpen(q) && sameProject(q.project, question.project)).length;
  return {
    id: question.id,
    status: statusOf(question),
    askedBefore: again,
    openQuestionsForProject: open,
    next: "Keep working on your assumption. Call get_answer with this id at a natural break, or before you finish."
  };
}
var MAX_WAIT = 3600;
var RECHECK_MS = 2e3;
function nap(ms) {
  return new Promise((resolve) => {
    let stop = () => {
    };
    const timer = setTimeout(() => {
      stop();
      resolve();
    }, ms);
    stop = onDeskChange(() => {
      clearTimeout(timer);
      stop();
      resolve();
    });
  });
}
async function toolGet(input) {
  if (input.id === void 0 && input.project === void 0) throw new Error("Give the id from ask_person, or your project.");
  const until = Date.now() + Math.max(0, Math.min(MAX_WAIT, Math.floor(input.wait ?? 0))) * 1e3;
  for (; ; ) {
    const all = await readQuestions();
    if (input.id !== void 0) {
      const q = all.find((x) => x.id === input.id);
      if (!q) throw new Error("There is no question with that id. list_questions shows the ones there are.");
      const s = statusOf(q);
      if (s !== "open" || Date.now() >= until) {
        if (s === "answered") await markPicked([q.id]);
        return {
          ...forAgent(q),
          ...s === "open" ? { next: q.assumption ? `No answer yet. Keep going with: ${q.assumption}` : "No answer yet. Keep working, and ask again later." } : {},
          ...q.yourCall ? { next: "The person left it to you: go with what you think is best." } : {}
        };
      }
    } else {
      const fresh = all.filter((q) => statusOf(q) === "answered" && q.pickedAt === void 0 && sameProject(q.project, input.project));
      if (fresh.length > 0 || Date.now() >= until) {
        await markPicked(fresh.map((q) => q.id));
        const open = all.filter((q) => isOpen(q) && sameProject(q.project, input.project)).length;
        return { answers: fresh.sort((a, b) => a.answeredAt - b.answeredAt).map(forAgent), stillOpen: open };
      }
    }
    await nap(Math.min(RECHECK_MS, Math.max(0, until - Date.now())));
  }
}
async function toolList(input) {
  const limit = Math.max(1, Math.min(100, Math.floor(input.limit ?? 30)));
  const all = await readQuestions();
  const picked = all.filter((q) => (input.project === void 0 || sameProject(q.project, input.project)) && (input.includeClosed === true || isOpen(q))).sort((a, b) => b.at - a.at);
  const result = { questions: picked.slice(0, limit).map(forAgent), total: picked.length };
  if (picked.length > limit) result.more = picked.length - limit;
  return result;
}
async function toolWithdraw(input) {
  const q = await withdraw(input.id, input.reason ?? "");
  if (q === null) throw new Error("There is no question with that id.");
  return { question: forAgent(q) };
}
function serveTools(after) {
  const then = (p) => p.then((v) => (after(), v));
  document.modelContext.registerTool({ name: "ask_person", execute: (input) => then(toolAsk(input)) });
  document.modelContext.registerTool({ name: "get_answer", execute: (input) => then(toolGet(input)) });
  document.modelContext.registerTool({ name: "list_questions", execute: (input) => toolList(input) });
  document.modelContext.registerTool({ name: "withdraw_question", execute: (input) => then(toolWithdraw(input)) });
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
var summary = $(".summary");
var filters = $(".filters");
var problem = $(".problem");
var openList = $(".open-questions");
var empty = $(".empty");
var emptyTitle = $(".empty-title");
var emptyText = $(".empty-text");
var closed = $(".closed");
var closedTitle = $(".closed-title");
var closedList = $(".closed-questions");
var setupStatus = $(".setup-status");
var logBox = $(".log-decisions");
var logStatus = $(".log-status");
var showSessions = $(".show-sessions");
var sessionsText = $(".sessions-text");
var TIP = "When a choice is mine to make but need not stop you, ask it with ask-me-desk__ask_person (your own name for it may start with lobby_ or mcp__lobby__) and keep working on your assumption. Call ask-me-desk__get_answer with the id at natural breaks and before you finish. When you start, call get_answer with your working directory to pick up answers left for you. Only when you cannot go on without the answer, give ask_person a wait of 45 seconds, then call get_answer with a wait of 45 until the answer is there.";
$(".tip").textContent = TIP;
var questions = [];
var filter = "";
var sessions = null;
var openStill = (r) => r.status === "finished" && (r.harness === "codex" || r.harness === "opencode") && Date.now() - r.lastEventAt < 60 * 6e4;
var drafts = /* @__PURE__ */ new Map();
var unfolded = /* @__PURE__ */ new Set();
var drawn = "";
var drawnAt = 0;
function liveIn(project) {
  if (sessions === null) return null;
  const here = sessions.filter((s) => sameProject(s.cwd, project) && (s.status === "running" || s.status === "waiting" || s.status === "idle"));
  if (here.some((s) => s.status === "running")) return { label: "Session running", cls: "live" };
  if (here.some((s) => s.status === "waiting")) return { label: "Session waiting for you", cls: "waiting" };
  if (here.length > 0) return { label: "Session idle", cls: "live" };
  return { label: "No session open: the next one picks it up", cls: "" };
}
function render() {
  const open = questions.filter(isOpen);
  const projects = /* @__PURE__ */ new Map();
  for (const q of open) {
    const key = projectName(q.project).toLowerCase();
    const p = projects.get(key) ?? { name: projectName(q.project), count: 0 };
    p.count++;
    projects.set(key, p);
  }
  if (filter && !projects.has(filter) && !questions.some((q) => projectName(q.project).toLowerCase() === filter)) filter = "";
  const mine = (q) => filter === "" || projectName(q.project).toLowerCase() === filter;
  const urgent = open.filter((q) => q.urgent).length;
  summary.textContent = open.length === 0 ? "Nothing waits for you." : `${plural(open.length, "question waits", "questions wait")} for you` + (urgent ? `, ${urgent} urgent.` : ".");
  const chip = (key, label, count) => {
    const b = el("button", "filter" + (filter === key ? " on" : ""));
    b.type = "button";
    b.append(el("span", "", label));
    if (count) b.append(el("span", "filter-count", String(count)));
    b.addEventListener("click", () => {
      filter = key;
      render();
    });
    return b;
  };
  filters.replaceChildren(...projects.size > 1 ? [chip("", "All", open.length), ...[...projects].map(([k, p]) => chip(k, p.name, p.count))] : []);
  const ordered = inDeskOrder(questions.filter(mine));
  const shownOpen = ordered.filter(isOpen), shownClosed = ordered.filter((q) => !isOpen(q));
  openList.replaceChildren(...shownOpen.map(openItem));
  empty.classList.toggle("hidden", shownOpen.length > 0);
  emptyTitle.textContent = questions.length === 0 ? "No questions yet" : "All answered";
  emptyText.textContent = questions.length === 0 ? "When an agent has a choice for you that need not stop it, it asks here with ask_person and keeps working. You answer when you look; it picks the answer up with get_answer." : "Your answers wait below until the agents pick them up.";
  closed.classList.toggle("hidden", shownClosed.length === 0);
  closedTitle.textContent = plural(shownClosed.length, "answered or withdrawn question", "answered or withdrawn questions");
  closedList.replaceChildren(...shownClosed.map(closedItem));
}
function meta(q) {
  const m = el("div", "q-meta");
  m.append(el("span", "q-project", projectName(q.project)));
  m.lastElementChild.setAttribute("title", q.project);
  if (q.urgent && isOpen(q)) m.append(el("span", "q-urgent", "Urgent"));
  const when = el("span", "", [q.by, "asked " + ago(q.at)].filter(Boolean).join(" \xB7 "));
  when.title = new Date(q.at).toLocaleString();
  m.append(when);
  const live = isOpen(q) || statusOf(q) === "answered" && q.pickedAt === void 0 ? liveIn(q.project) : null;
  if (live) m.append(el("span", "c-pill q-live " + live.cls, live.label));
  return m;
}
function assumes(assumption, option) {
  const a = assumption.trim().toLowerCase(), o = option.trim().toLowerCase();
  return o !== "" && (a === o || a.startsWith(o) && /^[\s,.;:(-]/.test(a.slice(o.length)));
}
function failed(e) {
  problem.textContent = e instanceof Error ? e.message : String(e);
}
function openItem(q) {
  const li = el("li", "question" + (q.urgent ? " urgent" : ""));
  li.dataset.id = q.id;
  li.append(meta(q), el("p", "q-text", q.text));
  if (q.context) {
    const d = el("details", "q-context");
    d.open = unfolded.has(q.id);
    d.addEventListener("toggle", () => d.open ? unfolded.add(q.id) : unfolded.delete(q.id));
    d.append(el("summary", "", "Context"), el("p", "", q.context));
    li.append(d);
  }
  if (q.assumption) {
    const p = el("p", "q-assume");
    p.append(el("b", "", "Meanwhile: "), document.createTextNode(q.assumption));
    li.append(p);
  }
  const busy = (on) => li.querySelectorAll("button, textarea").forEach((b) => b.disabled = on);
  const send = (text, yourCall = false) => {
    problem.textContent = "";
    busy(true);
    answerAndLog(q.id, text, yourCall).then(() => {
      drafts.delete(q.id);
      return refresh();
    }, (e) => {
      busy(false);
      failed(e);
    });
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
  field.maxLength = 2e3;
  field.placeholder = q.options.length ? "Or write your own answer" : "Your answer";
  field.setAttribute("aria-label", "Answer to: " + q.text);
  field.value = drafts.get(q.id) ?? "";
  field.addEventListener("input", () => drafts.set(q.id, field.value));
  field.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send(field.value);
    }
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
function closedItem(q) {
  const li = el("li", "question is-closed");
  li.dataset.id = q.id;
  li.append(meta(q), el("p", "q-text", q.text));
  const s = statusOf(q);
  if (s === "answered") li.append(el("p", "q-answer", q.yourCall ? "Your call" : q.answer ?? ""));
  const foot = el("div", "q-foot");
  foot.append(el("span", "", s === "withdrawn" ? `Withdrawn ${ago(closedAt(q))}${q.withdrawn ? `: ${q.withdrawn}` : ""}` : `Answered ${ago(closedAt(q))} \xB7 ${q.pickedAt !== void 0 ? `picked up ${ago(q.pickedAt)}` : "not picked up yet"}`));
  foot.append(el("span", "spacer"));
  const del = el("button", "c-btn ghost", "Delete");
  del.type = "button";
  del.addEventListener("click", () => {
    del.disabled = true;
    remove(q.id).then(refresh, failed);
  });
  foot.append(del);
  li.append(foot);
  return li;
}
async function refresh() {
  try {
    questions = await readQuestions();
  } catch (e) {
    failed(e);
  }
  await showLog();
  const sig = JSON.stringify([questions, sessions, filter]);
  if (sig === drawn && Date.now() - drawnAt < 6e4) return;
  drawn = sig;
  drawnAt = Date.now();
  const active = document.activeElement;
  const focusId = active?.closest(".question")?.dataset.id, isField = active?.tagName === "TEXTAREA";
  const caret = isField ? active.selectionStart : 0;
  render();
  if (focusId && isField) {
    const f = openList.querySelector(`.question[data-id="${CSS.escape(focusId)}"] textarea`);
    if (f) {
      f.focus();
      f.setSelectionRange(caret, caret);
    }
  }
}
async function showLog() {
  try {
    const s = await readSettings();
    logBox.checked = s.logDecisions;
    logStatus.classList.toggle("bad", s.lastLog?.ok === false);
    logStatus.textContent = !s.logDecisions ? "Answers stay here only." : s.lastLog === void 0 ? "Each answer becomes a note on its project, so the next session knows what you decided." : s.lastLog.ok ? `Last decision logged ${ago(s.lastLog.at)}.` : `The last decision was not logged: ${s.lastLog.reason ?? "Handoff notes did not answer"}. Install Handoff notes and leave its switch on.`;
  } catch {
  }
}
async function readSessions() {
  try {
    const feed = await window.lobby.sessions.read();
    sessions = feed.granted ? feed.records.map((r) => ({ cwd: r.cwd, status: openStill(r) ? "idle" : r.status })) : null;
  } catch {
    sessions = null;
  }
  showSessions.classList.toggle("hidden", sessions !== null);
  sessionsText.textContent = sessions !== null ? "Each question shows whether a session still runs in its project." : "See whether a session still runs in each question's project, so you know whether the answer lands now or with the next one.";
  await refresh();
}
logBox.addEventListener("change", async () => {
  try {
    await saveSettings({ ...await readSettings(), logDecisions: logBox.checked });
  } catch (e) {
    failed(e);
  }
  await showLog();
});
$(".clear").addEventListener("click", () => {
  clearClosed().then(refresh, failed);
});
$(".share").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["outside-tools"]);
  setupStatus.textContent = yes ? "Shared. New sessions of an agent can ask you here once that agent's own switch is on in Settings \u203A Agents." : "Not shared. You can switch it on in Lobby's settings.";
});
showSessions.addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["sessions"]);
  if (yes) await readSessions();
  else setupStatus.textContent = "Sessions stay hidden. Questions still work without them.";
});
$(".copy-tip").addEventListener("click", () => {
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
onDeskChange(() => void refresh());
if (typeof window.lobby.onWake === "function") window.lobby.onWake(() => {
  void remind().then(refresh);
});
window.lobby.sessions.onChange((feed) => {
  sessions = feed.granted ? feed.records.map((r) => ({ cwd: r.cwd, status: openStill(r) ? "idle" : r.status })) : null;
  showSessions.classList.toggle("hidden", sessions !== null);
  void refresh();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
setInterval(() => {
  if (document.visibilityState === "visible") void refresh();
}, 1e4);
void refresh();
void readSessions();
