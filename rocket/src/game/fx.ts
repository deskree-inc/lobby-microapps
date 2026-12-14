import type { Body, Mass } from './vehicle';

// Everything loose in the air: smoke and dust blown out by an engine, the fire and sparks of an explosion, the pieces
// of what blew up. All of it lives in the world, in metres, and is moved by the same things the rocket is: the
// pull, the air (smoke stops in it and rises; in a vacuum nothing is slowed), the ground.
// (Mission Control's, flight/fx.ts there, but for the ground: there a round planet, here whatever the game says is
// under a point, the hills or the pad, and which way is out of it. The pull is straight down, and the wreckage
// stays where it comes down, every attempt's, the oldest let go past WRECKS pieces.)
// Specks are kept in fixed arrays made once (no objects made or thrown away as it runs), each drawn as one stamped
// soft dot; when frames run long, fewer are made (quality).

// (GAS: cold gas let out of a vent, white, gone in a second; GRIT: a planet's dust kicked up off the ground, settling back)
// (EMBER: a spark torn off something going fast through air: slowed toward the air going by, at its own rate, so it
// turns from the way it was thrown to the way the air takes it, and curves as it goes)
const SMOKE = 0, DUST = 1, FIRE = 2, SPARK = 3, GAS = 4, GRIT = 5, EMBER = 6;
// The ground and the air all of it is in: the pull, m/s², straight down; how thick the air is; and how far a point
// is above whatever's under it, and which way is out of that (surface: filled in and given back)
export type Surf = { d: number; nx: number; ny: number };
export type World = { g: number; rho: number; surface(x: number, y: number, out: Surf): Surf };
const MAX = 2600;
// A piece of a wreck: its outline (as a path to draw, and its corners, about its own middle, in metres); where it
// is, how it's going, which way up and how fast it's turning (a, w: clockwise); how hot; how big it's drawn (k: how
// many times its size); how far any corner is from its middle; how much it bounces; how long it's been lying
// still and in contact with the ground; how visible it is; and how much longer it can burn.
type Piece = { path: Path2D; pts: Float32Array; rad: number; x: number; y: number; vx: number; vy: number; a: number; w: number; hot: number; rest: boolean; settledFor: number; k: number; bounce: number; calm: number; contactTime: number; opacity: number; burns: boolean; fuel: number };
type Pt = [number, number];
const PIECES = 38;    // about how many pieces one wreck is in (a rocket's; less of it, fewer)
const WRECK_BURN = 4.5;  // how long a burning piece on the ground burns at least, simulation seconds
const WRECKS = 480;     // pieces kept on the ground at most: about a dozen wrecks
// the part of a shape on one side of a line (through q; n points to the side that's kept)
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
// A shape broken up: cut across its longer side, near its middle and a little askew, and each part again, till
// none is longer than size (a rocket doesn't come apart into its own panels, whole: it's torn). vary: how unlike
// each other they're left (0: all about size; 0.5: from half of it to half as much again)
function shatter(pts: Pt[], size: number, out: Pt[][], vary = 0, depth = 0) {
  if (pts.length < 3) return;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0, long = Math.max(w, h);
  if (long <= size * (1 - vary + 2 * vary * Math.random()) || depth > 8) { if (areaOf(pts) > 0.06) out.push(pts); return; }
  const a = (w > h ? 0 : Math.PI / 2) + (Math.random() - 0.5), nx = Math.cos(a), ny = Math.sin(a), off = (Math.random() - 0.5) * long * 0.3, qx = (x0 + x1) / 2 + nx * off, qy = (y0 + y1) / 2 + ny * off;
  shatter(half(pts, qx, qy, nx, ny), size, out, vary, depth + 1); shatter(half(pts, qx, qy, -nx, -ny), size, out, vary, depth + 1);
}
export type Cam = { m11: number; m12: number; m21: number; m22: number; tx: number; ty: number; k: number; w: number; h: number; vx?: number; vy?: number };   // (vx, vy: how the view itself is going, in the world)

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
  private wx = new Float32Array(MAX); private wy = new Float32Array(MAX);   // (an ember's: the air's going, that it's slowed toward)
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
  fluid = false;   // (fire and smoke are fire.ts's: none made here)
  // (in the dark, 0 to 1, a cold piece's outline is seen only so far as something lights it where it lies: 0 to 1)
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
        // (the last one takes its place: no gap, nothing moved but one)
        const j = --this.n;
        if (i !== j) { x[i] = x[j]; y[i] = y[j]; vx[i] = vx[j]; vy[i] = vy[j]; age[i] = age[j]; life[i] = life[j]; size[i] = size[j]; grow[i] = grow[j]; kind[i] = kind[j]; this.wx[i] = this.wx[j]; this.wy[i] = this.wy[j]; }
        continue;
      }
      const k = kind[i];
      if (k === SPARK) { vx[i] -= ux * g * dt; vy[i] -= uy * g * dt; const d = Math.exp(-rho * 0.5 * dt); vx[i] *= d; vy[i] *= d; }
      // (an ember: brought toward the air's going, by so much a second (its grow), and falling)
      else if (k === EMBER) { const q = 1 - Math.exp(-grow[i] * dt); vx[i] += (this.wx[i] - vx[i]) * q - ux * g * dt; vy[i] += (this.wy[i] - vy[i]) * q - uy * g * dt; }
      // (vented gas: cold, so a little heavier than the air, and stopped by it fast; in a vacuum nothing stops it. Grit:
      // fine dust, held up by the air a while, falling back as it slows)
      else if (k === GAS) { const d = Math.exp(-(0.3 + rho * 3.2) * dt); vx[i] = vx[i] * d - ux * g * 0.05 * rho * dt; vy[i] = vy[i] * d - uy * g * 0.05 * rho * dt; }
      else if (k === GRIT) { const d = Math.exp(-(0.6 + rho * 1.6) * dt); vx[i] = vx[i] * d - ux * g * 0.12 * dt; vy[i] = vy[i] * d - uy * g * 0.12 * dt; }
      else if (k === FIRE) { const d = Math.exp(-(1.2 + rho * 2.5) * dt); vx[i] = vx[i] * d + ux * rho * 7 * dt; vy[i] = vy[i] * d + uy * rho * 7 * dt; }
      else { const d = Math.exp(-(0.25 + rho * 1.3) * dt); vx[i] = vx[i] * d + ux * (rho * 1.3 - (1 - Math.min(1, rho)) * g * 0.4) * dt; vy[i] = vy[i] * d + uy * (rho * 1.3 - (1 - Math.min(1, rho)) * g * 0.4) * dt; }
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; if (k !== EMBER) size[i] += grow[i] * dt;
      if (w.surface(x[i], y[i], S).d < size[i] * 0.3) {
        // (the ground: along it, not through it)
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

  // A piece of a wreck, gone on by h seconds. Every piece falls the same: the pull, whatever
  // its size (times how much bigger than life it's drawn, so it looks the same pull), and the air hardly slows
  // any of them. At the ground it's a body, not a point: whichever of its corners is lowest is what strikes, so
  // none of it goes under; it's knocked back up off that corner (less than it came down), dragged by the ground
  // there, and turned by both, so it tumbles, comes down on an edge, rocks and lies flat. Lying still on two
  // corners for a quarter of a second, it's left where it is.
  private fall(d: Piece, w: World, h: number) {
    const S = this.surf, g = w.g * d.k, drag = Math.exp(-w.rho * 0.04 * h);
    d.vx *= drag; d.vy = (d.vy - g * h) * drag; d.x += d.vx * h; d.y += d.vy * h; d.a += d.w * h;
    if (w.surface(d.x, d.y, S).d > d.rad * d.k + 3) { d.calm = 0; return; }
    const c = Math.cos(d.a), s = Math.sin(d.a), pts = d.pts, k = d.k;
    // (whichever corner is furthest into what's under it, and which way is out of that there)
    let low = Infinity, lx = 0, ly = 0, down = 0, ux = 0, uy = 1;
    for (let j = 0; j < pts.length; j += 2) {
      const ox = (pts[j] * c + pts[j + 1] * s) * k, oy = (-pts[j] * s + pts[j + 1] * c) * k, up = w.surface(d.x + ox, d.y + oy, S).d;
      if (up < 0.15 * k && S.ny > 0.2) down++;
      if (up < low) { low = up; lx = ox; ly = oy; ux = S.nx; uy = S.ny; }
    }
    if (low < 0) {
      if (uy > 0.2) d.contactTime += h;
      d.x -= ux * low; d.y -= uy * low;
      // (that corner's own speed: the piece's, and its turning's)
      const cvx = d.vx + d.w * ly, cvy = d.vy - d.w * lx, vn = cvx * ux + cvy * uy;
      if (vn < 0) {
        const I = 0.3 * d.rad * d.rad * k * k, rn = lx * uy - ly * ux, j = (-(1 + (vn < -2.5 * k ? d.bounce : 0)) * vn) / (1 + (rn * rn) / I);
        const tx = uy, ty = -ux, rt = lx * ty - ly * tx, jt = Math.max(-0.55 * j, Math.min(0.55 * j, -(cvx * tx + cvy * ty) / (1 + (rt * rt) / I))), Jx = ux * j + tx * jt, Jy = uy * j + ty * jt;
        d.vx += Jx; d.vy += Jy; d.w = (d.w - (lx * Jy - ly * Jx) / I) * 0.985;
        // (struck hard: sparks off it)
        if (j > 14 * k && d.hot > 0.15) for (let i = 0; i < 2; i++) this.add(SPARK, d.x + lx, d.y + ly, d.vx * 0.4 + tx * (Math.random() - 0.5) * 26 * k + ux * Math.random() * 14 * k, d.vy * 0.4 + ty * (Math.random() - 0.5) * 26 * k + uy * Math.random() * 14 * k, 0.25 + Math.random() * 0.4, 0.8 * k, 0);
      }
      // (down on two corners, the ground takes the last of its going and its turning out of it: or it rocks from one
      // to the other for ever. On one corner it's left alone: it has still to fall over)
      if (down >= 2) { const ease = Math.exp(-h * 3.5); d.vx *= ease; d.vy *= ease; d.w *= Math.exp(-h * 5); }
    }
    d.calm = Math.hypot(d.vx, d.vy) < 1.5 * k && Math.abs(d.w) < 1.2 && down >= 2 ? d.calm + h : 0;
    // End persistent rocking only during ground contact, regardless of time spent in flight.
    if (d.calm > 0.25 || (low < 0 && uy > 0.2 && d.contactTime > 14)) {
      d.rest = true;
      d.vx = d.vy = d.w = 0;
      // Cracked burning pieces expose more material at rest, even after a long fall.
      if (d.burns) d.fuel = Math.max(d.fuel, WRECK_BURN);
    }
  }

  // gas let out of a vent at (x, y), the way (dx, dy) points, from something going (vx, vy): in air a jet that slows
  // and spreads in a second or so; in a vacuum it bursts out wide and fast and thins to nothing
  vent(x: number, y: number, dx: number, dy: number, vx: number, vy: number, rho: number, n: number, speed: number, size: number) {
    const air = Math.min(1, rho / 0.6), spread = 0.3 + 0.7 * (1 - air), rnd = Math.random;
    for (let i = 0; i < n * this.quality + rnd() - 0.5; i++) {
      const a = (rnd() - 0.5) * 2 * spread, c = Math.cos(a), s = Math.sin(a), sp = speed * (0.45 + rnd() * 0.8) * (1 + 1.5 * (1 - air));
      this.add(GAS, x, y, vx + (dx * c - dy * s) * sp, vy + (dx * s + dy * c) * sp, (0.7 + rnd() * 0.9) * (0.6 + 0.4 * air), size * (0.6 + rnd() * 0.5), size * (1.2 + rnd()) * (1 + 3 * (1 - air)));
    }
  }

  // Something blown up: a ball of fire, sparks thrown far, smoke that stays, a ring of pressure going out, and what
  // it was made of, in pieces: three bigger than the rest and each a size of its own (9 m, 7 and 5), that come down
  // near where it was; the rest torn small, no two alike (1 to 5 m), thrown out sideways as much as up, one in
  // five of them clean out of sight. All spinning, glowing till they cool; a third burn, as they fly and on where they land.
  // big: how many times its true size it's all drawn (what blew up was drawn that much bigger); aloft: nowhere near
  // the ground, so no dust thrown along it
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
    if (soft) this.rings.push({ x: at.x, y: at.y, t: 0, size: 190 * B });   // (a ring going out: but where the fire's worked out, its front is, and is drawn there)
    this.flash = Math.max(this.flash, 0.85 * Math.min(1, scale)); this.shake = Math.max(this.shake, 16 * scale);
    if (!body || !mass) return;
    const c = Math.cos(at.a), n = Math.sin(at.a), all = body.polys.reduce((sum, q) => sum + q.area, 0), most = Math.max(14, Math.min(PIECES, Math.round(all / 14))), room = most;
    // (the oldest let go for the new: they're first in the list)
    if (this.pieces.length + room > WRECKS) this.pieces.splice(0, this.pieces.length + room - WRECKS);
    // First into chunks, none longer than 9 m. The biggest of those is the big piece; the next two are cut down to 7
    // and to 5, and the biggest part of each is the second and the third. All that's left is torn small, each chunk
    // to a size of its own and its pieces unlike each other. Too many: some are left out, any but the three.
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
      // How it's thrown (rad: from its middle to its furthest corner).
      // In the air: straight out from the middle of what it was, give or take half a radian: a 2 m piece at 50 to
      // 130 m/s, a 6 m one at 18 to 48, the big ones at 8 to 20.
      // On the ground: out along it, to the side it was on (mostly), as much as up or more: a blast goes sideways
      // too. The three big ones at 3 to 12 m/s out: they come down beside where it stood. Of the small, one in five
      // is blown clean away (55 to 150 out: gone from sight in a second); the rest at 2 to 18, the smaller the
      // faster, so they land scattered all across the view (it's 60 m to its edge) and a few of them past it. None
      // but those blown away is thrown up harder than brings it down again in three seconds.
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

  // Drawn onto the screen (the context's transform at one unit a CSS pixel): what's behind the rocket first.
  // Smoke, dust and fire are soft and there's a lot of each, most of it overlapping: drawn straight on at a retina
  // screen's size that is tens of millions of pixels a frame, and frames are dropped. So they're drawn on a layer a
  // third the size, and the layer is laid over the view once (soft things lose nothing by it). Sparks are small and
  // sharp: straight on.
  private layer = document.createElement('canvas'); private lg = this.layer.getContext('2d')!;
  // (the ground under them changed, a crater: whatever lay there falls again)
  wake() { for (const d of this.pieces) { d.rest = false; d.calm = 0; d.contactTime = 0; } }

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
        // (with the fire drawn sharp, a soft dot is the odd one out: a short streak, the way it's going: as it's seen
        // to go, by a view that's going too. An ember's is the stretch it's just come along: curved, as it's turning)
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
      const s = Math.max(cam.k * d.k, 0.5);   // (never smaller than half a pixel a metre: a piece stays a piece)
      g.save();
      g.transform((cam.m11 / cam.k) * s, (cam.m21 / cam.k) * s, (cam.m12 / cam.k) * s, (cam.m22 / cam.k) * s, sx, sy);
      g.rotate(-d.a);
      g.lineWidth = 1 / s; g.fillStyle = '#0b0b0b';
      // (hot, orange and bright; cold, a quiet grey, below the rockets' own lines)
      const h = Math.min(1, d.hot);
      g.strokeStyle = `rgb(${Math.round(120 + 135 * h)},${Math.round(128 + 13 * h)},${Math.round(131 - 76 * h)})`;
      // (in the dark: seen while it glows, and once it's cold, only where sonar or an engine's light finds it, so the
      // wrecks give no more of the ground away than the ground itself does)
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
