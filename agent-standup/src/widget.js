// The widget: how many agent sessions ran today, and how many are waiting, running, idle and finished. Clicking it
// opens the page. It also serves the tool `today` while the page is closed.
import { STATUS_LABEL, countByStatus, readStandup, standupText, todays } from "./standup.js";

// The tool comes first, before anything waits, so an unseen load registers it in time.
document.modelContext.registerTool({ name: "today", execute: async () => ({ text: await todayText() }) });
async function todayText() {
  const { granted, groups, summaries } = await readStandup(window.lobby);
  return granted ? standupText(groups, summaries) : "Agent standup cannot see your agent sessions: its sessions permission is off.";
}

const lobby = window.lobby;
const total = document.querySelector(".total");
const unit = document.querySelector(".unit");
const rows = document.querySelector(".rows");
const allow = document.querySelector(".allow");

function show(feed) {
  if (!feed.granted) {
    document.body.classList.add("off");
    total.textContent = "";
    unit.textContent = "Can't see your sessions";
    rows.replaceChildren();
    return;
  }
  document.body.classList.remove("off");
  const today = todays(feed.records);
  const counts = countByStatus(today);
  total.textContent = String(today.length);
  unit.textContent = today.length === 1 ? "session today" : "sessions today";
  // Finished and stale share a row: both have stopped.
  const shown = [["waiting", counts.waiting], ["running", counts.running], ["idle", counts.idle], ["finished", counts.finished + counts.stale]];
  rows.replaceChildren(...shown.map(([status, n]) => {
    const row = document.createElement("li");
    row.className = `row ${status}${n === 0 ? " none" : ""}`;
    const dot = document.createElement("span");
    dot.className = "dot";
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = STATUS_LABEL[status];
    const count = document.createElement("span");
    count.className = "n";
    count.textContent = String(n);
    row.append(dot, count, label);
    return row;
  }));
}

async function refresh() {
  show(await lobby.sessions.read().catch(() => ({ granted: false, records: [] })));
}

document.querySelector(".widget").addEventListener("click", (e) => {
  if (e.target === allow) return;
  lobby.openPage().catch(() => undefined);
});
allow.addEventListener("click", async () => {
  await lobby.permissions.request(["sessions"]).catch(() => false);
  refresh();
});
lobby.sessions.onChange(show);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
// A new day starts at midnight with nothing counted; look again each minute so the widget turns over.
setInterval(refresh, 60_000);
refresh();
