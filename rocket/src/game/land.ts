// Terrain for a game, in metres: x to the right from the view's left edge, y up from its foot (k: px per metre).
// Holds the ground, the stars, the launch deck, pad sites, caves and wrecks. The same seed and view size always
// give the same terrain. Past the view's sides the ground continues level at the edge height, out of sight.

import { smooth } from './math';

export type Land = {
  w: number; h: number; k: number;   // view size, m; px per metre
  top: Float32Array;                 // ground height per px column, m, plus a trailing copy of the last
  launch: Deck;                      // permanent launch deck; also solid in the air simulation
  past?: Deck[];                     // pads left behind, oldest first: still there, and solid like the launch deck
  peak: number;                      // highest ground, m
  stars: Float32Array;               // per star: x, y (px from top left), radius, brightness, colour
  course?: { x: number; y: number }[];   // each pad's centre x and ground height, left to right
  // Caves: rock roof and top height per px column, m (NaN where there is no cave), and each cave's ends.
  roof?: Float32Array; cap?: Float32Array; caves?: { x0: number; x1: number }[];
  // Wrecked rockets on the ground: position (m), tilt (rad), scale, and kind.
  wrecks?: { x: number; y: number; a: number; s: number; kind: number }[];
};
// Top centre, length and thickness, m.
export type Deck = { x: number; y: number; len: number; thick: number };
export type Pad = Deck & { born: number; gone: number; used: boolean; ground?: boolean; dark?: boolean; night?: boolean };   // born, gone: game-clock seconds (0: not yet). dark: lamp out. night: approached in the dark

const WAVES: [number, number][] = [[1, 1], [2, 0.5], [3, 0.3], [5, 0.13], [8, 0.05]];   // cycles per 700 px, amplitude relative to the first
const EASE = 30;                 // px over which a pad's flat blends into the slope
// Roughness at three scales: bump width px, height px. Higher ground is rougher.
const ROUGH: [number, number][] = [[64, 4.5], [26, 2.2], [11, 1]];
export const PAD_THICK = 8;      // px

// Seeded PRNG (mulberry32), uniform in [0, 1).
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// Ground height at x, m, interpolated; level beyond either side.
export function heightAt(l: Land, x: number) {
  const n = l.top.length - 1, f = Math.min(n, Math.max(0, x * l.k)), i = Math.min(n - 1, Math.floor(f));
  return l.top[i] + (l.top[i + 1] - l.top[i]) * (f - i);
}
// Ground slope at x (rise over run), measured across 3 px so single-pixel steps don't show.
export const slopeAt = (l: Land, x: number) => { const d = 1.5 / l.k; return (heightAt(l, x + d) - heightAt(l, x - d)) / (2 * d); };

// Builds a course: a start pad near the left, then `count` pads left to right, each on its own carved level,
// with a ridge, dip or rolling ground between them and small waves over all but the flats. Ground spans 3% to
// 70% of the height, pads 6% to 52% so there is sky above. Deterministic for a given seed and size.
export function courseOf(seed: number, wpx: number, hpx: number, k: number, size: number, count: number): Land {
  const rnd = rng(seed ^ 0x5bd1e995), n = Math.max(2, Math.round(wpx)), H = hpx, top = new Float32Array(n + 1);
  const FLAT = size / 2 + 6, edge = FLAT + 50, start = edge, span = n - edge - start;
  const lo = H * 0.03, hi = H * 0.7, padLo = H * 0.06, padHi = H * 0.52;
  // Pad positions and levels. Gaps of 0.85 to 1.35 even shares are drawn first, then scaled so the last pad ends
  // the course. Each level steps 8% to 30% of the height from the last, kept within the pad band.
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
  // Some pads are in caves, reached down one shaft and left up another: more often further along, never two in a
  // row, never the first or last. The floor is deep enough that the rock above matches the neighbouring pads'
  // ground, where there is room.
  const under = xs.map(() => false), tallOf = (i: number) => Math.max(112, 150 - 30 * (0.7 + 0.6 * (i / count)));
  for (let i = 2; i < count; i++) {
    const deep = Math.min(hs[i - 1], hs[i + 1]) - tallOf(i) - 45 - H * 0.04 * rnd();
    if (!under[i - 1] && deep >= padLo && rnd() < 0.2 + 0.45 * (i / count)) { under[i] = true; hs[i] = deep; }
  }
  // Each pad's setting, chosen before the ground around it: plain; valley (walls close by); peak (drops each
  // side); pit (sheer walls, reachable only from above); or ledge (cliff one side, drop the other). Pits and
  // ledges get more common further along, never at the first pad or next to a cave.
  type Sit = { kind: 'plain' | 'valley' | 'peak' | 'pit' | 'ledge'; sh: [number, number, number, number] | null };   // sh: shoulder offset and height left, then right, px
  const sits: Sit[] = xs.map((x0, i) => {
    const hard = 0.7 + 0.6 * (i / count), h0 = hs[i], r = rnd();
    if (i === 0 || under[i]) return { kind: 'plain', sh: null };
    const nearCave = under[i - 1] || under[i + 1];
    if (!nearCave && i >= 2 && r < 0.12 + 0.22 * (i / count)) {
      // Pit: floor lowered, rim 30% to 46% of the height above it, deeper when harder.
      const floor = Math.max(padLo, h0 - H * 0.12 * rnd()); hs[i] = floor;
      const rim = Math.min(hi * 0.94, floor + H * (0.3 + 0.16 * rnd()) * hard), out = FLAT + 30;
      return { kind: 'pit', sh: [out, rim, out, rim] };
    }
    if (!nearCave && i >= 2 && r < 0.12 + 0.22 * (i / count) + 0.14 * hard) {
      // Ledge: a cliff 30 px off one end, 20% to 32% of the height above; a drop 40 px off the other.
      const cliff = Math.min(hi * 0.94, h0 + H * (0.2 + 0.12 * rnd()) * hard), drop = Math.max(lo, h0 - H * (0.12 + 0.1 * rnd()) * hard);
      return rnd() < 0.5 ? { kind: 'ledge', sh: [FLAT + 30, cliff, FLAT + 40, drop] } : { kind: 'ledge', sh: [FLAT + 40, drop, FLAT + 30, cliff] };
    }
    const wall = FLAT + EASE + 12 + rnd() * 30;
    if (rnd() < 0.22 * hard) { const a = h0 + H * (0.12 + rnd() * 0.12) * hard, b = h0 + H * (0.12 + rnd() * 0.12) * hard; return { kind: 'valley', sh: [wall, a, wall, b] }; }
    if (rnd() < 0.18 * hard) { const a = h0 - H * (0.1 + rnd() * 0.1) * hard, b = h0 - H * (0.1 + rnd() * 0.1) * hard; return { kind: 'peak', sh: [wall, a, wall, b] }; }
    return { kind: 'plain', sh: null };
  });
  // Between pads, the ground starts and ends at a pit's rim or a ledge's cliff or drop rather than the pad's level.
  const steep = (st: Sit) => st.kind === 'pit' || st.kind === 'ledge';
  // Control points for the ground. Each gap gets a shape different from the previous one, taller and tighter
  // further along.
  const px: number[] = [], ph: number[] = [];
  // Points go left to right at least 28 px apart; closer would make needle-like spikes.
  const put = (x: number, h: number) => { if (px.length && x < px[px.length - 1] + 28) return; px.push(x); ph.push(Math.min(hi, Math.max(lo, h))); };
  const SHAPES = ['ridge', 'peaks', 'spire', 'mesa', 'canyon', 'step', 'roll'] as const;
  let last = '';
  // Caves: ends, interior height px, and ground height at each end.
  const caves: { x0: number; x1: number; tall: number; capL: number; capR: number }[] = [];
  let into = 0;   // start x of the cave being entered
  for (let i = 0; i < xs.length; i++) {
    const hard = 0.7 + 0.6 * (i / count), x0 = xs[i], st = sits[i], sh = st.sh;
    if (sh) put(x0 - sh[0], sh[1]);
    put(x0 - FLAT, hs[i]); put(x0 + FLAT, hs[i]);
    if (sh) put(x0 + sh[2], sh[3]);
    if (i === xs.length - 1) break;
    const next = sits[i + 1], h0 = steep(st) ? sh![3] : hs[i], h1 = steep(next) ? next.sh![1] : hs[i + 1];
    const a = (sh ? x0 + sh[2] : x0 + FLAT) + 20, b = xs[i + 1] - (next.sh ? Math.max(next.sh[0], FLAT + EASE) : FLAT + EASE) - 70, w = Math.max(40, b - a);
    const up = Math.max(h0, h1), down = Math.min(h0, h1), at = (f: number) => a + w * f;
    // Into a cave pad: a shaft down to its level, its floor 32 px past the edge and the rock starting 85 px past
    // it. Out of one: the rock ends, then a shaft climbs back up.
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
  // Flatten each pad's site, blending into the surrounding ground over EASE px.
  for (let p = 0; p < xs.length; p++) {
    const at = Math.round(xs[p]), floor = hs[p];
    for (let d = -(FLAT + EASE); d <= FLAT + EASE; d++) { const i = at + d; if (i >= 0 && i < n) top[i] = floor + (top[i] - floor) * smooth(0, 1, (Math.abs(d) - FLAT) / EASE); }
  }
  // Cave rock: the roof sits the cave's height above the floor, slightly rough; the top rises from a thin lip at
  // each end to the surrounding ground level, also rough.
  let roof: Float32Array | undefined, cap: Float32Array | undefined;
  const bumpy = (across: number, len: number) => { const kn = Float32Array.from({ length: Math.ceil(len / across) + 2 }, () => rnd() * 2 - 1); return (u: number) => { const f = u / across, j = Math.floor(f); return kn[j] + (kn[j + 1] - kn[j]) * smooth(0, 1, f - j); }; };
  if (caves.length) {
    roof = new Float32Array(n + 1).fill(NaN); cap = new Float32Array(n + 1).fill(NaN);
    for (const c of caves) {
      // The top runs from one end's ground height to the other's, bulging slightly between; at least 35 px thick.
      const i0 = Math.ceil(c.x0), i1 = Math.min(n - 1, Math.floor(c.x1)), r = bumpy(18, i1 - i0), t = bumpy(34, i1 - i0), t2 = bumpy(12, i1 - i0);
      for (let i = i0; i <= i1; i++) {
        const u = i - i0, f = u / Math.max(1, i1 - i0), under = top[i] + c.tall + 3 * r(u);
        // Rounded ends: the top eased down over 16 px, the roof raised over 10 px.
        const end = Math.min(i - i0, i1 - i), wear = 12 * (1 - smooth(0, 1, end / 16)), lift = 7 * (1 - smooth(0, 1, end / 10));
        roof[i] = (under + lift) / k; cap[i] = (Math.max(under + 35, c.capL + (c.capR - c.capL) * smooth(0, 1, f) + H * 0.04 * Math.sin(Math.PI * f) + 6 * t(u) * Math.sin(Math.PI * f) + 2 * t2(u)) - wear) / k;
      }
    }
  }
  // Wrecks between pads, more often further along, on gentle slopes and never in a cave.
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

// Distance from a point to the nearest surface (ground, cave rock or a deck) and the outward normal there.
// Negative inside. pad: the nearest surface is a deck.
export type Surf = { d: number; nx: number; ny: number; pad: boolean };
// Cave rock at x: roof and top heights, their slopes, and the cave's ends; null where there is none.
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
// Distance out of cave rock through the nearest of roof, top or ends, and the outward direction.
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
    // Below the roof: distance up to it. Above the top: distance down. Inside: distance to the nearest face, negative.
    const lr = Math.hypot(r.sr, 1), lc = Math.hypot(r.sc, 1);
    let d: number, nx: number, ny: number;
    if (y < r.roof) { d = (r.roof - y) / lr; nx = r.sr / lr; ny = -1 / lr; }
    else if (y > r.cap) { d = (y - r.cap) / lc; nx = -r.sc / lc; ny = 1 / lc; }
    else { const o = outOfRock(r, x, y, IN); d = -o.d; nx = o.nx; ny = o.ny; }
    if (d < out.d) { out.d = d; out.nx = nx; out.ny = ny; }
  }
  deckSurface(l.launch, x, y, out);
  if (l.past) for (const p of l.past) deckSurface(p, x, y, out);
  if (pad && !pad.gone) deckSurface(pad, x, y, out);
  return out;
}

function deckSurface(pad: Deck, x: number, y: number, out: Surf) {
  // Box distance: outside, to the box; inside, to the nearest face, negative.
  const dx = x - pad.x, mid = pad.y - pad.thick / 2, ox = Math.abs(dx) - pad.len / 2, oy = Math.abs(y - mid) - pad.thick / 2, sx = dx >= 0 ? 1 : -1, sy = y >= mid ? 1 : -1;
  let d: number, nx = 0, ny = 0;
  if (ox > 0 && oy > 0) { d = Math.hypot(ox, oy); nx = (sx * ox) / d; ny = (sy * oy) / d; }
  else if (oy > ox) { d = oy; ny = sy; }
  else { d = ox; nx = sx; }
  if (d < out.d) { out.d = d; out.nx = nx; out.ny = ny; out.pad = true; }
}
// Ray cast against the ground and decks: steps 0.75 m along the unit direction (dx, dy) up to `far`, then
// bisects to the surface. Returns the distance (0 if starting inside, -1 if nothing) and writes the surface into out.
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
// Solid cells for the air simulation (fire.ts): a gx by gy grid with lower left (x0, y0), `cell` metres per
// cell. 255 marks cells wholly inside the ground or a deck; partly filled cells stay open, so nothing placed just
// above a surface ends up inside it. The grid can extend past the view, where the ground continues level.
export function wallsOf(l: Land, pad: Pad | null, gx: number, gy: number, x0: number, y0: number, cell: number, out: Uint8Array): Uint8Array {
  out.fill(0);
  for (let i = 0; i < gx; i++) { const top = Math.min(gy, Math.max(0, Math.floor((Math.min(heightAt(l, x0 + i * cell), heightAt(l, x0 + (i + 1) * cell)) - y0) / cell))); for (let j = 0; j < top; j++) out[j * gx + i] = 255; }
  // Cave rock: cells wholly inside it.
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
  if (l.past) for (const p of l.past) fillDeck(p);
  if (pad && !pad.gone) fillDeck(pad);
  return out;
}

// Whether pad i is approached in the dark: never the first two, then increasingly likely further along, up to
// 40% at the last. Derived from the seed alone, independent of the terrain.
export function nightPad(seed: number, i: number, count: number) {
  if (i < 2) return false;
  let x = (seed ^ Math.imul(i + 1, 0x27d4eb2d)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0; x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296 < 0.12 + 0.28 * (i / Math.max(1, count - 1));
}

// Digs a crater where a rocket exploded on the ground: a bowl of radius r and depth `deep` with a low rim out to
// 1.4 r. Only if the impact was within 3 m of the ground, and never into a pad's flat or the launch deck, so every
// pad stays landable. On a steep side only ground near the impact height gives way, not a summit above it.
// Returns true if the ground changed.
export function crater(l: Land, x: number, y: number, r: number, deep: number) {
  let near = false;
  for (let m = x - 3; m <= x + 3 && !near; m += 0.25) near = Math.hypot(m - x, heightAt(l, m) - y) <= 3;
  if (!near) return false;
  // Too steep for a bowl: move down to the foot of the slope and dig there.
  const slope = (m: number) => (heightAt(l, m + 0.5) - heightAt(l, m - 0.5));
  if (Math.abs(slope(x)) > 1.5) {
    const down = slope(x) > 0 ? -1 : 1;
    for (let go = 0; go < 3 * r && Math.abs(slope(x)) > 0.6; go += 0.25) x += down * 0.25;
    y = heightAt(l, x);
  }
  const k = l.k, n = l.top.length - 1, keep = (m: number) =>
    Math.abs(m - l.launch.x) < l.launch.len / 2 + 4 || (l.past ?? []).some((p) => Math.abs(m - p.x) < p.len / 2 + 4) || (l.course ?? []).some((p) => Math.abs(m - p.x) < 70 / k);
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
