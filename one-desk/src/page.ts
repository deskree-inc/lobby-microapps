// The page: the desk as it stands in front of the person. Each computer is a screen on a grid, this one in the middle;
// dragging one moves where the pointer goes. Everything it knows is Lobby's status; it keeps nothing itself.
import { OS, REACH, same, screens, sentence, SIDES, touch, type At, type Ready, type Screen } from "./desk";

const desk = (window.lobby as Partial<typeof window.lobby>).desk;
const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = byId("stage"), holder = byId("screens"), slots = byId("slots"), cursor = byId("cursor"), card = byId("card");
const RATIO = 0.66, WIDEST = 330;

let now: DeskStatus | undefined;
let problem = "";                                              // why the last thing did not work, until the next one does
let selected: string | undefined;
let drag: { id: string; from: At; dx: number; dy: number; moved: boolean; over?: At } | undefined;
let view = { w: 0, h: 0, x: 0, y: 0 };                         // a square's size, and where 0, 0 is on the stage
const ready = (): Ready | undefined => (now?.state === "ready" ? now : undefined);
const spot = (at: At) => ({ x: view.x + at.x * view.w, y: view.y + at.y * view.h });
const put = (el: HTMLElement | SVGElement, x: number, y: number) => { (el as HTMLElement).style.transform = `translate(${x}px, ${y}px)`; };

type Answer = { ok: true } | { ok: false; reason: string };
// Closing Lobby's own dialog is an answer, not a problem.
async function act(work: Promise<Answer> | undefined): Promise<boolean> {
  const answer = await work;
  problem = !answer || answer.ok || answer.reason.startsWith("The person closed") ? "" : answer.reason;
  now = desk && await desk.status();
  draw();
  return answer?.ok === true;
}

function fit(all: readonly Screen[]): void {
  const room = stage.getBoundingClientRect();
  const xs = all.map((c) => c.at.x), ys = all.map((c) => c.at.y);
  const left = Math.min(...xs), top = Math.min(...ys), wide = Math.max(...xs) - left + 1, high = Math.max(...ys) - top + 1;
  // Half a screen of free table each side, so there is somewhere to drag to.
  const spare = ready()?.main ? 0.4 : 1.3;
  const w = Math.min(WIDEST, room.width / (wide + spare), room.height / RATIO / (high + spare * 0.75));
  const h = w * RATIO;
  view = { w, h, x: (room.width - wide * w) / 2 - left * w, y: (room.height - high * h) / 2 - top * h };
}

function screenOf(c: Screen): HTMLElement {
  let el = holder.querySelector<HTMLElement>(`[data-id="${c.id}"]`);
  if (!el) {
    el = document.createElement("div");
    el.dataset.id = c.id;
    el.tabIndex = 0;
    el.setAttribute("role", "group");
    const glass = document.createElement("div"), head = document.createElement("div");
    glass.className = "glass";
    for (const name of ["name", "os"]) head.append(Object.assign(document.createElement("span"), { className: name }));
    glass.append(head, Object.assign(document.createElement("span"), { className: "state" }));
    el.append(glass);
    if (c.id !== "here" && c.id !== "main") {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "more";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 18 18");
      for (const x of [3, 9, 15]) {
        const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        for (const [k, v] of Object.entries({ cx: x, cy: 9, r: 1.8 })) dot.setAttribute(k, String(v));
        svg.append(dot);
      }
      more.append(svg);
      more.addEventListener("pointerdown", (e) => e.stopPropagation());
      more.addEventListener("click", () => openCard(c.id));
      el.append(more);
      el.addEventListener("pointerdown", (e) => pick(e, c.id));
      el.addEventListener("keydown", (e) => nudge(e, c.id));
    }
    holder.append(el);
  }
  el.className = `screen${c.here ? " here" : ""}${c.lit ? "" : " dim"}${c.mouse ? " mouse" : ""}${view.w < 170 ? " small" : ""}${drag?.moved && drag.id === c.id ? " dragged" : ""}`;
  el.dataset.os = c.os;
  el.style.width = `${view.w}px`;
  el.style.height = `${view.h}px`;
  el.style.setProperty("--w", `${view.w}px`);
  el.querySelector(".name")!.textContent = c.name;
  el.querySelector(".os")!.textContent = OS[c.os];
  el.querySelector(".state")!.textContent = c.say;
  el.querySelector(".more")?.setAttribute("aria-label", `Settings for ${c.name}`);
  const movable = c.id !== "here" && c.id !== "main";
  el.setAttribute("aria-label", `${c.name}, ${OS[c.os]}. ${c.say}.${movable ? " Drag it, or press an arrow key, to move it." : ""}`);
  const at = spot(c.at);
  if (!(drag?.moved && drag.id === c.id)) put(el, at.x, at.y);
  return el;
}

function draw(): void {
  const s = ready();
  byId("app").hidden = !s;
  byId("only").hidden = !!s;
  if (!s) { drawOnly(); return; }
  const all = screens(s), empty = !s.main && s.computers.length === 0;
  byId("say").textContent = sentence(s);
  byId("start").hidden = !empty;
  byId("foot").hidden = empty;
  byId("add").hidden = empty || !!s.main || s.computers.length >= 8;
  const share = byId("share");
  share.hidden = empty;
  share.setAttribute("aria-checked", String(s.on));
  byId("shareSay").textContent = s.on ? "Sharing" : "Off";
  byId<HTMLButtonElement>("startAdd").disabled = !s.canBeMain;
  byId("startAddSay").textContent = s.canBeMain ? "Add a computer with a short code." : "Not on this Linux desktop: it uses Wayland. It can follow another computer.";
  byId("clip").setAttribute("aria-checked", String(s.clipboard));
  byId("hint").textContent = s.main || s.computers.length === 0 ? "" : "Drag a screen to where it stands on your desk.";
  byId("hint").hidden = byId("hint").textContent === "";
  byId("home").hidden = !!s.main;
  byId("altKey").textContent = s.here.os === "mac" ? "Option" : "Alt";
  byId("leave").hidden = !s.main;
  byId("leave").textContent = s.main ? `Leave ${s.main.name}` : "";
  drawNotice(s);

  stage.classList.toggle("follows", !!s.main);
  // With nothing to share yet, a second screen shows what goes there.
  const drawn = empty ? [...all, { id: "ghost", name: "", os: "windows", at: { x: 1, y: 0 }, here: false, mouse: false, lit: false, say: "", tone: "away" } satisfies Screen] : all;
  if (!drag?.moved) fit(drawn);
  for (const el of holder.querySelectorAll<HTMLElement>(".screen")) if (!all.some((c) => c.id === el.dataset.id)) el.remove();
  for (const c of all) screenOf(c);
  drawDoors(all);
  drawSlots(empty ? [{ x: 1, y: 0 }] : []);
  const mouse = all.find((c) => c.mouse);
  cursor.style.display = mouse ? "" : "none";
  if (mouse) { const p = spot(mouse.at); put(cursor, p.x + view.w * 0.55, p.y + view.h * 0.48); }
  if (selected !== undefined && !s.computers.some((c) => c.id === selected)) selected = undefined;
  drawCard(s);
}

function drawDoors(all: readonly Screen[]): void {
  holder.querySelectorAll(".door").forEach((d) => d.remove());
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
    if (!a.lit || !b.lit || !touch(a.at, b.at)) continue;
    const beside = a.at.y === b.at.y, corner = spot({ x: Math.max(a.at.x, b.at.x), y: Math.max(a.at.y, b.at.y) });
    const door = Object.assign(document.createElement("div"), { className: "door" });
    door.style.width = beside ? "6px" : `${view.w * 0.4}px`;
    door.style.height = beside ? `${view.h * 0.4}px` : "6px";
    put(door, corner.x + (beside ? -3 : view.w * 0.3), corner.y + (beside ? view.h * 0.3 : -3));
    holder.append(door);
  }
}

function drawSlots(at: readonly At[], over?: At): void {
  slots.replaceChildren(...at.map((a) => {
    const el = Object.assign(document.createElement("div"), { className: `slot${over && same(a, over) ? " over" : ""}` });
    el.style.width = `${view.w}px`;
    el.style.height = `${view.h}px`;
    const p = spot(a);
    put(el, p.x, p.y);
    return el;
  }));
}

function drawNotice(s: Ready): void {
  const go = byId<HTMLButtonElement>("noticeGo");
  const say = (title: string, text: string, button = "", work: () => unknown = () => undefined) => {
    byId("notice").hidden = title === "";
    byId("noticeTitle").textContent = title;
    byId("noticeText").textContent = text;
    go.hidden = button === "";
    go.textContent = button;
    go.onclick = () => void work();
  };
  const again = async () => { await desk!.turn(false); await act(desk!.turn(true)); };
  if (problem !== "") say("That didn't work", problem, "OK", () => { problem = ""; draw(); });
  else if (s.on && s.trouble) say("Sharing stopped", s.trouble, "Try again", again);
  else if (s.on && s.needsAccess && s.here.os === "mac") say("Your Mac needs your permission", "In System Settings, under Accessibility, switch on Lobby. Sharing starts by itself after that.", "Open System Settings", () => act(desk!.openAccess()));
  else if (s.on && s.needsAccess) say("This desktop is asking you", "Allow remote control in its own window, so the other computer can move the mouse here.");
  else say("", "");
}

function drawOnly(): void {
  const go = byId<HTMLButtonElement>("onlyGo");
  const say = (title: string, text: string, button = "", work?: () => unknown) => {
    byId("onlyTitle").textContent = title;
    byId("onlyText").textContent = text;
    go.hidden = button === "";
    go.textContent = button;
    go.onclick = () => void work?.();
  };
  if (!desk) say("Update Lobby to use One desk", "Sharing a mouse and keyboard needs a newer Lobby than this one. Update it here and on your other computers.");
  else if (now?.state === "unavailable") say("Not on this computer", now.reason);
  else say("One mouse and keyboard for all your computers", "Push the pointer off the edge of one screen and it lands on the next, with your keyboard and what you copied. Works between Mac, Windows and Linux. This app never sees what you type.", "Turn it on",
    async () => { await window.lobby.permissions.request(["desk"]); now = await desk.status(); draw(); });
}

// Dragging: the free squares that touch another screen show, and the one under the screen lights up.
function open(id: string): At[] {
  const others = [{ x: 0, y: 0 }, ...ready()!.computers.filter((c) => c.id !== id).map((c) => c.at)];
  const out: At[] = [];
  for (const o of others) for (const d of SIDES) {
    const at = { x: o.x + d.x, y: o.y + d.y };
    if (Math.abs(at.x) <= REACH && Math.abs(at.y) <= REACH && !others.some((t) => same(t, at)) && !out.some((t) => same(t, at))) out.push(at);
  }
  // Onto another computer too: the two trade places.
  return [...out, ...others.slice(1)];
}
function pick(e: PointerEvent, id: string): void {
  if (e.button !== 0) return;
  const c = ready()?.computers.find((o) => o.id === id), el = e.currentTarget as HTMLElement;
  if (!c) return;
  const p = spot(c.at), start = { x: e.clientX, y: e.clientY };
  drag = { id, from: c.at, dx: e.clientX - p.x, dy: e.clientY - p.y, moved: false };
  el.setPointerCapture(e.pointerId);
  const move = (m: PointerEvent) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(m.clientX - start.x, m.clientY - start.y) < 5) return;
    if (!drag.moved) { drag.moved = true; closeCard(); stage.classList.add("dragging"); el.classList.add("dragged"); }
    const x = m.clientX - drag.dx, y = m.clientY - drag.dy, free = open(id);
    put(el, x, y);
    const far = (a: At) => { const q = spot(a); return Math.hypot(q.x - x, q.y - y); };
    drag.over = free.reduce((best, a) => (far(a) < far(best) ? a : best));
    drawSlots(free, drag.over);
  };
  const end = async (cancelled: boolean) => {
    el.removeEventListener("pointermove", move);
    const was = drag;
    drag = undefined;
    stage.classList.remove("dragging");
    if (!was?.moved || cancelled || !was.over || same(was.over, was.from)) { draw(); return; }
    await act(desk!.place(id, was.over));
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", () => void end(false), { once: true });
  el.addEventListener("pointercancel", () => void end(true), { once: true });
}
const ARROWS: Record<string, At> = { ArrowRight: { x: 1, y: 0 }, ArrowLeft: { x: -1, y: 0 }, ArrowDown: { x: 0, y: 1 }, ArrowUp: { x: 0, y: -1 } };
function nudge(e: KeyboardEvent, id: string): void {
  const step = ARROWS[e.key], c = ready()?.computers.find((o) => o.id === id);
  if (!step || !c || e.target !== e.currentTarget) return;
  e.preventDefault();
  let at = { x: c.at.x + step.x, y: c.at.y + step.y };
  if (same(at, { x: 0, y: 0 })) at = { x: at.x + step.x, y: at.y + step.y };   // over this computer, to its other side
  void act(desk!.place(id, at));
}

function openCard(id: string): void {
  selected = selected === id ? undefined : id;
  draw();
  if (selected) byId("swap").focus({ preventScroll: true });
}
function closeCard(): void { selected = undefined; card.hidden = true; }
function drawCard(s: Ready): void {
  const c = s.computers.find((o) => o.id === selected);
  card.hidden = !c;
  if (!c) return;
  const shown = screens(s).find((o) => o.id === c.id)!;
  byId("cardName").textContent = c.name;
  byId("cardSay").textContent = `${OS[c.os]}. ${shown.say}.`;
  byId("swap").setAttribute("aria-checked", String(c.swap));
  const cmd = s.here.os === "mac" || c.os === "mac" ? "⌘" : s.here.os === "windows" ? "the Windows key" : "the Super key";
  byId("swapSay").textContent = `Swap ${cmd} and Ctrl`;
  byId("swapWhy").textContent = s.here.os === "mac" && c.os !== "mac" ? `On: ⌘C copies on ${c.name}, as it does here.` : c.os === "mac" && s.here.os !== "mac" ? `On: Ctrl+C copies on ${c.name}, as it does here.` : "For keyboards made for another system.";
  const room = stage.getBoundingClientRect(), p = spot(c.at), size = card.getBoundingClientRect();
  // Beside its screen, outside the others where there is room.
  const right = room.left + p.x + view.w + 4, left = room.left + p.x - size.width - 4;
  const x = (c.at.x >= 0 && right + size.width < innerWidth - 12) || left < 12 ? right : left;
  const beside = c.at.x === 0 || x === right || c.at.x < 0;
  put(card, Math.max(12, Math.min(innerWidth - size.width - 12, beside ? x : room.left + p.x + view.w - size.width)),
    Math.max(12, Math.min(innerHeight - size.height - 12, room.top + p.y + (beside ? 6 : view.h + 4))));
}

byId("add").onclick = byId("startAdd").onclick = () => void act(desk!.add());
byId("startJoin").onclick = () => void act(desk!.join());
byId("share").onclick = () => void act(desk!.turn(!ready()!.on));
byId("clip").onclick = () => void act(desk!.setClipboard(!ready()!.clipboard));
byId("leave").onclick = () => void act(desk!.leave());
byId("swap").onclick = () => { const c = ready()?.computers.find((o) => o.id === selected); if (c) void act(desk!.change(c.id, { swap: !c.swap })); };
byId("remove").onclick = () => { if (selected) void act(desk!.remove(selected)); };
byId("cardOk").onclick = () => { closeCard(); };
addEventListener("keydown", (e) => { if (e.key === "Escape") closeCard(); });
addEventListener("pointerdown", (e) => { if (!card.hidden && !card.contains(e.target as Node) && !(e.target as Element).closest(".more")) closeCard(); });

now = desk && await desk.status();
desk?.onChange((s) => { now = s; draw(); });
draw();
new ResizeObserver(() => { if (!drag) draw(); }).observe(stage);
