// The page: today's spend and the last days' totals, the daily budget, a bar per day for the last 30 days, and the
// spend per project and per model over a range the person picks. Refresh runs the scan; "Keep it current" lets the
// widget run it again when the last read is old.
import {
  ago, baseName, between, daysBack, dayOf, groupBy, lastDays, money, projectNames, projectOf, readAuto, readBudget,
  readSnapshot, refresh, serveTools, autoRefresh, onWake, tellBudget, sum, tokens, unpriced, writeAuto, writeBudget, type Snapshot, type Sum,
} from "./spend";

// The tool comes first, so it is registered before anything waits (as `lobby check --tools` needs).
serveTools();

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const el = (tag: string, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const status = $(".status"), headActions = $(".head-actions"), problem = $(".problem"), intro = $(".intro"), report = $(".report");
const refreshBtn = $<HTMLButtonElement>(".refresh"), readBtn = $<HTMLButtonElement>(".read"), autoBox = $<HTMLInputElement>(".auto-box");
const budgetInput = $<HTMLInputElement>(".budget"), gaugeFill = $(".gauge-fill"), budgetText = $(".budget-text");
const chart = $(".chart"), legend = $(".chart-legend"), axisFrom = $(".axis-from");
const projectsBody = $(".projects tbody"), projectsEmpty = $(".projects-empty"), modelsBody = $(".models tbody"), foot = $(".foot");

let snap: Snapshot | null = null;
let budget: number | null = null;
let range = 7;
let busy = false;

const tokensLine = (s: Sum) => `${tokens(s.tokens)} tokens · ${tokens(s.output)} out`;

function drawTiles(now: Date) {
  const rows = snap!.rows, today = dayOf(now);
  const tile = (key: string, from: string, to: string) => {
    const s = sum(between(rows, from, to));
    $(`.t-${key}`).textContent = money(s.cost);
    $(`.s-${key}`).textContent = s.tokens ? tokensLine(s) : "No sessions";
  };
  tile("today", today, today);
  tile("yesterday", daysBack(now, 1), daysBack(now, 1));
  tile("week", daysBack(now, 6), today);
  tile("month", daysBack(now, 29), today);
}

function drawBudget(now: Date) {
  const today = dayOf(now), spent = snap ? sum(between(snap.rows, today, today)).cost : 0;
  if (document.activeElement !== budgetInput) budgetInput.value = budget === null ? "" : String(budget);
  const share = budget ? spent / budget : 0;
  gaugeFill.style.width = `${Math.min(100, share * 100)}%`;
  gaugeFill.classList.toggle("near", share >= 0.8 && share <= 1);
  gaugeFill.classList.toggle("over", share > 1);
  budgetText.classList.toggle("over", share > 1);
  budgetText.textContent = budget === null ? "Set one to see how much of it today has used. Agents see it through get_spend."
    : share > 1 ? `${money(spent - budget)} over today` : `${money(budget - spent)} left today`;
}

function drawChart(now: Date) {
  const days = lastDays(now, 30), today = dayOf(now);
  const costs = days.map((d) => sum(between(snap!.rows, d, d)));
  const top = Math.max(...costs.map((c) => c.cost), budget ?? 0, 0.01);
  chart.replaceChildren();
  days.forEach((d, i) => {
    const c = costs[i], bar = el("div", "bar"), fill = el("span", "bar-fill");
    bar.classList.toggle("today", d === today);
    bar.classList.toggle("empty", c.tokens === 0);
    fill.style.height = `${(c.cost / top) * 100}%`;
    bar.title = `${d}: ${money(c.cost)}, ${tokens(c.tokens)} tokens`;
    bar.append(fill);
    chart.append(bar);
  });
  if (budget) {
    const line = el("div", "budget-line");
    line.style.bottom = `${(budget / top) * (chart.clientHeight - 8)}px`;
    line.title = `Daily budget ${money(budget)}`;
    chart.append(line);
  }
  const total = costs.reduce((a, c) => a + c.cost, 0), active = costs.filter((c) => c.tokens > 0).length;
  legend.textContent = active ? `${money(total / active)} a day on the ${active} days with sessions` : "";
  chart.setAttribute("aria-label", `Estimated cost per day for the last 30 days; ${money(costs[costs.length - 1].cost)} today.`);
  axisFrom.textContent = new Date(`${days[0]}T12:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function drawTables(now: Date) {
  const today = dayOf(now), rows = between(snap!.rows, daysBack(now, range - 1), today);
  const names = projectNames(snap!.rows.map((r) => projectOf(r.folder)));
  const byProject = groupBy(rows, (r) => projectOf(r.folder)), total = sum(rows).cost || 1;
  projectsBody.replaceChildren(...byProject.map((g) => {
    const tr = el("tr"), name = el("td", "name", names.get(g.key) ?? baseName(g.key));
    name.title = g.key;
    const shareTd = el("td"), share = el("span", "share"), fill = el("span", "share-fill");
    fill.style.width = `${(g.sum.cost / total) * 100}%`;
    share.append(fill);
    shareTd.append(share);
    tr.append(name, el("td", "num", money(g.sum.cost)), el("td", "num", tokens(g.sum.tokens)), el("td", "num dim", tokens(g.sum.output)), el("td", "num dim", g.sum.messages.toLocaleString("en-US")), shareTd);
    return tr;
  }));
  projectsEmpty.textContent = byProject.length ? "" : range === 1 ? "No Claude Code sessions today yet." : `No Claude Code sessions in the last ${range} days.`;
  modelsBody.replaceChildren(...groupBy(rows, (r) => r.model).map((g) => {
    const tr = el("tr");
    tr.append(el("td", "name", g.key), el("td", "num", money(g.sum.cost)), el("td", "num dim", tokens(g.sum.input)), el("td", "num dim", tokens(g.sum.output)), el("td", "num dim", tokens(g.sum.cacheWrite)), el("td", "num dim", tokens(g.sum.cacheRead)));
    return tr;
  }));
  for (const b of document.querySelectorAll<HTMLButtonElement>(".range-btn")) b.classList.toggle("on", Number(b.dataset.days) === range);
}

function draw() {
  const now = new Date();
  intro.classList.toggle("hidden", snap !== null);
  report.classList.toggle("hidden", snap === null);
  headActions.classList.toggle("hidden", snap === null);
  refreshBtn.disabled = readBtn.disabled = busy;
  status.textContent = busy ? "Reading your logs…" : snap ? `Read ${ago(snap.at)}${snap.truncated ? ", cut off at 1 MB" : ""}` : "";
  drawBudget(now);
  if (!snap) return;
  drawTiles(now);
  drawChart(now);
  drawTables(now);
  const missing = unpriced(snap.rows);
  foot.textContent = "Costs are estimates at Anthropic's API list prices, cache writes and reads included. On a Claude plan you don't pay per token, so read them as how much work your agents did. Only Claude Code's logs on this computer are counted, for the last 62 days: what Codex, Grok Build, OpenCode and Antigravity used isn't in these figures."
    + (missing.length ? ` No price is known for ${missing.join(", ")}; it counts as $0.` : "");
}

async function load() {
  [snap, budget] = await Promise.all([readSnapshot(), readBudget()]);
  autoBox.checked = await readAuto();
  draw();
}

async function doRefresh() {
  if (busy) return;
  busy = true;
  problem.textContent = "";
  draw();
  const r = await refresh();
  busy = false;
  if (r.ok) { snap = r.snap; await tellBudget(r.snap, false); }
  else if (r.off) problem.textContent = "Running programs is switched off for Spend meter. Turn on Run programs in Lobby's settings for it, then try again.";
  else if (!r.declined) problem.textContent = r.reason;
  draw();
}

refreshBtn.addEventListener("click", () => void doRefresh());
readBtn.addEventListener("click", () => void doRefresh());
autoBox.addEventListener("change", async () => {
  // Asked straight from the click, as Lobby needs: to read on its own while Spend meter is closed, and to notify when
  // today passes the budget. Either can be refused; the widget still keeps it current while it is on show.
  const asked = autoBox.checked ? window.lobby.permissions.request(["background", "notifications"]).catch(() => false) : Promise.resolve(true);
  await writeAuto(autoBox.checked).catch(() => undefined);
  problem.textContent = (await asked) ? "" : "The widget keeps it current while it is on show. To read on its own and notify you, switch on Run on its own and Show notifications in Lobby's settings.";
});
budgetInput.addEventListener("change", async () => {
  const n = Number(budgetInput.value);
  budget = budgetInput.value.trim() === "" || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100;
  await writeBudget(budget).catch(() => undefined);
  draw();
});
for (const b of document.querySelectorAll<HTMLButtonElement>(".range-btn")) {
  b.addEventListener("click", () => {
    range = Number(b.dataset.days);
    draw();
  });
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void load();
});
// Lobby's wake: here when the page is open, or when Lobby loaded it unseen because neither it nor the widget is.
onWake(async () => {
  if (busy) return;
  busy = true;
  draw();
  await autoRefresh().catch(() => undefined);
  busy = false;
  await load();
});
// The widget may read the logs while the page is open; pick up what it kept.
setInterval(() => {
  if (document.visibilityState === "visible" && !busy) void load();
}, 30_000);
void load();
