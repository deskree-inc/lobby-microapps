// The line from "against" to "for", and the advisers standing on it. Each one is a spring: give it a lean and it walks
// there, its face changing on the way. A person can also pick an adviser up and put them down somewhere else, which
// asks what it would take to get them there; the adviser then walks back, since only they decide where they stand.
import { Face, face } from "./face";
import { clamp, FaceName, lean, Seat, stands, Table } from "./table";

export interface StageView { selected: string | null; thinking: Set<string>; unread: Set<string>; locked: boolean }
export interface Stage {
  draw(t: Table, v: StageView): void;
  /** Where an adviser stands on the page, for the bubble's tail: the middle of the figure, from the line's left end. */
  x(id: string): number;
  onMove: (() => void) | null;
}
interface Person { id: string; el: HTMLButtonElement; face: Face; name: HTMLElement; x: number; y: number; m: number; vx: number; tx: number; ty: number; tm: number; held: boolean; placed: boolean }

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const SLIP = 6;

export function stage(floor: HTMLElement, on: { pick(id: string): void; drop(id: string, lean: number): void }): Stage {
  const trail = floor.querySelector(".trail") as HTMLElement, began = floor.querySelector(".began") as HTMLElement, hint = floor.querySelector(".hint") as HTMLElement;
  let people: Person[] = [], table: Table | null = null, view: StageView | null = null, W = 0, S = 0, raf = 0, last = 0, key = "";

  const toX = (v: number) => S / 2 + ((v + 100) / 200) * (W - S);
  const toLean = (x: number) => clamp(Math.round(((x - S / 2) / (W - S)) * 200 - 100), -100, 100);

  function build(t: Table): void {
    for (const p of people) p.el.remove();
    people = t.seats.map((s) => {
      const el = document.createElement("button"), f = face(s.face as FaceName), name = document.createElement("span"), dots = document.createElement("i");
      el.type = "button";
      el.className = "per";
      name.className = "per-name";
      dots.className = "per-dots";
      dots.append(document.createElement("b"), document.createElement("b"), document.createElement("b"));
      el.append(dots, f.svg, name);
      floor.append(el);
      const p: Person = { id: s.id, el, face: f, name, x: 0, y: 0, m: 0, vx: 0, tx: 0, ty: 0, tm: 0, held: false, placed: false };
      hold(p);
      return p;
    });
  }

  function hold(p: Person): void {
    let from: { x: number; at: number; id: number } | null = null, moved = false;
    p.el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      from = { x: e.clientX, at: p.x, id: e.pointerId };
      moved = false;
    });
    // (on the window: a quick drag's first move is already past the adviser's own edge)
    addEventListener("pointermove", (e) => {
      if (!from || e.pointerId !== from.id || !p.el.isConnected) return;
      const seat = table?.seats.find((s) => s.id === p.id);
      if (!p.held) {
        if (Math.abs(e.clientX - from.x) < SLIP || view?.locked || !seat?.in || seat.base === null) return;
        p.el.setPointerCapture(e.pointerId);
        p.held = moved = true;
        p.el.classList.add("is-held");
        floor.classList.add("is-dragging");
      }
      p.x = p.tx = clamp(from.at + e.clientX - from.x, S / 2, W - S / 2);
      p.m = p.tm = toLean(p.x) / 100;
      hint.textContent = `What would it take to get ${seat!.name} here?`;
      hint.style.left = `${clamp(p.x, 130, W - 130)}px`;
      paint(p);
    });
    const end = (e: PointerEvent, keep: boolean) => {
      if (!from || e.pointerId !== from.id) return;
      if (p.held) {
        const target = toLean(p.x), seat = table?.seats.find((s) => s.id === p.id);
        p.held = false;
        p.el.classList.remove("is-held");
        floor.classList.remove("is-dragging");
        if (p.el.hasPointerCapture(e.pointerId)) p.el.releasePointerCapture(e.pointerId);
        place();
        if (keep && table && seat && Math.abs(target - lean(table, seat)) >= 12) on.drop(p.id, target);
      }
      from = null;
    };
    addEventListener("pointerup", (e) => end(e, true));
    addEventListener("pointercancel", (e) => end(e, false));
    p.el.addEventListener("click", () => {
      if (!moved) on.pick(p.id);
      moved = false;
    });
  }

  /** Where everyone should stand: on their lean, then pushed apart so no face hides another. */
  function place(): void {
    if (!table || !view) return;
    W = floor.clientWidth;
    if (!W) return;
    const narrow = W < 620;
    S = narrow ? 86 : clamp(Math.min(W * 0.18, floor.clientHeight - 100), 104, 190);
    floor.style.setProperty("--w", `${S}px`);
    const gap = narrow ? S * 0.62 : Math.min(S * 0.78, (W - S) / 4), order = people.map((p, i) => {
      const s = table!.seats[i];
      return { p, s, v: s.base === null ? 0 : lean(table!, s), x: 0 };
    });
    for (const { p, s } of order) p.name.textContent = s.name;
    // (room for two names side by side, as far as the line is long enough for all of them)
    const wide = new Map(order.map(({ p }) => [p, p.name.offsetWidth])), room = (a: Person, b: Person) => Math.max(gap, narrow ? 0 : Math.min((wide.get(a)! + wide.get(b)!) / 2 + 6, (W - S) / 4));
    for (const o of order) o.x = o.s.base === null ? toX(-80 + 40 * table.seats.indexOf(o.s)) : toX(o.v);
    order.sort((a, b) => a.x - b.x);
    for (let n = 0; n < 80; n++) {
      for (let j = 1; j < order.length; j++) {
        const d = room(order[j - 1].p, order[j].p) - (order[j].x - order[j - 1].x);
        if (d > 0.01) { order[j].x += d / 2; order[j - 1].x -= d / 2; }
      }
      for (const o of order) o.x = clamp(o.x, S / 2, W - S / 2);
    }
    order.forEach((o, j) => {
      const { p, s, v } = o, thinking = view!.thinking.has(s.id), chosen = view!.selected === s.id;
      if (!p.held) { p.tx = o.x; p.ty = narrow && j % 2 ? -104 : 0; p.tm = s.base === null ? 0 : v / 100; }
      if (!p.placed) { p.placed = true; p.x = p.tx; p.y = p.ty; p.m = p.tm; }
      p.el.style.zIndex = chosen ? "4" : j % 2 ? "2" : "3";
      p.el.classList.toggle("is-out", !s.in);
      p.el.classList.toggle("is-thinking", thinking);
      p.el.classList.toggle("is-unread", view!.unread.has(s.id) && !thinking);
      p.el.classList.toggle("is-waiting", s.base === null && !thinking);
      p.el.setAttribute("aria-pressed", String(chosen));
      p.el.setAttribute("aria-label", `${s.name}, ${!s.in ? "not at the table" : s.base === null ? "has not answered yet" : stands(v)}${thinking ? ", thinking" : ""}`);
      paint(p);
    });
    drawTrail();
    if (calm.matches) for (const p of people) { p.x = p.tx; p.y = p.ty; p.m = p.tm; paint(p); }
    else go();
  }

  function paint(p: Person): void {
    p.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)${p.held ? " translateY(-10px)" : ""}`;
    p.face.mood(p.m);
  }

  /** From where the chosen adviser opened to where they stand now. */
  function drawTrail(): void {
    const s = table?.seats.find((x) => x.id === view?.selected), p = people.find((x) => x.id === s?.id);
    const from = s && s.base !== null ? toX(s.base) : 0, far = !!s && !!p && s.in && s.base !== null && Math.abs(lean(table!, s) - s.base) >= 5;
    trail.hidden = began.hidden = !far;
    if (!far) return;
    trail.style.left = `${Math.min(from, p!.x)}px`;
    trail.style.width = `${Math.abs(p!.x - from)}px`;
    began.style.left = `${from}px`;
    began.classList.toggle("is-left", from > W / 2);
  }

  function go(): void {
    if (raf) return;
    last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      let busy = false;
      for (const p of people) {
        if (p.held) continue;
        const dx = p.tx - p.x, dy = p.ty - p.y, dm = p.tm - p.m;
        if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3 && Math.abs(dm) < 0.004 && Math.abs(p.vx) < 2) {
          if (dx || dy || dm) { p.x = p.tx; p.y = p.ty; p.m = p.tm; p.vx = 0; paint(p); }
          continue;
        }
        busy = true;
        p.vx += (dx * 60 - p.vx * 12) * dt;
        p.x = clamp(p.x + p.vx * dt, S / 2 - 12, W - S / 2 + 12);
        p.y += dy * Math.min(1, dt * 9);
        p.m += dm * Math.min(1, dt * 5);
        paint(p);
      }
      drawTrail();
      api.onMove?.();
      raf = busy ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
  }

  new ResizeObserver(() => { if (floor.clientWidth !== W) for (const p of people) p.placed = false; place(); api.onMove?.(); }).observe(floor);
  const api: Stage = {
    draw(t, v) {
      const now = `${t.id}/${t.seats.length}`;
      table = t;
      view = v;
      if (now !== key) { key = now; build(t); }
      place();
    },
    x: (id) => people.find((p) => p.id === id)?.x ?? 0,
    onMove: null,
  };
  return api;
}
