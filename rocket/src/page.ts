// Game page: game loop, input, HUD and the multiplayer client. A crash restarts the run on the last pad after
// 2.5 s. Best run, sound and night persist in Lobby (state.ts).

import { flightSound, type Heard } from './game/audio';
import { CRAFTS, FLY, K, KINDS, RHO, WIND, blowUpOn, fuelOf, resize, shipAt, step, worldX, worldY, type Kind, type Ship } from './game/flight';
import { clamp } from './game/math';
import { PAD_THICK, courseOf, crater, heightAt, nightPad, surfaceAt, type Land, type Pad, type Surf } from './game/land';
import { DARK, FOG, LOOK, Painter, STARS, outlineSpan } from './game/paint';
import { hold, setSound, soundOn } from './game/sound';
import { icon } from './icons';
import { cutName, keepBest, keepName, keepNight, keepSound, readBest, readName, readNight, readSound } from './state';

const TIME = 1.5;             // game seconds per real second; at about 2 px per metre, real time looks sluggish
const H = 1 / 120;            // max physics step, seconds
const AGAIN = 2.5;            // seconds from a crash to respawn
const FUEL_TICKS = 28;
const KEY: Record<string, 'up' | 'left' | 'right'> = { ArrowUp: 'up', KeyW: 'up', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const box = $<HTMLElement>('.game'), world = $<HTMLElement>('.world'), sky = $<HTMLCanvasElement>('.sky'), stars = $<HTMLCanvasElement>('.stars'), ground = $<HTMLCanvasElement>('.ground'), wake = $<HTMLDivElement>('.wake');
const meter = $<HTMLElement>('.fuel'), track = $<HTMLElement>('.fuel-track'), bestBox = $<HTMLElement>('.best'), bestNum = $<HTMLElement>('.best b');
const mute = $<HTMLButtonElement>('.mute'), quit = $<HTMLButtonElement>('.quit'), copy = $<HTMLButtonElement>('.copy'), live = $<HTMLElement>('.live'), net = $<HTMLElement>('.net'), ms = $<HTMLElement>('.ms'), hint = $<HTMLElement>('.hint'), readBox = $<HTMLElement>('.read'), ask = $<HTMLFormElement>('.ask'), askName = $<HTMLInputElement>('.ask input');
const board = $<HTMLElement>('.board'), say = $<HTMLElement>('.say'), arrow = $<HTMLElement>('.arrow');

for (let i = 0; i < FUEL_TICKS; i++) track.append(Object.assign(document.createElement('i'), { className: 'is-lit' }));

const showBest = (n: number) => {
  bestNum.textContent = String(n);
  bestBox.setAttribute('aria-label', `Your best: ${n} ${n === 1 ? 'pad' : 'pads'} landed in a row`);
};
const showSound = () => {
  const on = soundOn();
  mute.replaceChildren(icon(on ? 'sound' : 'muted', 15, 1.7));
  mute.setAttribute('aria-pressed', String(!on));
  mute.setAttribute('aria-label', on ? 'Mute the game' : 'Turn the sound back on');
  mute.title = on ? 'Mute (M)' : 'Sound on (M)';
};
const toggleSound = () => { setSound(!soundOn()); showSound(); void keepSound(soundOn()); };
// Night: every pad dark. Auto: only the pads the course makes dark. Moon icon for night, sun-and-moon for auto.
// In a shared game the host's setting applies to everyone and a guest's button only shows it.
const nightBox = $<HTMLButtonElement>('.night');
const isNight = () => (together?.game ? together.game.night === true : DARK.all > 0);
const showNight = () => {
  const on = isNight(), guest = together?.role === 'guest';
  nightBox.disabled = guest;
  if (guest) { nightBox.title = on ? 'Night: the host’s choice' : 'Auto: the host’s choice'; }
  nightBox.replaceChildren(icon(on ? 'night' : 'auto', 15, 1.7));
  nightBox.setAttribute('aria-pressed', String(on));
  nightBox.setAttribute('aria-label', on ? 'Night: every pad in the dark. Switch to auto' : 'Auto: some pads in the dark. Switch to night');
  if (!guest) nightBox.title = on ? 'Night (N)' : 'Auto (N)';
};
const nightRead = readNight();
const toggleNight = () => {
  if (together?.role === 'guest') return;
  // In a game, toggle from the game's value, since that's what is shown.
  DARK.all = (together?.game ? together.game.night : DARK.all > 0) ? 0 : 1; showNight(); void keepNight(DARK.all > 0);
  if (together) void lobby()?.send({ t: 'night', on: DARK.all > 0 });
};

let seed = Math.floor(Math.random() * 0x7fffffff);
const paint = new Painter(sky, ground, wake, stars), voice = flightSound();
const keys = { up: false, left: false, right: false }, S: Surf = { d: 0, nx: 0, ny: 1, pad: false };
let land: Land | null = null, ship: Ship | null = null, pad: Pad | null = null;
let t = 0, last = performance.now(), again = 0, fitting = 0, fitted = [0, 0];
let displayedPercent = -1, litTicks = -1;
const kind: Kind = 'apollo';   // solo and shared games both fly the Apollo; the other craft in flight.ts are unused
// Solo play uses the same kind of course as a shared game, WORLD_W by WORLD_H px, the view following the rocket,
// SOLO_PADS pads of SOLO_PAD px each in a row. After the last pad, a new course is generated.
type World = { w: number; h: number };
let solo: World | null = null, at = 0, anew = 0;   // the course; index of the target pad; time the next course is due
let held: number | null = null, dragAt: number | null = null;   // held: left edge of a view moved by hand (see look), course px; dragAt: where a drag is, window px
let view = 0, viewDpr = 0, scroll = 0, zoom = 1, shift = 0;   // view: course px across the view; scroll: its offset along the course; zoom, shift: course px to window px, and the course's left edge in the window
const SOLO_PAD = 120, SOLO_PADS = 10;
let run = 0, most = 0;   // pads landed since the last crash; best run for this craft
// Shows the stored best once read, if the craft hasn't changed meanwhile.
const fetchBest = (k: Kind) => void readBest(k).then((n) => { if (k === kind && n > most) { most = n; showBest(most); } });

const landed = () => {
  run += 1;
  if (run <= most) return;
  most = run; showBest(most);
  const k = kind;
  void keepBest(k, run).then((kept) => { if (k === kind && kept > most) { most = kept; showBest(most); } });
};

// Builds the solo course: the same terrain, the rocket back at the start keeping its fuel, and a fresh target pad.
const fit = () => {
  if (together?.game) { build(); return; }
  world.style.cssText = ''; sky.style.cssText = ''; stars.style.cssText = '';
  const w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;   // hidden: wait for a size
  fitted = [w, h];
  solo = { w: WORLD_W, h: WORLD_H };
  land = courseOf(seed, solo.w, solo.h, K, SOLO_PAD, SOLO_PADS);
  const L = land.launch, floor = L.y - 32 / K;
  const start: Pad = { x: L.x, y: floor + PAD_THICK / K, len: SOLO_PAD / K, thick: PAD_THICK / K, born: 0, gone: 0, used: true, ground: true };
  land.launch = start;
  view = 0; scale();
  ship = shipAt(land, kind, ship && !ship.dead ? fuelOf(ship) : 1);
  at = 0; pad = soloPad(0); paint.walls(pad); held = null;
  scroll = clamp(land.launch.x * K - view / 2, 0, Math.max(0, solo.w - view));
};
// Solo pad i, placed where a shared game's pad i would be.
const soloPad = (i: number): Pad | null => {
  const c = land?.course?.[i];
  return c ? { x: c.x, y: c.y + PAD_THICK / K, len: SOLO_PAD / K, thick: PAD_THICK / K, born: t, gone: 0, used: false, ground: true, night: nightPad(seed, i, SOLO_PADS) } : null;
};
// The pad just landed on becomes the launch pad and the next one lights up; the one launched from stays where it
// is, grey and solid. Past the last pad, a new course follows in 1.5 s.
const nextPad = () => {
  if (!land || !pad) return;
  (land.past ??= []).push(land.launch); land.launch = pad; at += 1;
  pad = soloPad(at);
  if (!pad) anew = t + 1.5;
  paint.walls(pad);
};
// Shared and solo games only rescale on resize. Otherwise the refit is debounced 150 ms, since it rebuilds the air
// simulation.
const refit = () => { if (together?.game || (solo && land)) { scale(); return; } if (!land) { fit(); return; } if (box.clientWidth === fitted[0] && box.clientHeight === fitted[1]) return; window.clearTimeout(fitting); fitting = window.setTimeout(fit, 150); };

// The flight state audio.ts reads each frame; one object, refilled by hear().
const heard: Heard = { body: null!, lvl: [0, 0, 0], thr: 0, stage: 1, big: true, t: 0, over: false, resting: true, crashed: false, landed: true, dud: 0, booster: null, rho: RHO, alt: 0, q: 0, speed: 0, vv: 0, heat: 0, a: 0, pro: 0, legs: 1, gearCmd: true };
const hear = (s: Ship, l: Land, there: Pad | null) => {
  const sp = Math.hypot(s.vx, s.vy);
  let alt = Infinity;
  for (let i = 0; i < s.craft.legs.length; i++) {
    const bx = s.points[2 * i], by = s.points[2 * i + 1];
    alt = Math.min(alt, surfaceAt(l, there, worldX(s, bx, by), worldY(s, bx, by), S).d);
  }
  heard.body = s.craft.body; heard.stage = s.craft.body.stage; heard.big = s.craft.kind === 'booster'; heard.legs = s.legs; heard.gearCmd = s.down; heard.lvl = s.lvl; heard.thr = s.thr; heard.t = t; heard.over = heard.crashed = s.dead; heard.resting = heard.landed = !!s.on;
  heard.alt = Math.max(0, alt); heard.speed = sp; heard.q = 0.5 * RHO * sp * sp; heard.vv = s.vy; heard.heat = Math.sqrt(RHO) * (sp / 100) ** 3; heard.a = s.a; if (sp > 0.5) heard.pro = Math.atan2(s.vx, s.vy);
  return heard;
};

// Day and night. Heading for a dark pad, the sun sets over DARK.dusk seconds with a smoothstep ease, and rises the same
// way over DARK.dawn once landed or the target changes. The sky haze fades so only the stars remain, and the ground
// shows only as the edge where they stop. With DARK.all set, every pad is dark. Toggling night, by the player or the
// host, transitions in 1.2 s so the change is obvious, instead of dusk's 20 s.
let skyShown = 1, sun = 1, pingsHeard = 0, wasNight = true, quick = false;   // starts at night
const night = (real: number) => {
  // Night: always dark. Auto: dark while heading for a dark pad, light again after landing.
  const making = !!pad && !pad.used && !pad.dark && ship?.on !== 'pad';
  const dark = isNight() || (making && !!pad!.night);
  if (isNight() !== wasNight) { wasNight = isNight(); quick = true; }
  const dusk = quick ? 1.2 : DARK.dusk, dawn = quick ? 1.2 : DARK.dawn;
  sun = clamp(sun + (dark ? real / Math.max(0.1, dusk) : -real / Math.max(0.1, dawn)), 0, 1);
  if (sun === 0 || sun === 1) quick = false;
  paint.dim = DARK.most * sun * sun * (3 - 2 * sun);
  const shown = 1 - paint.dim;
  // Also reapply after entering or leaving a game resets the sky's style, which clears its opacity.
  if (Math.abs(shown - skyShown) > 0.004 || (shown !== skyShown && (shown === 0 || shown === 1)) || !sky.style.opacity) { skyShown = shown; sky.style.opacity = shown.toFixed(3); }
};
// Flying in the dark: vertical and horizontal speed and foot height above the ground, shown beside the rocket.
const readout = (s: Ship) => {
  const on = (paint.dim > 0.5 || paint.cave > 0.05) && !s.dead && !s.on;
  readBox.classList.toggle('is-on', on);
  if (!on || !land) return;
  const [down, across, high] = readBox.children as unknown as HTMLElement[], safe = s.craft.safe;
  const num = (v: number, over: boolean) => `<b class="${over ? 'is-over' : ''}">${Math.abs(v).toFixed(1)}</b> <i>m/s</i>`;
  const put = (el: HTMLElement, html: string) => { if (el.innerHTML !== html) el.innerHTML = html; }, feet = worldY(s, 0, s.craft.legs[0].foot[1]);
  put(down, `${s.vy <= 0 ? '↓' : '↑'} ${num(s.vy, -s.vy > safe.vn)}`);
  put(across, `${s.vx >= 0 ? '→' : '←'} ${num(s.vx, Math.abs(s.vx) > safe.vt)}`);
  put(high, `<i>${Math.max(0, feet - heightAt(land, s.x)).toFixed(0)} m up</i>`);
  const g = together?.game ?? solo, b = s.craft.body, x = shift + (s.x * K - paint.scroll) * zoom, y = ((g?.h ?? 0) - s.y * K) * zoom, out = b.core / 2 * K * zoom + 30, w = box.clientWidth, left = x > w * 0.7;
  readBox.style.left = left ? '' : `${Math.round(x + out)}px`;
  readBox.style.right = left ? `${Math.round(w - x + out)}px` : '';
  readBox.style.top = `${Math.round(y)}px`;
};

// Wind at the target pad, identical on every screen: derived from the course seed, the pad index and wall-clock time.
// A steady component in either direction, stronger further along (1 m/s at the start to 9 at the end), plus gusts
// every 1.6 s, eased in (up to ±0.8 m/s at the start, ±4.3 at the end).
const hash = (sd: number, n: number) => { let x = (sd ^ Math.imul(n, 0x9e3779b1)) >>> 0; x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0; x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0; return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const windFor = (sd: number, i: number, of: number, now: number) => {
  const far = i / Math.max(1, of), steady = (hash(sd, i * 7 + 1) * 2 - 1) * (1 + 8 * far);
  const u = now / 1.6, j = Math.floor(u), f = u - j, e = f * f * (3 - 2 * f), a = hash(sd, 1000 + i * 97 + j), b = hash(sd, 1001 + i * 97 + j);
  return steady + ((a + (b - a) * e) * 2 - 1) * (0.8 + 3.5 * far);
};
// A ground explosion leaves a crater 10 m to each side and 5 m deep at size 1, 1.6× for a booster. Every screen digs
// the same crater, from where that rocket exploded.
const dig = (s: Ship) => {
  if (!land || !s.hit) return;
  const f = FLY.size * (s.craft.kind === 'booster' ? 1.6 : 1);
  if (crater(land, s.hit.x, s.hit.y, 10 * f, 5 * f)) paint.dent(land, s.hit.x, 10 * f);
};
// Advances by `real` wall-clock seconds: steps the flight, plays its events' visuals and sounds, and updates the fuel gauge.
const advance = (real: number) => {
  if (!land || !ship) return;
  t += real;
  const there = pad && !pad.gone ? pad : null;
  // In a shared game, controls work only while the game is in play and you're flying in it; once the takeoff window
  // closes, only while airborne.
  const hands = !together?.game || (together.game.phase === 'play' && mine()?.flying === true && !(together.game.closed && ship.on));
  ship.steer = hands ? (keys.right ? 1 : 0) - (keys.left ? 1 : 0) : 0;
  ship.thr += clamp((hands && keys.up ? 1 : 0) - ship.thr, -real * 8, real * 3.2);
  const g = together?.game, clock = Date.now() / 1000;
  WIND.now = g ? (g.phase === 'play' || g.phase === 'between' ? windFor(g.seed, g.round, g.pads, clock) : 0) : solo ? windFor(seed, at + 1, SOLO_PADS, clock) : 0;
  // Progress along the course: the far ridge shifts from its start look to its end look, eased over 3 s.
  const deep = g ? (g.phase === 'play' || g.phase === 'between' ? (g.round - 1) / Math.max(1, g.pads - 1) : 0) : solo ? at / (SOLO_PADS - 1) : 0;
  paint.deep += (clamp(deep, 0, 1) - paint.deep) * (1 - Math.exp(-real / 3));
  const was = ship.on;   // liftoff from the launch deck plays the clamp release
  for (let left = real * TIME; left > 1e-6; left -= H) step(ship, land, there, Math.min(H, left));
  if (together?.game) touching(ship);
  const now = hear(ship, land, there);
  for (const e of ship.ev) {
    if (e === 'touchdown') {
      voice?.event('touchdown', now); paint.gas('land');
      if (together?.game) { if (ship.on === 'pad' && pad) { pad.used = true; landedOn(); } else if (ship.on === 'hill') paint.grit(ship); }
      else if (ship.on === 'pad' && pad) { if (!pad.used) { landed(); pad.used = true; nextPad(); } } else if (ship.on === 'hill') paint.grit(ship);
    }
    else if (e === 'liftoff') { if (was === 'launch') voice?.event('liftoff', now); }
    else if (e === 'gear') voice?.event('gear', now);
    else if (e === 'crash') { paint.explode(ship); dig(ship); voice?.event('crash', now); again = t + (together?.game ? 2 : AGAIN); run = 0; }
  }
  ship.ev.length = 0;
  if (!together?.game && anew && t >= anew) { anew = 0; seed = Math.floor(Math.random() * 0x7fffffff); fit(); return; }
  if (ship.dead && t >= again) { if (!together?.game) ship = shipAt(land, kind); else if (mine()?.flying && together.game.phase !== 'over') {
      // Landed on this pad already, then flew off and crashed: back on it, not the pad before.
      const home = (mine()?.landed ?? 0) > 0 && pad ? pad : null, s = placeMe(home ?? land.launch);
      if (s) { if (home) s.on = 'pad'; ship = s; } else again = t + 0.3;
    }
  }
  paint.step(real * TIME);
  voice?.frame(now, real);
  const fuel = ship.dead ? 0 : clamp(fuelOf(ship), 0, 1);
  const percent = Math.round(fuel * 100);
  if (percent !== displayedPercent) { displayedPercent = percent; meter.setAttribute('aria-valuenow', String(percent)); }
  meter.classList.toggle('is-low', fuel < 0.2);
  const filled = Math.ceil(fuel * FUEL_TICKS);
  if (filled !== litTicks) { litTicks = filled; Array.from(track.children).forEach((tick, i) => tick.classList.toggle('is-lit', i < filled)); }
};
// Performance readout (P, dev builds), over the last second: fps, main-thread frame time in ms (average and worst),
// and the GPU-timed air step and draw, likewise. Collected only while shown.
const perf = $<HTMLPreElement>('.perf');
const tiles = () => { const a = paint.airTiles(); return a ? `\ntiles ${a.on}/${a.of} in ${a.rects}, read ${a.late} late` : ''; };
const fresh = () => ({ frames: 0, cpu: 0, cpuMax: 0, step: [] as number[], draw: [] as number[], since: performance.now() });
let seen = fresh();
// Tuning panel (T, dev builds): live sliders for darkness, flight, sky haze, far ridge, cave and grain. The values are
// shown as JSON to copy out, since a Lobby page stores nothing of its own.
const tune = $<HTMLDivElement>('.tune');
tune.addEventListener('keydown', (e) => e.stopPropagation());   // arrows move a slider, not the rocket
const KNOBS: [string, Record<string, number>, string, number, number, number][] = [
  ['Dark', DARK, 'most', 0, 1, 0.01], ['', DARK, 'dusk', 0.5, 20, 0.5], ['', DARK, 'dawn', 0.5, 20, 0.5],
  ['Sonar', DARK, 'reach', 30, 260, 1], ['', DARK, 'every', 0.4, 4, 0.1], ['', DARK, 'edge', 0.5, 6, 0.1], ['', DARK, 'bright', 0.05, 1, 0.01], ['', DARK, 'stays', 0.3, 8, 0.1], ['', DARK, 'lamp', 1, 4, 0.05],
  ['Engine light', DARK, 'light', 20, 300, 1], ['', DARK, 'warmth', 0, 1.5, 0.05],
  ['Flight', FLY, 'g', 2, 25, 0.5], ['', FLY, 'thrust', 0.5, 2.5, 0.05], ['', FLY, 'turn', 0.3, 3, 0.05], ['', FLY, 'size', 0.5, 2, 0.05], ['', FLY, 'wind', 0, 3, 0.1], ['', FLY, 'hold', 0, 4, 0.05], ['', FLY, 'vane', 0, 3, 0.05],
  ['Sky haze', FOG, 'height', 0, 400, 1], ['', FOG, 'base', 0, 40, 1], ['', FOG, 'upper', 0, 40, 1], ['', FOG, 'middle', 0, 100, 1], ['', FOG, 'remaining', 0, 100, 1], ['', FOG, 'soft', 0, 100, 1],
  ['Glow over hills', FOG, 'glow', 0, 60, 1], ['', FOG, 'lift', 0, 200, 1], ['', FOG, 'blur', 0, 150, 1],
  ['Far ridge', LOOK, 'ridgeTop', 0, 1, 0.01], ['', LOOK, 'ridgeFoot', 0, 1, 0.01], ['', LOOK, 'ridgeTopEnd', 0, 1, 0.01], ['', LOOK, 'ridgeFootEnd', 0, 1, 0.01], ['', LOOK, 'ridgeTopGrey', 0, 80, 1], ['', LOOK, 'ridgeFootGrey', 0, 80, 1], ['', LOOK, 'ridgeEdge', 0, 0.4, 0.01],
  ['Cave', LOOK, 'caveDark', 0, 1, 0.01], ['', LOOK, 'caveFade', 0, 200, 1],
  ['Grain', LOOK, 'grain', 0, 6, 1],
];
const NAMES: Record<string, string> = { most: 'how dark', dusk: 'gets dark in s', dawn: 'gets light in s', reach: 'reach m', every: 'ping every s', edge: 'edge width px', bright: 'edge brightness', stays: 'edge stays s', lamp: 'pad lamp seen × reach', light: 'reach px', warmth: 'brightness', g: 'gravity m/s²', thrust: 'thrust ×', turn: 'turning ×', size: 'size ×', wind: 'wind ×', hold: 'stops turning ×', vane: 'air turns it ×', height: 'how high', base: 'at the ground', upper: 'higher up', middle: 'turns at %', remaining: 'left at top %', soft: 'top fades %', glow: 'how bright', lift: 'raised by px', blur: 'softness px', ridgeTop: 'top solid', ridgeFoot: 'foot solid', ridgeTopEnd: 'top solid, last pad', ridgeFootEnd: 'foot solid, last pad', ridgeTopGrey: 'top grey', ridgeFootGrey: 'foot grey', ridgeEdge: 'edge line', caveDark: 'how dark', caveFade: 'fades in px', grain: 'grain' };
// Rebuilds every rocket at a new size. Yours keeps its position and velocity, or if standing, its spot. Others are
// rebuilt and pick up their next position update.
const sized = (f: number) => {
  resize(f);
  if (!land || !ship) return;
  const old = ship, fuel = fuelOf(old), k = old.craft.kind;
  if (old.on || old.dead) ship = shipAt(land, k, fuel, old.on === 'pad' && pad ? old.x : land.launch.x, old.on === 'pad' && pad ? pad : land.launch);
  else { ship = shipAt(land, k, fuel); Object.assign(ship, { x: old.x, y: old.y, vx: old.vx, vy: old.vy, a: old.a, w: old.w, on: null }); }
  ship.dead = old.dead;
  for (const o of people.values()) o.s = shipAt(land, o.s.craft.kind);
};
const buildTune = () => {
  const values = document.createElement('pre'), say = () => { values.textContent = JSON.stringify({ dark: DARK, fly: FLY, fog: FOG, look: LOOK }); };
  for (const [head, o, key, min, max, step] of KNOBS) {
    if (head) { const h = document.createElement('h3'); h.textContent = head; tune.append(h); }
    const row = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), out = document.createElement('output');
    name.textContent = NAMES[key] ?? key; input.type = 'range'; input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(o[key]); out.textContent = String(o[key]);
    // Size rebuilds everything, so apply it only when the slider is released.
    if (o === FLY && key === 'size') {
      input.addEventListener('input', () => { out.textContent = input.value; });
      input.addEventListener('change', () => { sized(Number(input.value)); say(); });
    } else input.addEventListener('input', () => { o[key] = Number(input.value); out.textContent = input.value; if (o !== FLY && o !== DARK) paint.relook(); say(); });
    row.append(name, input, out); tune.append(row);
  }
  const reset = document.createElement('button'); reset.textContent = 'Back to how it was'; reset.className = 'tune-reset';
  const was = JSON.stringify({ dark: DARK, fly: FLY, fog: FOG, look: LOOK });
  reset.addEventListener('click', () => { const w = JSON.parse(was); if (w.fly.size !== FLY.size) sized(w.fly.size); Object.assign(FLY, w.fly); Object.assign(DARK, w.dark); Object.assign(FOG, w.fog); Object.assign(LOOK, w.look); tune.replaceChildren(); buildTune(); paint.relook(); });
  tune.append(values, reset); say();
};
const showPerf = (on: boolean) => { perf.hidden = !on; paint.timing(on); seen = fresh(); };
const notePerf = (at: number, cpu: number) => {
  const air = paint.airMs();
  seen.frames++; seen.cpu += cpu; seen.cpuMax = Math.max(seen.cpuMax, cpu); seen.step.push(...air.step); seen.draw.push(...air.draw);
  if (at - seen.since < 1000) return;
  const f = (n: number) => n.toFixed(2).padStart(6);
  const line = (name: string, l: number[]) => `${name} ${l.length ? f(l.reduce((a, b) => a + b, 0) / l.length) : '     –'} ms  worst ${l.length ? f(Math.max(...l)) : '     –'}`;
  perf.textContent = `${Math.round((seen.frames * 1000) / (at - seen.since))} fps\n${line('frame', [seen.cpu / seen.frames]).replace(/worst.*/, `worst ${f(seen.cpuMax)}`)}\n${line('air  ', seen.step)}\n${line('drawn', seen.draw)}${tiles()}`;
  seen = fresh(); seen.since = at;
};
// Beside the status dot in a game: round trip to host.js (from the pongs), whether Lobby reaches the others directly
// or through its relay, and frames drawn in the last second. The host's own round trip never leaves the machine, so
// it says "host" instead of a number that looks like a fast connection.
let frames = 0, framesFrom = 0, fps = 0, path = '';
const showNet = () => {
  if (!together) return;
  const parts = [], alone = (together.game?.players.length ?? 1) < 2;
  if (together.role === 'host') parts.push('host');
  else if (together.rtt) parts.push(`${Math.max(1, Math.round(together.rtt))} ms`);
  if (path && !alone) parts.push(path);
  if (fps) parts.push(`${fps} fps`);
  ms.textContent = parts.join(' · ');
  ms.title = together.role === 'host' ? 'You host this game, so nothing of yours waits on the network. Others see their round trip to you.' : 'Round trip to the host, how Lobby reaches them, and frames per second. Your own rocket never waits on it.';
};
const countFrames = (at: number) => {
  frames++;
  if (at - framesFrom < 1000) return;
  // A gap over 2 s means the page was hidden and frames stopped: start counting again rather than show a low number.
  if (at - framesFrom < 2000) { fps = Math.round((frames * 1000) / (at - framesFrom)); showNet(); }
  frames = 0; framesFrom = at;
};
const frame = (at: number) => {
  requestAnimationFrame(frame);
  const real = clamp((at - last) / 1000, 0, 0.05), began = performance.now();
  last = at;
  advance(real);
  if (together) countFrames(at);
  if (together?.game || solo) follow(real);
  if (together?.game) { others(real); tellWhere(at); talk(at); }
  if (land && ship) { night(real); paint.frame(real * TIME, land, pad, ship, t); readout(ship); if (paint.pingsMade !== pingsHeard) { pingsHeard = paint.pingsMade; voice?.ping(); } }
  if (!perf.hidden) notePerf(at, performance.now() - began);
};

// ---- Shared game over Lobby's shared sessions. host.js on the host's machine is authoritative; this page flies its
// own rocket, reports its position twenty times a second, and draws everyone else where they were last heard. ----

type Now = { role: 'host' | 'guest'; you: number; state?: string; path?: 'direct' | 'relay' };   // path: how Lobby reaches the others, straight or through its relay
type Shared = {
  open(): Promise<{ ok: true } | { ok: false; reason: string }>;
  current(): Promise<Now | undefined>;
  copyInvitation?(): Promise<{ ok: true } | { ok: false; reason: string }>;   // optional: copies the invitation to the clipboard on the host's click
  join?(): Promise<{ ok: true } | { ok: false; reason: string }>;   // optional: Lobby's own box, where a guest pastes an invitation
  send(data: unknown, opts?: { fast?: boolean }): Promise<{ ok: true } | { ok: false; reason: string }>;
  onMessage(cb: (data: unknown) => void): () => void;
  onChange(cb: (now: Now | undefined) => void): () => void;
  leave(): Promise<void>;
};
type Player = { p: number; name: string; kind: Kind; ready: boolean; flying: boolean; spot: number; points: number; landed: number };
type Game = { seed: number; w: number; h: number; phase: 'waiting' | 'count' | 'play' | 'between' | 'over'; spots: number; round: number; pads: number; left: number; closed?: boolean; night?: boolean; players: Player[] };
const TOGETHER: Kind = 'apollo';   // everyone flies the Apollo in a shared game
type Other = { s: Ship; name: string; x: number; y: number; a: number; vx: number; vy: number; w: number; lv: number; on: boolean; dead: boolean; hx: number; hy: number; seen: number; was: boolean };
const lobby = () => (window as unknown as { lobby?: { shared?: Shared } }).lobby?.shared;
const SPOT = 60;                                   // px per rocket on a pad
// Every course, solo or shared, is this size in px, whatever the window: at K px per metre, 5280 m by 391 m. Each page
// scales it to its own window's height, so hops, climbs and the fuel they take are the same on every screen.
const WORLD_W = 10800, WORLD_H = 800;
const padSize = (g: Game) => Math.min(g.w * 0.25, Math.max(180, g.spots * SPOT + 40));   // px: a spot per player plus 40, at least 180, at most a quarter of the world
let together: { role: 'host' | 'guest'; you: number; game: Game | null; built: string; round: number; ends: number; told: number; sent: number; pads: Pad[]; lag: number; rtt: number; pinged: number; named: number; said: string; saidAt: number; start?: Pad } | null = null;
const people = new Map<number, Other>();
const mine = () => together?.game?.players.find((x) => x.p === together!.you);
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

// The course is WORLD_W by WORLD_H px. Each page shows it at its own window height, as much width as fits,
// scrolling after the rocket; the sky scrolls with it.
const scale = () => {
  const g: World | null = together?.game ?? solo;
  if (!g) { world.style.cssText = ''; sky.style.cssText = ''; stars.style.cssText = ''; zoom = 1; shift = 0; return; }
  if (innerWidth < 1 || innerHeight < 1) return;   // zero-size while hidden: keep the current layout
  const k = innerHeight / g.h, wide = Math.min(g.w, Math.ceil(innerWidth / k));
  zoom = k; shift = (innerWidth - wide * k) / 2; paint.ui = 1 / k;
  world.style.cssText = `width:${wide}px;height:${g.h}px;left:${shift}px;transform:scale(${k})`;
  // Canvas pixels per course px: the screen's, times the zoom, so the course is drawn at the size it's shown rather
  // than stretched. Kept so the star canvas, the widest, stays under 16384 px.
  const dpr = Math.min((window.devicePixelRatio || 1) * k, 16384 / (wide + (g.w - wide) * STARS));
  if ((view !== wide || Math.abs(dpr - viewDpr) > 0.01) && land) {
    view = wide; viewDpr = dpr;   // also on a zoom or DPR change, or it would blur
    paint.resize(view, g.h, dpr, g.w);
    sky.style.cssText = `width:${g.w}px;transition:opacity 500ms ease-out`;
    stars.style.cssText = `width:${view + (g.w - view) * STARS}px;transition:opacity 500ms ease-out`;
    paint.backdrop(land); paint.walls(pad);
  }
};
// Looking back over the course: the wheel, two fingers on a trackpad, or a drag moves the view, which then stays
// where it's put until you fire or turn, or the game moves on to the next pad.
const look = (by: number) => {
  const g: World | null = together?.game ?? solo;
  if (g && view && land) held = clamp((held ?? scroll) + by / zoom, 0, Math.max(0, g.w - view));
};
// The view follows your rocket, staying where it exploded until it respawns, or the target pad while watching;
// clamped at the world's ends.
const follow = (real: number) => {
  const game = together?.game, g: World | null = game ?? solo, v = view;
  if (!land || !v || !g) return;
  const x = (game ? mine()?.flying : true) && ship ? ship.x : (pad ?? land.launch).x;
  const most = Math.max(0, g.w - v), want = clamp(x * K - v / 2, 0, most);
  if (held !== null) scroll = held = clamp(held, 0, most);   // looking back: the view stays where it was put
  else { scroll += (want - scroll) * (1 - Math.pow(0.03, real)); if (Math.abs(want - scroll) < 0.2) scroll = want; }
  paint.scroll = Math.round(scroll * 2) / 2;
  sky.style.transform = `translateX(${-paint.scroll}px)`; stars.style.transform = `translateX(${-paint.scroll * STARS}px)`;
  // Pad off-screen: show an arrow on that side at its height.
  const px = pad && (!game || game.phase === 'play') ? pad.x * K - paint.scroll : NaN, off = px < -8 ? -1 : px > v + 8 ? 1 : 0;
  arrow.hidden = !off;
  if (off) { arrow.classList.toggle('is-left', off < 0); arrow.style.top = `${Math.round((g.h - pad!.y * K) * zoom - 18)}px`; }
};
// Places you on a pad, the shared launch pad unless told otherwise: your own spot if clear, else the nearest clear
// place on it. Clear means GAP rocket widths from every other rocket there that is standing, taking off or landing
// (within 30 m above it).
// Returns null when nowhere is clear; the caller retries shortly.
const placeMe = (d = land!.launch): Ship | null => {
  const g = together!.game!, me = mine(), l = land!, wide = widthOf(TOGETHER);
  const n = Math.max(1, g.spots), each = d.len / n, spot = Math.min(n - 1, Math.max(0, me?.spot ?? 0));
  const lo = d.x - d.len / 2 + wide / 2, hi = d.x + d.len / 2 - wide / 2, want = clamp(d.x - d.len / 2 + each * (spot + 0.5), lo, hi);
  const there = [...people].filter(([p, o]) => counts(p, o)).map(([, o]) => o).filter((o) => !o.dead && Math.abs(o.x - d.x) <= d.len / 2 + wide && o.y - d.y < 30).map((o) => o.x);
  const clear = (x: number) => there.every((o) => Math.abs(o - x) >= wide * GAP);
  for (let k = 0; k <= Math.ceil(hi - lo); k++) for (const x of [want + k, want - k]) if (x >= lo && x <= hi && clear(x)) return shipAt(l, TOGETHER, 1, x, d);
  return null;
};
const GAP = 1.5;   // min centre spacing on a pad, in rocket widths: half a rocket between their feet
// Standing width of a craft, from the outside of its left foot to the outside of its right.
const widthOf = (k: Kind) => { const p = CRAFTS[k].pts; let a = Infinity, b = -Infinity; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return b - a; };
// Builds the shared game's terrain, again whenever the seed, world size or start-pad spots change. The game starts on
// a ground pad where solo play has the deck.
const build = () => {
  const g = together!.game!, key = `${g.seed}:${g.w}:${g.h}:${g.spots}`;
  if (g.w === 0) return;
  if (key === together!.built && land) { scale(); return; }
  together!.built = key;
  fitted = [g.w, g.h];
  land = courseOf(g.seed, g.w, g.h, K, padSize(g), g.pads);
  const L = land.launch, floor = L.y - 32 / K;
  const start: Pad = { x: L.x, y: floor + PAD_THICK / K, len: padSize(g) / K, thick: PAD_THICK / K, born: 0, gone: 0, used: true, ground: true };
  land.launch = together!.start = start;
  solo = null; view = 0; scale();
  together!.round = -1;
  pads(g);
  ship = mine()?.flying ? placeMe() ?? shipAt(land!, TOGETHER, 1, land!.launch.x, land!.launch) : null;
  if (!ship) { ship = shipAt(land, TOGETHER); ship.dead = true; }
  for (const o of people.values()) o.s = shipAt(land, o.s.craft.kind);
  held = null;
  scroll = clamp(land.launch.x * K - view / 2, 0, Math.max(0, g.w - view));
};
// Sets the current pad, identical on every machine, and the previous one, which everyone takes off from.
const pads = (g: Game) => {
  // Wait for the shared course: until the host's size arrives, the land is still the solo course.
  if (!land?.course || !together!.start || g.round === together!.round) return;
  together!.round = g.round; held = null;
  const list: Pad[] = [];
  // Pads run left to right along the course, the same on every screen.
  const len = padSize(g) / K, thick = PAD_THICK / K;
  (land.course ?? []).slice(0, g.round).forEach((c, i) => list.push({ x: c.x, y: c.y + thick, len, thick, born: 0, gone: 0, used: false, ground: true, night: nightPad(g.seed, i, g.pads) }));
  together!.pads = list;
  // If you landed on the pad that is now the launch pad, you stay where you came down, unless that's too close to
  // another rocket; then whichever player joined later moves, consistently on both pages.
  const near = (x: number) => [...people.entries()].some(([p, o]) => p < together!.you && !o.dead && Math.abs(o.x - x) < widthOf(TOGETHER) * GAP && Math.abs(o.y - (ship?.y ?? 0)) < 5);
  const stays = !!ship && !ship.dead && ship.on === 'pad' && !!pad && g.round >= 2 && Math.abs(pad.x - list[g.round - 2].x) < 1e-6 && !near(ship.x);
  pad = g.phase === 'play' || g.phase === 'between' ? list[g.round - 1] ?? null : null;
  if (pad) pad.used = false;
  // The previous pad is now the launch pad; the start pad and older ones stay behind it, grey and solid.
  land.launch = g.round >= 2 ? list[g.round - 2] : together!.start!;
  land.past = g.round >= 2 ? [together!.start!, ...list.slice(0, g.round - 2)] : [];
  paint.walls(pad);
  // Full tank for everyone: where they stand if they landed here, else on their own spot.
  if (mine()?.flying && ship) ship = stays ? shipAt(land, TOGETHER, 1, ship.x, land.launch) : placeMe() ?? shipAt(land, TOGETHER, 1, land.launch.x, land.launch);
};
const landedOn = () => {
  const g = together?.game;
  if (g?.phase === 'play' && mine()?.landed === 0) void lobby()?.send({ t: 'landed', round: g.round });
  // Landed: the pad's lamp goes out for you until the next pad.
  if (pad) pad.dark = true;
};
// Hitting a rocket standing on a pad or the deck destroys you. In the air, rockets pass through each other.
const touching = (s: Ship) => {
  if (s.dead || s.on) return;
  for (const [p, o] of people) {
    if (!o.on || o.dead || !counts(p, o)) continue;
    // Use its drawn height; standing, it's upright.
    const pts = o.s.points, high = outlineSpan(o.s.craft).top;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) { if (pts[i + 1] > high) continue; const x = worldX(o.s, pts[i], pts[i + 1]), y = worldY(o.s, pts[i], pts[i + 1]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    y1 = Math.max(y1, worldY(o.s, 0, high));
    for (let i = 0; i < s.points.length; i += 2) {
      const x = worldX(s, s.points[i], s.points[i + 1]), y = worldY(s, s.points[i], s.points[i + 1]);
      if (x > x0 - 0.3 && x < x1 + 0.3 && y > y0 - 0.3 && y < y1 + 0.3) { blowUpOn(s); return; }
    }
  }
};
// Another rocket is solid only while its player is flying in this game and was heard from in the last 3 s. A player
// or page that has gone is drawn by no one, so it's in no one's way.
const counts = (p: number, o: { seen: number }) => performance.now() - o.seen <= 3000 && !!together?.game?.players.some((x) => x.p === p && x.flying);
// Draws everyone else where they were last heard, extrapolated by the message lag plus a frame and eased into place.
// A rocket that exploded explodes here too; on respawn it appears at once.
const others = (real: number) => {
  const g = together!.game!, list: { s: Ship; name: string; ready: boolean }[] = [], now = performance.now(), waiting = g.phase === 'waiting' || g.phase === 'count';
  const ease = 1 - Math.pow(0.55, real * 60);
  for (const [p, o] of people) {
    const who = g.players.find((x) => x.p === p);
    if (!who?.flying || now - o.seen > 3000) continue;
    const s = o.s;
    if (o.dead && !o.was) { o.was = true; s.x = o.x; s.y = o.y; s.a = o.a; s.vx = o.vx; s.vy = o.vy; s.hit = { x: o.hx, y: o.hy, side: 0 }; s.dead = true; paint.explode(s); dig(s); }
    if (!o.dead && o.was) { o.was = false; s.dead = false; s.x = o.x; s.y = o.y; s.a = o.a; }
    if (o.dead) continue;
    const ahead = o.on ? 0 : Math.min(0.5, (now - o.seen) / 1000 + together!.lag) * TIME;
    const x = o.x + o.vx * ahead, y = o.y + o.vy * ahead, a = o.a + o.w * ahead;
    s.x += (x - s.x) * ease; s.y += (y - s.y) * ease; s.a += (a - s.a) * ease;
    if (Math.hypot(x - s.x, y - s.y) > 40) { s.x = x; s.y = y; s.a = a; }
    s.vx = o.vx; s.vy = o.vy; s.w = o.w; s.on = o.on ? 'pad' : null;
    const T = s.craft.body.thrusters;
    for (let i = 0; i < T.length; i++) s.lvl[i] = T[i].side ? 0 : o.lv;
    list.push({ s, name: who.name, ready: waiting && who.ready });
  }
  paint.others = list;
  paint.ready = waiting && mine()?.ready === true;
};
// Sends your position to host.js twenty times a second as fast messages, so a lost one is covered by the next, plus
// a ping every 2 s to measure message lag.
const tellWhere = (now: number) => {
  if (!ship || !together || now - together.sent < 50 || !mine()?.flying) return;
  together.sent = now;
  if (now - together.pinged > 2000) { together.pinged = now; void lobby()?.send({ t: 'ping', n: now }, { fast: true }); }
  let lv = 0;
  ship.craft.body.thrusters.forEach((T, i) => { if (!T.side) lv = Math.max(lv, ship!.lvl[i]); });
  const r = (v: number, d: number) => +v.toFixed(d);
  const at = { t: 'at', x: r(ship.x, 2), y: r(ship.y, 2), a: r(ship.a, 3), vx: r(ship.vx, 2), vy: r(ship.vy, 2), w: r(ship.w, 3), lv: r(lv, 2), l: ship.legs, on: ship.on && !ship.dead ? 1 : 0, d: ship.dead ? 1 : 0, hx: r(ship.hit?.x ?? ship.x, 2), hy: r(ship.hit?.y ?? ship.y, 2) };
  // Standing or wrecked and unchanged: send only twice a second, still well inside the 3 s after which others treat
  // it as gone. Any change is sent at once.
  const same = `${at.x} ${at.y} ${at.a} ${at.lv} ${at.l} ${at.on} ${at.d}`;
  if ((at.on || at.d) && same === together.said && now - together.saidAt < 500) return;
  together.said = same; together.saidAt = now;
  void lobby()?.send(at, { fast: true });
};
// Centre status line and corner scoreboard, refreshed five times a second.
const talk = (now: number) => {
  if (!together?.game || now - together.told < 200) return;
  together.told = now;
  const g = together.game, me = mine(), left = Math.max(0, together.ends - now), secs = Math.ceil(left / 1000);
  const ready = g.players.filter((x) => x.flying && x.ready).length, flying = g.players.filter((x) => x.flying);
  let main = '', sub = '', dim = false;
  if (!me?.flying && g.phase !== 'waiting') { main = 'Watching'; sub = "You'll fly in the next game."; }
  else if (me && !me.flying) { main = 'Watching'; sub = 'Six fly at once: you’ll fly when a place comes free.'; }
  else if (g.phase === 'waiting') {
    if (g.players.length === 1) main = 'Waiting for others';
    else if (me?.ready) { const wait = flying.filter((x) => !x.ready).map((x) => x.name); main = wait.length ? `Waiting for ${wait.join(', ')}` : 'Starting'; }
    else main = 'Press R when you’re ready';
    // Keys are named in the main line and the buttons are top right, so the subline covers only what's left.
    sub = g.players.length === 1 ? (together.role === 'host' ? 'Invite them with the copy button, top right' : '') : together.role === 'host' && ready >= 2 && !me?.ready ? '' : together.role === 'host' && ready >= 2 ? 'S starts now' : '';
  } else if (g.phase === 'count') main = String(Math.max(1, secs));
  else if (g.phase === 'play') {
    if (me && me.landed > 0) { main = `Landed ${ordinal(me.landed)}`; sub = together.ends ? 'Waiting for the rest' : ''; }
    else if (g.closed) { const up = ship && !ship.dead && !ship.on; main = up ? 'Time’s up · land now' : 'You missed this pad'; sub = up ? 'Miss, and you start the next pad with everyone' : 'You’ll start the next one with everyone'; }
    // Time left to lift off again after a crash: faint while airborne, full once down and waiting.
    else if (together.ends) { main = `0:${String(secs).padStart(2, '0')}`; sub = 'to lift off'; dim = !!ship && !ship.dead && !ship.on; }
  } else if (g.phase === 'between') main = g.round >= g.pads ? '' : 'Next pad';
  else if (g.phase === 'over') {
    const top = [...g.players].sort((a, b) => b.points - a.points)[0];
    main = top ? `${top.p === together.you ? 'You win' : `${top.name} wins`} · ${top.points} points` : 'Game over';
    sub = together.role === 'host' ? 'S plays again' : 'Waiting for the host';
  }
  say.children[0].textContent = main; say.children[1].textContent = sub; say.classList.toggle('is-dim', dim);
  // Corner scoreboard: everyone, with a tick or their points.
  const rows = [...g.players].sort((a, b) => (g.phase === 'waiting' ? a.spot - b.spot : b.points - a.points));
  board.replaceChildren(...rows.map((x) => {
    const row = document.createElement('p'), who = document.createElement('span'), what = document.createElement('b');
    who.textContent = x.p === together!.you ? 'You' : x.name;
    what.textContent = !x.flying ? 'watching' : g.phase === 'waiting' || g.phase === 'count' ? (x.ready ? '✓' : '–') : String(x.points);
    row.classList.toggle('is-you', x.p === together!.you); row.classList.toggle('is-ok', (g.phase === 'waiting' && x.ready) || (g.phase === 'play' && x.landed > 0));
    row.append(who, what);
    return row;
  }));
};

// Messages from host.js: 'game', the full game state (reliable); 'pos', everyone's positions (fast); 'pong', the reply
// to a ping. Each is validated, and player names are untrusted text, only ever set as textContent.
const fromHost = (data: unknown) => {
  if (!together || typeof data !== 'object' || data === null) return;
  const m = data as { t?: unknown };
  if (m.t === 'game') {
    const g = data as Game;
    if (![g.seed, g.w, g.h, g.spots, g.round, g.pads, g.left].every(Number.isFinite) || !Array.isArray(g.players)) return;
    g.players = g.players.filter((x) => x && Number.isFinite(x.p) && KINDS.includes(x.kind)).map((x) => ({ ...x, name: String(x.name ?? '').slice(0, 32) }));
    const first = !together.game;
    together.game = g; showNight();
    together.ends = g.left >= 0 ? performance.now() + g.left : 0;
    for (const p of [...people.keys()]) if (!g.players.some((x) => x.p === p)) people.delete(p);
    if (first) { paint.simple = true; hint.classList.add('is-gone'); box.classList.add('is-together'); }
    build();
    if (land) pads(g);
    const me = mine();
    if (together.role === 'host' && me && hostName && me.name !== hostName && performance.now() - together.named > 1000) { together.named = performance.now(); void lobby()?.send({ t: 'name', name: hostName }); }
    if (me && !me.flying && ship && !ship.dead) ship.dead = true;
    if (me?.flying && ship?.dead && g.phase === 'waiting') ship = placeMe() ?? ship;   // no clear spot yet: retried in 0.3 s
    together.told = 0;
    return;
  }
  if (m.t === 'pong') {
    const n = (data as { n?: unknown }).n;
    if (typeof n === 'number' && Number.isFinite(n)) {
      const rtt = performance.now() - n, one = clamp(rtt / 2000 + 0.025, 0, 0.3);
      together.lag += (one - together.lag) * 0.5;
      // Shown beside the dot, eased the same way so one slow reply doesn't make the number jump.
      together.rtt = together.rtt ? together.rtt + (rtt - together.rtt) * 0.5 : rtt;
      showNet();
    }
    return;
  }
  if (m.t === 'pos' && land) {
    const list = (data as { list?: unknown }).list;
    if (!Array.isArray(list)) return;
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    for (const e of list as { p: number; kind: Kind; x: number; y: number; a: number; vx: number; vy: number; w: number; lv: number; l: number; on: number; d: number; hx: number; hy: number }[]) {
      // Skip players not in the game: a fast message can arrive after the reliable one saying they left.
      if (!e || e.p === together.you || ![e.p, e.x, e.y, e.a].every(Number.isFinite) || !KINDS.includes(e.kind) || !together.game?.players.some((x) => x.p === e.p)) continue;
      let o = people.get(e.p);
      if (!o || o.s.craft.kind !== e.kind) { const s = shipAt(land, e.kind); s.x = e.x; s.y = e.y; s.a = e.a; o = { s, name: '', x: e.x, y: e.y, a: e.a, vx: 0, vy: 0, w: 0, lv: 0, on: true, dead: false, hx: e.x, hy: e.y, seen: 0, was: false }; people.set(e.p, o); }
      o.x = e.x; o.y = e.y; o.a = e.a; o.vx = n(e.vx); o.vy = n(e.vy); o.w = n(e.w); o.hx = n(e.hx) || e.x; o.hy = n(e.hy) || e.y;
      o.lv = clamp(n(e.lv), 0, 1); o.s.legs = clamp(n(e.l), 0, 1); o.on = e.on === 1; o.dead = e.d === 1; o.seen = performance.now();
    }
  }
};
// Status dot: green while live, amber while Lobby reconnects.
const showState = (now: Now) => {
  const on = now.state !== 'reconnecting';
  live.classList.toggle('is-off', !on);
  live.title = on ? 'Live' : 'Reconnecting';
  live.setAttribute('aria-label', live.title);
  path = now.path === 'direct' || now.path === 'relay' ? now.path : '';
  showNet();
};
let leaving = false;   // left a game Lobby is still closing: ignore its updates so they can't rejoin it
const enter = (now: Now) => {
  if (leaving) return;
  showState(now);
  if (together) return;
  together = { role: now.role, you: now.you, game: null, built: '', round: -1, ends: 0, told: 0, sent: 0, pads: [], lag: 0.05, rtt: 0, pinged: 0, named: 0, said: '', saidAt: 0 };
  say.hidden = false; board.hidden = false; quit.hidden = false; net.hidden = false;
  copy.hidden = !(now.role === 'host' && typeof lobby()?.copyInvitation === 'function');
  // The host leaving ends the game for everyone; a guest leaving, only for them.
  const label = now.role === 'host' ? 'End the game for everyone (H)' : 'Leave the game (H)';
  quit.setAttribute('aria-label', label.replace(' (H)', '')); quit.title = label;
  void lobby()?.send({ t: 'hello', w: WORLD_W, h: WORLD_H });
  // Host only, after the stored setting is read: a reopened page must not send night before it knows it.
  if (now.role === 'host') void nightRead.then(() => { if (together?.role === 'host') void lobby()?.send({ t: 'night', on: DARK.all > 0 }); });
  showNight();
};
const leave = () => {
  if (!together) return;
  together = null; people.clear(); paint.others = []; paint.simple = false;
  say.hidden = true; board.hidden = true; arrow.hidden = true; quit.hidden = true; net.hidden = true; ms.textContent = ''; fps = 0; frames = 0; framesFrom = 0; copy.hidden = true; box.classList.remove('is-together');
  world.style.cssText = ''; sky.style.cssText = ''; stars.style.cssText = ''; paint.scroll = 0;
  showNight();
  fit();
};
// The name the host plays under: asked on H, kept for next time, and sent to host.js once the game opens.
let hostName = '';
const nameRead = readName().then((n) => { hostName = n; });
const askForName = () => {
  if (!lobby() || together || leaving || !ask.hidden) return;
  void nameRead.then(() => {
    askName.value = hostName; ask.hidden = false; hint.classList.add('is-gone');
    keys.up = keys.left = keys.right = false;
    askName.focus(); askName.select();
  });
};
const stopAsking = () => { ask.hidden = true; askName.blur(); };
// Enter is handled here, not as a form submit: Lobby's page sandbox doesn't allow forms.
const askDone = () => {
  const name = cutName(askName.value);
  if (!name) return;
  hostName = name; void keepName(name);
  stopAsking();
  void hostOrLeave();   // still inside the Enter key press
};
ask.addEventListener('submit', (e) => e.preventDefault());
askName.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') { e.preventDefault(); askDone(); }
  else if (e.key === 'Escape') { e.preventDefault(); stopAsking(); }
});
const hostOrLeave = async () => {
  const shared = lobby();
  if (!shared) return;
  // Leave at once and return to solo play while Lobby closes the session.
  if (together) { leaving = true; leave(); void shared.leave().catch(() => undefined).finally(() => { leaving = false; }); return; }
  const opened = await shared.open().catch((e: unknown) => ({ ok: false as const, reason: e instanceof Error ? e.message : 'The game could not be opened.' }));
  if (!opened.ok) { say.hidden = false; say.children[0].textContent = ''; say.children[1].textContent = opened.reason; setTimeout(() => { if (!together) say.hidden = true; }, 4000); return; }
  const now = await shared.current();
  if (now) enter(now);
};
// J: join someone's game. Lobby shows its own box, where the person pastes the invitation they were sent; this page
// never sees it, and only hears whether they joined. Called straight from the key press, which Lobby requires.
const CANCELLED = 'The person did not join.';   // Lobby's words for Cancel: nothing to say
const joinGame = async () => {
  const shared = lobby();
  if (!shared || together || leaving) return;   // leaving: Lobby is still closing the last game
  const asked = typeof shared.join === 'function'
    ? shared.join().catch((e: unknown) => ({ ok: false as const, reason: e instanceof Error ? e.message : 'The game could not be joined.' }))
    : Promise.resolve({ ok: false as const, reason: 'Update Lobby to join a game from here.' });
  const joined = await asked;
  if (!joined.ok) {
    if (joined.reason === CANCELLED) return;
    say.hidden = false; say.children[0].textContent = ''; say.children[1].textContent = joined.reason;
    setTimeout(() => { if (!together) say.hidden = true; }, 4000);
    return;
  }
  const now = await shared.current();
  if (now) enter(now);
};
// If the page opens inside a game, join it: always for a guest, and for the host when the page is reopened.
const joinIfIn = async () => {
  const shared = lobby();
  if (!shared) return;
  try {
    shared.onMessage(fromHost);
    shared.onChange((now) => {
      if (now) { enter(now); return; }
      // Ended by someone else: explain for 4 s so a guest knows why they're flying alone.
      const was = together?.role;
      leave();
      if (was && !leaving) { say.hidden = false; say.children[0].textContent = was === 'guest' ? 'The host ended the game' : 'The game ended'; say.children[1].textContent = ''; setTimeout(() => { if (!together) say.hidden = true; }, 4000); }
    });
  } catch { return; }
  const now = await shared.current().catch(() => undefined);
  if (now) enter(now);
};
addEventListener('resize', () => { if (together?.game || solo) scale(); });
// In a game, tell host.js every second that this page is alive. A timer, not the frame loop, because frames stop while
// hidden. Lobby keeps a closed page in the session, so silence is all host.js has to go on; after 5 s it stops waiting.
setInterval(() => { if (together) void lobby()?.send({ t: 'here' }, { fast: true }); }, 1000);

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyM') { if (!e.repeat) toggleSound(); return; }
  if (e.code === 'KeyN') { if (!e.repeat) toggleNight(); return; }
  if (DEV && e.code === 'KeyP') { if (!e.repeat) showPerf(perf.hidden); return; }
  if (DEV && e.code === 'KeyT') { if (!e.repeat) { if (!tune.childElementCount) buildTune(); tune.hidden = !tune.hidden; } return; }
  if (!ask.hidden) return;   // typing the host's name
  if (e.code === 'KeyH') { e.preventDefault(); if (!e.repeat) { if (together) void hostOrLeave(); else askForName(); } return; }   // preventDefault: the H mustn't type into the name box it opens
  if (e.code === 'KeyJ') { if (!e.repeat) void joinGame(); return; }
  if (e.code === 'KeyR') { if (!e.repeat && together?.game?.phase === 'waiting' && mine()?.flying) void lobby()?.send({ t: 'ready', on: !mine()!.ready }); return; }
  if (e.code === 'KeyS') { if (!e.repeat && together?.role === 'host') { const ph = together.game?.phase; if (ph === 'waiting') void lobby()?.send({ t: 'start' }); else if (ph === 'over') void lobby()?.send({ t: 'again' }); } return; }
  const k = KEY[e.code];
  if (!k) return;
  keys[k] = true; e.preventDefault(); held = null;
  hint.classList.add('is-gone');
});
addEventListener('keyup', (e) => { const k = KEY[e.code]; if (k) keys[k] = false; });
// (preventDefault: or a sideways swipe on a trackpad goes back a page. Not with Ctrl: that's a pinch, to zoom)
addEventListener('wheel', (e) => {
  if (e.ctrlKey || (e.target as Element | null)?.closest?.('.tune, .ask')) return;
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerWidth : 1;
  look((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit);
}, { passive: false });
box.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || (e.target as Element).closest('button, input, a, .tune, .ask, .board')) return;
  dragAt = e.clientX; box.setPointerCapture(e.pointerId);
});
box.addEventListener('pointermove', (e) => { if (dragAt === null) return; look(dragAt - e.clientX); dragAt = e.clientX; box.classList.add('is-dragged'); });
const drop = () => { dragAt = null; box.classList.remove('is-dragged'); };
box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
addEventListener('blur', () => { keys.up = keys.left = keys.right = false; });
// Hidden: frames stop on their own; hold the audio too.
document.addEventListener('visibilitychange', () => hold(document.visibilityState === 'hidden'));
mute.addEventListener('click', () => { toggleSound(); mute.blur(); });
nightBox.addEventListener('click', () => { toggleNight(); nightBox.blur(); });
quit.replaceChildren(icon('leave', 15, 1.7));
copy.replaceChildren(icon('copy', 15, 1.7));
let copied = 0;
copy.addEventListener('click', () => {
  copy.blur();
  void lobby()?.copyInvitation?.().then((r) => {
    if (!r.ok) { copy.title = r.reason; return; }
    copy.replaceChildren(icon('check', 15, 1.7)); copy.title = 'Copied';
    clearTimeout(copied); copied = window.setTimeout(() => { copy.replaceChildren(icon('copy', 15, 1.7)); copy.title = 'Copy invitation'; }, 1500);
  });
});
quit.addEventListener('click', () => { quit.blur(); void hostOrLeave(); });

new ResizeObserver(refit).observe(box);
fit();
showBest(0); showSound(); showNight();
requestAnimationFrame(frame);
requestAnimationFrame(() => box.classList.add('is-in'));   // a frame after mount, so the fade-in transition runs

fetchBest(kind);
void joinIfIn();
void readSound().then((on) => { if (on !== soundOn()) { setSound(on); showSound(); } });
// Stored night setting: start fully dark rather than fading into it.
nightRead.then((on) => { DARK.all = on ? 1 : 0; sun = on ? 1 : 0; wasNight = on; showNight(); });
