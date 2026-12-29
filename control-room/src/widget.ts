// The widget: a seat for each session at work, how many need the person, and, on a medium widget, which ones and for
// what. A click opens the room.
import { atDesks, counts, LIVE, plural, sessionName, shown } from "./sessions";

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const widget = $(".widget"), seats = $(".seats"), count = $(".count"), sub = $(".sub"), waiting = $(".waiting");

function render(feed: SessionsFeed): void {
  seats.replaceChildren();
  waiting.replaceChildren();
  count.classList.remove("need");
  if (!feed.granted) {
    count.textContent = "";
    sub.textContent = "Open to let it see your sessions";
    return;
  }
  const records = atDesks(feed.records);
  const live = shown(records, false);
  for (const s of live.slice(0, 40)) {
    const seat = document.createElement("span");
    seat.className = "seat";
    seat.dataset.status = s.status;
    seats.append(seat);
  }
  const c = counts(records);
  if (c.waiting > 0) {
    count.textContent = String(c.waiting);
    count.classList.add("need");
    sub.textContent = c.waiting === 1 ? "needs you" : "need you";
  } else {
    count.textContent = String(c.running);
    sub.textContent = live.length === 0 ? "Nobody at a desk" : c.running === 1 ? "at work" : `at work · ${c.idle} idle`;
  }
  const need = live.filter((s) => s.status === "waiting");
  if (need.length === 0) {
    const li = document.createElement("li");
    li.className = "w-none";
    li.textContent = live.length === 0 ? "The room is empty." : `Nobody is waiting on you. ${plural(live.filter((s) => LIVE.includes(s.status)).length, "session", "sessions")} in the room.`;
    waiting.append(li);
  }
  for (const s of need.slice(0, 4)) {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.className = "w-name";
    name.textContent = sessionName(s);
    const tool = document.createElement("span");
    tool.className = "w-tool";
    tool.textContent = s.waitingTool ? `waiting on ${s.waitingTool}` : "waiting";
    li.append(name, tool);
    waiting.append(li);
  }
}

async function read(): Promise<void> {
  try {
    render(await window.lobby.sessions.read());
  } catch {
    render({ granted: false, records: [], harnesses: [] });
  }
}

widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") void window.lobby.openPage();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void read();
});
window.lobby.sessions.onChange(render);
void read();
