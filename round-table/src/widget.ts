// The widget: the decision, the five on their line, and the count. It serves the tools while the page is closed, and
// opens the page on a click.
import { Face, face } from "./face";
import { readCurrent, readOffer } from "./store";
import { clamp, FACES, FaceName, lean, verdict } from "./table";
import { serveTools } from "./tools";

serveTools({ changed: () => void refresh() });

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const widget = $(".widget"), line = $(".line");
let faces: Face[] = [];

async function refresh(): Promise<void> {
  try {
    const [t, offer] = await Promise.all([readCurrent(), readOffer()]);
    $(".q").textContent = t?.question ?? "What are you deciding?";
    $(".sum").textContent = offer ? "New draft from your agent" : !t ? "Ask five advisers" : t.decided ? { yes: "Decided: go ahead", no: "Decided: don't", wait: "Decided: not yet" }[t.decided.choice] : verdict(t) || "Not asked yet";
    // (with nothing to decide yet, the five wait spread along the line)
    const seats = t ? t.seats.map((s) => ({ face: s.face as FaceName, in: s.in, v: s.base === null ? 0 : lean(t, s) })) : FACES.map((f, i) => ({ face: f, in: true, v: i * 50 - 100 }));
    if (faces.length !== seats.length) {
      faces = seats.map((s) => face(s.face));
      line.replaceChildren(...faces.map((f) => f.svg));
    }
    const W = line.clientWidth, wide = W > 200, w = wide ? 58 : 40, gap = Math.min(w * 0.72, (W - w) / 4);
    line.style.setProperty("--w", `${w}px`);
    const order = seats.map((s, i) => ({ s, f: faces[i], v: s.v, x: 0 }));
    for (const o of order) o.x = w / 2 + ((o.v + 100) / 200) * (W - w);
    order.sort((a, b) => a.x - b.x);
    for (let n = 0; n < 60; n++) {
      for (let j = 1; j < order.length; j++) {
        const d = gap - (order[j].x - order[j - 1].x);
        if (d > 0.01) { order[j].x += d / 2; order[j - 1].x -= d / 2; }
      }
      for (const o of order) o.x = clamp(o.x, w / 2, W - w / 2);
    }
    for (const o of order) {
      o.f.mood(t ? o.v / 100 : 0.3);
      o.f.svg.style.left = `${o.x}px`;
      o.f.svg.style.opacity = o.s.in ? "1" : "0.3";
    }
  } catch (e) {
    $(".sum").textContent = e instanceof Error ? e.message : "The table could not be read.";
  }
}

widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") void window.lobby.openPage(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void refresh(); });
setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 15_000);
new ResizeObserver(() => void refresh()).observe(line);
void refresh();
