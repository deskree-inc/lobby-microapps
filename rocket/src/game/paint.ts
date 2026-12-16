import { HeatWake, SHIMMER } from './heatWake';
import { BOOSTER_LEG, CAPSULE_PART, type Shape } from './drawing';
import { Fire, cloudOf, type Rgb } from './fire';
import { CRAFTS, G, K, RHO, approach, exhaust, kneeIndex, legAngle, windAt, worldX, worldY, type Craft, type Ship } from './flight';
import { Fx, type World } from './fx';
import { GAS } from './gas';
import { clamp, smooth } from './math';
import { PAD_THICK, heightAt, strike, surfaceAt, wallsOf, type Land, type Pad, type Surf } from './land';
import { JET, KINDS, MAIN, NOZZLE_ROW, PIXEL, Plume, VAC } from './plume';
import type { Thruster } from './vehicle';

// Renders the game. The sky (stars, haze over the ridge) is drawn once per course; every frame draws the far ridge,
// terrain, pads, craft, engine plumes, debris and night-time sonar, plus the fluid air from fire.ts: exhaust striking
// the surface and spreading along it, vented gas, landing dust and explosions. The air window covers the view plus
// margins, so its fading edges stay off screen; hills and pads are solid walls in it.

// Fog over the hills and glow over the ridge. soft: share of the fog's height over which its top fades out.
export const FOG = { height: 164, base: 10, upper: 13, middle: 90, remaining: 3, lift: 32, blur: 90, glow: 8, soft: 97 };
// A 128 px tile of white grain, each pixel's alpha random up to LOOK.grain; rebuilt when the grain changes.
let tile: { c: HTMLCanvasElement; grain: number } | null = null;
function grainTile() {
  if (tile?.grain === LOOK.grain) return tile.c;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ng = c.getContext('2d')!, px = ng.createImageData(128, 128);
  for (let i = 0; i < px.data.length; i += 4) { px.data[i] = px.data[i + 1] = px.data[i + 2] = 255; px.data[i + 3] = Math.round(Math.random() * LOOK.grain); }
  ng.putImageData(px, 0, 0);
  tile = { c, grain: LOOK.grain };
  return c;
}
// Course look: far ridge opacity at its top and foot (at the course's start and end) and grey level, 0-255; ridge
// edge line; cave darkness and fade-in width, px; sky grain, 0-4 grey levels, to break up banding.
export const LOOK = { ridgeTop: 0.81, ridgeFoot: 0.54, ridgeTopEnd: 0.97, ridgeFootEnd: 0.92, ridgeTopGrey: 15, ridgeFootGrey: 26, ridgeEdge: 0.07, caveDark: 0.87, caveFade: 60, grain: 2 };
// Night flying. all: every pad is dark (1: night). most: maximum darkness, 0 to 1. dusk, dawn: seconds to darken,
// and to brighten after landing. reach: sonar range, m; every: seconds between pings; edge: dot size, px; bright:
// dot brightness, 0 to 1; stays: seconds a dot stays lit. light: engine light radius on the ground, px; warmth: its
// brightness, 0 to 1.5. lamp: how far the target pad's lamp shows in the dark, in sonar ranges; it fades out over
// the next fifth of a range.
export const DARK = { all: 1, most: 1, dusk: 20, dawn: 20, reach: 124, every: 2, edge: 1.5, bright: 0.89, stays: 3.3, light: 99, warmth: 1.15, lamp: 1.3 };
const RAYS = 360;   // directions a sonar ring is traced in, one per degree
export const STARS = 0.25;   // star parallax, as a fraction of ground speed
const EDGE = '#c3cdd0';   // silhouette edge, slightly lighter than LINE
const BG = '#0b0b0b', LINE = '#a7b5b9', HILL = '#000', YELLOW = '#ffd60a', AMBER = '255,159,10', GO = '52,199,89';
const DULL = [96, 14, 8], RED = [226, 72, 24];   // nozzle heat colour ramp, before the nozzle's own hottest colour
const WIDER = 1.25, TALLER = 1.16;               // air window size relative to the view
const CELL = 0.6, MOST = 1280;                   // air cell size, m; max cells across (wider views get bigger cells)
type Drawn = { path: Path2D; src: string; fill?: string; stroke?: string; opacity: number; closed: boolean };
// a craft's drawn parts, the capsule's variant with a heat-shield base, and its outline
type Look = { parts: Drawn[][]; alone: Drawn[] | null; dish: [number, number][]; outline: Float64Array };

// Where the plain outline starts (the main engine) and its height as a multiple of body width, capped at the
// rocket's height. Multiplayer also uses this height for a standing rocket.
const TALL: Partial<Record<string, number>> = { booster: 5.3, capsule: 1.1, mercury: 1.1 };
export function outlineSpan(c: Craft): { y0: number; top: number } {
  const b = c.body;
  let y0 = Infinity;
  for (const T of b.thrusters) if (!T.side) y0 = Math.min(y0, T.y);
  if (!Number.isFinite(y0)) y0 = b.minY;
  return { y0, top: Math.min(b.maxY, y0 + b.core * (TALL[c.kind] ?? 0.93)) };
}

export class Painter {
  readonly fx = new Fx();
  private g: CanvasRenderingContext2D; private sky: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1; private sw = 0;
  scroll = 0;   // px; view offset in a world wider than the view (multiplayer; 0 solo)
  private looks = new Map<Craft, Look>(); private cur: Craft = CRAFTS.apollo; private look: Look;
  private hills = new Path2D();
  // a course's far ridge, scrolling at half speed (none outside courses)
  private ridge: Path2D | null = null;
  private rock: Path2D | null = null; private hollows: { path: Path2D; x0: number; x1: number }[] = [];   // rock over each cave, and each cave's dark interior
  private fire: Fire | null = null; private gpu = false; private owed = 0;
  private win = { x0: 0, y0: 0, cell: 1, gx: 2, gy: 2 }; private cells = new Uint8Array(4);
  private airAt = 0;   // requested centre of the air window in a wide world
  private vac = new Plume(VAC); private jets = [new Plume(JET), new Plume(JET)];
  private hot = new Float32Array(4); private flame: Rgb[] = MAIN.look.pad.cols;
  private cam = { m11: K, m12: 0, m21: 0, m22: -K, tx: 0, ty: 0, k: K, w: 0, h: 0, vx: 0, vy: 0 };
  private t = 0; private sheet = 0; private ship: Ship | null = null;
  private vents: { from: number; to: number; rate: number; y: number; down: number; speed: number; r: number }[] = [];
  private thr0 = 0; private peakU = 0; private cutAt = -99;
  private land: Land | null = null; private pad: Pad | null = null; private surf: Surf = { d: 0, nx: 0, ny: 1, pad: false };
  // ground and air for loose debris (fx.ts)
  readonly world: World = {
    g: G, rho: RHO,
    surface: (x, y, out) => { if (this.land) { const s = surfaceAt(this.land, this.pad, x, y, this.surf); out.d = s.d; out.nx = s.nx; out.ny = s.ny; } else { out.d = 1e9; out.nx = 0; out.ny = 1; } return out; },
  };

  private wake: HeatWake;
  // Multiplayer: other players' rockets as last heard, set by the page each frame, with their names.
  others: { s: Ship; name: string; ready?: boolean }[] = [];
  ui = 1;   // course px per window px: names above rockets are scaled by it to stay 11 px on screen at any zoom
  ready = false;   // the local player pressed R; draws a check after their name
  deep = 0;   // progress through the course, 0 to 1; the far ridge changes with it
  dim = 0;    // darkness, 0 to 1, when flying to a night pad (eased by page.ts)
  private pings: { t: number; x: number; y: number; reach: number; back: number[]; stop: Float32Array }[] = []; private pinged = -Infinity;
  pingsMade = 0;   // sonar pings so far; the page plays a sound for each new one
  // Sonar dots found this flight (x, y, pad; three per dot), and the course map from every flight that landed on a
  // pad (x, y, pad, light-up time; four per dot), which stays lit.
  private mapped: number[] = []; private wasOn: string | null = 'launch';
  private charted: number[] = []; private chartedAt = new Set<number>();
  simple = false;   // multiplayer: every rocket drawn as a plain outline
  private cold = new Float32Array(4);

  // starry: optional canvas for the stars, under the haze, scrolling at STARS of ground speed
  constructor(private back: HTMLCanvasElement, private front: HTMLCanvasElement, wake: HTMLDivElement, private starry?: HTMLCanvasElement) {
    this.wake = new HeatWake(wake);
    this.sky = back.getContext('2d')!; this.g = front.getContext('2d')!;
    this.look = this.lookOf(this.cur);
  }
  // switch the current craft, building its look on first use
  private flying(c: Craft) {
    if (c === this.cur) return;
    this.cur = c; this.look = this.lookOf(c);
  }
  private lookOf(c: Craft): Look {
    const had = this.looks.get(c);
    if (had) return had;
    const look: Look = { parts: c.drawing.shapes.map((list) => list.map((s) => ({ path: new Path2D(s.d), src: s.d, fill: s.fill, stroke: s.stroke, opacity: s.opacity, closed: /z\s*$/i.test(s.d) }))), alone: null, dish: [], outline: new Float64Array(0) };
    if (c.kind === 'capsule') this.shield(c, look, c.drawing.shapes[CAPSULE_PART.capsule]);
    look.outline = this.outlineOf(c, look);
    this.looks.set(c, look);
    return look;
  }
  // The capsule's base ring: the lowest closed four-point stroke, if it is a thin band. Its lower edge is bowed into
  // a heat-shield curve starting a third of the way down each side.
  private shield(c: Craft, look: Look, list: Shape[]) {
    let best = -1, low = -Infinity, top = Infinity, pts: [number, number][] = [];
    list.forEach((sh, i) => {
      if (!sh.stroke || !/z\s*$/i.test(sh.d)) return;
      const p = [...sh.d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m): [number, number] => [Number(m[1]), Number(m[2])]), y1 = Math.max(...p.map((q) => q[1]));
      top = Math.min(top, ...p.map((q) => q[1]));
      if (p.length === 4 && y1 >= low) { low = y1; best = i; pts = p; }
    });
    if (best < 0) return;
    const y0 = Math.min(...pts.map((q) => q[1])), y1 = low, up = pts.filter((q) => q[1] < (y0 + y1) / 2).sort((a, b) => a[0] - b[0]), dn = pts.filter((q) => q[1] >= (y0 + y1) / 2).sort((a, b) => a[0] - b[0]);
    if (up.length !== 2 || dn.length !== 2 || y1 - y0 > (y1 - top) * 0.25) return;
    const f = 0.3, yr = y0 + (y1 - y0) * f, xl = up[0][0] + (dn[0][0] - up[0][0]) * f, xr = up[1][0] + (dn[1][0] - up[1][0]) * f, mx = (xl + xr) / 2, cy = 2 * y1 - yr, D = c.drawing;
    look.alone = look.parts[CAPSULE_PART.capsule].map((d, i) => (i === best ? { ...d, path: new Path2D(`M${up[0][0]} ${y0}L${up[1][0]} ${y0}L${xr} ${yr}Q${mx} ${cy} ${xl} ${yr}Z`) } : d));
    for (let i = 0; i <= 10; i++) { const u = i / 10, x = (1 - u) * (1 - u) * xr + 2 * u * (1 - u) * mx + u * u * xl, y = (1 - u) * (1 - u) * yr + 2 * u * (1 - u) * cy + u * u * yr; look.dish.push([(x - D.cx) * D.scale, (D.feet - y) * D.scale]); }
  }
  // convex hull in the craft's frame, anticlockwise; for the capsule, the dish replaces the flat ring's corners
  private outlineOf(c: Craft, look: Look) {
    const b = c.body, p: [number, number][] = [], dish = look.dish.length > 0;
    for (let i = 0; i < b.hull.length; i += 2) if (!dish || b.hull[i + 1] > b.minY + 0.05) p.push([b.hull[i], b.hull[i + 1]]);
    if (dish) p.push(...look.dish);
    p.sort((a, c) => a[0] - c[0] || a[1] - c[1]);
    const turn = (o: number[], a: number[], c: number[]) => (a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0]);
    const lo: [number, number][] = [], hi: [number, number][] = [];
    for (const q of p) { while (lo.length >= 2 && turn(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && turn(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
    return Float64Array.from(lo.slice(0, -1).concat(hi.slice(0, -1)).flat());
  }
  // outline at height y in the craft's frame: centre and half-width
  private across(y: number): [number, number] {
    const O = this.look.outline;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < O.length; i += 2) {
      const j = (i + 2) % O.length, x0 = O[i], y0 = O[i + 1], x1 = O[j], y1 = O[j + 1];
      if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
      const x = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
      lo = Math.min(lo, x); hi = Math.max(hi, x);
    }
    return lo > hi ? [0, 0] : [(lo + hi) / 2, (hi - lo) / 2];
  }
  private dirAt(s: Ship, dx: number, dy: number): [number, number] { const c = Math.cos(s.a), n = Math.sin(s.a), l = Math.hypot(dx, dy) || 1; return [(dx * c + dy * n) / l, (-dx * n + dy * c) / l]; }

  // sw: sky width, as wide as the world; the page slides it under the view
  resize(w: number, h: number, dpr: number, sw = w) {
    this.wake.clear();
    this.w = this.cam.w = w; this.h = this.cam.h = h; this.dpr = dpr; this.sw = sw;
    this.front.width = Math.round(w * dpr); this.front.height = Math.round(h * dpr);
    // Canvases max out at 32767 px and a wider one draws nothing. The soft sky is rendered at reduced resolution to stay
    // within 16384 px and scaled up.
    this.sd = Math.min(dpr, 16384 / Math.max(1, sw));
    this.back.width = Math.round(sw * this.sd); this.back.height = Math.round(h * this.sd);
    if (this.starry) { this.starry.width = Math.round((w + (sw - w) * STARS) * dpr); this.starry.height = Math.round(h * dpr); }
  }
  private sd = 1;   // sky canvas pixels per CSS px
  private backed: Land | null = null;   // course the backdrop was built for
  dispose() { this.wake.dispose(); this.fire?.dispose(); this.fire = null; }
  // terrain cratered at x, r metres across: rebuild its path and the air's walls; the sky glow is left as is
  dent(l: Land, x: number, r: number) {
    this.arcs = new WeakMap(); this.fx.wake(x, r);
    const h = this.h, n = l.top.length - 1, hills = new Path2D();
    hills.moveTo(-40, h + 40);
    for (let i = -40; i <= n + 40; i += 2) hills.lineTo(i, h - l.top[Math.min(n, Math.max(0, i))] * l.k);
    hills.lineTo(Math.max(this.w, n) + 40, h + 40); hills.closePath();
    this.hills = hills;
    this.walls(this.pad);
  }

  // Rebuild the static layers on a new game or resize. The terrain profile also bounds the air simulation.
  backdrop(l: Land) {
    const w = this.w, h = this.h, n = l.top.length - 1, fresh = l !== this.backed;
    this.land = this.backed = l;
    // 40 px past the sides and bottom, so screen shake never shows an edge
    const hills = new Path2D();
    hills.moveTo(-40, h + 40);
    for (let i = -40; i <= n + 40; i += 2) hills.lineTo(i, h - l.top[Math.min(n, Math.max(0, i))] * l.k);   // level past the sides, matching heightAt
    hills.lineTo(Math.max(w, n) + 40, h + 40); hills.closePath();
    this.hills = hills;
    this.depth(l);
    this.drawSky();
    // Air window: covers the world when it fits the view. In a wider world it is view-sized and scrolls, so cells stay
    // as fine as solo.
    const wide = l.w * l.k > w + 1, wm = (wide ? w / l.k : l.w) * WIDER, cell = Math.max(CELL, wm / MOST), gx = 2 * Math.ceil(wm / cell / 2), gy = 2 * Math.ceil((l.h * TALLER) / (wm / gx) / 2), hm = gy * (wm / gx);
    // a new course clears the sonar map and wreckage; the same course at a new size keeps them
    if (fresh) { this.mapped = []; this.found.clear(); this.charted = []; this.chartedAt.clear(); this.pings = []; this.fx.pieces.length = 0; }
    this.fire?.dispose();
    const F = (this.fire = new Fire(gx, gy, 2));
    F.timing = this.timed;
    this.fx.fluid = F.ok;
    this.airAt = wide ? (this.scroll + w / 2) / l.k : l.w / 2;
    F.place(this.airAt, hm / 2, 0, 1, wm, hm, false, 1, 0, 0, 'dust');
    F.floor = (x) => heightAt(l, x);
    this.win = { x0: this.airAt - wm / 2, y0: 0, cell: wm / gx, gx, gy };
    this.cells = new Uint8Array(gx * gy);
    this.walls(this.pad);
  }
  private depth(l: Land) {
    this.ridge = null; this.rock = null; this.hollows = [];
    if (!l.course) return;
    const h = this.h, n = l.top.length - 1;
    if (l.roof && l.cap && l.caves) {
      const rock = new Path2D(), k = l.k, roof = l.roof, cap = l.cap;
      for (const c of l.caves) {
        const i0 = Math.ceil(c.x0 * k), i1 = Math.min(n - 1, Math.floor(c.x1 * k)), dark = new Path2D();
        rock.moveTo(i0, h - roof[i0] * k);
        for (let i = i0 + 1; i <= i1; i++) rock.lineTo(i, h - roof[i] * k);
        for (let i = i1; i >= i0; i--) rock.lineTo(i, h - cap[i] * k);
        rock.closePath();
        // cave interior: from the roof down, under it only so it has no open edge; fades in from each end
        dark.moveTo(i0, h - roof[i0] * k);
        for (let i = i0; i <= i1; i++) dark.lineTo(i, h - roof[i] * k);
        dark.lineTo(i1, h + 40); dark.lineTo(i0, h + 40); dark.closePath();
        this.hollows.push({ path: dark, x0: i0, x1: i1 });
      }
      this.rock = rock;
    }
    // Far ridge, about 30% to 58% of the height, wide enough for parallax across the world: layered value noise with
    // occasional rounded summits, and a rough edge that comes and goes along its length.
    let seed = 0; for (let i = 0; i < n; i += 97) seed = (seed * 31 + Math.round(l.top[i] * 100)) >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const span = this.w + Math.max(0, n - this.w) * 0.5 + 80;
    const noise = (every: number) => {   // smooth value noise, 0 to 1, a new level every so many px
      const at = Array.from({ length: Math.ceil((span + 80) / every) + 2 }, rnd);
      return (x: number) => { const u = (x + 40) / every, i = Math.floor(u), f = u - i, e = f * f * (3 - 2 * f); return at[i] + (at[i + 1] - at[i]) * e; };
    };
    const broad = noise(520), mid = noise(190), peaks = noise(240), lumpy = noise(70), fine = noise(23), finer = noise(9), rough = noise(640), sharp = noise(900);
    const ridge = new Path2D();
    ridge.moveTo(-40, h + 40);
    for (let x = -40; x <= span; x += 2) {
      const r = 0.15 + 1.35 * rough(x) ** 1.5, p = 1 - (2 * peaks(x) - 1) ** 2;   // p: a rounded rise with no point
      let v = h * (0.3 + 0.2 * broad(x) + 0.08 * mid(x)) + h * 0.12 * p ** 2 * sharp(x) ** 2 * (0.5 + mid(x));
      v += r * h * (0.022 * (lumpy(x) - 0.5) + 0.009 * (fine(x) - 0.5) + 0.004 * (finer(x) - 0.5));
      ridge.lineTo(x, h - v);
    }
    ridge.lineTo(span, h + 40); ridge.closePath();
    this.ridge = ridge;
  }
  relook() { this.grained = null; this.drawSky(); }   // a tuning value changed
  private grained: { p: CanvasPattern; d: number } | null = null;
  private drawSky() {
    const settings = FOG;
    const l = this.land;
    if (!l) return;
    const g = this.sky, d = this.sd, ds = this.starry ? this.dpr : d, w = this.sw, h = this.h, hills = this.hills;
    const st = this.starry?.getContext('2d') ?? g, sw = this.starry ? this.starry.width / ds : w;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    st.setTransform(ds, 0, 0, ds, 0, 0); st.fillStyle = BG; st.fillRect(0, 0, sw, h);
    for (let i = 0; i < l.stars.length; i += 5) {
      const [x, y, radius, light, colour] = l.stars.subarray(i, i + 5);
      if (x > sw + 4) continue;
      st.globalAlpha = light;
      st.fillStyle = colour < 0.2 ? '#ffdfbf' : colour > 0.65 ? '#cddfff' : '#f1f4fa';
      if (light > 0.55) { st.shadowBlur = 2.8 * ds; st.shadowColor = st.fillStyle; }
      st.beginPath(); st.arc(x, y, radius, 0, Math.PI * 2); st.fill();
      st.shadowBlur = 0;
    }
    st.globalAlpha = 1;
    g.globalAlpha = 1;
    // low mist held by the ridge; a fainter upper wash fading to one height across the view
    const crest = h - l.peak * l.k, ceiling = crest - settings.height / 100 * Math.max(180, crest - h * 0.45);
    // a wash's strength up its height, eased to zero over the top `soft` share so it has no edge
    const soft = settings.soft / 100;
    const ease = (t: number) => (soft <= 0 ? 1 : 1 - smooth(0, 1, (t - (1 - soft)) / soft));
    const ramp = (from: number, to: number, at: (t: number) => number) => {
      const wash = g.createLinearGradient(0, from, 0, to);
      for (let i = 0; i <= 32; i++) { const t = i / 32; wash.addColorStop(t, `rgba(255,255,255,${Math.max(0, at(t) * ease(t))})`); }
      return wash;
    };
    const mid = settings.middle / 100, left = settings.remaining / 100;
    const upper = (ctx: CanvasRenderingContext2D, alpha: number) => {
      ctx.fillStyle = ramp(crest, ceiling, (t) => alpha * (t < mid ? 1 + (left - 1) * (t / mid) : left * (1 - (t - mid) / (1 - mid))));
      ctx.fillRect(0, ceiling, w, h - ceiling);
    };
    g.fillStyle = ramp(h, ceiling, (t) => (settings.base / 100) * (1 - t));
    g.fillRect(0, ceiling, w, h - ceiling);
    upper(g, settings.upper / 100);
    g.save(); g.translate(0, -settings.lift); g.filter = `blur(${settings.blur * d}px)`; g.fillStyle = `rgba(255,255,255,${settings.glow / 100})`; g.fill(hills); if (this.rock) g.fill(this.rock); g.restore();
    // Grain: random per-pixel lightening so slow fades don't band. Laid over the haze, since white into white has no
    // effect.
    if (LOOK.grain > 0) {
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = g.createPattern(grainTile(), 'repeat')!; g.fillRect(0, 0, this.back.width, this.back.height); g.restore();
    }
  }
  // solid cells in the air: hills and the current pad (call again when a pad appears or goes)
  walls(pad: Pad | null) {
    this.pad = pad;
    const l = this.land, W = this.win;
    if (l && this.fire?.ok) this.fire.wall(wallsOf(l, pad, W.gx, W.gy, W.x0, W.y0, W.cell, this.cells));
  }

  // advance loose debris by dt of game time
  step(dt: number) { this.fx.step(dt, this.world); }
  // GPU times (ms) for the air's steps and draws since last asked
  airTiles() { return this.fire?.tiles ?? null; }
  airMs() { const F = this.fire; if (!F) return { step: [], draw: [] }; const got = F.spent; F.spent = { step: [], draw: [] }; return got; }
  private timed = false;
  timing(on: boolean) { this.timed = on; if (this.fire) { this.fire.timing = on; this.fire.spent = { step: [], draw: [] }; } }

  // ---- flight events ----

  // Explosion where it struck: the air's blast, thrown out from that surface, and the craft in pieces. At a side of
  // the view there's no surface, so it goes off in the air in all directions and pieces fly straight out.
  explode(s: Ship) {
    const l = this.land, F = this.fire, h = s.hit;
    if (!l || !h) return;
    if (h.side) {
      if (F?.ok) { F.boom(h.x, h.y, 1, false); F.lampAt(h.x, h.y); this.flame = MAIN.look.pad.cols; }
      this.fx.explode({ x: s.x, y: s.y, vx: s.vx, vy: s.vy, a: s.a }, s.craft.body, s.mass, -h.side, 0, 1, 1, true);
      this.vents.length = 0;
      return;
    }
    const S = surfaceAt(l, this.pad, h.x, h.y, this.surf), nx = S.nx, ny = S.ny, gx = h.x - nx * S.d, gy = h.y - ny * S.d;
    if (F?.ok) { F.boom(gx, gy, 1, true, nx, ny); F.lampAt(gx, gy); this.flame = MAIN.look.pad.cols; }
    this.fx.explode({ x: s.x, y: s.y, vx: 0, vy: 0, a: s.a }, s.craft.body, s.mass, nx, ny, 1, 1, false);
    this.vents.length = 0;
  }
  // Gas vented from both sides for a second or two, tapering: after engine cut (with the hiss) and after touchdown.
  gas(what: 'cut' | 'land', much = 1) {
    const t = this.t, y = this.cur.body.minY + 0.8;
    if (what === 'cut') this.vents.push({ from: t + 0.5, to: t + 1.5, rate: 7 * much, y, down: 0.2, speed: 12, r: 0.7 });
    else { this.fire?.wake(3); this.vents.push({ from: t + 1.1, to: t + 2.9, rate: 7, y, down: 0.05, speed: 9, r: 0.6 }); }
  }
  // Touchdown on a hill: dust thrown out along the ground under each foot, scaled by impact speed. Not called for pads.
  grit(s: Ship) {
    const F = this.fire, l = this.land;
    if (!F?.ok || !l) return;
    F.wake(3);
    const hard = clamp(s.came / 6, 0.25, 1);
    for (let i = 0; i < s.craft.legs.length; i++) {
      const bx = s.points[2 * i], by = s.points[2 * i + 1];
      const x = worldX(s, bx, by), y = worldY(s, bx, by), S = surfaceAt(l, this.pad, x, y, this.surf), ux = S.nx, uy = S.ny, tx = uy, ty = -ux, x0 = x + ux * 0.7, y0 = y + uy * 0.7;
      F.blast(x0, y0, 1.5, 0, 0.8 * hard, 5 * hard, 0, 0.8);
      for (let side = -1; side <= 1; side += 2) F.jet(x0 + tx * side * 0.4, y0 + ty * side * 0.4, x0 + tx * side * 2.6, y0 + ty * side * 2.6, 0.8, tx * side * 13 * hard + ux * 2, ty * side * 13 * hard + uy * 2, 0, 0.75 * hard, 0.6, 0, 0.1);
    }
  }

  // ---- a frame ----

  private screen() { const d = this.dpr; this.g.setTransform(d, 0, 0, d, 0, 0); }
  private sx(x: number) { return this.cam.m11 * x + this.cam.tx; }
  private sy(y: number) { return this.cam.m22 * y + this.cam.ty; }

  // dt: game time elapsed; t: wall-clock time, for the pad lamp
  frame(dt: number, l: Land, pad: Pad | null, s: Ship, t: number) {
    this.flying(s.craft);
    // a new ship or craft: nozzles cold, no ground sheet yet
    if (s !== this.ship) { this.ship = s; this.hot.fill(0); this.sheet = 0; }
    const g = this.g, d = this.dpr, c = this.cam, { w, h } = this, F = this.fire;
    this.t += dt; this.land = l;
    // screen shake moves everything but the sky
    const shake = this.fx.shake;
    c.tx = (Math.random() - 0.5) * shake - this.scroll; c.ty = h + (Math.random() - 0.5) * shake;
    this.screen();
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, w, h);
    if (this.ridge) {
      // far ridge: half parallax, in the haze so what's behind shows faintly
      g.setTransform(d, 0, 0, d, d * (c.tx + this.scroll * 0.5), d * (c.ty - h));
      const haze = g.createLinearGradient(0, h * 0.35, 0, h);
      const L = LOOK, grey = (v: number, a: number) => `rgba(${v},${v + 1},${v + 2},${a})`;
      const f = this.deep, top = L.ridgeTop + (L.ridgeTopEnd - L.ridgeTop) * f, foot = L.ridgeFoot + (L.ridgeFootEnd - L.ridgeFoot) * f;
      haze.addColorStop(0, grey(L.ridgeTopGrey, top)); haze.addColorStop(1, grey(L.ridgeFootGrey, foot));
      // at night it is opaque and night-coloured like the ground: no stars through it, no edge line
      if (this.dim > 0) { const v = Math.round(11 * this.dim); g.globalAlpha = this.dim; g.fillStyle = `rgb(${v},${v},${v})`; g.fill(this.ridge); }
      g.globalAlpha = 1 - this.dim; g.fillStyle = haze; g.fill(this.ridge);
      // grain over the ridge too, pixel-aligned and scrolling with it, so its fade doesn't band
      if (LOOK.grain > 0) {
        if (!this.grained || this.grained.d !== d) { const p = g.createPattern(grainTile(), 'repeat')!; p.setTransform(new DOMMatrix([1 / d, 0, 0, 1 / d, 0, 0])); this.grained = { p, d }; }
        g.fillStyle = this.grained.p; g.fill(this.ridge);
      }
      if (L.ridgeEdge > 0) { g.lineWidth = 1; g.strokeStyle = `rgba(167,181,185,${L.ridgeEdge})`; g.stroke(this.ridge); }
    }
    if (this.hollows.length) {
      g.setTransform(d, 0, 0, d, d * c.tx, d * (c.ty - h));
      for (const o of this.hollows) {
        const fade = g.createLinearGradient(o.x0, 0, o.x1, 0), e = Math.min(0.45, Math.max(0.001, LOOK.caveFade) / (o.x1 - o.x0)), a = LOOK.caveDark;
        fade.addColorStop(0, 'rgba(9,10,10,0)'); fade.addColorStop(e, `rgba(9,10,10,${a})`); fade.addColorStop(1 - e, `rgba(9,10,10,${a})`); fade.addColorStop(1, 'rgba(9,10,10,0)');
        g.fillStyle = fade; g.fill(o.path);
      }
    }
    this.fx.draw(g, c, false);
    this.gpu = !!F && F.begin(w, h, d); F?.tick(dt);
    this.burn(dt, s);
    if (!s.dead) this.craft(s, l, pad, dt, true); else this.wake.frame(dt, SHIMMER, null);
    this.engines(l, pad, dt);
    this.lay();
    g.setTransform(d, 0, 0, d, d * c.tx, d * (c.ty - h));
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    if (l.wrecks) this.wrecks(l);
    // at night the ground matches the sky and shows only where the stars stop
    const v = Math.round(11 * this.dim);
    g.fillStyle = v ? `rgb(${v},${v},${v})` : HILL; g.fill(this.hills);
    if (this.rock) g.fill(this.rock);
    // multiplayer launches from a grey ground pad, not the deck; only the landing pad is yellow
    if (l.past) for (const p of l.past) this.slab(p as Pad, t, null, l, true);   // pads left behind: grey, like the one launched from
    if ((l.launch as Pad).ground) this.slab(l.launch as Pad, t, null, l, true); else this.launchDeck(l, t);
    this.cave = s.dead ? 0 : this.caveAt(l, s);
    this.glowAt.a = 0; this.track(s, t);
    if (Math.max(this.dim, this.cave) > 0.01) this.dark(l, pad, s, t);
    this.fx.dark = Math.max(this.dim, this.cave); this.fx.lit = this.litAt;
    if (pad) this.slab(pad, t, s, l);
    for (const o of this.others) if (!o.s.dead) this.other(o.s);
    if (!s.dead) {
      this.hull(s);
      this.breathe(s, dt);
      if (F?.ok && F.live > 0.5) this.body(s, F, 0.85);
    }
    this.screen(); this.fx.draw(g, c, true);
    this.names(s);
    g.globalCompositeOperation = 'source-over';
    if (this.fx.flash > 0.02) { g.globalAlpha = Math.min(1, this.fx.flash); g.fillStyle = '#fff0cd'; g.fillRect(0, 0, w, h); g.globalAlpha = 1; }
  }

  // Step the air and draw it to its canvas, with burning wreck pieces: each drags air and leaves fire and smoke while
  // flying, and keeps burning where it lands.
  private burn(dt: number, s: Ship) {
    const F = this.fire, l = this.land, down = !!s.on || s.dead;
    if (!F?.ok || !l) return;
    // follow the view in a wide world; walls are re-sent for the new position once the air is in use
    if (l.w * l.k > this.w + 1) { const want = (this.scroll + this.w / 2) / l.k; F.pan(want - this.airAt); this.airAt = want; }
    const rewall = () => { const x0 = F.x - (this.win.cell * this.win.gx) / 2; if (F.live > 0 && Math.abs(x0 - this.win.x0) > 1e-6) { this.win.x0 = x0; this.walls(this.pad); } };
    rewall();
    F.dial.lasts = down ? GAS.padLasts : GAS.climbLasts; F.dial.falls = down ? GAS.padFalls : GAS.climbFalls;
    if (F.live <= 0) {
      if (!this.fx.pieces.some((p) => p.rest && p.burns && p.fuel > 0)) return;
      F.wake(1);
    }
    let burning = false;
    for (const p of this.fx.pieces) {
      if (!p.burns || p.fuel <= 0) continue;
      burning = true;
      if (!F.holds(p.x, p.y, 0.03)) continue;
      // a flame the size of the piece, dying over its last two seconds of fuel: dragged while flying, rising at rest
      const r = clamp(p.rad * 0.45, 0.8, 2.4) * p.k, lit = Math.min(1, p.fuel / 2) * p.opacity;
      if (!p.rest) F.jet(p.x, p.y, p.x, p.y, r, p.vx, p.vy, 0.9 * lit, 0.5, 0.5);
      else F.jet(p.x, p.y, p.x, p.y + r, r, 0, 9, 0.95 * lit, 0.45 * lit, 0.25);
    }
    // wreck fire fully out: the air reverts to the engine's dust
    if (F.blown && !burning) F.calm();
    this.owed += dt;
    if (this.owed >= 1 / 62) { F.step(this.owed, RHO); this.owed = 0; }
    rewall();
    if (this.gpu) F.draw(this.cam, this.flame);
  }
  // Composite the air canvas (and engine flames) under the craft, copying only the drawn region.
  private lay() {
    const g = this.g, F = this.fire;
    if (!F || !this.gpu || !F.used) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.imageSmoothingEnabled = true;
    const [x0, y0, x1, y1] = F.dirty, rx = this.front.width / F.canvas.width, ry = this.front.height / F.canvas.height;
    if (x1 > x0 && y1 > y0) g.drawImage(F.canvas, x0, y0, x1 - x0, y1 - y0, x0 * rx, y0 * ry, (x1 - x0) * rx, (y1 - y0) * ry);
  }

  // Other players' engines, run like the local craft's, each with its own plumes and nozzle heat, all feeding one air.
  private engines(l: Land, pad: Pad | null, dt: number) {
    for (const o of this.others) {
      if (o.s.dead) continue;
      let k = this.kits.get(o.s);
      if (!k) { k = { vac: new Plume(VAC), jets: [new Plume(JET), new Plume(JET)], hot: new Float32Array(4), sheet: 0 }; this.kits.set(o.s, k); }
      const vac = this.vac, jets = this.jets, hot = this.hot, sheet = this.sheet, flame = this.flame;
      this.vac = k.vac; this.jets = k.jets; this.hot = k.hot; this.sheet = k.sheet;
      this.craft(o.s, l, pad, dt, false);
      k.sheet = this.sheet;
      this.vac = vac; this.jets = jets; this.hot = hot; this.sheet = sheet; this.flame = flame;
    }
  }
  private kits = new WeakMap<Ship, { vac: Plume; jets: Plume[]; hot: Float32Array<ArrayBuffer>; sheet: number }>();
  // A craft's thrusters: for each, its nozzle and exhaust direction, what that line hits within 120 m and the surface's
  // slope, and its plume stepped (cut at the surface for main engines; the air takes over there). Main engines near the
  // ground drive a jet through the air and a hot, dusty sheet out along the surface both ways; side jets don't. The heat
  // shimmer follows the strongest main engine.
  private craft(s: Ship, l: Land, pad: Pad | null, dt: number, own: boolean) {
    const g = this.g, c = this.cam, b = s.craft.body, F = this.fire, cs = Math.cos(s.a), sn = Math.sin(s.a), S = this.surf, d = this.dpr;
    const fast = smooth(0.05, 0.65, Math.hypot(s.vx, s.vy) / 300);   // blend from landing look to speed look; complete near 200 m/s, which play never reaches
    let jet = 0, struck = false, flamed = false, shim = -1, shimX = 0, shimY = 0, shimDx = 0, shimDy = 0, clear = 0;
    for (let i = 0; i < b.thrusters.length; i++) {
      const T = b.thrusters[i], u = s.lvl[i], pl = T.plume === 'vac' ? this.vac : this.jets[jet++ & 1], out = T.width * 0.75;
      const [ex, ey] = exhaust(s, T), bx = T.x + ex * out - s.mass.cx, by = T.y + ey * out - s.mass.cy, nx = s.x + bx * cs + by * sn, ny = s.y - bx * sn + by * cs;
      const wx = ex * cs + ey * sn, wy = -ex * sn + ey * cs, lx = wy, ly = -wx, cell = T.width / (12.8 * pl.kind.sc);
      const far = u > 0.002 || pl.lit ? strike(l, pad, nx, ny, wx, wy, 120, S) : -1, met = far >= 0, ux = met ? S.nx : 0, uy = met ? S.ny : 1, onPad = met && S.pad;
      const facing = met ? -(wx * ux + wy * uy) : 0, gcos = facing > 0.05 ? facing : 0, gsin = gcos ? -(lx * ux + ly * uy) : 0, gd = gcos ? (far * gcos) / cell : 1e9;
      const wet = !!F?.ok && !T.side;
      pl.curve(Math.atan2(wx, wy), dt);
      pl.picture = !(this.gpu && this.fire?.ok); pl.step(u, 0, fast, gd, gsin, gcos, wet);
      if (!T.side && u > shim) {
        // shimmer starts where the flame ends, or a third of the way to nearer ground, so hot air shows low over it
        const start = Math.min(pl.L * cell * (14 / 16), met ? far / 3 : Infinity), bend = pl.tailOffset * cell;
        shim = u; shimX = this.sx(nx + wx * start + lx * bend); shimY = this.sy(ny + wy * start + ly * bend); shimDx = wx; shimDy = -wy; clear = met ? (far - start) * K : Infinity;
      }
      let hits = false;
      if (F && wet && u > 0.02 && gcos > 0.2 && far * gcos < 120) {
        const ix = nx + wx * far, iy = ny + wy * far, W = T.width, tx = uy, ty = -ux, Kc = cloudOf('dust');
        // dust raised: little off a pad, a lot off bare ground
        const hit = pl.dust * (onPad ? 0.35 : 1.3);
        const reach = Math.min(far - W * 0.7, pl.L * cell * 1.15), vj = 110 + 190 * u, hx = ix + ux * W * 0.22, hy = iy + uy * W * 0.22;
        if (reach > W * 0.2) F.jet(nx + wx * W * 0.15, ny + wy * W * 0.15, nx + wx * reach, ny + wy * reach, W * 0.44, wx * vj, wy * vj, 0, 0, 0.9, 0, 0, 2);
        // hottest where it strikes, cooling as it spreads
        if (hit > 0.02) F.jet(ix + ux * W * 0.5, iy + uy * W * 0.5, ix + ux * W * 0.12, iy + uy * W * 0.12, W * 0.4, wx * vj * 0.3, wy * vj * 0.3, 1.7 * hit, 0.2, 0.8);
        // the ground sheet's front: grows from the jet's foot at most of the sheet's speed, up to five nozzle widths
        this.sheet = Math.min(W * 5, this.sheet + Math.max(40, (70 + 150 * u) * hit * Kc.blast * 0.6) * dt);
        if (hit > 0.02) for (let side = -1; side <= 1; side += 2) {
          const vw = (70 + 150 * u) * hit * Kc.blast, near = Math.min(1.1, Math.max(0.3, this.sheet / W));
          F.jet(hx + tx * side * W * 0.1, hy + ty * side * W * 0.1, hx + tx * side * W * near, hy + ty * side * W * near, W * 0.26, tx * side * vw, ty * side * vw, 1.2 * hit, 0.5, 0.85);
        }
        F.lampAt(ix, iy);
        if (!F.blown && !flamed) { this.flame = pl.kind.look.pad.cols; flamed = true; }   // fire takes the first engine's colours, unless something has exploded there
        hits = struck = true;
      }
      // nozzle heats above half thrust, more the harder; cools otherwise
      const N = pl.kind.nozzle, want = Math.pow(clamp((u - 0.5) / 0.5, 0, 1), 1.5);
      this.hot[i] += (want - this.hot[i]) * (1 - Math.exp(-dt / Math.max(0.1, want > this.hot[i] ? N.up : N.down)));
      // clear of the ground, the exhaust still pushes existing cloud along; it doesn't keep the air alive on its own
      if (F?.ok && !T.side && !hits && u > 0.05 && F.live > 0) { const was = F.live, reach = Math.min(pl.L * cell, 52), vj = 110 + 190 * u; F.jet(nx + wx * T.width * 0.4, ny + wy * T.width * 0.4, nx + wx * reach, ny + wy * reach, T.width * 0.5, s.vx + wx * vj, s.vy + wy * vj, -1, 0, 0.8, 0, 0, 2); F.live = was; }
      if (!pl.lit) continue;
      const a11 = c.m11 * lx * cell, a21 = c.m22 * ly * cell, a12 = c.m11 * wx * cell, a22 = c.m22 * wy * cell;
      const px = this.sx(nx), py = this.sy(ny);
      // draw sharp on the air canvas, or fall back to the plume's own bitmap without GPU support
      if (this.gpu && F && F.flame(pl.shown, pl.W, pl.H, NOZZLE_ROW, a11, a21, a12, a22, px, py, pl.six, pl.alpha, gd, gsin, gcos)) continue;
      g.setTransform(d * a11, d * a21, d * a12, d * a22, d * px, d * py);
      g.globalCompositeOperation = 'lighter'; g.imageSmoothingEnabled = !PIXEL;
      g.drawImage(pl.canvas, -pl.W / 2, -NOZZLE_ROW);
      g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = true;
    }
    if (own) this.wake.frame(dt, SHIMMER, shim < 0.045 ? null : { x: shimX, y: shimY, dx: shimDx, dy: shimDy, thrust: shim, clearance: clear });
    // nothing striking the ground: the sheet's front shrinks back
    if (!struck) this.sheet = Math.max(0, this.sheet - 40 * dt);
  }

  // The craft as an obstacle in the air, moving with it so flow goes around and closes behind: three thick strokes up
  // its middle, each as wide as the body there, plus a slab across its base. Doesn't keep the air alive on its own.
  private body(s: Ship, F: Fire, firm: number) {
    const b = s.craft.body, mid = (b.minX + b.maxX) / 2, half = b.core / 2, was = F.live;
    const put = (x0: number, y0: number, x1: number, y1: number, r: number) => F.jet(worldX(s, x0, y0), worldY(s, x0, y0), worldX(s, x1, y1), worldY(s, x1, y1), r, s.vx, s.vy, -1, 0, firm, 0, 0, 3);
    const N = 3, lo = b.minY + half * 0.9, hi = b.maxY - b.length * 0.05;
    let r0 = Math.min(half, this.across(lo)[1]);
    for (let i = 0; i < N; i++) { const y0 = lo + ((hi - lo) * i) / N, y1 = lo + ((hi - lo) * (i + 1)) / N, r1 = Math.min(half, this.across(y1)[1]), r = Math.max(0.5, Math.min(r0, r1) * 0.94); put(mid, y0, mid, Math.max(y0, y1 - r * 0.6), r); r0 = r1; }
    put(mid - half * 0.55, b.minY + half * 0.42, mid + half * 0.55, b.minY + half * 0.42, half * 0.42);
    F.live = was;
  }

  // Gas from a side port at (bx, by) in the craft's frame, pointing (dx, dy): speed, m/s; jet width r, m; amount per
  // second. Cold gas chills the damp air to fog, which falls and clears as it warms; left behind in still air, it
  // streams down the side.
  private port(s: Ship, bx: number, by: number, dx: number, dy: number, speed: number, r: number, much: number, dt: number) {
    const x = worldX(s, bx, by), y = worldY(s, bx, by), [wx, wy] = this.dirAt(s, dx, dy), W = this.fire;
    if (!W?.ok) { if (Math.random() < much * dt * 4 * this.fx.quality) this.fx.vent(x, y, wx, wy, s.vx, s.vy, RHO, 1, speed, r * 1.5); return; }
    const far = r * 2.5, held = 0.15;
    W.jet(x, y, x + wx * far, y + wy * far, r, s.vx * held + wx * speed, s.vy * held + wy * speed, -1, 0, 0.5);
    // the air is still: lay what was vented since last frame along the port's path
    W.chill(x - s.vx * dt, y - s.vy * dt, x + wx * r, y + wy * r, r, much * dt);
  }
  private flank(y: number, side: number) { const [c, w] = this.across(y); return w > 0 ? c + side * w : (side * this.cur.body.core) / 2; }
  private breathe(s: Ship, dt: number) {
    const t = this.t, b = s.craft.body;
    // engine cut: throttle released after a burn; at most once every three seconds
    let own = 0; b.thrusters.forEach((T, i) => { if (!T.side) own = Math.max(own, s.lvl[i]); });
    if (this.thr0 >= 0.05 && s.thr < 0.05 && this.peakU > 0.3 && t - this.cutAt > 3) { this.gas('cut', 0.6); this.cutAt = t; this.peakU = 0; }
    this.peakU = own < 0.05 ? 0 : Math.max(this.peakU, own); this.thr0 = s.thr;
    for (let i = this.vents.length - 1; i >= 0; i--) {
      const v = this.vents[i];
      if (t > v.to) { this.vents.splice(i, 1); continue; }
      if (t < v.from) continue;
      const much = v.rate * (1 - (t - v.from) / (v.to - v.from));
      for (let side = -1; side <= 1; side += 2) this.port(s, this.flank(v.y, side), v.y, side, -v.down, v.speed, v.r, much, dt);
    }
  }

  private shapes(list: Drawn[]) {
    const g = this.g;
    g.fillStyle = BG;
    for (const d of list) { if (d.stroke && d.closed) g.fill(d.path); }   // fill closed outlines first so nothing shows through
    for (const d of list) {
      g.globalAlpha = d.opacity;
      if (d.fill) { g.fillStyle = d.fill; g.fill(d.path); } else if (d.stroke) { g.strokeStyle = d.stroke; g.stroke(d.path); }
    }
    g.globalAlpha = 1;
  }
  // Simplified drawing with a stronger silhouette: seams (faint open lines) dropped; every edge stroked at triple
  // width in the edge colour, then shapes filled over so only the outer 1.5 px shows; then interior edges, faint.
  // Keyed by look and part list, so a hull drawn every frame is filtered once.
  private kept = new WeakMap<Look, Map<string, Drawn[]>>();
  private crisp(look: Look, parts: number[]) {
    const g = this.g, w = g.lineWidth, key = parts.join();
    let byParts = this.kept.get(look);
    if (!byParts) { byParts = new Map(); this.kept.set(look, byParts); }
    let kept = byParts.get(key);
    if (!kept) {
      const list = parts.flatMap((p) => look.parts[p]);
      // a seam is an open line with both ends inside a shape's bounding box; aerials and struts reach outside
      const nums = (d: Drawn) => (d.src.match(/-?[\d.]+/g) ?? []).map(Number), boxes = list.filter((d) => d.closed && !/[aA]/.test(d.src)).map((d) => {
        const n = nums(d), xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      });
      const inside = (x: number, y: number) => boxes.some(([x0, y0, x1, y1]) => x >= x0 - 0.5 && x <= x1 + 0.5 && y >= y0 - 0.5 && y <= y1 + 0.5);
      kept = list.filter((d) => {
        if (!d.stroke) return false;
        if (d.closed) return true;
        const n = nums(d);
        for (let i = 0; i + 1 < n.length; i += 2) if (!inside(n[i], n[i + 1])) return true;
        return false;
      });
      byParts.set(key, kept);
    }
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = EDGE; g.lineWidth = w * 3;
    for (const d of kept) g.stroke(d.path);
    g.lineWidth = w; g.fillStyle = BG;
    for (const d of kept) if (d.closed) g.fill(d.path);
    g.strokeStyle = LINE; g.globalAlpha = 0.35;
    for (const d of kept) if (d.closed) g.stroke(d.path);
    g.globalAlpha = 1;
  }
  private toDrawing() { const D = this.cur.drawing; this.g.scale(D.scale, -D.scale); this.g.translate(-D.cx, -D.feet); }
  // a hot nozzle glowing: fills the caller's traced cone with its heat colour, fainter at the throat (x0, y0) than
  // at the lip (x1, y1)
  private glowing(T: Thruster, heat: number, x0: number, y0: number, x1: number, y1: number) {
    const N = KINDS[T.plume].nozzle, h = clamp(heat, 0, 1), a = Math.min(1, h * 1.5 * N.glow);
    if (a < 0.02) return;
    const g = this.g, u = h < 0.5 ? h * 2 : h * 2 - 1, from = h < 0.5 ? DULL : RED, to = h < 0.5 ? RED : N.col;
    const col = `${Math.round(from[0] + (to[0] - from[0]) * u)},${Math.round(from[1] + (to[1] - from[1]) * u)},${Math.round(from[2] + (to[2] - from[2]) * u)}`;
    const fill = g.createLinearGradient(x0, y0, x1, y1);
    fill.addColorStop(0, `rgba(${col},${(a * 0.4).toFixed(3)})`); fill.addColorStop(1, `rgba(${col},${a.toFixed(3)})`);
    g.globalCompositeOperation = 'lighter'; g.fillStyle = fill; g.fill();
    g.strokeStyle = `rgba(${col},${(a * 0.9).toFixed(3)})`; g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  // A plain outline as wide as the rocket and TALL times as high (booster column 5.3, capsule cone 1.1, lander box
  // and cabin 0.93), feet where they are.
  private outline(s: Ship) {
    const g = this.g, d = this.dpr, b = s.craft.body, c = this.cam, kind = s.craft.kind;
    g.setTransform(d * c.m11, 0, 0, d * c.m22, d * c.tx, d * c.ty);
    g.translate(s.x, s.y); g.rotate(-s.a); g.translate(-s.mass.cx, -s.mass.cy);
    const { y0, top } = outlineSpan(s.craft), mid = (b.minX + b.maxX) / 2, half = b.core / 2, h = top - y0;
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = '#a7b5b9'; g.fillStyle = '#0b0b0b';
    // legs first, from low on the body out to each foot
    g.lineWidth = 1.4 / K; g.beginPath();
    for (let i = 0; i < s.craft.legs.length; i++) {
      const fx = s.points[i * 2], fy = s.points[i * 2 + 1], side = fx < mid ? -1 : 1;
      g.moveTo(mid + side * half * (kind === 'booster' ? 1 : 0.9), y0 + h * (kind === 'booster' ? 0.02 : 0.06)); g.lineTo(fx, fy);
    }
    g.stroke();
    g.lineWidth = 1.2 / K;
    const shape = (pts: number[]) => { g.beginPath(); for (let i = 0; i < pts.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, pts[i], pts[i + 1]); g.closePath(); g.fill(); g.stroke(); };
    if (kind === 'booster') shape([mid - half, y0, mid + half, y0, mid + half, top, mid - half, top]);
    else if (kind === 'capsule' || kind === 'mercury') this.cone(s, mid, half, y0, top);
    else {
      const box = y0 + h * 0.46;
      shape([mid - half, y0, mid + half, y0, mid + half, box, mid - half, box]);
      shape([mid - half * 0.57, box, mid + half * 0.57, box, mid + half * 0.43, top, mid - half * 0.43, top]);
    }
  }
  // capsule cone with some depth: lit from the view's upper left whatever its rotation, shaded across, lit edge
  // brighter; heat shield and window
  private cone(s: Ship, mid: number, half: number, y0: number, top: number) {
    const g = this.g, h = top - y0, lx = -0.6 * Math.cos(s.a) - 0.8 * Math.sin(s.a), ly = 0.8 * Math.cos(s.a) - 0.6 * Math.sin(s.a);   // light direction in the craft's frame
    const P = [mid - half, y0, mid + half, y0, mid + half * 0.6, top, mid - half * 0.6, top], cy = y0 + h / 2;
    const path = new Path2D(); for (let i = 0; i < 8; i += 2) (i ? path.lineTo : path.moveTo).call(path, P[i], P[i + 1]); path.closePath();
    const r = Math.max(half, h / 2), shade = g.createLinearGradient(mid + lx * r, cy + ly * r, mid - lx * r, cy - ly * r);
    shade.addColorStop(0, '#3d474b'); shade.addColorStop(0.5, '#1a1e20'); shade.addColorStop(1, '#050606');
    g.fillStyle = shade; g.fill(path);
    // heat shield: a band across the base with a bowed underside
    const band = h * 0.16, sag = h * 0.07, inset = half * (0.4 * band) / h;
    g.beginPath(); g.moveTo(mid - half, y0); g.quadraticCurveTo(mid, y0 - sag * 2, mid + half, y0); g.lineTo(mid + half - inset, y0 + band); g.lineTo(mid - half + inset, y0 + band); g.closePath();
    g.fillStyle = '#050505'; g.fill(); g.lineWidth = 0.9 / K; g.strokeStyle = 'rgba(167,181,185,0.55)'; g.stroke();
    // window: a small rounded pane on the upper half, with a glint in its lit corner
    const wy = y0 + h * 0.62, ww = half * 0.36, wh = h * 0.2, wx = mid - ww / 2, rr = Math.min(ww, wh) * 0.3;
    g.beginPath(); g.roundRect(wx, wy, ww, wh, rr); g.fillStyle = '#020303'; g.fill(); g.lineWidth = 0.8 / K; g.strokeStyle = 'rgba(167,181,185,0.7)'; g.stroke();
    const glint = g.createLinearGradient(mid + lx * ww, wy + wh / 2 + ly * wh, mid - lx * ww, wy + wh / 2 - ly * wh);
    glint.addColorStop(0, 'rgba(190,205,210,0.45)'); glint.addColorStop(0.5, 'rgba(190,205,210,0)');
    g.fillStyle = glint; g.fill();
    // outline, then a brighter stroke down the side facing the light
    g.lineWidth = 1.2 / K; g.strokeStyle = '#a7b5b9'; g.stroke(path);
    const lit = lx < 0 ? [P[0], P[1], P[6], P[7]] : [P[2], P[3], P[4], P[5]], up = ly > 0.2;
    g.beginPath(); g.moveTo(lit[0], lit[1]); g.lineTo(lit[2], lit[3]); if (up) g.lineTo(lx < 0 ? P[4] : P[6], top);
    g.strokeStyle = `rgba(225,233,236,${(0.35 + 0.5 * Math.abs(lx)).toFixed(2)})`; g.stroke();
  }
  // wrecks of earlier rockets: a capsule on its side or a booster section, half buried (the ground is drawn over them),
  // dark with faint outlines, plus a bent leg and debris
  private wrecks(l: Land) {
    const g = this.g, h = this.h, k = l.k;
    g.lineJoin = 'round'; g.lineWidth = 1;
    for (const w of l.wrecks!) {
      g.save(); g.translate(w.x * k, h - w.y * k + 3 * w.s); g.rotate(-w.a); g.scale(w.s, w.s);
      g.fillStyle = '#0b0b0b'; g.strokeStyle = 'rgba(167,181,185,0.38)';
      g.beginPath();
      if (w.kind === 0) { g.moveTo(-7, 4); g.lineTo(7, 4); g.lineTo(4.2, -11); g.lineTo(1, -11.5); g.lineTo(-0.5, -9); g.lineTo(-4.2, -11); g.closePath(); }
      else { g.moveTo(-22, 3); g.lineTo(18, 3); g.lineTo(20, -1); g.lineTo(17, -3); g.lineTo(19, -6); g.lineTo(-22, -6); g.closePath(); }
      g.fill(); g.stroke();
      g.strokeStyle = 'rgba(167,181,185,0.22)'; g.beginPath();
      if (w.kind === 0) { g.moveTo(-6, 2); g.lineTo(-11, -2); g.lineTo(-14, 3); g.moveTo(-5, -4); g.lineTo(5, -4); }
      else { for (let x = -14; x <= 10; x += 8) { g.moveTo(x, 3); g.lineTo(x, -6); } }
      g.stroke();
      g.fillStyle = 'rgba(167,181,185,0.3)';
      g.fillRect(10, 1, 2.5, 1.5); g.fillRect(-17, 0, 2, 2); g.fillRect(14, -2, 1.5, 1.5);
      g.restore();
    }
  }
  // The craft in place: lander legs (styled by Craft.look), nozzles glowing by heat, then solid outlines so nothing
  // shows through (the capsule with its heat-shield base), then booster legs over its sides.
  private hull(s: Ship) {
    // in multiplayer, every craft but the Apollo is a plain outline
    const crisp = s.craft.kind === 'apollo';   // the Apollo is always drawn crisp
    if (this.simple && !crisp) { this.outline(s); return; }
    const g = this.g, d = this.dpr, b = s.craft.body, c = this.cam, look = this.look, line = crisp ? EDGE : LINE, fill = BG;
    // the craft's own frame, metres, y up its length
    g.setTransform(d * c.m11, 0, 0, d * c.m22, d * c.tx, d * c.ty);
    g.translate(s.x, s.y); g.rotate(-s.a); g.translate(-s.mass.cx, -s.mass.cy);
    g.lineJoin = 'miter';
    if (s.craft.kind !== 'booster') s.craft.legs.forEach((leg, i) => {
      const k = kneeIndex(i), kneeX = s.points[k], kneeY = s.points[k + 1];
      const footX = s.points[i * 2], footY = s.points[i * 2 + 1];
      // leg strut from hinge to foot, flexing at the knee under load. brace: a thin brace from body to knee and a round
      // pad; plain: a flat pad; knee: bent at a round knee onto a small flat foot.
      g.strokeStyle = line; g.fillStyle = fill; g.lineWidth = 1 / K;
      const strut = (x0: number, y0: number, x1: number, y1: number, w: number) => {
        const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l * w / 2, ny = (x1 - x0) / l * w / 2;
        g.beginPath(); g.moveTo(x0 + nx, y0 + ny); g.lineTo(x1 + nx, y1 + ny); g.lineTo(x1 - nx, y1 - ny); g.lineTo(x0 - nx, y0 - ny); g.closePath(); g.fill(); g.stroke();
      };
      const L = s.craft.look, w = L.w, p = L.pad;
      if (L.style === 'knee') {
        // bent out at a round knee, on a small flat foot
        strut(kneeX, kneeY, footX, footY + 0.5, w);
        strut(...leg.hinge, kneeX, kneeY, w);
        g.beginPath(); g.arc(kneeX, kneeY, w * 1.2, 0, Math.PI * 2); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(footX - p * 0.55, footY + 0.6); g.lineTo(footX + p * 0.55, footY + 0.6); g.lineTo(footX + p, footY); g.lineTo(footX - p, footY); g.closePath(); g.fill(); g.stroke();
        return;
      }
      if (L.style === 'brace') { g.globalAlpha = 0.8; g.beginPath(); g.moveTo(...leg.strut); g.lineTo(kneeX, kneeY); g.stroke(); g.globalAlpha = 1; }
      strut(kneeX, kneeY, footX, footY + 0.4, w);
      strut(...leg.hinge, kneeX, kneeY, w);
      // round pad under a braced leg, flat under a plain one
      g.beginPath();
      if (L.style === 'brace') { g.moveTo(footX - p, footY); g.quadraticCurveTo(footX, footY + p, footX + p, footY); }
      else { g.moveTo(footX - p, footY); g.lineTo(footX + p, footY); g.lineTo(footX + p * 0.7, footY + 0.6); g.lineTo(footX - p * 0.7, footY + 0.6); }
      g.closePath(); g.fill(); g.stroke();
    });
    b.thrusters.forEach((T, i) => {
      // a nozzle the drawing lacks: a throat widening to the mouth along the exhaust direction
      const [ex, ey] = exhaust(s, T), qx = -ey, qy = ex, w0 = T.width * 0.28, w1 = T.width * 0.5, len = T.width * 0.75;
      g.beginPath(); g.moveTo(T.x - qx * w0 - ex * 0.2, T.y - qy * w0 - ey * 0.2); g.lineTo(T.x + qx * w0 - ex * 0.2, T.y + qy * w0 - ey * 0.2); g.lineTo(T.x + qx * w1 + ex * len, T.y + qy * w1 + ey * len); g.lineTo(T.x - qx * w1 + ex * len, T.y - qy * w1 + ey * len); g.closePath();
      g.fillStyle = fill; g.fill(); g.lineWidth = 1 / K; g.strokeStyle = line; g.globalAlpha = 0.8; g.stroke(); g.globalAlpha = 1;
      this.glowing(T, this.hot[i], T.x - ex * 0.2, T.y - ey * 0.2, T.x + ex * len, T.y + ey * len);
    });
    if (crisp) { g.save(); this.toDrawing(); g.lineWidth = 1 / (K * this.cur.drawing.scale); this.crisp(look, b.parts); g.restore(); return; }
    for (const p of b.parts) {
      g.save();
      this.toDrawing(); g.lineWidth = 1 / (K * this.cur.drawing.scale);
      this.shapes(p === CAPSULE_PART.capsule && s.craft.kind === 'capsule' && look.alone ? look.alone : look.parts[p]);
      g.restore();
    }
    if (s.craft.kind === 'booster') this.legs(s);
  }
  // booster legs: deployed by so much, each foot where its spring puts it
  private legs(s: Ship) {
    const g = this.g, u = this.cur.drawing.scale, px = 1 / K, out = s.legs;
    g.lineJoin = 'round'; g.lineCap = 'round';
    const shape = (pts: [number, number][]) => {
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
      g.fillStyle = BG; g.fill(); g.strokeStyle = LINE; g.lineWidth = px; g.stroke();
    };
    s.craft.legs.forEach((l, i) => {
      const [hx, hy] = l.hinge, fx = s.points[i * 2], fy = s.points[i * 2 + 1], a = legAngle(l, out);
      // strut: from up the tank to near the foot, an outlined bar
      if (out > 0.02) {
        const tx = fx - Math.cos(a) * 10 * u, ty = fy - Math.sin(a) * 10 * u;
        g.beginPath(); g.moveTo(l.strut[0], l.strut[1]); g.lineTo(tx, ty);
        g.strokeStyle = LINE; g.lineWidth = 14 * u + 2 * px; g.stroke();
        g.strokeStyle = BG; g.lineWidth = Math.max(0, 14 * u); g.stroke();
      }
      // leg: a panel tapering from hinge to foot, with a centre line
      const nx = -Math.sin(a), ny = Math.cos(a), dx = Math.cos(a), dy = Math.sin(a), w0 = BOOSTER_LEG.root * u, w1 = BOOSTER_LEG.tip * u;
      shape([[hx + nx * w0, hy + ny * w0], [fx + nx * w1, fy + ny * w1], [fx - nx * w1, fy - ny * w1], [hx - nx * w0, hy - ny * w0]]);
      g.globalAlpha = 0.6; g.beginPath(); g.moveTo(hx + dx * 10 * u, hy + dy * 10 * u); g.lineTo(fx - dx * 14 * u, fy - dy * 14 * u); g.stroke(); g.globalAlpha = 1;
      // pad: flat under it once mostly deployed; folded, a cap on the end
      const cap = (BOOSTER_LEG.tip + 3) * u;
      if (out > 0.5) { const half = (22 + 12 * out) * u; shape([[fx - half, fy], [fx + half, fy], [fx + half, fy + 12 * u], [fx - half, fy + 12 * u]]); }
      else shape([[fx - cap, fy - 6 * u], [fx + cap, fy - 6 * u], [fx + cap, fy + 8 * u], [fx - cap, fy + 8 * u]]);
    });
    g.lineJoin = 'miter'; g.lineCap = 'butt';
  }

  private launchDeck(l: Land, t: number) {
    const g = this.g, deck = l.launch, width = deck.len * K, top = deck.thick * K;
    const x = deck.x * K - width / 2, y = this.h - deck.y * K;
    g.save(); g.translate(x, y);
    // Five steel frames on concrete shoes, joined by diagonal bracing.
    const ground = 32, bay = (width - 12) / 4;
    g.fillStyle = '#0b1013'; g.fillRect(5, top, width - 10, ground - top);
    g.strokeStyle = '#3c474e'; g.lineWidth = 1.4;
    g.beginPath();
    for (let i = 0; i <= 4; i++) {
      const post = 6 + bay * i;
      g.fillStyle = '#39434a'; g.fillRect(post - 1.5, top, 3, ground - top);
      g.fillStyle = '#272c2f'; g.fillRect(post - 4, ground - 3, 8, 4);
      if (i < 4) {
        g.moveTo(post, ground - 4); g.lineTo(post + bay, top + 1);
        g.moveTo(post, top + 1); g.lineTo(post + bay, ground - 4);
      }
    }
    g.stroke();
    g.fillStyle = '#252c32'; g.fillRect(0, 0, width, top);
    g.fillStyle = '#616d73'; g.fillRect(0, 0, width, 1);
    for (const end of [0, width - 19]) {
      g.fillStyle = '#b28a45';
      for (let i = 0; i < 3; i++) {
        const x0 = end + i * 5;
        g.beginPath(); g.moveTo(x0, top); g.lineTo(x0 + 3, top);
        g.lineTo(x0 + 6, 2); g.lineTo(x0 + 3, 2); g.fill();
      }
      const mast = end === 0 ? 3 : width - 3;
      g.fillStyle = '#515c62'; g.fillRect(mast - 1, -6, 2, 6);
      const lit = t % 1.6 < 0.28;
      g.shadowColor = '#ff922c'; g.shadowBlur = lit ? 7 * this.dpr : 0;
      g.fillStyle = lit ? '#ffbb68' : '#74462a'; g.fillRect(mast - 1.5, -8, 3, 2);
      g.shadowBlur = 0;
    }
    g.restore();
  }

  // Another player's rocket: hull drawn like the local one, without nozzle glow (its exhaust runs in engines()).
  private other(s: Ship) {
    const cur = this.cur, look = this.look, hot = this.hot;
    this.cur = s.craft; this.look = this.lookOf(s.craft); this.hot = this.cold;
    this.hull(s);
    this.cur = cur; this.look = look; this.hot = hot;
  }
  // each player's name, 18 px above their rocket
  private names(me: Ship) {
    if (!this.simple) return;
    const g = this.g, c = this.cam;
    const u = this.ui;
    g.font = `400 ${11 * u}px "Space Mono", monospace`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (const { s, name, ready } of [...this.others, { s: me, name: 'You', ready: this.ready }]) {
      if (s.dead || !name) continue;
      const b = s.craft.body, top = outlineSpan(s.craft).top, x = worldX(s, (b.minX + b.maxX) / 2, top), y = worldY(s, 0, top);
      const sx = c.m11 * x + c.tx, sy = c.m22 * Math.max(y, s.y) + c.ty - 18 * u;
      g.fillStyle = s === me ? 'rgba(238,238,238,0.7)' : 'rgba(220,220,220,0.5)';
      g.fillText(name, sx, sy);
      // ready: a small green check after the name
      if (ready) {
        const w = g.measureText(name).width / 2 + 4 * u;
        g.strokeStyle = '#34c759'; g.lineWidth = 1.5 * u; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(sx + w, sy - 4 * u); g.lineTo(sx + w + 2.5 * u, sy - 1.5 * u); g.lineTo(sx + w + 7 * u, sy - 7 * u); g.stroke();
      }
    }
  }
  // A pad: a slab p.len long and PAD_THICK thick in slanted yellow and black bands, a lamp on a mast at its right end
  // and a windsock at its left. Fades in and out over 0.3 s. grey: a plain grey slab (multiplayer launch pad).
  private slab(p: Pad, t: number, s: Ship | null, l: Land, grey = false) {
    const g = this.g, PAD_LEN = Math.round(p.len * K), x = Math.round(p.x * K - PAD_LEN / 2), y = Math.round(this.h - p.y * K);
    const shown = Math.min(1, (t - p.born) / 0.3) * (p.gone ? Math.max(0, 1 - (t - p.gone) / 0.3) : 1);
    // at night only the target pad's lamp shows (sonar finds the rest); the launch pad stays visible, lit by rockets
    // on it
    const a = shown * (grey ? 1 : 1 - this.dim);
    // in the dark the lamp shows only once the rocket is within DARK.lamp sonar ranges
    const far = s ? Math.hypot(p.x - s.x, p.y - s.y) / Math.max(1, DARK.reach) : 0;
    const seen = shown * (1 - Math.max(this.dim, this.cave) * smooth(DARK.lamp, DARK.lamp + 0.2, far));
    if (a <= 0.01) { if (seen > 0.01 && !grey) this.lamp(p, t, s, x + PAD_LEN - 2.5, y - 6.5, seen); return; }
    g.save(); g.globalAlpha = a;
    // a ground pad: posts every 24 px down to where the ground falls away, like the launch deck's
    if (p.ground) {
      for (let i = 0, n = Math.max(2, Math.round(PAD_LEN / 24)); i <= n; i++) {
        const px = x + 3 + ((PAD_LEN - 6) * i) / n, gy = Math.round(this.h - heightAt(l, px / K) * K);
        if (gy - y <= PAD_THICK + 1) continue;
        g.fillStyle = '#39434a'; g.fillRect(px - 1.5, y + PAD_THICK, 3, gy - y - PAD_THICK + 2);
        g.fillStyle = '#272c2f'; g.fillRect(px - 4, gy - 2, 8, 4);
      }
    }
    g.beginPath(); g.rect(x, y, PAD_LEN, PAD_THICK); g.clip();
    if (grey) {
      g.fillStyle = '#252c32'; g.fillRect(x, y, PAD_LEN, PAD_THICK); g.fillStyle = '#616d73'; g.fillRect(x, y, PAD_LEN, 1);
      g.restore(); g.globalAlpha = 1;
      return;
    }
    g.fillStyle = YELLOW; g.fillRect(x, y, PAD_LEN, PAD_THICK);
    g.fillStyle = BG;
    for (let i = -PAD_THICK; i < PAD_LEN; i += 10) { g.beginPath(); g.moveTo(x + i, y + PAD_THICK); g.lineTo(x + i + 5, y + PAD_THICK); g.lineTo(x + i + 5 + PAD_THICK, y); g.lineTo(x + i + PAD_THICK, y); g.closePath(); g.fill(); }
    g.restore();
    const lx = x + PAD_LEN - 2.5, ly = y - 6.5;
    g.globalAlpha = a;
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(lx - 0.5, y - 5, 1, 5);
    this.lamp(p, t, s, lx, ly, seen);
    g.globalAlpha = a;
    this.sock(x + 3, y, windAt(l, p.x, p.y + 1), t, p.x);
    g.globalAlpha = 1;
  }
  // pad lamp: blinks amber until approached, then steady (green on a good approach, else amber); green once used;
  // always lit on a night pad in the dark; off if the pad is dark
  private lamp(p: Pad, t: number, s: Ship | null, lx: number, ly: number, a: number) {
    const g = this.g, near = !s ? -1 : s.on === 'pad' ? 1 : approach(s, p), lit = !p.dark && (p.used || near >= 0 || t % 1 < 0.25 || (!!p.night && this.dim > 0.5)), LAMP = p.used || near === 1 ? GO : AMBER;
    g.globalAlpha = a;
    if (lit) { const glow = g.createRadialGradient(lx, ly, 0, lx, ly, 10); glow.addColorStop(0, `rgba(${LAMP},0.45)`); glow.addColorStop(1, `rgba(${LAMP},0)`); g.fillStyle = glow; g.fillRect(lx - 10, ly - 10, 20, 20); }
    g.fillStyle = lit ? `rgb(${LAMP})` : `rgba(${LAMP},0.3)`; g.beginPath(); g.arc(lx, ly, 1.75, 0, Math.PI * 2); g.fill();
  }

  // depth into a cave's darkness: 0 outside or under open sky, 1 past the fade-in from its mouth
  cave = 0;
  private caveAt(l: Land, s: Ship) {
    const k = l.k, px = s.x * k, i = Math.round(px), roof = l.roof?.[Math.min(l.top.length - 1, Math.max(0, i))];
    if (roof === undefined || Number.isNaN(roof) || s.y >= roof) return 0;
    for (const o of this.hollows) {
      if (px <= o.x0 || px >= o.x1) continue;
      const e = Math.min(0.45 * (o.x1 - o.x0), Math.max(0.001, LOOK.caveFade));
      return Math.min(1, Math.min(px - o.x0, o.x1 - px) / e);
    }
    return 0;
  }

  // Night or cave darkness: the ground's edge lit only near the engine, warm, by thrust and height. Sonar pings every
  // DARK.every s out to DARK.reach m at 156 m/s, lighting what they reach as dots that fade over DARK.stays s and with
  // distance (the pad's top in yellow). A yellow chevron 30 px out points to the pad when it is beyond sonar range.
  private dark(l: Land, pad: Pad | null, s: Ship, t: number) {
    // sonar runs in night or cave darkness, from the cave's first shade
    const g = this.g, h = this.h, D = Math.max(this.dim, this.cave), k = l.k, PING = DARK.every, REACH = DARK.reach, SOUND = 156, LAST = DARK.stays;
    const X = (x: number) => x * k, Y = (y: number) => h - y * k;
    // the engine's light
    if (!s.dead) {
      let burn = 0;
      for (let i = 0; i < s.lvl.length; i++) if (!s.craft.body.thrusters[i].side) burn = Math.max(burn, s.lvl[i]);
      const gy = heightAt(l, s.x), near = Math.max(0, 1 - (s.y - gy) / 90);
      if (burn > 0.02 && near > 0) {
        const r = DARK.light * (0.6 + 0.4 * burn), cx = X(s.x), cy = Y(gy), a = burn * near * D * DARK.warmth;
        const lit = g.createRadialGradient(cx, cy, 0, cx, cy, r); lit.addColorStop(0, `rgba(230,190,140,${0.8 * a})`); lit.addColorStop(1, 'rgba(230,190,140,0)');
        // only the stretch of ground within the light's reach, not the whole world's edge
        const n = l.top.length - 1, i0 = Math.max(0, 2 * Math.floor((cx - r) / 2)), i1 = Math.min(n, Math.ceil(cx + r)), edge = new Path2D();
        for (let i = i0; i <= i1; i += 2) edge.lineTo(i, h - l.top[i] * k);
        g.lineWidth = 1; g.strokeStyle = lit; g.stroke(edge);
        this.glowAt.x = s.x; this.glowAt.y = gy; this.glowAt.r = r / k; this.glowAt.a = Math.min(1, a / 0.8);
      }
    }
    this.now = t;
    // sonar: a new ping when due, from the rocket
    if (!s.dead && (this.dim > 0.5 || this.cave > 0.05) && t - this.pinged >= PING) { this.pinged = t; this.pingsMade++; this.pings.push(this.ping(l, pad, s.x, s.y, t, REACH, SOUND)); }
    this.pings = this.pings.filter((p) => t - p.t < 260 / SOUND + LAST);
    g.lineWidth = 1;
    for (const p of this.pings) {
      g.globalAlpha = 1;
      const r = (t - p.t) * SOUND;
      // the ring, only along directions it hasn't yet hit ground, rock or a pad
      if (r >= 0 && r < p.reach) {
        g.strokeStyle = `rgba(195,205,208,${0.16 * (1 - r / p.reach) * D})`; g.beginPath();
        const n = p.stop.length, step = (Math.PI * 2) / n, cx = X(p.x), cy = Y(p.y);
        for (let i = 0; i < n; i++) {
          if (p.stop[i] <= r) continue;
          let j = i; while (j + 1 < n && p.stop[j + 1] > r) j++;
          // canvas angles run clockwise with y down; ray i points at angle i·step with y up
          g.moveTo(cx + Math.cos(-i * step) * r * k, cy + Math.sin(-i * step) * r * k);
          g.arc(cx, cy, r * k, -i * step, -(j + 1) * step, true);
          i = j;
        }
        g.stroke();
      }
      const b = p.back;
      for (let i = 0; i < b.length; i += 5) {
        const when = b[i + 2]; if (t < when) continue;
        if (!b[i + 4]) { b[i + 4] = 1; if (!s.on && !s.dead) this.keep(b[i], b[i + 1], b[i + 3]); }
        // fades with distance from the rocket, gone at sonar range
        const far = Math.max(0, 1 - Math.hypot(b[i] - s.x, b[i + 1] - s.y) / REACH);
        const a = (1 - (t - when) / LAST) * D * far; if (a <= 0) continue;
        const sz = DARK.edge * (1 + 0.5 * Math.max(0, 1 - (t - when) / 0.25));
        g.fillStyle = b[i + 3] ? 'rgb(255,214,10)' : 'rgb(195,205,208)'; g.globalAlpha = Math.min(1, b[i + 3] ? a * (0.4 + DARK.bright) : a * DARK.bright);
        g.fillRect(X(b[i]) - sz / 2, Y(b[i + 1]) - sz / 2, sz, sz);
      }
    }
    // The course map: every dot from flights that landed on a pad, each lighting up over 0.13 s from its time. Only
    // those in view, as late in a course there are thousands; one colour, brightness by alpha.
    const c = this.charted, x0 = (-this.cam.tx - 4) / k, x1 = (this.w - this.cam.tx + 4) / k;
    g.fillStyle = 'rgb(195,205,208)';
    for (let i = 0; i < c.length; i += 4) {
      if (c[i] < x0 || c[i] > x1) continue;
      const a = 0.5 * Math.min(1, (t - c[i + 3]) / 0.13) * D * DARK.bright; if (a <= 0) continue;
      g.globalAlpha = Math.min(1, a);
      g.fillRect(X(c[i]) - DARK.edge / 2, Y(c[i + 1]) - DARK.edge / 2, DARK.edge, DARK.edge);
    }
    g.globalAlpha = 1;
    if (s.dead || s.on) return;
    const sx = X(s.x), sy = Y(s.y);
    // chevron toward the pad
    if (pad && Math.hypot(pad.x - s.x, pad.y - s.y) > REACH) {
      const a = Math.atan2(Y(pad.y) - sy, X(pad.x) - sx);
      g.save(); g.translate(sx + Math.cos(a) * 30, sy + Math.sin(a) * 30); g.rotate(a); g.globalAlpha = 0.9 * D; g.fillStyle = YELLOW;
      g.beginPath(); g.moveTo(5, 0); g.lineTo(-3, -4); g.lineTo(-1, 0); g.lineTo(-3, 4); g.closePath(); g.fill(); g.restore();
    }
    g.globalAlpha = 1;
  }
  // Each frame: on liftoff, reset the flight's map; on landing on a pad, merge it into the course map.
  private track(s: Ship, t: number) {
    const on = s.dead ? null : s.on;
    // liftoff: the previous flight's map didn't end on a pad, so drop it
    if (this.wasOn && !on && !s.dead) { this.mapped = []; this.found.clear(); }
    // landed on a pad: merge the flight's map into the course's, lighting outward from the rocket at 300 m/s
    if (on === 'pad' && this.wasOn !== 'pad') {
      const m = this.mapped;
      for (let i = 0; i < m.length; i += 3) {
        const key = Math.round(m[i] * 8) * 65536 + Math.round(m[i + 1] * 8) + 32768;
        if (m[i + 2] || this.chartedAt.has(key)) continue;   // skip the pad's own dots: pads go away, and they'd be left floating
        this.chartedAt.add(key); this.charted.push(m[i], m[i + 1], m[i + 2], t + Math.hypot(m[i] - s.x, m[i + 1] - s.y) / 300);
      }
      this.mapped = []; this.found.clear();
    }
    this.wasOn = on;
  }
  private found = new Set<number>();
  // how lit a ground point is at night, 0 to 1: by the engine's light and by pings that reached it, fading like their dots
  private glowAt = { x: 0, y: 0, r: 1, a: 0 };
  private now = 0;
  private litAt = (x: number, y: number) => {
    const L = this.glowAt;
    let v = L.a > 0 ? L.a * Math.max(0, 1 - Math.hypot(x - L.x, y - L.y) / L.r) : 0;
    for (const p of this.pings) {
      const d = Math.hypot(x - p.x, y - p.y); if (d >= p.reach) continue;
      const since = this.now - (p.t + d / 156);   // time since the ping arrived; negative means not lit yet
      if (since >= 0) v = Math.max(v, 1 - since / DARK.stays);
    }
    return Math.min(1, v);
  };
  // keep a dot for the flight's map once; pings revisit the same spots, so dots are keyed by position
  private keep(x: number, y: number, pad: number) {
    const key = Math.round(x * 8) * 65536 + Math.round(y * 8) + 32768;
    if (this.found.has(key)) return;
    this.found.add(key); this.mapped.push(x, y, pad);
  }
  // arc length along a ground line at each pixel column, m, cached until a crater changes it
  private arcs = new WeakMap<Float32Array, Float32Array>();
  private arcOf(a: Float32Array, k: number) {
    let out = this.arcs.get(a);
    if (out) return out;
    out = new Float32Array(a.length);
    let run = 0, last = NaN;
    for (let i = 0; i < a.length; i++) {
      const v = a[i];
      if (!Number.isNaN(v) && !Number.isNaN(last)) run += Math.hypot(1 / k, v - last);
      out[i] = run; last = v;
    }
    this.arcs.set(a, out);
    return out;
  }

  // A ping from (x, y): points along the ground and cave rock, plus the pad's top, within reach and line of sight.
  // Five numbers per point: x, y, arrival time, is-pad, kept-for-map. Also how far the wave travels in each of
  // RAYS directions before it meets ground, rock or a pad, so its ring stops there.
  private ping(l: Land, pad: Pad | null, x: number, y: number, t: number, reach: number, sound: number) {
    const k = l.k, n = l.top.length - 1, back: number[] = [], roof = l.roof, cap = l.cap;
    const col = (m: number) => Math.min(n, Math.max(0, Math.round(m * k)));
    const solid = (px: number, py: number) => {
      if (py < heightAt(l, px) - 0.3) return true;
      if (roof && cap) { const i = col(px), r = roof[i]; if (!Number.isNaN(r) && py > r + 0.3 && py < cap[i] - 0.3) return true; }
      return false;
    };
    const seen = (px: number, py: number) => {
      const d = Math.hypot(px - x, py - y), steps = Math.ceil(d / 3);
      for (let i = 1; i < steps; i++) { const f = i / steps; if (solid(x + (px - x) * f, y + (py - y) * f)) return false; }
      return true;
    };
    const take = (px: number, py: number, isPad: number) => {
      const d = Math.hypot(px - x, py - y);
      if (d < reach && seen(px, py)) back.push(px, py, t + d / sound, isPad, 0);
    };
    // Dots every 1.5 m near the rocket, 3 m further out, 6 m at the edge, at fixed arc positions so they don't crawl
    // between pings; coarser spacings are subsets of finer ones, so dots only drop out.
    const line = (a: Float32Array) => {
      const arc = this.arcOf(a, k);
      for (let i = Math.max(1, col(x - reach)); i <= col(x + reach); i++) {
        const py = a[i]; if (Number.isNaN(py) || Number.isNaN(a[i - 1])) continue;
        const px = i / k, d = Math.hypot(px - x, py - y), gap = 1.5 * (d < reach * 0.45 ? 1 : d < reach * 0.75 ? 2 : 4);
        if (Math.floor(arc[i] / gap) !== Math.floor(arc[i - 1] / gap)) take(px, py, 0);
      }
    };
    line(l.top);
    if (roof && cap) { line(roof); line(cap); }
    if (pad) for (let px = pad.x - pad.len / 2; px <= pad.x + pad.len / 2; px += 1.5) take(px, pad.y, 1);
    // Each ray marched 0.5 m at a time, about a pixel column, to the first solid point.
    const slabs = [pad, l.launch as Pad | null, ...((l.past ?? []) as Pad[])].filter((b): b is Pad => !!b);
    const hits = (px: number, py: number) => solid(px, py) || slabs.some((b) => Math.abs(px - b.x) <= b.len / 2 && py <= b.y && py >= b.y - b.thick);
    const stop = new Float32Array(RAYS).fill(reach);
    for (let i = 0; i < RAYS; i++) {
      const ux = Math.cos((i / RAYS) * Math.PI * 2), uy = Math.sin((i / RAYS) * Math.PI * 2);
      for (let d = 0.5; d < reach; d += 0.5) if (hits(x + ux * d, y + uy * d)) { stop[i] = d; break; }
    }
    return { t, x, y, reach, back, stop };
  }

  // Windsock at a pad's left end: a 16 px pole (as tall as the lamp mast) and an 11 px sock in four red and white
  // bands, narrowing from 4 px to 2. Hangs down in still air, level at 7 m/s, flutters more in stronger wind.
  private sock(x: number, y: number, wind: number, t: number, seed: number) {
    const g = this.g, top = y - 16, s = Math.min(1, Math.abs(wind) / 7), dir = wind < 0 ? -1 : 1;
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x - 0.5, top, 1, 16);
    const a = (0.12 + 0.88 * s) * (Math.PI / 2) + Math.sin(t * (6 + 6 * s) + seed) * 0.12 * s;   // angle from straight down
    const ux = Math.sin(a) * dir, uy = Math.cos(a), nx = uy, ny = -ux, L = 11;
    for (let i = 0; i < 4; i++) {
      const u0 = (i / 4) * L, u1 = ((i + 1) / 4) * L, w0 = 2 - (i / 4) * 0.9, w1 = 2 - ((i + 1) / 4) * 0.9;
      // outer bands swing more than inner ones
      const k0 = Math.sin(t * 11 + seed + i) * 0.4 * s * (i / 4), k1 = Math.sin(t * 11 + seed + i + 1) * 0.4 * s * ((i + 1) / 4);
      g.fillStyle = i % 2 ? '#ececec' : '#ff453a';
      g.beginPath();
      g.moveTo(x + ux * u0 + nx * (w0 + k0), top + uy * u0 + ny * (w0 + k0)); g.lineTo(x + ux * u1 + nx * (w1 + k1), top + uy * u1 + ny * (w1 + k1));
      g.lineTo(x + ux * u1 - nx * (w1 - k1), top + uy * u1 - ny * (w1 - k1)); g.lineTo(x + ux * u0 - nx * (w0 - k0), top + uy * u0 - ny * (w0 - k0));
      g.closePath(); g.fill();
    }
  }
}
