import type { Cam } from './fx';

// GPU fluid simulation for engine exhaust, steam, dust, fog and explosions, using Stam's stable fluids.
//
// The air (velocity, plus unburnt fuel) is advected, spun up where it shears and made divergence-free every step.
// Heat, pale cloud (steam or dust), soot and swelling are carried in a finer dye texture. Hot gas rises and cools
// into cloud; a blast or swelling cloud adds volume, pushing the air around it outward; the ground and any walls
// are solid, so flow driven at them spreads along them. Fuel burns where it is hot and lean enough, releasing heat
// and volume, so a fireball eats inward from its edge. Negative heat is chilled air, drawn as fog that sinks.
// A blast front is a ring that knocks the air outward, raises dust where it meets the ground and leaves a brief mist.
//
// The simulation covers one window of the world at a time: on the ground under an engine, centred on an explosion,
// or carried along with the rocket (follow). Lighting on the cloud changes over metres, not pixels, so it is
// computed once per step on a coarser lightmap; the per-pixel draw resolves only flame colour and cloud edges.
// Engine flames from plume.ts are drawn on the same canvas.
//
// Units are metres and m/s, in the window's frame (across, up).

const GX = 768, GY = 384;   // air grid, cells across and up
const DYE = 3;              // dye resolution, as a multiple of the air grid
const LIGHT = 2;            // lightmap resolution, as a divisor of the dye grid
const ROUNDS = 22;          // pressure solver iterations per step
const COARSE = 2;           // pressure grid is this many times coarser than the air grid; 1 for the same grid
const SWIRL = 14;           // vorticity confinement strength
const LIFT = 24;            // buoyancy, m/s² at heat 1 in full air
const BOIL = 70;            // turbulent churn of hot gas, m/s² at heat 1
// Combustion constants (CATCH to FADE below): ignition heat; burn rate per second given enough air; fuel density
// above which burning slows; heat and volume released per unit burnt; decay rate of unburnt fuel.
const HUSH = 28;            // m/s at which moving cloud gets half the swell and rise it would have at rest
const CATCH = 0.3, BURN = 5.5, RICH = 1.5, HEAT = 1.45, ROOM = 2.2, FADE = 0.2;
const MOST = 6e6;            // max pixels on the fire canvas; larger screens render smaller and upscale
const JET = 0.45;           // engine flame banding: 1 hard bands, 0 smooth gradient
// Negative heat is air chilled below its dew point, drawn as fog. It sinks, spreads along the ground and clears
// from its thin edges as it warms.
const FROST = 2.6;          // cloud density drawn per unit of chill
const GRIP = 300;           // per-second rate at which air brings a carried window's contents to rest, at density 1
// Only air that holds something is simulated and drawn. The window is cut into tiles TILE cells across; a tile is
// worked on if it, or one within REACH tiles, holds heat, cloud, smoke or fuel, or took an input in the last HOLD
// steps. What's in each tile is read back from the GPU a frame or two late, which REACH also covers: nothing crosses
// REACH tiles (39 m at the usual cell size) in that time. A tile that goes quiet is cleared; by then what's left in
// it is under a fifth of the least the draw shows. Moving air alone doesn't count: with nothing in it there's nothing
// to see, and counting it kept half the window busy for seconds after a blast. So air further than REACH tiles from
// anything visible is still. With nothing known (just placed, or a read-back overdue), every tile is worked on.
const TILE = 32, FEW = 4, REACH = 2, HOLD = 10, LATE = 8;
const GALE = 0.8;           // how hard airspeed tears fire in a carried window: m/s² per m/s, at dial.wild 2

export type Rgb = [number, number, number];
// Per-cloud parameters: what heat leaves behind, and how it is drawn.
//   cool      seconds for heat to fall to a third; quench: extra loss per second, so a flame ends
//   mix       extra cooling per m/s of speed; slow: drag per m/s; wet: extra cooling near wet ground
//   makes     cloud made per unit of heat lost; swell: volume it adds; rise: share of heat's buoyancy; stays: life, s
//   blast     how hard exhaust is driven out along the ground (1: the simulated speed)
//   start     seconds after ignition over which kick, carry and unsteady fade out
//   kick      strength of the first exhaust burst; carry: how far the ground sheet carries cloud (1: five nozzle
//             widths) and how much it suppresses swell and rise; unsteady: how much that sheet flaps
//   taper     how much the carried strip thins toward its end; soft: share fed in rather than set; patchy: gaps
//   bands     flame colour banding (1 hard, 0 smooth); lit: whether the pale cloud is drawn
//   dark/pale cloud colour in shadow and in light; lump: billow size, m; lumpy: billow depth (0 smooth)
//   shadow    light absorbed through the cloud; steps: shading tones; glow: flame light on it; line: edge strength
//   thaw      seconds for chill to fall to a third; melt: extra loss per second; sink: share of buoyancy, downward
// Steam's values and colours can be tuned live in the dev panel (T) and are saved locally.
export type Cloud = 'smoke' | 'steam' | 'dust' | 'vapor';
export type Kind = { cool: number; quench: number; mix: number; slow: number; wet: number; makes: number; swell: number; rise: number; stays: number; bands: number; blast: number; start: number; carry: number; unsteady: number; kick: number; taper: number; soft: number; patchy: number; lump: number; lumpy: number; shadow: number; steps: number; glow: number; lit: number; dark: Float32Array; pale: Float32Array; line: number; thaw: number; melt: number; sink: number };
const none = new Float32Array(3);   // smoke's colours are set in the draw shader
const CLOUDS: Record<Cloud, Kind> = {
  smoke: { cool: 0.62, quench: 0.12, mix: 0.02, slow: 0.02, wet: 0, makes: 0.6, swell: 0, rise: 0.1, stays: 4.5, bands: 0.8, blast: 1, start: 0.8, carry: 0, unsteady: 0, kick: 0, taper: 0, soft: 0, patchy: 0, lump: 10, lumpy: 0, shadow: 0, steps: 5, glow: 0, lit: 0, dark: none, pale: none, line: 0.14, thaw: 2, melt: 0.3, sink: 0.4 },
  steam: { cool: 0.36, quench: 0.5, mix: 0.04, slow: 0.018, wet: 4, makes: 1.3, swell: 0.8, rise: 0.17, stays: 7, bands: 0.32, blast: 1, start: 1.6, carry: 0, unsteady: 1, kick: 1.65, taper: 0.88, soft: 1, patchy: 0.67, lump: 6, lumpy: 0.59, shadow: 0.19, steps: 5, glow: 1.35, lit: 1, dark: new Float32Array([0.16, 0.19, 0.26]), pale: new Float32Array([0.9, 0.92, 0.95]), line: 0.1, thaw: 4, melt: 0.1, sink: 0.6 },
  dust: { cool: 0.5, quench: 0.25, mix: 0.03, slow: 0.03, wet: 0, makes: 0.9, swell: 0.4, rise: 0.14, stays: 5, bands: 0.32, blast: 1, start: 0.8, carry: 0, unsteady: 0, kick: 0, taper: 0, soft: 0, patchy: 0, lump: 14, lumpy: 0.5, shadow: 0.16, steps: 5, glow: 0.5, lit: 1, dark: new Float32Array([0.17, 0.14, 0.12]), pale: new Float32Array([0.72, 0.62, 0.48]), line: 0.1, thaw: 3.4, melt: 0.14, sink: 0.6 },
  // Air around a rocket in flight (the carried window): vented gas, condensation, and short-lived friction heating.
  vapor: { cool: 0.8, quench: 0.2, mix: 0.004, slow: 0.02, wet: 0, makes: 0, swell: 0, rise: 0, stays: 1.6, bands: 0.4, blast: 1, start: 0.8, carry: 0, unsteady: 0, kick: 0, taper: 0, soft: 0, patchy: 0, lump: 5, lumpy: 0.55, shadow: 0.05, steps: 5, glow: 0, lit: 1, dark: new Float32Array([0.34, 0.38, 0.48]), pale: new Float32Array([0.92, 0.94, 0.97]), line: 0.1, thaw: 4, melt: 0.1, sink: 0.6 },
};
export const cloudOf = (c: Cloud) => CLOUDS[c];

type Tex = { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number };
type Pair = { a: Tex; b: Tex };
type U = number | number[] | Float32Array | Tex;
// An input along segment a..b (window coords, 0..1) of radius r: velocity set or pushed outward, heat, smoke, swelling.
type Put = { at: number; till: number; ax: number; ay: number; bx: number; by: number; r: number; vx: number; vy: number; heat: number; smoke: number; push: number; set: number; rough: number; sharp: number; fuel: number; air: boolean; dye: boolean };   // air, dye: whether velocity and dye are written

const VS = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; out vec4 o;
uniform vec2 px;        // one cell of what's being written
uniform float ground;   // how far up the window the ground is (below it, solid); under 0: no ground
uniform sampler2D walls; uniform float walled; uniform vec2 wpx;   // what else is solid in the window, if anything (walled): a picture of it, over a half solid; and one cell of that picture
bool solid(vec2 q) { return q.y < ground || (walled > 0.0 && texture(walls, q).r > 0.5); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
// Pressure is zero outside the window so air leaves freely; in solids it equals the current cell's, so none enters.
const PRESSURE_AT = `
uniform sampler2D prs;
float P(vec2 q, float c) { if (q.x < 0.0 || q.x > 1.0 || q.y > 1.0 || (ground <= 0.0 && q.y < 0.0)) return 0.0; if (solid(q)) return c; return texture(prs, q).x; }`;
// Heat to colour: bicubic sampling so band edges are smooth curves, then six colour bands by threshold.
// flame() returns colour and alpha.
const PAINT = `
uniform float bands; uniform vec3 cols[6];
const float TH[6] = float[6](0.05, 0.15, 0.3, 0.45, 0.65, 0.95);
vec4 cubic(float v) { vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v, s = n * n * n; float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x; return vec4(x, y, z, 6.0 - x - y - z) / 6.0; }
vec4 smooth4(sampler2D t, vec2 q, vec2 grid) {
  q = q * grid - 0.5; vec2 f = fract(q); q -= f;
  vec4 xc = cubic(f.x), yc = cubic(f.y), c = q.xxyy + vec2(-0.5, 1.5).xyxy, s = vec4(xc.xz + xc.yw, yc.xz + yc.yw), at = (c + vec4(xc.yw, yc.yw) / s) / grid.xxyy;
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(texture(t, at.yw), texture(t, at.xw), sx), mix(texture(t, at.yz), texture(t, at.xz), sx), sy);
}
vec4 flame(float heat, float hw) {
  vec3 fc = cols[0];
  for (int i = 1; i < 6; i++) fc = mix(fc, cols[i], mix(clamp((heat - TH[i - 1]) / (TH[i] - TH[i - 1]), 0.0, 1.0), smoothstep(TH[i] - hw, TH[i] + hw, heat), bands));
  return vec4(fc, smoothstep(TH[0] - hw, TH[0] + hw, heat) * mix(clamp(heat / 0.3, 0.0, 1.0), 1.0, bands));
}`;
// Cloud density modulation: two octaves of rounded noise drifting slowly upward, for lighting and edges.
const LUMPS = `
uniform float lump, lumpy, time; uniform vec2 size, drift;   // (drift: how far the air has gone through the window, metres: its lumps go with it)
float lumps(vec2 m) { m += drift; return 1.0 - lumpy * 0.5 + lumpy * ((1.0 - abs(2.0 * noise(m / lump + vec2(time * 0.03, -time * 0.06)) - 1.0)) * 0.78 + (1.0 - abs(2.0 * noise(m / (lump * 0.42) + vec2(-time * 0.05, -time * 0.09)) - 1.0)) * 0.22); }`;
const FS: Record<string, string> = {
  // advect velocity with drag; advect fuel and burn it
  move: `uniform sampler2D vel, dye; uniform vec2 per, shift; uniform float keep, dt, slow, fade, rate, catch_, rich, windy;
void main() {
  if (solid(uv)) { o = vec4(0.0); return; }
  vec2 q = uv - texture(vel, uv).xy * per - shift;
  if (ground > 0.0) q.y = max(q.y, ground + px.y * 0.5);
  if (walled > 0.0 && solid(q)) q = uv;   // (traced back into a wall: nothing comes out of one)
  // (a window carried through the air: what comes in at its edge is still air, with nothing in it)
  if (windy > 0.0 && (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0)) { o = vec4(0.0); return; }
  vec4 was = texture(vel, q);
  vec2 v = was.xy * keep;
  // (the fuel in it, carried too: thinned as the air it's in swells, and by a little anyway; and burnt where it's
  // hot enough to catch, the faster the more air there is for it. What burnt is kept beside it, for the heat it made)
  vec4 here = texture(dye, uv);
  float fuel = was.b / (1.0 + dt * max(here.b, 0.0)) * fade;
  float burnt = min(fuel, fuel * rate * dt * smoothstep(catch_, catch_ + 0.25, here.r) * (0.15 + 0.85 * clamp(1.0 - fuel / rich, 0.0, 1.0)));
  o = vec4(v / (1.0 + dt * slow * length(v)), fuel - burnt, burnt);
}`,
  // advect dye: heat cools into cloud (faster near wet ground), cloud swells then thins, blast volume decays
  carry: `uniform sampler2D vel, dye; uniform vec2 per, size, shift, drift; uniform vec4 keep; uniform float cool, soot, dt, time, mixing, wet, swell, sooty, yield_, room, carry, hush, bloom, thaw, melt, windy, gush, gushy;
void main() {
  if (solid(uv)) { o = vec4(0.0); return; }
  vec2 v = texture(vel, uv).xy, q = uv - v * per - shift;
  if (ground > 0.0) q.y = max(q.y, ground + px.y * 0.5);
  if (walled > 0.0 && solid(q)) q = uv;
  if (windy > 0.0 && (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0)) { o = vec4(0.0); return; }
  vec4 c = texture(dye, q);
  // (what burnt here this step: heat, and the room the hot gas takes)
  float burnt = texture(vel, uv).a;
  c.r = min(3.2, c.r + burnt * yield_); c.b += burnt * room;
  // (below nothing it's cold, and that's kept apart from here on: it warms, it doesn't cool, and it leaves no cloud)
  float chill = max(min(c.r, 0.0), -2.5);
  c.r = max(c.r, 0.0);
  float was = c.r;
  // (it doesn't cool evenly: in patches, that drift, so a fire is mottled and breaks up as it dies; and the faster
  // it's going, the faster: it's mixing with cold air; and within a metre or two of wet ground, faster again)
  float damp = ground > 0.0 ? wet * exp(-(uv.y - ground) * size.y / 1.6) : 0.0;
  float patch_ = 0.25 + 1.5 * noise((uv * size + drift) * 0.22 + vec2(time * 0.9, -time * 0.6));
  c.r = max(0.0, c.r * keep.r * exp(-dt * (mixing * length(v) + damp)) - cool * patch_);
  float made = (was - c.r) * soot;
  // (and cold warms the same way: in patches, and the faster for going through the air. Fog over fire is neither)
  c.r += min(0.0, chill * thaw * exp(-dt * mixing * length(v)) + melt * patch_);
  // (what it leaves: an engine's, the pale cloud; a wreck's, smoke. Each kept in a place of its own)
  c.g = min(3.0, c.g * keep.g + made * (1.0 - sooty));
  c.a = min(3.0, c.a * keep.a + made * sooty);
  // (what's made takes up room: the air's pushed out from it, as from a blast, but gently. Not while it's going
  // fast, though: it's gone before it can. And where it's piled up slow and thick, it swells there)
  float calm = mix(1.0, 1.0 / (1.0 + dot(v, v) / (hush * hush)), carry);
  // (and gas let out where there's no air has nothing against it: it goes on swelling, all of it, every way; and
  // as it swells there's less of it in any one place, so it thins as fast as it spreads)
  c.g /= 1.0 + dt * gushy * min(c.g, 1.5);
  c.b = c.b * keep.b + made * swell * calm + bloom * max(c.g - 1.2, 0.0) * calm + gush * min(c.g, 1.5);
  // (nothing reaches the window's open edges: it thins away over the last tenth of the way to them, slowly enough
  // that it's a thinning and not a wall)
  vec2 e = smoothstep(vec2(0.0), vec2(0.1, 0.14), min(uv, 1.0 - uv));
  float open = e.x * (ground > 0.0 || walled > 0.0 ? smoothstep(0.0, 0.14, 1.0 - uv.y) : e.y);   // (walled: its foot is hills, not an open edge)
  o = c * mix(exp(-dt * 5.0), 1.0, open);
}`,
  spin: `uniform sampler2D vel;
void main() {
  float L = texture(vel, uv - vec2(px.x, 0.0)).y, R = texture(vel, uv + vec2(px.x, 0.0)).y, B = texture(vel, uv - vec2(0.0, px.y)).x, T = texture(vel, uv + vec2(0.0, px.y)).x;
  o = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`,
  // forces: vorticity confinement, buoyancy, and noise turbulence where the air moves
  force: `uniform sampler2D vel, curl, dye; uniform float dt, swirl, lift, rise, boil, rough, time, carry, hush, sink, gale; uniform vec2 size, drift;
void main() {
  if (solid(uv)) { o = vec4(0.0); return; }
  float L = texture(curl, uv - vec2(px.x, 0.0)).x, R = texture(curl, uv + vec2(px.x, 0.0)).x, B = texture(curl, uv - vec2(0.0, px.y)).x, T = texture(curl, uv + vec2(0.0, px.y)).x, C = texture(curl, uv).x;
  vec2 f = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  f = f / (length(f) + 1e-4) * swirl * C; f.y = -f.y;
  vec4 V = texture(vel, uv);
  // (the air's own unevenness is the air's: in a window that's carried through it, it goes by with the air)
  vec2 v = V.xy, q = (uv * size + drift) * 0.3;
  vec2 n = vec2(noise(q + time * 2.7), noise(q.yx + 31.7 - time * 2.3)) - 0.5, n2 = vec2(noise(q * 3.1 - time * 4.0), noise(q.yx * 3.1 + 11.3 + time * 3.6)) - 0.5;
  vec4 d = texture(dye, uv);
  float hot = max(d.r, 0.0);   // (and what's cold falls: heavier than the air it's in)
  // (and fire in a gale is torn by it, however faint the fire: where hot gas meets air going by that fast, the two
  // roll up together. In big eddies, mostly, several metres across, that come and go five times a second: those
  // throw the flame about and fold it over without thinning it. Small ones only mix it with cold air, and a faint
  // fire stirred that fine is gone. They stand where the fire is, not in the air going by: so each has time to
  // act. gale: how hard, by how fast the air's going by)
  vec2 w = uv * size * 0.3;
  vec2 big = vec2(noise(w * 0.42 + vec2(time * 4.3, -time * 2.9)), noise(w.yx * 0.42 + vec2(17.3 - time * 3.7, time * 4.9))) - 0.5;
  vec2 mid = vec2(noise(w + vec2(-time * 6.1, time * 5.3)), noise(w.yx + vec2(41.7 + time * 5.7, -time * 6.7))) - 0.5;
  vec2 torn = gale * smoothstep(0.02, 0.12, hot) * (big + 0.75 * mid + 0.2 * n2);
  o = vec4(v + dt * (f + vec2(0.0, lift * (hot + sink * min(d.r, 0.0) + rise * min(d.g, 1.5) * mix(1.0, 1.0 / (1.0 + dot(v, v) / (hush * hush)), carry) + 0.1 * min(d.a, 1.5))) + rough * length(v) * n + boil * min(hot, 1.5) * n2 + torn), V.b, 0.0);
}`,
  // divergence, less the volume a blast or swelling cloud adds
  spread: `uniform sampler2D vel, dye; uniform float cell;
void main() {
  vec2 C = texture(vel, uv).xy;
  float L = texture(vel, uv - vec2(px.x, 0.0)).x, R = texture(vel, uv + vec2(px.x, 0.0)).x, B = texture(vel, uv - vec2(0.0, px.y)).y, T = texture(vel, uv + vec2(0.0, px.y)).y;
  if (uv.y - px.y < ground) B = -C.y;
  // (a wall on any side: what's going at it comes back, so none goes in)
  if (walled > 0.0) { if (solid(uv - vec2(px.x, 0.0))) L = -C.x; if (solid(uv + vec2(px.x, 0.0))) R = -C.x; if (solid(uv - vec2(0.0, px.y))) B = -C.y; if (solid(uv + vec2(0.0, px.y))) T = -C.y; }
  o = vec4(0.5 * (R - L + T - B) - cell * texture(dye, uv).b, 0.0, 0.0, 1.0);
}`,
  press: `${PRESSURE_AT} uniform sampler2D div; uniform float coarse;
void main() {
  float c = texture(prs, uv).x;
  // (on a coarser grid, a cell's as many times wider: so is what flows out of it across)
  o = vec4((P(uv - vec2(px.x, 0.0), c) + P(uv + vec2(px.x, 0.0), c) + P(uv - vec2(0.0, px.y), c) + P(uv + vec2(0.0, px.y), c) - coarse * texture(div, uv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
  ease: `uniform sampler2D src; uniform float keep;
void main() { o = texture(src, uv) * keep; }`,
  level: `${PRESSURE_AT} uniform sampler2D vel; uniform float coarse;
void main() {
  if (solid(uv)) { o = vec4(0.0); return; }
  float c = texture(prs, uv).x;
  vec4 V = texture(vel, uv);
  // (a pressure worked out on a coarser grid is that many times smaller, cell for cell, than the air's own would be)
  vec2 v = V.xy - 0.5 * coarse * vec2(P(uv + vec2(px.x, 0.0), c) - P(uv - vec2(px.x, 0.0), c), P(uv + vec2(0.0, px.y), c) - P(uv - vec2(0.0, px.y), c));
  if (uv.y - px.y < ground) v.y = max(v.y, 0.0);
  if (walled > 0.0) { if (solid(uv - vec2(px.x, 0.0))) v.x = max(v.x, 0.0); if (solid(uv + vec2(px.x, 0.0))) v.x = min(v.x, 0.0); if (solid(uv - vec2(0.0, px.y))) v.y = max(v.y, 0.0); if (solid(uv + vec2(0.0, px.y))) v.y = min(v.y, 0.0); }
  o = vec4(v, V.b, 0.0);
}`,
  // Whether anything is worth simulating (see TILE), in two steps so that no pixel has much to read: first one pixel
  // per FEW by FEW air cells, then one per tile from those.
  some: `uniform sampler2D vel, dye; uniform float few, fined;
void main() {
  int n = int(few), fine = int(fined);
  ivec2 at = ivec2(gl_FragCoord.xy) * n, vs = textureSize(vel, 0), ds = textureSize(dye, 0);
  float hit = 0.0;
  for (int j = 0; j < n * fine && hit == 0.0; j++) for (int i = 0; i < n * fine; i++) {
    ivec2 q = at * fine + ivec2(i, j);
    if (q.x >= ds.x || q.y >= ds.y) break;
    vec4 d = texelFetch(dye, q, 0);
    if (abs(d.r) > 0.002 || d.g > 0.004 || abs(d.b) > 0.002 || d.a > 0.01) { hit = 1.0; break; }
  }
  for (int j = 0; j < n && hit == 0.0; j++) for (int i = 0; i < n; i++) {
    ivec2 q = at + ivec2(i, j);
    if (q.x >= vs.x || q.y >= vs.y) break;
    vec4 v = texelFetch(vel, q, 0);
    if (v.b > 0.002 || v.a > 0.0) { hit = 1.0; break; }
  }
  o = vec4(hit);
}`,
  busy: `uniform sampler2D src; uniform float per_;
void main() {
  int n = int(per_);
  ivec2 at = ivec2(gl_FragCoord.xy) * n, ss = textureSize(src, 0);
  float hit = 0.0;
  for (int j = 0; j < n && hit == 0.0; j++) for (int i = 0; i < n; i++) {
    ivec2 q = at + ivec2(i, j);
    if (q.x >= ss.x || q.y >= ss.y) break;
    if (texelFetch(src, q, 0).r > 0.0) { hit = 1.0; break; }
  }
  o = vec4(hit);
}`,
  // blast front: air in a ring at the front's radius is knocked outward
  front: `uniform vec2 mid, size; uniform float far, wide, knock;
void main() {
  if (solid(uv)) discard;
  vec2 d = (uv - mid) * size; float l = length(d) + 1e-4, w = exp(-pow((l - far) / wide, 2.0));
  o = vec4(d / l * knock * w, 0.0, 0.0);
}`,
  // input along a segment: added, or blended toward a value (set)
  put: `uniform vec2 a, b, size; uniform float r, set, rough, seed, out_, sharp; uniform vec4 val;
void main() {
  if (solid(uv)) discard;
  vec2 pa = (uv - a) * size, ba = (b - a) * size;
  vec2 d = pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  float w = exp(-pow(dot(d, d) / (r * r), sharp));   // (sharp 1: soft-edged; more: flat across and ending short)
  w *= 1.0 + rough * (noise(pa / r * 1.7 + seed) + 0.5 * noise(pa / r * 4.1 - seed) - 0.75) * 1.6;
  w = max(w, 0.0);
  vec4 v = out_ > 0.0 ? vec4(normalize(d + 1e-5) * out_ * min(1.0, length(d) / r), val.zw) : val;
  o = set > 0.0 ? vec4(v.rgb, min(1.0, w * set)) : vec4(v.rgb, val.a) * w;   // (added: and smoke with it, if it's given any)
}`,
  // Lightmap for the pale cloud: directional light from the upper left, flame light from below, and nearby heat.
  // Cloud thickness is treated as a height field, so its gradient gives a surface normal; shadowing samples five
  // steps back toward the light.
  light: `${LUMPS} uniform sampler2D dye; uniform vec2 grid, lampAt; uniform float lit, lamp, shadow, frost;   // (lampAt: where in the window the flame is, the light at the cloud's foot)
// (looked up no lower than the ground: under it there's nothing, and a cloud lying on the ground isn't a cloud with
// an edge there. Read as one, its bottom two metres were shaded as an underside: a dark band all along the ground)
// (nor in a wall: read from the air over it, up to six cells up)
float thick(vec2 q) { q.y = max(q.y, max(ground, 0.0) + 0.5 / grid.y); if (walled > 0.0) for (int i = 0; i < 6; i++) { if (texture(walls, q).r <= 0.5) break; q.y += wpx.y; } vec4 t = texture(dye, q); return (t.g + frost * max(-t.r, 0.0)) * lumps(q * size); }
float warm(vec2 q) { return max(texture(dye, q).r, 0.0); }
void main() {
  vec2 q = uv, far = 14.0 / grid;
  float glow = warm(q) + 0.5 * (warm(q + vec2(far.x, 0.0)) + warm(q - vec2(far.x, 0.0)) + warm(q + vec2(0.0, far.y)) + warm(q - vec2(0.0, far.y))) * 0.25;
  float light = 0.0, fire = 0.0;
  if (lit > 0.0) {
    float span = max(1.3, lump * 0.1);   // (how far apart its slope is taken: the bigger its billows, the broader, so they're shaded as billows and not as their own wrinkles)
    vec2 ex = vec2(span / size.x, 0.0), ey = vec2(0.0, span / size.y);
    vec3 n = normalize(vec3(thick(q - ex) - thick(q + ex), thick(q - ey) - thick(q + ey), 0.5));
    const vec3 L = vec3(-0.55, 0.62, 0.56);
    float between = 0.0;
    for (int i = 1; i <= 5; i++) { float reach = float(i * i) * 0.9 + 1.0; between += thick(q + L.xy * reach / size) * (0.5 + 0.3 * float(i)); }
    light = (0.28 + 0.72 * clamp(dot(n, L) * 1.1, 0.0, 1.0)) * exp(-between * shadow);
    vec2 toLamp = (lampAt - q) * size;
    float dl = length(toLamp) + 1e-3;
    fire = lamp / (1.0 + dl * dl / 420.0) * (0.4 + 0.6 * clamp(dot(n, normalize(vec3(toLamp / dl, 0.45))), 0.0, 1.0));
  }
  o = vec4(light, fire, glow, 1.0);
}`,
  // Lightmap for soot: directional light, plus fire light gathered from eight directions at two radii and
  // weighted by which way the surface faces.
  dusk: `uniform sampler2D dye; uniform vec2 grid, size;
float thick(vec2 q) { q.y = max(q.y, max(ground, 0.0) + 0.5 / grid.y); if (walled > 0.0) for (int i = 0; i < 6; i++) { if (texture(walls, q).r <= 0.5) break; q.y += wpx.y; } return texture(dye, q).a; }
void main() {
  vec2 q = uv, ex = vec2(1.6 / size.x, 0.0), ey = vec2(0.0, 1.6 / size.y);
  vec3 n = normalize(vec3(thick(q - ex) - thick(q + ex), thick(q - ey) - thick(q + ey), 0.5));
  const vec3 L = vec3(-0.55, 0.62, 0.56);
  float between = 0.0;
  for (int i = 1; i <= 5; i++) { float reach = float(i * i) * 0.9 + 1.0; between += thick(q + L.xy * reach / size) * (0.5 + 0.3 * float(i)); }
  float light = (0.28 + 0.72 * clamp(dot(n, L) * 1.1, 0.0, 1.0)) * exp(-between * 0.24);
  vec2 toward = vec2(0.0); float about = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854; vec2 way = vec2(cos(a), sin(a));
    float h1 = texture(dye, q + way * 5.0 / size).r, h2 = texture(dye, q + way * 13.0 / size).r * 0.6;
    about += h1 + h2; toward += way * (h1 + h2);
  }
  float fire = min(1.6, about / 5.0) * (0.3 + 0.7 * clamp(dot(n, normalize(vec3(toward / (length(toward) + 1e-4), 0.5))), 0.0, 1.0));
  o = vec4(light, fire, 0.0, 1.0);
}`,
  // final composite: each screen pixel mapped into the window (to); flame, lit cloud, soot and blast mist
  draw: `${PAINT} ${LUMPS} uniform sampler2D dye, lightmap, duskmap; uniform vec2 res, grid, lgrid; uniform float dpr, lineA, lineB, lit, steps, glowing, frost; uniform mat3 to; uniform vec3 line, dark, pale; uniform vec4 shock;
const vec3 FOG0 = vec3(0.3, 0.34, 0.44), FOG1 = vec3(0.93, 0.95, 0.98);   // (fog, out of the light and in it: white, whatever the cloud there is)
// (shaded, but in steps, each eased into the next: it's a drawing of a cloud, not a photograph of one)
float stepped(float v, float n) { float t = clamp(v, 0.0, 1.0) * n, f = fract(t); return (floor(t) + smoothstep(0.25, 0.75, f)) / n; }
void main() {
  vec2 q = (to * vec3(gl_FragCoord.x / dpr, (res.y - gl_FragCoord.y) / dpr, 1.0)).xy;
  float inside = step(0.0, q.x) * step(q.x, 1.0) * step(q.y, 1.0) * step(max(ground, 0.0), q.y);
  // (one read of it first, roughly: its slopes are taken from that, here, before anything's decided (they're only
  // right taken the same way everywhere); and where that read finds nothing, it isn't read again, properly, at all)
  vec4 rough = texture(dye, clamp(q, 0.0, 1.0));
  float hw = fwidth(rough.r) * 0.8 + 1e-4, sw = fwidth(rough.g + frost * max(-rough.r, 0.0)) * 0.8 + 1e-4, tw = fwidth(rough.a) * 0.8 + 1e-4;
  bool bare = abs(rough.r) < 0.015 && rough.g < 0.02 && rough.a < 0.05;
  vec4 d = bare ? rough : smooth4(dye, clamp(q, 0.0, 1.0), grid);
  // (cold is fog: cloud, as far as how it's lit and where its edge is; but its own white)
  float heat = d.r, fog = frost * max(-d.r, 0.0), smoke = d.g + fog, soot = d.a;
  // (a blast's front, if there's one out: the air just behind it clouded over. A thin shell, brightest at the front
  // itself and trailing off inward, broken up round its length, fainter the further out it's gone)
  float mist = 0.0;
  if (shock.w > 0.0) {
    // (not a true circle, nor evenly bright: the air it's going through isn't even. Its distance out wavers by a
    // twentieth round its length, and it comes and goes in patches)
    vec2 sd = (q - shock.xy) * size; float sl = length(sd), round_ = atan(sd.y, sd.x), wide = 1.2 + shock.z * 0.035;
    float back = shock.z * (1.0 + 0.05 * (noise(vec2(round_ * 2.6, 3.7)) + 0.5 * noise(vec2(round_ * 7.0, 9.1)) - 0.75)) - sl;
    float patchy = noise(vec2(round_ * 5.0, shock.z * 0.04)) * (0.5 + 0.5 * noise(sd * 0.3)), ragged = 0.12 + 1.5 * patchy * patchy;
    mist = shock.w * ragged * (back > 0.0 ? exp(-back / (wide * 3.5)) : exp(-back * back / (wide * wide * 0.25))) * inside;
  }
  // (nothing there, or too little of anything to show: and that is most of the screen)
  if (inside < 0.5 || (heat < 0.03 && smoke < 0.04 && soot < 0.1 && mist < 0.004)) { o = vec4(0.0); return; }
  vec4 lt = smooth4(lightmap, clamp(q, 0.0, 1.0), lgrid);
  float glow = lt.b;
  vec4 c = vec4(0.0);
  if (lit > 0.0) {
    // cloud, lit: pale where the light's on it and dark where it isn't, orange where the flame's is; its edge by how thick it is there, lumps and all
    float t0 = smoke * lumps(q * size);
    float share = fog / (smoke + 1e-4);
    vec3 sc = mix(mix(dark, FOG0, share), mix(pale, FOG1, share), stepped(lt.r, steps)) + cols[3] * stepped(min(1.0, lt.g), 4.0) * glowing + cols[2] * min(0.5, glow * 0.6);
    float sa = smoothstep(0.07, 0.4, t0) * (0.7 + 0.27 * smoothstep(0.5, 1.6, t0));
    float edge = (1.0 - smoothstep(0.0, 1.6 * sw, abs(smoke - 0.2))) * lineA;
    c = vec4(mix(sc, line, edge) * max(sa, edge), max(sa, edge));
  }
  // Smoke (what a wreck's fire leaves), over that: nearly black out of any light, a dark grey in the light from
  // up and to the left, and the fire's colour where the fire's on it; shaded in steps as the cloud is; thick enough,
  // nothing shows through it; a faint line at its edge
  vec4 dk = smooth4(duskmap, clamp(q, 0.0, 1.0), lgrid);
  vec3 kc = mix(vec3(0.026, 0.03, 0.04), vec3(0.3, 0.32, 0.36), stepped(dk.r, 5.0)) + cols[3] * stepped(min(1.0, dk.g), 5.0) * 0.8 + cols[2] * min(0.5, glow * 0.6);
  float ka = smoothstep(0.12 - tw, 0.5, soot) * (0.74 + 0.24 * smoothstep(0.6, 1.7, soot)), kedge = (1.0 - smoothstep(0.0, 1.6 * tw, abs(soot - 0.22))) * lineB;
  vec4 k = vec4(mix(kc, line, kedge) * max(ka, kedge), max(ka, kedge));
  c = vec4(k.rgb + c.rgb * (1.0 - k.a), k.a + c.a * (1.0 - k.a));
  vec4 f = flame(heat, hw);
  f.a *= 1.0 - smoothstep(0.7, 1.5, smoke + soot) * (1.0 - smoothstep(0.2, 0.6, heat));   // (thick smoke hides a flame that's nearly out)
  o = vec4(f.rgb * f.a + c.rgb * (1.0 - f.a), f.a + c.a * (1.0 - f.a));
  o += vec4(vec3(0.86, 0.9, 0.96) * mist * 0.5, mist * 0.5) * (1.0 - o.a);   // (the front's mist: behind whatever's there)
}`,
  // an engine flame from its heat grid, with streaks, clipped at the ground (cut: ground distance along the axis
  // in cells, and its orientation)
  jet: `${PAINT} uniform sampler2D heat; uniform vec2 res, grid; uniform float dpr, alpha, time, row; uniform vec3 cut; uniform mat3 to;
void main() {
  vec2 q = (to * vec3(gl_FragCoord.x / dpr, (res.y - gl_FragCoord.y) / dpr, 1.0)).xy, c = q * grid - vec2(grid.x * 0.5, row);
  float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0) * step(c.y * cut.z + c.x * cut.y, cut.x);
  float h = smooth4(heat, clamp(q, 0.0, 1.0), grid).r;
  h *= 0.74 + 0.36 * (noise(vec2(c.x * 0.5, c.y * 0.2 - time * 9.0)) + 0.5 * noise(vec2(c.x * 1.3, c.y * 0.45 - time * 15.0)));
  vec4 f = flame(h, fwidth(h) * 0.8 + 1e-4);
  o = vec4(f.rgb, 1.0) * f.a * alpha * inside;
}`,
};

class Prog {
  readonly p: WebGLProgram; private at = new Map<string, WebGLUniformLocation | null>();
  constructor(private gl: WebGL2RenderingContext, vs: WebGLShader, src: string) {
    const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fs, HEAD + src); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(fs) ?? 'shader');
    this.p = gl.createProgram()!;
    gl.attachShader(this.p, vs); gl.attachShader(this.p, fs); gl.bindAttribLocation(this.p, 0, 'p'); gl.linkProgram(this.p);
    if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.p) ?? 'program');
  }
  loc(n: string) { let l = this.at.get(n); if (l === undefined) { l = this.gl.getUniformLocation(this.p, n); this.at.set(n, l); } return l; }
}

export class Fire {
  readonly canvas = document.createElement('canvas');
  ok = false;      // WebGL2 with float targets is available; otherwise callers fall back to bitmaps
  live = 0;        // seconds of simulation left with no new input; 0 means idle and nothing is drawn
  private gl!: WebGL2RenderingContext; private progs: Record<string, Prog> = {};
  private vel!: Pair; private dye!: Pair; private prs!: Pair; private div!: Tex; private curl!: Tex; private lightmap!: Tex; private duskmap!: Tex;
  private unseen = 0;   // frames since any of the window was on screen
  readonly dirty = [0, 0, 0, 0];   // region of the canvas drawn this frame: left, top, right, bottom, in canvas pixels
  // active blast front: centre in window coords, radius and speed in m, remaining strength 1 to 0
  private front: { u: number; v: number; far: number; speed: number; left: number } | null = null;
  carried = 0;     // how much swell and rise are suppressed for fast cloud during ignition
  blown = false;   // an explosion happened: fire now burns as a wreck, whatever engine feeds it
  // The window: world anchor, up vector, size in m, ground height as a fraction of it, draw scale, drift velocity.
  private ax = 0; private ay = 0; private ux = 0; private uy = 1; private wm = 256; private hm = 128; private base = 0.5; private solid = false; private big = 1; private avx = 0; private avy = 0; private cloud = CLOUDS.smoke; private lamp = 0;
  // how fire burns and what it leaves: the cloud's own kind until an explosion, then smoke
  private burns = CLOUDS.smoke; private sooty = true;
  // Walls: solid-cell texture on the air grid, terrain height for the blast front (floor), and the flame light's position.
  private wallTex: WebGLTexture | null = null; private noWalls!: WebGLTexture; private walled = false; floor: ((x: number) => number) | null = null; private lampU = 0.5; private lampV = 0;
  // Tiles (see TILE): how many across and up; which are worked on this step, as a mask and as rectangles in tile
  // units (null: all of them); masks of where things were, each with the pan it was true at and the last step it
  // counts for; read-backs in flight; and the count of steps and of cells panned.
  private tx = 1; private ty = 1; private busy!: Tex; private some!: Tex; private on = new Uint8Array(1); private zone: number[][] | null = null; private rects: number[][] | null = null;
  private marks: { mask: Uint8Array; pan: number; till: number }[] = []; private seenAt = -1e9; private reads: { buf: WebGLBuffer; sync: WebGLSync; pan: number; step: number; epoch: number }[] = []; private spare: WebGLBuffer[] = [];
  readonly stats = { on: 0, of: 0, rects: 0, late: 0 };   // tiles worked on last step, of how many; in how many rectangles; and how many steps old the read-back was
  private steps = 0; private pannedBy = 0; private epoch = 0; private spots: number[][] | null = null;   // spots: where on screen to draw, when not everywhere
  private puts: Put[] = []; private time = 0; private m = new Float32Array(9); private flat = new Float32Array(18);
  private cw = 1; private ch = 1; private dpr = 1; private grids = new WeakMap<Float32Array, WebGLTexture>(); private smoothFloats = false;
  used = false;    // anything drawn on the canvas this frame
  // Carried window (follow): contents' world velocity, shift still owed, wind past the rocket (rvx, rvy),
  // total drift, last step length, and blow-back speed multiplier.
  private follows = false; private fvx = 0; private fvy = 0; private owx = 0; private owy = 0; rvx = 0; rvy = 0; private dx = 0; private dy = 0; private h0 = 1 / 60; private rush = 1;
  // Live tuning (gas.ts): cold lifetime and sink multipliers, turbulence multiplier, cloud lifetime in vacuum (s),
  // and heat cooling time (s; 0 uses the cloud kind's).
  readonly dial = { lasts: 1, falls: 1, wild: 1, thin: 1.2, cool: 0, gush: 0 };   // gush: vacuum cloud expansion, own sizes per second

  // gx, gy: air grid size; fine: dye resolution multiple
  constructor(private gx = GX, private gy = GY, private fine = DYE) {
    try {
      const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      if (!gl || !gl.getExtension('EXT_color_buffer_float')) return;
      this.gl = gl; this.smoothFloats = !!gl.getExtension('OES_texture_float_linear');
      const vs = gl.createShader(gl.VERTEX_SHADER)!;
      gl.shaderSource(vs, VS); gl.compileShader(vs);
      for (const k in FS) this.progs[k] = new Prog(gl, vs, FS[k]);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const two = (w: number, h: number, f: number): Pair => ({ a: this.tex(w, h, f), b: this.tex(w, h, f) });
      this.tx = Math.ceil(gx / TILE); this.ty = Math.ceil(gy / TILE); this.on = new Uint8Array(this.tx * this.ty); this.busy = this.tex(this.tx, this.ty, gl.RGBA8); this.some = this.tex(Math.ceil(gx / FEW), Math.ceil(gy / FEW), gl.R8);
      this.vel = two(gx, gy, gl.RGBA16F); this.prs = two(Math.ceil(gx / COARSE), Math.ceil(gy / COARSE), gl.R16F); this.div = this.tex(gx, gy, gl.R16F); this.curl = this.tex(gx, gy, gl.R16F); this.dye = two(gx * fine, gy * fine, gl.RGBA16F); this.lightmap = this.tex((gx * fine) / LIGHT, (gy * fine) / LIGHT, gl.RGBA16F); this.duskmap = this.tex((gx * fine) / LIGHT, (gy * fine) / LIGHT, gl.RGBA16F);
      // an empty 1x1 wall texture, so the walls sampler is never left bound to the render target
      this.noWalls = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.noWalls); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 1, 1);
      this.canvas.addEventListener('webglcontextlost', () => { this.ok = false; this.live = 0; });
      this.ok = true;
    } catch (e) { console.warn('Fire: not on this graphics card', e); this.ok = false; }
  }
  private tex(w: number, h: number, format: number): Tex {
    const gl = this.gl, t = gl.createTexture()!, f = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h };
  }
  private run(name: string, to: Tex | null, u: Record<string, U>) {
    const gl = this.gl, p = this.progs[name];
    gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null);
    if (to) { gl.viewport(0, 0, to.w, to.h); gl.uniform2f(p.loc('px'), 1 / to.w, 1 / to.h); }
    gl.uniform1f(p.loc('ground'), this.solid ? this.base : -1);
    gl.uniform1f(p.loc('walled'), this.walled ? 1 : 0); gl.uniform2f(p.loc('wpx'), 1 / this.gx, 1 / this.gy);
    let unit = 0;
    for (const k in u) {
      const v = u[k], l = p.loc(k);
      if (l === null) continue;
      if (typeof v === 'number') gl.uniform1f(l, v);
      else if (v instanceof Float32Array) { if (k === 'to') gl.uniformMatrix3fv(l, false, v); else gl.uniform3fv(l, v); }
      else if (Array.isArray(v)) { if (v.length === 2) gl.uniform2f(l, v[0], v[1]); else gl.uniform4f(l, v[0], v[1], v[2], v[3]); }
      else { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.t); gl.uniform1i(l, unit++); }
    }
    const wl = p.loc('walls');
    if (wl !== null) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.walled && this.wallTex ? this.wallTex : this.noWalls); gl.uniform1i(wl, unit); }
    const z = this.zone, s = this.spots;
    if (!to && s) { for (const b of s) if (this.box(b[0], b[1], b[2], b[3])) gl.drawArrays(gl.TRIANGLES, 0, 3); return; }
    if (!z || !to) { gl.drawArrays(gl.TRIANGLES, 0, 3); return; }
    // only the tiles being worked on: each rectangle of them, in this target's own cells
    const kx = to === this.busy ? 1 : to === this.some ? TILE / FEW : (TILE * to.w) / this.gx, ky = to === this.busy ? 1 : to === this.some ? TILE / FEW : (TILE * to.h) / this.gy;
    for (const r of z) { const x0 = Math.floor(r[0] * kx), y0 = Math.floor(r[1] * ky); gl.scissor(x0, y0, Math.min(to.w, Math.ceil(r[2] * kx)) - x0, Math.min(to.h, Math.ceil(r[3] * ky)) - y0); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  }
  // Rectangles [x0, y0, x1, y1), in tiles, covering the tiles set in a mask (want: 1) or not set (want: 0): runs along
  // each row, joined to the same run in the row below.
  private boxes(mask: Uint8Array, want: number): number[][] {
    const out: number[][] = [], { tx, ty } = this;
    let open: number[][] = [];
    for (let y = 0; y < ty; y++) {
      const row: number[][] = [];
      for (let x = 0; x < tx; x++) {
        if (mask[y * tx + x] !== want) continue;
        let x1 = x + 1;
        while (x1 < tx && mask[y * tx + x1] === want) x1++;
        const up = open.find((r) => r[0] === x && r[2] === x1);
        if (up) { up[3] = y + 1; row.push(up); } else { const r = [x, y, x1, y + 1]; out.push(r); row.push(r); }
        x = x1;
      }
      open = row;
    }
    return out;
  }
  // Which tiles to work on this step. cells: how far the contents are about to be panned. Returns false when it
  // can't be known, and then all are.
  private choose(cells: number, h: number): boolean {
    const gl = this.gl, { tx, ty } = this, n = tx * ty;
    // read-backs that have arrived, oldest first: the newest replaces what was known
    while (this.reads.length) {
      const r = this.reads[0], got = gl.clientWaitSync(r.sync, 0, 0);
      if (got === gl.TIMEOUT_EXPIRED) break;
      this.reads.shift(); gl.deleteSync(r.sync); this.spare.push(r.buf);
      if (got === gl.WAIT_FAILED || r.epoch !== this.epoch) continue;
      const px = new Uint8Array(n * 4), mask = new Uint8Array(n);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, r.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      for (let i = 0; i < n; i++) mask[i] = px[i * 4] ? 1 : 0;
      this.marks = this.marks.filter((m) => m.till !== Infinity); this.marks.push({ mask, pan: r.pan, till: Infinity }); this.seenAt = r.step;
    }
    // this step's inputs and the blast front, kept for HOLD steps: by then a read-back has seen what they left
    const mine = new Uint8Array(n);
    const span = (u0: number, v0: number, u1: number, v1: number) => {
      const x0 = Math.max(0, Math.floor((u0 * this.gx) / TILE)), x1 = Math.min(tx - 1, Math.floor((u1 * this.gx) / TILE)), y0 = Math.max(0, Math.floor((v0 * this.gy) / TILE)), y1 = Math.min(ty - 1, Math.floor((v1 * this.gy) / TILE));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) mine[y * tx + x] = 1;
    };
    for (const p of this.puts) {
      if (p.at > this.time) continue;
      const far = p.r * 3;
      span(Math.min(p.ax, p.bx) - far / this.wm, Math.min(p.ay, p.by) - far / this.hm, Math.max(p.ax, p.bx) + far / this.wm, Math.max(p.ay, p.by) + far / this.hm);
    }
    const fr = this.front;
    if (fr) { const r = fr.far + fr.speed * h + 20 + fr.far * 0.1; span(fr.u - r / this.wm, fr.v - r / this.hm, fr.u + r / this.wm, fr.v + r / this.hm); }
    this.marks = this.marks.filter((m) => m.till >= this.steps);
    this.marks.push({ mask: mine, pan: this.pannedBy, till: this.steps + HOLD });
    if (this.follows || this.steps - this.seenAt > LATE) return false;
    // everywhere something was, moved by the panning since (and by this step's), and REACH tiles round it
    const on = new Uint8Array(n);
    for (const m of this.marks) {
      const a = (this.pannedBy - m.pan) / TILE, b = (this.pannedBy + cells - m.pan) / TILE, lo = Math.floor(-Math.max(a, b)) - REACH, hi = Math.ceil(-Math.min(a, b)) + REACH;
      for (let y = 0; y < ty; y++) for (let x = 0; x < tx; x++) {
        if (!m.mask[y * tx + x]) continue;
        for (let yy = Math.max(0, y - REACH); yy <= Math.min(ty - 1, y + REACH); yy++) for (let xx = Math.max(0, x + lo); xx <= Math.min(tx - 1, x + hi); xx++) on[yy * tx + xx] = 1;
      }
    }
    // tiles dropped since the last step: emptied, so that a tile not worked on is always empty
    const gone = new Uint8Array(n);
    let any = false;
    for (let i = 0; i < n; i++) if (!on[i] && (!this.rects || this.on[i])) { gone[i] = 1; any = true; }
    if (any) {
      gl.enable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0);
      const out = this.boxes(gone, 1);
      for (const t of [this.vel.a, this.vel.b, this.dye.a, this.dye.b, this.prs.a, this.prs.b, this.div, this.curl]) {
        const kx = (TILE * t.w) / this.gx, ky = (TILE * t.h) / this.gy;
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, t.w, t.h);
        for (const r of out) { const x0 = Math.floor(r[0] * kx), y0 = Math.floor(r[1] * ky); gl.scissor(x0, y0, Math.min(t.w, Math.ceil(r[2] * kx)) - x0, Math.min(t.h, Math.ceil(r[3] * ky)) - y0); gl.clear(gl.COLOR_BUFFER_BIT); }
      }
      gl.disable(gl.SCISSOR_TEST);
    }
    this.on = on; this.rects = this.boxes(on, 1);
    return true;
  }
  // Ask the GPU which tiles hold anything, of those worked on; the answer comes a frame or two later (choose).
  private sense() {
    const gl = this.gl, b = this.busy;
    if (this.zone) gl.enable(gl.SCISSOR_TEST);
    this.run('some', this.some, { vel: this.vel.a, dye: this.dye.a, few: FEW, fined: this.fine });
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.zone) gl.enable(gl.SCISSOR_TEST);
    this.run('busy', b, { src: this.some, per_: TILE / FEW });
    gl.disable(gl.SCISSOR_TEST);
    if (this.reads.length >= 4) return;
    const buf = this.spare.pop() ?? gl.createBuffer()!;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, b.w * b.h * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, b.w, b.h, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) { this.spare.push(buf); return; }
    gl.flush();
    this.reads.push({ buf, sync, pan: this.pannedBy, step: this.steps, epoch: this.epoch });
  }
  private swap(p: Pair) { const t = p.a; p.a = p.b; p.b = t; }
  clear() {
    this.live = 0; this.puts.length = 0;
    this.marks = []; this.rects = null; this.zone = null; this.seenAt = -1e9; this.epoch++;
    if (!this.ok) return;
    const gl = this.gl;
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0);
    for (const t of [this.vel.a, this.vel.b, this.dye.a, this.dye.b, this.prs.a, this.prs.b, this.div, this.curl, this.lightmap, this.duskmap]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, t.w, t.h); gl.clear(gl.COLOR_BUFFER_BIT); }
  }

  // Place the window: standing on the ground at a point, or centred on a point in the air. ux, uy: up; w, h: size, m;
  // big: draw scale; vx, vy: drift, m/s; cloud: what heat leaves.
  place(x: number, y: number, ux: number, uy: number, w: number, h: number, ground: boolean, big = 1, vx = 0, vy = 0, cloud: Cloud = 'smoke') {
    this.clear(); this.cloud = this.burns = CLOUDS[cloud]; this.sooty = cloud === 'smoke'; this.lamp = 0; this.blown = false; this.unseen = 0; this.front = null; this.carried = 0;
    this.ax = x; this.ay = y; this.ux = ux; this.uy = uy; this.wm = w; this.hm = h; this.solid = ground; this.base = ground ? 0.04 : 0.5; this.big = big; this.avx = vx; this.avy = vy;
    this.follows = false; this.fvx = this.fvy = this.owx = this.owy = this.rvx = this.rvy = this.dx = this.dy = 0; this.rush = 1;
  }
  // Solid cells besides the ground: one byte per air-grid cell (gx by gy, from the lower left), solid above 127.
  // Pass again when it changes; null removes the walls.
  wall(cells: Uint8Array | null) {
    if (!this.ok) return;
    this.walled = !!cells;
    if (!cells) return;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    if (!this.wallTex) {
      this.wallTex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.wallTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, this.gx, this.gy);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.wallTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.gx, this.gy, gl.RED, gl.UNSIGNED_BYTE, cells);
  }
  // air grid size, for building wall masks
  get cells(): [number, number] { return [this.gx, this.gy]; }
  // world position of the flame that lights the cloud; with walls it isn't at the window's foot centre
  lampAt(x: number, y: number) { this.lampU = this.u(x, y); this.lampV = this.v(x, y); }
  // wreck fire out: revert to the engine's cloud kind
  calm() { this.burns = this.cloud; this.sooty = this.cloud === CLOUDS.smoke; this.blown = false; }
  // release the GL context now rather than at garbage collection
  dispose() { this.ok = false; this.live = 0; try { this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* gone already */ } }
  // keep simulating for at least this many seconds
  wake(seconds: number) { if (this.ok) this.live = Math.max(this.live, seconds); }
  // Slide the window by dx metres as the view scrolls. Contents stay put in the world, shifted through the window
  // in whole cells with the remainder carried over; if idle, the window simply moves. The caller re-sends walls.
  pan(dx: number) { if (this.live <= 0) this.ax += dx; else this.panned += dx; }
  // window centre, world x
  get x() { return this.ax; }
  private panned = 0;
  // initial velocity of a carried window's contents when it is first placed
  ride(vx: number, vy: number, rho: number) { const held = 1 - Math.exp(-rho * GRIP * 0.2); this.fvx = vx * (1 - held); this.fvy = vy * (1 - held); this.follows = true; }
  // Carry the window with a moving point (x, y), drawn big times its size. Contents are not carried: in air they come
  // to rest and blow back past the rocket; in vacuum they keep their release velocity and fall under (gx, gy).
  // vx, vy: rocket velocity; sx, sy: how far the window was moved against it since last frame; rho: air density;
  // rush: blow-back speed multiplier, since an enlarged rocket at true speed makes the air crawl. Call every frame,
  // before adding inputs.
  follow(x: number, y: number, vx: number, vy: number, sx: number, sy: number, big: number, gx: number, gy: number, rho: number, dt: number, rush = 1) {
    if (!this.ok || dt <= 0) return;
    const held = 1 - Math.exp(-rho * GRIP * dt);
    this.fvx += gx * dt; this.fvy += gy * dt; this.fvx -= this.fvx * held; this.fvy -= this.fvy * held;
    this.owx += (this.fvx - vx) * dt * rush - sx; this.owy += (this.fvy - vy) * dt * rush - sy;
    this.rvx = (vx - this.fvx) * rush + sx / dt; this.rvy = (vy - this.fvy) * rush + sy / dt;
    this.ax = x; this.ay = y; this.big = big; this.rush = rush; this.follows = true;
  }
  // world point to window coords, 0 to 1 across and up
  private u(x: number, y: number) { return ((x - this.ax) * this.uy - (y - this.ay) * this.ux) / (this.big * this.wm) + 0.5; }
  private v(x: number, y: number) { return ((x - this.ax) * this.ux + (y - this.ay) * this.uy) / (this.big * this.hm) + this.base; }
  // whether a world point is well inside the window (edge: margin as a share of width and height)
  holds(x: number, y: number, edge = 0.25) { if (!this.ok || this.live <= 0) return false; const u = this.u(x, y), v = this.v(x, y); return u > edge && u < 1 - edge && v > -0.05 && v < 1 - edge; }
  // Exhaust along a world segment, r m wide: sets velocity (m/s, world) and heat, with smoke. how: blend 0 to 1;
  // wait: delay, s; last: duration, s (0: this frame only). heat < 0 sets velocity only and leaves the dye alone.
  // sharp > 1 gives a flat-topped column that ends short instead of a soft edge.
  jet(x0: number, y0: number, x1: number, y1: number, r: number, vx: number, vy: number, heat: number, smoke: number, how: number, wait = 0, last = 0, sharp = 1) {
    if (!this.ok) return;
    // in a carried window: offset upwind by one step of blow-back, with velocity relative to the window's contents
    const b = this.big, lx = this.rvx * this.h0, ly = this.rvy * this.h0;
    vx = (vx - this.fvx) * this.rush; vy = (vy - this.fvy) * this.rush; x0 += lx; y0 += ly; x1 += lx; y1 += ly;
    this.puts.push({ at: this.time + wait, till: this.time + wait + last, ax: this.u(x0, y0), ay: this.v(x0, y0), bx: this.u(x1, y1), by: this.v(x1, y1), r: r / b, vx: (vx * this.uy - vy * this.ux) / b, vy: (vx * this.ux + vy * this.uy) / b, heat, smoke: this.sooty ? 0 : smoke, push: 0, set: how, rough: sharp > 1 ? 0.15 : 0.35, sharp, fuel: 0, air: true, dye: heat >= 0 });
    // velocity-only input doesn't keep a carried window alive; its rocket supplies that every frame
    if (heat >= 0 || !this.follows) this.live = Math.max(this.live, this.cloud.stays + 3 + wait + last);
  }
  // Add cloud along a world segment, r m wide, unevenly, for the flow to shape. Unlike jet, which sets a fixed
  // amount and so gives a shape that never moves.
  feed(x0: number, y0: number, x1: number, y1: number, r: number, cloud: number) {
    if (!this.ok || this.sooty || cloud <= 0) return;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0, y0), ay: this.v(x0, y0), bx: this.u(x1, y1), by: this.v(x1, y1), r: r / this.big, vx: 0, vy: 0, heat: 0, smoke: cloud, push: 0, set: 0, rough: 0.7, sharp: 1, fuel: 0, air: false, dye: true });
    this.live = Math.max(this.live, this.cloud.stays + 3);
  }
  // Release cold gas along a world segment, r m wide: chill (fog, in air) and cloud (the gas itself, in vacuum).
  // In a carried window it is laid one step upwind, so the stream is continuous rather than a row of puffs.
  chill(x0: number, y0: number, x1: number, y1: number, r: number, cold: number, cloud = 0) {
    if (!this.ok || (cold <= 0 && cloud <= 0)) return;
    x1 += this.rvx * this.h0; y1 += this.rvy * this.h0;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0, y0), ay: this.v(x0, y0), bx: this.u(x1, y1), by: this.v(x1, y1), r: r / this.big, vx: 0, vy: 0, heat: -cold, smoke: this.sooty ? 0 : cloud, push: 0, set: 0, rough: 0.7, sharp: 1, fuel: 0, air: false, dye: true });
    this.live = Math.max(this.live, 4);
  }
  // Chill the air along a world segment toward cold (how: blend strength), leaving velocity alone. For air cooled
  // by expansion rather than by released gas.
  frost(x0: number, y0: number, x1: number, y1: number, r: number, cold: number, how: number) {
    if (!this.ok || cold <= 0) return;
    const lx = this.rvx * this.h0, ly = this.rvy * this.h0;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0 + lx, y0 + ly), ay: this.v(x0 + lx, y0 + ly), bx: this.u(x1 + lx, y1 + ly), by: this.v(x1 + lx, y1 + ly), r: r / this.big, vx: 0, vy: 0, heat: -cold, smoke: 0, push: 0, set: how, rough: 0.55, sharp: 1, fuel: 0, air: false, dye: true });
    this.live = Math.max(this.live, 3);
  }
  // Reset the air along a world segment to neutral: no heat, chill or cloud (how: blend strength). Used where
  // pressure recovers behind a shock and the condensation vanishes.
  warm(x0: number, y0: number, x1: number, y1: number, r: number, how: number) {
    if (!this.ok) return;
    const lx = this.rvx * this.h0, ly = this.rvy * this.h0;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0 + lx, y0 + ly), ay: this.v(x0 + lx, y0 + ly), bx: this.u(x1 + lx, y1 + ly), by: this.v(x1 + lx, y1 + ly), r: r / this.big, vx: 0, vy: 0, heat: 0, smoke: 0, push: 0, set: how, rough: 0.5, sharp: 1, fuel: 0, air: false, dye: true });
  }
  // A burst at a world point: r m across, with heat, smoke and push (swelling, own sizes per second); wait: delay, s;
  // fuel: unburnt fuel added, which burns once lit.
  blast(x: number, y: number, r: number, heat: number, smoke: number, push: number, wait = 0, rough = 0.6, fuel = 0) {
    if (!this.ok) return;
    const u = this.u(x, y), v = this.v(x, y);
    this.puts.push({ at: this.time + wait, till: 0, ax: u, ay: v, bx: u, by: v, r: r / this.big, vx: 0, vy: 0, heat, smoke: this.sooty ? 0 : smoke, push, set: 0, rough, sharp: 1, fuel, air: true, dye: true });
    this.live = Math.max(this.live, this.cloud.stays + 3 + wait);
  }

  // An explosion at a world point. S: scale (1 = the rocket); grounded: on the ground, so nothing goes down.
  // A fireball with secondary bursts, fast streamers that curl as they slow, a dust skirt along the ground, a few
  // late pockets, then the wreck burning on. ux, uy: surface normal where it differs from the window's up.
  boom(x: number, y: number, S: number, grounded: boolean, ux = this.ux, uy = this.uy) {
    if (!this.ok) return;
    // from now on the fire burns as a wreck and leaves smoke; existing cloud stays and is blown about
    this.burns = CLOUDS.smoke; this.sooty = true; this.blown = true; this.lamp = Math.max(this.lamp, 1.6);
    this.front = { u: this.u(x + ux * (grounded ? 3 * this.big * S : 0), y + uy * (grounded ? 3 * this.big * S : 0)), v: this.v(x + ux * (grounded ? 3 * this.big * S : 0), y + uy * (grounded ? 3 * this.big * S : 0)), far: 8 * S, speed: 300 * S, left: 1 };
    const r = Math.random, B = this.big * S, cx = x + ux * (grounded ? 3 * B : 0), cy = y + uy * (grounded ? 3 * B : 0);
    // random outward direction (never downward when grounded), as a world vector
    const way = () => { const a = grounded ? Math.PI * (0.05 + 0.9 * r()) : Math.PI * 2 * r(), c = Math.cos(a), n = Math.sin(a); return [c * uy + n * ux, -c * ux + n * uy]; };
    // Fuel from the tanks: one ball at the centre and six thrown further. The centre ignites, hot enough to light the
    // rest and with a kick to spread it; a few more bursts follow; then burning fuel streamers.
    this.blast(cx, cy, 12 * B, 0, 0, 0, 0, 0.9, 1.5);
    for (let i = 0; i < 6; i++) { const [dx, dy] = way(), d = (7 + 9 * r()) * B; this.blast(cx + dx * d, cy + dy * d, (5 + 4 * r()) * B, 0, 0, 0, 0, 1, 1.1); }
    this.blast(cx, cy, 6.5 * B, 1.5, 0, 40, 0, 1);
    for (let i = 0; i < 4; i++) { const [dx, dy] = way(), d = (5 + 8 * r()) * B; this.blast(cx + dx * d, cy + dy * d, (3 + 3 * r()) * B, 1.2, 0, 20, 0.02 + r() * 0.14, 1); }
    for (let i = 0; i < 11; i++) { const [dx, dy] = way(), v = (130 + 150 * r()) * B, wide = (1.1 + 1.3 * r()) * B, wait = 0.03 + r() * 0.1; this.blast(cx + dx * 9 * B, cy + dy * 9 * B, wide * 2.2, 0, 0, 0, wait, 0.8, 0.9); this.jet(cx + dx * 4 * B, cy + dy * 4 * B, cx + dx * 13 * B, cy + dy * 13 * B, wide, dx * v, dy * v, 1.4, 0, 0.85, wait, 0.14 + 0.2 * r()); }
    if (grounded) for (const side of [-1, 1]) { const tx = uy * side, ty = -ux * side, gx = x + ux * 1.6 * B, gy = y + uy * 1.6 * B; this.jet(gx + tx * 6 * B, gy + ty * 6 * B, gx + tx * 17 * B, gy + ty * 17 * B, 2.2 * B, tx * 125 * B, ty * 125 * B, 0.3, 1.3, 0.8, 0, 0.22); }
    // late pockets of fuel igniting where they landed
    for (let i = 0; i < 3; i++) { const [dx, dy] = way(), d = (6 + 13 * r()) * B, wait = 0.35 + 0.7 * r(); this.blast(cx + dx * d, cy + dy * d, 4.5 * B, 0, 0, 0, wait - 0.05, 1, 1.2); this.blast(cx + dx * d, cy + dy * d, 3 * B, 1.3, 0, 16, wait, 1); }
    if (grounded) for (let i = 0; i < 3; i++) { const o = (r() - 0.5) * 18 * B, fx = x + uy * o + ux * 1.5 * B, fy = y - ux * o + uy * 1.5 * B; this.jet(fx, fy, fx + ux * 2 * B, fy + uy * 2 * B, (2 + 2 * r()) * B, ux * 12 * B, uy * 12 * B, 0.95, 0.5, 0.22, 0.3 + r() * 0.5, 4 + 4 * r()); }
  }

  // GPU timing: when on, each step and draw is timed with a query; results (ms) are collected into spent
  // a frame or two later.
  timing = false; spent: { step: number[]; draw: number[] } = { step: [], draw: [] };
  private timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null | undefined;
  private timings: { q: WebGLQuery; what: 'step' | 'draw' }[] = [];
  private timed<T>(what: 'step' | 'draw', go: () => T): T {
    const gl = this.gl;
    if (this.timer === undefined) this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    const T = this.timer;
    if (!this.timing || !T) return go();
    // collect finished queries, discarding them if the GPU was disjoint
    const lost = gl.getParameter(T.GPU_DISJOINT_EXT);
    this.timings = this.timings.filter(({ q, what }) => {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
      if (!lost) this.spent[what].push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
      return false;
    });
    const q = gl.createQuery()!;
    gl.beginQuery(T.TIME_ELAPSED_EXT, q);
    const out = go();
    gl.endQuery(T.TIME_ELAPSED_EXT);
    this.timings.push({ q, what });
    return out;
  }
  // air: atmospheric density, 0 to 1 (0: nothing rises, no drag, smoke doesn't linger)
  step(dt: number, air: number) { this.timed('step', () => this.work(dt, air)); }
  private work(dt: number, air: number): boolean {
    if (!this.ok || this.live <= 0) { this.puts.length = 0; this.ax += this.panned; this.panned = 0; return false; }
    const gl = this.gl, h = Math.min(dt, 1 / 30), a = Math.min(1, Math.max(0, air)), size = [this.wm, this.hm], per = [h / this.wm, h / this.hm], cell = this.wm / this.gx, grid = [this.gx * this.fine, this.gy * this.fine];
    this.time += h; this.live -= h; this.ax += this.avx * h; this.ay += this.avy * h;
    // off screen for over 60 frames: don't step, and drop inputs that are due
    if (this.unseen > 60) { this.puts = this.puts.filter((p) => p.at > this.time); return false; }
    if (!this.choose(this.follows ? 0 : Math.round(this.panned / cell), h)) this.rects = null;
    { const st = this.stats; st.of = this.tx * this.ty; st.on = this.rects ? this.on.reduce((a, b) => a + b, 0) : st.of; st.rects = this.rects ? this.rects.length : 1; st.late = this.steps - this.seenAt; }
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
    // apply this frame's inputs; delayed ones are kept
    let n = 0, bright = 0;
    const K = this.cloud, B = this.burns;
    gl.enable(gl.BLEND); gl.enable(gl.SCISSOR_TEST);
    for (const p of this.puts) {
      if (p.at > this.time) { this.puts[n++] = p; continue; }
      if (p.till > this.time) this.puts[n++] = p;
      if (p.set > 0) bright = Math.max(bright, p.heat * Math.min(1, p.set * 1.2));
      // scissor to the input's reach; covering the whole grid per input dropped frames with many burning pieces
      const far = p.r * (p.sharp > 1 ? 1.9 : 3), u0 = Math.min(p.ax, p.bx) - far / this.wm, u1 = Math.max(p.ax, p.bx) + far / this.wm, v0 = Math.min(p.ay, p.by) - far / this.hm, v1 = Math.max(p.ay, p.by) + far / this.hm;
      const clip = (t: Tex) => { const x0 = Math.max(0, Math.floor(u0 * t.w)), y0 = Math.max(0, Math.floor(v0 * t.h)); gl.scissor(x0, y0, Math.max(0, Math.min(t.w, Math.ceil(u1 * t.w)) - x0), Math.max(0, Math.min(t.h, Math.ceil(v1 * t.h)) - y0)); };
      const u = { a: [p.ax, p.ay], b: [p.bx, p.by], size, r: p.r, set: p.set, rough: p.rough, sharp: p.sharp, seed: (p.ax * 91.7 + p.ay * 37.3 + this.time * 13.1) % 100 };
      if (p.set > 0) {
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);   // leave existing smoke alone
        gl.colorMask(true, true, false, false);   // and leave fuel alone when setting velocity
        if (p.air) { clip(this.vel.a); this.run('put', this.vel.a, { ...u, out_: 0, val: [p.vx, p.vy, 0, 0] }); }
        gl.colorMask(true, true, true, true);
        if (p.dye) { clip(this.dye.a); this.run('put', this.dye.a, { ...u, out_: 0, val: [p.heat, p.smoke, 0, 0] }); }
      } else {
        gl.blendFunc(gl.ONE, gl.ONE);
        if (p.push > 0) { clip(this.vel.a); this.run('put', this.vel.a, { ...u, out_: p.push * p.r * 0.5, val: [0, 0, 0, 0] }); }   // an immediate outward kick; swelling does the rest
        if (p.fuel > 0) { gl.colorMask(false, false, true, false); clip(this.vel.a); this.run('put', this.vel.a, { ...u, out_: 0, val: [0, 0, p.fuel, 0] }); gl.colorMask(true, true, true, true); }   // fuel lives in the velocity texture's blue channel
        clip(this.dye.a); this.run('put', this.dye.a, { ...u, out_: 0, val: [p.heat, p.smoke, p.push, 0] });
      }
    }
    this.puts.length = n;
    const fr = this.front;
    if (fr) {
      // expand, slow and weaken; the knock starts at 45 m/s
      fr.far += fr.speed * h; fr.speed = Math.max(140, fr.speed * Math.exp(-h * 1.5)); fr.left *= Math.exp(-h * 3.4);
      if (fr.left < 0.04 || fr.far > Math.max(this.wm, this.hm)) this.front = null;
      else {
        const wide = 2.5 + fr.far * 0.03, r = (fr.far + wide * 3) / this.wm, rv = (fr.far + wide * 3) / this.hm, t = this.vel.a;
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.scissor(Math.max(0, Math.floor((fr.u - r) * t.w)), Math.max(0, Math.floor((fr.v - rv) * t.h)), Math.ceil(2 * r * t.w) + 1, Math.ceil(2 * rv * t.h) + 1);
        this.run('front', t, { mid: [fr.u, fr.v], size, far: fr.far, wide, knock: 45 * fr.left });
        // where the front meets the ground on each side: raise a little hot dust
        if (this.solid && fr.v - this.base < fr.far / this.hm) {
          const out = Math.sqrt(Math.max(0, fr.far * fr.far - ((fr.v - this.base) * this.hm) ** 2)) / this.wm, d = this.dye.a;
          for (let side = -1; side <= 1; side += 2) {
            const pu = fr.u + side * out, pv = this.base + 1.4 / this.hm, pr = 2.2 + fr.far * 0.02;
            gl.scissor(Math.max(0, Math.floor((pu - (pr * 3) / this.wm) * d.w)), Math.max(0, Math.floor((pv - (pr * 3) / this.hm) * d.h)), Math.ceil(((pr * 6) / this.wm) * d.w) + 1, Math.ceil(((pr * 6) / this.hm) * d.h) + 1);
            this.run('put', d, { a: [pu, pv], b: [pu, pv], size, r: pr, set: 0, rough: 0.8, sharp: 1, seed: (pu * 57.3 + this.time * 9.1) % 100, out_: 0, val: [0.12 * fr.left, 0, 0, 1.1 * fr.left] });
          }
        }
        // same along hills: find the point each side where the terrain is at the front's radius
        else if (this.walled && this.floor) {
          const cx = this.ax + (fr.u - 0.5) * this.wm, cy = this.ay + (fr.v - this.base) * this.hm, d = this.dye.a, pr = 2.2 + fr.far * 0.02, f = this.floor;
          if (Math.abs(f(cx) - cy) < fr.far) for (let side = -1; side <= 1; side += 2) {
            let px = NaN, py = 0;
            for (let o = 1.5; o <= fr.far; o += 1.5) { const x = cx + side * o, y = f(x); if (Math.hypot(x - cx, y - cy) >= fr.far) { px = x; py = y + 1.4; break; } }
            if (Number.isNaN(px)) continue;
            const pu = this.u(px, py), pv = this.v(px, py);
            gl.scissor(Math.max(0, Math.floor((pu - (pr * 3) / this.wm) * d.w)), Math.max(0, Math.floor((pv - (pr * 3) / this.hm) * d.h)), Math.ceil(((pr * 6) / this.wm) * d.w) + 1, Math.ceil(((pr * 6) / this.hm) * d.h) + 1);
            this.run('put', d, { a: [pu, pv], b: [pu, pv], size, r: pr, set: 0, rough: 0.8, sharp: 1, seed: (pu * 57.3 + this.time * 9.1) % 100, out_: 0, val: [0.12 * fr.left, 0, 0, 1.1 * fr.left] });
          }
        }
      }
    }
    this.lamp += (bright - this.lamp) * (1 - Math.exp(-h / (bright > this.lamp ? 0.2 : 0.8)));   // flame light on the cloud follows input brightness: up over ~0.2 s, down over ~0.8 s
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    // carried: shift contents through the window by how far it has moved since the last step
    const shift = [0, 0], windy = this.follows ? 1 : 0;
    let blow = 0;
    if (this.follows) {
      // shift by whole cells and carry the remainder: sub-cell shifts blur everything every step and wipe out small
      // eddies at speed
      const sw = this.big * this.wm, sh = this.big * this.hm, sx = (this.owx * this.uy - this.owy * this.ux) / sw, sy = (this.owx * this.ux + this.owy * this.uy) / sh;
      shift[0] = Math.round(sx * this.gx) / this.gx; shift[1] = Math.round(sy * this.gy) / this.gy;
      const rx = (sx - shift[0]) * sw, ry = (sy - shift[1]) * sh;
      this.owx = rx * this.uy + ry * this.ux; this.owy = -rx * this.ux + ry * this.uy;
      this.dx -= shift[0] * this.wm; this.dy -= shift[1] * this.hm; this.h0 = h;
      blow = Math.hypot(this.rvx, this.rvy) / this.big;
    } else if (this.panned) {
      const cells = Math.round(this.panned / cell);
      if (cells) {
        const by = cells / this.gx;
        shift[0] = -by; this.ax += cells * cell; this.panned -= cells * cell; this.pannedBy += cells;
        for (const p of this.puts) { p.ax -= by; p.bx -= by; }
        if (this.front) this.front.u -= by;
      }
    }
    const drift = [this.dx, this.dy], rising = LIFT * a * (this.follows ? 0.35 : 1), D = this.dial, cools = D.cool > 0 ? D.cool : B.cool;
    this.zone = this.rects;
    if (this.zone) gl.enable(gl.SCISSOR_TEST);
    this.run('spin', this.curl, { vel: this.vel.a });
    this.run('force', this.vel.b, { vel: this.vel.a, curl: this.curl, dye: this.dye.a, dt: h, swirl: SWIRL * (0.3 + 0.7 * a) * D.wild, lift: rising, sink: K.sink * D.falls, rise: K.rise, carry: this.carried, hush: HUSH, boil: BOIL * (0.3 + 0.7 * a) * D.wild, rough: 1.6 * (0.25 + 0.75 * a) * D.wild, gale: GALE * blow * Math.max(0, D.wild - 1), drift, time: this.time, size }); this.swap(this.vel);
    this.run('spread', this.div, { vel: this.vel.a, dye: this.dye.a, cell });
    this.run('ease', this.prs.b, { src: this.prs.a, keep: 0.8 }); this.swap(this.prs);
    for (let i = 0; i < ROUNDS; i++) { this.run('press', this.prs.b, { prs: this.prs.a, div: this.div, coarse: COARSE }); this.swap(this.prs); }
    this.run('level', this.vel.b, { prs: this.prs.a, vel: this.vel.a, coarse: COARSE }); this.swap(this.vel);
    this.run('move', this.vel.b, { vel: this.vel.a, dye: this.dye.a, per, shift, windy, dt: h, slow: K.slow * a, keep: Math.exp(-h * (0.06 + 0.4 * a)), fade: Math.exp(-h * FADE), rate: BURN * (0.25 + 0.75 * a), catch_: CATCH, rich: RICH }); this.swap(this.vel);
    this.run('carry', this.dye.b, { vel: this.vel.a, dye: this.dye.a, per, size, shift, drift, windy, gush: (D.gush * (1 - a) * h) / 0.12, gushy: D.gush * (1 - a), thaw: Math.exp(-h / (K.thaw * D.lasts)), melt: (K.melt / D.lasts) * h, time: this.time, dt: h, mixing: B.mix * a, wet: B.wet * a, swell: B.swell / 0.12, carry: this.carried, hush: HUSH, bloom: (0.5 * this.carried * h) / 0.12, yield_: HEAT, room: ROOM / 0.12, cool: ((B.quench * B.cool) / cools) * h, soot: B.makes * (0.35 + 0.65 * a), sooty: this.sooty ? 1 : 0, keep: [Math.exp(-h / cools), Math.exp(-h / (D.thin + (K.stays - D.thin) * a)), Math.exp(-h / 0.12), Math.exp(-h / (1.2 + (CLOUDS.smoke.stays - 1.2) * a))] }); this.swap(this.dye);
    this.run('light', this.lightmap, { dye: this.dye.a, grid, size, drift, frost: FROST, time: this.time, lit: K.lit, lamp: this.lamp, lampAt: this.walled ? [this.lampU, this.lampV] : [0.5, this.solid ? this.base : 0], lump: K.lump, lumpy: K.lumpy, shadow: K.shadow });
    if (this.sooty) this.run('dusk', this.duskmap, { dye: this.dye.a, grid, size });
    this.sense();
    this.zone = null; this.steps++;
    return true;
  }

  // Size the canvas to the screen (w by h CSS px at dpr), capped at MOST pixels, and clear it. Returns false if
  // there is nothing to draw on.
  begin(w: number, h: number, dpr: number): boolean {
    this.used = false; this.dirty[0] = this.dirty[1] = 1e9; this.dirty[2] = this.dirty[3] = -1e9;
    if (!this.ok) return false;
    const gl = this.gl, d = dpr * Math.min(1, Math.sqrt(MOST / Math.max(1, w * dpr * h * dpr))), cw = Math.max(1, Math.round(w * d)), ch = Math.max(1, Math.round(h * d));
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    if (gl.drawingBufferWidth !== cw || gl.drawingBufferHeight !== ch) return false;   // the browser gave a smaller buffer: draw nothing rather than misplace it
    this.cw = cw; this.ch = ch; this.dpr = d;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return true;
  }
  // scissor to a screen-space box; false if it is off screen
  private box(x0: number, y0: number, x1: number, y1: number): boolean {
    const gl = this.gl, d = this.dpr;
    x0 = Math.max(0, Math.floor(x0 * d)); x1 = Math.min(this.cw, Math.ceil(x1 * d)); y0 = Math.max(0, Math.floor(y0 * d)); y1 = Math.min(this.ch, Math.ceil(y1 * d));
    if (x1 <= x0 || y1 <= y0) return false;
    const m = this.dirty; m[0] = Math.min(m[0], x0); m[1] = Math.min(m[1], y0); m[2] = Math.max(m[2], x1); m[3] = Math.max(m[3], y1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cw, this.ch);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, this.ch - y1, x1 - x0, y1 - y0);
    return true;
  }
  // Draw the fire as cam sees it. cols: the flame's six colours, coolest to hottest.
  draw(cam: Cam, cols: Rgb[]) {
    if (!this.ok || this.live <= 0) return;
    this.timed('draw', () => this.drawn(cam, cols));
  }
  private drawn(cam: Cam, cols: Rgb[]) {
    const gl = this.gl;
    // screen to window: inverse camera transform, then world to window
    const det = cam.m11 * cam.m22 - cam.m12 * cam.m21, i11 = cam.m22 / det, i12 = -cam.m12 / det, i21 = -cam.m21 / det, i22 = cam.m11 / det;
    const sw = this.big * this.wm, sh = this.big * this.hm, A = this.uy / sw, B = -this.ux / sw, D = this.ux / sh, E = this.uy / sh;
    const ux = A * i11 + B * i21, uy = A * i12 + B * i22, vx = D * i11 + E * i21, vy = D * i12 + E * i22;
    const m = this.m;
    m[0] = ux; m[1] = vx; m[2] = 0; m[3] = uy; m[4] = vy; m[5] = 0; m[8] = 1;
    m[6] = 0.5 - (this.ax * this.uy - this.ay * this.ux) / sw - ux * cam.tx - uy * cam.ty;
    m[7] = this.base - (this.ax * this.ux + this.ay * this.uy) / sh - vx * cam.tx - vy * cam.ty;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 4; i++) {
      const du = ((i & 1) - 0.5) * sw, dv = ((i >> 1) - this.base) * sh, wx = this.ax + this.uy * du + this.ux * dv, wy = this.ay - this.ux * du + this.uy * dv;
      const sx = cam.m11 * wx + cam.m12 * wy + cam.tx, sy = cam.m21 * wx + cam.m22 * wy + cam.ty;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    const d = this.dpr;
    if (Math.min(this.cw, Math.ceil(x1 * d)) <= Math.max(0, Math.floor(x0 * d)) || Math.min(this.ch, Math.ceil(y1 * d)) <= Math.max(0, Math.floor(y0 * d))) { this.unseen++; return; }
    this.unseen = 0;
    // where to draw: the whole window, or only the tiles that were worked on (elsewhere there's nothing: see TILE)
    const spots: number[][] = [];
    if (!this.rects) spots.push([x0, y0, x1, y1]);
    else for (const r of this.rects) {
      let sx0 = Infinity, sy0 = Infinity, sx1 = -Infinity, sy1 = -Infinity;
      for (let i = 0; i < 4; i++) {
        const u = Math.min(1, (r[i & 1 ? 2 : 0] * TILE) / this.gx), v = Math.min(1, (r[i >> 1 ? 3 : 1] * TILE) / this.gy), du = (u - 0.5) * sw, dv = (v - this.base) * sh, wx = this.ax + this.uy * du + this.ux * dv, wy = this.ay - this.ux * du + this.uy * dv;
        const sx = cam.m11 * wx + cam.m12 * wy + cam.tx, sy = cam.m21 * wx + cam.m22 * wy + cam.ty;
        sx0 = Math.min(sx0, sx); sx1 = Math.max(sx1, sx); sy0 = Math.min(sy0, sy); sy1 = Math.max(sy1, sy);
      }
      spots.push([Math.max(x0, sx0 - 1), Math.max(y0, sy0 - 1), Math.min(x1, sx1 + 1), Math.min(y1, sy1 + 1)]);
    }
    this.spots = spots;
    gl.disable(gl.BLEND);
    for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) this.flat[i * 3 + k] = cols[i][k] / 255;
    this.run('draw', null, { dye: this.dye.a, lightmap: this.lightmap, duskmap: this.duskmap, res: [this.cw, this.ch], grid: [this.gx * this.fine, this.gy * this.fine], lgrid: [(this.gx * this.fine) / LIGHT, (this.gy * this.fine) / LIGHT], size: [this.wm, this.hm], drift: [this.dx, this.dy], frost: FROST, dpr: this.dpr, time: this.time, bands: this.burns.bands, lit: this.cloud.lit, lump: this.cloud.lump, lumpy: this.cloud.lumpy, steps: Math.max(2, Math.round(this.cloud.steps)), glowing: this.cloud.glow, dark: this.cloud.dark, pale: this.cloud.pale, to: m, cols: this.flat, lineA: this.cloud.line, lineB: CLOUDS.smoke.line, line: LINE, shock: this.front ? [this.front.u, this.front.v, this.front.far, this.front.left] : [0, 0, 0, 0] });
    this.spots = null;
    gl.disable(gl.SCISSOR_TEST);
    this.used = true;
  }
  // Draw an engine flame from its heat grid (gw by gh cells, nozzle at the middle of row `row`). (a11, a21) is one
  // cell across on screen, (a12, a22) one cell along, nozzle at (x, y). cols: six RGB colours, 0 to 1. gd, gsin, gcos:
  // ground distance along the axis in cells, and its orientation. False if unsupported; the caller draws the bitmap.
  flame(heat: Float32Array, gw: number, gh: number, row: number, a11: number, a21: number, a12: number, a22: number, x: number, y: number, cols: Float32Array, alpha: number, gd: number, gsin: number, gcos: number): boolean {
    if (!this.ok || !this.smoothFloats) return false;
    const gl = this.gl;
    let t = this.grids.get(heat);
    gl.activeTexture(gl.TEXTURE0);
    if (!t) {
      t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, gw, gh);
      this.grids.set(heat, t);
    }
    gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gw, gh, gl.RED, gl.FLOAT, heat);
    // screen to grid coords, 0 to 1
    const det = a11 * a22 - a12 * a21, m = this.m;
    if (Math.abs(det) < 1e-9) return true;
    m[0] = a22 / det / gw; m[3] = -a12 / det / gw; m[6] = 0.5 - (a22 * x - a12 * y) / det / gw;
    m[1] = -a21 / det / gh; m[4] = a11 / det / gh; m[7] = row / gh - (-a21 * x + a11 * y) / det / gh;
    m[2] = 0; m[5] = 0; m[8] = 1;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 4; i++) { const lx = ((i & 1) - 0.5) * gw, ly = (i >> 1) * gh - row, sx = a11 * lx + a12 * ly + x, sy = a21 * lx + a22 * ly + y; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); }
    if (!this.box(x0, y0, x1, y1)) return true;
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX);   // MAX blend, so the flame's dark edge doesn't darken hotter fire beneath
    this.run('jet', null, { heat: { t, f: null as unknown as WebGLFramebuffer, w: gw, h: gh }, res: [this.cw, this.ch], grid: [gw, gh], dpr: this.dpr, bands: JET, alpha, time: this.clock, row, cut: new Float32Array([gcos > 0.05 ? gd : 1e9, gsin, gcos]), to: m, cols });
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    this.used = true;
    return true;
  }
  private clock = 0;
  // animation clock for the flame streaks, independent of the simulation
  tick(dt: number) { this.clock = (this.clock + dt) % 1000; }
}
const LINE = new Float32Array([0.655, 0.71, 0.725]);   // the rocket's line colour, also used for cloud edges

