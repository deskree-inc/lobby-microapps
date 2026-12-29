// src/spend.ts
var lobby = () => window.lobby;
var DAYS_KEPT = 62;
var SCAN_SCRIPT = [
  "use Time::Local;$c=time-" + DAYS_KEPT * 86400 + ";",
  "@n=qw(input_tokens output_tokens cache_creation_input_tokens cache_read_input_tokens ephemeral_1h_input_tokens);",
  'for$f(map{glob"$ENV{HOME}/$_/projects/*/*.jsonl $ENV{HOME}/$_/projects/*/*/subagents/*.jsonl"}".claude",".config/claude"){',
  "next if-M$f>" + DAYS_KEPT + ";open F,$f;while(<F>){",
  '/"type":"assistant"/&&/"usage"/&&/"id":"(msg_\\w+)/&&!$s{$1}++or next;',
  '/.*"timestamp":"(\\d+)-(\\d+)-(\\d+)T(\\d+):(\\d+)/||next;',
  "$e=timegm(0,$5,$4,$3,$2-1,$1);$e<$c&&next;@l=localtime$e;",
  '($p)=/"cwd":"([^"]*)/;($m)=/"model":"([^"]*)/;',
  '$a=$t{sprintf("%d-%02d-%02d",$l[5]+1900,$l[4]+1,$l[3])."\\t$p\\t$m"}||=[];',
  'for$j(0..4){$$a[$j]+=/"$n[$j]":(\\d+)/?$1:0}$$a[5]++}}',
  'print"$_\\t@{$t{$_}}\\n"for keys%t'
].join("");
var SCAN_ARGV = ["/usr/bin/perl", "-e", SCAN_SCRIPT];
var SCAN_PURPOSE = "to add up the token use in Claude Code's logs on this computer (~/.claude/projects)";
function unescape(s) {
  if (!s.includes("\\")) return s;
  try {
    return JSON.parse(`"${s}"`);
  } catch {
    return s;
  }
}
function parseScan(stdout) {
  const rows = [];
  for (const line of stdout.split("\n")) {
    const parts = line.split("	");
    if (parts.length !== 4 || !/^\d{4}-\d{2}-\d{2}$/.test(parts[0])) continue;
    const n = parts[3].trim().split(/\s+/).map(Number);
    if (n.length !== 6 || n.some((x) => !Number.isFinite(x) || x < 0)) continue;
    const model = unescape(parts[2]);
    if (model === "<synthetic>") continue;
    rows.push({ day: parts[0], folder: unescape(parts[1]), model, input: n[0], output: n[1], cacheWrite: n[2], cacheRead: n[3], cacheWrite1h: Math.min(n[4], n[2]), messages: n[5] });
  }
  return rows;
}
var PRICES = [
  [/fable-5-2|mythos-5-2/, { label: "Fable 5.2", input: 8, output: 40, cacheRead: 0.2 }],
  [/fable-5|mythos-5/, { label: "Fable 5", input: 10, output: 50, cacheRead: 1 }],
  [/opus-5-5/, { label: "Opus 5.5", input: 4, output: 20, cacheRead: 0.2 }],
  [/opus-5/, { label: "Opus 5", input: 5, output: 25, cacheRead: 0.5 }],
  [/opus-4-[5-9]/, { label: "Opus 4.5+", input: 5, output: 25, cacheRead: 0.5 }],
  [/opus-4|opus-3|3-opus/, { label: "Opus 4", input: 15, output: 75, cacheRead: 1.5 }],
  [/sonnet-5-5/, { label: "Sonnet 5.5", input: 2, output: 10, cacheRead: 0.1 }],
  [/sonnet-5/, { label: "Sonnet 5", input: 2, output: 10, cacheRead: 0.2 }],
  [/sonnet|3-5-sonnet|3-7-sonnet/, { label: "Sonnet 4", input: 3, output: 15, cacheRead: 0.3 }],
  [/haiku-5/, { label: "Haiku 5.5", input: 0.1, output: 0.5, cacheRead: 0.01 }],
  [/haiku-4/, { label: "Haiku 4.5", input: 1, output: 5, cacheRead: 0.1 }],
  [/haiku/, { label: "Haiku 3.5", input: 0.8, output: 4, cacheRead: 0.08 }]
];
var priceOf = (model) => PRICES.find(([re]) => re.test(model))?.[1];
function costOf(r) {
  const p = priceOf(r.model);
  if (!p) return 0;
  const write5m = r.cacheWrite - r.cacheWrite1h;
  return (r.input * p.input + r.output * p.output + write5m * p.input * 1.25 + r.cacheWrite1h * p.input * 2 + r.cacheRead * p.cacheRead) / 1e6;
}
var tokensOf = (r) => r.input + r.output + r.cacheWrite + r.cacheRead;
var pad = (n) => String(n).padStart(2, "0");
var dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function daysBack(from, back) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() - back, 12);
  return dayOf(d);
}
function lastDays(today, n) {
  return Array.from({ length: n }, (_, i) => daysBack(today, n - 1 - i));
}
var baseName = (folder) => folder.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || folder || "Unknown folder";
var projectOf = (folder) => folder.replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, "");
function matchesProject(folder, project) {
  const p = project.trim().replace(/[\\/]+$/, "");
  if (!p) return true;
  const f = projectOf(folder);
  if (/[\\/]/.test(p)) return f === p || p.startsWith(f + "/") || f.startsWith(p + "/");
  return baseName(f).toLowerCase() === p.toLowerCase();
}
var zero = () => ({ cost: 0, tokens: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0, messages: 0 });
function add(s, r) {
  s.cost += costOf(r);
  s.input += r.input;
  s.output += r.output;
  s.cacheWrite += r.cacheWrite;
  s.cacheRead += r.cacheRead;
  s.tokens += tokensOf(r);
  s.messages += r.messages;
  return s;
}
var sum = (rows) => rows.reduce(add, zero());
var between = (rows, from, to) => rows.filter((r) => r.day >= from && r.day <= to);
function groupBy(rows, key) {
  const m = /* @__PURE__ */ new Map();
  for (const r of rows) add(m.get(key(r)) ?? m.set(key(r), zero()).get(key(r)), r);
  return [...m].map(([k, s]) => ({ key: k, sum: s })).sort((a, b) => b.sum.cost - a.sum.cost || b.sum.tokens - a.sum.tokens);
}
function projectNames(folders) {
  const byBase = /* @__PURE__ */ new Map();
  for (const f of new Set(folders)) byBase.set(baseName(f), [...byBase.get(baseName(f)) ?? [], f]);
  const names = /* @__PURE__ */ new Map();
  for (const [base, list] of byBase) {
    for (const f of list) {
      const parent = baseName(f.slice(0, Math.max(0, f.replace(/[\\/]+$/, "").length - base.length)));
      names.set(f, list.length > 1 && parent !== f ? `${parent}/${base}` : base);
    }
  }
  return names;
}
function money(n) {
  if (n === 0) return "$0";
  if (n < 0.01) return "<$0.01";
  if (n < 100) return `$${n.toFixed(2)}`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}
function tokens(n) {
  if (n < 1e3) return String(n);
  if (n < 1e6) return `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}K`;
  if (n < 1e9) return `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M`;
  return `${(n / 1e9).toFixed(2)}B`;
}
function ago(at, now = Date.now()) {
  const m = Math.round((now - at) / 6e4);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}
var KEYS = { snap: "snapshot", budget: "budget", auto: "auto", running: "running", told: "told" };
var STALE_AFTER = 15 * 6e4;
var RUNNING_FOR = 3 * 6e4;
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
async function readSnapshot() {
  const v = await lobby().state.get(KEYS.snap).catch(() => void 0);
  if (!isObj(v) || v.v !== 1 || typeof v.at !== "number" || !Array.isArray(v.rows)) return null;
  const rows = [];
  for (const a of v.rows) {
    if (!Array.isArray(a) || a.length !== 9) continue;
    const [day, folder, model, input, output, cacheWrite, cacheRead, cacheWrite1h, messages] = a;
    rows.push({ day, folder, model, input, output, cacheWrite, cacheRead, cacheWrite1h, messages });
  }
  return { at: v.at, truncated: v.truncated === true, rows };
}
async function writeSnapshot(s) {
  const stored = { v: 1, at: s.at, truncated: s.truncated, rows: s.rows.map((r) => [r.day, r.folder, r.model, r.input, r.output, r.cacheWrite, r.cacheRead, r.cacheWrite1h, r.messages]) };
  await lobby().state.set(KEYS.snap, stored);
}
async function readBudget() {
  const v = await lobby().state.get(KEYS.budget).catch(() => void 0);
  return typeof v === "number" && v > 0 ? v : null;
}
var readAuto = async () => await lobby().state.get(KEYS.auto).catch(() => false) === true;
var writeAuto = (on) => lobby().state.set(KEYS.auto, on);
var NO_PERL = "This computer has no /usr/bin/perl, which Spend meter needs to read the logs. Every Mac and most Linux computers have it; Windows doesn't.";
async function refresh() {
  const lock = await lobby().state.get(KEYS.running).catch(() => void 0);
  if (typeof lock === "number" && Date.now() - lock < RUNNING_FOR) return { ok: false, reason: "Spend meter is already reading your logs.", busy: true };
  await lobby().state.set(KEYS.running, Date.now()).catch(() => void 0);
  try {
    const r = await lobby().commands.run(SCAN_ARGV, { purpose: SCAN_PURPOSE, timeoutMs: 15e4 }).catch((e) => ({ ok: false, reason: e instanceof Error ? e.message : "The command could not start." }));
    if (!r.ok) return { ok: false, reason: /could not start/i.test(r.reason) ? NO_PERL : r.reason, declined: /chose not to run/i.test(r.reason), off: /switched off/i.test(r.reason) };
    if (r.code !== 0) {
      const why = r.code === 127 || /no such file/i.test(r.stderr) ? NO_PERL : `The logs could not be read: ${r.stderr.trim().split("\n")[0] || `perl stopped with code ${r.code}`}.`;
      return { ok: false, reason: why };
    }
    const snap = { at: Date.now(), truncated: r.truncated, rows: parseScan(r.stdout) };
    await writeSnapshot(snap);
    return { ok: true, snap };
  } finally {
    await lobby().state.remove(KEYS.running).catch(() => void 0);
  }
}
var budgetLevel = (spent, budget) => !budget ? 0 : spent > budget ? 2 : spent >= budget * 0.8 ? 1 : 0;
function budgetMessage(level, spent, budget) {
  if (level === 0) return null;
  return {
    title: level === 2 ? `Over today's ${money(budget)} budget` : `${Math.round(spent / budget * 100)}% of today's ${money(budget)} budget`,
    body: `${money(spent)} of Claude Code use today, estimated at API list prices.`
  };
}
async function tellBudget(snap, tell, now = /* @__PURE__ */ new Date()) {
  const budget = await readBudget();
  const today = dayOf(now), spent = sum(between(snap.rows, today, today)).cost;
  const level = budgetLevel(spent, budget);
  const told = await lobby().state.get(KEYS.told).catch(() => void 0);
  const before = isObj(told) && told.day === today && typeof told.level === "number" ? told.level : 0;
  if (level <= before) return;
  await lobby().state.set(KEYS.told, { day: today, level }).catch(() => void 0);
  const m = budgetMessage(level, spent, budget);
  if (tell && m) await lobby().notify?.(m).catch(() => void 0);
}
async function autoRefresh() {
  if (!await readAuto()) return null;
  const last = await readSnapshot();
  if (last && Date.now() - last.at < STALE_AFTER - 6e4) return null;
  const r = await refresh();
  if (r.ok) await tellBudget(r.snap, true);
  else if (r.declined) await writeAuto(false).catch(() => void 0);
  return r;
}
var onWake = (cb) => lobby().onWake?.(cb);
var NOTE = "Estimated at Anthropic's API list prices from Claude Code's local logs. On a Claude plan this is not what the person pays; read it as how much work the agents did.";
var round = (n) => Math.round(n * 100) / 100;
var brief = (s) => ({ costUsd: round(s.cost), tokens: s.tokens, inputTokens: s.input, outputTokens: s.output, cacheWriteTokens: s.cacheWrite, cacheReadTokens: s.cacheRead, messages: s.messages });
async function getSpend(input, now = /* @__PURE__ */ new Date()) {
  const snap = await readSnapshot();
  const budget = await readBudget();
  if (!snap) return { asOf: null, note: "Spend meter has not read the logs yet. Ask the person to open Spend meter in Lobby and press Read my usage." };
  const days = Math.min(Math.max(Math.round(input.days ?? 7), 1), 60);
  const project = (input.project ?? "").trim();
  const rows = project ? snap.rows.filter((r) => matchesProject(r.folder, project)) : snap.rows;
  const today = dayOf(now), from = daysBack(now, days - 1);
  const period = between(rows, from, today);
  const todaySum = sum(between(rows, today, today));
  const allToday = project ? sum(between(snap.rows, today, today)) : todaySum;
  const names = projectNames(snap.rows.map((r) => projectOf(r.folder)));
  const out = {
    asOf: new Date(snap.at).toISOString(),
    minutesOld: Math.round((now.getTime() - snap.at) / 6e4),
    currency: "USD",
    note: NOTE,
    project: project || null,
    today: { day: today, ...brief(todaySum) },
    period: { from, to: today, days, ...brief(sum(period)) },
    budget: budget === null ? null : { dailyUsd: budget, spentTodayUsd: round(allToday.cost), leftTodayUsd: round(Math.max(0, budget - allToday.cost)), over: allToday.cost > budget },
    byProject: groupBy(period, (r) => projectOf(r.folder)).slice(0, 20).map((g) => ({ name: names.get(g.key) ?? baseName(g.key), folder: g.key, ...brief(g.sum) })),
    byDay: lastDays(now, days).map((d) => ({ day: d, costUsd: round(sum(between(period, d, d)).cost), tokens: sum(between(period, d, d)).tokens })),
    byModel: groupBy(period, (r) => r.model).map((g) => ({ model: g.key, ...brief(g.sum) }))
  };
  if (project && rows.length === 0) out.knownProjects = [...new Set(names.values())].slice(0, 40);
  if (snap.truncated) out.warning = "The last read was cut off at 1 MB, so some usage is missing.";
  return out;
}
function serveTools() {
  document.modelContext.registerTool({ name: "get_spend", execute: (input) => getSpend(input) });
}

// src/widget.ts
serveTools();
var $ = (s) => document.querySelector(s);
var widget = $(".widget");
var cost = $(".cost");
var sub = $(".sub");
var budgetBar = $(".budget");
var budgetFill = $(".budget-fill");
var weekTitle = $(".week-title");
var bars = $(".bars");
var busy = false;
async function draw() {
  const [snap, budget] = await Promise.all([readSnapshot(), readBudget()]);
  const now = /* @__PURE__ */ new Date(), today = dayOf(now);
  if (!snap) {
    cost.textContent = "\u2013";
    sub.textContent = busy ? "Reading\u2026" : "Click to read usage";
    budgetBar.classList.remove("on");
    weekTitle.textContent = "Last 7 days";
    bars.replaceChildren();
    return;
  }
  const t = sum(between(snap.rows, today, today));
  const share = budget ? t.cost / budget : 0;
  cost.textContent = money(t.cost);
  cost.classList.toggle("over", share > 1);
  sub.textContent = busy ? "Reading\u2026" : budget ? `${tokens(t.tokens)} \xB7 of ${money(budget)}` : `${tokens(t.tokens)} tokens \xB7 ${ago(snap.at)}`;
  budgetBar.classList.toggle("on", budget !== null);
  budgetFill.style.width = `${Math.min(100, share * 100)}%`;
  budgetFill.classList.toggle("near", share >= 0.8 && share <= 1);
  budgetFill.classList.toggle("over", share > 1);
  const days = lastDays(now, 7), costs = days.map((d) => sum(between(snap.rows, d, d)).cost);
  const top = Math.max(...costs, 0.01);
  weekTitle.textContent = `${money(costs.reduce((a, c) => a + c, 0))} in 7 days`;
  bars.replaceChildren(...days.map((d, i) => {
    const b = document.createElement("span");
    b.className = d === today ? "wbar today" : "wbar";
    b.style.height = `${costs[i] / top * 100}%`;
    b.title = `${d}: ${money(costs[i])}`;
    return b;
  }));
}
async function tick() {
  await draw().catch(() => void 0);
  if (busy || !await readAuto()) return;
  const snap = await readSnapshot();
  if (snap && Date.now() - snap.at < STALE_AFTER) return;
  busy = true;
  await draw().catch(() => void 0);
  await autoRefresh().catch(() => void 0);
  busy = false;
  await draw().catch(() => void 0);
}
widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") void window.lobby.openPage();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void tick();
});
setInterval(() => {
  if (document.visibilityState === "visible") void tick();
}, 6e4);
onWake(() => void tick());
void tick();
