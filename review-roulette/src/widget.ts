// The widget: today's score, the streak and the disagreements, and, on a medium widget, the last call. It never runs
// git or the agent; it serves the tool while the page is closed, and opens the page on a click.
import { CALL_NAME, disagreed, fileName, plural, readCalls, serveTools, stats } from "./game";

// The tool comes first, so it is registered before anything waits (as `lobby check --tools` needs).
serveTools();

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const widget = $(".widget"), count = $(".count"), sub = $(".sub"), lastFile = $(".last-file"), lastText = $(".last-text");

async function refresh(): Promise<void> {
  let calls;
  try {
    calls = await readCalls();
  } catch {
    count.textContent = "";
    sub.textContent = "Its saved calls could not be read.";
    return;
  }
  const s = stats(calls);
  count.textContent = String(s.score);
  sub.classList.toggle("split", s.disputes > 0);
  sub.textContent = !s.rounds ? "Deal a hunk" : s.disputes ? `${plural(s.disputes, "disagreement")} today` : s.streak > 1 ? `${s.streak} in a row` : `${plural(s.rounds, "call")} today`;
  const last = calls[0];
  lastFile.textContent = last ? fileName(last.path) : "";
  lastText.textContent = !last ? "Call your agents' hunks ship it or needs work, against the clock."
    : `You: ${last.you ? CALL_NAME[last.you] : "time ran out"}. Agent: ${last.agent ? CALL_NAME[last.agent.call] : "no verdict"}.${disagreed(last) && last.agent?.why ? ` ${last.agent.why}` : ""}`;
}

widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") void window.lobby.openPage();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 20_000);
void refresh();
