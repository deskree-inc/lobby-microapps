// The wall: cards you drag, string between them, and the view you pan and zoom. It draws a board and says what the
// person did; the page decides what that means and saves it.
import { CARD_W } from "./layout";
import { distrusted, dayShort, factOf, sourceLine, type Board, type Fact, type Link } from "./board";

const SVG = "http://www.w3.org/2000/svg";
export const PINS = 8;
export type Look = { day: string | null; lit: ReadonlySet<string> | null };
type Hooks = {
  open(f: Fact): void;                    // a card was clicked
  string(l: Link): void;                  // a string or its label was clicked
  connect(a: string, b: string): void;    // a string was pulled from one card to another
  grab(): void;                           // before a card moves
  moved(): void;                          // after a card moved
};
type P = [number, number];
type Spot = [x: number, y: number, w: number];
type Drag = { kind: "card" | "pull"; f: Fact; el: HTMLElement; from: P; at: P; moved: boolean } | { kind: "pan"; from: P; cam: P };

const svg = <K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Wall {
  #board: Board | undefined;
  #look: Look = { day: null, lit: null };
  #cards = new Map<string, HTMLElement>();
  #tall = new Map<string, number>();
  #cam = { x: 0, y: 0, z: 1 };
  #drag: Drag | undefined;
  #world = document.createElement("div");
  #under = svg("svg", { class: "strings", "aria-hidden": "true" });
  #over = svg("svg", { class: "tags" });
  #size: P = [0, 0];
  /** The person moved the view, so the wall stops framing the cards for them. */
  steered = false;
  /** Something is written across the top of the wall, so the cards keep clear of it. */
  busy = false;

  constructor(private readonly root: HTMLElement, private readonly on: Hooks) {
    this.#world.className = "world";
    this.#world.append(this.#under, this.#over);
    root.append(this.#world);
    root.addEventListener("pointerdown", (e) => this.#down(e));
    root.addEventListener("pointermove", (e) => this.#move(e));
    root.addEventListener("pointerup", (e) => this.#up(e));
    root.addEventListener("pointercancel", () => this.#cancel());
    root.addEventListener("keydown", (e) => this.#key(e));
    root.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.steered = true;
      if (e.ctrlKey || e.metaKey) this.#zoomAt(Math.exp(-e.deltaY * 0.01), this.#local(e));
      else { this.#cam.x -= e.deltaX; this.#cam.y -= e.deltaY; this.#place(); }
    }, { passive: false });
    new ResizeObserver(() => {
      const size: P = [root.clientWidth, root.clientHeight];
      if (size[0] === this.#size[0] && size[1] === this.#size[1]) return;
      this.#size = size;
      if (!this.steered) this.fit(false);
    }).observe(root);
  }

  get aspect(): number { return clamp(this.root.clientWidth / Math.max(1, this.root.clientHeight), 0.8, 2.6); }
  height = (id: string): number => this.#tall.get(id) ?? 120;
  centre(): P { return [(this.root.clientWidth / 2 - this.#cam.x) / this.#cam.z - CARD_W / 2, (this.root.clientHeight / 2 - this.#cam.y) / this.#cam.z - 60]; }

  show(board: Board, look: Look): void {
    if (this.#board && this.#board.id !== board.id) { for (const c of this.#cards.values()) c.remove(); this.#cards.clear(); this.#tall.clear(); }
    this.#board = board;
    this.#look = look;
    const keep = new Set(board.facts.map((f) => f.id)), lost = distrusted(board);
    for (const [id, c] of this.#cards) if (!keep.has(id)) { c.remove(); this.#cards.delete(id); this.#tall.delete(id); }
    board.facts.forEach((f) => {
      const old = this.#cards.get(f.id), c = old ?? this.#make(f);
      this.#fill(c, f);
      c.classList.toggle("lost", lost.has(f.id));
      c.classList.toggle("dim", look.lit !== null && !look.lit.has(f.id));
      c.classList.toggle("lit", look.lit !== null && look.lit.has(f.id));
      c.classList.toggle("later", !this.#seen(f));
      c.inert = !this.#seen(f);
      if (!old) { this.#cards.set(f.id, c); this.#world.insertBefore(c, this.#over); }
      this.#tall.set(f.id, c.offsetHeight);
      this.#hang(c, f);
    });
    this.#strings();
  }

  focus(id: string): void { this.#cards.get(id)?.focus(); }

  /** Frames every card. Close up it stops at a size that is comfortable to read. */
  fit(smooth = true): void {
    const b = this.#board, w = this.root.clientWidth, h = this.root.clientHeight;
    if (!b || !w || !h) return;
    this.steered = false;
    const [l, t, r, d] = this.#bounds(b);
    // The buttons in the corner keep a strip of the wall to themselves.
    const foot = 40, head = this.busy ? 44 : 0, z = clamp(Math.min((w - 72) / (r - l), (h - foot - head - 64) / (d - t)), 0.2, 1.15);
    this.#cam = { z, x: (w - (r - l) * z) / 2 - l * z, y: head + (h - foot - head - (d - t) * z) / 2 - t * z };
    this.#place(smooth);
    this.#strings();
  }
  zoom(by: number): void {
    this.steered = true;
    this.#zoomAt(by, [this.root.clientWidth / 2, this.root.clientHeight / 2], true);
  }

  #bounds(b: Board): [number, number, number, number] {
    if (!b.facts.length) return [0, 0, 600, 360];
    return [Math.min(...b.facts.map((f) => f.x)), Math.min(...b.facts.map((f) => f.y)), Math.max(...b.facts.map((f) => f.x)) + CARD_W, Math.max(...b.facts.map((f) => f.y + this.height(f.id)))];
  }
  #zoomAt(by: number, [px, py]: P, smooth = false): void {
    const z = clamp(this.#cam.z * by, 0.2, 2.5), k = z / this.#cam.z;
    this.#cam = { z, x: px - (px - this.#cam.x) * k, y: py - (py - this.#cam.y) * k };
    this.#place(smooth);
  }
  #place(smooth = false): void {
    this.#world.classList.toggle("glide", smooth);
    this.#world.style.transform = `translate(${this.#cam.x}px, ${this.#cam.y}px) scale(${this.#cam.z})`;
    // Labels and pins keep a readable size when the wall is seen from far away.
    this.#world.style.setProperty("--far", String(this.#far()));
  }

  #far(): number { return clamp(0.9 / this.#cam.z, 1, 1.6); }
  #seen(f: Fact): boolean { return this.#look.day === null || !f.date || f.date <= this.#look.day; }
  #hang(c: HTMLElement, f: Fact): void { c.style.left = `${f.x}px`; c.style.top = `${f.y}px`; }

  #make(f: Fact): HTMLElement {
    const c = document.createElement("div");
    // It is hung in its place before it is first painted, not slid there from the corner.
    c.className = "fact fresh";
    setTimeout(() => c.classList.remove("fresh"), 80);
    c.dataset["id"] = f.id;
    c.tabIndex = 0;
    c.setAttribute("role", "button");
    const n = Number(f.id.replace(/\D/g, "")) || 0;
    c.style.setProperty("--tilt", `${(((n * 37) % 5) - 2) * 0.7}deg`);
    const q = document.createElement("q"), from = document.createElement("small"), pull = document.createElement("span");
    pull.className = "pull";
    pull.title = "Drag to another card to connect them";
    const arrow = svg("svg", { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": "true" });
    arrow.append(svg("path", { d: "M3 13 13 3M6 3h7v7" }));
    pull.append(arrow);
    c.append(q, from, pull);
    return c;
  }
  #fill(c: HTMLElement, f: Fact): void {
    const b = this.#board!, from = sourceLine(b, f), n = b.docs.findIndex((d) => d.id === f.doc);
    c.dataset["pin"] = n < 0 ? "note" : String(n % PINS);
    c.classList.toggle("note", !f.doc && !f.source);
    c.classList.toggle("missing", f.check === "missing");
    c.querySelector("q")!.textContent = f.quote;
    c.querySelector("small")!.textContent = [from, f.date ? dayShort(f.date) : ""].filter(Boolean).join(" · ") + (f.check === "missing" ? ". Not found word for word" : "");
    c.setAttribute("aria-label", `${f.quote}. ${from}`);
  }

  // ---- string ------------------------------------------------------------------------------------------------------

  #pin(f: Fact): P { return [f.x + CARD_W / 2, f.y + 13]; }

  #strings(loose?: [P, P]): void {
    const b = this.#board!, { lit } = this.#look, lines: SVGElement[] = [], tags: SVGElement[] = [], put: Spot[] = [];
    const near = (l: Link) => (lit !== null && lit.has(l.a) && lit.has(l.b) ? 0 : l.kind === "clash" ? 1 : 2);
    // The labels being read choose their places first.
    for (const l of [...b.links].sort((x, y) => near(x) - near(y))) {
      const a = factOf(b, l.a), z = factOf(b, l.b);
      if (!a || !z || !this.#seen(a) || !this.#seen(z)) continue;
      const p = this.#pin(a), q = this.#pin(z), long = Math.hypot(p[0] - q[0], p[1] - q[1]);
      const m: P = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + Math.min(44, long * 0.1)];
      const on = (t: number): P => [0, 1].map((i) => (1 - t) ** 2 * p[i]! + 2 * t * (1 - t) * m[i]! + t * t * q[i]!) as P;
      const red = l.kind === "clash" && !l.trust, off = lit !== null && !(lit.has(l.a) && lit.has(l.b));
      const d = `M${p}Q${m} ${q}`, say = l.kind === "clash" ? (red ? "They disagree" : l.trust === "both" ? "Both true" : "Settled") : l.text;
      const line = svg("path", { d, class: `string${red ? " red" : ""}${l.kind === "clash" && l.trust ? " done" : ""}${l.doubt ? " doubt" : ""}${off ? " off" : ""}` });
      lines.push(line);
      const hit = svg("path", { d, class: "hit" });
      hit.dataset["link"] = l.id;
      lines.push(hit);
      // A plain string says what it means while the pointer or a question is on it; a disagreement always does.
      if (l.kind === "link" && !say) continue;
      const w = Math.min(230, say.length * 7.6 + 28);
      const { at: [x, y], hidden } = this.#clear(b, on, w, put);
      const shy = l.kind === "link" && hidden > 0.12;   // it would cover a card or a label: shown only under the pointer
      if (l.kind === "clash" || (near(l) === 0 && !shy)) put.push([x, y, w]);
      const g = svg("g", { class: `tag ${l.kind}${red ? " red" : ""}${off ? " off" : ""}${lit !== null && !off && !shy ? " on" : ""}`, transform: `translate(${x} ${y})` });
      g.dataset["link"] = l.id;
      if (l.kind === "clash") { g.setAttribute("role", "button"); g.setAttribute("tabindex", "0"); g.setAttribute("aria-label", `${say}: ${l.text}`); }
      const body = svg("g", { class: "tag-body" }), text = svg("text", { "text-anchor": "middle", y: 5 });
      text.textContent = say.length > 28 ? `${say.slice(0, 27)}…` : say;
      body.append(svg("rect", { x: -w / 2, y: -17, width: w, height: 34, rx: 17 }), text);
      g.append(body);
      hit.addEventListener("pointerenter", () => g.classList.add("on"));
      hit.addEventListener("pointerleave", () => { if (lit === null || off || shy) g.classList.remove("on"); });
      tags.push(g);
    }
    if (loose) lines.push(svg("path", { d: `M${loose[0]}L${loose[1]}`, class: "loose" }));
    this.#under.replaceChildren(...lines);
    // A label being used by the keyboard keeps its place in the tab order.
    const had = this.#over.contains(document.activeElement) ? (document.activeElement as SVGElement).dataset["link"] : undefined;
    this.#over.replaceChildren(...tags);
    if (had) (this.#over.querySelector(`[data-link="${had}"]`) as SVGElement | null)?.focus();
  }

  // The place on or just beside a string where a label hides the least, and how much of the label is over something.
  #clear(b: Board, on: (t: number) => P, wide: number, put: Spot[]): { at: P; hidden: number } {
    const far = this.#far(), w = wide * far, h = 36 * far;
    const over = (x: number, y: number, l: number, t: number, r: number, d: number) => Math.max(0, Math.min(x + w / 2, r) - Math.max(x - w / 2, l)) * Math.max(0, Math.min(y + h / 2, d) - Math.max(y - h / 2, t));
    let best = on(0.5), least = Infinity, hidden = 0;
    for (const side of [0, -20, 20]) for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82]) {
      const p = on(t), x = p[0], y = p[1] + side;
      let area = put.reduce((s, o) => s + 4 * over(x, y, o[0] - (o[2] * far) / 2 - 4, o[1] - h / 2 - 4, o[0] + (o[2] * far) / 2 + 4, o[1] + h / 2 + 4), 0);
      for (const f of b.facts) if (this.#seen(f)) area += over(x, y, f.x - 4, f.y - 4, f.x + CARD_W + 4, f.y + this.height(f.id) + 4);
      const cost = area + Math.abs(side) + Math.abs(t - 0.5);
      if (cost < least) { least = cost; best = [x, y]; hidden = area / (w * h); }
    }
    return { at: best, hidden };
  }

  // ---- hands -------------------------------------------------------------------------------------------------------

  #local(e: MouseEvent): P { const r = this.root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  #on(e: MouseEvent): P { const [x, y] = this.#local(e); return [(x - this.#cam.x) / this.#cam.z, (y - this.#cam.y) / this.#cam.z]; }

  #down(e: PointerEvent): void {
    if (e.button !== 0 || this.#drag || !this.#board) return;
    const t = e.target as Element;
    if (t.closest("[data-link]") || (t !== this.root && !this.#world.contains(t))) return;
    const el = t.closest<HTMLElement>(".fact"), f = el && factOf(this.#board, el.dataset["id"]!);
    this.root.setPointerCapture(e.pointerId);
    if (el && f) {
      e.preventDefault();
      el.focus({ preventScroll: true });
      this.#drag = { kind: t.closest(".pull") ? "pull" : "card", f, el, from: this.#on(e), at: [f.x, f.y], moved: false };
    } else {
      this.#drag = { kind: "pan", from: [e.clientX, e.clientY], cam: [this.#cam.x, this.#cam.y] };
      this.root.classList.add("panning");
    }
  }
  #move(e: PointerEvent): void {
    const d = this.#drag;
    if (!d) return;
    if (d.kind === "pan") {
      this.steered = true;
      this.#cam.x = d.cam[0] + e.clientX - d.from[0];
      this.#cam.y = d.cam[1] + e.clientY - d.from[1];
      this.#place();
      return;
    }
    const [x, y] = this.#on(e), dx = x - d.from[0], dy = y - d.from[1];
    if (!d.moved && Math.hypot(dx, dy) * this.#cam.z < 4) return;
    if (!d.moved) { d.moved = true; if (d.kind === "card") { this.on.grab(); d.el.classList.add("drag"); } }
    if (d.kind === "card") {
      d.f.x = Math.round(d.at[0] + dx);
      d.f.y = Math.round(d.at[1] + dy);
      this.#hang(d.el, d.f);
      this.#strings();
    } else {
      const to = this.#cardAt(x, y, d.f.id);
      for (const [id, c] of this.#cards) c.classList.toggle("target", id === to);
      this.#strings([this.#pin(d.f), [x, y]]);
    }
  }
  #up(e: PointerEvent): void {
    const d = this.#drag;
    this.#cancel();
    if (!d || d.kind === "pan") return;
    if (d.kind === "card") { if (d.moved) this.on.moved(); else this.on.open(d.f); return; }
    const to = this.#cardAt(...this.#on(e), d.f.id);
    this.#strings();
    if (to && d.moved) this.on.connect(d.f.id, to);
  }
  #cancel(): void {
    const d = this.#drag;
    this.#drag = undefined;
    this.root.classList.remove("panning");
    if (!d || d.kind === "pan") return;
    d.el.classList.remove("drag");
    for (const c of this.#cards.values()) c.classList.remove("target");
    if (d.kind === "pull") this.#strings();
  }
  #cardAt(x: number, y: number, not: string): string | undefined {
    return this.#board!.facts.find((f) => f.id !== not && this.#seen(f) && x > f.x - 10 && x < f.x + CARD_W + 10 && y > f.y - 10 && y < f.y + this.height(f.id) + 10)?.id;
  }
  #key(e: KeyboardEvent): void {
    const b = this.#board, t = e.target as Element, el = t.closest<HTMLElement>(".fact"), f = b && el && factOf(b, el.dataset["id"]!);
    const step = ({ ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] } as Record<string, P>)[e.key], press = e.key === "Enter" || e.key === " ";
    if (f && step) { e.preventDefault(); this.on.grab(); f.x += step[0]; f.y += step[1]; this.#hang(el, f); this.#strings(); this.on.moved(); }
    else if (f && press) { e.preventDefault(); this.on.open(f); }
    else if (press && t.closest("[data-link]")) { e.preventDefault(); this.#click(t); }
  }
  #click(t: Element): boolean {
    const id = t.closest<SVGElement>("[data-link]")?.dataset["link"], l = this.#board?.links.find((k) => k.id === id);
    if (l) this.on.string(l);
    return l !== undefined;
  }
  clicked(e: MouseEvent): boolean { return this.#click(e.target as Element); }
}
