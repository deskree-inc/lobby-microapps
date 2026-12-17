// The widget: how many handoff notes are open, how many are blockers or next steps, and, on a medium widget, the
// newest one. It serves the tools while the page is closed, and opens the page on a click.
import { newestFirst, onNotesChanged, plural, projectName, readNotes, serveTools } from "./notes";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools(() => void refresh());

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const widget = $(".widget"), count = $(".count"), sub = $(".sub"), latestProject = $(".latest-project"), latestText = $(".latest-text");

async function refresh(): Promise<void> {
  let open;
  try {
    open = (await readNotes()).filter((n) => n.done === undefined);
  } catch (e) {
    count.textContent = "";
    sub.textContent = e instanceof Error ? e.message : "The notes could not be read.";
    return;
  }
  count.textContent = String(open.length);
  const blockers = open.filter((n) => n.kind === "blocker").length, next = open.filter((n) => n.kind === "next").length;
  const projects = new Set(open.map((n) => n.project.toLowerCase())).size;
  sub.classList.toggle("blocked", blockers > 0);
  sub.textContent = open.length === 0 ? "No open notes"
    : blockers > 0 ? plural(blockers, "blocker", "blockers")
    : next > 0 ? plural(next, "next step", "next steps")
    : `open in ${plural(projects, "project", "projects")}`;
  const newest = newestFirst(open)[0];
  latestProject.textContent = newest ? projectName(newest.project) : "";
  latestText.textContent = newest ? newest.text : "Agents leave notes here for the next session.";
}

widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") void window.lobby.openPage();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
// A note the page adds, or a tool call it serves, reaches the widget as an event at once. An older Lobby has no
// events, so there the widget reads again now and then while on show.
if (!onNotesChanged(() => void refresh())) {
  setInterval(() => {
    if (document.visibilityState === "visible") void refresh();
  }, 15_000);
}
void refresh();
