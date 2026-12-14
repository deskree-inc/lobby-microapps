// Engine exhaust as a small heat-grid simulation. Each frame about a thousand specks are thrown down the plume's axis
// into the grid, the grid is blurred so they read as gas, and blended with the previous frame so it flickers rather
// than fizzes; each cell's heat then maps to a colour. Near the ground the exhaust spreads sideways.
//
// The shape is specified directly by a Look rather than emerging from the specks. Each engine has one Look per stage:
//   pad    on the platform, in thick air, barely moving
//   climb  ascending at speed, still in air
//   space  out of the air at full speed
// The drawn plume blends from pad to climb with speed, then toward space as the air thins, so editing one stage's
// Look only affects that stage.
//
// Emitted gas keeps the direction the nozzle pointed when it left, so when the engine gimbals or the rocket turns the
// plume curves instead of swinging like a stick; its tail lags LAG seconds behind.
//
// The grid is in the plume's own frame: nozzle at the top middle, axis straight down. The caller rotates and scales
// it onto the screen, so turning costs nothing here. A grid is at most about 33,000 cells; the two full passes a
// frame take a few tenths of a millisecond.

export type Rgb = [number, number, number];
export type Stage = 'pad' | 'climb' | 'space';
export const STAGES: Stage[] = ['pad', 'climb', 'space'];
// Widths and lengths are in nozzle-mouth widths.
export type Look = {
  len: number;        // length at full throttle
  wide: number;       // maximum width
  at: number;         // where the maximum width is, 0 at the nozzle to 1 at the tail (1: it only widens)
  end: number;        // tail width: 0 is a point
  flare: number;      // opening profile: 1 is a straight cone, more is a bell, less leaves straight and opens late
  pinch: number;      // neck just past the mouth, as a share of the width there
  fade: number;       // share of the length the tail fades over
  rag: number;        // tail raggedness: how much shorter the shortest strands are than the longest
  flutter: number;    // sideways wander at the tail, in cells
  body: number;       // gas heat; 0.25 and up draws solid
  core: number;       // extra heat of the central flame
  coreLen: number;    // central flame length, as a share of the plume's
  coreWide: number;   // central flame width at the mouth
  coreTaper: number;  // 1 narrows to a point, 0 keeps its width, below 0 spreads with the plume
  shock: number;      // shock diamond brightness; 0 for none
  gap: number;        // shock diamond spacing
  reach: number;      // how far down the plume the diamonds go, as a share of its length
  alpha: number;      // overall opacity
  cols: Rgb[];        // six colours, coolest to hottest, at the heats in HEATS
};
export type Num = Exclude<keyof Look, 'cols'>;
// Nozzle glow under hard running: seconds to heat up at full thrust and to cool, glow strength, and the colour at
// its hottest (it rises through dull red).
export type Nozzle = { up: number; down: number; glow: number; col: Rgb };
export type KindId = 'main' | 'vac' | 'jet';
export type PlumeKind = { id: KindId; w: number; h: number; sc: number; look: Record<Stage, Look>; nozzle: Nozzle; rev: number };   // rev: bumped when a Look changes

import { clamp } from './math';

const LAG = 0.25;   // seconds for gas to travel from nozzle to tail, so how far the tail lags a turn
const HEATS = [0.05, 0.15, 0.3, 0.45, 0.65, 0.95];   // heat at which each of the six colours sits
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

// Palettes, coolest to hottest. FLAME: sooty red through orange to a yellow-white core. BLUE: cool blue outside, pink
// and hot within. PALE: the capsule's pale blue. GAS: a jet's white gas.
const FLAME: Rgb[] = [[64, 26, 18], [140, 50, 22], [222, 100, 30], [246, 146, 50], [255, 200, 105], [255, 244, 204]];
const BLUE: Rgb[] = [[38, 32, 93], [98, 119, 236], [90, 196, 247], [218, 140, 220], [240, 130, 88], [252, 239, 137]];
const PALE: Rgb[] = [[40, 52, 110], [86, 120, 210], [124, 163, 235], [162, 196, 249], [205, 226, 255], [244, 249, 255]];
const GAS: Rgb[] = [[70, 84, 120], [123, 141, 180], [172, 189, 223], [204, 218, 243], [233, 240, 252], [255, 255, 255]];
// The Look values below are set by eye, not derived.
const look = (n: Omit<Look, 'cols'>, cols: Rgb[]): Look => ({ ...n, cols: cols.map((c) => [...c] as Rgb) });

// Booster: on the pad, a flame that swells mid-length and narrows to a ragged tail; climbing, longer with a hotter
// core and a wide tail; in vacuum, shorter, blue and wide.
export const MAIN: PlumeKind = { id: 'main', w: 128, h: 256, sc: 1, rev: 0, nozzle: { up: 12.5, down: 5, glow: 1, col: [255, 214, 150] },
  look: {
    pad:   look({ len: 9.2, wide: 3.4, at: 0.53, end: 0.9, flare: 1.85, pinch: 0.39, fade: 0.73, rag: 0.68, flutter: 4.85, body: 0.29, core: 0.95, coreLen: 0.62, coreWide: 0.8, coreTaper: 0.7, shock: 1.7, gap: 1.9, reach: 0.85, alpha: 1 }, FLAME),
    climb: look({ len: 11, wide: 2.4, at: 0.65, end: 6.1, flare: 5, pinch: 0.18, fade: 0.55, rag: 0.22, flutter: 5, body: 0.34, core: 2, coreLen: 0.49, coreWide: 1.25, coreTaper: 0.04, shock: 2.9, gap: 2, reach: 0.79, alpha: 1 }, FLAME),
    space: look({ len: 8.1, wide: 3, at: 0.46, end: 3.9, flare: 0.9, pinch: 0, fade: 0.76, rag: 0.69, flutter: 3.3, body: 0.32, core: 0.64, coreLen: 0.34, coreWide: 0.73, coreTaper: 0.06, shock: 2.35, gap: 1.9, reach: 0.81, alpha: 1 }, BLUE),
  } };
// Capsule engine: no flame, pale blue, white at the throat. Landing (slow, in air), long with an open tail; at speed,
// a fan; in vacuum, a steady bell.
export const VAC: PlumeKind = { id: 'vac', w: 64, h: 128, sc: 0.6, rev: 0, nozzle: { up: 8, down: 4, glow: 0.8, col: [255, 214, 150] },
  look: {
    pad:   look({ len: 11.7, wide: 3.2, at: 1, end: 6.7, flare: 5, pinch: 0, fade: 0.51, rag: 0.24, flutter: 5, body: 0.45, core: 2, coreLen: 0.75, coreWide: 1.5, coreTaper: 1, shock: 5, gap: 2.8, reach: 0.52, alpha: 0.75 }, PALE),
    climb: look({ len: 8.8, wide: 3.95, at: 1, end: 1.6, flare: 2.3, pinch: 0, fade: 0.75, rag: 0.41, flutter: 2.5, body: 0.42, core: 1.85, coreLen: 0.77, coreWide: 0.8, coreTaper: 0.7, shock: 3.55, gap: 1.9, reach: 0.85, alpha: 0.75 }, PALE),
    space: look({ len: 8, wide: 3.6, at: 1, end: 3.6, flare: 5, pinch: 0, fade: 0.93, rag: 0, flutter: 0, body: 0.4, core: 0.92, coreLen: 0.45, coreWide: 1.5, coreTaper: 0.69, shock: 0.5, gap: 1.9, reach: 0.85, alpha: 0.75 }, PALE),
  } };
// Capsule side jets: a short puff of white gas, wider in vacuum.
export const JET: PlumeKind = { id: 'jet', w: 32, h: 56, sc: 0.35, rev: 0, nozzle: { up: 8, down: 3, glow: 0.5, col: [255, 214, 150] },
  look: {
    pad:   look({ len: 7.5, wide: 1.95, at: 0.05, end: 1.9, flare: 3.9, pinch: 0, fade: 0.72, rag: 0.32, flutter: 1.8, body: 0.51, core: 0.95, coreLen: 0.85, coreWide: 0.8, coreTaper: 0.7, shock: 4.35, gap: 2.4, reach: 1, alpha: 0.6 }, GAS),
    climb: look({ len: 5.1, wide: 1.3, at: 0.4, end: 0.8, flare: 2, pinch: 0, fade: 0.35, rag: 0.32, flutter: 1.8, body: 0.36, core: 0.95, coreLen: 0.62, coreWide: 0.8, coreTaper: 0.7, shock: 2.5, gap: 1.9, reach: 0.85, alpha: 0.6 }, GAS),
    space: look({ len: 5, wide: 2.45, at: 0.79, end: 3.4, flare: 3.75, pinch: 0, fade: 0.32, rag: 0.1, flutter: 1, body: 0.24, core: 0.95, coreLen: 0.62, coreWide: 0.8, coreTaper: -0.22, shock: 0, gap: 1.9, reach: 0.85, alpha: 0.7 }, GAS),
  } };
export const KINDS: Record<KindId, PlumeKind> = { main: MAIN, vac: VAC, jet: JET };

export const NOZZLE_ROW = 8;   // grid row of the nozzle mouth
export const PIXEL = false;    // true: hard dithered colour bands drawn as blocks

export class Plume {
  readonly kind: PlumeKind; readonly W: number; readonly H: number;
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D; private img: ImageData; private u32: Uint32Array; private lut = new Uint32Array(256);
  private luts: Uint32Array[] = []; private rev = -1; private mf = -1; private mv = -1;
  private heat: Float32Array; private prev: Float32Array; private tmp: Float32Array;
  // For fire.ts, which redraws the plume sharp: displayed heat, the six colours blended between stages, and opacity.
  get shown() { return this.prev; }
  readonly six = new Float32Array(18); alpha = 1;
  private time = 0; private full = 0.8;
  // For 17 points from nozzle to tail: the angle in radians between the current heading and the one each was
  // emitted at; the previous heading; and each point's resulting sideways offset in cells.
  private turn = new Float32Array(17); private last = NaN; private off = new Float32Array(17);
  lit = false;        // anything left to draw
  picture = true;     // false skips the canvas update while the GPU draws the flame from `shown`
  get tailOffset() { return this.off[14]; } // displacement near the flame tip, in plume cells
  L = 0;              // current length, in cells
  dust = 0;           // how hard it hits the ground, 0..1
  quality = 1;        // speck-count multiplier, lowered when frames run long

  constructor(kind: PlumeKind) {
    this.kind = kind; this.W = kind.w; this.H = kind.h;
    this.canvas = document.createElement('canvas'); this.canvas.width = kind.w; this.canvas.height = kind.h;
    this.ctx = this.canvas.getContext('2d')!; this.img = this.ctx.createImageData(kind.w, kind.h); this.u32 = new Uint32Array(this.img.data.buffer);
    const n = kind.w * kind.h;
    this.heat = new Float32Array(n); this.prev = new Float32Array(n); this.tmp = new Float32Array(n);
  }
  // Heat to colour: 256 steps over heat 0..1.3, interpolated between a Look's six colours, or stepped when PIXEL.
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
  // Rebuilds the stage-blended colour table only when the blend moves by 0.02 or a Look changes.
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

  // Adds a speck's heat to the grid: bilinear over four cells, or, where the plume is wide and specks are sparse, a
  // pyramid R cells each way so it reads as gas instead of dots.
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

  // Called every frame with the world heading in radians. Emitted gas advances along the direction it was thrown;
  // gas leaving this frame is spread between the old and new heading.
  curve(theta: number, dt: number) {
    const n = 16, t = this.turn, d = Number.isNaN(this.last) ? 0 : Math.atan2(Math.sin(this.last - theta), Math.cos(this.last - theta)), shift = Math.min(n, (dt / LAG) * n);
    this.last = theta;
    if (Math.abs(d) > 0.8) { t.fill(0); return; }   // too large for a turn: another engine, or moved elsewhere
    for (let k = n; k >= 0; k--) {
      const q = k - shift;
      if (q <= 0) t[k] = shift > 0 ? d * (k / shift) : 0;
      else { const i = Math.floor(q), f = q - i; t[k] = (i >= n ? t[n] : t[i] + (t[i + 1] - t[i]) * f) + d; }
    }
  }

  // t: throttle 0..1. vac: blend from the climb Look to the space Look, 0..1 (how thin the air is). fast: blend from
  // the pad Look to the climb Look, 0..1 (how close to flying speed). Ground, when near: gd cells from the nozzle along
  // the ground normal, which in grid space is gcos along the axis and gsin across it. cut: exhaust that reaches the
  // ground stops there instead of spreading, and fire.ts carries it on.
  step(t: number, vac: number, fast: number, gd: number, gsin: number, gcos: number, cut = false) {
    const { W, H, heat, prev, tmp } = this, sc = this.kind.sc, f = clamp(fast, 0, 1), v = clamp(vac, 0, 1);
    this.dust = 0;
    if (t < 0.02 && !this.lit) return;
    heat.fill(0);
    this.time++; this.tint(f, v);
    // At full throttle the length creeps from 80% to 125% over 5 s; off full it drops back in 0.2 s.
    this.full = t > 0.98 ? Math.min(1.25, this.full + 0.45 / 300) : Math.max(0.8, this.full - 0.45 / 12);
    if (t >= 0.02) {
      // Current Look, blended across the three stages by speed and air.
      const P = this.kind.look.pad, C = this.kind.look.climb, S = this.kind.look.space;
      const mix = (k: Num) => { const a = P[k] + (C[k] - P[k]) * f; return a + (S[k] - a) * v; };
      const pulse = 1 + Math.sin(this.time * 0.35) * 0.05 * (1.2 - t) + (Math.random() - 0.5) * 0.12 * (1.3 - t);
      const w100 = clamp((t - 0.85) / 0.15, 0, 1), mouth = 12.8 * sc, half = mouth / 2;
      const L = mix('len') * mouth * (0.08 + 0.92 * t) * pulse * (1 + (this.full - 1) * w100);
      // Throttled right back it's a thin candle flame ending in a point; it fills out and the tail opens with throttle.
      const belly = 1 + (mix('wide') - 1) * (0.35 + 0.65 * t), at = clamp(mix('at'), 0.05, 1), tip = mix('end') * clamp((t - 0.15) / 0.6, 0, 1);
      const flare = Math.max(0.3, mix('flare')), pinch = clamp(mix('pinch'), 0, 0.9);
      const width = (a: number) => {
        let w: number;
        if (a < at || at >= 1) w = 1 + (belly - 1) * (1 - Math.pow(1 - Math.min(1, a / at), flare));
        else { const u = (a - at) / (1 - at); w = belly + (tip - belly) * u * u * (3 - 2 * u); }
        if (pinch > 0) { const q = a / 0.06; w *= 1 - pinch * q * Math.exp(1 - q); }   // neck, narrowest at 6% of the length
        return half * Math.max(0.05, w);
      };
      const nBase = Math.floor(200 + t * 900), n = Math.floor(nBase * Math.min(sc * sc, 3) * this.quality), nCore = Math.floor(n * 0.4), nSheath = Math.max(1, n - nCore);
      const fade = clamp(mix('fade'), 0.05, 1), rag = clamp(mix('rag'), 0, 0.9), wobble = mix('flutter'), bright = 0.7 + 0.3 * t, body = mix('body'), core = mix('core'), tm = this.time;
      const coreL = L * mix('coreLen') * (0.7 + 0.3 * t), coreW = half * mix('coreWide'), taper = mix('coreTaper');
      const peak = Math.pow(clamp((t - 0.25) / 0.75, 0, 1), 1.3) * Math.max(0, mix('shock')), gap = Math.max(2, mix('gap') * mouth * (0.58 + 0.42 * t)), far = clamp(mix('reach'), 0, 1);
      const cx = W / 2, hit = gcos > 0.05 ? gd / gcos : Infinity, near = gd < L * 1.3, ti = -hit * gsin;
      this.L = L;
      // After a turn the plume curves: each point is offset by all the turning between it and the nozzle.
      const off = this.off, turn = this.turn;
      off[0] = 0;
      for (let k = 0; k < 16; k++) off[k + 1] = off[k] + Math.tan(clamp((turn[k] + turn[k + 1]) / 2, -0.7, 0.7)) * (L / 16);
      const sway = (a: number) => { const q = clamp(a, 0, 1) * 16, i = Math.min(15, q | 0); return off[i] + (off[i + 1] - off[i]) * (q - i); };
      if (isFinite(hit) && hit > -4) this.dust = clamp((L - hit) / (L * 0.6), 0, 1) * Math.min(1, t * 1.5);
      for (let i = 0; i < n; i++) {
        let lat: number, along: number, hot: number, R = 0;
        if (i < nCore) {
          // Central flame: cools along its length and, by its taper, narrows to a point or spreads with the plume.
          const a = Math.random(), wc = coreW * (taper >= 0 ? Math.max(0.08, 1 - taper * a) : 1 - taper * (belly - 1) * a);
          along = a * coreL; lat = (Math.random() + Math.random() - 1) * wc + (Math.random() - 0.5) * a * wobble;
          hot = (core * bright * Math.pow(1 - a, 1.4) * wc * coreL) / nCore;
        } else {
          // Sheath gas: even across the outline, slightly cooler toward the edges and tail, thinner where wide. Each
          // strand ends at its own reach and fades over the last part of the length.
          const xi = Math.random() * 2 - 1, reach = 1 - rag * (0.5 + 0.3 * Math.sin(xi * 5.3 + tm * 0.11) + 0.2 * Math.sin(xi * 11.9 - tm * 0.19));
          const a = Math.random() * reach, u = Math.max(0, (a / reach - (1 - fade)) / fade), w = width(a);
          along = a * L; lat = xi * w + (Math.random() - 0.5) * 2 * a * wobble;
          hot = (body * bright * (1 - 0.45 * a) * (1 - u * u) * (1 - 0.4 * xi * xi) * Math.pow(half / Math.max(half, w), 0.3) * 2 * w * L * reach) / nSheath;
          R = w > 30 ? 5 : w > 21 ? 4 : w > 14 ? 3 : w > 9 ? 2 : w > 6.5 ? 1 : 0;
        }
        if (peak > 0) lat *= 1 - 0.16 * Math.min(1, peak) * (1 - along / L) * Math.cos((2 * Math.PI * along) / gap);
        let px = lat + sway(along / L), py = along;
        if (near) {
          // Below the ground: push it out along the surface, away from where the axis strikes.
          const deep = py * gcos + px * gsin - gd;
          if (deep >= 0 && cut) continue;
          if (deep >= 0) { const tc = px * gcos - py * gsin, to = tc + (tc >= ti ? 1 : -1) * (deep * 1.2 + Math.random() * 2), up = gd - 1 - Math.random() * 2.5; px = gcos * to + gsin * up; py = -gsin * to + gcos * up; }
        }
        this.splat(cx + px, NOZZLE_ROW + py, hot * (0.8 + Math.random() * 0.4), R);
      }
      // Shock diamonds: bright cones down the axis, strongest by the nozzle.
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
    // Blend with previous frames: more persistence in vacuum, where sparse specks are spread wide, for a steady glow;
    // less in air, for flicker.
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
