// The track: a stadium oval seen from above, with the pit lane inside the main straight. Each car is drawn where its
// laps put it, eased there so it drives rather than jumps, and a car that waits on the person turns into its pit box
// with a stopwatch over it. Plain canvas 2D: no library.
import { clockFace } from "./rules";

export type CarView = { id: string; num: number; color: string; laps: number; pit: boolean; pitSince: number | null; running: boolean };
type Shown = { laps: number; pit: number; box: number; puff: number };

const ASPHALT = "#2b2e35", INFIELD = "#17211b", GRASS = "#1b281f", LINE = "rgba(255,255,255,0.75)", KERB_A = "#d8453b", KERB_B = "#f2f2f2";
const WAIT = "#f0b14a";
export const COLORS = ["#6f9dff", "#f0b14a", "#4cc38a", "#e5676b", "#b58cf2", "#3fc6d6", "#f08a4b", "#d6d65c", "#ef7fc4", "#9aa6b8"];

export class Track {
  private ctx: CanvasRenderingContext2D;
  private cars: CarView[] = [];
  private shown = new Map<string, Shown>();
  private w = 0; private h = 0; private last = 0;
  private reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    const tick = (t: number) => { this.frame(t); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  set(cars: CarView[]) {
    this.cars = cars;
    const boxes = cars.filter((c) => c.pit).map((c) => c.id);
    for (const c of cars) {
      const s = this.shown.get(c.id);
      if (!s) this.shown.set(c.id, { laps: Math.max(0, c.laps - 0.08), pit: c.pit ? 1 : 0, box: Math.max(0, boxes.indexOf(c.id)), puff: 0 });
      else if (c.pit) s.box = boxes.indexOf(c.id);
    }
    for (const id of [...this.shown.keys()]) if (!cars.some((c) => c.id === id)) this.shown.delete(id);
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    this.w = Math.max(200, r.width); this.h = Math.max(140, r.height);
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // The geometry: the centre line's straights from x0 to x1, its bends of radius R round (x, cy).
  private geo() {
    const m = 26, half = 22;
    const R = Math.max(30, (this.h - 2 * m) / 2 - half);
    const cy = this.h / 2, x0 = m + half + R, x1 = Math.max(x0 + 40, this.w - m - half - R);
    return { m, half, R, cy, x0, x1, straight: x1 - x0, length: 2 * (x1 - x0) + 2 * Math.PI * R };
  }

  // A point on the track at `laps` (the fraction counts), `off` px out from the centre line, and the way it faces.
  // A lap starts at the line in the middle of the bottom straight and runs right, up, left and down again.
  point(laps: number, off = 0) {
    const g = this.geo();
    let s = ((laps % 1) + 1) % 1 * g.length;
    const seg = [g.straight / 2, Math.PI * g.R, g.straight, Math.PI * g.R, g.straight / 2];
    if (s < seg[0]) return { x: g.x0 + g.straight / 2 + s, y: g.cy + g.R + off, a: 0 };
    s -= seg[0];
    if (s < seg[1]) { const a = Math.PI / 2 - s / g.R; return { x: g.x1 + (g.R + off) * Math.cos(a), y: g.cy + (g.R + off) * Math.sin(a), a: a - Math.PI / 2 }; }
    s -= seg[1];
    if (s < seg[2]) return { x: g.x1 - s, y: g.cy - g.R - off, a: Math.PI };
    s -= seg[2];
    if (s < seg[3]) { const a = -Math.PI / 2 - s / g.R; return { x: g.x0 + (g.R + off) * Math.cos(a), y: g.cy + (g.R + off) * Math.sin(a), a: a - Math.PI / 2 }; }
    s -= seg[3];
    return { x: g.x0 + s, y: g.cy + g.R + off, a: 0 };
  }

  // Pit box i, inside the bottom straight.
  private box(i: number) {
    const g = this.geo(), n = 8, gap = Math.min(64, (g.straight + g.R) / n);
    const startX = g.x0 + g.straight / 2 - (gap * (n - 1)) / 2;
    return { x: startX + (i % n) * gap, y: g.cy + g.R - g.half - 30, a: 0 };
  }

  private frame(t: number) {
    const dt = Math.min(0.1, (t - (this.last || t)) / 1000);
    this.last = t;
    const ctx = this.ctx, g = this.geo();
    ctx.clearRect(0, 0, this.w, this.h);
    this.drawTrack(g);
    const now = Date.now();
    this.cars.forEach((c, i) => {
      const s = this.shown.get(c.id);
      if (!s) return;
      const ease = this.reduced ? 1 : Math.min(1, dt * 1.6);
      s.laps += (c.laps - s.laps) * ease;
      s.pit += ((c.pit ? 1 : 0) - s.pit) * (this.reduced ? 1 : Math.min(1, dt * 2.5));
      s.puff = (s.puff + dt * 6) % (Math.PI * 2);
      const lane = ((i % 3) - 1) * 12;
      const wobble = c.running && !c.pit && !this.reduced ? 0.0025 * Math.sin(t / 380 + i) : 0;
      const on = this.point(s.laps + wobble, lane), box = this.box(Math.max(0, s.box));
      const p = s.pit;
      const x = on.x + (box.x - on.x) * p, y = on.y + (box.y - on.y) * p, a = on.a * (1 - p);
      this.drawCar(c, x, y, a, s.puff);
      if (c.pit && c.pitSince !== null && p > 0.6) this.drawWatch(x, y - 22, clockFace(now - c.pitSince));
    });
  }

  private drawTrack(g: ReturnType<Track["geo"]>) {
    const ctx = this.ctx;
    ctx.fillStyle = GRASS;
    ctx.fillRect(0, 0, this.w, this.h);
    const stadium = (r: number) => {
      ctx.beginPath();
      ctx.arc(g.x1, g.cy, r, -Math.PI / 2, Math.PI / 2);
      ctx.arc(g.x0, g.cy, r, Math.PI / 2, Math.PI * 1.5);
      ctx.closePath();
    };
    // Kerbs on the outer edge of the bends, red and white.
    ctx.lineWidth = 6;
    ctx.setLineDash([10, 10]);
    for (const [col, offset] of [[KERB_A, 0], [KERB_B, 10]] as const) {
      ctx.strokeStyle = col; ctx.lineDashOffset = offset;
      ctx.beginPath(); ctx.arc(g.x1, g.cy, g.R + g.half + 3, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(g.x0, g.cy, g.R + g.half + 3, Math.PI / 2, Math.PI * 1.5); ctx.stroke();
    }
    ctx.setLineDash([]);
    stadium(g.R + g.half); ctx.fillStyle = ASPHALT; ctx.fill();
    stadium(g.R - g.half); ctx.fillStyle = INFIELD; ctx.fill();
    ctx.strokeStyle = LINE; ctx.lineWidth = 1.5;
    stadium(g.R + g.half - 3); ctx.stroke();
    stadium(g.R - g.half + 3); ctx.stroke();
    // The pit lane and its boxes.
    const b0 = this.box(0), b7 = this.box(7);
    ctx.fillStyle = "#24272d";
    ctx.fillRect(b0.x - 30, b0.y - 13, b7.x - b0.x + 60, 26);
    ctx.strokeStyle = "rgba(240,177,74,0.55)"; ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (let i = 0; i < 8; i++) { const b = this.box(i); ctx.strokeRect(b.x - 16, b.y - 10, 32, 20); }
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(240,177,74,0.8)"; ctx.font = "600 10px 'Space Grotesk', system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.fillText("PIT", b0.x - 36, b0.y);
    // The start and finish line: a chequered band across the bottom straight.
    const mid = g.x0 + g.straight / 2, top = g.cy + g.R - g.half, sq = 4;
    for (let row = 0; row < (2 * g.half) / sq; row++) for (let col = 0; col < 2; col++) {
      ctx.fillStyle = (row + col) % 2 ? "#111" : "#f2f2f2";
      ctx.fillRect(mid - sq + col * sq, top + row * sq, sq, sq);
    }
  }

  private drawCar(c: CarView, x: number, y: number, a: number, puff: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(a);
    if (c.running && !c.pit && !this.reduced) {
      ctx.fillStyle = `rgba(200,200,210,${0.18 + 0.12 * Math.sin(puff)})`;
      ctx.beginPath(); ctx.arc(-14 - 2 * Math.sin(puff), 0, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#0d0d0f";
    ctx.fillRect(-9, -7, 5, 3); ctx.fillRect(-9, 4, 5, 3); ctx.fillRect(4, -7, 5, 3); ctx.fillRect(4, 4, 5, 3);
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.roundRect(-11, -4.5, 22, 9, 3); ctx.fill();
    ctx.fillRect(10, -5.5, 2.5, 11);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath(); ctx.ellipse(-1, 0, 3.4, 2.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.arc(x, y - 13, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#0d0d0f"; ctx.font = "700 9px 'Space Grotesk', system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(c.num), x, y - 12.5);
  }

  private drawWatch(x: number, y: number, text: string) {
    const ctx = this.ctx;
    ctx.font = "700 12px 'Space Grotesk', system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = "rgba(20,20,22,0.92)";
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - 18, w, 16, 4); ctx.fill();
    ctx.strokeStyle = WAIT; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = WAIT; ctx.fillText(text, x, y - 9.5);
  }
}
