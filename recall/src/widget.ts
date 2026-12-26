// The widget: how many questions wait today, over a small picture of when the rest come back. A click opens the page.
import { addDays, dayOf, isDue, readDay, readSets, spread, waiting } from "./sets";
import { serveTools } from "./tools";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools(() => void refresh());

const $ = (id: string) => document.getElementById(id)!;
async function refresh(): Promise<void> {
  try {
    const sets = await readSets(), today = dayOf(new Date()), n = waiting(sets, today, await readDay()).length;
    const all = sets.flatMap((s) => s.qs), tomorrow = all.filter((q) => isDue(q, addDays(today, 1))).length;
    $("count").textContent = all.length ? (n ? String(n) : "Done") : "Recall";
    $("text").textContent = !all.length ? "Get quizzed on your own notes" : n ? `${n === 1 ? "question" : "questions"} today` : tomorrow ? `${tomorrow} back tomorrow` : "for today";
    $("open").classList.toggle("idle", n === 0);
    const by = spread(all), most = Math.max(1, ...by);
    $("bars").replaceChildren(...by.map((v) => { const i = document.createElement("i"); i.style.height = `${v ? Math.max(8, Math.round((v / most) * 100)) : 0}%`; return i; }));
    $("bars").hidden = !all.length;
  } catch (e) {
    $("count").textContent = "Recall";
    $("text").textContent = e instanceof Error ? e.message : "Your questions could not be read.";
  }
}
$("open").addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void refresh(); });
// (a new day starts with the widget still on show)
setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 60_000);
void refresh();
