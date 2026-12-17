// The city from the air, drawn on a canvas: districts for folders, buildings for files, their shadows longer the
// bigger the file, warm roofs for files changed lately. The camera flies to the round's building, which pulses with
// no name on it until the guess is in.
import { baseName, folderOf } from './game';
import type { District, Plan, Plot } from './layout';

interface View { cx: number; cy: number; scale: number }
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const DAY = 86_400_000;

export class CityMap {
  private ctx: CanvasRenderingContext2D;
  private plan: Plan | undefined;
  private byPath = new Map<string, Plot>();
  private districtOf = new Map<string, District>();
  private recent = new Map<string, number>();
  private pending = new Set<string>();
  private tall = 1;
  private view: View = { cx: 0, cy: 0, scale: 1 };
  private flight: { from: View; to: View; start: number; ms: number } | undefined;
  private target: string | undefined;
  private hintAt: string | undefined;
  private revealed: { right: string; wrong?: string } | undefined;
  private frame = 0;
  private w = 0;
  private h = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  setCity(plan: Plan, recent: Map<string, number>, pending: Set<string>) {
    this.plan = plan;
    this.byPath = new Map(plan.plots.map((p) => [p.path, p]));
    this.districtOf = new Map(plan.districts.map((d) => [d.path, d]));
    this.recent = recent;
    this.pending = pending;
    this.tall = Math.max(1, ...plan.plots.map((p) => Math.sqrt(p.size)));
    this.target = this.hintAt = this.revealed = undefined;
    this.flight = undefined;
    this.view = this.fit();
    this.kick();
  }

  has(path: string) { return this.byPath.has(path); }

  // Flies to a building and marks it, with no name.
  flyTo(path: string) {
    this.target = path;
    this.hintAt = this.revealed = undefined;
    const p = this.byPath.get(path);
    if (!p) return;
    const d = this.districtOf.get(folderOf(path));
    const fit = this.fit().scale;
    const span = d ? Math.max(d.w, d.h * (this.w / Math.max(1, this.h))) : Math.max(p.w, p.h) * 8;
    // close enough to tell the district apart, never so close that the rest of the city is lost
    const scale = Math.min(fit * 10, Math.max(fit * 1.3, Math.min(fit * 6, (this.w * 0.45) / span), 24 / Math.max(1e-3, Math.min(p.w, p.h))));
    this.fly(this.clamp({ cx: p.x + p.w / 2, cy: p.y + p.h / 2, scale }));
  }

  // Keeps the city filling the view: near its edge the camera stops short instead of showing the dark beyond it.
  private clamp(v: View): View {
    if (!this.plan) return v;
    const side = (c: number, half: number, size: number) => (half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, c)));
    return { scale: v.scale, cx: side(v.cx, this.w / 2 / v.scale, this.plan.width), cy: side(v.cy, this.h / 2 / v.scale, this.plan.height) };
  }

  // The hint: the building's own district, outlined and named.
  hint(path: string) { this.hintAt = folderOf(path); this.kick(); }

  // The answer named, and a wrong guess beside it: the camera pulls back until both are in view.
  reveal(right: string, wrong?: string) {
    this.revealed = { right, ...(wrong ? { wrong } : {}) };
    const a = this.byPath.get(right), b = wrong ? this.byPath.get(wrong) : undefined;
    if (a && b) {
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x + a.w, b.x + b.w), y1 = Math.max(a.y + a.h, b.y + b.h);
      const scale = Math.min(this.view.scale, (this.w * 0.8) / Math.max(1, x1 - x0), (this.h * 0.75) / Math.max(1, y1 - y0));
      this.fly(this.clamp({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale: Math.max(scale, this.fit().scale) }));
    }
    this.kick();
  }

  overview() { this.target = this.hintAt = this.revealed = undefined; this.fly(this.fit()); }

  private fly(to: View) {
    this.flight = { from: { ...this.view }, to, start: performance.now(), ms: 1300 };
    this.kick();
  }

  private fit(): View {
    if (!this.plan || !this.w || !this.h) return { cx: 0, cy: 0, scale: 1 };
    const scale = Math.min(this.w / this.plan.width, this.h / this.plan.height) * 0.94;
    return { cx: this.plan.width / 2, cy: this.plan.height / 2, scale };
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const was = this.fit().scale;
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.flight && was > 0) this.view.scale *= this.fit().scale / was;
    this.kick();
  }

  // Draws while something moves (a flight, the pulse of the marked building), and once otherwise.
  private kick() {
    if (this.frame) return;
    this.frame = requestAnimationFrame((t) => { this.frame = 0; this.draw(t); if (this.flight || this.target) this.kick(); });
  }

  private draw(now: number) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, this.w, this.h);
    if (!this.plan) return;
    if (this.flight) {
      const f = this.flight, t = Math.min(1, (now - f.start) / f.ms), k = ease(t);
      // a little climb in the middle of a long flight, so the jump reads as flying over the city
      const climb = 1 - 0.35 * Math.sin(Math.PI * t) * Math.min(1, Math.abs(Math.log(f.to.scale / f.from.scale)) + Math.hypot(f.to.cx - f.from.cx, f.to.cy - f.from.cy) / (this.plan.width / 3));
      this.view = { cx: f.from.cx + (f.to.cx - f.from.cx) * k, cy: f.from.cy + (f.to.cy - f.from.cy) * k, scale: Math.exp(Math.log(f.from.scale) + (Math.log(f.to.scale) - Math.log(f.from.scale)) * k) * climb };
      if (t >= 1) { this.view = f.to; this.flight = undefined; }
    }
    const { cx, cy, scale } = this.view;
    const sx = (x: number) => (x - cx) * scale + this.w / 2, sy = (y: number) => (y - cy) * scale + this.h / 2;
    const visible = (r: { x: number; y: number; w: number; h: number }) => sx(r.x + r.w) > -20 && sx(r.x) < this.w + 20 && sy(r.y + r.h) > -20 && sy(r.y) < this.h + 20;

    for (const d of this.plan.districts) {
      if (!visible(d)) continue;
      ctx.fillStyle = d.depth % 2 ? '#151b24' : '#1a212c';
      ctx.fillRect(sx(d.x), sy(d.y), d.w * scale, d.h * scale);
    }
    const nowMs = Date.now();
    const lift = Math.min(10, 2 + scale * 0.6);
    for (const p of this.plan.plots) {
      if (!visible(p)) continue;
      const x = sx(p.x), y = sy(p.y), w = p.w * scale, h = p.h * scale;
      if (w < 0.6 || h < 0.6) continue;
      const tall = Math.sqrt(p.size) / this.tall;
      const off = tall * lift;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x + off, y + off, w, h);
      const last = this.recent.get(p.path);
      const warm = this.pending.has(p.path) ? 1 : last ? Math.max(0, 1 - (nowMs - last) / (14 * DAY)) : 0;
      const base = 70 + Math.round(tall * 80);
      ctx.fillStyle = warm > 0 ? `rgb(${Math.round(base + warm * 150)},${Math.round(base + warm * 90)},${Math.round(base + 20 - warm * 30)})` : `rgb(${base - 10},${base + 2},${base + 22})`;
      ctx.fillRect(x, y, w, h);
    }

    if (this.hintAt !== undefined) {
      const d = this.districtOf.get(this.hintAt);
      if (d) {
        ctx.strokeStyle = '#6f9dff';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(sx(d.x), sy(d.y), d.w * scale, d.h * scale);
        ctx.setLineDash([]);
        this.tag(`${d.path}/`, sx(d.x) + 4, sy(d.y) - 6, '#6f9dff', '#0d1117');
      }
    }

    const ring = (path: string, color: string, pulse: boolean) => {
      const p = this.byPath.get(path);
      if (!p) return undefined;
      const x = sx(p.x), y = sy(p.y), w = Math.max(4, p.w * scale), h = Math.max(4, p.h * scale);
      const grow = pulse ? 4 + 6 * (0.5 + 0.5 * Math.sin(now / 260)) : 3;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x - grow, y - grow, w + 2 * grow, h + 2 * grow);
      ctx.fillStyle = color;
      ctx.globalAlpha = pulse ? 0.35 + 0.25 * Math.sin(now / 260) : 0.5;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      return { x, y, w, h, grow };
    };
    if (this.revealed) {
      if (this.revealed.wrong) {
        const r = ring(this.revealed.wrong, '#ff6b6b', false);
        if (r) this.tag(baseName(this.revealed.wrong), r.x, r.y + r.h + r.grow + 16, '#ff6b6b', '#0d1117');
      }
      const r = ring(this.revealed.right, '#5ee38f', false);
      if (r) this.tag(baseName(this.revealed.right), r.x, r.y - r.grow - 6, '#5ee38f', '#0d1117');
    } else if (this.target) ring(this.target, '#ffd36b', true);
  }

  private tag(text: string, x: number, y: number, bg: string, fg: string) {
    const ctx = this.ctx;
    ctx.font = '600 12px "Space Grotesk", system-ui, sans-serif';
    const w = ctx.measureText(text).width + 12;
    const lx = Math.min(Math.max(4, x), this.w - w - 4), ly = Math.min(Math.max(18, y), this.h - 4);
    ctx.fillStyle = bg;
    ctx.fillRect(lx, ly - 15, w, 19);
    ctx.fillStyle = fg;
    ctx.fillText(text, lx + 6, ly - 1);
  }
}
