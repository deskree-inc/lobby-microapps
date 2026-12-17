// src/playbooks.ts
var KEY = "playbooks";
var RUNS = "runs";
var MAX_PLAYBOOKS = 200;
var MAX_STEPS = 40;
var MAX_STEP = 500;
var MAX_NAME = 80;
var MAX_SUMMARY = 200;
var MAX_RUNS = 30;
var MAX_RUN_TEXT = 2e4;
var STARTERS = [
  {
    name: "Release check",
    summary: "Is this project ready to ship? Version, changelog, tests and loose ends.",
    steps: [
      "Find the current version and the last release tag, and list what changed since.",
      "Check that the changelog or release notes cover every user-facing change.",
      "Find how the tests and the build are run, and say whether anything would stop them passing.",
      "Look for leftover debug code, TODOs added since the last release, and secrets or local paths in the code.",
      "Check that new dependencies are pinned and their licenses fit the project.",
      "End with Ready or Not ready, and the list of what to fix first."
    ]
  },
  {
    name: "Triage a bug",
    summary: "From a symptom to the likely cause, the files involved and a fix to try.",
    steps: [
      "Restate the bug in one sentence, and what should happen instead.",
      "Find the code paths that produce this behaviour, naming files and functions.",
      "List the likely causes, most likely first, with the evidence for each.",
      "Say how to reproduce it in the smallest way, as a test if one fits.",
      "Propose the smallest fix for the most likely cause, and what else it could affect."
    ]
  },
  {
    name: "Write tests",
    summary: "Where tests are missing, and the cases worth writing first.",
    steps: [
      "Find the test framework, where tests live and how they are run.",
      "List the modules with no tests or thin tests, most important first.",
      "For the top three, list the cases to write: the normal path, edges and failures.",
      "Write out the first test in the project's own style, ready to paste."
    ]
  },
  {
    name: "Review my changes",
    summary: "A second pair of eyes on what changed since the main branch.",
    steps: [
      "Find what changed on the current branch since it left the main branch.",
      "Look for bugs: wrong conditions, missing error handling, off-by-one, races.",
      "Look for changes that break callers, the public interface or saved data.",
      "Check that the changes have tests, and name the ones missing.",
      "List findings by importance, each with its file and line, and say which must be fixed before merging."
    ]
  },
  {
    name: "Explain this project",
    summary: "A short tour for someone new: what it does, how it runs and where things are.",
    steps: [
      "Say in two sentences what the project does and who uses it.",
      "List its main parts and the folder each lives in.",
      "Say how to install it, run it and run its tests.",
      "Trace one typical request or action through the code, file by file.",
      "Name three places a newcomer should read first, and why."
    ]
  },
  {
    name: "Security pass",
    summary: "The usual suspects: secrets, injection, unchecked input and risky dependencies.",
    steps: [
      "Look for secrets, keys or tokens in the code and config.",
      "Find where outside input enters (requests, files, arguments) and whether it is checked.",
      "Look for injection: SQL, shell commands, HTML and paths built from input.",
      "Check how authentication and permissions are enforced on each entry point.",
      "List dependencies with known risks or no recent releases.",
      "List findings by severity, each with its file and a fix."
    ]
  }
];
function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "playbook";
}
function newId(name) {
  return `${slug(name)}-${Math.random().toString(36).slice(2, 6)}`;
}
function starters() {
  return STARTERS.map((s) => ({ ...s, steps: [...s.steps], id: slug(s.name), updated: 0 }));
}
function isPlaybook(v) {
  if (typeof v !== "object" || v === null) return false;
  const p = v;
  return typeof p.id === "string" && typeof p.name === "string" && typeof p.summary === "string" && Array.isArray(p.steps) && p.steps.every((s) => typeof s === "string") && typeof p.updated === "number" && (p.lastRun === void 0 || typeof p.lastRun === "number");
}
function isRun(v) {
  if (typeof v !== "object" || v === null) return false;
  const r = v;
  return typeof r.id === "string" && typeof r.playbookId === "string" && typeof r.playbookName === "string" && typeof r.folder === "string" && typeof r.project === "string" && typeof r.at === "number" && typeof r.text === "string" && ["completed", "failed", "cancelled"].includes(r.outcome);
}
async function readPlaybooks() {
  const value = await window.lobby.state.get(KEY);
  return Array.isArray(value) ? value.filter(isPlaybook) : starters();
}
async function readRuns() {
  const value = await window.lobby.state.get(RUNS);
  return Array.isArray(value) ? value.filter(isRun).sort((a, b) => b.at - a.at) : [];
}
function byName(list2) {
  return [...list2].sort((a, b) => a.name.localeCompare(b.name, void 0, { sensitivity: "base" }));
}
function findPlaybook(list2, name) {
  const q = name.trim().toLowerCase();
  if (q === "") return void 0;
  const exact = list2.find((p) => p.id.toLowerCase() === q || p.name.toLowerCase() === q);
  if (exact) return exact;
  const part = list2.filter((p) => p.name.toLowerCase().includes(q));
  return part.length === 1 ? part[0] : void 0;
}
function matches(p, query) {
  const hay = [p.name, p.summary, ...p.steps].join("\n").toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
var queue = Promise.resolve();
function change(read, key, fn) {
  const run = queue.then(async () => {
    const { value, result } = fn(await read());
    await window.lobby.state.set(key, value);
    return result;
  });
  queue = run.catch(() => void 0);
  return run;
}
function cleanSteps(steps2) {
  const lines = typeof steps2 === "string" ? steps2.split(/\r?\n/) : steps2;
  return lines.map((s) => s.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+|\[[ xX]?\]\s+)+/, "").trim()).filter(Boolean);
}
function checked(d) {
  const name = d.name.trim().replace(/\s+/g, " "), summary2 = (d.summary ?? "").trim().replace(/\s+/g, " "), steps2 = cleanSteps(d.steps);
  if (name === "") throw new Error("Give the playbook a name.");
  if (name.length > MAX_NAME) throw new Error(`A name holds at most ${MAX_NAME} characters.`);
  if (summary2.length > MAX_SUMMARY) throw new Error(`A summary holds at most ${MAX_SUMMARY} characters.`);
  if (steps2.length === 0) throw new Error("Write at least one step.");
  if (steps2.length > MAX_STEPS) throw new Error(`A playbook holds at most ${MAX_STEPS} steps.`);
  if (steps2.some((s) => s.length > MAX_STEP)) throw new Error(`A step holds at most ${MAX_STEP} characters.`);
  return { name, summary: summary2, steps: steps2 };
}
function savePlaybook(d) {
  let parts;
  try {
    parts = checked(d);
  } catch (e) {
    return Promise.reject(e);
  }
  return change(readPlaybooks, KEY, (list2) => {
    const same = d.id !== void 0 ? d.id === "" ? void 0 : list2.find((p) => p.id === d.id) : list2.find((p) => p.name.toLowerCase() === parts.name.toLowerCase());
    const clash = list2.find((p) => p.name.toLowerCase() === parts.name.toLowerCase() && p.id !== same?.id);
    if (clash) throw new Error(`There is already a playbook named ${clash.name}.`);
    if (!same && list2.length >= MAX_PLAYBOOKS) throw new Error(`The library holds at most ${MAX_PLAYBOOKS} playbooks. Delete one first.`);
    const saved = { ...same ?? {}, id: same?.id ?? newId(parts.name), ...parts, updated: Date.now() };
    return { value: same ? list2.map((p) => p.id === same.id ? saved : p) : [...list2, saved], result: saved };
  });
}
function deletePlaybook(id) {
  return change(readPlaybooks, KEY, (list2) => {
    const value = list2.filter((p) => p.id !== id);
    return { value, result: value.length !== list2.length };
  });
}
function restoreStarters() {
  return change(readPlaybooks, KEY, (list2) => {
    const names = new Set(list2.map((p) => p.name.toLowerCase())), ids = new Set(list2.map((p) => p.id));
    const back = starters().map((s) => ids.has(s.id) ? { ...s, id: newId(s.name) } : s).filter((s) => !names.has(s.name.toLowerCase())).slice(0, Math.max(0, MAX_PLAYBOOKS - list2.length));
    return { value: [...list2, ...back], result: back.length };
  });
}
async function keepRun(run) {
  const kept = { ...run, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: run.text.slice(0, MAX_RUN_TEXT) };
  await change(readRuns, RUNS, (runs2) => ({ value: [kept, ...runs2].slice(0, MAX_RUNS), result: null }));
  await change(readPlaybooks, KEY, (list2) => ({ value: list2.map((p) => p.id === run.playbookId ? { ...p, lastRun: run.at } : p), result: null }));
  return kept;
}
function addToRun(id, question, answer) {
  return change(readRuns, RUNS, (runs2) => {
    let found = null;
    const value = runs2.map((r) => r.id === id ? found = { ...r, text: `${r.text}

You asked: ${question}

${answer}`.slice(0, MAX_RUN_TEXT) } : r);
    return { value, result: found };
  });
}
function clearRuns(playbookId) {
  return change(readRuns, RUNS, (runs2) => {
    const value = runs2.filter((r) => r.playbookId !== playbookId);
    return { value, result: runs2.length - value.length };
  });
}
function checklist(p) {
  return [p.name + (p.summary ? ` \u2014 ${p.summary}` : ""), "", ...p.steps.map((s, i) => `${i + 1}. ${s}`)].join("\n");
}
function pastePrompt(p) {
  return `Follow this playbook, step by step and in order. Tell me what you found or did at each step.

${checklist(p)}`;
}
function runPrompt(folder) {
  return [
    `Carry out the playbook given as data, on the project in the folder ${folder}.`,
    "You can read the files there but you cannot change anything, so do each step by reading, and where a step asks for a change, say exactly what to change and where.",
    "Answer in plain text, one short section per step in the playbook's order, each starting with the step's number and a few words of it.",
    "End with a line that starts with Result: and sums up in one sentence."
  ].join(" ");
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
function forAgent(p) {
  return { id: p.id, name: p.name, ...p.summary ? { summary: p.summary } : {}, steps: p.steps, checklist: checklist(p) };
}
async function toolList(input) {
  const all = byName(await readPlaybooks());
  const picked = input.query ? all.filter((p) => matches(p, input.query)) : all;
  return {
    playbooks: picked.map((p) => ({ id: p.id, name: p.name, ...p.summary ? { summary: p.summary } : {}, steps: p.steps.length })),
    total: picked.length
  };
}
async function toolGet(input) {
  const all = await readPlaybooks();
  const p = findPlaybook(all, input.name);
  if (!p) {
    const q = input.name.trim().toLowerCase();
    const near = byName(all).filter((x) => x.name.toLowerCase().includes(q) || matches(x, q)).map((x) => x.name);
    throw new Error(near.length > 1 ? `More than one playbook matches: ${near.slice(0, 10).join(", ")}.` : "There is no playbook by that name. list_playbooks names them all.");
  }
  return { playbook: forAgent(p) };
}
async function toolSave(input) {
  const saved = await savePlaybook({ name: input.name, summary: input.summary, steps: input.steps });
  return { saved: forAgent(saved) };
}
function serveTools(after) {
  document.modelContext.registerTool({ name: "list_playbooks", execute: (input) => toolList(input) });
  document.modelContext.registerTool({ name: "get_playbook", execute: (input) => toolGet(input) });
  document.modelContext.registerTool({ name: "save_playbook", execute: (input) => toolSave(input).then((v) => (after(), v)) });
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
var message = (e) => e instanceof Error ? e.message : String(e);
var search = $(".search");
var list = $(".list");
var listEmpty = $(".list-empty");
var setupStatus = $(".setup-status");
var view = $(".view");
var editor = $(".editor");
var nothing = $(".nothing");
var title = $(".title");
var summary = $(".summary");
var steps = $(".steps");
var copied = $(".copied");
var copyBox = $(".copy-box");
var projectField = $(".project");
var go = $(".go");
var stop = $(".stop");
var allow = $(".allow");
var runStatus = $(".run-status");
var output = $(".output");
var follow = $(".follow");
var askField = $(".ask");
var askGo = $(".ask-go");
var askEnd = $(".ask-end");
var history = $(".history");
var historyTitle = $(".history-title");
var runsList = $(".runs");
var editorTitle = $(".editor-title");
var nameField = $("#name");
var sumField = $("#sum");
var stepsField = $("#stepsField");
var problem = $(".problem");
var saveButton = $(".save");
var playbooks = [];
var runs = [];
var projects = [];
var selected = null;
var editing = null;
var active = null;
var talk = null;
var KEPT_FOR = 10 * 6e4;
var needsAllow = false;
var openRuns = /* @__PURE__ */ new Set();
var lastStatus = /* @__PURE__ */ new Map();
function render() {
  const all = byName(playbooks);
  const q = search.value.trim();
  const shown = q ? all.filter((p) => matches(p, q)) : all;
  if (selected === null || !playbooks.some((p) => p.id === selected)) selected = all[0]?.id ?? null;
  const current = playbooks.find((p) => p.id === selected);
  list.replaceChildren(...shown.map((p) => {
    const li = el("li"), b = el("button", "item" + (p.id === selected && editing === null ? " on" : "") + (active?.playbookId === p.id ? " running" : ""));
    b.type = "button";
    b.append(el("span", "item-name", p.name), el(
      "span",
      "item-meta",
      active?.playbookId === p.id ? `Running on ${active.project}` : [plural(p.steps.length, "step", "steps"), p.lastRun ? `ran ${ago(p.lastRun)}` : ""].filter(Boolean).join(" \xB7 ")
    ));
    b.addEventListener("click", () => {
      selected = p.id;
      editing = null;
      copied.textContent = "";
      render();
    });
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
function renderRun(p) {
  const mine = active?.playbookId === p.id;
  const kept = projectField.value;
  projectField.replaceChildren(...projects.length ? projects.map((pr) => {
    const o = el("option", "", pr.name);
    o.value = pr.folder;
    o.title = pr.folder;
    return o;
  }) : [Object.assign(el("option", "", "No projects to show"), { value: "" })]);
  if (projects.some((pr) => pr.folder === kept)) projectField.value = kept;
  projectField.disabled = projects.length === 0 || active !== null;
  allow.classList.toggle("hidden", projects.length > 0 && !needsAllow);
  allow.textContent = projects.length ? "Allow" : "Show my projects";
  go.classList.toggle("hidden", mine);
  go.disabled = projects.length === 0 || active !== null;
  stop.classList.toggle("hidden", !mine);
  const status = lastStatus.get(p.id);
  runStatus.classList.toggle("error", !mine && status?.error === true);
  runStatus.textContent = mine && active.ask !== void 0 ? `Your agent is answering about ${active.project}\u2026` : mine ? `Your agent is working through ${plural(p.steps.length, "step", "steps")} on ${active.project}\u2026` : active ? `${playbooks.find((x) => x.id === active.playbookId)?.name ?? "Another playbook"} is running. One runs at a time.` : status?.text ?? (projects.length ? "" : "Lobby lists the projects your agents worked in. Show my projects lets this page see them.");
  output.classList.toggle("hidden", !mine || active.text === "");
  if (mine) output.textContent = active.text;
  if (talk && Date.now() > talk.until) talk = null;
  follow.classList.toggle("hidden", talk?.playbookId !== p.id || active !== null);
}
function endTalk() {
  if (talk) void window.lobby.agent.end(talk.taskId);
  talk = null;
}
function renderHistory(p) {
  const mine = runs.filter((r) => r.playbookId === p.id);
  history.classList.toggle("hidden", mine.length === 0);
  historyTitle.textContent = plural(mine.length, "past run", "past runs");
  runsList.replaceChildren(...mine.map((r) => {
    const li = el("li"), d = el("details", "run-item"), s = el("summary");
    d.open = openRuns.has(r.id);
    d.addEventListener("toggle", () => {
      if (d.open) openRuns.add(r.id);
      else openRuns.delete(r.id);
    });
    s.append(
      el("span", "run-project", r.project),
      el("span", "run-when", ago(r.at)),
      el("span", `run-outcome ${r.outcome}`, r.outcome === "completed" ? "" : r.outcome === "failed" ? "Failed" : "Stopped")
    );
    s.children[1].title = `${new Date(r.at).toLocaleString()} \xB7 ${r.folder}`;
    d.append(s, el("div", "run-text", r.text || "No answer."));
    li.append(d);
    return li;
  }));
}
async function refresh() {
  try {
    [playbooks, runs] = await Promise.all([readPlaybooks(), readRuns()]);
  } catch (e) {
    setupStatus.textContent = message(e);
  }
  render();
}
async function readProjects() {
  try {
    const all = await window.lobby.sessions.projects();
    projects = all.flatMap((p) => p.places.map((pl, i) => ({
      name: p.places.length > 1 && i > 0 ? `${p.name} (${pl.branch ?? pl.folder.split("/").pop()})` : p.name,
      folder: pl.folder
    })));
  } catch {
    projects = [];
  }
  render();
}
go.addEventListener("click", () => {
  const p = playbooks.find((x) => x.id === selected), folder = projectField.value;
  const pr = projects.find((x) => x.folder === folder);
  if (!p || !pr || active) return;
  endTalk();
  const task = { playbookId: p.id, folder, project: pr.name, taskId: null, text: "", message: -1, at: Date.now() };
  active = task;
  lastStatus.delete(p.id);
  const started = window.lobby.agent.run({ prompt: runPrompt(folder), data: checklist(p), project: folder, keep: true }, (e) => {
    if (e.type === "text") {
      const n = e.message ?? 0;
      if (n > task.message) {
        task.message = n;
        task.text = "";
      }
      if (n === task.message) task.text += e.text;
      if (active === task) render();
      return;
    }
    if (e.type !== "done") return;
    if (active === task) active = null;
    const text = e.outcome === "failed" ? e.reason ?? "Your agent stopped before it finished. Try again." : task.text.trim();
    if (e.outcome === "completed" && text === "") lastStatus.set(p.id, { text: "Your agent gave no answer. Try again.", error: true });
    else if (e.outcome === "failed") lastStatus.set(p.id, { text, error: true });
    else if (e.outcome === "cancelled") lastStatus.set(p.id, { text: "Stopped.", error: false });
    keepRun({ playbookId: p.id, playbookName: p.name, folder, project: pr.name, at: task.at, outcome: e.outcome, text }).then(async (kept) => {
      history.open = true;
      openRuns.add(kept.id);
      const taskId = task.taskId ?? await started.then((r) => r.ok ? r.taskId : null, () => null);
      if (e.outcome === "completed" && text !== "" && taskId) talk = { playbookId: p.id, runId: kept.id, taskId, folder, project: pr.name, until: Date.now() + KEPT_FOR };
      return refresh();
    }, (err) => {
      lastStatus.set(p.id, { text: message(err), error: true });
      render();
    });
  });
  render();
  started.then((r) => {
    if (r.ok) {
      task.taskId = r.taskId;
      return;
    }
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
function ask() {
  const question = askField.value.trim(), t = talk;
  if (!question || !t || active) return;
  const task = { playbookId: t.playbookId, folder: t.folder, project: t.project, taskId: null, text: "", message: -1, at: Date.now(), ask: question };
  active = task;
  lastStatus.delete(t.playbookId);
  const closed = (text, error) => {
    talk = null;
    lastStatus.set(t.playbookId, { text, error });
  };
  window.lobby.agent.followUp(t.taskId, { prompt: question }, (e) => {
    if (e.type === "text") {
      const n = e.message ?? 0;
      if (n > task.message) {
        task.message = n;
        task.text = "";
      }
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
      void addToRun(t.runId, question, answer).then(() => {
        openRuns.add(t.runId);
        history.open = true;
        return refresh();
      });
      return;
    }
    if (e.outcome === "failed") closed(e.reason ?? "Your agent stopped before it answered. Run the playbook again.", true);
    else if (e.outcome === "cancelled") closed("Stopped.", false);
    else {
      if (task.taskId) talk = { ...t, taskId: task.taskId, until: Date.now() + KEPT_FOR };
      lastStatus.set(t.playbookId, { text: "Your agent gave no answer. Ask again.", error: true });
    }
    render();
  }).then((r) => {
    if (r.ok) {
      task.taskId = r.taskId;
      return;
    }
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
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    ask();
  }
});
askEnd.addEventListener("click", () => {
  endTalk();
  render();
});
window.addEventListener("pagehide", endTalk);
stop.addEventListener("click", () => {
  if (active?.taskId) void window.lobby.agent.cancel(active.taskId);
});
allow.addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["agent-read", "agent-projects"]).catch(() => false);
  if (selected) lastStatus.delete(selected);
  if (yes) {
    needsAllow = false;
    await readProjects();
  } else {
    if (selected) lastStatus.set(selected, { text: "Not allowed. You can switch it on in Lobby's settings.", error: false });
    render();
  }
});
$(".copy").addEventListener("click", async () => {
  const p = playbooks.find((x) => x.id === selected);
  if (!p) return;
  const text = pastePrompt(p);
  let ok = false;
  try {
    await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(no, 1e3))]);
    ok = true;
  } catch {
    copyBox.value = text;
    copyBox.select();
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
  }
  copied.textContent = ok ? "Copied. Paste it into any agent session." : "Could not copy. Press \u2318C now.";
});
function openEditor(p) {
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
$(".cancel").addEventListener("click", () => {
  editing = null;
  render();
});
function save() {
  problem.textContent = "";
  saveButton.disabled = true;
  savePlaybook({ id: editing ?? "", name: nameField.value, summary: sumField.value, steps: stepsField.value }).then((p) => {
    selected = p.id;
    editing = null;
    search.value = "";
    return refresh();
  }, (e) => {
    problem.textContent = message(e);
  }).finally(() => {
    saveButton.disabled = false;
  });
}
saveButton.addEventListener("click", save);
editor.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    save();
  }
  if (e.key === "Escape") {
    editing = null;
    render();
  }
});
$(".delete").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  const p = playbooks.find((x) => x.id === selected);
  if (!p) return;
  if (b.dataset.sure !== p.id) {
    b.dataset.sure = p.id;
    b.textContent = "Press again to delete";
    setTimeout(() => {
      delete b.dataset.sure;
      b.textContent = "Delete";
    }, 4e3);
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
  if (selected) clearRuns(selected).then(refresh, (e) => {
    setupStatus.textContent = message(e);
  });
});
search.addEventListener("input", render);
search.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const first = list.querySelector(".item");
    first?.click();
  }
});
$(".restore").addEventListener("click", () => {
  restoreStarters().then((n) => {
    setupStatus.textContent = n ? `${plural(n, "starter", "starters")} added back.` : "Every starter is already in your library.";
    return refresh();
  }, (e) => {
    setupStatus.textContent = message(e);
  });
});
$(".share").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["outside-tools"]).catch(() => false);
  setupStatus.textContent = yes ? "Shared. Ask your agent to run a playbook by name: it calls playbooks__get_playbook." : "Not shared. You can switch it on in Lobby's settings.";
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    void refresh();
    void readProjects();
  }
});
setInterval(() => {
  if (document.visibilityState === "visible" && editing === null) void refresh();
}, 5e3);
void refresh();
void readProjects();
