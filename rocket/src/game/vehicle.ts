import type { Shape } from './drawing';

// Rigid-body properties of a rocket, derived from its drawing (drawing.ts). Each closed outline is treated
// as a plate of uniform thickness, which gives the mass, centre of gravity, moment of inertia and centre of
// pressure. Thrusters are placed by rule (under a part's lowest centreline shape, or partway up a flank),
// so a new rocket needs only a drawing and a RocketSpec.
//
// Body frame, in metres: x to the right, y up the rocket from where its feet stand.

export type Frame = { cx: number; feet: number; scale: number };   // drawing centreline x, feet y, metres per drawing unit
export type Poly = { pts: [number, number][]; area: number; cx: number; cy: number; iz: number };   // iz: second moment of area about the centroid

export type PartSpec = { dry: number; ballast?: number };           // kg spread over the outlines; ballast: extra kg at the base (a heat shield)
export type Mount = 'base' | 'left' | 'right';
export type PlumeName = 'main' | 'vac' | 'jet';                     // exhaust style: large engine, small engine, jet
export type ThrusterSpec = {
  part: number; mount: Mount; at?: number;   // at: flank mount height, 0 base to 1 top
  role: 'main' | 'side' | 'split';   // main: on the throttle. side: fires to turn. split: on the throttle, reduced on the turning side
  cant: number;                 // degrees outward from straight down
  thrust: number; ve: number;   // N at full throttle; exhaust velocity, m/s (burn rate = thrust / ve, kg/s)
  gimbal: number;               // degrees either way
  spool: number;                // throttle response time constant, s
  mouth?: number;               // nozzle width, m; defaults to the mount's width
  plume: PlumeName;
};
export type StageSpec = {
  name: string; parts: number[];      // indexes into the drawing's parts, top down
  prop: number; tank: number;         // propellant, kg; index of the part that holds it
  thrusters: ThrusterSpec[];
  gear?: { legs: number; scale: number };   // landing legs copied from part `legs`, at this scale
  fold?: boolean;                     // legs drawn on its lowest part fold up after liftoff
  cd: { nose: number; tail: number; side: number };   // drag coefficients: nose first, tail first, side on
  sas: number;                        // attitude-control spin damping, 1/s
};
export type RocketSpec = { parts: PartSpec[]; stages: StageSpec[] };   // stages in firing order

export type Thruster = { x: number; y: number; dx: number; dy: number; thrust: number; ve: number; gimbal: number; spool: number; plume: PlumeName; width: number; roll: number; side: boolean; split: boolean };
export type Tank = { stage: number; x: number; y: number; w: number; h: number };
// A leg: its shapes on the source drawing, the drawing point it pivots about, its hinge on this body, the
// foot's offset from the hinge when deployed, and its stow rotation (anticlockwise positive). A leg that
// folds in two also has a knee (in drawing coordinates, like the pivot) and how far the lower half folds there.
export type Leg = { side: -1 | 1; shapes: number[]; pivot: [number, number]; hinge: [number, number]; foot: [number, number]; stow: number; knee: [number, number]; bend: number };
export type Gear = { part: number; scale: number; legs: Leg[] };
export type Body = {
  stage: number; parts: number[]; polys: Poly[]; hull: Float64Array;
  dry: number; dx: number; dy: number; di: number;        // dry mass, its centre, moment of inertia about that centre
  tanks: Tank[]; thrusters: Thruster[]; gear: Gear | null; fold: Gear | null;   // fold: legs that fold up after liftoff
  minX: number; maxX: number; minY: number; maxY: number; length: number; core: number;   // core: width without legs
  side: number; front: number; cpx: number; cpy: number;  // side and frontal area, m²; centre of pressure
  cd: StageSpec['cd']; sas: number;
};
export type Mass = { m: number; cx: number; cy: number; i: number };
type PartLeg = { side: -1 | 1; shapes: number[]; top: [number, number]; foot: [number, number] };
type PartGeo = { polys: Poly[]; minX: number; maxX: number; minY: number; maxY: number; area: number; legs: PartLeg[] };
export type Rocket = { spec: RocketSpec; frame: Frame; parts: PartGeo[] };

// Parses SVG path data into point lists. Curves are approximated by their end points.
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
    if (i === from) i++;   // skip an unrecognised token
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
        // Mass comes from stroked outlines only; fills duplicate them.
        if (s.stroke && r.closed) { const p = polyOf(pts); if (p) polys.push(p); }
      }
      each.push({ pts: all, closed, stroke: !!s.stroke });
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, area = 0;
    for (const p of polys) { area += p.area; for (const [x, y] of p.pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); } }
    // Legs: closed shapes well off the centreline, one set per side. A leg pivots about its topmost point;
    // its foot is the mean of its lowest points.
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

// Outermost x of a part's outlines at height y, on one side.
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
// Thruster position on a part: under its lowest centreline shape (a bell, not a leg), or on a flank at a
// fraction of its height.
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

// The flying body: stages from..to stacked; the lowest one's engines burn.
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
  // A side jet's steering sign comes from its torque: above the centre of gravity, pushing out turns the nose
  // away from its side; below, toward it.
  for (const T of thrusters) if (T.side) { const rx = T.x - dx, ry = T.y - dy, tz = rx * -T.dy - ry * -T.dx; T.roll = tz < 0 ? 1 : -1; }
  // Landing legs copied from another part, scaled and hinged just inside the base corners.
  let gear: Gear | null = null;
  if (st.gear) {
    const low = r.parts[st.parts[st.parts.length - 1]], src = r.parts[st.gear.legs], sc = st.gear.scale, mid = (low.minX + low.maxX) / 2, y = low.minY + (low.maxY - low.minY) * 0.04;
    gear = { part: st.gear.legs, scale: sc, legs: src.legs.map((l): Leg => ({ side: l.side, shapes: l.shapes, pivot: l.top, hinge: [mid + (flank(low, y, l.side) - mid) * 0.93, y], foot: [(l.foot[0] - l.top[0]) * sc, (l.foot[1] - l.top[1]) * sc], stow: l.side * STOW, knee: l.top, bend: 0 })) };
  }
  // Folding legs: the lower half folds about the knee to lie along the upper half, and the whole leg swings
  // in about its top to hang down the flank, 5° out. Folded, the lower half leans 10° out from vertical.
  let fold: Gear | null = null;
  if (st.fold) {
    const at = st.parts[st.parts.length - 1], d = Math.PI / 180;
    fold = { part: at, scale: 1, legs: r.parts[at].legs.map((l): Leg => {
      const fx = l.foot[0] - l.top[0], fy = l.foot[1] - l.top[1], out = Math.atan2(l.side * fx, -fy);   // out: lean from straight down
      return { side: l.side, shapes: l.shapes, pivot: l.top, hinge: l.top, foot: [fx, fy], stow: l.side * (5 * d - out), knee: [l.top[0] + fx / 2, l.top[1] + fy / 2], bend: l.side * (165 * d) };
    }) };
  }
  return {
    stage: from, parts, polys, hull: Float64Array.from(pts), dry, dx, dy, di, tanks, thrusters, gear, fold,
    minX, maxX, minY, maxY, length: maxY - minY, core: core || maxX - minX,
    side, front: Math.PI * ((core || maxX - minX) / 2) ** 2, cpx: ax / side, cpy: ay / side, cd: st.cd, sas: st.sas,
  };
}

// Current mass properties: dry mass plus each tank's propellant as a uniform block the size of the tank.
export function massOf(b: Body, props: ArrayLike<number>, out: Mass): Mass {
  let m = b.dry, mx = b.dry * b.dx, my = b.dry * b.dy;
  for (const t of b.tanks) { const p = props[t.stage]; m += p; mx += p * t.x; my += p * t.y; }
  const cx = mx / m, cy = my / m;
  let i = b.di + b.dry * ((b.dx - cx) ** 2 + (b.dy - cy) ** 2);
  for (const t of b.tanks) { const p = props[t.stage]; i += (p * (t.w * t.w + t.h * t.h)) / 12 + p * ((t.x - cx) ** 2 + (t.y - cy) ** 2); }
  out.m = m; out.cx = cx; out.cy = cy; out.i = i;
  return out;
}

// Leg rotation for a deploy fraction (0 stowed, 1 deployed), and the resulting foot position.
const STOW = (160 * Math.PI) / 180;
const legTurn = (l: Leg, out: number) => l.stow * (1 - out);
export function footOf(l: Leg, out: number, to: [number, number]): [number, number] {
  const a = legTurn(l, out), c = Math.cos(a), s = Math.sin(a);
  to[0] = l.hinge[0] + l.foot[0] * c - l.foot[1] * s; to[1] = l.hinge[1] + l.foot[0] * s + l.foot[1] * c;
  return to;
}

// The lander: an engine stage, then the capsule that flies on and lands. The capsule has one main engine and
// a small canted jet high on each flank that pushes the nose sideways to turn it. Its legs are the booster's,
// at 0.36 scale. Only the capsule (stage 1) is flown; the engine stage supplies its legs.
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

// Apollo lunar module: wide and squat, heavy at the descent stage. One engine gimballed 6° either way and jets
// on the ascent stage's corners. Light for its size, so it lifts and turns briskly; wide, so it lands steadily.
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
// Mercury: small and light, with a heavy heat shield at the base. The retro pack is its engine; nose jets turn it fast.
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

// The Flying Bedstead: an open frame around a slow-spooling jet engine, turned by small, mostly downward jets on
// the frame's corners. No attitude control, so a spin continues until countered.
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
// Luna 16: the return rocket and its fuel sit on top of the landing base, so it's top-heavy, more so when full.
// Mostly downward jets on the base's sides turn it.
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
// Surveyor: a centre engine and one under each side, all on the throttle. It turns by throttling down the side
// it turns toward, so it loses lift while turning and can't turn with the engines off.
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

// The booster: one stage that flies and lands, heavier and slower to respond than the capsule. No side jets;
// its single engine gimbals up to 12°, so it only turns while burning. Its legs are handled in flight.ts.
export const BOOSTER_SPEC: RocketSpec = {
  parts: [{ dry: 900 }, { dry: 4300 }, { dry: 1800, ballast: 1000 }],   // top, tank, engine
  stages: [
    { name: 'Booster', parts: [0, 1, 2], prop: 5000, tank: 1, sas: 0.4, cd: { nose: 0.4, tail: 0.9, side: 1.1 },
      thrusters: [{ part: 2, mount: 'base', role: 'main', cant: 0, thrust: 178_000, ve: 2200, gimbal: 12, spool: 0.35, mouth: 1.6, plume: 'vac' }] },
  ],
};
