// An engine's exhaust, as the lunar lander drew it (lunarlander/plume.html, simulate()): every frame a thousand or so
// specks are thrown down the plume's axis into a small grid of heat, the grid is blurred so they melt into a gas, and
// blended with the frame before so it flickers rather than fizzes; then each cell's heat is a colour. Against the
// ground it runs out sideways.
//
// How it looks is set outright, not left to fall out of the specks: a Look, below, is its outline (how long, how
// wide and where, how wide its end), how it leaves the nozzle's mouth, how its tail ends, how hot its gas and the
// flame down its middle are, its shock diamonds, and its six colours from coolest to hottest. An engine has three of
// them, one for each stage of a flight:
//   pad    standing on the platform, in thick air, hardly moving
//   climb  on the way up, at speed, still in air
//   space  out of the air, at its full speed (for the booster: before it's let go)
// and what's drawn is between them: from pad to climb as it gets up to speed, and from there to space as the air
// thins (render.ts says how far along each it is). So a look changed for one stage changes the flight only there.
// They were tuned in Mission Control's plume panel and are written here as it left them.
//
// What's already out of it was thrown the way the nozzle pointed then, not the way it points now: so when the
// engine swings, or the rocket turns, the plume doesn't swing round with it as a stick would. It curves: straight
// out of the nozzle, its far end still where the nozzle was pointing a quarter of a second ago, and coming round.
//
// Inside its outline the gas is an even sheath, its end ragged (strands of it reach further than others, and they
// come and go), and down its middle a shorter, hotter flame.
//
// The grid is the plume's own: its nozzle at the top middle, its axis straight down the grid. Whoever draws it turns
// and sizes the grid onto the screen (render.ts), so the rocket turning costs nothing here. A grid is 33,000 cells
// at most (long enough for a plume 14 nozzle-mouths long): the whole of it, twice a frame, is a few tenths of a
// millisecond.

export type Rgb = [number, number, number];
export type Stage = 'pad' | 'climb' | 'space';
export const STAGES: Stage[] = ['pad', 'climb', 'space'];
// Widths and lengths are in nozzle-mouths (the width of the nozzle's mouth).
export type Look = {
  len: number;        // its length at full throttle
  wide: number;       // its width at its widest
  at: number;         // where along it that is: 0 at the nozzle, 1 at its end (1: it only ever widens, a fan)
  end: number;        // the width of its end: 0 a point; as wide as its widest, cut off like a brush
  flare: number;      // how it opens from the mouth to its widest: 1 a straight cone; more, it springs out at the lip and levels off, a bell; less, it leaves straight and opens late
  pinch: number;      // a neck just past the mouth, as a share of its width there (air squeezing it in before it spreads)
  fade: number;       // how much of its length its end fades away over
  rag: number;        // how ragged its end is: how much shorter its shortest strands are than its longest
  flutter: number;    // how much its gas wanders sideways by its end, in cells
  body: number;       // how hot its gas is (0.25 and up is drawn solid)
  core: number;       // and the flame down its middle, on top of that
  coreLen: number;    // that flame's length, as a share of the plume's
  coreWide: number;   // its width at the mouth
  coreTaper: number;  // 1: it narrows to a point; 0: it stays as wide; below 0: it spreads with the plume
  shock: number;      // shock diamonds: how bright (0: none)
  gap: number;        // how far apart
  reach: number;      // and how far down the plume they go, as a share of its length
  alpha: number;      // how solid it's drawn, all of it
  cols: Rgb[];        // six colours, by heat: its faint outer edge, its edge, its body, inside that, hot, hottest
};
export type Num = Exclude<keyof Look, 'cols'>;
// its nozzle, glowing as it's run hard: how long it takes to heat at full thrust, and to cool, in seconds; how
// strongly it glows; and its colour at its hottest (it comes up through a dull red)
export type Nozzle = { up: number; down: number; glow: number; col: Rgb };
export type KindId = 'main' | 'vac' | 'jet';
export type PlumeKind = { id: KindId; w: number; h: number; sc: number; look: Record<Stage, Look>; nozzle: Nozzle; rev: number };   // (rev: counted up when a look's changed)

import { clamp } from './math';

const LAG = 0.25;   // seconds its gas takes from the nozzle to its far end: how far behind a turn its end is
const HEATS = [0.05, 0.15, 0.3, 0.45, 0.65, 0.95];   // (the heat each of the six colours is at)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

// a flame: sooty red at its edge through orange to a yellow-white core; the lander's own, cool blue outside, pink
// and hot within; the capsule's pale blue; a jet's white gas
const FLAME: Rgb[] = [[64, 26, 18], [140, 50, 22], [222, 100, 30], [246, 146, 50], [255, 200, 105], [255, 244, 204]];
const BLUE: Rgb[] = [[38, 32, 93], [98, 119, 236], [90, 196, 247], [218, 140, 220], [240, 130, 88], [252, 239, 137]];
const PALE: Rgb[] = [[40, 52, 110], [86, 120, 210], [124, 163, 235], [162, 196, 249], [205, 226, 255], [244, 249, 255]];
const GAS: Rgb[] = [[70, 84, 120], [123, 141, 180], [172, 189, 223], [204, 218, 243], [233, 240, 252], [255, 255, 255]];
// (every number below was set by eye in the flight's panel, T, and copied out of it: they're a look, not a sum)
const look = (n: Omit<Look, 'cols'>, cols: Rgb[]): Look => ({ ...n, cols: cols.map((c) => [...c] as Rgb) });

// the booster's: on the pad a flame that swells to its middle and comes back to a narrow, ragged end; climbing, longer
// and hotter down its middle, opening out wide at its end; out of the air shorter, blue, staying wide
export const MAIN: PlumeKind = { id: 'main', w: 128, h: 256, sc: 1, rev: 0, nozzle: { up: 12.5, down: 5, glow: 1, col: [255, 214, 150] },
  look: {
    pad:   look({ len: 9.2, wide: 3.4, at: 0.53, end: 0.9, flare: 1.85, pinch: 0.39, fade: 0.73, rag: 0.68, flutter: 4.85, body: 0.29, core: 0.95, coreLen: 0.62, coreWide: 0.8, coreTaper: 0.7, shock: 1.7, gap: 1.9, reach: 0.85, alpha: 1 }, FLAME),
    climb: look({ len: 11, wide: 2.4, at: 0.65, end: 6.1, flare: 5, pinch: 0.18, fade: 0.55, rag: 0.22, flutter: 5, body: 0.34, core: 2, coreLen: 0.49, coreWide: 1.25, coreTaper: 0.04, shock: 2.9, gap: 2, reach: 0.79, alpha: 1 }, FLAME),
    space: look({ len: 8.1, wide: 3, at: 0.46, end: 3.9, flare: 0.9, pinch: 0, fade: 0.76, rag: 0.69, flutter: 3.3, body: 0.32, core: 0.64, coreLen: 0.34, coreWide: 0.73, coreTaper: 0.06, shock: 2.35, gap: 1.9, reach: 0.81, alpha: 1 }, BLUE),
  } };
// the capsule's engine: no flame to it, pale blue, white at the throat. Landing (its pad: slow, in air) a long one
// that opens out at its end; coming in at speed, a fan; out of the air a steady bell, nothing stirring it
export const VAC: PlumeKind = { id: 'vac', w: 64, h: 128, sc: 0.6, rev: 0, nozzle: { up: 8, down: 4, glow: 0.8, col: [255, 214, 150] },
  look: {
    pad:   look({ len: 11.7, wide: 3.2, at: 1, end: 6.7, flare: 5, pinch: 0, fade: 0.51, rag: 0.24, flutter: 5, body: 0.45, core: 2, coreLen: 0.75, coreWide: 1.5, coreTaper: 1, shock: 5, gap: 2.8, reach: 0.52, alpha: 0.75 }, PALE),
    climb: look({ len: 8.8, wide: 3.95, at: 1, end: 1.6, flare: 2.3, pinch: 0, fade: 0.75, rag: 0.41, flutter: 2.5, body: 0.42, core: 1.85, coreLen: 0.77, coreWide: 0.8, coreTaper: 0.7, shock: 3.55, gap: 1.9, reach: 0.85, alpha: 0.75 }, PALE),
    space: look({ len: 8, wide: 3.6, at: 1, end: 3.6, flare: 5, pinch: 0, fade: 0.93, rag: 0, flutter: 0, body: 0.4, core: 0.92, coreLen: 0.45, coreWide: 1.5, coreTaper: 0.69, shock: 0.5, gap: 1.9, reach: 0.85, alpha: 0.75 }, PALE),
  } };
// and its side jets: a short puff of white gas, wider where there's no air
export const JET: PlumeKind = { id: 'jet', w: 32, h: 56, sc: 0.35, rev: 0, nozzle: { up: 8, down: 3, glow: 0.5, col: [255, 214, 150] },
  look: {
    pad:   look({ len: 7.5, wide: 1.95, at: 0.05, end: 1.9, flare: 3.9, pinch: 0, fade: 0.72, rag: 0.32, flutter: 1.8, body: 0.51, core: 0.95, coreLen: 0.85, coreWide: 0.8, coreTaper: 0.7, shock: 4.35, gap: 2.4, reach: 1, alpha: 0.6 }, GAS),
    climb: look({ len: 5.1, wide: 1.3, at: 0.4, end: 0.8, flare: 2, pinch: 0, fade: 0.35, rag: 0.32, flutter: 1.8, body: 0.36, core: 0.95, coreLen: 0.62, coreWide: 0.8, coreTaper: 0.7, shock: 2.5, gap: 1.9, reach: 0.85, alpha: 0.6 }, GAS),
    space: look({ len: 5, wide: 2.45, at: 0.79, end: 3.4, flare: 3.75, pinch: 0, fade: 0.32, rag: 0.1, flutter: 1, body: 0.24, core: 0.95, coreLen: 0.62, coreWide: 0.8, coreTaper: -0.22, shock: 0, gap: 1.9, reach: 0.85, alpha: 0.7 }, GAS),
  } };
export const KINDS: Record<KindId, PlumeKind> = { main: MAIN, vac: VAC, jet: JET };

export const NOZZLE_ROW = 8;   // (the row of the grid the nozzle's mouth is on)
export const PIXEL = false;    // (true: the lander's own look, hard bands of colour, dithered, drawn as blocks)

export class Plume {
  readonly kind: PlumeKind; readonly W: number; readonly H: number;
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D; private img: ImageData; private u32: Uint32Array; private lut = new Uint32Array(256);
  private luts: Uint32Array[] = []; private rev = -1; private mf = -1; private mv = -1;
  private heat: Float32Array; private prev: Float32Array; private tmp: Float32Array;
  // (for fire.ts, which draws it sharp: its heat as it's shown, its six colours where it is between its stages, how solid)
  get shown() { return this.prev; }
  readonly six = new Float32Array(18); alpha = 1;
  private time = 0; private full = 0.8;
  // (how far round from the way it points now each part of it was thrown, nozzle to far end, radians; the way it pointed last; and how far aside that puts each part, in cells)
  private turn = new Float32Array(17); private last = NaN; private off = new Float32Array(17);
  lit = false;        // anything to draw
  picture = true;     // the canvas wanted: not while the GPU draws the flame from what's shown, and it went unseen
  get tailOffset() { return this.off[14]; } // displacement near the flame tip, in plume cells
  L = 0;              // its length now, in cells
  dust = 0;           // how hard it's hitting the ground, 0..1
  quality = 1;        // (fewer specks when frames run long)

  constructor(kind: PlumeKind) {
    this.kind = kind; this.W = kind.w; this.H = kind.h;
    this.canvas = document.createElement('canvas'); this.canvas.width = kind.w; this.canvas.height = kind.h;
    this.ctx = this.canvas.getContext('2d')!; this.img = this.ctx.createImageData(kind.w, kind.h); this.u32 = new Uint32Array(this.img.data.buffer);
    const n = kind.w * kind.h;
    this.heat = new Float32Array(n); this.prev = new Float32Array(n); this.tmp = new Float32Array(n);
  }
  // heat to colour: 256 steps over heat 0..1.3, between a look's six colours (or, PIXEL, stepping from one to the next)
  private table(l: Look) {
    const out = new Uint32Array(256), s = l.cols, last = HEATS.length - 1;
    for (let i = 0; i < 256; i++) {
      const h = (i / 255) * 1.3;
      let k = -1;
      for (let j = 0; j <= last; j++) if (h >= HEATS[j]) k = j;
      if (k < 0) continue;
      const a = s[k], b = s[Math.min(last, k + 1)], t = PIXEL || k === last ? 0 : clamp((h - HEATS[k]) / (HEATS[k + 1] - HEATS[k]), 0, 1);
      const al = PIXEL ? 1 : clamp((h - HEATS[0]) / 0.2, 0, 1) * clamp(l.alpha, 0, 1);
      const c = (x: number) => Math.round(a[x] + (b[x] - a[x]) * t);
      out[i] = ((Math.round(al * 255) << 24) | (c(2) << 16) | (c(1) << 8) | c(0)) >>> 0;
    }
    return out;
  }
  // (its colours for where it is between its stages: made again only when that's moved by a fiftieth, or a look's changed)
  private tint(f: number, v: number) {
    const fresh = this.rev !== this.kind.rev;
    if (fresh) { this.rev = this.kind.rev; this.luts = STAGES.map((st) => this.table(this.kind.look[st])); }
    if (!fresh && Math.abs(f - this.mf) < 0.02 && Math.abs(v - this.mv) < 0.02) return;
    this.mf = f; this.mv = v;
    const lp = this.kind.look.pad, lc = this.kind.look.climb, ls = this.kind.look.space, mid = (a: number, b: number, c: number) => { const m = a + (b - a) * f; return m + (c - m) * v; };
    for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) this.six[i * 3 + k] = mid(lp.cols[i][k], lc.cols[i][k], ls.cols[i][k]) / 255;
    this.alpha = clamp(mid(lp.alpha, lc.alpha, ls.alpha), 0, 1);
    const [P, C, S] = this.luts;
    for (let i = 0; i < 256; i++) {
      const p = P[i], c = C[i], s = S[i], m = (sh: number) => { const a = ((p >>> sh) & 255) + (((c >>> sh) & 255) - ((p >>> sh) & 255)) * f; return Math.round(a + (((s >>> sh) & 255) - a) * v); };
      this.lut[i] = ((m(24) << 24) | (m(16) << 16) | (m(8) << 8) | m(0)) >>> 0;
    }
  }

  // (a speck's heat into the grid: over the four cells round it; or, where the plume's wide and its specks few and
  // far between, over more of them, R cells either way, so it stays a gas and not a scatter of dots)
  private splat(x: number, y: number, v: number, R = 0) {
    const W = this.W, H = this.H, h = this.heat;
    if (R > 0) {
      const x0 = Math.round(x), y0 = Math.round(y), q = R + 1, k = v / (q * q * q * q);
      for (let dy = -R; dy <= R; dy++) {
        const yy = y0 + dy;
        if (yy < 1 || yy >= H - 1) continue;
        const wy = (q - Math.abs(dy)) * k;
        for (let dx = -R; dx <= R; dx++) { const xx = x0 + dx; if (xx >= 1 && xx < W - 1) h[yy * W + xx] += wy * (q - Math.abs(dx)); }
      }
      return;
    }
    const x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) return;
    const fx = x - x0, fy = y - y0, i = y0 * W + x0;
    h[i] += v * (1 - fx) * (1 - fy); h[i + 1] += v * fx * (1 - fy); h[i + W] += v * (1 - fx) * fy; h[i + W + 1] += v * fx * fy;
  }

  // The way it points now, in the world (radians), told every frame: the gas already out moves a frame further
  // along it, each part keeping the way it was thrown; what leaves in this frame is thrown between the old way and
  // the new
  curve(theta: number, dt: number) {
    const n = 16, t = this.turn, d = Number.isNaN(this.last) ? 0 : Math.atan2(Math.sin(this.last - theta), Math.cos(this.last - theta)), shift = Math.min(n, (dt / LAG) * n);
    this.last = theta;
    if (Math.abs(d) > 0.8) { t.fill(0); return; }   // (not a turn: it's another engine, or put somewhere else)
    for (let k = n; k >= 0; k--) {
      const q = k - shift;
      if (q <= 0) t[k] = shift > 0 ? d * (k / shift) : 0;
      else { const i = Math.floor(q), f = q - i; t[k] = (i >= n ? t[n] : t[i] + (t[i + 1] - t[i]) * f) + d; }
    }
  }

  // t: throttle 0..1. vac: how far from its climb's look to its space one, 0..1 (how thin the air is). fast: how far
  // from its pad's look to its climb's, 0..1 (how near the speed it's flying to). The ground, if it's near: gd cells
  // from the nozzle along the ground's normal, and that normal in the grid's own frame (gcos down the axis, gsin
  // across it). cut: what reaches the ground isn't run out along it here, it ends there (fire.ts takes it on)
  step(t: number, vac: number, fast: number, gd: number, gsin: number, gcos: number, cut = false) {
    const { W, H, heat, prev, tmp } = this, sc = this.kind.sc, f = clamp(fast, 0, 1), v = clamp(vac, 0, 1);
    this.dust = 0;
    if (t < 0.02 && !this.lit) return;
    heat.fill(0);
    this.time++; this.tint(f, v);
    // (at full throttle its length creeps from 80% to 125% over 5 s; off full it falls back in a fifth of a second)
    this.full = t > 0.98 ? Math.min(1.25, this.full + 0.45 / 300) : Math.max(0.8, this.full - 0.45 / 12);
    if (t >= 0.02) {
      // its look now: between its three, by its speed and the air
      const P = this.kind.look.pad, C = this.kind.look.climb, S = this.kind.look.space;
      const mix = (k: Num) => { const a = P[k] + (C[k] - P[k]) * f; return a + (S[k] - a) * v; };
      const pulse = 1 + Math.sin(this.time * 0.35) * 0.05 * (1.2 - t) + (Math.random() - 0.5) * 0.12 * (1.3 - t);
      const w100 = clamp((t - 0.85) / 0.15, 0, 1), mouth = 12.8 * sc, half = mouth / 2;
      const L = mix('len') * mouth * (0.08 + 0.92 * t) * pulse * (1 + (this.full - 1) * w100);
      // (throttled right back it's a candle's flame, thin and ending in a point: it fills out and its end opens as it comes up)
      const belly = 1 + (mix('wide') - 1) * (0.35 + 0.65 * t), at = clamp(mix('at'), 0.05, 1), tip = mix('end') * clamp((t - 0.15) / 0.6, 0, 1);
      const flare = Math.max(0.3, mix('flare')), pinch = clamp(mix('pinch'), 0, 0.9);
      const width = (a: number) => {
        let w: number;
        if (a < at || at >= 1) w = 1 + (belly - 1) * (1 - Math.pow(1 - Math.min(1, a / at), flare));
        else { const u = (a - at) / (1 - at); w = belly + (tip - belly) * u * u * (3 - 2 * u); }
        if (pinch > 0) { const q = a / 0.06; w *= 1 - pinch * q * Math.exp(1 - q); }   // (its neck: narrowest a sixteenth of the way along)
        return half * Math.max(0.05, w);
      };
      const nBase = Math.floor(200 + t * 900), n = Math.floor(nBase * Math.min(sc * sc, 3) * this.quality), nCore = Math.floor(n * 0.4), nSheath = Math.max(1, n - nCore);
      const fade = clamp(mix('fade'), 0.05, 1), rag = clamp(mix('rag'), 0, 0.9), wobble = mix('flutter'), bright = 0.7 + 0.3 * t, body = mix('body'), core = mix('core'), tm = this.time;
      const coreL = L * mix('coreLen') * (0.7 + 0.3 * t), coreW = half * mix('coreWide'), taper = mix('coreTaper');
      const peak = Math.pow(clamp((t - 0.25) / 0.75, 0, 1), 1.3) * Math.max(0, mix('shock')), gap = Math.max(2, mix('gap') * mouth * (0.58 + 0.42 * t)), far = clamp(mix('reach'), 0, 1);
      const cx = W / 2, hit = gcos > 0.05 ? gd / gcos : Infinity, near = gd < L * 1.3, ti = -hit * gsin;
      this.L = L;
      // (turned lately, it curves: each part of it aside by all the turning between it and the nozzle)
      const off = this.off, turn = this.turn;
      off[0] = 0;
      for (let k = 0; k < 16; k++) off[k + 1] = off[k] + Math.tan(clamp((turn[k] + turn[k + 1]) / 2, -0.7, 0.7)) * (L / 16);
      const sway = (a: number) => { const q = clamp(a, 0, 1) * 16, i = Math.min(15, q | 0); return off[i] + (off[i + 1] - off[i]) * (q - i); };
      if (isFinite(hit) && hit > -4) this.dust = clamp((L - hit) / (L * 0.6), 0, 1) * Math.min(1, t * 1.5);
      for (let i = 0; i < n; i++) {
        let lat: number, along: number, hot: number, R = 0;
        if (i < nCore) {
          // the flame down its middle: cooling along its length, and by its taper narrowing to a point or spreading with the plume
          const a = Math.random(), wc = coreW * (taper >= 0 ? Math.max(0.08, 1 - taper * a) : 1 - taper * (belly - 1) * a);
          along = a * coreL; lat = (Math.random() + Math.random() - 1) * wc + (Math.random() - 0.5) * a * wobble;
          hot = (core * bright * Math.pow(1 - a, 1.4) * wc * coreL) / nCore;
        } else {
          // the gas round it: even across the outline, a little cooler toward its edges and along it, thinner where
          // it's spread wide; each strand of it ending where its own reach puts it, fading over the last of its length
          const xi = Math.random() * 2 - 1, reach = 1 - rag * (0.5 + 0.3 * Math.sin(xi * 5.3 + tm * 0.11) + 0.2 * Math.sin(xi * 11.9 - tm * 0.19));
          const a = Math.random() * reach, u = Math.max(0, (a / reach - (1 - fade)) / fade), w = width(a);
          along = a * L; lat = xi * w + (Math.random() - 0.5) * 2 * a * wobble;
          hot = (body * bright * (1 - 0.45 * a) * (1 - u * u) * (1 - 0.4 * xi * xi) * Math.pow(half / Math.max(half, w), 0.3) * 2 * w * L * reach) / nSheath;
          R = w > 30 ? 5 : w > 21 ? 4 : w > 14 ? 3 : w > 9 ? 2 : w > 6.5 ? 1 : 0;
        }
        if (peak > 0) lat *= 1 - 0.16 * Math.min(1, peak) * (1 - along / L) * Math.cos((2 * Math.PI * along) / gap);
        let px = lat + sway(along / L), py = along;
        if (near) {
          // (past the ground: out along it, away from where the axis strikes)
          const deep = py * gcos + px * gsin - gd;
          if (deep >= 0 && cut) continue;
          if (deep >= 0) { const tc = px * gcos - py * gsin, to = tc + (tc >= ti ? 1 : -1) * (deep * 1.2 + Math.random() * 2), up = gd - 1 - Math.random() * 2.5; px = gcos * to + gsin * up; py = -gsin * to + gcos * up; }
        }
        this.splat(cx + px, NOZZLE_ROW + py, hot * (0.8 + Math.random() * 0.4), R);
      }
      // shock diamonds: bright cones down the axis, strongest by the nozzle
      if (peak > 0.02) for (let kk = 1; kk <= 80; kk++) {
        const dd = gap * kk * Math.max(0.55, 1 - 0.03 * kk);
        if (dd > L * far || dd > hit - 2) break;
        const fd = peak * (0.1 + (0.02 - 0.1) * Math.min(1, dd / L)), w = Math.max(1.4, width(dd / L) * 0.5), hy = gap * 0.38;
        for (let yy = -Math.ceil(hy * 1.6); yy <= Math.ceil(hy * 0.9); yy++) {
          const hw = yy <= 0 ? w * Math.pow(Math.max(0, (yy + hy * 1.6) / (hy * 1.6)), 0.8) : w * Math.sqrt(Math.max(0, 1 - (yy / (hy * 0.9)) ** 2));
          if (hw < 0.4) continue;
          for (let xx = -Math.ceil(hw); xx <= Math.ceil(hw); xx++) this.splat(cx + xx + sway(dd / L), NOZZLE_ROW + dd + yy, 1.5 * fd * Math.pow(Math.max(0, 1 - Math.abs(xx) / (hw + 0.5)), 0.7) * (0.55 + (0.45 * (yy + hy * 1.6)) / (hy * 2.5)));
        }
      }
      for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) tmp[i] = heat[i] * 0.4 + (heat[i - 1] + heat[i + 1] + heat[i - W] + heat[i + W]) * 0.12 + (heat[i - W - 1] + heat[i - W + 1] + heat[i + W - 1] + heat[i + W + 1]) * 0.03;
      heat.set(tmp);
    }
    // (each frame blended with the ones before: more of them where there's no air, and its few specks are spread wide:
    // a steady glow there, a flicker in air)
    const lut = this.lut, out = this.u32, keep = 0.45 + 0.33 * v;
    let any = false;
    for (let i = 0; i < heat.length; i++) {
      const h = heat[i] * (1 - keep) + prev[i] * keep;
      prev[i] = h;
      const c = PIXEL ? h + BAYER[(((i / W) | 0) & 3) * 4 + (i % W & 3)] * 0.07 : h;
      if (c < 0.05) { out[i] = 0; continue; }
      any = true;
      out[i] = lut[c >= 1.3 ? 255 : (c * 196.15) | 0];
    }
    this.lit = any;
    if (this.picture && (any || t >= 0.02)) this.ctx.putImageData(this.img, 0, 0);
  }
  clear() { this.turn.fill(0); this.last = NaN; this.heat.fill(0); this.prev.fill(0); this.u32.fill(0); this.lit = false; this.ctx.clearRect(0, 0, this.W, this.H); }
}
