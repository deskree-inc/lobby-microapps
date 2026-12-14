// The ground of one game: hills along the foot of the view, a new shape every game; the stars over them; and the pad
// to land on. All of it in metres, x to the right from the view's left edge, y up from its foot (k: pixels a metre),
// so the flight's physics (flight.ts) reads it as it is.
//
// The hills are a few waves added up. They keep to the lowest quarter of the view: from 4% of its height up to 25%.
// A level foundation at a seeded site supports the permanent launch deck.
// The view's sides are its edges: nothing comes in at one for going out at the other. Past them the hills go on as
// they were at the edge, level, out of sight (for what's carried past: the air, sparks, pieces of a wreck).
// From a seed: the same seed and view give the same hills, so a window resized keeps its game's hills, refitted.

import { smooth } from './math';

export type Land = {
  w: number; h: number; k: number;   // the view, metres; pixels a metre
  top: Float32Array;                 // how high the hills are at each pixel across (one more than the view is wide: the last is the first again)
  launch: Deck;                      // permanent launch deck, also solid in the air simulation (in a game together: the pad everyone takes off from)
  peak: number;                      // the highest they reach
  stars: Float32Array;               // x, y (pixels from the view's top left), radius, strength and colour
  course?: { x: number; y: number }[];   // together: each pad's middle and the ground under it, left to right
  // together: caves. Where there's one, the rock over it, from its roof up to the mountain's top, at each pixel across
  // (metres; NaN where there's none); and each cave's ends
  roof?: Float32Array; cap?: Float32Array; caves?: { x0: number; x1: number }[];
  // together: rockets that didn't make it, lying where they came down (metres; how far tipped over; how big; which)
  wrecks?: { x: number; y: number; a: number; s: number; kind: number }[];
};
// (its top's middle, how long and how thick; when it came, and when it was left, seconds on the game's clock: 0 not yet)
export type Deck = { x: number; y: number; len: number; thick: number };
export type Pad = Deck & { born: number; gone: number; used: boolean; ground?: boolean; dark?: boolean; night?: boolean };   // (dark: its lamp out. night: flown to in the dark)

const WAVES: [number, number][] = [[1, 1], [2, 0.5], [3, 0.3], [5, 0.13], [8, 0.05]];   // times across the view, and how tall next to the first
const EASE = 30;                 // px: the stretch the deck's flat eases back into the slope over
// (a course's ground isn't smooth: on its shape, rough at three sizes. px across one bump, px tall, higher ground rougher)
const ROUGH: [number, number][] = [[64, 4.5], [26, 2.2], [11, 1]];
export const PAD_THICK = 8;      // px

const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// (past either side, level at the edge's height)
export function heightAt(l: Land, x: number) {
  const n = l.top.length - 1, f = Math.min(n, Math.max(0, x * l.k)), i = Math.min(n - 1, Math.floor(f));
  return l.top[i] + (l.top[i + 1] - l.top[i]) * (f - i);
}
// (how steep, up to the right: over 3 px, so a pixel's step doesn't show in it)
export const slopeAt = (l: Land, x: number) => { const d = 1.5 / l.k; return (heightAt(l, x + d) - heightAt(l, x - d)) / (2 * d); };

// The ground of a game together: a course read left to right. The start pad near the left end, then `count` pads,
// each further right than the last, every one on a level of its own carved into the ground: some on a shelf high up,
// some down in a valley. Between two pads, a ridge to climb over, a dip, or rolling ground; small waves over it all
// but the flats. From 3% of the world's height to 70% of it; a pad from 6% to 52%, so there's sky over it. The same
// seed and size give the same course on every Mac.
export function courseOf(seed: number, wpx: number, hpx: number, k: number, size: number, count: number): Land {
  const rnd = rng(seed ^ 0x5bd1e995), n = Math.max(2, Math.round(wpx)), H = hpx, top = new Float32Array(n + 1);
  const FLAT = size / 2 + 6, edge = FLAT + 50, start = edge, span = n - edge - start;
  const lo = H * 0.03, hi = H * 0.7, padLo = H * 0.06, padHi = H * 0.52;
  // (each pad's place and level: a gap of 0.85 to 1.35 of an even share across, fitted to the course; its level up or down from the last
  // by 8% to 30% of the height, kept inside its band)
  // (the gaps weighed first, then fitted to the course: so the last pad ends it, none piled up at the end)
  const xs = [start], hs = [H * (0.12 + rnd() * 0.1)];
  const gaps = Array.from({ length: count }, () => 0.85 + rnd() * 0.5), all = gaps.reduce((a, b) => a + b, 0);
  for (let i = 1, gone = 0; i <= count; i++) {
    gone += gaps[i - 1];
    const x = start + span * (gone / all);
    const step = H * (0.08 + rnd() * 0.22) * (rnd() < 0.5 ? -1 : 1);
    let h = hs[i - 1] + step;
    if (h < padLo || h > padHi) h = hs[i - 1] - step;
    xs.push(x); hs.push(Math.min(padHi, Math.max(padLo, h)));
  }
  // (some pads are underground: in a cave, rock over them, got to down a shaft and along; and left along it and up
  // another. More the further along, never two running, never the first or the last. Lower than the pads either side)
  // Deep enough under both that the ground over it is as high as theirs (only where there's room for that).
  const under = xs.map(() => false), tallOf = (i: number) => Math.max(112, 150 - 30 * (0.7 + 0.6 * (i / count)));
  for (let i = 2; i < count; i++) {
    const deep = Math.min(hs[i - 1], hs[i + 1]) - tallOf(i) - 45 - H * 0.04 * rnd();
    if (!under[i - 1] && deep >= padLo && rnd() < 0.2 + 0.45 * (i / count)) { under[i] = true; hs[i] = deep; }
  }
  // (how each pad sits, decided before the ground round it is: plain; in a valley, walls close by; on a peak, drops
  // each side; down a pit, sheer walls up to a rim on both sides, only to be got into from above; or on a ledge, a
  // cliff rising beside it on one side and a drop on the other. Pits and ledges more the further along, never the
  // first pad, never next to a cave. sh: the ground just off each end of it, how far out from its middle and how high)
  type Sit = { kind: 'plain' | 'valley' | 'peak' | 'pit' | 'ledge'; sh: [number, number, number, number] | null };   // (sh: out left, high left, out right, high right)
  const sits: Sit[] = xs.map((x0, i) => {
    const hard = 0.7 + 0.6 * (i / count), h0 = hs[i], r = rnd();
    if (i === 0 || under[i]) return { kind: 'plain', sh: null };
    const nearCave = under[i - 1] || under[i + 1];
    if (!nearCave && i >= 2 && r < 0.12 + 0.22 * (i / count)) {
      // (a pit: its floor lower, its rim 30% to 46% of the height over it, deeper for harder)
      const floor = Math.max(padLo, h0 - H * 0.12 * rnd()); hs[i] = floor;
      const rim = Math.min(hi * 0.94, floor + H * (0.3 + 0.16 * rnd()) * hard), out = FLAT + 30;
      return { kind: 'pit', sh: [out, rim, out, rim] };
    }
    if (!nearCave && i >= 2 && r < 0.12 + 0.22 * (i / count) + 0.14 * hard) {
      // (a ledge: the cliff 30 px off one end, 20% to 32% of the height over it; the drop 40 px off the other)
      const cliff = Math.min(hi * 0.94, h0 + H * (0.2 + 0.12 * rnd()) * hard), drop = Math.max(lo, h0 - H * (0.12 + 0.1 * rnd()) * hard);
      return rnd() < 0.5 ? { kind: 'ledge', sh: [FLAT + 30, cliff, FLAT + 40, drop] } : { kind: 'ledge', sh: [FLAT + 40, drop, FLAT + 30, cliff] };
    }
    const wall = FLAT + EASE + 12 + rnd() * 30;
    if (rnd() < 0.22 * hard) { const a = h0 + H * (0.12 + rnd() * 0.12) * hard, b = h0 + H * (0.12 + rnd() * 0.12) * hard; return { kind: 'valley', sh: [wall, a, wall, b] }; }
    if (rnd() < 0.18 * hard) { const a = h0 - H * (0.1 + rnd() * 0.1) * hard, b = h0 - H * (0.1 + rnd() * 0.1) * hard; return { kind: 'peak', sh: [wall, a, wall, b] }; }
    return { kind: 'plain', sh: null };
  });
  // (what the ground between two pads starts from and comes to: a pit's rim, or a ledge's cliff or drop, where it has
  // one; else the pad's own level)
  const steep = (st: Sit) => st.kind === 'pit' || st.kind === 'ledge';
  // (the line through the pads and what's between them. Each gap gets a shape, never the one before it, taller and
  // tighter the further along it is: a ridge to climb over, two peaks, a spire, a mesa, a canyon, a cliff step,
  // rolling ground. Some pads sit in a valley with walls close by, some on a peak with drops each side)
  const px: number[] = [], ph: number[] = [];
  // (left to right, 28 px apart at least: closer, and the ground would stand up as a needle)
  const put = (x: number, h: number) => { if (px.length && x < px[px.length - 1] + 28) return; px.push(x); ph.push(Math.min(hi, Math.max(lo, h))); };
  const SHAPES = ['ridge', 'peaks', 'spire', 'mesa', 'canyon', 'step', 'roll'] as const;
  let last = '';
  // (the caves: their ends, how tall each is inside (px), and the top of the ground over it)
  const caves: { x0: number; x1: number; tall: number; capL: number; capR: number }[] = [];
  let into = 0;   // (where the cave being gone into starts)
  for (let i = 0; i < xs.length; i++) {
    const hard = 0.7 + 0.6 * (i / count), x0 = xs[i], st = sits[i], sh = st.sh;
    if (sh) put(x0 - sh[0], sh[1]);
    put(x0 - FLAT, hs[i]); put(x0 + FLAT, hs[i]);
    if (sh) put(x0 + sh[2], sh[3]);
    if (i === xs.length - 1) break;
    const next = sits[i + 1], h0 = steep(st) ? sh![3] : hs[i], h1 = steep(next) ? next.sh![1] : hs[i + 1];
    const a = (sh ? x0 + sh[2] : x0 + FLAT) + 20, b = xs[i + 1] - (next.sh ? Math.max(next.sh[0], FLAT + EASE) : FLAT + EASE) - 70, w = Math.max(40, b - a);
    const up = Math.max(h0, h1), down = Math.min(h0, h1), at = (f: number) => a + w * f;
    // (to a pad underground: down to its level by a third of the way, a shaft; the rock from halfway. From one: the
    // rock to halfway, then up the shaft past it)
    // (a shaft: the ground's edge, the shaft's floor 32 px on, and the rock 85 px on, as high as the ground it left)
    if (under[i + 1]) { const sx = at(0.3 + 0.15 * rnd()); put(sx, h0); put(sx + 32, h1); into = sx + 85; last = 'cave'; continue; }
    if (under[i]) {
      const x1 = at(0.4 + 0.2 * rnd());
      put(x1 + 53, h0); put(x1 + 85, h1);
      caves.push({ x0: into, x1, tall: tallOf(i), capL: hs[i - 1], capR: h1 });
      last = 'cave'; continue;
    }
    let shape: string;
    do shape = SHAPES[Math.floor(rnd() * SHAPES.length)]; while (shape === last);
    last = shape;
    if (shape === 'ridge') { put(at(0.3 + rnd() * 0.4), up + H * (0.1 + rnd() * 0.15) * hard); }
    else if (shape === 'peaks') { const t = up + H * (0.08 + rnd() * 0.12) * hard; put(at(0.25), t); put(at(0.5), down - H * 0.04); put(at(0.75), t + H * (rnd() - 0.5) * 0.1); }
    else if (shape === 'spire') { const m = 0.3 + rnd() * 0.4, half = Math.max(0.08, 45 / w); put(at(m - half), (up + down) / 2); put(at(m), up + H * (0.2 + rnd() * 0.18) * hard); put(at(m + half), (up + down) / 2); }
    else if (shape === 'mesa') { const t = up + H * (0.06 + rnd() * 0.1) * hard; put(at(0.15), t); put(at(0.85), t); }
    else if (shape === 'canyon') { put(at(0.2), h0); put(at(0.35), lo); put(at(0.65), lo); put(at(0.8), h1); }
    else if (shape === 'step') { put(at(0.45), h0 + H * 0.02); put(at(0.55), h1 + H * 0.02); }
    else { put(at(0.33), (h0 + h1) / 2 + H * (rnd() - 0.5) * 0.12); put(at(0.66), (h0 + h1) / 2 + H * (rnd() - 0.5) * 0.12); }
  }
  px.unshift(0); ph.unshift(ph[0] + H * 0.05); px.push(n); ph.push(ph[ph.length - 1] + H * 0.08);
  const waves = WAVES.map(([times, tall]) => ({ times: times * n / 700, tall: tall * H * 0.022 * (0.55 + 0.9 * rnd()), at: rnd() }));
  for (let i = 0, j = 0; i < n; i++) {
    while (j < px.length - 2 && i > px[j + 1]) j++;
    const f = (i - px[j]) / Math.max(1, px[j + 1] - px[j]), e = (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, f)))) / 2;
    let v = ph[j] + (ph[j + 1] - ph[j]) * e;
    for (const wv of waves) v += wv.tall * Math.sin(2 * Math.PI * (wv.times * (i / n) + wv.at));
    top[i] = v;
  }
  for (const [across, tall] of ROUGH) {
    const knots = Float32Array.from({ length: Math.ceil(n / across) + 2 }, () => rnd() * 2 - 1);
    for (let i = 0; i < n; i++) { const f = i / across, j = Math.floor(f), e = smooth(0, 1, f - j); top[i] += tall * (0.6 + 0.8 * Math.min(1, top[i] / (H * 0.5))) * (knots[j] + (knots[j + 1] - knots[j]) * e); }
  }
  for (let i = 0; i < n; i++) top[i] = Math.min(hi, Math.max(lo, top[i]));
  // (each pad's flat, level, easing back into the ground round it)
  for (let p = 0; p < xs.length; p++) {
    const at = Math.round(xs[p]), floor = hs[p];
    for (let d = -(FLAT + EASE); d <= FLAT + EASE; d++) { const i = at + d; if (i >= 0 && i < n) top[i] = floor + (top[i] - floor) * smooth(0, 1, (Math.abs(d) - FLAT) / EASE); }
  }
  // (each cave's rock: its roof as high over the floor as the cave is tall, a little rough; its top rising from a thin
  // lip at each end to the mountain's top, rough too)
  let roof: Float32Array | undefined, cap: Float32Array | undefined;
  const bumpy = (across: number, len: number) => { const kn = Float32Array.from({ length: Math.ceil(len / across) + 2 }, () => rnd() * 2 - 1); return (u: number) => { const f = u / across, j = Math.floor(f); return kn[j] + (kn[j + 1] - kn[j]) * smooth(0, 1, f - j); }; };
  if (caves.length) {
    roof = new Float32Array(n + 1).fill(NaN); cap = new Float32Array(n + 1).fill(NaN);
    for (const c of caves) {
      // (its top from the ground's height at one end to the other's, rising a little between; never thinner than 35 px)
      const i0 = Math.ceil(c.x0), i1 = Math.min(n - 1, Math.floor(c.x1)), r = bumpy(18, i1 - i0), t = bumpy(34, i1 - i0), t2 = bumpy(12, i1 - i0);
      for (let i = i0; i <= i1; i++) {
        const u = i - i0, f = u / Math.max(1, i1 - i0), under = top[i] + c.tall + 3 * r(u);
        // (its ends worn round: its top eased down over 16 px, its roof up over 10)
        const end = Math.min(i - i0, i1 - i), wear = 12 * (1 - smooth(0, 1, end / 16)), lift = 7 * (1 - smooth(0, 1, end / 10));
        roof[i] = (under + lift) / k; cap[i] = (Math.max(under + 35, c.capL + (c.capR - c.capL) * smooth(0, 1, f) + H * 0.04 * Math.sin(Math.PI * f) + 6 * t(u) * Math.sin(Math.PI * f) + 2 * t2(u)) - wear) / k;
      }
    }
  }
  // (wrecks: here and there between the pads, more the further along; on ground that isn't steep, never in a cave)
  const wrecks: { x: number; y: number; a: number; s: number; kind: number }[] = [];
  for (let i = 1; i < xs.length - 1; i++) {
    if (rnd() > 0.35 + 0.4 * (i / count)) continue;
    for (let tries = 0; tries < 12; tries++) {
      const x = Math.round(xs[i] + FLAT + EASE + 30 + rnd() * Math.max(1, xs[i + 1] - xs[i] - 2 * (FLAT + EASE + 30))), sl = (top[Math.min(n - 1, x + 3)] - top[Math.max(0, x - 3)]) / 6;
      if (Math.abs(sl) > 0.6 || caves.some((c) => x > c.x0 - 30 && x < c.x1 + 30)) continue;
      wrecks.push({ x: x / k, y: top[x] / k, a: Math.atan(sl) + (rnd() - 0.5) * 2.2, s: 0.8 + rnd() * 0.3, kind: rnd() < 0.6 ? 0 : 1 });
      break;
    }
  }
  for (let i = 0; i < n; i++) top[i] /= k;
  top[n] = top[n - 1];
  let peak = 0;
  for (let i = 0; i < n; i++) if (top[i] > peak) peak = top[i];
  const launch = { x: xs[0] / k, y: hs[0] / k + 32 / k, len: size / k, thick: 6 / k };
  const count2 = Math.max(40, Math.min(200 * Math.max(1, Math.round(n / 1600)), Math.round((n * hpx) / 8800)));
  const stars = new Float32Array(count2 * 5);
  for (let i = 0; i < count2 * 5; i += 5) {
    const brightness = Math.pow(rnd(), 3), altitude = rnd();
    stars[i] = rnd() * n;
    stars[i + 1] = Math.pow(altitude, 1.18) * hpx * 0.82;
    stars[i + 2] = 0.45 + brightness * 0.68;
    stars[i + 3] = (0.24 + brightness * 0.55) * (1 - altitude * 0.32);
    stars[i + 4] = rnd();
  }
  return { w: n / k, h: hpx / k, k, top, launch, peak, stars, course: xs.slice(1).map((x, i) => ({ x: x / k, y: hs[i + 1] / k })), roof, cap, caves: caves.map((c) => ({ x0: c.x0 / k, x1: c.x1 / k })), wrecks };
}

// How far a point is above whatever's nearest under or beside it, and which way is out of that there: the hills
// (square off their slope), or the pad when that's nearer: its top, its underside or an end. Under 0: inside it.
export type Surf = { d: number; nx: number; ny: number; pad: boolean };
// The rock over a cave, at x: its roof and its top, and how steep each is; null where there's none
const ROCK = { roof: 0, cap: 0, sr: 0, sc: 0, x0: 0, x1: 0 };
export function rockAt(l: Land, x: number): typeof ROCK | null {
  if (!l.roof || !l.cap) return null;
  const n = l.top.length - 1, f = x * l.k, i = Math.floor(f);
  if (i < 0 || i >= n) return null;
  const r0 = l.roof[i], r1 = l.roof[i + 1], c0 = l.cap[i], c1 = l.cap[i + 1];
  if (Number.isNaN(r0) || Number.isNaN(r1)) return null;
  const t = f - i;
  ROCK.roof = r0 + (r1 - r0) * t; ROCK.cap = c0 + (c1 - c0) * t; ROCK.sr = (r1 - r0) * l.k; ROCK.sc = (c1 - c0) * l.k;
  const c = l.caves?.find((c) => x >= c.x0 - 1 / l.k && x <= c.x1 + 1 / l.k);
  ROCK.x0 = c ? Math.ceil(c.x0 * l.k) / l.k : -Infinity; ROCK.x1 = c ? Math.min(n - 1, Math.floor(c.x1 * l.k)) / l.k : Infinity;
  return ROCK;
}
// (a point in a cave's rock: how far out of it, by the nearest of its roof, its top and its ends, and which way)
export function outOfRock(r: typeof ROCK, x: number, y: number, out: { d: number; nx: number; ny: number }) {
  const lr = Math.hypot(r.sr, 1), lc = Math.hypot(r.sc, 1), down = (y - r.roof) / lr, up = (r.cap - y) / lc, left = x - r.x0, right = r.x1 - x;
  const d = Math.min(down, up, left, right);
  if (d === down) { out.nx = r.sr / lr; out.ny = -1 / lr; } else if (d === up) { out.nx = -r.sc / lc; out.ny = 1 / lc; } else if (d === left) { out.nx = -1; out.ny = 0; } else { out.nx = 1; out.ny = 0; }
  out.d = d;
  return out;
}
const IN = { d: 0, nx: 0, ny: 0 };
export function surfaceAt(l: Land, pad: Pad | null, x: number, y: number, out: Surf): Surf {
  const sl = slopeAt(l, x), len = Math.hypot(sl, 1);
  out.d = (y - heightAt(l, x)) / len; out.nx = -sl / len; out.ny = 1 / len; out.pad = false;
  const r = rockAt(l, x);
  if (r) {
    // (under its roof, how far up to it; over its top, how far down to it; in it, how far to the nearer, below 0)
    const lr = Math.hypot(r.sr, 1), lc = Math.hypot(r.sc, 1);
    let d: number, nx: number, ny: number;
    if (y < r.roof) { d = (r.roof - y) / lr; nx = r.sr / lr; ny = -1 / lr; }
    else if (y > r.cap) { d = (y - r.cap) / lc; nx = -r.sc / lc; ny = 1 / lc; }
    else { const o = outOfRock(r, x, y, IN); d = -o.d; nx = o.nx; ny = o.ny; }
    if (d < out.d) { out.d = d; out.nx = nx; out.ny = ny; }
  }
  deckSurface(l.launch, x, y, out);
  if (pad && !pad.gone) deckSurface(pad, x, y, out);
  return out;
}

function deckSurface(pad: Deck, x: number, y: number, out: Surf) {
  // (a box: outside it, how far to it; inside, how far to its nearest face, below 0)
  const dx = x - pad.x, mid = pad.y - pad.thick / 2, ox = Math.abs(dx) - pad.len / 2, oy = Math.abs(y - mid) - pad.thick / 2, sx = dx >= 0 ? 1 : -1, sy = y >= mid ? 1 : -1;
  let d: number, nx = 0, ny = 0;
  if (ox > 0 && oy > 0) { d = Math.hypot(ox, oy); nx = (sx * ox) / d; ny = (sy * oy) / d; }
  else if (oy > ox) { d = oy; ny = sy; }
  else { d = ox; nx = sx; }
  if (d < out.d) { out.d = d; out.nx = nx; out.ny = ny; out.pad = true; }
}
// Where a line from a point first meets the hills or the pad: gone along it (dx, dy: a metre of it) from (x, y) in
// steps of 0.75 m, as far as `far`; where it's first inside something, halved back to the face. How far along that
// is (-1: nothing that near), and, in out, the face it met
export function strike(l: Land, pad: Pad | null, x: number, y: number, dx: number, dy: number, far: number, out: Surf): number {
  if (surfaceAt(l, pad, x, y, out).d <= 0) return 0;
  for (let t = 0.75, t0 = 0; t <= far; t0 = t, t += 0.75) {
    if (surfaceAt(l, pad, x + dx * t, y + dy * t, out).d > 0) continue;
    let a = t0, b = t;
    for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (surfaceAt(l, pad, x + dx * m, y + dy * m, out).d <= 0) b = m; else a = m; }
    surfaceAt(l, pad, x + dx * b, y + dy * b, out);
    return b;
  }
  return -1;
}
// What's solid, a cell at a time, for the air over it (fire.ts): a grid gx by gy on a stretch of the world whose
// lower left is (x0, y0), `cell` metres a cell. 255 where a whole cell is in the hills or in the pad (a cell part in,
// part out, is air: so nothing put just over a surface is ever put inside it). The stretch is wider than the view:
// past its sides, the hills level at the edges' heights
export function wallsOf(l: Land, pad: Pad | null, gx: number, gy: number, x0: number, y0: number, cell: number, out: Uint8Array): Uint8Array {
  out.fill(0);
  for (let i = 0; i < gx; i++) { const top = Math.min(gy, Math.max(0, Math.floor((Math.min(heightAt(l, x0 + i * cell), heightAt(l, x0 + (i + 1) * cell)) - y0) / cell))); for (let j = 0; j < top; j++) out[j * gx + i] = 255; }
  // (a cave's rock: the cells wholly in it)
  if (l.roof) for (let i = 0; i < gx; i++) {
    const a = rockAt(l, x0 + i * cell), r0 = a?.roof, c0 = a?.cap, b = rockAt(l, x0 + (i + 1) * cell);
    if (r0 === undefined || c0 === undefined || !b) continue;
    const j0 = Math.max(0, Math.ceil((Math.max(r0, b.roof) - y0) / cell)), j1 = Math.min(gy, Math.floor((Math.min(c0, b.cap) - y0) / cell));
    for (let j = j0; j < j1; j++) out[j * gx + i] = 255;
  }
  const fillDeck = (pad: Deck) => {
    const i0 = Math.ceil((pad.x - pad.len / 2 - x0) / cell), i1 = Math.floor((pad.x + pad.len / 2 - x0) / cell) - 1, j0 = Math.ceil((pad.y - pad.thick - y0) / cell), j1 = Math.floor((pad.y - y0) / cell) - 1;
    for (let j = Math.max(0, j0); j <= Math.min(gy - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(gx - 1, i1); i++) out[j * gx + i] = 255;
  };
  fillDeck(l.launch);
  if (pad && !pad.gone) fillDeck(pad);
  return out;
}

// Which pads along a course are flown to in the dark: none of the first two, then more often the further along (12%
// at the third, 40% at the last). From the course's seed alone, apart from its shape, so it's the same on every Mac
export function nightPad(seed: number, i: number, count: number) {
  if (i < 2) return false;
  let x = (seed ^ Math.imul(i + 1, 0x27d4eb2d)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0; x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296 < 0.12 + 0.28 * (i / Math.max(1, count - 1));
}

// A crater where a rocket blew up on the ground: a bowl r metres across either way, depth deep at its middle, its
// dirt thrown up into a low rim out to 1.4 r. Only where it came down on the ground itself (within 3 m of it, any
// way: on a steep side, the ground 3 m across may be well above or below), and never into a pad's flat or the launch
// deck, so every pad can still be landed on. On a steep side only the ground about as high as where it hit gives
// way, not a summit over it. True: the ground changed
export function crater(l: Land, x: number, y: number, r: number, deep: number) {
  let near = false;
  for (let m = x - 3; m <= x + 3 && !near; m += 0.25) near = Math.hypot(m - x, heightAt(l, m) - y) <= 3;
  if (!near) return false;
  // (a side too steep to show a bowl in: it's dug at its foot instead, where what's left of the rocket comes down)
  const slope = (m: number) => (heightAt(l, m + 0.5) - heightAt(l, m - 0.5));
  if (Math.abs(slope(x)) > 1.5) {
    const down = slope(x) > 0 ? -1 : 1;
    for (let go = 0; go < 3 * r && Math.abs(slope(x)) > 0.6; go += 0.25) x += down * 0.25;
    y = heightAt(l, x);
  }
  const k = l.k, n = l.top.length - 1, keep = (m: number) =>
    Math.abs(m - l.launch.x) < l.launch.len / 2 + 4 || (l.course ?? []).some((p) => Math.abs(m - p.x) < 70 / k);
  let changed = false;
  for (let i = Math.max(0, Math.floor((x - 1.4 * r) * k)); i <= Math.min(n, Math.ceil((x + 1.4 * r) * k)); i++) {
    const m = i / k, u = Math.abs(m - x) / r;
    if (keep(m)) continue;
    const dent = u < 1 ? -deep * (1 - u * u) ** 1.5 + deep * 0.25 * smooth(0.6, 1, u) : deep * 0.25 * (1 - smooth(1, 1.4, u));
    const level = 1 - smooth(deep, 2.5 * deep, Math.abs(l.top[i] - y));
    if (level <= 0) continue;
    l.top[i] = Math.max(0.5, l.top[i] + dent * level); changed = true;
  }
  return changed;
}
