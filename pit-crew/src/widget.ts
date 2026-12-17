// Pit crew's widget: the stopwatch of the session that has waited on the person longest, or how many cars race,
// and today's crew points. It keeps the race book too (Home is open more than the page), but never runs git: Lobby
// would ask in a dialog nobody clicked for. A click opens the page.
import { advance, pitBoard } from "./race";
import { clockFace, dayStats, plural, stopwatch, type Book } from "./rules";

// The tool first, before anything waits, so an agent's call reaches the widget while the page is closed.
document.modelContext.registerTool({ name: "pit_board", execute: (input) => pitBoard(input as { project?: string }) });

const $ = (s: string) => document.querySelector(s) as HTMLElement;
let book: Book | null = null;
let granted = true;

function draw() {
  const face = $(".face"), what = $(".what"), sub = $(".sub");
  const now = Date.now();
  if (!granted || !book) {
    face.textContent = "–"; face.classList.remove("pit");
    what.textContent = granted ? "" : "Click to let it see your sessions";
    sub.textContent = "";
    return;
  }
  const runs = Object.values(book.runs);
  const pitted = runs.filter((r) => r.pit).sort((a, b) => a.pit!.from - b.pit!.from);
  const day = dayStats(book.pits, now);
  face.classList.toggle("pit", pitted.length > 0);
  if (pitted.length) {
    face.textContent = clockFace(now - pitted[0].pit!.from);
    what.textContent = pitted.length > 1 ? `${plural(pitted.length, "car")} in the pit` : `In the pit: ${pitted[0].title}`;
  } else {
    face.textContent = String(runs.length);
    what.textContent = runs.length ? `${runs.length === 1 ? "car" : "cars"} racing, none waits on you` : "The grid is empty";
  }
  $(".cars .n").textContent = String(runs.length - pitted.length);
  $(".points .n").textContent = String(day.points);
  sub.textContent = day.stops ? `${plural(day.stops, "pit stop")} today · best ${stopwatch(day.best!)}` : "No pit stops today";
}

async function onFeed(feed: SessionsFeed, watching: boolean) {
  granted = feed.granted;
  if (granted) book = (await advance(feed.records, watching)).book;   // an empty feed would end every run
  draw();
}
window.lobby.sessions.onChange((feed) => void onFeed(feed, true).catch(() => undefined));
document.body.addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void window.lobby.sessions.read().then((f) => onFeed(f, true)).catch(() => undefined); });
setInterval(draw, 1000);
void window.lobby.sessions.read().then((f) => onFeed(f, false)).catch(() => undefined);
