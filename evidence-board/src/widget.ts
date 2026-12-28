// The widget: the board the person opened last, seen from far away, and how many disagreements are left on it. It
// serves the tools while the page is closed, and opens the page on a click.
import { currentId, factOf, loadBoard, openClashes, type Board } from "./board";
import { CARD_W } from "./layout";
import { roughHeight, serveTools } from "./tools";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools({ after: () => refresh() });

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const widget = $(".widget"), mini = document.querySelector(".mini") as SVGSVGElement;

function shape(name: "rect" | "line", attrs: Record<string, number>, cls = ""): SVGElement {
  const e = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (cls) e.setAttribute("class", cls);
  return e;
}
function draw(b: Board): void {
  const h = roughHeight(b), open = openClashes(b), n = open.length;
  if (b.facts.length) {
    const x0 = Math.min(...b.facts.map((f) => f.x)), y0 = Math.min(...b.facts.map((f) => f.y));
    const x1 = Math.max(...b.facts.map((f) => f.x)) + CARD_W, y1 = Math.max(...b.facts.map((f) => f.y + h(f.id)));
    mini.setAttribute("viewBox", `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
  }
  const string = (red: boolean) => b.links.filter((l) => open.includes(l) === red).flatMap((l) => {
    const p = factOf(b, l.a), q = factOf(b, l.b);
    return p && q ? [shape("line", { x1: p.x + CARD_W / 2, y1: p.y + 12, x2: q.x + CARD_W / 2, y2: q.y + 12 }, red ? "red" : "")] : [];
  });
  mini.replaceChildren(...string(false), ...b.facts.map((f) => shape("rect", { x: f.x, y: f.y, width: CARD_W, height: h(f.id), rx: 6 })), ...string(true));
  $(".title").textContent = b.title;
  $(".open").textContent = n ? `${n} to settle` : `${b.facts.length} fact${b.facts.length === 1 ? "" : "s"}`;
  $(".open").classList.toggle("red", n > 0);
  widget.setAttribute("aria-label", `Evidence board: ${b.title}. ${n} disagreements to settle.`);
}
async function refresh(): Promise<void> {
  try {
    const id = await currentId();
    const b = id ? await loadBoard(id) : undefined;
    if (b) return draw(b);
    mini.replaceChildren();
    $(".title").textContent = "Evidence board";
    $(".open").textContent = "Pin your documents";
    $(".open").classList.remove("red");
    widget.setAttribute("aria-label", "Evidence board: pin your documents");
  } catch (e) {
    mini.replaceChildren();
    $(".title").textContent = "";
    $(".open").textContent = e instanceof Error ? e.message : "Your boards could not be read.";
  }
}

widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") void window.lobby.openPage(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void refresh(); });
setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 15_000);
void refresh();
