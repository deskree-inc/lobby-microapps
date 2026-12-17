// The widget: how many questions wait, and how many are urgent. Medium shows the first in line; large lists the first
// two, each with its options as buttons, so a quick choice is one click from Home. It serves the tools while the page
// is closed, and opens the page on any other click.
import { answerAndLog, inDeskOrder, isOpen, onDeskChange, plural, projectName, Question, readQuestions, remind, serveTools } from "./questions";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools(() => void refresh());

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const widget = $(".widget"), count = $(".count"), sub = $(".sub"), firstProject = $(".first-project"), firstText = $(".first-text"), list = $(".list");

let drawn = "";

function item(q: Question): HTMLLIElement {
  const li = el("li", "item" + (q.urgent ? " urgent" : ""));
  li.append(el("span", "item-project", projectName(q.project) + (q.urgent ? " · urgent" : "")), el("span", "item-text", q.text));
  if (q.options.length) {
    const opts = el("span", "item-options");
    for (const o of q.options.slice(0, 3)) {
      const b = el("button", "item-option", o);
      b.type = "button";
      b.title = `Answer "${o}"`;
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        b.disabled = true;
        answerAndLog(q.id, o).then(refresh, () => { b.disabled = false; });
      });
      opts.append(b);
    }
    li.append(opts);
  }
  return li;
}

async function refresh(): Promise<void> {
  let open: Question[];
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
  firstProject.textContent = first ? projectName(first.project) + (first.urgent ? " · urgent" : "") : "";
  firstText.textContent = first ? first.text : "Agents ask you here without stopping.";
  // (two fit with their options; the rest wait on the page)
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
// Every change, from any frame, is published: redraw at once. Lobby wakes the desk every half hour to remind.
onDeskChange(() => void refresh());
if (typeof window.lobby.onWake === "function") window.lobby.onWake(() => { void remind().then(refresh); });
// (an older Lobby has no events, and a frame can miss one: read again now and then)
setInterval(() => {
  if (document.visibilityState === "visible") void refresh();
}, 10_000);
void refresh();
