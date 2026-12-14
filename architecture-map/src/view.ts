// The map moves under the page as a page does in Safari, on the same rules as the deepresearch canvas:
// - dragged, it follows the pointer 1:1; past an edge, each pixel counts for less (the band), and back toward the
//   edge it is 1:1 again. Flicked, it glides on and slows. A glide that reaches an edge carries past it as far as its
//   speed takes it, then springs back.
// - two fingers on a trackpad pan the same way. macOS's own glide after a flick is followed; once it reaches an edge
//   the view carries on at its speed, springs back, and the rest of that glide is let go.
// - pinched (or ⌘ and the wheel), it zooms round the pointer, from the whole map in view to 4× the drawing's size;
//   past either limit it gives a little, and a quick pinch let go coasts on, out half as far as in.
// Springs are critically damped (back in about 0.3s, no wobble) and start at the speed the view had. Every frame the
// SVG's viewBox is set straight on the page and the names follow by three CSS variables, so nothing is laid out again.
import { ACTUAL, H, W } from './draw';

const LEAST = ACTUAL * 0.5, MOST = ACTUAL * 4, ROOMY = ACTUAL * 1.5;
const OMEGA = 13;                          // a spring's rate, a second
const BAND = 0.55;                         // past an edge, how hard the page holds back
const OVER = Math.log(1.2);                // past a zoom limit, at most 20% further
const GLIDE = 0.325;                       // seconds: how soon a flicked drag slows (iOS's normal deceleration)
const COAST_IN = 0.12, COAST_OUT = 0.06;   // seconds: how soon a pinch's coast slows, in and out

export interface View {
  fit(animate: boolean): void;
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

export function createView(stage: HTMLElement, svg: SVGSVGElement, tags: HTMLElement, onMove?: () => void): View {
  const v = { cx: W / 2, cy: H / 2, s: ACTUAL };
  // (the part of the drawing the map's blocks and links take up: the pan and the fit keep to it)
  let bounds = { x: 0, y: 0, w: W, h: H };
  const box = { w: 0, h: 0 };
  let auto = true, dragged = false;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  const show = () => {
    const x = v.cx - box.w / 2 / v.s, y = v.cy - box.h / 2 / v.s;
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
  // moves anywhere within the page)
  const span = (lo: number, whole: number, shown: number): Range => {
    const a = lo + shown / 2, b = lo + whole - shown / 2;
    return [Math.min(a, b), Math.max(a, b)];
  };
  const lims = () => ({ x: span(bounds.x, bounds.w, box.w / v.s), y: span(bounds.y, bounds.h, box.h / v.s) });
  const page = () => ({ x: box.w / v.s, y: box.h / v.s });
  // (how far past an edge the pan may stretch: half the page at most, so the stretch is firm)
  const reach = () => ({ x: box.w / v.s / 2, y: box.h / v.s / 2 });
  // The whole map in view: the furthest out the zoom goes.
  const fitOf = () => Math.max(LEAST, Math.min(ROOMY, (Math.min(box.w / bounds.w, box.h / bounds.h) || 1) * 0.85));
  const zl = (): Range => [Math.log(fitOf()), Math.log(MOST)];
  // (zoomed to s round a point on the page: the drawing's point under it stays there)
  let anchor = { x: 0, y: 0 };
  const setZoom = (s: number) => {
    const ox = anchor.x - box.w / 2, oy = anchor.y - box.h / 2;
    v.cx += ox / v.s - ox / s;
    v.cy += oy / v.s - oy / s;
    v.s = s;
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
  const springAxis = (to: number, p0: number, v0: number, d: number): Axis | null => {
    if (reduce.matches) return null;
    const most = d * 0.25 * OMEGA * Math.E;
    return { kind: 'spring', to, p0, v0: clamp(v0, -most, most), t0: performance.now() };
  };
  const axisFrame = (a: Axis, key: 'cx' | 'cy', r: Range, d: number, now: number): Axis | null => {
    const t = (now - a.t0) / 1000;
    if (a.kind === 'glide') {
      const e = Math.exp(-t / GLIDE), pos = a.p0 + a.v0 * GLIDE * (1 - e), vel = a.v0 * e, o = past(pos, r);
      v[key] = pos;
      if (o) return springAxis(o > 0 ? r[1] : r[0], o, vel, d) ?? ((v[key] = pos - o), null);
      return Math.abs(vel) * v.s < 8 ? null : a;
    }
    const e = Math.exp(-OMEGA * t), p = (a.p0 + (a.v0 + OMEGA * a.p0) * t) * e;
    const vel = (a.v0 - OMEGA * (a.v0 + OMEGA * a.p0) * t) * e;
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
    const e = Math.exp(-OMEGA * t), p = (z.p0 + (z.v0 + OMEGA * z.p0) * t) * e;
    const vel = (z.v0 - OMEGA * (z.v0 + OMEGA * z.p0) * t) * e;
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
    if (ox) { ax = springAxis(ox > 0 ? r.x[1] : r.x[0], ox, vx, d.x); if (!ax) v.cx -= ox; }
    if (oy) { ay = springAxis(oy > 0 ? r.y[1] : r.y[0], oy, vy, d.y); if (!ay) v.cy -= oy; }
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

  // ---- the wheel: two fingers pan; pinched (Ctrl) or ⌘ with a mouse wheel, it zooms
  let restTimer = 0, zoomTimer = 0, watchFrame = 0;
  const zg = { t: 0, stepMs: 12, size: 0, samples: [] as { t: number; l: number }[] };

  // Two fingers pan as a page in Safari does, on the deepresearch canvas's rules:
  // - with the fingers down, the view follows them 1:1, through the band past an edge;
  // - after a flick, macOS's own glide is followed, inside the edges, just as it comes;
  // - a glide that reaches an edge stops at it, moving at the glide's speed, carries on past it as far as that speed
  //   takes it, and springs back; the rest of macOS's glide is let go. One that starts while already past an edge
  //   springs back the same way at its speed;
  // - fingers lifted past an edge with no glide: back within the edges.
  // macOS's glide is told by its steps: they shrink, never grow (four of them, down by 15% or more). Some time into a
  // glide macOS sends a step every other frame at twice the size, so only a pause, a step 2.5× the last, or one the
  // other way is a new push.
  const wp = { t: 0, sizes: [] as number[], trail: [] as { t: number; x: number; y: number }[], vx: 0, vy: 0, dx: 0, dy: 0, gliding: false, bounced: false, lifted: false, slowest: Infinity, faster: 0 };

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
    if (!applyPan(mx, my)) return;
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
  // One frame's share of the pan. False when a glide has just reached an edge and bounced off it.
  const applyPan = (dx: number, dy: number) => {
    const r = lims(), d = page(), b = reach(), inX = !past(v.cx, r.x), inY = !past(v.cy, r.y);
    v.cx = stepAxis(v.cx, dx, r.x, b.x);
    v.cy = stepAxis(v.cy, dy, r.y, b.y);
    const ox = past(v.cx, r.x), oy = past(v.cy, r.y), hitX = !!ox && inX, hitY = !!oy && inY;
    if (wp.gliding && (hitX || hitY)) {
      if (hitX) { v.cx -= ox; ax = springAxis(v.cx, 0, wp.vx, d.x); }
      if (hitY) { v.cy -= oy; ay = springAxis(v.cy, 0, wp.vy, d.y); }
      wp.bounced = true;
      wp.slowest = Infinity;
      wp.faster = 0;
      paceStop();
      run();
      return false;
    }
    show();
    return true;
  };

  const panWheel = (dx: number, dy: number, size: number, now: number) => {
    const gap = now - wp.t, last = wp.sizes[wp.sizes.length - 1] ?? 0;
    if (wp.bounced) {
      // A glide only slows (its speed, px a ms, holds through the doubled steps), so two steps in a row clearly faster
      // than its slowest are fingers back on the trackpad; so is a pause, or a step the other way.
      const rate = size / Math.max(4, gap), back = dx * wp.dx + dy * wp.dy < 0;
      wp.faster = rate > wp.slowest * 1.6 + 0.06 ? wp.faster + 1 : 0;
      if (gap < 60 && !back && wp.faster < 2) { wp.slowest = Math.min(wp.slowest, rate); wp.t = now; wp.sizes = [size]; return; }
      wp.bounced = false;
      wp.gliding = false;
      wp.slowest = Infinity;
      wp.faster = 0;
    }
    const fresh = gap > 150;
    if (fresh) { wp.sizes = []; wp.trail = []; wp.gliding = false; }
    if (zm?.kind === 'coast') settleZoom();
    if (ax || ay) ax = ay = null;   // fingers on the trackpad catch a spring where it is
    clearTimeout(restTimer);
    wp.lifted = false;
    wp.t = now;
    wp.dx = dx;
    wp.dy = dy;
    wp.sizes.push(size);
    if (wp.sizes.length > 5) wp.sizes.shift();
    wp.trail.push({ t: now, x: dx, y: dy });
    while (wp.trail.length > 2 && now - wp.trail[0]!.t > 80) wp.trail.shift();
    // (the steps' speed over their last 60ms: what they moved after the first, over the time since it)
    const pts = wp.trail.filter((p) => now - p.t <= 60), span = Math.max(0.016, (now - pts[0]!.t) / 1000);
    wp.vx = pts.length > 1 ? pts.slice(1).reduce((a, p) => a + p.x, 0) / span : dx / 0.016;
    wp.vy = pts.length > 1 ? pts.slice(1).reduce((a, p) => a + p.y, 0) / span : dy / 0.016;
    const z = wp.sizes;
    const w4 = z.slice(-4);
    if (!wp.gliding && w4.length === 4 && w4.every((q, i) => i === 0 || q <= w4[i - 1]! + 1) && w4[3]! <= w4[0]! * 0.92) {
      wp.gliding = true;
      // a glide starting while already past an edge springs back, carried on first if it is moving outward
      const r = lims(), d = page(), b = reach(), ox = past(v.cx, r.x), oy = past(v.cy, r.y);
      // (in the stretch the view moves slower than the fingers: by the band's slope where it is)
      const slow = (o: number, bb: number) => BAND * (1 - Math.min(1, Math.abs(o) / bb)) ** 2;
      if (ox || oy) {
        paceStop();
        wp.bounced = true;
        wp.slowest = Infinity;
        wp.faster = 0;
        if (ox) ax = springAxis(ox > 0 ? r.x[1] : r.x[0], ox, Math.sign(wp.vx) === Math.sign(ox) ? wp.vx * slow(ox, b.x) : 0, d.x);
        if (oy) ay = springAxis(oy > 0 ? r.y[1] : r.y[0], oy, Math.sign(wp.vy) === Math.sign(oy) ? wp.vy * slow(oy, b.y) : 0, d.y);
        if (!ax && ox) v.cx -= ox;
        if (!ay && oy) v.cy -= oy;
        if (ax || ay) run(); else show();
        return;
      }
    } else if (wp.gliding && z.length >= 2 && size > z[z.length - 2]! * 2.5 + 2) {
      wp.gliding = false;   // growing again: fingers on the trackpad
    }
    paceStep(dx, dy, now);
    // fingers lifted with no glide: back within the edges once the last steps are drawn
    restTimer = window.setTimeout(() => { if (pace.frame) wp.lifted = true; else rest(); }, 120);
  };

  // (how fast the pinch was going over its last 60ms: a least-squares slope, in log zoom a second)
  const pinchSpeed = () => {
    const end = zg.samples[zg.samples.length - 1]!.t, pts = zg.samples.filter((p) => end - p.t <= 60);
    if (pts.length < 2) return 0;
    const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length, ml = pts.reduce((a, p) => a + p.l, 0) / pts.length;
    let num = 0, den = 0;
    for (const p of pts) { num += (p.t - mt) * (p.l - ml); den += (p.t - mt) ** 2; }
    return den ? (num / den) * 1000 : 0;
  };
  // Every frame while pinching: a step late means the fingers let go; a quick pinch then coasts on.
  const watchPinch = (now: number) => {
    watchFrame = 0;
    const last = zg.samples[zg.samples.length - 1];
    if (!last) return;
    const gap = now - last.t;
    if (gap >= clamp(zg.stepMs * 1.3, 10, 30)) {
      const speed = pinchSpeed(), [lo, hi] = zl(), l = Math.log(v.s);
      // (no coast on outward past a limit: there it would turn straight round into the spring back)
      const outward = (l >= hi && speed > 0) || (l <= lo && speed < 0);
      if (Math.abs(speed) >= 0.8 && !outward && !reduce.matches) {
        const v0 = clamp(speed, -4, 4);
        zg.samples = [];
        zm = { kind: 'coast', l0: unresist(Math.log(v.s), lo, hi), v0, tau: v0 > 0 ? COAST_IN : COAST_OUT, t0: now };
        run();
        return;
      }
    }
    // (the page is never told when the fingers lift. Let go while still moving, the last steps are 1px or more: 120ms
    // with none and it springs back. Held still, the steps fade to about 0.2px and one comes about every 250ms: past a
    // limit, a pinch that ended that way waits 350ms, so a hold isn't pulled back while the fingers are still down.)
    const [lo2, hi2] = zl(), l2 = Math.log(v.s), beyond = l2 > hi2 + 1e-4 || l2 < lo2 - 1e-4;
    if (gap >= (beyond && zg.size < 0.6 ? 350 : 120)) { zg.samples = []; settleZoom(); return; }
    watchFrame = requestAnimationFrame(watchPinch);
  };
  const zoomWheel = (k: number, x: number, y: number, pinch: boolean, now: number) => {
    auto = false;
    paceStop();
    zm = null;             // a new step catches a coast or spring where it is
    clearTimeout(restTimer);
    clearTimeout(zoomTimer);
    anchor = { x, y };
    const [lo, hi] = zl();
    const l = stepZoom(Math.log(v.s), k, lo, hi);
    setZoom(Math.exp(l));
    if (ax || ay) { ax = ay = null; }
    show();
    if (!pinch) { zoomTimer = window.setTimeout(settleZoom, 150); return; }
    if (now - zg.t < 60) zg.stepMs = zg.stepMs * 0.7 + (now - zg.t) * 0.3;
    zg.size = Math.abs(k) / 0.012;
    if (now - zg.t > 200) zg.samples = [];
    zg.t = now;
    zg.samples.push({ t: now, l: unresist(l, lo, hi) });
    if (zg.samples.length > 16) zg.samples.shift();
    if (!watchFrame) watchFrame = requestAnimationFrame(watchPinch);
  };

  const wheel = (e: WheelEvent) => {
    // the card and the bar over the map scroll as pages do; only the map itself pans and zooms
    if ((e.target as Element).closest('[data-still]') && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    cancelAnimationFrame(fitFrame);
    const now = performance.now(), unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.h : 1;
    if (e.ctrlKey || e.metaKey) {
      // (a trackpad pinch comes as the wheel with Ctrl held, in small steps; a mouse wheel with ⌘ in big ones)
      const r = stage.getBoundingClientRect(), pinch = e.ctrlKey && !e.metaKey;
      zoomWheel(-e.deltaY * unit * (pinch ? 0.012 : 0.0025), e.clientX - r.left, e.clientY - r.top, pinch, now);
    } else {
      panWheel((e.deltaX * unit) / v.s, (e.deltaY * unit) / v.s, Math.hypot(e.deltaX, e.deltaY), now);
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
    stopAll();
    paceStop();
    clearTimeout(restTimer);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, trail: [] };
  };
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) { drag.moved = true; stage.setPointerCapture(e.pointerId); stage.classList.add('is-dragging'); }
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
    const now = performance.now(), end = trail[trail.length - 1];
    let vx = 0, vy = 0;
    if (end && now - end.t < 60) {
      const from = trail.find((p) => end.t - p.t <= 80) ?? end, dt = (end.t - from.t) / 1000;
      if (dt > 0) { vx = (end.x - from.x) / dt; vy = (end.y - from.y) / dt; }
    }
    launch(vx, vy);
  };

  // ---- fit, keys, resizing
  const fit = (animate: boolean) => {
    auto = true;
    stopAll();
    const goal = { s: fitOf(), cx: bounds.x + bounds.w / 2, cy: bounds.y + bounds.h / 2 };
    if (!animate || reduce.matches) { Object.assign(v, goal); show(); return; }
    const from = { ...v }, t0 = performance.now();
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / 320), e = 1 - (1 - u) ** 3;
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
  // (+ and − zoom round the middle of the page, on the same spring as everything else)
  const zoomKey = (factor: number) => {
    auto = false;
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

  const ro = new ResizeObserver(() => {
    box.w = stage.clientWidth;
    box.h = stage.clientHeight;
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
    bound(b) { if (b.w > 0 && b.h > 0) bounds = b; },
    wasDrag: () => { const d = dragged; dragged = false; return d; },
    destroy() {
      stopAll();
      paceStop();
      cancelAnimationFrame(watchFrame);
      clearTimeout(restTimer);
      clearTimeout(zoomTimer);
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
