import type { Shape } from './drawing';

// A rocket as the physics sees it, worked out from its drawing. A rocket is drawn in parts (drawing.ts); each part's
// closed outlines are taken as plates of even thickness, so its mass sits where its shape puts it: the centre of
// gravity and how hard it is to turn both come from the outlines, as does where the air pushes on it (the middle of
// its side-on area). Thrusters are mounted by rule, not by coordinate (under the part's lowest centre shape, or on a
// flank some way up it), and a stage's landing legs are the legs drawn on another part, made smaller and hinged at
// its own base. So a rocket of another shape flies with nothing else changed: draw it, say what each part weighs and
// which stage it belongs to (a RocketSpec), and the rest follows.
//
// Body frame, in metres: x to the right, y up the rocket from where its feet stand.

export type Frame = { cx: number; feet: number; scale: number };   // the drawing's centre line, its feet's y, metres per unit
export type Poly = { pts: [number, number][]; area: number; cx: number; cy: number; iz: number };   // (iz: its second moment of area about its own centre)

export type PartSpec = { dry: number; ballast?: number };           // kg, spread over its outlines; ballast: more along its base (a heat shield)
export type Mount = 'base' | 'left' | 'right';
export type PlumeName = 'main' | 'vac' | 'jet';                     // how its exhaust is drawn: a big engine's; a small engine's; a small jet
export type ThrusterSpec = {
  part: number; mount: Mount; at?: number;   // (at: how far up its part a flank mount sits, 0 its base, 1 its top)
  role: 'main' | 'side' | 'split';   // main: burns with the throttle. side: fires to turn it. split: burns with the throttle, and turning throttles the one on the side it's turning to down
  cant: number;                 // degrees its exhaust leans outward from straight down the rocket
  thrust: number; ve: number;   // newtons at full; exhaust speed, m/s (so what it burns: thrust / ve, kg/s)
  gimbal: number;               // degrees it can swing either way to steer
  spool: number;                // seconds to answer the throttle
  mouth?: number;               // its nozzle's width, m, if not the width of what it's mounted under
  plume: PlumeName;
};
export type StageSpec = {
  name: string; parts: number[];      // (parts: indexes into the drawing's, top down)
  prop: number; tank: number;         // propellant, kg, and the part it's carried in
  thrusters: ThrusterSpec[];
  gear?: { legs: number; scale: number };   // legs that fold out from its base: those drawn on that part, at this scale
  fold?: boolean;                     // its own legs (drawn on its lowest part) fold up along it once it's off the ground
  cd: { nose: number; tail: number; side: number };   // drag, flying nose first, tail first, and side on
  sas: number;                        // how fast its attitude control stops a spin, per second
};
export type RocketSpec = { parts: PartSpec[]; stages: StageSpec[] };   // (stages: the one that burns first, first)

export type Thruster = { x: number; y: number; dx: number; dy: number; thrust: number; ve: number; gimbal: number; spool: number; plume: PlumeName; width: number; roll: number; side: boolean; split: boolean };
export type Tank = { stage: number; x: number; y: number; w: number; h: number };
// a leg: its shapes on the drawing it's taken from, the point of that drawing it swings about, where that point is
// hinged on this body, where its foot is from the hinge once it's down, and how far it turns to stow (anticlockwise +);
// one that folds in two, where its knee is (on the drawing, as the pivot is) and how far its lower half folds there
export type Leg = { side: -1 | 1; shapes: number[]; pivot: [number, number]; hinge: [number, number]; foot: [number, number]; stow: number; knee: [number, number]; bend: number };
export type Gear = { part: number; scale: number; legs: Leg[] };
export type Body = {
  stage: number; parts: number[]; polys: Poly[]; hull: Float64Array;
  dry: number; dx: number; dy: number; di: number;        // dry mass, where its centre is, its inertia about that
  tanks: Tank[]; thrusters: Thruster[]; gear: Gear | null; fold: Gear | null;   // (fold: its own legs, that fold up after lift-off)
  minX: number; maxX: number; minY: number; maxY: number; length: number; core: number;   // (core: its width without legs)
  side: number; front: number; cpx: number; cpy: number;  // side-on and head-on area, m²; where the air's push acts
  cd: StageSpec['cd']; sas: number;
};
export type Mass = { m: number; cx: number; cy: number; i: number };
type PartLeg = { side: -1 | 1; shapes: number[]; top: [number, number]; foot: [number, number] };
type PartGeo = { polys: Poly[]; minX: number; maxX: number; minY: number; maxY: number; area: number; legs: PartLeg[] };
export type Rocket = { spec: RocketSpec; frame: Frame; parts: PartGeo[] };

// a path's outlines as points (straight segments as drawn; a curve by its end point)
function rings(d: string): { pts: [number, number][]; closed: boolean }[] {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [], out: { pts: [number, number][]; closed: boolean }[] = [];
  const SKIP: Record<string, number> = { C: 4, S: 2, Q: 2, T: 0, A: 5 };
  let cur: [number, number][] = [], x = 0, y = 0, cmd = '', i = 0;
  const num = () => Number(toks[i++]);
  while (i < toks.length) {
    const from = i;
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(), c = cmd.toUpperCase();
    if (c === 'Z') { if (cur.length) out.push({ pts: cur, closed: true }); cur = []; }
    else if (c === 'M') { if (cur.length) out.push({ pts: cur, closed: false }); x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); cur = [[x, y]]; cmd = rel ? 'l' : 'L'; }
    else if (c === 'H') { x = (rel ? x : 0) + num(); cur.push([x, y]); }
    else if (c === 'V') { y = (rel ? y : 0) + num(); cur.push([x, y]); }
    else if (c === 'L' || c in SKIP) { i += SKIP[c] ?? 0; x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); cur.push([x, y]); }
    if (i === from) i++;   // (nothing it knows: on to the next)
  }
  if (cur.length) out.push({ pts: cur, closed: false });
  return out;
}
function polyOf(pts: [number, number][]): Poly | null {
  const n = pts.length;
  if (n < 3) return null;
  let a = 0, cx = 0, cy = 0, j = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n], c = x0 * y1 - x1 * y0;
    a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; j += c * (x0 * x0 + x0 * x1 + x1 * x1 + y0 * y0 + y0 * y1 + y1 * y1);
  }
  a /= 2;
  if (Math.abs(a) < 1e-6) return null;
  cx /= 6 * a; cy /= 6 * a;
  return { pts, area: Math.abs(a), cx, cy, iz: Math.max(0, Math.abs(j / 12) - Math.abs(a) * (cx * cx + cy * cy)) };
}

export function rocketOf(shapes: Shape[][], frame: Frame, spec: RocketSpec): Rocket {
  const parts = shapes.map((list) => {
    const polys: Poly[] = [], each: { pts: [number, number][]; closed: boolean; stroke: boolean }[] = [];
    for (const s of list) {
      const all: [number, number][] = [];
      let closed = false;
      for (const r of rings(s.d)) {
        const pts = r.pts.map(([x, y]) => [(x - frame.cx) * frame.scale, (frame.feet - y) * frame.scale] as [number, number]);
        all.push(...pts); closed ||= r.closed;
        // (mass from its outlines, not its fills: a fill repeats an outline that's there already)
        if (s.stroke && r.closed) { const p = polyOf(pts); if (p) polys.push(p); }
      }
      each.push({ pts: all, closed, stroke: !!s.stroke });
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, area = 0;
    for (const p of polys) { area += p.area; for (const [x, y] of p.pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); } }
    // its legs, if it's drawn with any: the closed shapes well off its centre line, a set each side. A leg swings
    // about its topmost point; its foot is the middle of its lowest points
    const mid = (minX + maxX) / 2, half = (maxX - minX) / 2, legs: PartLeg[] = [];
    for (const side of [-1, 1] as const) {
      const mine: number[] = [], pts: [number, number][] = [];
      each.forEach((e, i) => { if (!e.closed || !e.pts.length) return; const cx = e.pts.reduce((a, p) => a + p[0], 0) / e.pts.length; if ((cx - mid) * side > half * 0.25) { mine.push(i); if (e.stroke) pts.push(...e.pts); } });
      if (!pts.length) continue;
      const top = pts.reduce((a, p) => (p[1] > a[1] ? p : a)), low = Math.min(...pts.map((p) => p[1])), feet = pts.filter((p) => p[1] < low + 0.35);
      legs.push({ side, shapes: mine, top, foot: [feet.reduce((a, p) => a + p[0], 0) / feet.length, feet.reduce((a, p) => a + p[1], 0) / feet.length] });
    }
    return { polys, minX, maxX, minY, maxY, area, legs };
  });
  return { spec, frame, parts };
}

// a part's flank at some height: the outermost its outlines reach there, on one side
function flank(p: PartGeo, y: number, side: -1 | 1) {
  let x = (p.minX + p.maxX) / 2;
  for (const q of p.polys) for (let i = 0; i < q.pts.length; i++) {
    const [x0, y0] = q.pts[i], [x1, y1] = q.pts[(i + 1) % q.pts.length];
    if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
    const at = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
    if ((at - x) * side > 0) x = at;
  }
  return x;
}
// where a thruster goes on a part: under the lowest of its shapes that sits on the centre line (a bell, not a leg),
// or on a flank, so far up it
function mountOf(p: PartGeo, where: Mount, up = 0.1) {
  const mid = (p.minX + p.maxX) / 2, half = (p.maxX - p.minX) / 2;
  if (where === 'base') {
    let best: Poly | null = null, low = Infinity;
    for (const q of p.polys) { if (Math.abs(q.cx - mid) > half * 0.25) continue; const y = Math.min(...q.pts.map((v) => v[1])); if (y < low) { low = y; best = q; } }
    if (!best) return { x: mid, y: p.minY, w: half * 0.5 };
    const xs = best.pts.filter((v) => v[1] < low + 0.05).map((v) => v[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
    return { x: (x0 + x1) / 2, y: low, w: x1 - x0 || half * 0.5 };
  }
  const y = p.minY + (p.maxY - p.minY) * up, x = flank(p, y, where === 'left' ? -1 : 1);
  return { x: mid + (x - mid) * 0.97, y, w: half * 0.16 };
}

// what flies: the stages from one up to another, stacked; the lowest of them is the one whose engines burn
export function bodyOf(r: Rocket, from: number, to = r.spec.stages.length): Body {
  const stages = r.spec.stages.slice(from, to), parts = stages.flatMap((s) => s.parts), st = stages[0];
  const polys: Poly[] = [], pts: number[] = [];
  let dry = 0, mx = 0, my = 0, side = 0, ax = 0, ay = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, core = 0;
  const lumps: { m: number; x: number; y: number; i: number }[] = [];
  for (const k of parts) {
    const p = r.parts[k], sp = r.spec.parts[k], per = sp.dry / Math.max(1e-6, p.area);
    for (const q of p.polys) {
      polys.push(q); lumps.push({ m: q.area * per, x: q.cx, y: q.cy, i: q.iz * per });
      side += q.area; ax += q.cx * q.area; ay += q.cy * q.area;
      for (const [x, y] of q.pts) { pts.push(x, y); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    }
    const mid = (p.minX + p.maxX) / 2, half = (p.maxX - p.minX) / 2;
    for (const q of p.polys) if (Math.abs(q.cx - mid) <= half * 0.25) core = Math.max(core, Math.max(...q.pts.map((v) => v[0])) - Math.min(...q.pts.map((v) => v[0])));
    if (sp.ballast) lumps.push({ m: sp.ballast, x: mid, y: p.minY + 0.3, i: (sp.ballast * (half * 2) ** 2) / 12 });
  }
  for (const l of lumps) { dry += l.m; mx += l.m * l.x; my += l.m * l.y; }
  const dx = mx / dry, dy = my / dry;
  let di = 0;
  for (const l of lumps) di += l.i + l.m * ((l.x - dx) ** 2 + (l.y - dy) ** 2);
  const tanks = stages.map((s, i): Tank => {
    const p = r.parts[s.tank], big = p.polys.reduce((a, b) => (b.area > a.area ? b : a), p.polys[0]);
    const xs = big.pts.map((v) => v[0]), ys = big.pts.map((v) => v[1]);
    return { stage: from + i, x: big.cx, y: big.cy, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  });
  const thrusters = st.thrusters.map((t): Thruster => {
    const at = mountOf(r.parts[t.part], t.mount, t.at), c = (t.cant * Math.PI) / 180, out = t.mount === 'left' ? -1 : t.mount === 'right' ? 1 : 0;
    return { x: at.x, y: at.y, dx: out * Math.sin(c), dy: -Math.cos(c), thrust: t.thrust, ve: t.ve, gimbal: (t.gimbal * Math.PI) / 180, spool: t.spool, plume: t.plume, width: t.mouth ?? at.w, roll: -out, side: t.role === 'side', split: t.role === 'split' };
  });
  // (a jet fires for the way it turns it: one above the centre of gravity, pushing out, turns the nose away from its
  // side; one below it, toward it. So which way the stick asks of each one is worked out from where it is)
  for (const T of thrusters) if (T.side) { const rx = T.x - dx, ry = T.y - dy, tz = rx * -T.dy - ry * -T.dx; T.roll = tz < 0 ? 1 : -1; }
  // (legs, for a stage that lands on its own: another part's, smaller, hinged just inside its base's corners)
  let gear: Gear | null = null;
  if (st.gear) {
    const low = r.parts[st.parts[st.parts.length - 1]], src = r.parts[st.gear.legs], sc = st.gear.scale, mid = (low.minX + low.maxX) / 2, y = low.minY + (low.maxY - low.minY) * 0.04;
    gear = { part: st.gear.legs, scale: sc, legs: src.legs.map((l): Leg => ({ side: l.side, shapes: l.shapes, pivot: l.top, hinge: [mid + (flank(low, y, l.side) - mid) * 0.93, y], foot: [(l.foot[0] - l.top[0]) * sc, (l.foot[1] - l.top[1]) * sc], stow: l.side * STOW, knee: l.top, bend: 0 })) };
  }
  // (its own legs, folding in two: each one's lower half folds up about its knee, outside it, till it lies along its
  // upper half; and the whole swings in about its top till it hangs down the flank, 5° out; folded, the lower half
  // leans 10° out from straight up)
  let fold: Gear | null = null;
  if (st.fold) {
    const at = st.parts[st.parts.length - 1], d = Math.PI / 180;
    fold = { part: at, scale: 1, legs: r.parts[at].legs.map((l): Leg => {
      const fx = l.foot[0] - l.top[0], fy = l.foot[1] - l.top[1], out = Math.atan2(l.side * fx, -fy);   // (out: how far it leans from straight down)
      return { side: l.side, shapes: l.shapes, pivot: l.top, hinge: l.top, foot: [fx, fy], stow: l.side * (5 * d - out), knee: [l.top[0] + fx / 2, l.top[1] + fy / 2], bend: l.side * (165 * d) };
    }) };
  }
  return {
    stage: from, parts, polys, hull: Float64Array.from(pts), dry, dx, dy, di, tanks, thrusters, gear, fold,
    minX, maxX, minY, maxY, length: maxY - minY, core: core || maxX - minX,
    side, front: Math.PI * ((core || maxX - minX) / 2) ** 2, cpx: ax / side, cpy: ay / side, cd: st.cd, sas: st.sas,
  };
}

// its mass right now: dry, and what's left in each tank (a tank's propellant as a block the size of the tank)
export function massOf(b: Body, props: ArrayLike<number>, out: Mass): Mass {
  let m = b.dry, mx = b.dry * b.dx, my = b.dry * b.dy;
  for (const t of b.tanks) { const p = props[t.stage]; m += p; mx += p * t.x; my += p * t.y; }
  const cx = mx / m, cy = my / m;
  let i = b.di + b.dry * ((b.dx - cx) ** 2 + (b.dy - cy) ** 2);
  for (const t of b.tanks) { const p = props[t.stage]; i += (p * (t.w * t.w + t.h * t.h)) / 12 + p * ((t.x - cx) ** 2 + (t.y - cy) ** 2); }
  out.m = m; out.cx = cx; out.cy = cy; out.i = i;
  return out;
}

// A leg, folded out by so much (0 stowed up its flank, 1 down): how far it's turned from down, and where that puts
// its foot
const STOW = (160 * Math.PI) / 180;
const legTurn = (l: Leg, out: number) => l.stow * (1 - out);
export function footOf(l: Leg, out: number, to: [number, number]): [number, number] {
  const a = legTurn(l, out), c = Math.cos(a), s = Math.sin(a);
  to[0] = l.hinge[0] + l.foot[0] * c - l.foot[1] * s; to[1] = l.hinge[1] + l.foot[0] * s + l.foot[1] * c;
  return to;
}

// The lander (drawing.ts): an engine stage that carries it up and is let go, and the capsule that flies on and lands.
// The capsule has one engine under it, straight down its length, and a small jet high on each flank, leaning a
// little downward: a jet pushes its side of the nose across (and up a little), which turns the capsule. Its legs are
// the booster's own, at 0.36 of their size. (The engine stage is never flown here: the capsule flies from stage 1,
// and takes only its legs from it. Its folding legs are Mission Control's, kept with it.)
export const LANDER_SPEC: RocketSpec = {
  parts: [{ dry: 500 }, { dry: 3600, ballast: 2000 }, { dry: 26_000 }, { dry: 32_000 }],   // nose, capsule, tank, engine
  stages: [
    { name: 'Booster', parts: [2, 3], prop: 32_000, tank: 2, fold: true, sas: 1.6, cd: { nose: 0.4, tail: 0.9, side: 1.1 },
      thrusters: [{ part: 3, mount: 'base', role: 'main', cant: 0, thrust: 1_420_000, ve: 2600, gimbal: 11, spool: 0.7, plume: 'main' }] },
    { name: 'Capsule', parts: [0, 1], prop: 3900, tank: 1, gear: { legs: 3, scale: 0.36 }, sas: 2.6, cd: { nose: 0.45, tail: 1.3, side: 1.15 },
      thrusters: [
        { part: 1, mount: 'base', role: 'main', cant: 0, thrust: 150_000, ve: 1800, gimbal: 0, spool: 0.1, mouth: 1.5, plume: 'vac' },
        { part: 1, mount: 'left', at: 0.8, role: 'side', cant: 70, thrust: 30_000, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.5, plume: 'jet' },
        { part: 1, mount: 'right', at: 0.8, role: 'side', cant: 70, thrust: 30_000, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.5, plume: 'jet' },
      ] },
  ],
};

// Apollo's lunar module (drawing.ts): wide and squat, heavy at its descent stage. One engine under it that swings a
// little (6° either way, as the real one did), and jets on the corners of its ascent stage. Light for its size, so it
// lifts off and turns briskly; wide, so steady to land.
export const APOLLO_SPEC: RocketSpec = {
  parts: [{ dry: 1500 }, { dry: 1300, ballast: 500 }],   // ascent stage, descent stage
  stages: [
    { name: 'Apollo LM', parts: [0, 1], prop: 1700, tank: 1, sas: 2.0, cd: { nose: 0.8, tail: 1.2, side: 1.2 },
      thrusters: [
        { part: 1, mount: 'base', role: 'main', cant: 0, thrust: 90_000, ve: 2000, gimbal: 6, spool: 0.4, mouth: 1.6, plume: 'vac' },
        { part: 0, mount: 'left', at: 0.33, role: 'side', cant: 70, thrust: 7_500, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.4, plume: 'jet' },
        { part: 0, mount: 'right', at: 0.33, role: 'side', cant: 70, thrust: 7_500, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.4, plume: 'jet' },
      ] },
  ],
};
// Mercury (drawing.ts): small and light, its heat shield heavy at its base. Its retro pack is its engine; jets on its
// nose turn it, fast.
export const MERCURY_SPEC: RocketSpec = {
  parts: [{ dry: 300 }, { dry: 1100, ballast: 600 }],   // nose, cone
  stages: [
    { name: 'Mercury', parts: [0, 1], prop: 490, tank: 1, sas: 0, cd: { nose: 0.45, tail: 1.3, side: 1.15 },
      thrusters: [
        { part: 1, mount: 'base', role: 'main', cant: 0, thrust: 39_000, ve: 1800, gimbal: 0, spool: 0.1, mouth: 1.1, plume: 'vac' },
        { part: 0, mount: 'left', at: 0.6, role: 'side', cant: 70, thrust: 7_000, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: 'jet' },
        { part: 0, mount: 'right', at: 0.6, role: 'side', cant: 70, thrust: 7_000, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: 'jet' },
      ] },
  ],
};

// The Flying Bedstead (drawing.ts): an open frame round a jet engine, which takes seconds to answer the throttle; small
// jets out on its frame's corners, pointing mostly down, turn it. Nothing holds it steady: a spin goes on till you stop it.
export const BEDSTEAD_SPEC: RocketSpec = {
  parts: [{ dry: 3000 }],
  stages: [
    { name: 'Flying Bedstead', parts: [0], prop: 700, tank: 0, sas: 0, cd: { nose: 1.0, tail: 1.2, side: 1.3 },
      thrusters: [
        { part: 0, mount: 'base', role: 'main', cant: 0, thrust: 47_000, ve: 6000, gimbal: 0, spool: 2.25, mouth: 1.4, plume: 'vac' },
        { part: 0, mount: 'left', at: 0.19, role: 'side', cant: 20, thrust: 5_700, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: 'jet' },
        { part: 0, mount: 'right', at: 0.19, role: 'side', cant: 20, thrust: 5_700, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: 'jet' },
      ] },
  ],
};
// Luna 16 (drawing.ts): its return rocket stacked on its landing base, and its fuel up there with it: top-heavy, the
// more so the fuller it is. Jets out on its base's sides, pointing mostly down, turn it.
export const LUNA_SPEC: RocketSpec = {
  parts: [{ dry: 1600 }, { dry: 1400 }],   // return rocket and capsule, landing base
  stages: [
    { name: 'Luna 16', parts: [0, 1], prop: 1750, tank: 0, sas: 2.2, cd: { nose: 0.6, tail: 1.2, side: 1.2 },
      thrusters: [
        { part: 1, mount: 'base', role: 'main', cant: 0, thrust: 67_000, ve: 2000, gimbal: 0, spool: 0.22, mouth: 1.2, plume: 'vac' },
        { part: 1, mount: 'left', at: 0.6, role: 'side', cant: 20, thrust: 9_000, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: 'jet' },
        { part: 1, mount: 'right', at: 0.6, role: 'side', cant: 20, thrust: 9_000, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: 'jet' },
      ] },
  ],
};
// Surveyor (drawing.ts): an engine under its middle and one under each side, all on the throttle; it turns by
// throttling the side it turns toward down, so it loses lift as it turns, and doesn't turn at all with the engines off.
export const SURVEYOR_SPEC: RocketSpec = {
  parts: [{ dry: 300 }, { dry: 900 }],   // mast, panel and dish; frame
  stages: [
    { name: 'Surveyor', parts: [0, 1], prop: 400, tank: 1, sas: 2.2, cd: { nose: 0.8, tail: 1.2, side: 1.2 },
      thrusters: [
        { part: 1, mount: 'base', role: 'main', cant: 0, thrust: 8_500, ve: 2000, gimbal: 0, spool: 0.22, mouth: 1.2, plume: 'vac' },
        { part: 1, mount: 'left', at: 0.08, role: 'split', cant: 0, thrust: 6_300, ve: 2000, gimbal: 0, spool: 0.22, mouth: 0.8, plume: 'jet' },
        { part: 1, mount: 'right', at: 0.08, role: 'split', cant: 0, thrust: 6_300, ve: 2000, gimbal: 0, spool: 0.22, mouth: 0.8, plume: 'jet' },
      ] },
  ],
};

// The booster (drawing.ts): one stage that flies and lands, heavier than the capsule and slower to answer. No jets on
// its sides: its one engine swings (up to 12° either way), and that's what turns it. Its thrust pushed across its base
// turns it about its centre of gravity, so it only turns while it burns. Heavy at its base, as an engine is. Its legs
// are drawn and moved by the game (flight.ts), not here.
export const BOOSTER_SPEC: RocketSpec = {
  parts: [{ dry: 900 }, { dry: 4300 }, { dry: 1800, ballast: 1000 }],   // top, tank, engine
  stages: [
    { name: 'Booster', parts: [0, 1, 2], prop: 5000, tank: 1, sas: 0.4, cd: { nose: 0.4, tail: 0.9, side: 1.1 },
      thrusters: [{ part: 2, mount: 'base', role: 'main', cant: 0, thrust: 178_000, ve: 2200, gimbal: 12, spool: 0.35, mouth: 1.6, plume: 'vac' }] },
  ],
};
