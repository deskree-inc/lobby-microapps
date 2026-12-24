// The widget: the desk from far away, where the mouse is, and one line. A click opens the page.
import { screens, sentence } from "./desk";

const desk = (window.lobby as Partial<typeof window.lobby>).desk;
const byId = (id: string) => document.getElementById(id)!;
const NS = "http://www.w3.org/2000/svg", W = 64, H = 42;

function draw(s: DeskStatus | undefined): void {
  const mini = byId("mini");
  const say = s === undefined ? "Update Lobby to use One desk." : s.state === "off" ? "Turn on to share your mouse and keyboard." : s.state === "unavailable" ? s.reason : s.computers.length === 0 && !s.main ? "Add your other computers." : sentence(s);
  byId("say").textContent = say;
  byId("widget").setAttribute("aria-label", `One desk. ${say}`);
  const all = s?.state === "ready" ? screens(s) : [];
  const shown = all.length > 1 ? all : [{ at: { x: 0, y: 0 }, os: "mac" as const, lit: s?.state === "ready", mouse: true }, { at: { x: 1, y: 0 }, os: "windows" as const, lit: false, mouse: false }];
  const xs = shown.map((c) => c.at.x), ys = shown.map((c) => c.at.y), left = Math.min(...xs), top = Math.min(...ys);
  mini.setAttribute("viewBox", `-4 -4 ${(Math.max(...xs) - left + 1) * (W + 8)} ${(Math.max(...ys) - top + 1) * (H + 8)}`);
  mini.replaceChildren(...shown.flatMap((c) => {
    const x = (c.at.x - left) * (W + 8), y = (c.at.y - top) * (H + 8);
    const rect = document.createElementNS(NS, "rect");
    for (const [k, v] of Object.entries({ x, y, width: W, height: H, rx: 6 })) rect.setAttribute(k, String(v));
    rect.setAttribute("class", `${c.os}${c.lit ? "" : " dim"}${c.mouse ? " mouse" : ""}`);
    if (!c.mouse) return [rect];
    const arrow = document.createElementNS(NS, "path");
    arrow.setAttribute("d", "M0 0v17l4.300-4 2.800 7 3.300-1.300-2.800-6.900 6-.4Z");
    arrow.setAttribute("transform", `translate(${x + W / 2 - 6} ${y + H / 2 - 9})`);
    return [rect, arrow];
  }));
}

draw(desk ? await desk.status() : undefined);
desk?.onChange(draw);
const open = () => void window.lobby.openPage();
byId("widget").addEventListener("click", open);
byId("widget").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
