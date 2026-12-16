import { APOLLO, APOLLO_LEG, BEDSTEAD, BEDSTEAD_LEG, BOOSTER, BOOSTER_LEG, CAPSULE, LUNA, LUNA_LEG, MERCURY, MERCURY_LEG, SURVEYOR, SURVEYOR_LEG, type Drawing } from './drawing';
import { clamp, smooth } from './math';
import { heightAt, outOfRock, rockAt, slopeAt, surfaceAt, type Deck, type Land, type Pad, type Surf } from './land';
import { APOLLO_SPEC, BEDSTEAD_SPEC, BOOSTER_SPEC, LANDER_SPEC, LUNA_SPEC, MERCURY_SPEC, SURVEYOR_SPEC, bodyOf, footOf, massOf, rocketOf, type Body, type Mass, type RocketSpec, type Thruster } from './vehicle';

// Flight physics for the seven craft (KINDS) over the game's ground. SI units, gravity straight down.
// Angles and spin are clockwise from straight up (0: nose up).
//
// Each body comes from its drawing (vehicle.ts). Every thruster is a force at its own mount along its own
// line, burned propellant is mass lost, and drag depends on airspeed and angle of attack.
//
// Landers turn with flank jets (Surveyor by differential throttle on its outer engines), and hands off,
// attitude control damps any spin (Mercury and the Bedstead have none). Their legs are always deployed,
// each two links with a knee. The booster steers by gimballing its engine up to 12°, so it only turns
// while burning. Its legs fold 25 m after liftoff and deploy again within 80 m of the ground below; only
// fully deployed legs count as feet.
//
// Contact is tested at the feet, along each leg, and every 1.5 m around the outline:
//   - A foot on a pad or hill survives within the craft's landing limits (Craft.safe), judged by the
//     craft's linear velocity so rocking onto the second foot doesn't count against it.
//   - Any other point survives only under 2 m/s normal and 2.5 m/s tangential (HARD).
//   - It lands on a pad with both feet over it, upright within its tilt limit and nearly still, or on a
//     hill no steeper than 30° and within 20° of square to it.
//   - Otherwise each penetrating point gets an impulse with friction; one foot on a pad's end tips it off.
// Lying in contact for 1.5 s without standing, or stranded on a hill with no fuel for 2 s, destroys it.
// Standing on the pad or launch deck with the engine off refuels it in 2.5 s from empty.
// Touching either side of the view destroys it; the top is a lid 8 m above the view.

const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

export type Kind = 'booster' | 'capsule' | 'apollo' | 'mercury' | 'bedstead' | 'luna' | 'surveyor';
export const KINDS: Kind[] = ['booster', 'capsule', 'apollo', 'mercury', 'bedstead', 'luna', 'surveyor'];
// A leg in body coordinates. len, down: a booster leg's length and angle below horizontal when deployed.
// strut: where its strut or brace meets the body. bend: knee offset from straight at full extension, m.
export type CraftLeg = { side: -1 | 1; hinge: [number, number]; foot: [number, number]; len: number; down: number; strut: [number, number]; bend: number };
export type Craft = {
  kind: Kind; drawing: Drawing; body: Body; legs: CraftLeg[];
  tank: number;          // propellant capacity, kg
  pts: Float64Array;     // contact points in body frame: feet, then three per leg, then the outline
  gimbal: number;        // largest engine gimbal, rad (0: none)
  pad: number;           // landing pad length, px
  safe: Limits;          // landing limits on a pad
  look: LegLook;
};
export type Limits = { vn: number; vt: number; tilt: number; spin: number };   // m/s normal, m/s tangential, rad, rad/s
// Leg drawing style: braced, kneed, or a plain strut. w: strut thickness, m. pad: foot half-width, m.
export type LegLook = { style: 'brace' | 'knee' | 'plain'; w: number; pad: number };

export const K = 90 / 44;                            // px per metre
export const G = 11.5, RHO = 1.2;   // m/s² (slightly above Earth's), kg/m³
// Live tuning (the T panel): gravity in m/s²; the rest are multipliers on main thrust, turning-jet thrust,
// build size (see resize), wind, hands-off spin damping (hold) and aerodynamic weathervaning (vane).
export const FLY = { g: 17, thrust: 1.2, turn: 0.8, size: 0.7, wind: 1.4, hold: 1, vane: 1 };
// Open-air wind, m/s, positive to the right; page.ts sets it. Terrain shelters it: zero 2 m below the highest
// ground within 12 m either side, full strength 6 m above it.
export const WIND = { now: 0 };
export function windAt(l: Land, x: number, y: number) {
  let rim = -Infinity;
  for (let d = -12; d <= 12; d += 4) rim = Math.max(rim, heightAt(l, x + d));
  return WIND.now * FLY.wind * smooth(rim - 2, rim + 6, y);
}
const SAFE: Limits = { vn: 9, vt: 8, tilt: (12 * Math.PI) / 180, spin: 0.4 };   // default landing limits; LIMITS overrides them per kind
const LIMITS: Partial<Record<Kind, Partial<Limits>>> = { mercury: { vn: 5 }, surveyor: { vn: 3 }, luna: { tilt: (6 * Math.PI) / 180 } };
const BRACED: LegLook = { style: 'brace', w: 0.7, pad: 1.1 };
const LOOKS: Partial<Record<Kind, LegLook>> = { mercury: { style: 'knee', w: 0.45, pad: 0.9 }, bedstead: { style: 'plain', w: 0.5, pad: 1.2 }, luna: { style: 'brace', w: 0.6, pad: 1.4 }, surveyor: { style: 'brace', w: 1.0, pad: 1.9 } };
const HARD = { vn: 2, vt: 2.5 };                                       // m/s, for any contact that isn't a foot
const STEEP = (30 * Math.PI) / 180, SQUARE = (20 * Math.PI) / 180;
const REFUEL = 2.5, LAIN = 1.5, STRANDED = 2, LID = 8;
const CLAMP = 1;   // s the launch clamps hold after thrust exceeds weight, so the exhaust spreads across the deck
const FOLD = 3, DEPLOY = 2.5, RAISE = 25, LOWER = 80;   // booster legs: fold s, deploy s, fold altitude m, deploy altitude m
const SWING = 0.12, HOLD = 4;                           // gimbal time constant, s; hands-off counter-swing, fraction of full swing per rad/s
const BOUNCE = 0.1, GRIP = 0.7;
// Leg springs: each carries half the weight. Travel is measured up the body, m.
const SPRING = 85, DAMPING = 10, MAX_TRAVEL = 0.8;
const sag = () => FLY.g / SPRING;   // static spring compression when standing, m

function touchPoints(body: Body, legs: CraftLeg[]) {
  const p: number[] = [];
  for (const l of legs) p.push(l.foot[0], l.foot[1]);
  for (const l of legs) for (let u = 0.25; u < 1; u += 0.25) p.push(l.hinge[0] + (l.foot[0] - l.hinge[0]) * u, l.hinge[1] + (l.foot[1] - l.hinge[1]) * u);
  for (const q of body.polys) for (let i = 0; i < q.pts.length; i++) {
    const [x0, y0] = q.pts[i], [x1, y1] = q.pts[(i + 1) % q.pts.length], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5));
    for (let j = 0; j < n; j++) p.push(x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n);
  }
  return Float64Array.from(p);
}
function craftOf(kind: Kind, drawing: Drawing, body: Body, legs: CraftLeg[], tank: number, pad: number): Craft {
  return { kind, drawing, body, legs, tank, pts: touchPoints(body, legs), gimbal: body.thrusters.reduce((g, T) => (T.side ? g : Math.max(g, T.gimbal)), 0), pad, safe: { ...SAFE, ...LIMITS[kind] }, look: ((L) => ({ ...L, w: L.w * FLY.size, pad: L.pad * FLY.size }))(LOOKS[kind] ?? BRACED) };
}
// A booster leg's hinge angle, anticlockwise from +x, for deploy fraction out (0 folded straight up, 1 deployed), eased.
export const legAngle = (l: CraftLeg, out: number) => Math.PI / 2 - l.side * (Math.PI / 2 + l.down) * smooth(0, 1, out);

// A single-stage lander whose left leg is given on its drawing; the right leg mirrors it.
function lander(kind: Kind, d: Drawing, spec: RocketSpec, L: { hinge: [number, number]; foot: [number, number]; strut: [number, number]; knee?: [number, number] }, pad: number): Craft {
  const body = bodyOf(rocketOf(d.shapes, d, spec), 0), tank = spec.stages[0].prop;
  const inM = ([x, y]: [number, number], side: number): [number, number] => [side * (d.cx - x) * d.scale, (d.feet - y) * d.scale];
  // Knee offset from the hinge-foot line: from the drawing if given, else just enough to fold outward.
  const [hx, hy] = L.hinge, [fx, fy] = L.foot, bend = L.knee ? Math.abs((fx - hx) * (L.knee[1] - hy) - (fy - hy) * (L.knee[0] - hx)) / Math.hypot(fx - hx, fy - hy) * d.scale : 0.22;
  const legs = ([-1, 1] as const).map((side): CraftLeg => ({ side, hinge: inM(L.hinge, side), foot: inM(L.foot, side), len: 0, down: 0, strut: inM(L.strut, side), bend }));
  return craftOf(kind, d, body, legs, tank, pad);
}
// A drawing scaled by f; everything derived from it scales with it.
const at = (d: Drawing, f: number): Drawing => ({ ...d, scale: d.scale * f });
const MAKE: Record<Kind, (f: number) => Craft> = {
  capsule: (f) => {
    const c = at(CAPSULE, f), body = bodyOf(rocketOf(c.shapes, c, LANDER_SPEC), 1);
    // The brace meets the flank 1.6 m up, slightly inboard of the hinge.
    const legs = body.gear!.legs.map((l): CraftLeg => ({ side: l.side, hinge: l.hinge, foot: footOf(l, 1, [0, 0]), len: 0, down: 0, strut: [l.hinge[0] * 0.8, l.hinge[1] + 1.6 * f], bend: 0.22 * f }));
    return craftOf('capsule', c, body, legs, LANDER_SPEC.stages[1].prop, 40);
  },
  apollo: (f) => lander('apollo', at(APOLLO, f), APOLLO_SPEC, APOLLO_LEG, 58),
  mercury: (f) => lander('mercury', at(MERCURY, f), MERCURY_SPEC, MERCURY_LEG, 40),
  bedstead: (f) => lander('bedstead', at(BEDSTEAD, f), BEDSTEAD_SPEC, BEDSTEAD_LEG, 58),
  luna: (f) => lander('luna', at(LUNA, f), LUNA_SPEC, LUNA_LEG, 64),
  surveyor: (f) => lander('surveyor', at(SURVEYOR, f), SURVEYOR_SPEC, SURVEYOR_LEG, 60),
  booster: (f) => {
    const b = at(BOOSTER, f), body = bodyOf(rocketOf(b.shapes, b, BOOSTER_SPEC), 0), L = BOOSTER_LEG;
    const inM = ([x, y]: [number, number], side: number): [number, number] => [side * x * b.scale, (b.feet - y) * b.scale];
    const legs = ([-1, 1] as const).map((side): CraftLeg => {
      const l: CraftLeg = { side, hinge: inM(L.hinge, side), foot: [0, 0], len: Math.hypot(L.out, L.down) * b.scale, down: Math.atan2(L.down, L.out), strut: inM(L.strut, side), bend: 0 };
      const a = legAngle(l, 1);
      l.foot = [l.hinge[0] + Math.cos(a) * l.len, l.hinge[1] + Math.sin(a) * l.len];
      return l;
    });
    return craftOf('booster', b, body, legs, BOOSTER_SPEC.stages[0].prop, 64);
  },
};
export const CRAFTS = Object.fromEntries(KINDS.map((k) => [k, MAKE[k](FLY.size)])) as Record<Kind, Craft>;
// Rebuilds every craft at a new size; a ship already flying must be recreated to pick it up.
export function resize(f: number) {
  FLY.size = f;
  for (const k of KINDS) CRAFTS[k] = MAKE[k](f);
}

export type Ev = 'liftoff' | 'touchdown' | 'crash' | 'gear';
export type Ship = {
  craft: Craft;
  x: number; y: number; vx: number; vy: number; a: number; w: number;   // centre of gravity, velocity, angle, spin
  points: Float64Array;                        // collision outline, including each articulated leg
  mass: Mass; props: number[];                 // propellant per stage; this one burns props[craft.body.stage]
  thr: number; steer: number;                  // commanded throttle 0..1 and steering -1..1 (positive is clockwise)
  lvl: Float32Array;                           // current output of each thruster, 0..1
  swing: number;                               // engine gimbal angle, rad; positive turns it clockwise
  on: 'pad' | 'launch' | 'hill' | null;        // surface it's standing on
  legs: number; down: boolean;                 // leg deployment, 0 folded to 1 down, and whether deploying
  dead: boolean; lain: number; stuck: number;
  ev: Ev[];                                    // events since the renderer last drained them
  hit: { x: number; y: number; side: number } | null;   // explosion point; side: -1 left edge, 1 right edge, 0 neither
  came: number;                                // impact speed at the last touchdown, m/s
  held: number;                                // time held by the launch clamps, s
};

export const fuelOf = (s: Ship) => s.props[s.craft.body.stage] / s.craft.tank;
// Body-frame point to world coordinates.
export const worldX = (s: Ship, bx: number, by: number) => s.x + (bx - s.mass.cx) * Math.cos(s.a) + (by - s.mass.cy) * Math.sin(s.a);
export const worldY = (s: Ship, bx: number, by: number) => s.y - (bx - s.mass.cx) * Math.sin(s.a) + (by - s.mass.cy) * Math.cos(s.a);
// Exhaust direction in body frame, rotated by the gimbal for a gimballed main engine.
export function exhaust(s: Ship, T: Thruster): [number, number] {
  if (!T.gimbal || T.side) return [T.dx, T.dy];
  const c = Math.cos(s.swing), n = Math.sin(s.swing);
  return [T.dx * c - T.dy * n, T.dx * n + T.dy * c];
}

// Positions a leg's points for a given spring travel. A lander leg is two equal rigid links meeting at an
// outward knee, so the knee rises as the foot compresses toward the mount. A booster leg is straight from
// hinge to foot, at the current fold angle.
export const kneeIndex = (leg: number) => (2 + leg * 3 + 1) * 2;
function setTravel(s: Ship, i: number, travel: number) {
  const l = s.craft.legs[i], [hx, hy] = l.hinge, pt = s.points, N = s.craft.legs.length;
  if (s.craft.kind === 'booster') {
    const a = legAngle(l, s.legs), fx = hx + Math.cos(a) * l.len, fy = hy + Math.sin(a) * l.len + travel;
    pt[i * 2] = fx; pt[i * 2 + 1] = fy;
    for (let k = 0; k < 3; k++) { const u = (k + 1) / 4, j = (N + i * 3 + k) * 2; pt[j] = hx + (fx - hx) * u; pt[j + 1] = hy + (fy - hy) * u; }
    return;
  }
  const [fx, fy] = l.foot;
  if (pt[i * 2 + 1] === fy + travel) return;
  const dx = fx - hx, dy = fy + travel - hy, span = Math.hypot(dx, dy);
  // A slight bend at full extension gives the joint a definite folding direction.
  const linkLengthSq = (dx * dx + (fy - hy) ** 2) / 4 + l.bend ** 2;
  const offset = Math.sqrt(linkLengthSq - span * span / 4);
  const kx = hx + dx / 2 - l.side * dy / span * offset;
  const ky = hy + dy / 2 + l.side * dx / span * offset;
  const k = kneeIndex(i);
  pt[i * 2 + 1] = fy + travel;
  pt[k - 2] = (hx + kx) / 2; pt[k - 1] = (hy + ky) / 2;
  pt[k] = kx; pt[k + 1] = ky;
  pt[k + 2] = (kx + fx) / 2; pt[k + 3] = (ky + fy + travel) / 2;
}
// Booster legs: down when standing, fold after climbing past RAISE, deploy when descending below LOWER.
const SEEN: Surf = { d: 0, nx: 0, ny: 1, pad: false };
function legsFor(s: Ship, l: Land, pad: Pad | null, dt: number) {
  if (s.craft.kind !== 'booster') return;
  const alt = surfaceAt(l, pad, worldX(s, 0, 0), worldY(s, 0, 0), SEEN).d;
  if (s.on) s.down = true;
  else if (s.down && alt > RAISE && s.vy > 1) s.down = false;
  else if (!s.down && alt < LOWER && s.vy < -0.5) { s.down = true; s.ev.push('gear'); }
  const was = s.legs;
  s.legs = clamp(s.legs + (s.down ? dt / DEPLOY : -dt / FOLD), 0, 1);
  if (s.legs !== was) for (let i = 0; i < s.craft.legs.length; i++) setTravel(s, i, 0);
}

// Stands it with its feet centred on (x, y), leaning by a, springs at rest.
function stand(s: Ship, x: number, y: number, a: number) {
  const f = s.craft.legs, fmx = (f[0].foot[0] + f[1].foot[0]) / 2, fmy = f[0].foot[1];
  const dx = s.mass.cx - fmx, dy = s.mass.cy - (fmy + sag()), c = Math.cos(a), n = Math.sin(a);
  s.a = a; s.x = x + dx * c + dy * n; s.y = y - dx * n + dy * c;
  s.legs = 1; s.down = true;
  for (let i = 0; i < f.length; i++) setTravel(s, i, sag());
  s.vx = s.vy = s.w = 0; s.thr = 0; s.lvl.fill(0); s.swing = 0; s.lain = 0; s.stuck = 0; s.held = 0;
}
// A new ship standing on a deck: the launch deck's middle by default, or at x, or on another deck in multiplayer.
export function shipAt(l: Land, kind: Kind, fuel = 1, x = l.launch.x, on: Deck = l.launch): Ship {
  const craft = CRAFTS[kind], props = craft.body.stage === 0 ? [craft.tank * fuel] : [0, craft.tank * fuel];
  const s: Ship = { craft, points: craft.pts.slice(), x: 0, y: 0, vx: 0, vy: 0, a: 0, w: 0, mass: massOf(craft.body, props, { m: 0, cx: 0, cy: 0, i: 0 }), props, thr: 0, steer: 0, lvl: new Float32Array(craft.body.thrusters.length), swing: 0, on: 'launch', legs: 1, down: true, dead: false, lain: 0, stuck: 0, ev: [], hit: null, came: 0, held: 0 };
  stand(s, x, on.y, 0);
  return s;
}
// Multiplayer: destroyed by touching a rocket standing on a pad.
export const blowUpOn = (s: Ship) => blowUp(s, s.x, s.y);
function blowUp(s: Ship, x: number, y: number, side = 0) {
  s.dead = true; s.on = null; s.hit = { x, y, side }; s.thr = 0; s.lvl.fill(0); s.ev.push('crash');
}

// The pad's approach lamp: -1 not near (over 60 m up or well off to the side), 1 over the pad and within
// landing limits, 0 near but not. Each foot's velocity includes rotation.
export function approach(s: Ship, p: Pad): -1 | 0 | 1 {
  const SAFE = s.craft.safe, legs = s.craft.legs;
  if (s.dead || s.on) return -1;
  const fx = worldX(s, (legs[0].foot[0] + legs[1].foot[0]) / 2, legs[0].foot[1]), fy = worldY(s, 0, legs[0].foot[1]);
  const up = fy - p.y, off = Math.abs(fx - p.x);
  if (up < -1 || up > 60 || off > p.len / 2 + 30) return -1;
  if (Math.abs(s.a) > SAFE.tilt || Math.abs(s.w) > SAFE.spin || off >= p.len / 2) return 0;
  const m = s.mass, c = Math.cos(s.a), n = Math.sin(s.a);
  for (const l of legs) {
    // The pad's top faces straight up, so the normal is vy and the tangent is vx.
    const bx = l.foot[0] - m.cx, by = l.foot[1] - m.cy, rx = bx * c + by * n, ry = -bx * n + by * c;
    const vx = s.vx + s.w * ry, vy = s.vy - s.w * rx;
    if (-vy > SAFE.vn || Math.abs(vx) > SAFE.vt) return 0;
  }
  return 1;
}
export function step(s: Ship, l: Land, pad: Pad | null, dt: number) {
  if (s.dead) return;
  const C = s.craft, b = C.body, st = b.stage, fuel = s.props[st], FMY = C.legs[0].foot[1], FEET_N = C.legs.length;
  const m0 = massOf(b, s.props, s.mass), cx0 = m0.cx, cy0 = m0.cy;
  const c = Math.cos(s.a), n = Math.sin(s.a);

  // Gimbal follows the stick, or hands off, swings against the spin, up to full deflection.
  const most = C.gimbal;
  if (most > 0) s.swing += (clamp(Math.abs(s.steer) < 0.05 ? -HOLD * FLY.hold * s.w : s.steer, -1, 1) * most - s.swing) * (1 - Math.exp(-dt / SWING));
  // Each thruster spools toward its target: mains to the throttle, side jets to the stick, split engines to
  // the throttle minus the turning side.
  // Main-engine torque arms are measured from the engines' thrust-weighted centreline, not the centre of
  // gravity, so a slightly asymmetric outline doesn't make the craft turn itself under thrust.
  let mx = 0, mt = 0;
  for (const T of b.thrusters) if (!T.side) { mx += T.x * T.thrust; mt += T.thrust; }
  mx = mt > 0 ? mx / mt : cx0;
  let fx = 0, fy = 0, tz = 0, burn = 0;
  for (let k = 0; k < b.thrusters.length; k++) {
    const T = b.thrusters[k], want = fuel <= 0 ? 0 : T.side ? clamp(s.steer * T.roll, 0, 1) : T.split ? clamp(s.thr, 0, 1) * (1 - 0.85 * clamp(-s.steer * T.roll, 0, 1)) : clamp(s.thr, 0, 1);
    s.lvl[k] += (want - s.lvl[k]) * (1 - Math.exp(-dt / T.spool));
    const u = s.lvl[k];
    if (u < 0.002) continue;
    const [ex, ey] = exhaust(s, T), F = T.thrust * u * (T.side ? FLY.turn : FLY.thrust), bx = -ex * F, by = -ey * F, rx = T.side ? T.x - cx0 : T.x - mx, ry = T.y - cy0;
    fx += bx; fy += by; tz += rx * by - ry * bx; burn += F / T.ve;
  }

  if (s.on) {
    // Standing: supported until thrust exceeds weight. Refuels on the pad or launch deck with the engine off.
    s.props[st] = Math.max(0, fuel - burn * dt);
    if ((s.on === 'pad' || s.on === 'launch') && s.lvl[0] < 0.02) s.props[st] = Math.min(C.tank, s.props[st] + (C.tank / REFUEL) * dt);
    const lift = (-fx * n + fy * c) / (m0.m * FLY.g);
    const travel = sag() * clamp(1 - lift, 0, 1);
    const unload = s.points[1] - FMY - travel;
    s.x += unload * n; s.y += unload * c;
    for (let i = 0; i < FEET_N; i++) setTravel(s, i, travel);
    // Launch clamps hold it for CLAMP s after thrust exceeds weight.
    if (s.on === 'launch') s.held = lift > 1.02 ? s.held + dt : 0;
    if (lift > 1.02 && (s.on !== 'launch' || s.held >= CLAMP)) { s.on = null; s.stuck = 0; s.came = 0; s.held = 0; s.ev.push('liftoff'); }
    else {
      moved(s, cx0, cy0);
      if (s.on === 'hill' && s.props[st] <= 0) { s.stuck += dt; if (s.stuck > STRANDED) blowUp(s, s.x, s.y); }
      return;
    }
  }

  // Axial and lateral drag at the centre of pressure, from velocity relative to the wind. The wind's push acts
  // through the centre of gravity, so it drifts the craft without turning it; aerodynamic torque uses
  // still-air velocity.
  const air = (vx: number) => {
    const speed = Math.hypot(vx, s.vy);
    if (speed <= 0.1) return [0, 0, 0];
    const vax = vx * n + s.vy * c, vlat = vx * c - s.vy * n, k = 0.5 * RHO * speed;
    const ay = -k * vax * b.front * (vax > 0 ? b.cd.nose : b.cd.tail), ax = -k * vlat * b.side * b.cd.side;
    return [ax, ay, FLY.vane * ((b.cpx - cx0) * ay - (b.cpy - cy0) * ax) + k * b.side * b.length * b.length * 0.06 * s.w];   // plus rotational damping
  };
  const wind = windAt(l, s.x, s.y), [ax, ay, turn] = air(s.vx - wind);
  fx += ax; fy += ay; tz += wind ? air(s.vx)[2] : turn;

  let wd = -tz / m0.i;
  if (Math.abs(s.steer) < 0.05) wd -= b.sas * FLY.hold * s.w;   // hands off, attitude control damps the spin
  s.vx += ((fx * c + fy * n) / m0.m) * dt; s.vy += ((-fx * n + fy * c) / m0.m - FLY.g) * dt;
  s.x += s.vx * dt; s.y += s.vy * dt;
  s.w += wd * dt; s.a = wrap(s.a + s.w * dt);
  // Burned propellant shifts the centre of gravity within the body; the body itself stays put.
  if (burn > 0) { s.props[st] = Math.max(0, fuel - burn * dt); moved(s, cx0, cy0); }
  legsFor(s, l, pad, dt);
  if (s.y > l.h + LID) { s.y = l.h + LID; if (s.vy > 0) s.vy = 0; }
  if (sides(s, l)) return;

  meet(s, l, pad, dt);
}

// Recomputes mass after a burn, moving the position so the body stays put while its centre of gravity shifts.
function moved(s: Ship, cx0: number, cy0: number) {
  massOf(s.craft.body, s.props, s.mass);
  const bx = s.mass.cx - cx0, by = s.mass.cy - cy0;
  s.x += bx * Math.cos(s.a) + by * Math.sin(s.a); s.y += -bx * Math.sin(s.a) + by * Math.cos(s.a);
}

// Destroys it where any point crosses a side of the view. Returns true if it did.
function sides(s: Ship, l: Land) {
  const m = s.mass, c = Math.cos(s.a), n = Math.sin(s.a);
  for (let i = 0; i < s.points.length; i += 2) {
    const rx = (s.points[i] - m.cx) * c + (s.points[i + 1] - m.cy) * n, ry = -(s.points[i] - m.cx) * n + (s.points[i + 1] - m.cy) * c, px = s.x + rx;
    if (px >= 0 && px <= l.w) continue;
    blowUp(s, px < 0 ? 0 : l.w, s.y + ry, px < 0 ? -1 : 1);
    return true;
  }
  return false;
}

// Tests one point against the ground and writes into HIT: depth, outward normal, surface (0 hills, 1 pad top,
// 2 deck end or underside, 3 launch deck top, 4 cave rock), and its world and CG-relative position.
const OUT = { d: 0, nx: 0, ny: 0 };
const HIT = { depth: 0, nx: 0, ny: 1, what: 0, rx: 0, ry: 0, px: 0, py: 0, deck: null as Deck | null };
function probe(s: Ship, l: Land, pad: Pad | null, i: number, c: number, n: number, pts = s.points) {
  const m = s.mass, rx = (pts[i] - m.cx) * c + (pts[i + 1] - m.cy) * n, ry = -(pts[i] - m.cx) * n + (pts[i + 1] - m.cy) * c, px = s.x + rx, py = s.y + ry;
  let depth = 0, nx = 0, ny = 1, what = 0, hit: Deck | null = null;
  const under = heightAt(l, px) - py;
  if (under > 0) { const sl = slopeAt(l, px), len = Math.hypot(sl, 1); nx = -sl / len; ny = 1 / len; depth = under * ny; }
  // Cave rock (4): pushed out through its nearest face. It's never level, so nothing stands on it.
  const r = rockAt(l, px);
  if (r && py > r.roof && py < r.cap) {
    const o = outOfRock(r, px, py, OUT);
    if (o.d > depth) { what = 4; depth = o.d; nx = o.nx; ny = o.ny; }
  }
  // The launch deck, the landing pad and the pads left behind share the same box contact geometry.
  const past = l.past;
  for (let slot = 0, n = 2 + (past ? past.length : 0); slot < n; slot++) {
    const deck = slot === 0 ? l.launch : slot === 1 ? pad : past![slot - 2];
    if (!deck) continue;
    const dx = px - deck.x, h = deck.len / 2;
    if (Math.abs(dx) >= h || py >= deck.y || py <= deck.y - deck.thick) continue;
    const up = deck.y - py, down = py - (deck.y - deck.thick), left = dx + h, right = h - dx;
    const least = Math.min(up, down, left, right);
    if (least <= depth) continue;
    depth = least;
    what = least === up ? (slot === 1 ? 1 : 3) : 2;
    hit = deck;
    nx = least === left ? -1 : least === right ? 1 : 0;
    ny = least === up ? 1 : least === down ? -1 : 0;
  }
  HIT.depth = depth; HIT.nx = nx; HIT.ny = ny; HIT.what = what; HIT.rx = rx; HIT.ry = ry; HIT.px = px; HIT.py = py; HIT.deck = hit;
  return depth > 0;
}

// Resolves ground contact: crash, land, or bounce (see the file header).
function meet(s: Ship, l: Land, pad: Pad | null, dt: number) {
  const SAFE = s.craft.safe;
  const m = s.mass, c = Math.cos(s.a), n = Math.sin(s.a), PTS = s.craft.pts, FEET_N = s.craft.legs.length, FMY = s.craft.legs[0].foot[1];
  // Feet first, as spring-damper legs with friction; then every touching point is checked against the crash limits.
  let touched = false, footOnHill = false, other = false;
  let deck: Deck | null = null;
  let supported = 0, dvx = 0, dvy = 0, dw = 0;
  for (let i = 0; i < FEET_N && s.legs >= 1; i++) {
    let travel = 0;
    // Probe the fully extended shoe to measure how much travel the surface takes up.
    if (probe(s, l, pad, i * 2, c, n, PTS)) {
      const { depth, nx, ny, what, rx, ry } = HIT;
      const alignment = nx * n + ny * c;
      if (ny > 0 && alignment > 0.55) {
        const vx = s.vx + s.w * ry, vy = s.vy - s.w * rx;
        const vn = vx * nx + vy * ny, vt = vx * ny - vy * nx;
        // Judged by the craft's velocity, not the foot's, so one foot touching first lets the other drop after it.
        const lim = what === 4 ? HARD : SAFE, cn = s.vx * nx + s.vy * ny, ct = s.vx * ny - s.vy * nx;
        if (-cn > lim.vn || Math.abs(ct) > lim.vt) { blowUp(s, HIT.px, HIT.py); return; }
        travel = Math.min(MAX_TRAVEL, depth / alignment);
        const impulse = 0.5 * m.m * Math.max(0, SPRING * travel - DAMPING * vn) * dt;
        const grip = clamp(-vt * m.m / 2, -GRIP * impulse, GRIP * impulse);
        const jx = nx * impulse + ny * grip, jy = ny * impulse - nx * grip;
        dvx += jx / m.m; dvy += jy / m.m; dw += (ry * jx - rx * jy) / m.i;
        supported++;
        touched = true;
        s.came = Math.max(s.came, -vn);
        if (what === 0) footOnHill = true;
        else if (what === 4) other = true;
        else deck = HIT.deck;
      }
    }
    setTravel(s, i, travel);
  }
  for (let i = 0; i < s.points.length; i += 2) {
    if (!probe(s, l, pad, i, c, n) || HIT.depth < 1e-7) continue;
    touched = true;
    const foot = i < FEET_N * 2 && s.legs >= 1, pvx = s.vx + s.w * HIT.ry, pvy = s.vy - s.w * HIT.rx;
    const feet = foot && HIT.what !== 2 && HIT.what !== 4, ux = feet ? s.vx : pvx, uy = feet ? s.vy : pvy;
    const vn = ux * HIT.nx + uy * HIT.ny, vt = ux * HIT.ny - uy * HIT.nx;
    const lim = feet ? SAFE : HARD;
    if (-vn > lim.vn || Math.abs(vt) > lim.vt) { blowUp(s, HIT.px, HIT.py); return; }
    if (!foot || HIT.what === 2 || HIT.what === 4) other = true;
  }
  s.vx += dvx; s.vy += dvy; s.w += dw;
  // The linkage also resists rolling about a loaded shoe as the other side comes down.
  if (supported) s.w *= Math.exp(-(footOnHill ? 24 : 4) * dt);
  if (!touched) { s.lain = 0; s.came = 0; return; }

  // Landing on a deck: both feet over it, upright, nearly still.
  const f0x = worldX(s, s.points[0], s.points[1]), f1x = worldX(s, s.points[2], s.points[3]);
  const meanTravel = (s.points[1] + s.points[3]) / 2 - FMY;
  const settled = Math.abs(meanTravel - sag()) < 0.04 && supported === FEET_N && Math.hypot(s.vx, s.vy) < 0.22 && Math.abs(s.w) < 0.045;
  if (settled && deck && !footOnHill && !other && Math.abs(f0x - deck.x) < deck.len / 2 && Math.abs(f1x - deck.x) < deck.len / 2 && Math.abs(s.a) < SAFE.tilt && Math.abs(s.w) < SAFE.spin) {
    stand(s, (f0x + f1x) / 2, deck.y, 0);
    s.on = deck === pad ? 'pad' : 'launch'; s.ev.push('touchdown');   // (a pad left behind is as the launch deck: it refuels, and counts for nothing)
    return;
  }
  // Landing on a hill: at the ground's lean between the feet, if not too steep and the craft is square to it.
  if (settled && footOnHill && !deck && !other) {
    const g0 = heightAt(l, f0x), g1 = heightAt(l, f1x), span = f1x - f0x, lean = -Math.atan2(g1 - g0, span);
    if (span > 0 && Math.abs(lean) < STEEP && Math.abs(wrap(s.a - lean)) < SQUARE && Math.abs(s.w) < 0.8) {
      stand(s, f0x + span / 2, (g0 + g1) / 2, lean);
      s.on = 'hill'; s.ev.push('touchdown');
      return;
    }
  }
  // Otherwise: an impulse at each penetrating point, with restitution and friction, then push the point back out.
  for (let i = 0; i < PTS.length; i += 2) {
    if (!probe(s, l, pad, i, c, n) || HIT.depth < 1e-7) continue;
    const { nx, ny, rx, ry } = HIT, pvx = s.vx + s.w * ry, pvy = s.vy - s.w * rx, vn = pvx * nx + pvy * ny, vt = pvx * ny - pvy * nx;
    if (vn < 0) {
      const rn = rx * ny - ry * nx, j = (-(1 + BOUNCE) * vn) / (1 / m.m + (rn * rn) / m.i);
      s.vx += (j * nx) / m.m; s.vy += (j * ny) / m.m; s.w -= (rn * j) / m.i;
      const tx = ny, ty = -nx, rt = rx * ty - ry * tx, jt = clamp(-vt / (1 / m.m + (rt * rt) / m.i), -GRIP * j, GRIP * j);
      s.vx += (jt * tx) / m.m; s.vy += (jt * ty) / m.m; s.w -= (rt * jt) / m.i;
    }
    s.x += nx * HIT.depth; s.y += ny * HIT.depth;
  }
  // Resting in contact without standing: destroyed after LAIN s.
  if (Math.hypot(s.vx, s.vy) < 1.5 && Math.abs(s.w) < 0.05) { s.lain += dt; if (s.lain > LAIN) blowUp(s, s.x, s.y); } else s.lain = 0;
}
