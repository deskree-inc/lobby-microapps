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
  const closed = qs.filter((q) => !isOpen(q)).sort((a, b) => closedAt(b) - closedAt(a));
  return [...open, ...closed];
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
    const { questions, result } = fn(await readQuestions());
    await window.lobby.state.set(KEY, questions);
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
      const closed = kept.filter((q) => !isOpen(q)).sort((a, b) => closedAt(a) - closedAt(b));
      const drop = new Set(closed.slice(0, kept.length - MAX_QUESTIONS + 1).map((q) => q.id));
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
function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

// src/widget.ts
serveTools(() => void refresh());
var $ = (s) => document.querySelector(s);
var el = (tag, cls = "", text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== void 0) e.textContent = text;
  return e;
};
var widget = $(".widget");
var count = $(".count");
var sub = $(".sub");
var firstProject = $(".first-project");
var firstText = $(".first-text");
var list = $(".list");
var drawn = "";
function item(q) {
  const li = el("li", "item" + (q.urgent ? " urgent" : ""));
  li.append(el("span", "item-project", projectName(q.project) + (q.urgent ? " \xB7 urgent" : "")), el("span", "item-text", q.text));
  if (q.options.length) {
    const opts = el("span", "item-options");
    for (const o of q.options.slice(0, 3)) {
      const b = el("button", "item-option", o);
      b.type = "button";
      b.title = `Answer "${o}"`;
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        b.disabled = true;
        answerAndLog(q.id, o).then(refresh, () => {
          b.disabled = false;
        });
      });
      opts.append(b);
    }
    li.append(opts);
  }
  return li;
}
async function refresh() {
  let open;
  try {
    open = inDeskOrder((await readQuestions()).filter(isOpen));
  } catch (e) {
    count.textContent = "";
    sub.textContent = e instanceof Error ? e.message : "The questions could not be read.";
    return;
  }
  const sig = JSON.stringify(open);
  if (sig === drawn) return;
  drawn = sig;
  count.textContent = String(open.length);
  const urgent = open.filter((q) => q.urgent).length;
  const projects = new Set(open.map((q) => projectName(q.project).toLowerCase())).size;
  sub.classList.toggle("urgent", urgent > 0);
  sub.textContent = open.length === 0 ? "Nothing waits" : urgent > 0 ? `${urgent} urgent` : `waiting in ${plural(projects, "project", "projects")}`;
  const first = open[0];
  firstProject.textContent = first ? projectName(first.project) + (first.urgent ? " \xB7 urgent" : "") : "";
  firstText.textContent = first ? first.text : "Agents ask you here without stopping.";
  list.replaceChildren(...open.slice(0, 2).map(item));
  if (open.length > 2) list.append(el("li", "more", `${open.length - 2} more on the page`));
  if (open.length === 0) list.append(el("li", "more", "Agents ask you here without stopping, and keep working."));
}
widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target === widget) void window.lobby.openPage();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
onDeskChange(() => void refresh());
if (typeof window.lobby.onWake === "function") window.lobby.onWake(() => {
  void remind().then(refresh);
});
setInterval(() => {
  if (document.visibilityState === "visible") void refresh();
}, 1e4);
void refresh();
