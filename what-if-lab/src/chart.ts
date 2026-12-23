// The futures drawn on a canvas: a line each, over time, coloured by whether it reaches the goal, and beside them where
// they all end. It moves from one set of futures to the next instead of jumping, unless the person asked for less motion.
import { clamp, end, Future, good, length, Model, niceStep, show } from "./model";

export interface View { left: number; right: number; top: number; bottom: number; w: number; h: number; lo: number; hi: number; T: number }
const still = matchMedia("(prefers-reduced-motion: reduce)");

/** The outcomes to show, with room for the goal and without a few far-off futures squashing the rest. */
export function rangeOf(fs: Future[], goal: number): [number, number] {
  const lows = fs.map((f) => Math.min(...f.path)).sort((a, b) => a - b), highs = fs.map((f) => Math.max(...f.path)).sort((a, b) => a - b), cut = Math.floor(fs.length * 0.012);
  let lo = Math.min(lows[cut], goal), hi = Math.max(highs[highs.length - 1 - cut], goal);
  // (they are all shown when that costs little)
  const allLo = Math.min(lo, lows[0]), allHi = Math.max(hi, highs[highs.length - 1]);
  if (allHi - allLo < (hi - lo) * 1.35) { lo = allLo; hi = allHi; }
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const room = (hi - lo) * 0.06;
  return [lo - room, hi + room];
}

export class Chart {
  view: View | null = null;
  hot = -1;
  /** Room kept free above the lines, for the flags of what was thrown in. */
  headroom = 0;
  onDraw: () => void = () => undefined;
  private m: Model | null = null;
  private goal = 0;
  private fs: Future[] = [];
  private from: Float64Array[] = [];
  private at: Float64Array[] = [];
  private range: [number, number] = [0, 1];
  private fromRange: [number, number] = [0, 1];
  private atRange: [number, number] = [0, 1];
  private began = 0;
  private lasts = 0;
  /** How far along the time axis the lines have grown, from 0 to 1. */
  private grown = 1;
  private growing = false;
  private frame = 0;

  constructor(private canvas: HTMLCanvasElement, private bare = false) {
    new ResizeObserver(() => this.draw()).observe(canvas);
    matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => this.draw());
  }

  /** Shows these futures. "grow" draws them from today outwards, "move" eases there, "now" jumps (while a hand drags). */
  set(m: Model, goal: number, fs: Future[], range: [number, number], how: "grow" | "move" | "now"): void {
    const same = this.at.length === fs.length && this.at[0]?.length === fs[0].path.length;
    this.m = m; this.goal = goal; this.fs = fs;
    this.from = same ? this.at.map((p) => p.slice()) : fs.map((f) => f.path);
    this.fromRange = same ? [...this.atRange] : range;
    this.range = range;
    this.growing = how === "grow" || !same;
    this.lasts = still.matches || how === "now" && same ? 0 : this.growing ? 1100 : 380;
    this.began = performance.now();
    if (this.growing) { this.fromRange = range; this.at = fs.map((f) => f.path.slice()); }
    cancelAnimationFrame(this.frame);
    this.tick();
  }
  setGoal(goal: number): void { this.goal = goal; this.draw(); }

  private tick = (): void => {
    const p = this.lasts ? clamp((performance.now() - this.began) / this.lasts, 0, 1) : 1, e = 1 - (1 - p) ** 3;
    this.grown = this.growing ? (this.lasts ? p * p * (3 - 2 * p) : 1) : 1;
    this.atRange = [this.fromRange[0] + (this.range[0] - this.fromRange[0]) * e, this.fromRange[1] + (this.range[1] - this.fromRange[1]) * e];
    this.at = this.growing || p === 1 ? this.fs.map((f) => f.path.slice()) : this.fs.map((f, j) => f.path.map((v, t) => this.from[j][t] + (v - this.from[j][t]) * e));
    this.draw();
    if (p < 1) this.frame = requestAnimationFrame(this.tick);
  };

  x(t: number): number { const v = this.view!; return v.left + (t / v.T) * (v.right - v.left); }
  y(n: number): number { const v = this.view!; return v.bottom - ((n - v.lo) / (v.hi - v.lo)) * (v.bottom - v.top); }
  /** The outcome at a height, and the step at a place across. */
  valueAt(y: number): number { const v = this.view!; return v.lo + ((v.bottom - y) / (v.bottom - v.top)) * (v.hi - v.lo); }
  stepAt(x: number): number { const v = this.view!; return ((x - v.left) / (v.right - v.left)) * v.T; }
  /** The future nearest to a place on the chart, or -1 when none is near. */
  nearest(x: number, y: number): number {
    const v = this.view;
    if (!v || x > v.right + 8 || x < v.left - 8) return -1;
    const t = clamp(this.stepAt(x), 0, v.T), a = Math.min(v.T - 1, Math.floor(t)), k = t - a;
    let best = -1, near = 26;
    this.at.forEach((p, j) => { const d = Math.abs(this.y(p[a] + (p[a + 1] - p[a]) * k) - y); if (d < near) { near = d; best = j; } });
    return best;
  }

  draw(): void {
    const c = this.canvas, w = c.clientWidth, h = c.clientHeight, m = this.m;
    if (!m || w < 20 || h < 20) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext("2d")!, css = getComputedStyle(c), color = (n: string) => css.getPropertyValue(n).trim();
    const up = color("--up"), down = color("--down"), ink = color("--lobby-color-text"), quiet = color("--lobby-color-text-muted"), line = color("--lobby-color-border");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const bars = this.bare ? 0 : clamp(w * 0.1, 44, 84), T = m.time.steps;
    const v = this.view = { left: this.bare ? 0 : 58, right: w - (bars ? bars + 8 : 0), top: this.bare ? 2 : 6 + this.headroom, bottom: h - (this.bare ? 2 : 26), w, h, lo: this.atRange[0], hi: this.atRange[1], T };

    if (!this.bare) {
      g.font = `12px ${css.fontFamily}`; g.textBaseline = "middle"; g.textAlign = "right"; g.lineWidth = 1;
      const step = niceStep(v.hi - v.lo, 5);
      for (let n = Math.ceil(v.lo / step) * step; n <= v.hi; n += step) {
        const y = Math.round(this.y(n)) + 0.5;
        g.strokeStyle = line; g.beginPath(); g.moveTo(v.left, y); g.lineTo(w, y); g.stroke();
        g.fillStyle = quiet; g.fillText(show(Math.abs(n) < step / 1e6 ? 0 : n, { before: m.outcome.before, after: (m.outcome.after ?? "").length <= 2 ? m.outcome.after : "" }), v.left - 8, y);
      }
      g.textBaseline = "alphabetic";
      const half = Math.round(T / 2);
      for (const [s, t, align] of [["Today", 0, "left"], [span(m, half), half, "center"], [span(m, T), T, "right"]] as const) { g.textAlign = align; g.fillText(s, this.x(t), h - 6); }
    }

    g.save();
    g.beginPath(); g.rect(v.left, 0, w - v.left, v.bottom + 1); g.clip();
    const upto = this.grown * T, whole = Math.floor(upto), rest = upto - whole;
    const trace = (p: Float64Array) => {
      g.moveTo(this.x(0), this.y(p[0]));
      for (let t = 1; t <= whole; t++) g.lineTo(this.x(t), this.y(p[t]));
      if (rest > 0 && whole < T) g.lineTo(this.x(whole + rest), this.y(p[whole] + (p[whole + 1] - p[whole]) * rest));
    };
    g.lineJoin = "round";
    g.lineWidth = this.bare ? 1 : 1.2;
    const wins = this.fs.map((f) => good(m, this.goal, end(f)));
    // In turn, so neither colour lies on top of the other.
    const every = this.bare ? 3 : 1, alpha = this.bare ? 0.35 : this.hot >= 0 ? 0.08 : 0.24;
    g.globalAlpha = alpha;
    for (let j = 0; j < this.at.length; j += every) { g.strokeStyle = wins[j] ? up : down; g.beginPath(); trace(this.at[j]); g.stroke(); }
    g.globalAlpha = 1;

    if (bars) {
      const B = Math.max(12, Math.round((v.bottom - v.top) / 11)), size = (v.bottom - v.top) / B, won = new Array(B).fill(0), lost = new Array(B).fill(0);
      this.at.forEach((p, j) => { const k = clamp(Math.floor(((p[T] - v.lo) / (v.hi - v.lo)) * B), 0, B - 1); (wins[j] ? won : lost)[k]++; });
      const most = Math.max(...won.map((n, k) => n + lost[k])), room = bars * clamp((this.grown - 0.75) * 4, 0, 1);
      for (let k = 0; k < B; k++) {
        const y = v.bottom - (k + 1) * size + 1, a = (won[k] / most) * room, b = (lost[k] / most) * room;
        g.fillStyle = up; if (a) { g.beginPath(); g.roundRect(v.right + 8, y, a, size - 2, b ? 0 : [0, 3, 3, 0]); g.fill(); }
        g.fillStyle = down; if (b) { g.beginPath(); g.roundRect(v.right + 8 + a, y, b, size - 2, [0, 3, 3, 0]); g.fill(); }
      }
    }
    if (this.bare) { g.strokeStyle = quiet; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(0, this.y(this.goal)); g.lineTo(w, this.y(this.goal)); g.stroke(); g.setLineDash([]); }
    if (this.hot >= 0 && this.at[this.hot]) {
      const p = this.at[this.hot], X = this.x(T), Y = this.y(p[T]);
      g.strokeStyle = color("--lobby-color-bg"); g.lineWidth = 7; g.beginPath(); trace(p); g.stroke();
      g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); trace(p); g.stroke();
      g.fillStyle = wins[this.hot] ? up : down; g.strokeStyle = ink; g.beginPath(); g.arc(X, Y, 6, 0, 7); g.fill(); g.stroke();
    }
    g.restore();
    this.onDraw();
  }
}
const span = (m: Model, t: number) => { const s = length(m, t); return s[0].toUpperCase() + s.slice(1); };
