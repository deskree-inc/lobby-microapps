import type { Body, Mass } from './vehicle';

// Loose particles and debris: engine smoke and dust, explosion fire and sparks, and wreck pieces. Everything is in
// world space, in metres, under the same gravity, air and ground as the rocket: smoke slows and rises in air, and
// nothing is slowed in vacuum. Gravity points straight down; the ground is whatever World.surface reports.
// Wreckage from every attempt stays where it lands, up to WRECKS pieces, oldest dropped first.
// Particles live in preallocated typed arrays so nothing is allocated per frame, each drawn as a stamped soft dot;
// fewer are spawned when frames run long (quality).

// GAS: cold vented gas, white, gone in about a second. GRIT: surface dust kicked up, settling back.
// EMBER: a spark shed at speed in air; it relaxes toward the passing air's velocity at its own rate, so its path curves.
const SMOKE = 0, DUST = 1, FIRE = 2, SPARK = 3, GAS = 4, GRIT = 5, EMBER = 6;
// g: gravity in m/s², straight down. rho: air density. surface() fills `out` with a point's height above the ground
// and the outward normal there, and returns it.
export type Surf = { d: number; nx: number; ny: number };
export type World = { g: number; rho: number; surface(x: number, y: number, out: Surf): Surf };
const MAX = 2600;
// A wreck piece: outline as a Path2D and as corners about its centre, in metres; position, velocity, angle and spin
// (a, w: clockwise); heat; draw scale k; rad, the furthest corner from the centre; bounciness; time still and time in
// ground contact; opacity; and remaining burn time.
type Piece = { path: Path2D; pts: Float32Array; rad: number; x: number; y: number; vx: number; vy: number; a: number; w: number; hot: number; rest: boolean; settledFor: number; k: number; bounce: number; calm: number; contactTime: number; opacity: number; burns: boolean; fuel: number };
type Pt = [number, number];
const PIECES = 38;    // rough piece count per wreck; fewer for a smaller craft
const WRECK_BURN = 4.5;  // minimum burn time once a burning piece is grounded, simulation seconds
const WRECKS = 480;     // most pieces kept on the ground, about a dozen wrecks
// Clips a polygon to one side of a line through q; n points to the side kept.
function half(pts: Pt[], qx: number, qy: number, nx: number, ny: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], da = (a[0] - qx) * nx + (a[1] - qy) * ny, db = (b[0] - qx) * nx + (b[1] - qy) * ny;
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const areaOf = (pts: Pt[]) => { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
// Recursively cuts a shape across its longer side, near the middle and slightly askew, until no part is longer than
// size, so it looks torn rather than split into whole panels. vary: size spread (0: all about size; 0.5: from half to
// one and a half times size).
function shatter(pts: Pt[], size: number, out: Pt[][], vary = 0, depth = 0) {
  if (pts.length < 3) return;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0, long = Math.max(w, h);
  if (long <= size * (1 - vary + 2 * vary * Math.random()) || depth > 8) { if (areaOf(pts) > 0.06) out.push(pts); return; }
  const a = (w > h ? 0 : Math.PI / 2) + (Math.random() - 0.5), nx = Math.cos(a), ny = Math.sin(a), off = (Math.random() - 0.5) * long * 0.3, qx = (x0 + x1) / 2 + nx * off, qy = (y0 + y1) / 2 + ny * off;
  shatter(half(pts, qx, qy, nx, ny), size, out, vary, depth + 1); shatter(half(pts, qx, qy, -nx, -ny), size, out, vary, depth + 1);
}
export type Cam = { m11: number; m12: number; m21: number; m22: number; tx: number; ty: number; k: number; w: number; h: number; vx?: number; vy?: number };   // vx, vy: the camera's own world velocity

const dot = (stops: [number, string][]) => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, col] of stops) r.addColorStop(at, col);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return c;
};

export class Fx {
  private x = new Float32Array(MAX); private y = new Float32Array(MAX); private vx = new Float32Array(MAX); private vy = new Float32Array(MAX);
  private age = new Float32Array(MAX); private life = new Float32Array(MAX); private size = new Float32Array(MAX); private grow = new Float32Array(MAX);
  private kind = new Uint8Array(MAX); private n = 0;
  private wx = new Float32Array(MAX); private wy = new Float32Array(MAX);   // ember target: the air velocity it relaxes toward
  private sprite = [
    dot([[0, 'rgba(182,180,178,0.3)'], [0.45, 'rgba(160,158,158,0.2)'], [0.78, 'rgba(140,140,144,0.06)'], [1, 'rgba(120,120,128,0)']]),
    dot([[0, 'rgba(150,142,132,0.2)'], [0.5, 'rgba(128,120,112,0.09)'], [1, 'rgba(110,104,98,0)']]),
    dot([[0, 'rgba(255,250,224,1)'], [0.25, 'rgba(255,214,110,0.9)'], [0.6, 'rgba(238,110,40,0.42)'], [1, 'rgba(120,30,20,0)']]),
    dot([[0, 'rgba(255,244,214,1)'], [0.4, 'rgba(255,190,90,0.7)'], [1, 'rgba(255,120,40,0)']]),
    dot([[0, 'rgba(238,242,246,0.5)'], [0.45, 'rgba(226,232,238,0.24)'], [1, 'rgba(214,220,228,0)']]),
    dot([[0, 'rgba(168,150,128,0.42)'], [0.5, 'rgba(146,130,112,0.2)'], [1, 'rgba(124,110,96,0)']]),
  ];
  pieces: Piece[] = [];
  private surf: Surf = { d: 0, nx: 0, ny: 1 };
  rings: { x: number; y: number; t: number; size: number }[] = [];
  flash = 0; shake = 0;
  quality = 1;
  fluid = false;   // true when fire.ts draws fire and smoke, so none are spawned here
  // Darkness 0..1. In the dark a cold piece's outline shows only as much as lit() (0..1) lights its position.
  dark = 0; lit: (x: number, y: number) => number = () => 0;

  add(kind: number, x: number, y: number, vx: number, vy: number, life: number, size: number, grow: number) {
    if (this.n >= MAX) return;
    const i = this.n++;
    this.kind[i] = kind; this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.age[i] = 0; this.life[i] = life; this.size[i] = size; this.grow[i] = grow;
  }

  step(dt: number, w: World) {
    const { x, y, vx, vy, age, life, size, grow, kind } = this, S = this.surf, ux = 0, uy = 1, rho = w.rho, g = w.g;
    for (let i = this.n - 1; i >= 0; i--) {
      age[i] += dt;
      if (age[i] >= life[i]) {
        // Swap-remove: the last particle fills the gap.
        const j = --this.n;
        if (i !== j) { x[i] = x[j]; y[i] = y[j]; vx[i] = vx[j]; vy[i] = vy[j]; age[i] = age[j]; life[i] = life[j]; size[i] = size[j]; grow[i] = grow[j]; kind[i] = kind[j]; this.wx[i] = this.wx[j]; this.wy[i] = this.wy[j]; }
        continue;
      }
      const k = kind[i];
      if (k === SPARK) { vx[i] -= ux * g * dt; vy[i] -= uy * g * dt; const d = Math.exp(-rho * 0.5 * dt); vx[i] *= d; vy[i] *= d; }
      // Ember: relaxes toward the air velocity at a rate of grow per second, and falls.
      else if (k === EMBER) { const q = 1 - Math.exp(-grow[i] * dt); vx[i] += (this.wx[i] - vx[i]) * q - ux * g * dt; vy[i] += (this.wy[i] - vy[i]) * q - uy * g * dt; }
      // Vented gas is cold, so slightly heavier than air and stopped quickly by it; nothing stops it in vacuum. Grit
      // is fine dust held up by the air for a while, falling back as it slows.
      else if (k === GAS) { const d = Math.exp(-(0.3 + rho * 3.2) * dt); vx[i] = vx[i] * d - ux * g * 0.05 * rho * dt; vy[i] = vy[i] * d - uy * g * 0.05 * rho * dt; }
      else if (k === GRIT) { const d = Math.exp(-(0.6 + rho * 1.6) * dt); vx[i] = vx[i] * d - ux * g * 0.12 * dt; vy[i] = vy[i] * d - uy * g * 0.12 * dt; }
      else if (k === FIRE) { const d = Math.exp(-(1.2 + rho * 2.5) * dt); vx[i] = vx[i] * d + ux * rho * 7 * dt; vy[i] = vy[i] * d + uy * rho * 7 * dt; }
      else { const d = Math.exp(-(0.25 + rho * 1.3) * dt); vx[i] = vx[i] * d + ux * (rho * 1.3 - (1 - Math.min(1, rho)) * g * 0.4) * dt; vy[i] = vy[i] * d + uy * (rho * 1.3 - (1 - Math.min(1, rho)) * g * 0.4) * dt; }
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; if (k !== EMBER) size[i] += grow[i] * dt;
      if (w.surface(x[i], y[i], S).d < size[i] * 0.3) {
        // Ground contact: slide along it, not through it.
        const vn = vx[i] * S.nx + vy[i] * S.ny, lift = size[i] * 0.3 - S.d;
        x[i] += S.nx * lift; y[i] += S.ny * lift;
        if (vn < 0) { const b = k === SPARK || k === EMBER ? 1.35 : 1; vx[i] -= S.nx * vn * b; vy[i] -= S.ny * vn * b; }
      }
    }
    for (let index = this.pieces.length - 1; index >= 0; index--) {
      const d = this.pieces[index];
      if (d.burns) d.fuel = Math.max(0, d.fuel - dt);
      d.hot = Math.max(d.burns ? Math.min(0.6, d.fuel * 0.3) : 0, d.hot - dt * 0.25);
      if (d.rest) d.settledFor += dt;
      else {
        const n = dt > 1 / 90 ? 2 : 1;
        for (let i = 0; i < n && !d.rest; i++) this.fall(d, w, dt / n);
      }
      if (!this.fluid && d.hot > 0.3 && Math.random() < 18 * dt * this.quality * d.opacity) {
        this.add(FIRE, d.x, d.y, d.vx * 0.3, d.vy * 0.3, 0.3 + Math.random() * 0.3, 1.2 * d.k, 2 * d.k);
        if (d.rest && Math.random() < 0.35) this.add(SMOKE, d.x, d.y, 0, 4 * d.k, 2, d.k, 1.5 * d.k);
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { this.rings[i].t += dt; if (this.rings[i].t > 0.9) this.rings.splice(i, 1); }
    this.flash *= Math.exp(-dt * 7); this.shake *= Math.exp(-dt * 4.5);
  }

  // Advances a wreck piece by h seconds. Gravity is multiplied by the draw scale so oversized pieces still appear to
  // fall at the right rate; air barely slows them. At the ground a piece is a rigid body: its lowest corner takes the
  // hit, so nothing sinks, and the impulse there bounces it (less than it came down), applies friction and spins it,
  // so it tumbles, lands on an edge, rocks and lies flat. Still on two corners for 0.25 s, it comes to rest.
  private fall(d: Piece, w: World, h: number) {
    const S = this.surf, g = w.g * d.k, drag = Math.exp(-w.rho * 0.04 * h);
    d.vx *= drag; d.vy = (d.vy - g * h) * drag; d.x += d.vx * h; d.y += d.vy * h; d.a += d.w * h;
    if (w.surface(d.x, d.y, S).d > d.rad * d.k + 3) { d.calm = 0; return; }
    const c = Math.cos(d.a), s = Math.sin(d.a), pts = d.pts, k = d.k;
    // Find the corner deepest into the ground and the surface normal there.
    let low = Infinity, lx = 0, ly = 0, down = 0, ux = 0, uy = 1;
    for (let j = 0; j < pts.length; j += 2) {
      const ox = (pts[j] * c + pts[j + 1] * s) * k, oy = (-pts[j] * s + pts[j + 1] * c) * k, up = w.surface(d.x + ox, d.y + oy, S).d;
      if (up < 0.15 * k && S.ny > 0.2) down++;
      if (up < low) { low = up; lx = ox; ly = oy; ux = S.nx; uy = S.ny; }
    }
    if (low < 0) {
      if (uy > 0.2) d.contactTime += h;
      d.x -= ux * low; d.y -= uy * low;
      // Velocity of that corner, including spin.
      const cvx = d.vx + d.w * ly, cvy = d.vy - d.w * lx, vn = cvx * ux + cvy * uy;
      if (vn < 0) {
        const I = 0.3 * d.rad * d.rad * k * k, rn = lx * uy - ly * ux, j = (-(1 + (vn < -2.5 * k ? d.bounce : 0)) * vn) / (1 + (rn * rn) / I);
        const tx = uy, ty = -ux, rt = lx * ty - ly * tx, jt = Math.max(-0.55 * j, Math.min(0.55 * j, -(cvx * tx + cvy * ty) / (1 + (rt * rt) / I))), Jx = ux * j + tx * jt, Jy = uy * j + ty * jt;
        d.vx += Jx; d.vy += Jy; d.w = (d.w - (lx * Jy - ly * Jx) / I) * 0.985;
        // A hard hit on a hot piece throws sparks.
        if (j > 14 * k && d.hot > 0.15) for (let i = 0; i < 2; i++) this.add(SPARK, d.x + lx, d.y + ly, d.vx * 0.4 + tx * (Math.random() - 0.5) * 26 * k + ux * Math.random() * 14 * k, d.vy * 0.4 + ty * (Math.random() - 0.5) * 26 * k + uy * Math.random() * 14 * k, 0.25 + Math.random() * 0.4, 0.8 * k, 0);
      }
      // On two corners, ground friction bleeds off the remaining motion, or it would rock forever. On one corner it's
      // left alone, since it still has to topple.
      if (down >= 2) { const ease = Math.exp(-h * 3.5); d.vx *= ease; d.vy *= ease; d.w *= Math.exp(-h * 5); }
    }
    d.calm = Math.hypot(d.vx, d.vy) < 1.5 * k && Math.abs(d.w) < 1.2 && down >= 2 ? d.calm + h : 0;
    // End persistent rocking only during ground contact, regardless of time spent in flight.
    if (d.calm > 0.25 || (low < 0 && uy > 0.2 && d.contactTime > 14)) {
      d.rest = true;
      d.vx = d.vy = d.w = 0;
      // Cracked burning pieces expose more material at rest, even after a long fall. Once only: a piece that falls
      // again into a later crater doesn't relight.
      if (d.burns && d.settledFor === 0) d.fuel = Math.max(d.fuel, WRECK_BURN);
    }
  }

  // Vents gas at (x, y) in direction (dx, dy) from a body moving at (vx, vy). In air it's a jet that slows and spreads
  // within a second or so; in vacuum it bursts out wide and fast and thins away.
  vent(x: number, y: number, dx: number, dy: number, vx: number, vy: number, rho: number, n: number, speed: number, size: number) {
    const air = Math.min(1, rho / 0.6), spread = 0.3 + 0.7 * (1 - air), rnd = Math.random;
    for (let i = 0; i < n * this.quality + rnd() - 0.5; i++) {
      const a = (rnd() - 0.5) * 2 * spread, c = Math.cos(a), s = Math.sin(a), sp = speed * (0.45 + rnd() * 0.8) * (1 + 1.5 * (1 - air));
      this.add(GAS, x, y, vx + (dx * c - dy * s) * sp, vy + (dx * s + dy * c) * sp, (0.7 + rnd() * 0.9) * (0.6 + 0.4 * air), size * (0.6 + rnd() * 0.5), size * (1.2 + rnd()) * (1 + 3 * (1 - air)));
    }
  }

  // An explosion: fireball, far-flung sparks, lingering smoke, an expanding pressure ring, and the body in pieces.
  // Three large pieces (up to 9, 7 and 5 m) land near the blast; the rest are torn small (1 to 5 m) and thrown
  // sideways as much as up, one in five clean out of view. All spin and glow until they cool; about a third burn, in
  // flight and where they land. big: draw-scale multiplier matching the oversized craft. aloft: far from the ground,
  // so no dust.
  explode(at: { x: number; y: number; vx: number; vy: number; a: number }, body: Body | null, mass: Mass | null, ux: number, uy: number, scale: number, big = 1, aloft = false) {
    const q = this.quality, rnd = Math.random, B = scale * big, soft = !this.fluid;
    if (soft) for (let i = 0; i < 150 * q * scale; i++) {
      const a = rnd() * Math.PI * 2, sp = Math.pow(rnd(), 0.7) * 62 * B;
      this.add(FIRE, at.x + (rnd() - 0.5) * 8 * big, at.y + (rnd() - 0.5) * 8 * big, Math.cos(a) * sp + ux * 14 * big, Math.sin(a) * sp + uy * 14 * big, 0.45 + rnd() * 1.1, (2.5 + rnd() * 4.5) * B, 7 * B);
    }
    for (let i = 0; i < 110 * q * scale; i++) {
      const a = rnd() * Math.PI * 2, sp = (30 + rnd() * 120) * B;
      this.add(SPARK, at.x, at.y, Math.cos(a) * sp + ux * 40 * big, Math.sin(a) * sp + uy * 40 * big, 0.7 + rnd() * 1.6, (0.9 + rnd() * 0.9) * big, 0);
    }
    if (soft) for (let i = 0; i < 70 * q * scale; i++) {
      const a = rnd() * Math.PI * 2, sp = rnd() * 26 * B;
      this.add(SMOKE, at.x + (rnd() - 0.5) * 10 * big, at.y + (rnd() - 0.5) * 10 * big, Math.cos(a) * sp + ux * 9 * big, Math.sin(a) * sp + uy * 9 * big, 1.6 + rnd() * 2.4, (3 + rnd() * 5) * B, 4 * B);
    }
    if (soft && !aloft) for (let i = 0; i < 90 * q * scale; i++) { const dir = rnd() < 0.5 ? -1 : 1, sp = 10 + rnd() * 70; this.add(DUST, at.x, at.y, -uy * dir * sp + ux * rnd() * 12, ux * dir * sp + uy * rnd() * 12, 1.5 + rnd() * 2.5, 3 + rnd() * 4, 7); }
    if (soft) this.rings.push({ x: at.x, y: at.y, t: 0, size: 190 * B });   // pressure ring; when fire.ts runs, its simulation draws the front instead
    this.flash = Math.max(this.flash, 0.85 * Math.min(1, scale)); this.shake = Math.max(this.shake, 16 * scale);
    if (!body || !mass) return;
    const c = Math.cos(at.a), n = Math.sin(at.a), all = body.polys.reduce((sum, q) => sum + q.area, 0), most = Math.max(14, Math.min(PIECES, Math.round(all / 14))), room = most;
    // Drop the oldest pieces, which are first in the list.
    if (this.pieces.length + room > WRECKS) this.pieces.splice(0, this.pieces.length + room - WRECKS);
    // Cut into chunks no longer than 9 m. The largest is the first big piece; the next two are cut to 7 and 5 m and
    // the largest part of each becomes the second and third. Everything else is torn small with varied sizes. If there
    // are too many, random extras are dropped, never the big three.
    const chunks: Pt[][] = [], bits: Pt[][] = [], rest: Pt[][] = [];
    for (const poly of body.polys) shatter(poly.pts, 9, chunks);
    chunks.sort((p, q) => areaOf(q) - areaOf(p));
    chunks.forEach((chunk, i) => {
      if (i === 0) bits.push(chunk);
      else if (i < 3) { const parts: Pt[][] = []; shatter(chunk, i === 1 ? 7 : 5, parts); parts.sort((p, q) => areaOf(q) - areaOf(p)); if (parts.length) bits.push(parts[0]); for (const p of parts.slice(1)) shatter(p, 1.8 + 3 * rnd(), rest, 0.4); }
      else shatter(chunk, 1.8 + 3 * rnd() ** 1.5, rest, 0.4);
    });
    const chiefs = bits.length;
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
    bits.push(...rest.slice(0, Math.max(0, room - chiefs)));
    let burning = 0;
    for (let at0 = 0; at0 < bits.length; at0++) {
      const bit = bits[at0];
      let mx = 0, my = 0, rad = 0;
      for (const [px, py] of bit) { mx += px / bit.length; my += py / bit.length; }
      const path = new Path2D(), pts = new Float32Array(bit.length * 2);
      bit.forEach(([px, py], i) => { pts[i * 2] = px - mx; pts[i * 2 + 1] = py - my; rad = Math.max(rad, Math.hypot(px - mx, py - my)); if (i) path.lineTo(px - mx, py - my); else path.moveTo(px - mx, py - my); });
      path.closePath();
      // Launch velocity; rad is the distance from centre to furthest corner.
      // Aloft: straight out from the body's centre, within half a radian: a 2 m piece at 50 to 130 m/s, a 6 m one at
      // 18 to 48, the big ones at 8 to 20.
      // On the ground: along it, mostly to the side the piece was on, as much as up or more. The big three go 3 to
      // 12 m/s out and land beside the site. One in five small pieces is blown clean away (55 to 150 m/s, out of view
      // within a second); the rest go 2 to 18 m/s, smaller ones faster, scattering across the view (60 m to its edge)
      // and a little past it. Apart from the blown-away ones, none is thrown up harder than lands within three seconds.
      const bx = mx - mass.cx, by = my - mass.cy, wx = bx * c + by * n, wy = -bx * n + by * c, away = Math.hypot(wx, wy) || 1;
      let pvx: number, pvy: number;
      if (aloft) { const turn = (rnd() - 0.5) * 1.1, tc = Math.cos(turn), ts = Math.sin(turn), sp = (18 + rnd() * 30) * Math.pow(3 / Math.max(0.8, rad), 0.9) * big; pvx = ((wx / away) * tc - (wy / away) * ts) * sp; pvy = ((wx / away) * ts + (wy / away) * tc) * sp; }
      else {
        const side = (wx * uy - wy * ux) / away + (rnd() - 0.5) * 1.3 < 0 ? -1 : 1, chief = at0 < chiefs, blown = !chief && rnd() < 0.2;
        const out = side * (chief ? 3 + rnd() * 9 : blown ? 55 + rnd() * 95 : (2 + rnd() * 12) * Math.max(0.7, Math.min(1.3, Math.pow(2.2 / rad, 0.4)))) * big, lift = (chief ? 4 + rnd() * 5 : blown ? 8 + rnd() * 20 : 5 + rnd() * 9) * big;
        pvx = uy * out + ux * lift; pvy = -ux * out + uy * lift;
      }
      this.pieces.push({ path, pts, rad, x: at.x + wx * big, y: at.y + wy * big, vx: at.vx * 0.2 + pvx, vy: at.vy * 0.2 + pvy, a: at.a, w: ((rnd() - 0.5) * 14) / Math.max(0.7, rad / 1.5), hot: 0.7 + rnd() * 0.5, rest: false, settledFor: 0, k: big, bounce: 0.25 + rnd() * 0.22, calm: 0, contactTime: 0, opacity: 1, burns: (at0 === 0 || rnd() < 0.34) && ++burning <= 14, fuel: 5 + rnd() * 9 });
    }
  }

  // Draws to the screen, with the context at one unit per CSS pixel; the pass behind the rocket comes first. Smoke,
  // dust and fire are soft, numerous and overlapping: drawn directly at retina size that's tens of millions of pixels
  // a frame. So they go to a layer at LOW scale, composited over the view once, which soft particles survive
  // unharmed. Sparks are small and sharp, so they're drawn directly.
  private layer = document.createElement('canvas'); private lg = this.layer.getContext('2d')!;
  // The ground changed (a crater at x, r metres across), so pieces resting on it fall again. Only those: waking every
  // piece on the course made each of them rock, and relit the burning ones, on every crash anywhere.
  wake(x: number, r: number) { for (const d of this.pieces) if (d.rest && Math.abs(d.x - x) <= r + d.rad * d.k + 2) { d.rest = false; d.calm = 0; d.contactTime = 0; } }

  draw(g: CanvasRenderingContext2D, cam: Cam, front: boolean) {
    const { x, y, vx, vy, age, life, size, grow, kind, sprite, layer, lg } = this, LOW = 0.3, lw = Math.max(1, Math.ceil(cam.w * LOW)), lh = Math.max(1, Math.ceil(cam.h * LOW));
    if (layer.width !== lw || layer.height !== lh) { layer.width = lw; layer.height = lh; }
    lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1; lg.clearRect(0, 0, lw, lh);
    lg.globalCompositeOperation = g.globalCompositeOperation = front ? 'lighter' : 'source-over';
    let soft = false;
    for (let i = 0; i < this.n; i++) {
      const k = kind[i];
      const hard = k === SPARK || k === EMBER;
      if ((k === FIRE || hard) !== front) continue;
      const sx = cam.m11 * x[i] + cam.m12 * y[i] + cam.tx, sy = cam.m21 * x[i] + cam.m22 * y[i] + cam.ty, r = Math.max(hard ? 1 : 1.5, size[i] * cam.k * 1.6);
      if (sx < -r || sy < -r || sx > cam.w + r || sy > cam.h + r) continue;
      const a = age[i] / life[i];
      if (hard && this.fluid) {
        // With fire.ts drawing sharp fire, a soft dot looks out of place, so draw a short streak along the velocity
        // relative to the moving camera. An ember's streak is the curved path it just travelled.
        const rx = vx[i] - (cam.vx ?? 0), ry = vy[i] - (cam.vy ?? 0), T = k === EMBER ? 0.05 : 0.035;
        let tx = (cam.m11 * rx + cam.m12 * ry) * T, ty = (cam.m21 * rx + cam.m22 * ry) * T;
        const len = Math.hypot(tx, ty), up = len < 2 ? 2 / (len || 1) : 1;
        if (len < 2) { tx = len ? tx * up : 2; ty *= up; }
        let bx = 0, by = 0;
        if (k === EMBER) { const ax = (this.wx[i] - vx[i]) * grow[i] * T * T * 0.5 * up, ay = (this.wy[i] - vy[i]) * grow[i] * T * T * 0.5 * up; bx = cam.m11 * ax + cam.m12 * ay; by = cam.m21 * ax + cam.m22 * ay; }
        g.globalAlpha = (1 - a) * (1 - a * a); g.strokeStyle = a < 0.3 ? '#fff4d6' : a < 0.65 ? '#ffb85a' : '#ff8a3a'; g.lineWidth = Math.max(k === EMBER ? 1.3 : 1, Math.min(2.4, r * 0.4)); g.lineCap = 'round';
        g.beginPath(); g.moveTo(sx, sy);
        if (k === EMBER) g.quadraticCurveTo(sx - tx / 2, sy - ty / 2, sx - tx + bx, sy - ty + by); else g.lineTo(sx - tx, sy - ty);
        g.stroke();
        continue;
      }
      if (hard) { g.globalAlpha = 1 - a; g.drawImage(sprite[SPARK], sx - r, sy - r, r * 2, r * 2); continue; }
      const q = Math.max(1, r * LOW);
      lg.globalAlpha = k === FIRE ? (1 - a) * (1 - a) : k === GAS ? Math.min(1, a * 20) * (1 - a) ** 1.6 : Math.min(1, a * 8) * (1 - a) * 0.9;
      lg.drawImage(sprite[k], sx * LOW - q, sy * LOW - q, q * 2, q * 2);
      soft = true;
    }
    g.globalAlpha = 1; g.lineCap = 'butt';
    if (soft) { g.imageSmoothingEnabled = true; g.drawImage(layer, 0, 0, lw, lh, 0, 0, lw / LOW, lh / LOW); }
    g.globalAlpha = 1;
    if (!front) return;
    g.globalCompositeOperation = 'source-over';
    for (const d of this.pieces) {
      const sx = cam.m11 * d.x + cam.m12 * d.y + cam.tx, sy = cam.m21 * d.x + cam.m22 * d.y + cam.ty;
      if (sx < -80 || sy < -80 || sx > cam.w + 80 || sy > cam.h + 80) continue;
      const s = Math.max(cam.k * d.k, 0.5);   // at least half a pixel per metre, so a piece stays visible
      g.save();
      g.transform((cam.m11 / cam.k) * s, (cam.m21 / cam.k) * s, (cam.m12 / cam.k) * s, (cam.m22 / cam.k) * s, sx, sy);
      g.rotate(-d.a);
      g.lineWidth = 1 / s; g.fillStyle = '#0b0b0b';
      // Hot pieces glow orange; cold ones are a quiet grey, dimmer than the rockets' own lines.
      const h = Math.min(1, d.hot);
      g.strokeStyle = `rgb(${Math.round(120 + 135 * h)},${Math.round(128 + 13 * h)},${Math.round(131 - 76 * h)})`;
      // In the dark a piece shows while it glows; once cold, only where sonar or engine light reaches, so wrecks reveal
      // no more of the ground than the ground itself does.
      const seen = this.dark > 0 ? 1 - this.dark * (1 - Math.max(Math.min(1, d.hot / 0.25), this.lit(d.x, d.y))) : 1;
      g.globalAlpha = d.opacity; g.fill(d.path); g.globalAlpha = (0.55 + 0.3 * h) * d.opacity * seen; if (g.globalAlpha > 0.004) g.stroke(d.path);
      g.restore();
    }
    g.globalAlpha = 1;
    for (const ring of this.rings) {
      const sx = cam.m11 * ring.x + cam.m12 * ring.y + cam.tx, sy = cam.m21 * ring.x + cam.m22 * ring.y + cam.ty, t = ring.t / 0.9, r = Math.max(2, ring.size * (1 - (1 - t) ** 3) * cam.k);
      g.globalAlpha = (1 - t) * 0.7; g.strokeStyle = '#fff1d0'; g.lineWidth = 1 + 3 * (1 - t);
      g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.stroke();
    }
    g.globalAlpha = 1;
  }
}
