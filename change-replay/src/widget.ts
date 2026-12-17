// Change replay's widget: how many sessions ran while the person was away from the page, and how many commits they
// made as last read. It never runs git itself (Lobby would ask in a dialog nobody clicked for). A click opens the page.
import { ago, changesOf, live, noteSeen, plural, readReads, readViewed, sinceAway, spans, title, whatChanged } from "./replay";

// The tool first, before anything waits, so an agent's call reaches the widget while the page is closed.
document.modelContext.registerTool({ name: "what_changed", execute: (input) => whatChanged(input as { folder?: string; hours?: number }) });

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const sessionsEl = $(".sessions"), commitsEl = $(".commits"), sub = $(".sub");
let records: SessionRecord[] = [];
let granted = true;

async function draw(watching: boolean) {
  const seen = granted ? await noteSeen(records, watching) : {};
  const [reads, since] = await Promise.all([readReads(), readViewed()]);
  const list = spans(records, seen);
  const awayList = sinceAway(list, since);
  const read = awayList.filter((s) => changesOf(s, reads).read);
  const commits = read.reduce((n, s) => n + changesOf(s, reads).commits.length, 0);
  (sessionsEl.querySelector(".n") as HTMLElement).textContent = granted ? String(awayList.length) : "–";
  (commitsEl.querySelector(".n") as HTMLElement).textContent = awayList.length && read.length ? String(commits) : "–";
  sessionsEl.classList.toggle("alert", awayList.length > 0);
  const running = list.filter((s) => live(s.rec)).length;
  sub.textContent = !granted ? "Click to allow sessions"
    : running ? `${plural(running, "session")} running now`
    : list[0] ? `Last: ${title(list[0].rec)} · ${ago(list[0].rec.lastEventAt)}`
    : "No sessions this week";
}

async function start() {
  const feed = await window.lobby.sessions.read().catch(() => ({ granted: false, records: [] as SessionRecord[] }));
  granted = feed.granted;
  records = feed.records;
  await draw(false).catch(() => undefined);
}
window.lobby.sessions.onChange((feed) => {
  granted = feed.granted;
  records = feed.records;
  void draw(true).catch(() => undefined);
});
document.body.addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void draw(true).catch(() => undefined); });
setInterval(() => void draw(true).catch(() => undefined), 60_000);
void start();
