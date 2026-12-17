// src/playbooks.ts
var KEY = "playbooks";
var RUNS = "runs";
var MAX_PLAYBOOKS = 200;
var MAX_STEPS = 40;
var MAX_STEP = 500;
var MAX_NAME = 80;
var MAX_SUMMARY = 200;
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
function byName(list) {
  return [...list].sort((a, b) => a.name.localeCompare(b.name, void 0, { sensitivity: "base" }));
}
function findPlaybook(list, name) {
  const q = name.trim().toLowerCase();
  if (q === "") return void 0;
  const exact = list.find((p) => p.id.toLowerCase() === q || p.name.toLowerCase() === q);
  if (exact) return exact;
  const part = list.filter((p) => p.name.toLowerCase().includes(q));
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
function cleanSteps(steps) {
  const lines = typeof steps === "string" ? steps.split(/\r?\n/) : steps;
  return lines.map((s) => s.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+|\[[ xX]?\]\s+)+/, "").trim()).filter(Boolean);
}
function checked(d) {
  const name = d.name.trim().replace(/\s+/g, " "), summary = (d.summary ?? "").trim().replace(/\s+/g, " "), steps = cleanSteps(d.steps);
  if (name === "") throw new Error("Give the playbook a name.");
  if (name.length > MAX_NAME) throw new Error(`A name holds at most ${MAX_NAME} characters.`);
  if (summary.length > MAX_SUMMARY) throw new Error(`A summary holds at most ${MAX_SUMMARY} characters.`);
  if (steps.length === 0) throw new Error("Write at least one step.");
  if (steps.length > MAX_STEPS) throw new Error(`A playbook holds at most ${MAX_STEPS} steps.`);
  if (steps.some((s) => s.length > MAX_STEP)) throw new Error(`A step holds at most ${MAX_STEP} characters.`);
  return { name, summary, steps };
}
function savePlaybook(d) {
  let parts;
  try {
    parts = checked(d);
  } catch (e) {
    return Promise.reject(e);
  }
  return change(readPlaybooks, KEY, (list) => {
    const same = d.id !== void 0 ? d.id === "" ? void 0 : list.find((p) => p.id === d.id) : list.find((p) => p.name.toLowerCase() === parts.name.toLowerCase());
    const clash = list.find((p) => p.name.toLowerCase() === parts.name.toLowerCase() && p.id !== same?.id);
    if (clash) throw new Error(`There is already a playbook named ${clash.name}.`);
    if (!same && list.length >= MAX_PLAYBOOKS) throw new Error(`The library holds at most ${MAX_PLAYBOOKS} playbooks. Delete one first.`);
    const saved = { ...same ?? {}, id: same?.id ?? newId(parts.name), ...parts, updated: Date.now() };
    return { value: same ? list.map((p) => p.id === same.id ? saved : p) : [...list, saved], result: saved };
  });
}
function checklist(p) {
  return [p.name + (p.summary ? ` \u2014 ${p.summary}` : ""), "", ...p.steps.map((s, i) => `${i + 1}. ${s}`)].join("\n");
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

// src/widget.ts
serveTools(() => void refresh());
var $ = (s) => document.querySelector(s);
var widget = $(".widget");
var count = $(".count");
var sub = $(".sub");
var recent = $(".recent");
async function refresh() {
  let playbooks, runs;
  try {
    [playbooks, runs] = await Promise.all([readPlaybooks(), readRuns()]);
  } catch (e) {
    count.textContent = "";
    sub.textContent = e instanceof Error ? e.message : "The playbooks could not be read.";
    return;
  }
  count.textContent = String(playbooks.length);
  const last = runs[0];
  sub.textContent = last ? `${last.playbookName} ${ago(last.at)}` : playbooks.length === 1 ? "playbook" : "playbooks";
  const shown = [...byName(playbooks)].sort((a, b) => (b.lastRun ?? 0) - (a.lastRun ?? 0)).slice(0, 4);
  recent.replaceChildren(...shown.map((p) => {
    const li = document.createElement("li"), name = document.createElement("span"), when = document.createElement("span");
    name.className = "recent-name";
    name.textContent = p.name;
    when.className = "recent-when";
    when.textContent = p.lastRun ? `ran ${ago(p.lastRun)}` : `${p.steps.length} steps`;
    li.append(name, when);
    return li;
  }));
}
widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") void window.lobby.openPage();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
setInterval(() => {
  if (document.visibilityState === "visible") void refresh();
}, 15e3);
void refresh();
