import type { Cam } from './fx';

// Fire that moves as fire does: the flame an engine throws against the ground, and what's blown up. Not specks and
// not pictures of fire: a patch of air, worked out on the graphics card every frame (Stam's stable fluids, as
// every game's smoke is: the air carries itself along, is kept from piling up anywhere, and is spun where it
// shears), with heat and smoke carried in it. Hot gas rises, cools, and what it cools to is smoke; a blast is air
// made from nothing at a point, so everything round it is pushed out; the ground is solid, so what's driven down
// at it goes out along it and rolls up. In a vacuum there's nothing to rise through or to stir it.
//
// Fast air is slowed by the still air it runs into, and cooled by it, the faster the more: so an engine's blast
// along the ground is a thin, quick sheet by the rocket and a slow rolling cloud far from it.
// What heat leaves as it cools is cloud, and what cloud depends on where: by a pad, steam (the water under it),
// pale; from something blown up, smoke, dark; off bare ground, dust.
// By a pad the ground is wet: the flame is put out against it within a few metres of where it strikes, and what it
// was is steam, which is water gone to gas and takes up far more room than it did: so the cloud swells from where
// it's made, its edges bulge, and (it's hot) it climbs. Most of what's seen of a launch is that, not fire.
// How it begins is its own thing, and only how it begins. An engine lit in still air has nothing yet to throw its
// steam with: left to itself, the first of it swelled where it was made, two smooth domes either side of the
// rocket, like dough. So for the first second or so after an engine lights (start), and fading out over it: the
// first steam is thrown hard along the ground before there's any thrust to speak of (kick); the air along the
// ground is driven outward further than the flame reaches, and steam made all along it, as far as the blast has had
// time to get since it lit (carry: so it runs out from the foot of the jet; it isn't just there); going that
// fast it neither swells nor climbs, it streaks out low, and swells where it's stopped; and the sheet flaps and
// surges, so it leaves in puffs (unsteady). After that none of it is there: the cloud forms as its other
// numbers say, exactly as it did before any of this was added. (It was added first for the whole of a burn, and
// that was a different cloud: a low streak with wisps at its ends, whatever its numbers said.)
// And a cloud's seen by the light on it, not by how much of it there is: lit from up and to the left (a pad's
// floodlights), so each bulge has a pale side and a side in its own shadow, and what's behind thick cloud is
// darker again (the light's lost going through it); and lit orange from below by the flame, near it.
//
// What's blown up burns: it isn't heat put there and left to cool. There's fuel in the air (what was in the
// rocket's tanks, thrown out as a cloud by the first of the blast), carried by the air as heat and smoke are. Where
// it's hot enough it burns, and burning is what makes the heat, and the room the hot gas takes (so it swells, and
// throws the rest of the fuel further out). It burns fastest where it's thin, at its edge, where there's air to
// burn in: the middle of the cloud is too rich to, till it's been thrown out and thinned. So the fire eats in from
// outside, rolls, feeds itself for a second or two, and goes out when there's nothing left of it to burn.
// And its smoke is lit as the cloud is: by the light from up and to the left, a little; by the fire in it and under
// it, mostly, on whatever of it faces the fire.
//
// A blast has a front: the air it has just hit, going out from it far faster than anything it throws (300 m/s at
// first, slowing). It isn't drawn as a ring. It's a place in the air, further out every frame, and what it does
// there is what's seen: the air it passes is knocked outward (so cloud that was standing there jumps away from
// the blast as the front goes through it), the ground under it is swept (a skirt of dirt, raised where the front
// meets it and left behind), and the air just behind it clouds over for a moment (it's been squeezed and let go:
// a thin pale shell, ragged, gone a tenth of a second later). By 150 m out it's spent.
//
// There are two clouds in it, kept apart: the pale one an engine raises (steam, or dust), and the dark smoke a
// wreck's fire leaves. So something blown up where an engine has been burning goes off in the cloud that's there:
// the blast throws that cloud aside as it throws the air (it's the same air), its own smoke comes up dark through
// it, and its fire lights it from inside. From then on the fire in the window is the wreck's: it burns as a wreck
// does, not as a flame against a wet pad.
//
// The patch is a window on the world: so many metres across and up, standing on the ground where an engine is
// burning or centred on what blew up, its up the ground's up. One window at a time: it's put where it's needed, and
// what was in it before is gone.
//
// An engine's own flame (plume.ts: a small grid of heat, its shape set in the panel) is drawn here too, the same
// way and on the same canvas: the grid is stretched six times over on the screen by the pad, and as a picture that
// was a blur; as heat, its bands are sharp there too. Fine streaks are run down it as it's drawn, so it's a jet of
// gas and not a smooth shape.
//
// Drawn sharp at any size (nothing here is a soft dot): heat in the flame's own six colours, each from where the
// heat crosses a line; cloud and smoke shaded by the light on them, in a few tones stepped one into the next, with
// a faint line at their edge. It's drawn on a canvas of its own the size of the flight's, for the flight to lay
// under the rocket.
//
// What it costs is the drawing, not the working out (a frame of the air is a fifth of what a frame of the picture
// was): every point of a big screen, sixty or a hundred and twenty times a second. So what's worked out per point
// of the screen is kept to what has to be: its heat's colour and its cloud's edge. How the light falls on the
// cloud (its slopes, what's between it and the light, the flame's glow) changes over metres, not over pixels: it's
// worked out once a step on a small picture of its own (LIGHT cells to one of the heat's), and read from there.
// Where there's nothing, nothing is worked out at all; the air is gone on at most sixty times a second however
// fast the screen is; and not at all while the window's off the screen.
//
// Heat can be below nothing: cold. Air chilled under its dew point is fog (by gas let out of a tank, or by the drop
// in pressure behind a shock): heavier than the air round it, so it falls down a rocket's side and runs out along
// the ground; and gone as it warms. In no air there's no fog to make: gas let out there is seen as itself, a cloud
// that goes every way at once and thins to nothing.
//
// And there are two of these. The one on the ground, as above. And a smaller one the rocket carries with it (air,
// at the bottom of this file): the air round the rocket itself, for what it lets out and what forms on it in
// flight. The air isn't carried: it's left behind, so in that window it blows back past the rocket at the
// rocket's speed. In no air, what's let out goes on as it was going, and stays by a rocket that's coasting.
//
// Sizes are in metres and speeds in metres a second, in the window's own frame (across, up).
//
// (Mission Control's, flight/fire.ts there, with one thing added for the game: walls. There the only solid thing is
// the ground, a level line across the window. Here the window can be given a picture of what's solid in it, cell by
// cell (wall, below): hills, and a pad standing in the air. Everything the ground does to the air, a wall does: none
// goes into it, what's driven at it goes out along it, nothing is carried through it, nothing's put inside it. So an
// engine's exhaust runs down a slope and off the end of a pad, and a blast is thrown back off a hillside. With no
// walls given, it's exactly as it was.)

const GX = 768, GY = 384;   // the grid the air's worked out on, cells across and up
const DYE = 3;              // heat and smoke are kept this many times finer than that
const LIGHT = 2;            // and how the light falls on the cloud, this many times coarser than them
const ROUNDS = 22;          // how many times the pressure's gone over, a frame
const COARSE = 2;           // the pressure's worked out on a grid this many times coarser than the air's: it's a smooth
                            // thing, and its 22 rounds were two thirds of the air's time. 1: on the air's own grid
const SWIRL = 14;           // how hard it's spun where it shears
const LIFT = 24;            // how hard heat rises, m/s² at heat 1, in air (and smoke, a little: it's still warm)
const BOIL = 70;            // how hard hot gas churns, m/s² at heat 1
// Fuel, burning: how hot it has to be to catch; how fast it burns, a second, where there's air enough; how much of
// it is too much to burn well (the middle of a cloud of it); how much heat a measure of it makes, and how much room
// (how many times its own); and how fast what's unburnt thins away
const HUSH = 28;            // the speed (m/s) at which a cloud going by has half the swelling and rising it would have standing still
const CATCH = 0.3, BURN = 5.5, RICH = 1.5, HEAT = 1.45, ROOM = 2.2, FADE = 0.2;
const MOST = 6e6;            // the most pixels its own canvas has (a bigger screen: it's drawn smaller and stretched, which bands survive)
const JET = 0.45;           // how flat an engine's own flame is drawn: 1 hard bands of colour, 0 shaded smoothly from one to the next
// Cold. Heat below nothing is air chilled under its dew point (by gas let out of a tank, or by the drop in pressure
// behind a shock): and chilled air is fog. It's heavier than the air round it, so it falls and runs out along the
// ground; it warms as it mixes, and as it warms the fog is gone, from its thin edges first. Nothing else is kept
// for it: the one number that says how hot says how cold, and the fog is drawn from that.
const FROST = 2.6;          // how thick a fog a chill of 1 is drawn as (as much cloud)
const GRIP = 300;           // how fast what's in a carried window is brought to rest by the air, a second, in air of density 1
const GALE = 0.8;           // how hard fire in a carried window is torn by the air going by: m/s² for each m/s of it, at a stirring of 2

export type Rgb = [number, number, number];
// What heat leaves behind it, by where the fire is: smoke (something blown up), steam (an engine on a pad), dust
// (an engine over bare ground). Each kind's numbers:
//   how heat goes there   cool, seconds for it to fall to a third; quench, what it loses a second besides (so a
//                         flame ends, it doesn't trail off for ever); mix, how much faster it cools for each m/s
//                         it's going (it's mixing with cold air); slow, how that air slows it, the same way; wet,
//                         how much faster it's gone at the ground (water there)
//   what it leaves        makes, how much cloud; swell, how much room that takes up; rise, how much of heat's own
//                         rising it has; stays, seconds it lasts
//   an engine there       blast, how hard its exhaust is driven out along the ground (1: as fast as it's worked
//                         out; more, the cloud goes further and wider)
//   as an engine lights   for start seconds after, fading: kick, how hard the very first of it is thrown; carry,
//                         how far the sheet along the ground takes the cloud with it (1: five nozzle-widths), and
//                         how much swelling and rising are held back while it's fast; unsteady, how much that
//                         sheet flaps and surges
//   the strip             the steam made along that sheet while it carries (so, nothing with carry at 0). Left to
//                         itself it's a bar, one height and one thickness and the same every frame: taper, how
//                         much lower and thinner it gets toward its far end (1: a third the height, and fading
//                         out); soft, how much of it is fed in for the air to shape, not forced to an amount
//                         (1: all of it); patchy, how much it comes off the ground in patches, with gaps
//   how it's drawn        bands, how flat the fire's colours (1 hard bands, 0 shaded smoothly); lit, whether the
//                         pale cloud is drawn at all (smoke's own is always: it's lit as the cloud is, in colours
//                         of its own); dark and pale, the cloud's colour out of the light and in it; lump, how
//                         big its billows, metres across; lumpy, how deep (0: smooth); shadow, how much light is
//                         lost going through it; steps, how many tones it's shaded in; glow, how strongly the
//                         flame lights it; line, how strong the line at its edge
//   cold in it            thaw, seconds a chill takes to fall to a third; melt, what it loses a second besides (so
//                         a wisp ends); sink, how much of heat's rising it has, downward
// Steam's numbers and its two colours can be changed as it's looked at (the plume's panel in the flight, T: Steam),
// and what's changed is kept on this machine.
export type Cloud = 'smoke' | 'steam' | 'dust' | 'vapor';
export type Kind = { cool: number; quench: number; mix: number; slow: number; wet: number; makes: number; swell: number; rise: number; stays: number; bands: number; blast: number; start: number; carry: number; unsteady: number; kick: number; taper: number; soft: number; patchy: number; lump: number; lumpy: number; shadow: number; steps: number; glow: number; lit: number; dark: Float32Array; pale: Float32Array; line: number; thaw: number; melt: number; sink: number };
const none = new Float32Array(3);   // (smoke's own two colours are in how it's drawn, below: it has none here)
const CLOUDS: Record<Cloud, Kind> = {
  smoke: { cool: 0.62, quench: 0.12, mix: 0.02, slow: 0.02, wet: 0, makes: 0.6, swell: 0, rise: 0.1, stays: 4.5, bands: 0.8, blast: 1, start: 0.8, carry: 0, unsteady: 0, kick: 0, taper: 0, soft: 0, patchy: 0, lump: 10, lumpy: 0, shadow: 0, steps: 5, glow: 0, lit: 0, dark: none, pale: none, line: 0.14, thaw: 2, melt: 0.3, sink: 0.4 },
  // (the steam's numbers were set by eye in the panel and copied out of it: they're a look, not a sum)
  steam: { cool: 0.36, quench: 0.5, mix: 0.04, slow: 0.018, wet: 4, makes: 1.3, swell: 0.8, rise: 0.17, stays: 7, bands: 0.32, blast: 1, start: 1.6, carry: 0, unsteady: 1, kick: 1.65, taper: 0.88, soft: 1, patchy: 0.67, lump: 6, lumpy: 0.59, shadow: 0.19, steps: 5, glow: 1.35, lit: 1, dark: new Float32Array([0.16, 0.19, 0.26]), pale: new Float32Array([0.9, 0.92, 0.95]), line: 0.1, thaw: 4, melt: 0.1, sink: 0.6 },
  dust: { cool: 0.5, quench: 0.25, mix: 0.03, slow: 0.03, wet: 0, makes: 0.9, swell: 0.4, rise: 0.14, stays: 5, bands: 0.32, blast: 1, start: 0.8, carry: 0, unsteady: 0, kick: 0, taper: 0, soft: 0, patchy: 0, lump: 14, lumpy: 0.5, shadow: 0.16, steps: 5, glow: 0.5, lit: 1, dark: new Float32Array([0.17, 0.14, 0.12]), pale: new Float32Array([0.72, 0.62, 0.48]), line: 0.1, thaw: 3.4, melt: 0.14, sink: 0.6 },
  // (the air round a rocket in flight, in the window it carries with it: what's in it is gas it lets out, cloud that
  // forms on it, and coming in fast, the air it heats. That heat is gone in a second and leaves nothing)
  vapor: { cool: 0.8, quench: 0.2, mix: 0.004, slow: 0.02, wet: 0, makes: 0, swell: 0, rise: 0, stays: 1.6, bands: 0.4, blast: 1, start: 0.8, carry: 0, unsteady: 0, kick: 0, taper: 0, soft: 0, patchy: 0, lump: 5, lumpy: 0.55, shadow: 0.05, steps: 5, glow: 0, lit: 1, dark: new Float32Array([0.34, 0.38, 0.48]), pale: new Float32Array([0.92, 0.94, 0.97]), line: 0.1, thaw: 4, melt: 0.1, sink: 0.6 },
};
export const cloudOf = (c: Cloud) => CLOUDS[c];

type Tex = { t: WebGLTexture; f: WebGLFramebuffer; w: number; h: number };
type Pair = { a: Tex; b: Tex };
type U = number | number[] | Float32Array | Tex;
// something put into it: along a line (a to b, in the window's 0..1), so wide; the air there set to a speed, or
// pushed out from it; heat, smoke, and how hard it swells
type Put = { at: number; till: number; ax: number; ay: number; bx: number; by: number; r: number; vx: number; vy: number; heat: number; smoke: number; push: number; set: number; rough: number; sharp: number; fuel: number; air: boolean; dye: boolean };   // (air, dye: whether the air's speed is written, and what's in it)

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
// (pressure outside the window is nothing, so air leaves it freely; in the ground it's the pressure of the cell above, so none goes in)
const PRESSURE_AT = `
uniform sampler2D prs;
float P(vec2 q, float c) { if (q.x < 0.0 || q.x > 1.0 || q.y > 1.0 || (ground <= 0.0 && q.y < 0.0)) return 0.0; if (solid(q)) return c; return texture(prs, q).x; }`;
// (heat to colour, for both: a grid read smoothly between its cells (so a band's edge is a curve, not steps), and
// the six colours, each from where the heat passes its mark; given back with how solid it is)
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
// (a cloud's thickness isn't even: it's in rounded lumps, of two sizes, that drift slowly up it. For the light on
// it, and for its edge)
const LUMPS = `
uniform float lump, lumpy, time; uniform vec2 size, drift;   // (drift: how far the air has gone through the window, metres: its lumps go with it)
float lumps(vec2 m) { m += drift; return 1.0 - lumpy * 0.5 + lumpy * ((1.0 - abs(2.0 * noise(m / lump + vec2(time * 0.03, -time * 0.06)) - 1.0)) * 0.78 + (1.0 - abs(2.0 * noise(m / (lump * 0.42) + vec2(-time * 0.05, -time * 0.09)) - 1.0)) * 0.22); }`;
const FS: Record<string, string> = {
  // the air carries itself along, and is slowed by the air it's in; and carries the fuel in it, which burns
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
  // and carries what's in it: heat cooling to cloud (the sooner at wet ground), the cloud swelling as it's made, then thinning; a blast's swelling dying away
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
  // what pushes it: its own spin, tightened; heat, rising; and a roughness where it's moving, so no two sides of anything are alike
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
  // how much more air is leaving each cell than coming in (less what a blast is making there)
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
  // a blast's front, where it is now: the air in a band at that distance from its middle, knocked outward
  front: `uniform vec2 mid, size; uniform float far, wide, knock;
void main() {
  if (solid(uv)) discard;
  vec2 d = (uv - mid) * size; float l = length(d) + 1e-4, w = exp(-pow((l - far) / wide, 2.0));
  o = vec4(d / l * knock * w, 0.0, 0.0);
}`,
  // something put in, along a line: added to what's there, or (set) what's there brought to it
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
  // and drawn: each point of the screen is a point of the window (to), its heat a colour, its smoke a shape
  // How the light falls on the cloud, each point of the window: how much of the light from up and to the left
  // reaches it and is turned toward whoever's looking; how much of the flame's; and how much fire there is by it.
  // Its thickness is its height off the page: so its slope is which way each part of it faces, and what faces the
  // light is pale, what faces away is dark. Then the light's own way through it: five looks back toward the light,
  // further each time, and the more cloud there is on the way the less light gets here. And the flame, a light of
  // its own at the foot of it: strongest near, on what faces it.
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
  // The same for the smoke a wreck's fire leaves: the light from up and to the left on it, and through it; and the
  // fire's, which for smoke is most of it. Sixteen looks round it, near and far: how much fire there is about, and
  // which way most of it lies. What faces that way glows; what doesn't, doesn't.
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
  // and drawn: each point of the screen is a point of the window (to), its heat a colour, its cloud a shape lit as
  // the light's picture says, and its smoke as its own says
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
  // an engine's flame: its grid of heat, each point of the screen a point of it (to); streaks run down it; nothing
  // of it past the ground (cut: how far down the grid's axis the ground is, in cells, and the ground's lie there)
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
  ok = false;      // there's a graphics card to do it on (if not, the flight draws what it used to)
  live = 0;        // seconds it'll go on with nothing more put in (0: there's nothing in it, and nothing's drawn)
  private gl!: WebGL2RenderingContext; private progs: Record<string, Prog> = {};
  private vel!: Pair; private dye!: Pair; private prs!: Pair; private div!: Tex; private curl!: Tex; private lightmap!: Tex; private duskmap!: Tex;
  private unseen = 0;   // frames since any of the window was on the screen
  readonly dirty = [0, 0, 0, 0];   // the part of its canvas drawn on this frame: left, top, right, bottom, in its own pixels
  // (a blast's front: its middle in the window, how far out it's got and how fast it's going, metres; how much is left of it, 1 to 0)
  private front: { u: number; v: number; far: number; speed: number; left: number } | null = null;
  carried = 0;     // how much of swelling and rising is held back for cloud that's going fast, just now (told by whoever's feeding it: only as an engine lights)
  blown = false;   // something's been blown up in it: its fire is a wreck's now, and drawn as fire is, whatever engine was feeding it
  // the window: where on the ground it stands (or what it's centred on), which way is up, how big, and how far up
  // it the ground is (none: under 0); how many times its true size it's all drawn; and how it's drifting
  private ax = 0; private ay = 0; private ux = 0; private uy = 1; private wm = 256; private hm = 128; private base = 0.5; private solid = false; private big = 1; private avx = 0; private avy = 0; private cloud = CLOUDS.smoke; private lamp = 0;
  // (how the fire in it burns and what it leaves: the cloud's own way, till something's blown up in it; and whether what it leaves is smoke)
  private burns = CLOUDS.smoke; private sooty = true;
  // (walls: the picture of what's solid in it, a cell of the air's grid each, if it's been given one; with them, how
  // high the hills are at an x of the world, for a blast's front to find where it meets them (floor); and where the
  // flame that lights the cloud is, across the window and up it)
  private wallTex: WebGLTexture | null = null; private noWalls!: WebGLTexture; private walled = false; floor: ((x: number) => number) | null = null; private lampU = 0.5; private lampV = 0;
  private puts: Put[] = []; private time = 0; private m = new Float32Array(9); private flat = new Float32Array(18);
  private cw = 1; private ch = 1; private dpr = 1; private grids = new WeakMap<Float32Array, WebGLTexture>(); private smoothFloats = false;
  used = false;    // anything drawn on its canvas this frame
  // A window that's carried (follow, below): how what's in it is going, in the world (in air it's still; in no air,
  // as it was going when it was let out); how far it has still to be moved through the window for that; how fast
  // the window's going through it (the wind, to whoever's riding it); how far it's gone; and the last step's length
  private follows = false; private fvx = 0; private fvy = 0; private owx = 0; private owy = 0; rvx = 0; rvy = 0; private dx = 0; private dy = 0; private h0 = 1 / 60; private rush = 1;
  // Turned from outside, as it's looked at (gas.ts): how many times as long cold lasts in it, and how many times as
  // hard it falls; how many times as much everything in it is stirred; seconds a cloud lasts in no air; and seconds
  // its heat takes to fall to a third (0: its kind's own)
  readonly dial = { lasts: 1, falls: 1, wild: 1, thin: 1.2, cool: 0, gush: 0 };   // (gush: how fast a cloud in no air swells, times its own size a second)

  // (gx by gy: the grid its air's worked out on; fine: how many times finer what's in it is kept)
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
      this.vel = two(gx, gy, gl.RGBA16F); this.prs = two(Math.ceil(gx / COARSE), Math.ceil(gy / COARSE), gl.R16F); this.div = this.tex(gx, gy, gl.R16F); this.curl = this.tex(gx, gy, gl.R16F); this.dye = two(gx * fine, gy * fine, gl.RGBA16F); this.lightmap = this.tex((gx * fine) / LIGHT, (gy * fine) / LIGHT, gl.RGBA16F); this.duskmap = this.tex((gx * fine) / LIGHT, (gy * fine) / LIGHT, gl.RGBA16F);
      // (and a picture of no walls at all, for every window that hasn't any: a sampler is never left on whatever's being drawn to)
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
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  private swap(p: Pair) { const t = p.a; p.a = p.b; p.b = t; }
  clear() {
    this.live = 0; this.puts.length = 0;
    if (!this.ok) return;
    const gl = this.gl;
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0);
    for (const t of [this.vel.a, this.vel.b, this.dye.a, this.dye.b, this.prs.a, this.prs.b, this.div, this.curl, this.lightmap, this.duskmap]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, t.w, t.h); gl.clear(gl.COLOR_BUFFER_BIT); }
  }

  // The window, put somewhere: standing on the ground at a point of it (ground), or centred on a point in the air.
  // up: the way up there. w, h: its size in metres. big: how many times its true size it's drawn (as the rocket
  // is, far out). vx, vy: how it drifts, m/s in the world. cloud: what heat leaves there.
  place(x: number, y: number, ux: number, uy: number, w: number, h: number, ground: boolean, big = 1, vx = 0, vy = 0, cloud: Cloud = 'smoke') {
    this.clear(); this.cloud = this.burns = CLOUDS[cloud]; this.sooty = cloud === 'smoke'; this.lamp = 0; this.blown = false; this.unseen = 0; this.front = null; this.carried = 0;
    this.ax = x; this.ay = y; this.ux = ux; this.uy = uy; this.wm = w; this.hm = h; this.solid = ground; this.base = ground ? 0.04 : 0.5; this.big = big; this.avx = vx; this.avy = vy;
    this.follows = false; this.fvx = this.fvy = this.owx = this.owy = this.rvx = this.rvy = this.dx = this.dy = 0; this.rush = 1;
  }
  // What's solid in the window, besides any ground: a number for every cell of the air's grid (gx across by gy up,
  // from the window's lower left), over 127 solid. Given again whenever it changes (a pad come or gone); none: no walls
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
  // (the grid a window's walls are given on, and a cell of it in metres)
  get cells(): [number, number] { return [this.gx, this.gy]; }
  // (where the flame that lights the cloud is, a point of the world: with walls, it isn't at the middle of the window's foot)
  lampAt(x: number, y: number) { this.lampU = this.u(x, y); this.lampV = this.v(x, y); }
  // (a wreck's fire out: the window is the engine's again, and what its exhaust's heat leaves is its own cloud, not smoke)
  calm() { this.burns = this.cloud; this.sooty = this.cloud === CLOUDS.smoke; this.blown = false; }
  // (done with: its graphics given back at once, not whenever the page gets round to it)
  dispose() { this.ok = false; this.live = 0; try { this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* gone already */ } }
  // (kept going for so many seconds, whether or not anything's put in it)
  wake(seconds: number) { if (this.ok) this.live = Math.max(this.live, seconds); }
  // The window carried along with something: its middle put at a point that moves (x, y), all of it drawn big
  // times its size, as what it's with is. What's in it isn't carried. In air it stays with the air, which is still:
  // so the window leaves it behind, and to whoever's riding the window it's blown back through it. In no air
  // nothing stops it: it goes on as it was going when it was let out, and falls as everything there falls (gx, gy),
  // whatever the rocket does after. (vx, vy): how the rocket's going; (sx, sy): how far the window has been moved
  // against it since last frame (the window may have been put somewhere else for another reason: that doesn't
  // blow anything about). rho: the air there. rush: how many times as fast it's all blown back as that makes it
  // (a rocket drawn many times its size, at its true speed, has the air crawl by it). Called every frame, before
  // anything's put in.
  // (ride: as it's first put somewhere: how what's in it is going to begin with)
  // (the window slid along the world by dx metres, as a view that follows a rocket slides: what's in it stays where it
  // is in the world, moved through the window by whole cells, what's left over waiting for the next step; with nothing
  // going on in it, it's simply put there. Whoever gave it walls gives them again for where it is now. x: its middle)
  pan(dx: number) { if (this.live <= 0) this.ax += dx; else this.panned += dx; }
  get x() { return this.ax; }
  private panned = 0;
  ride(vx: number, vy: number, rho: number) { const held = 1 - Math.exp(-rho * GRIP * 0.2); this.fvx = vx * (1 - held); this.fvy = vy * (1 - held); this.follows = true; }
  follow(x: number, y: number, vx: number, vy: number, sx: number, sy: number, big: number, gx: number, gy: number, rho: number, dt: number, rush = 1) {
    if (!this.ok || dt <= 0) return;
    const held = 1 - Math.exp(-rho * GRIP * dt);
    this.fvx += gx * dt; this.fvy += gy * dt; this.fvx -= this.fvx * held; this.fvy -= this.fvy * held;
    this.owx += (this.fvx - vx) * dt * rush - sx; this.owy += (this.fvy - vy) * dt * rush - sy;
    this.rvx = (vx - this.fvx) * rush + sx / dt; this.rvy = (vy - this.fvy) * rush + sy / dt;
    this.ax = x; this.ay = y; this.big = big; this.rush = rush; this.follows = true;
  }
  // (a point of the world: across the window and up it, 0 to 1)
  private u(x: number, y: number) { return ((x - this.ax) * this.uy - (y - this.ay) * this.ux) / (this.big * this.wm) + 0.5; }
  private v(x: number, y: number) { return ((x - this.ax) * this.ux + (y - this.ay) * this.uy) / (this.big * this.hm) + this.base; }
  // is a point of the world well inside it (edge: this share of its width and height in from its sides and top)
  holds(x: number, y: number, edge = 0.25) { if (!this.ok || this.live <= 0) return false; const u = this.u(x, y), v = this.v(x, y); return u > edge && u < 1 - edge && v > -0.05 && v < 1 - edge; }
  // An engine's exhaust: from one point of the world to another, r metres wide, the air there brought to a speed
  // (m/s, in the world) and to a heat, smoke with it. how: how firmly, 0 to 1. wait: seconds from now; last: and
  // for how many more it goes on (0: this frame only). heat under 0: the air's speed alone is set, and what's in
  // it (heat, cloud) is left exactly as it is. sharp: over 1, it's flat across and ends short (a jet's
  // own column), not soft-edged.
  jet(x0: number, y0: number, x1: number, y1: number, r: number, vx: number, vy: number, heat: number, smoke: number, how: number, wait = 0, last = 0, sharp = 1) {
    if (!this.ok) return;
    // (in a window that's carried, what's put in is blown back a step's worth before it's seen: so it's put that far upwind. And its speed is told against what's in the window, not against the world)
    const b = this.big, lx = this.rvx * this.h0, ly = this.rvy * this.h0;
    vx = (vx - this.fvx) * this.rush; vy = (vy - this.fvy) * this.rush; x0 += lx; y0 += ly; x1 += lx; y1 += ly;
    this.puts.push({ at: this.time + wait, till: this.time + wait + last, ax: this.u(x0, y0), ay: this.v(x0, y0), bx: this.u(x1, y1), by: this.v(x1, y1), r: r / b, vx: (vx * this.uy - vy * this.ux) / b, vy: (vx * this.ux + vy * this.uy) / b, heat, smoke: this.sooty ? 0 : smoke, push: 0, set: how, rough: sharp > 1 ? 0.15 : 0.35, sharp, fuel: 0, air: true, dye: heat >= 0 });
    // (a carried window isn't kept going by air being pushed about in it with nothing put in: its rocket does that all the time)
    if (heat >= 0 || !this.follows) this.live = Math.max(this.live, this.cloud.stays + 3 + wait + last);
  }
  // Cloud fed in along a line of the world, r metres wide: so much more of it added there this frame, unevenly, for
  // the air to do what it will with (a jet sets what's there to an amount, the same every frame: that's a shape that
  // never moves)
  feed(x0: number, y0: number, x1: number, y1: number, r: number, cloud: number) {
    if (!this.ok || this.sooty || cloud <= 0) return;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0, y0), ay: this.v(x0, y0), bx: this.u(x1, y1), by: this.v(x1, y1), r: r / this.big, vx: 0, vy: 0, heat: 0, smoke: cloud, push: 0, set: 0, rough: 0.7, sharp: 1, fuel: 0, air: false, dye: true });
    this.live = Math.max(this.live, this.cloud.stays + 3);
  }
  // Cold gas let out along a line of the world, r metres wide: so much chill added there this frame, unevenly (in
  // air that's fog: it falls, and it's gone as it warms); and so much cloud (in no air there's nothing to chill, and
  // what's seen is the gas itself, thinning as it spreads). In a window that's carried, it's laid from there upwind
  // a step's worth: blown back, that's an unbroken stream and not a row of puffs.
  chill(x0: number, y0: number, x1: number, y1: number, r: number, cold: number, cloud = 0) {
    if (!this.ok || (cold <= 0 && cloud <= 0)) return;
    x1 += this.rvx * this.h0; y1 += this.rvy * this.h0;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0, y0), ay: this.v(x0, y0), bx: this.u(x1, y1), by: this.v(x1, y1), r: r / this.big, vx: 0, vy: 0, heat: -cold, smoke: this.sooty ? 0 : cloud, push: 0, set: 0, rough: 0.7, sharp: 1, fuel: 0, air: false, dye: true });
    this.live = Math.max(this.live, 4);
  }
  // The air along a line of the world brought to so cold, where it stands (how: how firmly): its speed is left as
  // it is. Air chilled by what's passing through it, not by anything let out into it.
  frost(x0: number, y0: number, x1: number, y1: number, r: number, cold: number, how: number) {
    if (!this.ok || cold <= 0) return;
    const lx = this.rvx * this.h0, ly = this.rvy * this.h0;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0 + lx, y0 + ly), ay: this.v(x0 + lx, y0 + ly), bx: this.u(x1 + lx, y1 + ly), by: this.v(x1 + lx, y1 + ly), r: r / this.big, vx: 0, vy: 0, heat: -cold, smoke: 0, push: 0, set: how, rough: 0.55, sharp: 1, fuel: 0, air: false, dye: true });
    this.live = Math.max(this.live, 3);
  }
  // And the air along a line of the world brought back to as it was: neither hot nor cold, nothing in it (how: how
  // firmly). Where the pressure comes up again behind a shock, the cloud that stood in it is gone at once.
  warm(x0: number, y0: number, x1: number, y1: number, r: number, how: number) {
    if (!this.ok) return;
    const lx = this.rvx * this.h0, ly = this.rvy * this.h0;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0 + lx, y0 + ly), ay: this.v(x0 + lx, y0 + ly), bx: this.u(x1 + lx, y1 + ly), by: this.v(x1 + lx, y1 + ly), r: r / this.big, vx: 0, vy: 0, heat: 0, smoke: 0, push: 0, set: how, rough: 0.5, sharp: 1, fuel: 0, air: false, dye: true });
  }
  // (fuel: how much of it is put there too, unburnt: it burns if it's lit)
  // Something burning or going off at a point of the world: r metres across, so hot, so much smoke, swelling this
  // hard (how many times its own size a second); wait: seconds from now.
  blast(x: number, y: number, r: number, heat: number, smoke: number, push: number, wait = 0, rough = 0.6, fuel = 0) {
    if (!this.ok) return;
    const u = this.u(x, y), v = this.v(x, y);
    this.puts.push({ at: this.time + wait, till: 0, ax: u, ay: v, bx: u, by: v, r: r / this.big, vx: 0, vy: 0, heat, smoke: this.sooty ? 0 : smoke, push, set: 0, rough, sharp: 1, fuel, air: true, dye: true });
    this.live = Math.max(this.live, this.cloud.stays + 3 + wait);
  }

  // Something blown up, at a point of the world. S: how big (1: the rocket). grounded: on the ground, so all of it
  // goes up and out, none down. In the first fifth of a second: a ball of fire swelling from the middle, and more
  // of them round it, each a moment later; streamers thrown out of it, fast and thin, that curl over as they slow;
  // along the ground a skirt of dust. Then a few more go off in what's left; and on the ground the wreck burns on.
  // (ux, uy: the way out of the ground there, where that isn't the window's own up: a hillside, a pad's underside)
  boom(x: number, y: number, S: number, grounded: boolean, ux = this.ux, uy = this.uy) {
    if (!this.ok) return;
    // (from here the fire in the window is this: burning as a wreck does, leaving smoke. Whatever cloud was there stays, and is thrown about by it)
    this.burns = CLOUDS.smoke; this.sooty = true; this.blown = true; this.lamp = Math.max(this.lamp, 1.6);
    this.front = { u: this.u(x + ux * (grounded ? 3 * this.big * S : 0), y + uy * (grounded ? 3 * this.big * S : 0)), v: this.v(x + ux * (grounded ? 3 * this.big * S : 0), y + uy * (grounded ? 3 * this.big * S : 0)), far: 8 * S, speed: 300 * S, left: 1 };
    const r = Math.random, B = this.big * S, cx = x + ux * (grounded ? 3 * B : 0), cy = y + uy * (grounded ? 3 * B : 0);
    // (a way out from it: any, or on the ground any but down. As a step in the world)
    const way = () => { const a = grounded ? Math.PI * (0.05 + 0.9 * r()) : Math.PI * 2 * r(), c = Math.cos(a), n = Math.sin(a); return [c * uy + n * ux, -c * ux + n * uy]; };
    // What was in its tanks, out as a cloud: most of it in one ball round the middle, the rest in half a dozen
    // thrown further. The middle of that goes off (hot enough to light all of it it touches, and a kick to throw the
    // rest wide); and round it a few more, a moment after. Then streamers: fuel thrown out in lines, fast and thin,
    // alight, that curl over as they slow.
    this.blast(cx, cy, 12 * B, 0, 0, 0, 0, 0.9, 1.5);
    for (let i = 0; i < 6; i++) { const [dx, dy] = way(), d = (7 + 9 * r()) * B; this.blast(cx + dx * d, cy + dy * d, (5 + 4 * r()) * B, 0, 0, 0, 0, 1, 1.1); }
    this.blast(cx, cy, 6.5 * B, 1.5, 0, 40, 0, 1);
    for (let i = 0; i < 4; i++) { const [dx, dy] = way(), d = (5 + 8 * r()) * B; this.blast(cx + dx * d, cy + dy * d, (3 + 3 * r()) * B, 1.2, 0, 20, 0.02 + r() * 0.14, 1); }
    for (let i = 0; i < 11; i++) { const [dx, dy] = way(), v = (130 + 150 * r()) * B, wide = (1.1 + 1.3 * r()) * B, wait = 0.03 + r() * 0.1; this.blast(cx + dx * 9 * B, cy + dy * 9 * B, wide * 2.2, 0, 0, 0, wait, 0.8, 0.9); this.jet(cx + dx * 4 * B, cy + dy * 4 * B, cx + dx * 13 * B, cy + dy * 13 * B, wide, dx * v, dy * v, 1.4, 0, 0.85, wait, 0.14 + 0.2 * r()); }
    if (grounded) for (const side of [-1, 1]) { const tx = uy * side, ty = -ux * side, gx = x + ux * 1.6 * B, gy = y + uy * 1.6 * B; this.jet(gx + tx * 6 * B, gy + ty * 6 * B, gx + tx * 17 * B, gy + ty * 17 * B, 2.2 * B, tx * 125 * B, ty * 125 * B, 0.3, 1.3, 0.8, 0, 0.22); }
    // (and pockets of it that go off late, where they've been thrown)
    for (let i = 0; i < 3; i++) { const [dx, dy] = way(), d = (6 + 13 * r()) * B, wait = 0.35 + 0.7 * r(); this.blast(cx + dx * d, cy + dy * d, 4.5 * B, 0, 0, 0, wait - 0.05, 1, 1.2); this.blast(cx + dx * d, cy + dy * d, 3 * B, 1.3, 0, 16, wait, 1); }
    if (grounded) for (let i = 0; i < 3; i++) { const o = (r() - 0.5) * 18 * B, fx = x + uy * o + ux * 1.5 * B, fy = y - ux * o + uy * 1.5 * B; this.jet(fx, fy, fx + ux * 2 * B, fy + uy * 2 * B, (2 + 2 * r()) * B, ux * 12 * B, uy * 12 * B, 0.95, 0.5, 0.22, 0.3 + r() * 0.5, 4 + 4 * r()); }
  }

  // air: how much of it there is here, 0 to 1 (none: nothing rises, nothing's slowed, smoke doesn't stay)
  // (timing: while the readout's on, each step and each draw is timed on the GPU itself, and the times read back a
  // frame or two later, as they come: spent holds those that came since it was last emptied, ms)
  timing = false; spent: { step: number[]; draw: number[] } = { step: [], draw: [] };
  private timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null | undefined;
  private timings: { q: WebGLQuery; what: 'step' | 'draw' }[] = [];
  private timed<T>(what: 'step' | 'draw', go: () => T): T {
    const gl = this.gl;
    if (this.timer === undefined) this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    const T = this.timer;
    if (!this.timing || !T) return go();
    // (those that are back: kept, unless the GPU was interrupted while they ran)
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
  step(dt: number, air: number) { this.timed('step', () => this.work(dt, air)); }
  private work(dt: number, air: number): boolean {
    if (!this.ok || this.live <= 0) { this.puts.length = 0; this.ax += this.panned; this.panned = 0; return false; }
    const gl = this.gl, h = Math.min(dt, 1 / 30), a = Math.min(1, Math.max(0, air)), size = [this.wm, this.hm], per = [h / this.wm, h / this.hm], cell = this.wm / this.gx, grid = [this.gx * this.fine, this.gy * this.fine];
    this.time += h; this.live -= h; this.ax += this.avx * h; this.ay += this.avy * h;
    // (none of it on the screen for a second: it's left as it is, and what would have been put in it isn't)
    if (this.unseen > 60) { this.puts = this.puts.filter((p) => p.at > this.time); return false; }
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
    // what's put in this frame (what's waiting for its moment stays)
    let n = 0, bright = 0;
    const K = this.cloud, B = this.burns;
    gl.enable(gl.BLEND); gl.enable(gl.SCISSOR_TEST);
    for (const p of this.puts) {
      if (p.at > this.time) { this.puts[n++] = p; continue; }
      if (p.till > this.time) this.puts[n++] = p;
      if (p.set > 0) bright = Math.max(bright, p.heat * Math.min(1, p.set * 1.2));
      // (only the cells it reaches are gone over: a wreck in forty burning pieces was forty times the whole grid, and frames were dropped)
      const far = p.r * (p.sharp > 1 ? 1.9 : 3), u0 = Math.min(p.ax, p.bx) - far / this.wm, u1 = Math.max(p.ax, p.bx) + far / this.wm, v0 = Math.min(p.ay, p.by) - far / this.hm, v1 = Math.max(p.ay, p.by) + far / this.hm;
      const clip = (t: Tex) => { const x0 = Math.max(0, Math.floor(u0 * t.w)), y0 = Math.max(0, Math.floor(v0 * t.h)); gl.scissor(x0, y0, Math.max(0, Math.min(t.w, Math.ceil(u1 * t.w)) - x0), Math.max(0, Math.min(t.h, Math.ceil(v1 * t.h)) - y0)); };
      const u = { a: [p.ax, p.ay], b: [p.bx, p.by], size, r: p.r, set: p.set, rough: p.rough, sharp: p.sharp, seed: (p.ax * 91.7 + p.ay * 37.3 + this.time * 13.1) % 100 };
      if (p.set > 0) {
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);   // (the smoke that's there is left alone by it)
        gl.colorMask(true, true, false, false);   // (and the fuel in the air, by what sets its speed)
        if (p.air) { clip(this.vel.a); this.run('put', this.vel.a, { ...u, out_: 0, val: [p.vx, p.vy, 0, 0] }); }
        gl.colorMask(true, true, true, true);
        if (p.dye) { clip(this.dye.a); this.run('put', this.dye.a, { ...u, out_: 0, val: [p.heat, p.smoke, 0, 0] }); }
      } else {
        gl.blendFunc(gl.ONE, gl.ONE);
        if (p.push > 0) { clip(this.vel.a); this.run('put', this.vel.a, { ...u, out_: p.push * p.r * 0.5, val: [0, 0, 0, 0] }); }   // (a kick outward at once: the swelling does the rest)
        if (p.fuel > 0) { gl.colorMask(false, false, true, false); clip(this.vel.a); this.run('put', this.vel.a, { ...u, out_: 0, val: [0, 0, p.fuel, 0] }); gl.colorMask(true, true, true, true); }   // (fuel: into the air's own picture, beside its speed)
        clip(this.dye.a); this.run('put', this.dye.a, { ...u, out_: 0, val: [p.heat, p.smoke, p.push, 0] });
      }
    }
    this.puts.length = n;
    const fr = this.front;
    if (fr) {
      // (further out, slower, weaker: what it knocks the air it's reached by falls off with it, 45 m/s at first)
      fr.far += fr.speed * h; fr.speed = Math.max(140, fr.speed * Math.exp(-h * 1.5)); fr.left *= Math.exp(-h * 3.4);
      if (fr.left < 0.04 || fr.far > Math.max(this.wm, this.hm)) this.front = null;
      else {
        const wide = 2.5 + fr.far * 0.03, r = (fr.far + wide * 3) / this.wm, rv = (fr.far + wide * 3) / this.hm, t = this.vel.a;
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.scissor(Math.max(0, Math.floor((fr.u - r) * t.w)), Math.max(0, Math.floor((fr.v - rv) * t.h)), Math.ceil(2 * r * t.w) + 1, Math.ceil(2 * rv * t.h) + 1);
        this.run('front', t, { mid: [fr.u, fr.v], size, far: fr.far, wide, knock: 45 * fr.left });
        // (where it meets the ground, either side: dirt raised, a little hot, and left behind it)
        if (this.solid && fr.v - this.base < fr.far / this.hm) {
          const out = Math.sqrt(Math.max(0, fr.far * fr.far - ((fr.v - this.base) * this.hm) ** 2)) / this.wm, d = this.dye.a;
          for (let side = -1; side <= 1; side += 2) {
            const pu = fr.u + side * out, pv = this.base + 1.4 / this.hm, pr = 2.2 + fr.far * 0.02;
            gl.scissor(Math.max(0, Math.floor((pu - (pr * 3) / this.wm) * d.w)), Math.max(0, Math.floor((pv - (pr * 3) / this.hm) * d.h)), Math.ceil(((pr * 6) / this.wm) * d.w) + 1, Math.ceil(((pr * 6) / this.hm) * d.h) + 1);
            this.run('put', d, { a: [pu, pv], b: [pu, pv], size, r: pr, set: 0, rough: 0.8, sharp: 1, seed: (pu * 57.3 + this.time * 9.1) % 100, out_: 0, val: [0.12 * fr.left, 0, 0, 1.1 * fr.left] });
          }
        }
        // (the same along hills: once it's reached them under its middle, the point either side where they're as far from it as it's got)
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
    this.lamp += (bright - this.lamp) * (1 - Math.exp(-h / (bright > this.lamp ? 0.2 : 0.8)));   // (the flame as a light on the cloud: as bright as what's feeding it, up in a fifth of a second, dying away over most of one)
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    // (carried: what's in it moved through the window by as far as the window has gone through it since the last step)
    const shift = [0, 0], windy = this.follows ? 1 : 0;
    let blow = 0;
    if (this.follows) {
      // (by whole cells, and what's left over is owed to the next step: moved by a part of a cell, everything in it
      // is blurred a little, sixty times a second, and at a hundred metres a second no eddy outlives its first metre)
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
        shift[0] = -by; this.ax += cells * cell; this.panned -= cells * cell;
        for (const p of this.puts) { p.ax -= by; p.bx -= by; }
        if (this.front) this.front.u -= by;
      }
    }
    const drift = [this.dx, this.dy], rising = LIFT * a * (this.follows ? 0.35 : 1), D = this.dial, cools = D.cool > 0 ? D.cool : B.cool;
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
    return true;
  }

  // Its canvas, made ready for a frame: the size of the flight's (w by h on the screen, dpr pixels to one; fewer, if
  // that's more than MOST), and emptied. False: there's nothing to draw on.
  begin(w: number, h: number, dpr: number): boolean {
    this.used = false; this.dirty[0] = this.dirty[1] = 1e9; this.dirty[2] = this.dirty[3] = -1e9;
    if (!this.ok) return false;
    const gl = this.gl, d = dpr * Math.min(1, Math.sqrt(MOST / Math.max(1, w * dpr * h * dpr))), cw = Math.max(1, Math.round(w * d)), ch = Math.max(1, Math.round(h * d));
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    if (gl.drawingBufferWidth !== cw || gl.drawingBufferHeight !== ch) return false;   // (more than the card will give: nothing, rather than something in the wrong place)
    this.cw = cw; this.ch = ch; this.dpr = d;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return true;
  }
  // (only as much of the screen as something covers is gone over: the box round its corners, on the screen)
  private box(x0: number, y0: number, x1: number, y1: number): boolean {
    const gl = this.gl, d = this.dpr;
    x0 = Math.max(0, Math.floor(x0 * d)); x1 = Math.min(this.cw, Math.ceil(x1 * d)); y0 = Math.max(0, Math.floor(y0 * d)); y1 = Math.min(this.ch, Math.ceil(y1 * d));
    if (x1 <= x0 || y1 <= y0) return false;
    const m = this.dirty; m[0] = Math.min(m[0], x0); m[1] = Math.min(m[1], y0); m[2] = Math.max(m[2], x1); m[3] = Math.max(m[3], y1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cw, this.ch);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, this.ch - y1, x1 - x0, y1 - y0);
    return true;
  }
  // The fire, drawn on it as the view (cam) sees it. cols: the flame's six colours, coolest to hottest.
  draw(cam: Cam, cols: Rgb[]) {
    if (!this.ok || this.live <= 0) return;
    this.timed('draw', () => this.drawn(cam, cols));
  }
  private drawn(cam: Cam, cols: Rgb[]) {
    const gl = this.gl;
    // (the screen to the window: back through the view to the world, and from the world into the window)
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
    if (!this.box(x0, y0, x1, y1)) { this.unseen++; return; }
    this.unseen = 0;
    gl.disable(gl.BLEND);
    for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) this.flat[i * 3 + k] = cols[i][k] / 255;
    this.run('draw', null, { dye: this.dye.a, lightmap: this.lightmap, duskmap: this.duskmap, res: [this.cw, this.ch], grid: [this.gx * this.fine, this.gy * this.fine], lgrid: [(this.gx * this.fine) / LIGHT, (this.gy * this.fine) / LIGHT], size: [this.wm, this.hm], drift: [this.dx, this.dy], frost: FROST, dpr: this.dpr, time: this.time, bands: this.burns.bands, lit: this.cloud.lit, lump: this.cloud.lump, lumpy: this.cloud.lumpy, steps: Math.max(2, Math.round(this.cloud.steps)), glowing: this.cloud.glow, dark: this.cloud.dark, pale: this.cloud.pale, to: m, cols: this.flat, lineA: this.cloud.line, lineB: CLOUDS.smoke.line, line: LINE, shock: this.front ? [this.front.u, this.front.v, this.front.far, this.front.left] : [0, 0, 0, 0] });
    gl.disable(gl.SCISSOR_TEST);
    this.used = true;
  }
  // An engine's flame, drawn on it over the fire: its grid of heat (gw by gh cells, its nozzle at the middle of
  // row `row`), laid on the screen as a picture of it would be (a cell across is (a11, a21) on the screen, a cell
  // along (a12, a22), its nozzle at x, y); its six colours (0 to 1, eighteen numbers) and how solid; and the
  // ground, if it reaches it: gd cells down its axis, lying (gsin, gcos) to it. False: it can't be (draw its picture).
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
    // (the screen to the grid: 0 to 1 across it and along it)
    const det = a11 * a22 - a12 * a21, m = this.m;
    if (Math.abs(det) < 1e-9) return true;
    m[0] = a22 / det / gw; m[3] = -a12 / det / gw; m[6] = 0.5 - (a22 * x - a12 * y) / det / gw;
    m[1] = -a21 / det / gh; m[4] = a11 / det / gh; m[7] = row / gh - (-a21 * x + a11 * y) / det / gh;
    m[2] = 0; m[5] = 0; m[8] = 1;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 4; i++) { const lx = ((i & 1) - 0.5) * gw, ly = (i >> 1) * gh - row, sx = a11 * lx + a12 * ly + x, sy = a21 * lx + a22 * ly + y; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); }
    if (!this.box(x0, y0, x1, y1)) return true;
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX);   // (the brighter of it and what's there: its cool, dark edge isn't laid over fire hotter than it)
    this.run('jet', null, { heat: { t, f: null as unknown as WebGLFramebuffer, w: gw, h: gh }, res: [this.cw, this.ch], grid: [gw, gh], dpr: this.dpr, bands: JET, alpha, time: this.clock, row, cut: new Float32Array([gcos > 0.05 ? gd : 1e9, gsin, gcos]), to: m, cols });
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    this.used = true;
    return true;
  }
  private clock = 0;
  // (a clock that runs whether or not there's fire: the streaks down a flame go by it)
  tick(dt: number) { this.clock = (this.clock + dt) % 1000; }
}
const LINE = new Float32Array([0.655, 0.71, 0.725]);   // (the line the rocket's drawn in: a cloud's edge is drawn in it too)

