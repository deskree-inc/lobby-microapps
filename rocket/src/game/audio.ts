import { clamp, smooth } from './math';
import { mixer, soundOn } from './sound';
import { tuneOf, type SoundId } from './tune';
import type { Body } from './vehicle';

// (Mission Control's flight sound, whole: flight/audio.ts there. What's changed is only what it listens to: not that
// flight's own state but this much of any flight's, which the game fills in from its capsule every frame (Lander.tsx).
// So everything a whole flight can sound like is still in here, the booster's and space's too; the game reaches the
// capsule's part of it: its engine and jets, the igniter, the cut and its hiss, the wind, the radar's beeps, touchdown
// and its settling, and the explosion)
export type Ev = 'liftoff' | 'maxq' | 'burnout' | 'sep' | 'gear' | 'entry' | 'touchdown' | 'crash' | 'lost' | 'boosterdown' | 'collide' | 'misfire';
export type Heard = {
  body: Body; lvl: ArrayLike<number>; thr: number; stage: number; t: number;
  big: boolean;   // (a booster's engine, heard as one; not, a lander's, which listens for the ground by radar)
  over: boolean; resting: boolean; crashed: boolean; landed: boolean; dud: number;
  booster: { on: boolean; cut: number } | null;
  rho: number; alt: number; q: number; speed: number; vv: number; heat: number; a: number; pro: number;
  legs: number; gearCmd: boolean;
};
type Sim = Heard;

// The flight, heard. All of it made here, nothing from files: noise of three colours (white, brown, and a crackle of
// sharp spikes, the sound a rocket's jet tears the air with) shaped by filters, and a few tones.
//
// What stays on while it flies, following the sim every frame:
//   the engine: a deep rumble that wavers as combustion does, a sub-bass under it, the roar of its jet and the crackle
//     on that, a turbopump's whine; all of it louder and rounder by the ground (the pad, a landing) where it comes back
//     off it. At full thrust in the air it crackles, the popping of little shock waves. Out of the air the roar,
//     the crackle and the whine go, and what's left is what comes through the hull: a thrum
//   the side jets: a hiss each, left and right
//   the air: wind by how hard it's pushing (dynamic pressure), buffeting round max-Q
//   entry: the roar of the heat, and a sizzle on it
//   the capsule's systems: fans, a pump cycling, the electrics, faint under it all and plain once it's coasting in space
//   before separation: the pushers' lines hissing as they fill
// And what happens once: the igniter and the catch, a misfire's purge, the clamps letting go, the shutdown, a
// booster running dry, max-Q's groan, the pyros and the ring of separation, legs folding and gear locking down, the
// edge of space, the way in, the radar's beeps on the way down, and the creak and vent after touchdown.
// Explosions, near or far.

type Mix = { c: AudioContext; out: AudioNode; hiss: AudioBuffer };
type Bufs = { white: AudioBuffer; pink: AudioBuffer; brown: AudioBuffer; crackle: AudioBuffer; shock: AudioBuffer; slow: AudioBuffer; verb: AudioBuffer };
const made = new WeakMap<AudioContext, Bufs>();
function bufsOf(c: AudioContext, white: AudioBuffer): Bufs {
  let b = made.get(c);
  if (b) return b;
  const sr = c.sampleRate, n = sr * 4;
  // (brown: white summed up, leaking back to nothing: all low)
  const brown = c.createBuffer(1, n, sr), bd = brown.getChannelData(0);
  let v = 0, top = 0;
  for (let i = 0; i < n; i++) { v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = v; top = Math.max(top, Math.abs(v)); }
  for (let i = 0; i < n; i++) bd[i] /= top;
  // (pink: between the two, equal in every octave: a roar's colour, where white is a hiss's)
  const pink = c.createBuffer(1, n, sr), pd = pink.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0; top = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; pd[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; top = Math.max(top, Math.abs(pd[i])); }
  for (let i = 0; i < n; i++) pd[i] /= top;
  // (crackle: sharp spikes at random, mostly small and a few big, each a jump up, an undershoot, gone in a few samples)
  const crackle = c.createBuffer(1, n, sr), cd = crackle.getChannelData(0), every = sr / 520;
  for (let i = 0; i < n - 6; i++) if (Math.random() < 1 / every) { const a = Math.pow(Math.random(), 2.6); cd[i] += a; cd[i + 1] += 0.55 * a; cd[i + 2] -= 0.35 * a; cd[i + 3] -= 0.2 * a; }
  // (shock: the crackle of a big engine at full thrust, the popping a rocket tears the air with: little shock waves,
  // each an N, a jump up, a fall through to as far below, a jump back; a millisecond or so long; in bursts, most of
  // them small and a few loud enough to snap)
  const shock = c.createBuffer(1, n, sr), kd = shock.getChannelData(0);
  for (let i = 0, rate = 1; i < n - 120; i++) {
    if (i % 2205 === 0) rate = 0.25 + Math.pow(Math.random(), 0.7) * 1.75;   // (busier and quieter by turns, twenty times a second)
    if (Math.random() < (110 * rate) / sr) { const a = Math.pow(Math.random(), 1.8), L = Math.round(sr * (0.0004 + Math.random() * 0.0013)); for (let j = 0; j < L; j++) kd[i + j] += a * (1 - (2 * j) / L); }
  }
  // (slow: a smooth random wander, ±1, twelve turns a second at its own rate: played slower or faster for what should waver)
  const slow = c.createBuffer(1, n * 2, sr), sd = slow.getChannelData(0), seg = Math.round(sr / 12), pts = Math.ceil(sd.length / seg) + 1, rnd = Array.from({ length: pts }, () => Math.random() * 2 - 1);
  rnd[pts - 1] = rnd[0];
  for (let i = 0; i < sd.length; i++) { const j = Math.floor(i / seg), f = (1 - Math.cos(((i % seg) / seg) * Math.PI)) / 2; sd[i] = rnd[j] + (rnd[Math.min(pts - 1, j + 1)] - rnd[j]) * f; }
  // (the room it's heard in: wide open, two and a half seconds of decay, its own noise each side)
  const len = Math.round(sr * 2.6), verb = c.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) { const d = verb.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-3.2 * i) / len * 2.6) * (i < sr * 0.012 ? i / (sr * 0.012) : 1); }
  b = { white, pink, brown, crackle, shock, slow, verb };
  made.set(c, b);
  return b;
}

export function flightSound() {
  const m = mixer() as Mix | null;
  if (!m) return null;
  const { c } = m, B = bufsOf(c, m.hiss);
  const bus = c.createGain(); bus.gain.value = 1; bus.connect(m.out);
  const cont = c.createGain(); cont.gain.value = 0.5; cont.connect(bus);   // (what stays on, apart: shut at once when the flight's over)
  const room = c.createConvolver(); room.buffer = B.verb; const roomOut = c.createGain(); roomOut.gain.value = 0.55; room.connect(roomOut).connect(m.out);
  const all: AudioScheduledSourceNode[] = [];

  // ---- the pieces ----
  const loop = (buf: AudioBuffer, rate = 1) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * buf.duration); all.push(s); return s; };
  const filt = (type: BiquadFilterType, f: number, q = 0.7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
  const gain = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; };
  const osc = (type: OscillatorType, f: number) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); all.push(o); return o; };
  // (a slow random wander about 0, so many turns a second: its gain is how far)
  const wander = (hz: number) => { const g = gain(0); loop(B.slow, hz / 12).connect(g); return g; };
  const to = (p: AudioParam, v: number, tc = 0.05) => p.setTargetAtTime(v, c.currentTime, tc);

  // ---- each sound's own channel (tune.ts, set in the sound panel): on or off, how loud, and how heavy, its lows
  // raised and its highs cut, or the other way. How high it is goes in where its pitches and filters are set ----
  type Ch = { id: SoundId; lvl: GainNode; lo: BiquadFilterNode; hi: BiquadFilterNode };
  const kept: Ch[] = [];
  const tuneCh = (ch: Ch, at = c.currentTime) => {
    const t = tuneOf(ch.id);
    ch.lvl.gain.setTargetAtTime(t.on ? t.level : 0, at, 0.03);
    ch.lo.gain.setTargetAtTime(9 * t.weight, at, 0.03); ch.hi.gain.setTargetAtTime(-9 * t.weight, at, 0.03);
  };
  const chan = (id: SoundId, dst: AudioNode, live = true) => {
    const lo = filt('lowshelf', 220), hi = filt('highshelf', 2400), lvl = gain(1), ch = { id, lvl, lo, hi };
    lo.connect(hi).connect(lvl).connect(dst);
    const t = tuneOf(id); lvl.gain.value = t.on ? t.level : 0; lo.gain.value = 9 * t.weight; hi.gain.value = -9 * t.weight;
    if (live) kept.push(ch);
    return { in: lo as AudioNode, out: lvl };
  };
  const P = (id: SoundId) => tuneOf(id).pitch;

  // ---- the engine ----
  const eng = gain(1); eng.connect(cont);
  const engVerb = gain(0); eng.connect(engVerb).connect(room);
  const sputter = gain(1); sputter.connect(eng);
  const chRumble = chan('rumble', sputter).in, chRoar = chan('roar', sputter).in, chCrackle = chan('crackle', sputter), chWhine = chan('whine', sputter).in, chHull = chan('hull', sputter).in;
  const rumbleF = filt('lowpass', 80), rumbleG = gain(); loop(B.brown).connect(rumbleF).connect(rumbleG).connect(chRumble);
  const flutter = wander(9); flutter.connect(rumbleG.gain);                     // (combustion's never steady: the rumble wavers)
  const sub = osc('triangle', 34), subG = gain(); sub.connect(subG).connect(chRumble);
  // (the roar: a jet's own noise is low and heavy, pink not white, and driven hard enough to break up: so pink noise, a
  // low ceiling, pushed through a soft clip, churning (white noise filtered high was a gas leak, not a thruster))
  const drive = c.createWaveShaper(), curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = (i / 511.5 - 1) * 3.2; curve[i] = Math.tanh(x) / Math.tanh(3.2); }
  drive.curve = curve; drive.oversample = '2x';
  const roarH = filt('highpass', 45), roarF = filt('lowpass', 400, 0.9), roarIn = gain(1.6), roarG = gain(), churn = wander(14);
  loop(B.pink).connect(roarH).connect(roarF).connect(roarIn).connect(drive).connect(roarG).connect(chRoar); churn.connect(roarG.gain);
  const bodyF = filt('bandpass', 170, 1.1), bodyG = gain(); loop(B.brown).connect(bodyF).connect(bodyG).connect(chRumble);
  const crackH = filt('highpass', 700), crackF = filt('lowpass', 7000), crackG = gain(), crackSrc = loop(B.crackle); crackSrc.connect(crackH).connect(crackF).connect(crackG).connect(chCrackle.in);
  const shockF = filt('highpass', 250), shockL = filt('lowpass', 6500), shockG = gain(), bursts = wander(2.5), shockFar = gain(0.9), shockSrc = loop(B.shock); shockSrc.connect(shockF).connect(shockL).connect(shockG).connect(chCrackle.in); bursts.connect(shockG.gain); chCrackle.out.connect(shockFar).connect(room);   // (heard from far below it: some of it the room's)
  const whine = osc('sine', 600), whineG = gain(), vib = wander(5); vib.gain.value = 18; vib.connect(whine.frequency); whine.connect(whineG).connect(chWhine);
  const hullF = filt('bandpass', 95, 3), hullG = gain(); loop(B.brown).connect(hullF).connect(hullG).connect(chHull);

  // ---- the side jets, one each side ----
  const jets = [-0.55, 0.55].map((pan) => { const f = filt('bandpass', 3400, 1.1), g = gain(), p = c.createStereoPanner(); p.pan.value = pan; loop(B.white).connect(f).connect(g).connect(p).connect(chan('jets', cont).in); return { f, g, p, was: 0, popAt: 0 }; });

  // ---- the air, entry's heat, space ----
  const windF = filt('bandpass', 300, 0.8), windG = gain(); loop(B.white).connect(windF).connect(windG).connect(chan('wind', cont).in);
  const buffet = wander(6); buffet.connect(windG.gain);
  const chHeat = chan('heat', cont).in, plasmaF = filt('lowpass', 300), plasmaG = gain(); loop(B.brown).connect(plasmaF).connect(plasmaG).connect(chHeat);
  const sizzleF = filt('bandpass', 3200, 0.9), sizzleG = gain(); loop(B.crackle).connect(sizzleF).connect(sizzleG).connect(chHeat);
  const heatWobble = wander(4); heatWobble.connect(plasmaG.gain);
  // (the capsule's own systems running, heard from inside: its fans moving air, a pump cycling, the electrics' hum)
  const spaceG = gain(); spaceG.connect(chan('cabin', cont).in);
  const fanF = filt('bandpass', 380, 0.7), fanL = filt('lowpass', 1100); loop(B.pink).connect(fanF).connect(fanL).connect(gain(0.7)).connect(spaceG);   // (air moving through ducts: low, not a hiss)
  const pumpF = filt('bandpass', 260, 2), pumpG = gain(0.8), pumpCycle = wander(0.6); pumpCycle.gain.value = 0.45; pumpCycle.connect(pumpG.gain); loop(B.brown).connect(pumpF).connect(pumpG).connect(spaceG);
  const mains = osc('sawtooth', 100), mainsF = filt('lowpass', 420); mains.connect(mainsF).connect(gain(0.07)).connect(spaceG);

  // (before separation: the pushers' lines pressurising, a hiss building till they fire)
  const armF = filt('bandpass', 1800, 0.8), armH = filt('highpass', 900), armG = gain(); loop(B.white).connect(armH).connect(armF).connect(armG).connect(chan('arm', cont).in);

  // (what's set once by how high it's tuned, and every channel)
  const retune = () => {
    const t = c.currentTime;
    for (const ch of kept) tuneCh(ch, t);
    crackSrc.playbackRate.setTargetAtTime(P('crackle'), t, 0.05); shockSrc.playbackRate.setTargetAtTime(P('crackle'), t, 0.05);
    for (const j of jets) j.f.frequency.setTargetAtTime(3400 * P('jets'), t, 0.05);
    sizzleF.frequency.setTargetAtTime(3200 * P('heat'), t, 0.05);
    const pc = P('cabin'); fanF.frequency.setTargetAtTime(380 * pc, t, 0.05); fanL.frequency.setTargetAtTime(1100 * pc, t, 0.05); pumpF.frequency.setTargetAtTime(260 * pc, t, 0.05); mains.frequency.setTargetAtTime(100 * pc, t, 0.05);
  };
  retune();

  // ---- what's heard once: a chain for it (muffled, as through the hull, out of the air; into the room, as much as there's air to carry it) ----
  const shot = (id: SoundId, air = 1, wet = 0.4, inside = false) => {
    const f = filt('lowpass', inside ? 18000 : 700 + 19000 * air * air);
    f.connect(bus);
    if (wet > 0) { const w = gain(wet * (inside ? 0.25 : air)); f.connect(w).connect(room); }
    return chan(id, f, false).in;
  };
  // (a sound about to be made: whether it's on, and how high it's tuned, for every pitch and filter in it)
  let pf = 1;
  const use = (id: SoundId) => { if (!soundOn() || !tuneOf(id).on) return false; pf = tuneOf(id).pitch; return true; };
  const hz = (f: number) => Math.min(20000, Math.max(10, f * pf));
  // (long: down to a quarter over two thirds of it, then away: a tail that stays, where falling straight to nothing is gone in half the time)
  const env = (p: AudioParam, t: number, a: number, v: number, d: number, long = false) => { p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(v, t + a); if (long) p.exponentialRampToValueAtTime(v * 0.25, t + a + d * 0.66); p.exponentialRampToValueAtTime(0.0001, t + a + d); };
  // (noise: white, brown or crackle, through a filter that moves from f0 to f1)
  const noise = (dst: AudioNode, t: number, buf: AudioBuffer, type: BiquadFilterType, f0: number, f1: number, a: number, v: number, d: number, q = 0.7, long = false) => {
    const s = c.createBufferSource(), f = filt(type, f0, q), g = gain();
    s.buffer = buf; s.loop = true; f.frequency.setValueAtTime(hz(f0), t); f.frequency.exponentialRampToValueAtTime(hz(f1), t + a + d);
    env(g.gain, t, a, v, d, long); s.connect(f).connect(g).connect(dst); s.start(t, Math.random() * (buf.duration - 0.5)); s.stop(t + a + d + 0.05);
  };
  const tone = (dst: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, a: number, v: number, d: number) => {
    const o = c.createOscillator(), g = gain(); o.type = type; o.frequency.setValueAtTime(hz(f0), t); o.frequency.exponentialRampToValueAtTime(hz(f1), t + a + d);
    env(g.gain, t, a, v, d); o.connect(g).connect(dst); o.start(t); o.stop(t + a + d + 0.05);
  };
  // (struck metal: partials that aren't in tune with each other, the higher gone sooner)
  const ring = (dst: AudioNode, t: number, base: number, v: number, d: number) => { [1, 2.76, 5.4, 8.93, 13.3].forEach((k, i) => tone(dst, t, 'sine', base * k * (1 + (Math.random() - 0.5) * 0.02), base * k, 0.002, v / (1 + i * 0.8), d / (1 + i * 0.6))); };
  // (a ring that's its own sound in the panel: on or off, and tuned, apart from what it rings in)
  const ting = (id: SoundId, air: number, t: number, base: number, v: number, d: number) => {
    if (!soundOn() || !tuneOf(id).on) return;
    const was = pf; pf = tuneOf(id).pitch;
    ring(shot(id, air, 0.3, true), t, base, v, d);
    pf = was;
  };
  const clunk = (dst: AudioNode, t: number, v: number, own?: SoundId, air = 1) => { tone(dst, t, 'sine', 150, 60, 0.003, v, 0.14); noise(dst, t, B.white, 'bandpass', 1400, 900, 0.002, v * 0.6, 0.05, 2); if (own) ting(own, air, t, 420, v * 0.25, 0.35); else ring(dst, t, 420, v * 0.25, 0.35); };
  const now = () => c.currentTime + 0.005;

  // the igniter's crack and the propellant catching: a whump, the flame swelling. Small for a cough, and dull in space
  const ignite = (big: boolean, air: number, cough: boolean) => {
    if (!use('ignite')) return;
    const t = now(), d = shot('ignite', air, big ? 0.6 : 0.3), k = (big ? 0.7 : 0.35) * (cough ? 0.6 : 1);
    noise(d, t, B.white, 'highpass', 2500, 1800, 0.001, 0.22 * k, 0.03);
    tone(d, t, 'sine', 130, 38, 0.004, 0.3 * k, 0.35);
    noise(d, t + 0.02, B.brown, 'lowpass', 180, 1300, 0.12, 0.35 * k, 0.5);
    noise(d, t + 0.03, B.crackle, 'bandpass', 1200, 2600, 0.08, 0.12 * k * air, 0.4, 0.8);
  };
  // the engine cut: what's left of its roar dropping away, and the valves closing
  const shutdown = (big: boolean, air: number, peak: number, grounded = false) => {
    if (!use('shutdown')) return;
    const t = now(), d = shot('shutdown', air, 0.5), k = (big ? 1 : 0.5) * peak;
    noise(d, t, B.brown, 'lowpass', 500, 50, 0.01, 0.28 * k, 1.3);
    if (big) [0, 0.2, 0.42].forEach((at, i) => tone(d, t + at, 'sine', 70, 40, 0.02, 0.12 * k / (i + 1), 0.25));   // (the last of it chugging)
    if (!grounded) clunk(shot('shutdown', air, 0.2, true), t + 0.08, 0.05, 'shutdownRing', air);
  };
  // the engine cut, the moment the throttle's let go: the valves shutting, what's left in the lines venting, a hiss
  // (heard inside, so out of the air too: it's the feedback that the burn's over)
  let ventAt = -99;
  const vent = (big: boolean, k: number) => {
    if (c.currentTime - ventAt < 3 || !use('cutHiss')) return;   // (not again within three seconds: a landing burn blipped on and off hissed at every blip)
    ventAt = c.currentTime;
    const t = now() + 0.5, d = shot('cutHiss', 1, 0.25, true), v = 0.6 * (big ? 1 : 0.42) * Math.max(0.4, k);   // (half a second after the valves, as the lines bleed off)
    noise(d, t, B.white, 'highpass', 2600, 1500, 0.015, 0.045 * v, 1.4, 0.7, true);
    noise(d, t, B.white, 'bandpass', 1100, 700, 0.03, 0.025 * v, 0.6, 1.2);
  };
  const purgeValve = (t: number) => {
    if (!use('purgeRing')) return;
    noise(shot('purgeRing', 1, 0, true), t, B.white, 'bandpass', 1850, 1850, 0.001, 0.095, 0.025, 1.2);
  };
  // A dry valve click followed by nitrogen hissing out of the lines.
  const purge = () => {
    if (!use('purge')) return;
    const t = now(), d = shot('purge', 1, 0.5);
    noise(d, t + 0.15, B.white, 'highpass', 2600, 1400, 0.15, 0.08, 2.2);
    noise(d, t + 0.15, B.white, 'bandpass', 900, 600, 0.3, 0.03, 1.8, 1.5);
    purgeValve(t);
  };
  // the clamps letting it go: two clanks, one just after the other, and a deep thud through the pad
  const clamps = () => {
    if (!use('clamps')) return;
    const t = now(), d = shot('clamps', 1, 0.6);
    clunk(d, t, 0.14); clunk(d, t + 0.07, 0.11);
    tone(d, t, 'sine', 70, 32, 0.005, 0.22, 0.6);
  };
  // the booster running dry: it coughs and stutters out
  const runDry = () => {
    if (!tuneOf('sputter').on) return;
    const t = c.currentTime, p = sputter.gain;
    p.cancelScheduledValues(t); p.setValueAtTime(1, t);
    [[0.06, 0.35], [0.14, 1], [0.27, 0.2], [0.36, 0.85], [0.52, 0.1], [0.6, 0.6], [0.8, 0.05], [0.9, 0.4], [1.15, 0.02]].forEach(([at, v]) => p.linearRampToValueAtTime(v, t + at));
    p.setValueAtTime(1, t + 2.5);   // (back to itself for whatever lights next, long after the level's gone)
  };
  // max-Q: the structure taking its greatest load, groaning
  const groan = (air: number) => {
    if (!use('groan')) return;
    const t = now(), d = shot('groan', air, 0.3, true), o = c.createOscillator(), f = filt('bandpass', 320, 9), g = gain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(hz(48), t); o.frequency.linearRampToValueAtTime(hz(41), t + 1.6);
    f.frequency.setValueAtTime(hz(340), t); f.frequency.exponentialRampToValueAtTime(hz(170), t + 1.6);
    env(g.gain, t, 0.4, 0.06, 1.3); o.connect(f).connect(g).connect(d); o.start(t); o.stop(t + 1.8);
    noise(d, t + 0.2, B.crackle, 'bandpass', 600, 400, 0.3, 0.05, 1, 3);
  };
  // separation: the pyros, three bangs close together; the joint ringing; the pushers' hiss; the booster's roar falling away below
  const separation = (air: number) => {
    if (!use('separation')) return;
    const t = now(), d = shot('separation', air, 0.5), inside = shot('separation', air, 0.3, true);
    [0, 0.033, 0.071].forEach((at, i) => { noise(d, t + at, B.white, 'highpass', 1800, 1200, 0.001, 0.25 / (1 + i * 0.3), 0.025); tone(d, t + at, 'sine', 110, 45, 0.002, 0.2, 0.18); });
    ting('sepRing', air, t + 0.01, 310, 0.06, 1.4);
    noise(inside, t + 0.05, B.white, 'highpass', 1400, 900, 0.02, 0.05, 0.8);
  };
  // the legs folding up (the booster's, off the pad) or coming down (the capsule's), heard from inside as an
  // airliner's gear is: the hydraulics' low groan and the fluid moving, then a heavy thud as it locks, and the frame settling
  const thud = (d: AudioNode, t: number, v: number) => {
    tone(d, t, 'sine', 64, 33, 0.004, 0.42 * v, 0.34);
    noise(d, t, B.brown, 'lowpass', 460, 90, 0.003, 0.4 * v, 0.28);
    noise(d, t + 0.005, B.white, 'bandpass', 240, 150, 0.002, 0.06 * v, 0.1, 1.2);
    tone(d, t + 0.1, 'sine', 50, 34, 0.004, 0.13 * v, 0.22);
  };
  const legs = (down: boolean, dur: number) => {
    const id = down ? 'gear' : 'legsUp';
    if (!use(id)) return;
    const t = now(), d = shot(id, 1, 0.12, true), o = c.createOscillator(), f = filt('lowpass', hz(240), 1.2), g = gain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(hz(down ? 52 : 66), t); o.frequency.linearRampToValueAtTime(hz(down ? 68 : 50), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.2); g.gain.setValueAtTime(0.07, t + dur - 0.15); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(d); o.start(t); o.stop(t + dur + 0.05);
    noise(d, t, B.brown, 'lowpass', 420, 650, 0.2, 0.08, dur - 0.2);
    thud(d, t + dur, down ? 1 : 0.7);
  };
  // the edge of space: the air gone from round it, a shimmer, and a low settling breath
  const space = () => {
    if (!use('space')) return;
    const t = now(), d = shot('space', 1, 0.9, true);
    [523.3, 784, 1046.5, 1568].forEach((f, i) => tone(d, t + i * 0.18, 'sine', f, f * 1.003, 1.2, 0.018 / (1 + i * 0.5), 3.5));
    noise(d, t, B.brown, 'lowpass', 900, 120, 0.4, 0.07, 2.5);
  };
  // the way in: the air coming back, thickening
  const entry = () => {
    if (!use('entry')) return;
    const t = now(), d = shot('entry', 1, 0.5);
    noise(d, t, B.white, 'lowpass', 150, 1800, 2.2, 0.07, 1.5);
  };
  // touchdown: the feet meeting the ground, the struts taking it, grit under them; the engine cut; then
  // it settles with a creak and a vent
  const touchdown = (air: number, level: number) => {
    if (use('touchdown')) {
      const t = now(), d = shot('touchdown', air, 0.4), inside = shot('touchdown', air, 0.2, true);
      tone(d, t, 'sine', 90, 44, 0.004, 0.4, 0.3);
      noise(d, t, B.crackle, 'bandpass', 1300, 800, 0.005, 0.18, 0.4, 0.9);
      noise(inside, t + 0.01, B.white, 'bandpass', 1800, 900, 0.01, 0.06, 0.4, 1.5);
    }
    if (level > 0.05) shutdown(false, air, Math.max(0.4, level));
    settle(air, 0);
  };
  const settle = (air: number, from: number) => {
    if (!use('settle')) return;
    const t = now() - from, inside = shot('settle', air, 0.2, true);
    const creak = c.createOscillator(), cf = filt('bandpass', hz(900), 12), cg = gain();
    creak.type = 'sawtooth'; creak.frequency.setValueAtTime(hz(70), t + 0.7); creak.frequency.linearRampToValueAtTime(hz(58), t + 1.3);
    env(cg.gain, t + 0.7, 0.15, 0.03, 0.5); creak.connect(cf).connect(cg).connect(inside); creak.start(t + 0.7); creak.stop(t + 1.5);
    noise(inside, t + 1.1, B.white, 'highpass', 2200, 1600, 0.2, 0.015, 1.8);
  };
  // an explosion: a rocket's worth of propellant going up. The detonation's crack and the shock under it, a body
  // blow; the tanks going one after another; the fireball rolling and roaring as it climbs; the blast coming back off
  // the ground round it, again and again; and then burning, debris coming down in it, the rumble rolling away.
  // Far off (a booster down out there): later, duller, the crack gone, the rumble left
  const boom = (vol: number, far: boolean, air = 1) => {
    if (!use(far ? 'boomFar' : 'boom')) return;
    const t = now() + (far ? 0.35 : 0), k = vol * (far ? 0.6 : 0.85);
    const lp = filt('lowpass', far ? 700 : 900 + 19000 * air), d = chan(far ? 'boomFar' : 'boom', lp, false).in;
    lp.connect(bus); const wet = gain(far ? 1 : 0.9 * Math.max(0.3, air)); lp.connect(wet).connect(room);
    // (the blast off the ground and what's round it: back three times, later and duller each time)
    if (air > 0.2) [[0.42, 0.38, 1100], [1.05, 0.24, 700], [1.9, 0.14, 420]].forEach(([at, v, f]) => { const dl = c.createDelay(3), g = gain(v * air), ef = filt('lowpass', f); dl.delayTime.value = at; lp.connect(dl).connect(ef).connect(g).connect(bus); });
    // (everything else swallowed by it for a moment)
    if (!far) { cont.gain.cancelScheduledValues(t); cont.gain.setTargetAtTime(0.08, t, 0.01); cont.gain.setTargetAtTime(0.5, t + 0.6, 0.8); }
    // (no pitched thumps anywhere in it: a falling tone is a drum, an empty barrel struck. It's all noise, driven into
    // clipping as a blast drives a microphone, and the weight under it is noise too, filtered down to the floor)
    const crush = c.createWaveShaper(), cv = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) { const x = (i / 1023.5 - 1) * 6; cv[i] = Math.tanh(x) / Math.tanh(6); }
    crush.curve = cv; crush.oversample = '4x'; const crushOut = gain(0.6); crush.connect(crushOut).connect(d);
    // the detonation: a split second of everything at once, then the blast itself, a wall of it closing down over two seconds
    if (!far) noise(crush, t, B.white, 'lowpass', 12000, 900, 0.001, 0.9 * k, 0.09);
    noise(crush, t, B.pink, 'lowpass', far ? 900 : 3500, 110, 0.012, 1.0 * k, 2.4);
    // the pressure: what's felt more than heard, below 70 Hz, for seconds
    noise(d, t, B.brown, 'lowpass', 75, 40, 0.02, 1.1 * k, 3.8, 0.5);
    noise(d, t + 0.05, B.brown, 'lowpass', 160, 60, 0.05, 0.6 * k, 2.6, 0.5);
    // the tanks going, one after another, each its own blast, across the scene
    for (let i = 0, at = 0.14; i < 4; i++, at += 0.14 + Math.random() * 0.45) {
      const p = c.createStereoPanner(), v = k * (0.75 - i * 0.12), cr = c.createWaveShaper(); cr.curve = cv; p.pan.value = (Math.random() - 0.5) * 1.3; cr.connect(p).connect(d);
      noise(cr, t + at, B.pink, 'lowpass', far ? 700 : 2400, 120, 0.008, 0.8 * v, 1.3);
      noise(p, t + at, B.brown, 'lowpass', 90, 45, 0.02, 0.6 * v, 1.6, 0.5);
    }
    // the fireball: the roar of it burning and climbing, rolling, for seconds
    const fb = c.createBufferSource(), ff = filt('lowpass', 300, 0.9), fg = gain(), roll = wander(4.5), rollG = gain(0);
    fb.buffer = B.brown; fb.loop = true; ff.frequency.setValueAtTime(hz(300), t); ff.frequency.exponentialRampToValueAtTime(hz(1400), t + 0.6); ff.frequency.exponentialRampToValueAtTime(hz(180), t + 6);
    fg.gain.setValueAtTime(0.0001, t); fg.gain.linearRampToValueAtTime(0.55 * k, t + 0.35); fg.gain.exponentialRampToValueAtTime(0.0001, t + 7);
    roll.connect(rollG); rollG.gain.setValueAtTime(0.25 * k, t); rollG.gain.exponentialRampToValueAtTime(0.0001, t + 7); rollG.connect(fg.gain);
    fb.connect(ff).connect(fg).connect(d); fb.start(t, Math.random() * 2); fb.stop(t + 7.1);
    // burning: the fire's crackle and roar, a long while
    noise(d, t + 0.3, B.crackle, 'bandpass', 1400, 500, 0.8, 0.3 * k, 9, 0.7, true);
    noise(d, t + 0.3, B.pink, 'bandpass', 500, 260, 1, 0.12 * k, 9, 0.8, true);
    // debris coming down in it: heavy pieces thudding, a scatter of smaller ones
    for (let i = 0; i < 14; i++) { const at = 0.6 + Math.random() * 3.6, v = (0.06 + Math.random() * 0.16) * k * (far ? 0.5 : 1); noise(d, t + at, B.brown, 'lowpass', 500, 120, 0.003, v, 0.2, 0.6); noise(d, t + at, B.pink, 'lowpass', 1800, 300, 0.001, v * 0.35, 0.06); }
    // and the rumble, rolling away
    noise(d, t + 0.4, B.brown, 'lowpass', 220, 60, 1.2, 0.4 * k, 10, 0.7, true);
  };
  // a side jet's first puff
  const pop = (i: number) => {
    if (!use('jets')) return;
    const t = now(), d = gain(1); d.connect(jets[i].p);
    noise(d, t, B.white, 'highpass', 1600, 1200, 0.003, 0.06, 0.07);
  };
  // the radar altimeter, counting the ground in
  const beep = (alt: number) => {
    if (!use('beep')) return;
    const t = now(), d = shot('beep', 1, 0.05, true);
    tone(d, t, 'sine', alt < 10 ? 2093 : 1760, alt < 10 ? 2093 : 1760, 0.004, 0.022, 0.05);
  };

  // ---- each frame ----
  let lv0 = 0, own0 = 0, thr0 = 0, cutting = false, peak = 0, air0 = 1, legs0 = 1, surge = 0, nextBeep = 0, dead = false, armed = 0;
  let radarArmed = false;
  const side = [0, 0];
  return {
    frame(s: Sim, dt: number, step = '') {
      if (dead) return;
      const b = s.body;
      let lv = 0, big = s.big; side[0] = side[1] = 0;
      for (let k = 0; k < b.thrusters.length; k++) { const T = b.thrusters[k]; if (T.side) side[T.dx < 0 ? 0 : 1] = Math.max(side[T.dx < 0 ? 0 : 1], s.lvl[k]); else lv = Math.max(lv, s.lvl[k]); }
      if (s.over) { lv = 0; side[0] = side[1] = 0; }
      // (the booster just let go: its engine dying away is what's heard, till the capsule's own is louder. Not counted
      // as this engine's own, for when it's cut: its cut was heard as it was let go)
      const own = lv, dying = s.booster?.on ? s.booster.cut : 0;
      if (dying > lv) { lv = dying; big = true; }
      const air = clamp(Math.sqrt(s.rho / 0.6), 0, 1), vac = 1 - air;
      const ground = lv > 0.01 ? clamp(1 - s.alt / 90, 0, 1) : 0;   // (by the ground: what comes back off it)
      surge += (clamp((lv - lv0) / Math.max(dt, 1e-3), -3, 3) - surge) * Math.min(1, dt * 10);   // (throttling up: brighter while it comes)

      // the moments in it
      if (own0 < 0.02 && own >= 0.02 && !s.over) ignite(s.big, air, s.resting && s.dud > 0);
      // (the cut is heard when the throttle's let go, not seconds later when the booster's engine has wound down:
      // the valves and the hiss then, its roar dying in what stays on. Run dry, or anything else that stops it with
      // the throttle still open, it's heard as the engine falls quiet)
      const coughing = s.resting && s.dud > 0;
      if (thr0 >= 0.05 && s.thr < 0.05 && peak > 0.3 && !s.over && !coughing) { shutdown(s.big, air, peak, s.resting); vent(s.big, peak); cutting = true; peak = 0; }
      if (!cutting && own > peak) peak = own;
      if (own < 0.05) { if (peak > 0.3 && !s.crashed && !coughing && !s.landed) shutdown(s.big, air, peak); peak = 0; cutting = false; }
      if (legs0 >= 0.999 && s.legs < 0.999) legs(false, 2.5);
      if (air0 > 0.03 && air <= 0.03 && !s.resting && !s.over) space();
      // A brief lift and drop on the launch pad should not sound the landing radar.
      if (s.resting || s.over) { radarArmed = false; nextBeep = 0; }
      else if (s.alt >= 6) radarArmed = true;
      if (radarArmed && !s.big && s.gearCmd && s.vv < -0.5 && s.alt < 250) {
        nextBeep -= dt;
        if (nextBeep <= 0) { beep(s.alt); nextBeep = 0.07 + 0.85 * clamp(s.alt / 250, 0, 1); }
      }
      for (let i = 0; i < 2; i++) { const j = jets[i]; if (j.was < 0.05 && side[i] >= 0.05 && s.t - j.popAt > 0.08) { pop(i); j.popAt = s.t; } j.was = side[i]; to(j.g.gain, side[i] * 0.05 * (0.4 + 0.6 * air), 0.02); }
      lv0 = lv; own0 = own; thr0 = s.over ? 0 : s.thr; air0 = air; legs0 = s.legs;
      armed = step === 'sep' && s.stage === 0 && !s.over ? armed + dt : 0;
      to(armG.gain, armed > 0 ? 0.11 * Math.min(1, 0.25 + armed / 1.2) : 0, armed > 0 ? 0.25 : 0.02); to(armF.frequency, (1800 + 1700 * Math.min(1, armed / 1.5)) * P('arm'), 0.3);

      // the engine
      const k = big ? 1 : 0.5, near = 1 + 0.9 * ground, loud = Math.pow(lv, 0.6);   // (loud: a rocket at a third of its thrust is still a roar)
      const rg = loud * 0.1 * (0.35 + 0.65 * air) * near * k;
      to(rumbleG.gain, rg); to(flutter.gain, rg * 0.55); const pr = P('rumble'); to(rumbleF.frequency, (70 + 380 * lv * (0.4 + 0.6 * air) * (big ? 1 : 1.6)) * pr);
      to(sub.frequency, ((big ? 30 : 46) + (big ? 14 : 22) * lv) * pr, 0.15); to(subG.gain, lv * 0.06 * k * near);
      const roar = loud * lv * 0.11 * air * near * k;
      to(roarG.gain, roar); to(churn.gain, roar * 0.35); to(roarF.frequency, clamp((220 + (big ? 1300 : 2200) * lv * air + Math.max(0, surge) * 500) * P('roar'), 60, 12000), 0.08);
      to(bodyG.gain, loud * 0.12 * (0.3 + 0.7 * air) * near * k); to(bodyF.frequency, (big ? 150 + 60 * lv : 230 + 90 * lv) * pr, 0.15);
      to(crackG.gain, lv * lv * 0.075 * Math.pow(air, 1.5) * k * near);
      // (full thrust, climbing away: it crackles. Not on the pad, where it's the roar off the ground; it comes in as
      // it clears it, strongest a few hundred metres up, gone with the air)
      const snap = lv * lv * lv * Math.pow(air, 1.2) * smooth(40, 260, s.alt) * (big ? 1 : 0.3);
      to(shockG.gain, 0.32 * snap, 0.2); to(bursts.gain, 0.2 * snap, 0.2);
      to(whine.frequency, (big ? 520 + 780 * lv : 1300 + 1500 * lv) * P('whine'), 0.12); to(whineG.gain, lv * 0.004 * air * (big ? 1 : 0.8));   // (the pump's whine carried by the air only: in space it's not heard)
      to(hullF.frequency, (big ? 95 : 140) * P('hull'), 0.2); to(hullG.gain, lv * 0.08 * vac * (big ? 1 : 0.45));   // (the capsule's engine: half the booster's, still well over its side jets)
      to(engVerb.gain, 0.25 * air * (0.5 + ground));

      // the air, the heat, space
      const push = s.over ? 0 : clamp(Math.log10(1 + s.q / 50) / 2.3, 0, 1);
      to(windG.gain, 0.05 * push, 0.1); to(windF.frequency, (250 + Math.min(s.speed, 600) * 5) * P('wind'), 0.15); to(buffet.gain, 0.045 * push * push, 0.1);
      const hot = s.over ? 0 : clamp(s.heat * 1.6 - 0.15, 0, 1) * Math.max(0, -Math.cos(s.a - s.pro));   // (heat only coming in engine first, as it's drawn: not on the way up)
      to(plasmaG.gain, 0.08 * hot, 0.15); to(plasmaF.frequency, (250 + 700 * hot) * P('heat'), 0.2); to(heatWobble.gain, 0.04 * hot, 0.15); to(sizzleG.gain, 0.03 * hot, 0.15);
      to(spaceG.gain, s.resting || s.over ? 0 : 0.04 * (0.25 + 0.75 * vac), 1.5);
    },
    // a sonar ping: a soft high note with a long tail, and its fainter echo
    ping() {
      if (dead || !use('sonar')) return;
      const t = now(), d = shot('sonar', 1, 0.6, true);
      tone(d, t, 'sine', 1180, 1120, 0.006, 0.03, 0.9);
      tone(d, t + 0.28, 'sine', 1180, 1120, 0.01, 0.009, 0.7);
    },
    event(e: Ev, s: Sim) {
      if (dead) return;
      const air = clamp(Math.sqrt(s.rho / 0.6), 0, 1);
      if (e === 'liftoff') clamps();
      else if (e === 'misfire') purge();
      else if (e === 'maxq') groan(air);
      else if (e === 'burnout') runDry();
      else if (e === 'sep') { separation(air); if (lv0 > 0.05) { shutdown(true, air, lv0); vent(true, lv0); } peak = 0; cutting = false; thr0 = 0; }   // (the booster's engine cut as it's let go: the valves, the chugs; its roar dies away in what stays on)
      else if (e === 'gear') legs(true, 1.3);
      else if (e === 'entry') entry();
      else if (e === 'touchdown') touchdown(air, lv0);
      else if (e === 'crash') boom(1, false, air);
      else if (e === 'collide') boom(1.3, false, air);
    },
    boom,
    stop() {
      if (dead) return;
      dead = true;
      const t = c.currentTime;
      cont.gain.cancelScheduledValues(t); cont.gain.setTargetAtTime(0, t, 0.06); engVerb.gain.setTargetAtTime(0, t, 0.06);
      bus.gain.setTargetAtTime(0, t + 2.5, 0.4);   // (what was heard once, an explosion's tail, a few seconds yet)
      for (const n of all) try { n.stop(t + 4); } catch { /* already */ }
      window.setTimeout(() => { try { bus.disconnect(); roomOut.disconnect(); } catch { /* gone */ } }, 4500);
    },
  };
}
