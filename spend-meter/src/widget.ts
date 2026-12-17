// The widget: today's estimated cost and tokens, the budget bar when there is a budget, and on a medium widget a bar
// per day for the last 7 days. With "Keep it current" on, it reads the logs again when the last read is old. A click
// opens the page.
import { ago, between, dayOf, lastDays, money, readAuto, readBudget, readSnapshot, refresh, serveTools, STALE_AFTER, sum, tokens, writeAuto } from "./spend";

// The tool first, before anything waits, so an agent's call reaches the widget while the page is closed.
serveTools();

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const widget = $(".widget"), cost = $(".cost"), sub = $(".sub"), budgetBar = $(".budget"), budgetFill = $(".budget-fill");
const weekTitle = $(".week-title"), bars = $(".bars");
let busy = false;

async function draw() {
  const [snap, budget] = await Promise.all([readSnapshot(), readBudget()]);
  const now = new Date(), today = dayOf(now);
  if (!snap) {
    cost.textContent = "–";
    sub.textContent = busy ? "Reading…" : "Click to read usage";
    budgetBar.classList.remove("on");
    weekTitle.textContent = "Last 7 days";
    bars.replaceChildren();
    return;
  }
  const t = sum(between(snap.rows, today, today));
  const share = budget ? t.cost / budget : 0;
  cost.textContent = money(t.cost);
  cost.classList.toggle("over", share > 1);
  sub.textContent = busy ? "Reading…" : budget ? `${tokens(t.tokens)} · of ${money(budget)}` : `${tokens(t.tokens)} tokens · ${ago(snap.at)}`;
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
    b.style.height = `${(costs[i] / top) * 100}%`;
    b.title = `${d}: ${money(costs[i])}`;
    return b;
  }));
}

// Reads the logs again when "Keep it current" is on and the last read is old. Without it, only the page reads them,
// so the widget never brings up Lobby's dialog by itself.
async function tick() {
  await draw().catch(() => undefined);
  if (busy || !(await readAuto())) return;
  const snap = await readSnapshot();
  if (snap && Date.now() - snap.at < STALE_AFTER) return;
  busy = true;
  await draw().catch(() => undefined);
  const r = await refresh().catch(() => undefined);
  busy = false;
  // The person said Don't run: stop asking until they turn it on again in the page.
  if (r && !r.ok && r.declined) await writeAuto(false).catch(() => undefined);
  await draw().catch(() => undefined);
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
}, 60_000);
void tick();
