// The widget: how many playbooks there are and the last one run, and, on a medium widget, the ones run lately. It
// serves the tools while the page is closed, and opens the page on a click.
import { ago, byName, readPlaybooks, readRuns, serveTools } from "./playbooks";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools(() => void refresh());

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const widget = $(".widget"), count = $(".count"), sub = $(".sub"), recent = $(".recent");

async function refresh(): Promise<void> {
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
  // (run lately first, then by name)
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
}, 15_000);
void refresh();
