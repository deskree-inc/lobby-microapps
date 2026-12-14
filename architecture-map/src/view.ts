// The map moves under the page as a page does in Safari:
// - dragged, it follows the pointer 1:1; past an edge, each pixel counts for less (the band), and back toward the
//   edge it is 1:1 again. Flicked, it glides on and slows. A glide that reaches an edge carries past it as far as its
//   speed takes it, then springs back.
// - two fingers on a trackpad pan it 1:1, macOS's own glide after a flick included. Past an edge they stretch it
//   through the same band, and it stays stretched while they rest there and springs back when they lift. A glide that
//   reaches an edge bounces off it. Lobby says when the fingers land and lift (see the wheel).
// - pinched (or ⌘ and the wheel), it zooms round the pointer, from the whole map in view to 4× the drawing's size;
//   past either limit it gives a little and holds while the fingers do, and a quick pinch let go coasts on, out half
//   as far as in. Zooming never pushes the map out past an edge: it slides to stay inside as it shrinks.
// Springs are critically damped (back in about 0.3s, no wobble) and start at the speed the view had. Every frame the
// SVG's viewBox is set straight on the page and the names follow by three CSS variables, so nothing is laid out again.
import { ACTUAL, H, W } from './draw';

const LEAST = ACTUAL * 0.5, MOST = ACTUAL * 4, ROOMY = ACTUAL * 1.5, CLOSE = ACTUAL * 2;
const OMEGA = 13;                          // a spring's rate, a second
const BAND = 0.55;                         // past an edge, how hard the page holds back
const OVER = Math.log(1.2);                // past a zoom limit, at most 20% further
const GLIDE = 0.325;                       // seconds: how soon a flicked drag slows (iOS's normal deceleration)
const COAST_IN = 0.12, COAST_OUT = 0.06;   // seconds: how soon a pinch's coast slows, in and out

export interface View {
  fit(animate: boolean): void;
  frame(b: { x: number; y: number; w: number; h: number }): void;   // eases in on that part of the drawing
  unframe(): void;         // back to the whole map, unless the person moved the view since frame()
  bound(b: { x: number; y: number; w: number; h: number }): void;   // where the map's blocks are, in drawing units
  wasDrag(): boolean;      // true once after a drag: what it ended on is not clicked
  destroy(): void;
}

type Range = [number, number];
type Axis = { kind: 'glide'; p0: number; v0: number; t0: number } | { kind: 'spring'; to: number; p0: number; v0: number; t0: number };
type Zoom = { kind: 'coast'; l0: number; v0: number; tau: number; t0: number } | { kind: 'spring'; to: number; p0: number; v0: number; t0: number };

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
// (past an edge by x, shown as band(x): never more than the page's length d; unband is the way back)
const band = (x: number, d: number) => Math.sign(x) * (1 - 1 / ((Math.abs(x) * BAND) / d + 1)) * d;
const unband = (s: number, d: number) => Math.sign(s) * (d / BAND) * (1 / (1 - Math.min(Math.abs(s), d * 0.999) / d) - 1);
const resist = (l: number, lo: number, hi: number) =>
  l > hi ? hi + OVER * (1 - Math.exp(-(l - hi) / OVER)) : l < lo ? lo - OVER * (1 - Math.exp(-(lo - l) / OVER)) : l;
const unresist = (l: number, lo: number, hi: number) => {
  const cap = OVER * 0.999;
  if (l > hi) return hi - OVER * Math.log(1 - Math.min(l - hi, cap) / OVER);
  if (l < lo) return lo + OVER * Math.log(1 - Math.min(lo - l, cap) / OVER);
  return l;
};
const past = (x: number, [lo, hi]: Range) => (x < lo ? x - lo : x > hi ? x - hi : 0);
// One axis of a pan step: inside, 1:1; pushing further past an edge, through the band; back toward it, 1:1.
const stepAxis = (x: number, step: number, r: Range, d: number) => {
  const over = past(x, r);
  if (over && Math.sign(step) !== Math.sign(over)) return x + step;
  const from = over ? (over > 0 ? r[1] : r[0]) + unband(over, d) : x, next = from + step, o = past(next, r);
  return o ? next - o + band(o, d) : next;
};
// The same for the zoom, in log zoom: past a limit, back toward it is 1:1.
const stepZoom = (l: number, k: number, lo: number, hi: number) => {
  const over = l > hi ? l - hi : l < lo ? l - lo : 0;
  if (over && Math.sign(k) !== Math.sign(over)) return l + k;
  return resist(unresist(l, lo, hi) + k, lo, hi);
};

// trackpad: Lobby's word on what the fingers did (window.lobby.onTrackpad), where Lobby has it.
export function createView(stage: HTMLElement, svg: SVGSVGElement, tags: HTMLElement, onMove?: () => void, trackpad?: (cb: (moment: string) => void) => () => void): View {
  const v = { cx: W / 2, cy: H / 2, s: ACTUAL };
  // (the part of the drawing the map's blocks and links take up: the pan and the fit keep to it)
  let bounds = { x: 0, y: 0, w: W, h: H };
  const box = { w: 0, h: 0 };
  let auto = true, dragged = false, framed = false;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  let shown = '';
  const show = () => {
    const x = v.cx - box.w / 2 / v.s, y = v.cy - box.h / 2 / v.s;
    // (a draw that changes nothing is not a move: a scroll over the panel ends in one, and would stop the fades)
    const now = `${x} ${y} ${v.s} ${box.w} ${box.h}`;
    if (now === shown) return;
    shown = now;
    if (box.w && box.h) svg.setAttribute('viewBox', `${x} ${y} ${box.w / v.s} ${box.h / v.s}`);
    svg.setAttribute('width', String(box.w));
    svg.setAttribute('height', String(box.h));
    tags.style.setProperty('--vx', String(x));
    tags.style.setProperty('--vy', String(y));
    tags.style.setProperty('--s', String(v.s));
    onMove?.();
  };

  // ---- limits
  // (where the middle may go: with the map bigger than the page, its edges stay at or past the page's; smaller, it
  // stays in the middle. So the room to move opens from nothing as the map outgrows the page, and a zoom round a
  // point off to one side never has the map swing over and back.)
  const span = (lo: number, whole: number, shown: number): Range =>
    shown >= whole ? [lo + whole / 2, lo + whole / 2] : [lo + shown / 2, lo + whole - shown / 2];
  const lims = () => ({ x: span(bounds.x, bounds.w, box.w / v.s), y: span(bounds.y, bounds.h, box.h / v.s) });
  const page = () => ({ x: box.w / v.s, y: box.h / v.s });
  // The whole map in view: the furthest out the zoom goes. (The smaller of the two ratios, taken softly: as the page is
  // resized, a map kept fitted goes over from following its width to following its height without a jolt. Where the two
  // are equal this is 6% under the smaller; with the two 20% apart it is the smaller within 1%.)
  const fitOf = () => {
    const a = box.w / bounds.w, b = box.h / bounds.h, least = a > 0 && b > 0 ? (a ** -12 + b ** -12) ** (-1 / 12) : 1;
    return Math.max(LEAST, Math.min(ROOMY, least * 0.85));
  };
  const zl = (): Range => [Math.log(fitOf()), Math.log(MOST)];
  // (zoomed to s round a point on the page: the drawing's point under it stays there)
  // Zooming never pushes the view out past an edge, or further past one than it was (was, in drawing units): zoomed
  // out round a point near the map's side, the map slides to stay inside the page as it shrinks, in the one move,
  // instead of ending off to the side and being pulled back after.
  const keep = (x: number, r: Range, was: number) => {
    const o = past(x, r);
    if (!o) return x;
    return x - o + (Math.sign(o) === Math.sign(was) ? Math.sign(o) * Math.min(Math.abs(o), Math.abs(was)) : 0);
  };
  let anchor = { x: 0, y: 0 };
  const setZoom = (s: number) => {
    const r0 = lims(), wasX = past(v.cx, r0.x) * v.s, wasY = past(v.cy, r0.y) * v.s;
    const ox = anchor.x - box.w / 2, oy = anchor.y - box.h / 2;
    v.cx += ox / v.s - ox / s;
    v.cy += oy / v.s - oy / s;
    v.s = s;
    const r = lims();
    v.cx = keep(v.cx, r.x, wasX / s);
    v.cy = keep(v.cy, r.y, wasY / s);
  };

  // ---- motion: each axis of the pan glides or springs, and the zoom coasts or springs, on one frame loop
  let ax: Axis | null = null, ay: Axis | null = null, zm: Zoom | null = null, frame = 0, fitFrame = 0;
  const run = () => { if (!frame) frame = requestAnimationFrame(tick); };
  const stopAll = () => {
    ax = ay = zm = null;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(fitFrame);
    frame = fitFrame = 0;
  };
  // (an outward speed carries the view past the edge first: never further than a quarter of the page)
  const springAxis = (to: number, p0: number, v0: number, d: number, t0 = performance.now()): Axis | null => {
    if (reduce.matches) return null;
    const most = d * 0.25 * OMEGA * Math.E;
    return { kind: 'spring', to, p0, v0: clamp(v0, -most, most), t0 };
  };
  // (where a spring is at a time, from its rest, and how fast)
  const sprung = (a: { p0: number; v0: number; t0: number }, now: number): [number, number] => {
    const t = (now - a.t0) / 1000, e = Math.exp(-OMEGA * t), k = a.v0 + OMEGA * a.p0;
    return [(a.p0 + k * t) * e, (a.v0 - OMEGA * k * t) * e];
  };
  const axisFrame = (a: Axis, key: 'cx' | 'cy', r: Range, d: number, now: number): Axis | null => {
    const t = (now - a.t0) / 1000;
    if (a.kind === 'glide') {
      const e = Math.exp(-t / GLIDE), pos = a.p0 + a.v0 * GLIDE * (1 - e), vel = a.v0 * e, o = past(pos, r);
      v[key] = pos;
      if (o) return springAxis(o > 0 ? r[1] : r[0], o, vel, d) ?? ((v[key] = pos - o), null);
      return Math.abs(vel) * v.s < 8 ? null : a;
    }
    const [p, vel] = sprung(a, now);
    if (t > 0.05 && Math.abs(p) * v.s < 0.1 && Math.abs(vel) * v.s < 2) { v[key] = a.to; return null; }
    v[key] = a.to + p;
    return a;
  };
  const zoomFrame = (z: Zoom, now: number): Zoom | null => {
    const t = (now - z.t0) / 1000, [lo, hi] = zl();
    if (z.kind === 'coast') {
      const e = Math.exp(-t / z.tau), raw = z.l0 + z.v0 * z.tau * (1 - e), vel = z.v0 * e, shown = resist(raw, lo, hi);
      setZoom(Math.exp(shown));
      // At a limit the coast turns straight into the bounce back, instead of pressing on against it.
      if ((z.v0 > 0 && raw >= hi) || (z.v0 < 0 && raw <= lo)) return springZoom(vel);
      return Math.abs(vel) < 0.05 ? springZoom(0) : z;
    }
    const [p, vel] = sprung(z, now);
    if (t > 0.05 && Math.abs(p) < 5e-4 && Math.abs(vel) < 0.01) { setZoom(Math.exp(z.to)); return null; }
    setZoom(Math.exp(z.to + p));
    return z;
  };
  const tick = (now: number) => {
    frame = 0;
    if (zm) {
      zm = zoomFrame(zm, now);
      if (!zm) rest();   // the zoom at rest: the pan back within its edges at this zoom
    }
    const r = lims(), d = page();
    if (ax) ax = axisFrame(ax, 'cx', r.x, d.x, now);
    if (ay) ay = axisFrame(ay, 'cy', r.y, d.y, now);
    show();
    if (ax || ay || zm) run();
  };

  // Back within the edges, each axis past one on a spring starting at speed (vx, vy).
  const rest = (vx = 0, vy = 0) => {
    const r = lims(), d = page(), ox = past(v.cx, r.x), oy = past(v.cy, r.y);
    // (an axis already on a spring is left to it: starting it again from rest would be seen as a second bounce)
    if (ox && ax?.kind !== 'spring') { ax = springAxis(ox > 0 ? r.x[1] : r.x[0], ox, vx, d.x); if (!ax) v.cx -= ox; }
    if (oy && ay?.kind !== 'spring') { ay = springAxis(oy > 0 ? r.y[1] : r.y[0], oy, vy, d.y); if (!ay) v.cy -= oy; }
    if (ax || ay) run(); else show();
  };
  // The zoom back within its limits on a spring starting at speed v0 (log zoom a second), round the anchor.
  const springZoom = (v0: number): Zoom | null => {
    const [lo, hi] = zl(), l = Math.log(v.s), to = clamp(l, lo, hi);
    const outward = (l >= hi && v0 > 0) || (l <= lo && v0 < 0);
    if (to === l && !outward) return null;
    if (reduce.matches) { setZoom(Math.exp(to)); return null; }
    const most = OVER * OMEGA * Math.E;
    return { kind: 'spring', to, p0: l - to, v0: clamp(v0, -most, most), t0: performance.now() };
  };
  const settleZoom = () => {
    zm = springZoom(0);
    if (zm) run(); else rest();
  };

  // (how fast a trail of places was going at its end, over its last 80ms; one that ended 60ms ago has no speed left)
  type Trail = { t: number; x: number; y: number }[];
  const flung = (trail: Trail, now: number) => {
    const end = trail[trail.length - 1];
    if (!end || now - end.t >= 60) return { x: 0, y: 0 };
    const from = trail.find((p) => end.t - p.t <= 80) ?? end, dt = (end.t - from.t) / 1000;
    return dt > 0 ? { x: (end.x - from.x) / dt, y: (end.y - from.y) / dt } : { x: 0, y: 0 };
  };

  // ---- the wheel: two fingers pan; pinched (Ctrl) or ⌘ with a mouse wheel, it zooms
  let restTimer = 0, zoomTimer = 0, pinchTimer = 0;

  // Two fingers pan 1:1 inside the edges, macOS's own glide after a flick included, just as it comes. A page gets
  // only the steps, so Lobby says what the fingers did (trackpad): "touch" as they land, "lift" as they leave, "glide"
  // and "glide-end" as macOS's glide after a flick starts and ends.
  // - Fingers down: past an edge each step goes through the drag's band, and the view stays where they leave it,
  //   however long they rest.
  // - Fingers lifted: whatever is past an edge springs back, from the speed it had, and the glide that follows moves
  //   that axis no more.
  // - A glide that reaches an edge is put at it and bounces: out as far as its speed takes it, held back as the band
  //   holds, and back. The rest of the glide moves that axis no more.
  // Where Lobby says nothing (an older Lobby, or one without its add-on) every step counts as fingers down, and 150ms
  // without one as the lift.
  let fingers: 'down' | 'up' | 'glide' | null = null, liftedAt = 0;
  const wp = { t: 0, lifted: false, trail: [] as Trail };
  const wall = { x: false, y: false };   // an axis that has sprung back off an edge: no more of this glide moves it

  // Trackpad steps come in whole pixels, so as a glide slows to 1–3px steps the rounding bends it: a 38° flick ends at
  // 45°, then wobbles along the axes. Small steps keep their length and take their direction from the recent ones, the
  // bigger counting for more (they are rounded the least). A step against the motion starts over.
  const dir = { x: 0, y: 0 };
  const steady = (dx: number, dy: number): [number, number] => {
    const m = Math.hypot(dx, dy);
    if (!m) return [0, 0];
    if (dir.x * dx + dir.y * dy <= 0) dir.x = dir.y = 0;
    dir.x = dir.x * 0.97 + dx * m;
    dir.y = dir.y * 0.97 + dy * m;
    if (m >= 7) return [dx, dy];
    const len = Math.hypot(dir.x, dir.y), along = Math.max(0, (dx * dir.x + dy * dir.y) / len);
    return [(dir.x / len) * along, (dir.y / len) * along];
  };

  // A pan is drawn once a frame, at the speed of its recent steps, not step by step as they come: macOS's steps aren't
  // in time with the frames (one frame gets two, the next none), and the view would judder. It never goes past what
  // macOS sent and catches up when behind, so it lands where macOS says, a few ms later.
  const PACE_MS = 25;
  const pace = { x: 0, y: 0, rate: null as number | null, last: 0, lastFrame: 0, frame: 0 };
  const paceStop = () => { cancelAnimationFrame(pace.frame); Object.assign(pace, { x: 0, y: 0, rate: null, last: 0, lastFrame: 0, frame: 0 }); };
  const paceFrame = (t: number) => {
    pace.frame = 0;
    const dt = pace.lastFrame ? Math.min(34, t - pace.lastFrame) : 8.3;
    pace.lastFrame = t;
    const left = Math.hypot(pace.x, pace.y);
    if (left < 1e-6 || pace.rate === null) {
      pace.x = pace.y = 0;
      pace.lastFrame = 0;
      if (wp.lifted) { wp.lifted = false; rest(); }
      return;
    }
    const want = pace.rate * dt, move = Math.min(left, want + Math.max(0, left - want * 1.5) * 0.15);
    const mx = (pace.x / left) * move, my = (pace.y / left) * move;
    pace.x -= mx;
    pace.y -= my;
    applyPan(mx, my, t);
    pace.frame = requestAnimationFrame(paceFrame);
  };
  const paceStep = (dx: number, dy: number, now: number) => {
    if (!pace.last || now - pace.last > 150) pace.rate = null;
    const gap = pace.last && now - pace.last < 60 ? clamp(now - pace.last, 4, 34) : 8.3;
    pace.last = now;
    const speed = Math.hypot(dx, dy) / gap;
    pace.rate = pace.rate === null ? speed : pace.rate + (speed - pace.rate) * (1 - Math.exp(-gap / PACE_MS));
    pace.x += dx;
    pace.y += dy;
    if (!pace.frame) pace.frame = requestAnimationFrame(paceFrame);
  };
  // One axis of one frame's share of the pan (d: the page's length, speed: how fast the pan has this axis going).
  const panAxis = (key: 'cx' | 'cy', k: 'x' | 'y', step: number, r: Range, d: number, speed: number, now: number) => {
    if (!step || wall[k]) return;
    const put = (to: Axis | null) => { if (k === 'x') ax = to; else ay = to; };
    if (fingers !== 'up' && fingers !== 'glide') {
      put(null);
      v[key] = stepAxis(v[key], step, r, d);
      return;
    }
    const o = past(v[key] + (past(v[key], r) ? 0 : step), r);
    if (!o) { put(null); v[key] += step; return; }
    const edge = o > 0 ? r[1] : r[0], from = past(v[key], r);
    wall[k] = true;
    const spring = springAxis(edge, from, from || Math.sign(speed) !== Math.sign(o) ? 0 : speed * BAND, d, now);
    v[key] = edge + (spring ? from : 0);
    put(spring);
  };
  const applyPan = (dx: number, dy: number, now: number) => {
    const r = lims(), d = page(), speed = flung(wp.trail, now);
    panAxis('cx', 'x', dx, r.x, d.x, speed.x, now);
    panAxis('cy', 'y', dy, r.y, d.y, speed.y, now);
    wp.trail.push({ t: now, x: v.cx, y: v.cy });
    while (wp.trail.length > 2 && now - wp.trail[0]!.t > 100) wp.trail.shift();
    show();
    if (ax || ay) run();
  };
  // The fingers have lifted: each axis past an edge springs back from the speed it had, and takes no more steps.
  const letGo = () => {
    const now = performance.now(), r = lims(), d = page(), speed = flung(wp.trail, now);
    const go = (key: 'cx' | 'cy', k: 'x' | 'y', rr: Range, dd: number, vel: number): Axis | null => {
      const o = past(v[key], rr);
      if (!o || wall[k]) return k === 'x' ? ax : ay;
      wall[k] = true;
      const spring = springAxis(o > 0 ? rr[1] : rr[0], o, vel, dd, now);
      if (!spring) v[key] -= o;
      return spring;
    };
    ax = go('cx', 'x', r.x, d.x, speed.x);
    ay = go('cy', 'y', r.y, d.y, speed.y);
    if (ax || ay) run(); else show();
  };
  const touch = () => {
    // (touching stops a glide where it is, and catches a spring: the view stays put under the fingers)
    if (fingers === 'glide') paceStop();
    fingers = 'down';
    wall.x = wall.y = false;
    ax = ay = null;
    wp.trail = [];
  };
  const scrollPhase = (moment: string) => {
    clearTimeout(restTimer);
    if (moment === 'touch') touch();
    else if (moment === 'lift' || moment === 'glide') {
      fingers = moment === 'lift' ? 'up' : 'glide';
      liftedAt = performance.now();
      letGo();
    } else if (moment === 'glide-end') {
      if (ax || ay) paceStop();   // (bouncing off an edge: the glide's last steps would cut into it)
      fingers = 'up';
      liftedAt = performance.now();
      wall.x = wall.y = false;
      rest();
    }
  };

  const panWheel = (dx: number, dy: number, now: number) => {
    if (now - wp.t > 150) dir.x = dir.y = 0;
    // (a step well after the fingers left is a new touch whose word did not come)
    if (fingers === 'up' && now - liftedAt > 60) touch();
    if (zm?.kind === 'coast') settleZoom();   // a pan stops a zoom still coasting after a pinch
    clearTimeout(restTimer);
    wp.lifted = false;
    wp.t = now;
    paceStep(dx, dy, now);
    // Without Lobby's word, 150ms with no step is the lift. With it, this is only for a lift that never came.
    restTimer = window.setTimeout(() => { if (pace.frame) wp.lifted = true; else rest(); }, fingers === null ? 150 : 4000);
  };

  // A trackpad pinch comes as the wheel with Ctrl held, in small steps, and the page is never sent "the fingers
  // lifted". Lobby says so ("pinch-end"), so the zoom lets go exactly when the fingers do: held past a limit it stays
  // there; let go there it springs back at once, starting at the speed it had; let go quickly inside the limits it
  // coasts on. Without Lobby's word, 150ms with no step counts as the lift.
  const zg = { on: false, endedAt: 0, samples: [] as { t: number; l: number }[] };
  // (how fast the fingers were zooming over their last 60ms: a least-squares slope, in log zoom a second)
  const pinchSpeed = () => {
    const end = zg.samples[zg.samples.length - 1]!.t, pts = zg.samples.filter((p) => end - p.t <= 60);
    if (pts.length < 2) return 0;
    const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length, ml = pts.reduce((a, p) => a + p.l, 0) / pts.length;
    let num = 0, den = 0;
    for (const p of pts) { num += (p.t - mt) * (p.l - ml); den += (p.t - mt) ** 2; }
    return den ? (num / den) * 1000 : 0;
  };
  const pinchEnd = () => {
    clearTimeout(pinchTimer);
    if (!zg.on) return;
    zg.on = false;
    const now = performance.now(), last = zg.samples[zg.samples.length - 1];
    zg.endedAt = now;
    // (fingers still moving as they lift send a step every 8ms or so: a last step older than 30ms means they had stopped)
    const speed = last && now - last.t < 30 ? pinchSpeed() : 0;
    const [lo, hi] = zl(), l = Math.log(v.s), over = l > hi ? l - hi : l < lo ? lo - l : 0;
    if (last && !over && Math.abs(speed) >= 0.8 && !reduce.matches) {
      // Inside the limits it coasts on from the last step (a frame back at most), at the fingers' speed, so there is
      // no seam; however fast, it goes no further than a speed of 4 would take it (it just slows sooner).
      const tau = (speed > 0 ? COAST_IN : COAST_OUT) * Math.min(1, 4 / Math.abs(speed));
      zm = { kind: 'coast', l0: last.l, v0: speed, tau, t0: Math.max(last.t, now - 10) };
    } else {
      // Past a limit the view shows only part of the fingers' speed: by the stretch's slope where it is.
      zm = springZoom(speed * (1 - Math.min(1, over / OVER)));
    }
    if (zm) run(); else rest();
  };
  const offTrackpad = trackpad?.((moment) => { if (moment === 'pinch-end') pinchEnd(); else scrollPhase(moment); });
  const zoomWheel = (k: number, x: number, y: number, pinch: boolean, now: number) => {
    auto = false;
    framed = false;
    paceStop();
    zm = ax = ay = null;   // a new step catches a coast or spring where it is
    clearTimeout(restTimer);
    clearTimeout(zoomTimer);
    clearTimeout(pinchTimer);
    anchor = { x, y };
    const [lo, hi] = zl(), l = stepZoom(Math.log(v.s), k, lo, hi);
    setZoom(Math.exp(l));
    show();
    if (!pinch) { zg.on = false; zoomTimer = window.setTimeout(settleZoom, 150); return; }
    // (the browser hands a step to the page a few ms after it has it, and Lobby's word comes at once: the last step of
    // a pinch can arrive just after its end. It is that pinch's still, and ends it again from where it now is.)
    const last = zg.samples[zg.samples.length - 1], late = !zg.on && now - zg.endedAt < 30;
    if ((!zg.on && !late) || (last && now - last.t > 200)) zg.samples = [];
    zg.on = true;
    zg.samples.push({ t: now, l: unresist(l, lo, hi) });
    if (zg.samples.length > 16) zg.samples.shift();
    if (late) { pinchEnd(); return; }
    // (with Lobby's word, the timer is only for a lift that never came: a pinch held still sends nothing for seconds)
    pinchTimer = window.setTimeout(pinchEnd, offTrackpad ? 4000 : 150);
  };

  const wheel = (e: WheelEvent) => {
    // the bar over the map and what stands in a map's place scroll as pages do; only the map itself pans and zooms
    if ((e.target as Element).closest('[data-still]') && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    if (fitFrame) { cancelAnimationFrame(fitFrame); fitFrame = 0; auto = false; }   // (a fit cut short is not a fit: the next resize must not finish it)
    framed = false;
    const now = performance.now(), unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.h : 1;
    if (e.ctrlKey || e.metaKey) {
      // (a trackpad pinch comes as the wheel with Ctrl held, in small steps; a mouse wheel with ⌘ in big ones)
      const r = stage.getBoundingClientRect(), pinch = e.ctrlKey && !e.metaKey;
      zoomWheel(-e.deltaY * unit * (pinch ? 0.012 : 0.0025), e.clientX - r.left, e.clientY - r.top, pinch, now);
    } else {
      const [dx, dy] = steady(e.deltaX * unit, e.deltaY * unit);
      panWheel(dx / v.s, dy / v.s, now);
    }
  };

  // Let go at speed (vx, vy): inside the edges it glides on and slows; past one, it springs back starting at that speed.
  const launch = (vx: number, vy: number) => {
    const most = 6000 / v.s, r = lims(), d = page(), t0 = performance.now();
    const go = (x: number, vel: number, rr: Range, dd: number): Axis | null => {
      vel = clamp(vel, -most, most);
      const o = past(x, rr);
      if (o) return springAxis(o > 0 ? rr[1] : rr[0], o, vel, dd);
      return !reduce.matches && Math.abs(vel) * v.s > 60 ? { kind: 'glide', p0: x, v0: vel, t0 } : null;
    };
    ax = go(v.cx, vx, r.x, d.x);
    ay = go(v.cy, vy, r.y, d.y);
    if (!ax && past(v.cx, r.x)) v.cx -= past(v.cx, r.x);
    if (!ay && past(v.cy, r.y)) v.cy -= past(v.cy, r.y);
    if (ax || ay) run(); else show();
  };

  // ---- dragging
  let drag: { id: number; x: number; y: number; moved: boolean; trail: { t: number; x: number; y: number }[] } | null = null;
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('[data-still]')) return;
    // a press catches a glide or spring where it is
    if (fitFrame) auto = false;
    dragged = false;   // (a drag that ended with no click after it must not eat this one)
    stopAll();
    paceStop();
    clearTimeout(restTimer);
    clearTimeout(pinchTimer);
    zg.on = false;
    wall.x = wall.y = false;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, trail: [] };
  };
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    // (let go outside the map before it was caught: no pointerup came)
    if (!(e.buttons & 1)) { drag = null; stage.classList.remove('is-dragging'); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) { drag.moved = true; framed = false; stage.setPointerCapture(e.pointerId); stage.classList.add('is-dragging'); }
    drag.x = e.clientX;
    drag.y = e.clientY;
    const r = lims(), d = page(), now = performance.now();
    v.cx = stepAxis(v.cx, -dx / v.s, r.x, d.x);
    v.cy = stepAxis(v.cy, -dy / v.s, r.y, d.y);
    drag.trail.push({ t: now, x: v.cx, y: v.cy });
    while (drag.trail.length > 2 && now - drag.trail[0]!.t > 100) drag.trail.shift();
    show();
  };
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { moved, trail } = drag;
    drag = null;
    if (!moved) return;
    dragged = true;
    stage.classList.remove('is-dragging');
    // how fast it was going as it was let go (over the last 80ms; a pointer held still has no speed left)
    const speed = flung(trail, performance.now());
    launch(speed.x, speed.y);
  };

  // ---- fit, keys, resizing
  // (the view eased to a zoom and a middle: the whole map, or a part of it)
  const easeTo = (goal: { s: number; cx: number; cy: number }, animate: boolean, ms: number) => {
    stopAll();
    if (!animate || reduce.matches) { Object.assign(v, goal); show(); return; }
    const from = { ...v }, t0 = performance.now();
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / ms), e = 1 - (1 - u) ** 3;
      Object.assign(v, {
        s: Math.exp(Math.log(from.s) + (Math.log(goal.s) - Math.log(from.s)) * e),
        cx: from.cx + (goal.cx - from.cx) * e,
        cy: from.cy + (goal.cy - from.cy) * e,
      });
      show();
      fitFrame = u < 1 ? requestAnimationFrame(step) : 0;
    };
    fitFrame = requestAnimationFrame(step);
  };
  const fit = (animate: boolean) => {
    auto = true;
    framed = false;
    easeTo({ s: fitOf(), cx: bounds.x + bounds.w / 2, cy: bounds.y + bounds.h / 2 }, animate, 320);
  };
  // In on a part of the drawing: as close as shows all of it with room round it, never closer than CLOSE nor further
  // out than the whole map, its middle kept where the map's edges allow.
  const frameOn = (b: { x: number; y: number; w: number; h: number }) => {
    if (!box.w || !box.h || b.w <= 0 || b.h <= 0) return;
    const s = clamp(Math.min(box.w / b.w, box.h / b.h) * 0.72, fitOf(), CLOSE);
    const rx = span(bounds.x, bounds.w, box.w / s), ry = span(bounds.y, bounds.h, box.h / s);
    auto = false;
    framed = true;
    easeTo({ s, cx: clamp(b.x + b.w / 2, rx[0], rx[1]), cy: clamp(b.y + b.h / 2, ry[0], ry[1]) }, true, 420);
  };
  // (+ and − zoom round the middle of the page, on the same spring as everything else)
  const zoomKey = (factor: number) => {
    auto = false;
    framed = false;
    stopAll();
    anchor = { x: box.w / 2, y: box.h / 2 };
    const [lo, hi] = zl(), l = Math.log(v.s), to = clamp(l + Math.log(factor), lo, hi);
    if (to === l) return;
    if (reduce.matches) { setZoom(Math.exp(to)); rest(); return; }
    zm = { kind: 'spring', to, p0: l - to, v0: 0, t0: performance.now() };
    run();
  };
  const dbl = (e: MouseEvent) => {
    if ((e.target as Element).closest('.arch-part, .arch-hit, [data-still]')) return;
    fit(true);
  };
  const key = (e: KeyboardEvent) => {
    if ((e.target as Element).closest('input, textarea, button, [contenteditable]')) return;
    if (e.key === '=' || e.key === '+') zoomKey(1.4);
    else if (e.key === '-') zoomKey(1 / 1.4);
    else if (e.key === '0') fit(true);
  };

  const ro = new ResizeObserver((entries) => {
    // (the size to a fraction of a pixel: whole pixels made the map shake as the side panel slid)
    const size = entries?.[0]?.contentRect;
    box.w = size ? size.width : stage.clientWidth;
    box.h = size ? size.height : stage.clientHeight;
    if (auto) v.s = fitOf();
    else v.s = clamp(v.s, fitOf(), MOST);
    const r = lims();
    v.cx = clamp(v.cx, r.x[0], r.x[1]);
    v.cy = clamp(v.cy, r.y[0], r.y[1]);
    show();
  });
  ro.observe(stage);
  stage.addEventListener('wheel', wheel, { passive: false });
  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('dblclick', dbl);
  window.addEventListener('keydown', key);

  return {
    fit,
    frame: frameOn,
    unframe() { if (framed) fit(true); },
    bound(b) { if (b.w > 0 && b.h > 0) bounds = b; },
    wasDrag: () => { const d = dragged; dragged = false; return d; },
    destroy() {
      stopAll();
      paceStop();
      offTrackpad?.();
      clearTimeout(restTimer);
      clearTimeout(zoomTimer);
      clearTimeout(pinchTimer);
      ro.disconnect();
      stage.removeEventListener('wheel', wheel);
      stage.removeEventListener('pointerdown', down);
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerup', up);
      stage.removeEventListener('pointercancel', up);
      stage.removeEventListener('dblclick', dbl);
      window.removeEventListener('keydown', key);
    },
  };
}
