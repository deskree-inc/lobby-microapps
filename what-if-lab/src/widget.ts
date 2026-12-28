// The widget: the decision last opened, its futures and its odds. A click opens the page.
import { Chart, rangeOf } from "./chart";
import { futures, goalWords, odds } from "./model";
import * as store from "./store";

store.serveTools("tools-widget");
const box = document.querySelector<HTMLElement>(".widget")!, title = document.querySelector(".title")!, number = document.querySelector(".odds b")!, says = document.querySelector(".odds span")!;
const chart = new Chart(document.querySelector<HTMLCanvasElement>(".chart")!, true);
let shown = "";

async function draw(): Promise<void> {
  const [all, last] = await Promise.all([store.readAll(), store.lastOpened()]);
  const d = all.find((x) => x.id === last) ?? all[0];
  if (!d) { title.textContent = "What are you deciding?"; number.textContent = ""; says.textContent = "See hundreds of ways it could go."; box.setAttribute("aria-label", "Open What-if lab"); return; }
  const fs = futures(d.model, d.now), n = odds(d.model, d.now.goal, fs);
  title.textContent = d.model.question;
  number.textContent = String(n);
  says.textContent = innerWidth > 250 ? `in 100${goalWords(d.model, d.now.goal)}` : "in 100";
  box.setAttribute("aria-label", `${d.model.question} ${n} in 100 futures${goalWords(d.model, d.now.goal)}. Open What-if lab`);
  chart.set(d.model, d.now.goal, fs, rangeOf(fs, d.now.goal), shown === d.id ? "move" : "grow");
  shown = d.id;
}
const redraw = () => void draw().catch((e) => { says.textContent = e instanceof Error ? e.message : String(e); });
store.onChanged(redraw);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") redraw(); });
box.addEventListener("click", () => void window.lobby.openPage());
box.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void window.lobby.openPage(); } });
redraw();
