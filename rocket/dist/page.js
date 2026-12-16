// src/game/math.ts
var clamp = (v, a, b) => v < a ? a : v > b ? b : v;
var smooth = (a, b, v) => {
  const t2 = clamp((v - a) / (b - a), 0, 1);
  return t2 * t2 * (3 - 2 * t2);
};

// src/game/sound.ts
var on = true;
var ctx = null;
var out = null;
var master = null;
var hiss = null;
function setSound(v) {
  on = v;
  if (ctx && master) {
    master.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.02);
    if (v && ctx.state === "suspended") void ctx.resume();
  }
  if (!v) setTimeout(() => {
    if (!on && ctx) void ctx.suspend();
  }, 150);
}
var soundOn = () => on;
function mixer() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -6;
      limit.knee.value = 6;
      limit.ratio.value = 12;
      limit.attack.value = 1e-3;
      limit.release.value = 0.15;
      master = ctx.createGain();
      master.gain.value = on ? 1 : 0;
      limit.connect(master);
      master.connect(ctx.destination);
      out = ctx.createGain();
      out.gain.value = 4;
      out.connect(limit);
      hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (on && ctx.state === "suspended") void ctx.resume();
    return out && hiss ? { c: ctx, out, hiss } : null;
  } catch {
    return null;
  }
}
function hold(held2) {
  if (!ctx) return;
  if (held2) void ctx.suspend();
  else if (on) void ctx.resume();
}

// src/game/tune.ts
var SOUNDS = [
  { id: "ignite", name: "Ignition", stage: "pad", loop: false, note: "The igniter\u2019s crack and the whump as it catches (each cough of a misfire too)" },
  { id: "purge", name: "Misfire purge", stage: "pad", loop: false, note: "Valves shut, nitrogen hissing out of the lines" },
  { id: "purgeRing", name: "Purge valve", stage: "pad", loop: false, note: "A short click as the purge valves shut" },
  { id: "clamps", name: "Clamps release", stage: "pad", loop: false, note: "Two clanks and a thud as the pad lets it go" },
  { id: "rumble", name: "Engine rumble", stage: "pad", loop: true, note: "The deep, wavering low end, the sub-bass under it, and its body" },
  { id: "roar", name: "Engine roar", stage: "pad", loop: true, note: "The jet\u2019s own roar, driven hard" },
  { id: "crackle", name: "Full-thrust crackle", stage: "climb", loop: true, note: "The popping of shock waves, once it\u2019s climbing away at full thrust" },
  { id: "whine", name: "Turbopump whine", stage: "climb", loop: true, note: "The pumps, carried by the air only" },
  { id: "wind", name: "Wind and buffeting", stage: "climb", loop: true, note: "The air pushing on it, shaking it round max-Q" },
  { id: "groan", name: "Max-Q groan", stage: "climb", loop: false, note: "The structure under its greatest load" },
  { id: "legsUp", name: "Legs folding", stage: "climb", loop: false, note: "The booster\u2019s legs coming up, off the pad" },
  { id: "shutdown", name: "Engine cut", stage: "climb", loop: false, note: "The roar dropping away, the valves closing" },
  { id: "shutdownRing", name: "Engine cut ring", stage: "climb", loop: false, note: "The metal ting as the valves close" },
  { id: "cutHiss", name: "Engine cut hiss", stage: "climb", loop: false, note: "The lines venting as the valves shut, the moment the throttle\u2019s let go" },
  { id: "sputter", name: "Booster running dry", stage: "climb", loop: false, only: true, note: "The engine coughing out as its propellant goes" },
  { id: "arm", name: "Pushers filling", stage: "sep", loop: true, note: "The hiss building before separation" },
  { id: "separation", name: "Separation", stage: "sep", loop: false, note: "The pyros, the pushers\u2019 hiss, the booster falling away" },
  { id: "sepRing", name: "Separation ring", stage: "sep", loop: false, note: "The joint ringing as it lets go" },
  { id: "cabin", name: "Cabin systems", stage: "space", loop: true, note: "Fans, a pump cycling, the electrics, heard inside" },
  { id: "hull", name: "Engine through the hull", stage: "space", loop: true, note: "What\u2019s left of an engine where there\u2019s no air to carry it" },
  { id: "jets", name: "Side jets", stage: "space", loop: true, note: "The jets that turn it, a hiss each side" },
  { id: "space", name: "Edge of space", stage: "space", loop: false, note: "The shimmer as the air runs out" },
  { id: "entry", name: "The way in", stage: "entry", loop: false, note: "The air coming back, thickening" },
  { id: "heat", name: "Entry heat", stage: "entry", loop: true, note: "The roar and sizzle of coming in hot" },
  { id: "gear", name: "Landing gear", stage: "landing", loop: false, note: "Hydraulics, then the heavy thud as it locks" },
  { id: "beep", name: "Radar altimeter", stage: "landing", loop: false, note: "The beeps counting the ground in" },
  { id: "sonar", name: "Sonar", stage: "landing", loop: false, note: "A faint ping each time the sonar goes out, in the dark" },
  { id: "touchdown", name: "Touchdown", stage: "landing", loop: false, note: "The feet meeting the ground, grit under them" },
  { id: "settle", name: "Settling", stage: "landing", loop: false, note: "The metal creaking and the lines venting after touchdown" },
  { id: "boom", name: "Explosion", stage: "boom", loop: false, note: "A rocket\u2019s worth of propellant going up, close" },
  { id: "boomFar", name: "Explosion far off", stage: "boom", loop: false, note: "A booster coming down out there" }
];
var WRITTEN = {
  ignite: { level: 0.7, pitch: 0.75, weight: 0.15 },
  purge: { level: 1.05, pitch: 0.76, weight: 0.65 },
  purgeRing: { level: 0.43, pitch: 0.76, weight: 1 },
  clamps: { level: 0.13, weight: 0.65 },
  rumble: { level: 0.63, pitch: 1.46, weight: -0.1 },
  roar: { level: 0.55, pitch: 0.9, weight: -0.05 },
  crackle: { level: 0.58, pitch: 0.5, weight: 0.85 },
  whine: { level: 1.18, pitch: 0.85, weight: 1 },
  wind: { level: 1.15, weight: 0.45 },
  groan: { weight: 0.45 },
  legsUp: { level: 0.79, pitch: 0.81, weight: -0.35 },
  shutdown: { level: 0.33, pitch: 0.62, weight: 0.45 },
  shutdownRing: { level: 0.33, pitch: 0.62, weight: 0.75 },
  cutHiss: { level: 0.41 },
  separation: { level: 0.27 },
  sepRing: { level: 0.1 },
  cabin: { level: 0.81, pitch: 0.65, weight: 0.55 },
  hull: { level: 1.17, pitch: 0.83, weight: 0.4 },
  jets: { level: 1.49, pitch: 0.87, weight: 0.55 },
  space: { level: 0.25, pitch: 1.02, weight: 0.5 },
  heat: { level: 0.8 },
  gear: { level: 0.67, pitch: 0.84, weight: -0.2 },
  beep: { weight: 1 },
  touchdown: { weight: 0.15 },
  boom: { level: 0.26, pitch: 0.81, weight: 0.15 },
  boomFar: { level: 0.3, pitch: 0.7, weight: 0.15 }
};
var PLAIN = { on: true, level: 1, pitch: 1, weight: 0 };
var written = (id) => ({ ...PLAIN, ...WRITTEN[id] });
var tunes = /* @__PURE__ */ new Map();
for (const s of SOUNDS) tunes.set(s.id, written(s.id));
var tuneOf = (id) => tunes.get(id);

// src/game/audio.ts
var made = /* @__PURE__ */ new WeakMap();
function bufsOf(c, white) {
  let b = made.get(c);
  if (b) return b;
  const sr = c.sampleRate, n = sr * 4;
  const brown = c.createBuffer(1, n, sr), bd = brown.getChannelData(0);
  let v = 0, top = 0;
  for (let i = 0; i < n; i++) {
    v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    bd[i] = v;
    top = Math.max(top, Math.abs(v));
  }
  for (let i = 0; i < n; i++) bd[i] /= top;
  const pink = c.createBuffer(1, n, sr), pd = pink.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  top = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    pd[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    top = Math.max(top, Math.abs(pd[i]));
  }
  for (let i = 0; i < n; i++) pd[i] /= top;
  const crackle = c.createBuffer(1, n, sr), cd = crackle.getChannelData(0), every = sr / 520;
  for (let i = 0; i < n - 6; i++) if (Math.random() < 1 / every) {
    const a = Math.pow(Math.random(), 2.6);
    cd[i] += a;
    cd[i + 1] += 0.55 * a;
    cd[i + 2] -= 0.35 * a;
    cd[i + 3] -= 0.2 * a;
  }
  const shock = c.createBuffer(1, n, sr), kd = shock.getChannelData(0);
  for (let i = 0, rate = 1; i < n - 120; i++) {
    if (i % 2205 === 0) rate = 0.25 + Math.pow(Math.random(), 0.7) * 1.75;
    if (Math.random() < 110 * rate / sr) {
      const a = Math.pow(Math.random(), 1.8), L = Math.round(sr * (4e-4 + Math.random() * 13e-4));
      for (let j = 0; j < L; j++) kd[i + j] += a * (1 - 2 * j / L);
    }
  }
  const slow = c.createBuffer(1, n * 2, sr), sd = slow.getChannelData(0), seg = Math.round(sr / 12), pts = Math.ceil(sd.length / seg) + 1, rnd = Array.from({ length: pts }, () => Math.random() * 2 - 1);
  rnd[pts - 1] = rnd[0];
  for (let i = 0; i < sd.length; i++) {
    const j = Math.floor(i / seg), f = (1 - Math.cos(i % seg / seg * Math.PI)) / 2;
    sd[i] = rnd[j] + (rnd[Math.min(pts - 1, j + 1)] - rnd[j]) * f;
  }
  const len = Math.round(sr * 2.6), verb = c.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = verb.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-3.2 * i / len * 2.6) * (i < sr * 0.012 ? i / (sr * 0.012) : 1);
  }
  b = { white, pink, brown, crackle, shock, slow, verb };
  made.set(c, b);
  return b;
}
function flightSound() {
  const m = mixer();
  if (!m) return null;
  const { c } = m, B = bufsOf(c, m.hiss);
  const bus = c.createGain();
  bus.gain.value = 1;
  bus.connect(m.out);
  const cont = c.createGain();
  cont.gain.value = 0.5;
  cont.connect(bus);
  const room = c.createConvolver();
  room.buffer = B.verb;
  const roomOut = c.createGain();
  roomOut.gain.value = 0.55;
  room.connect(roomOut).connect(m.out);
  const all = [];
  const loop = (buf, rate = 1) => {
    const s = c.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(0, Math.random() * buf.duration);
    all.push(s);
    return s;
  };
  const filt = (type, f, q = 0.7) => {
    const x = c.createBiquadFilter();
    x.type = type;
    x.frequency.value = f;
    x.Q.value = q;
    return x;
  };
  const gain = (v = 0) => {
    const g = c.createGain();
    g.gain.value = v;
    return g;
  };
  const osc = (type, f) => {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.start();
    all.push(o);
    return o;
  };
  const wander = (hz2) => {
    const g = gain(0);
    loop(B.slow, hz2 / 12).connect(g);
    return g;
  };
  const to = (p, v, tc = 0.05) => p.setTargetAtTime(v, c.currentTime, tc);
  const kept = [];
  const tuneCh = (ch, at3 = c.currentTime) => {
    const t2 = tuneOf(ch.id);
    ch.lvl.gain.setTargetAtTime(t2.on ? t2.level : 0, at3, 0.03);
    ch.lo.gain.setTargetAtTime(9 * t2.weight, at3, 0.03);
    ch.hi.gain.setTargetAtTime(-9 * t2.weight, at3, 0.03);
  };
  const chan = (id, dst, live2 = true) => {
    const lo = filt("lowshelf", 220), hi = filt("highshelf", 2400), lvl = gain(1), ch = { id, lvl, lo, hi };
    lo.connect(hi).connect(lvl).connect(dst);
    const t2 = tuneOf(id);
    lvl.gain.value = t2.on ? t2.level : 0;
    lo.gain.value = 9 * t2.weight;
    hi.gain.value = -9 * t2.weight;
    if (live2) kept.push(ch);
    return { in: lo, out: lvl };
  };
  const P = (id) => tuneOf(id).pitch;
  const eng = gain(1);
  eng.connect(cont);
  const engVerb = gain(0);
  eng.connect(engVerb).connect(room);
  const sputter = gain(1);
  sputter.connect(eng);
  const chRumble = chan("rumble", sputter).in, chRoar = chan("roar", sputter).in, chCrackle = chan("crackle", sputter), chWhine = chan("whine", sputter).in, chHull = chan("hull", sputter).in;
  const rumbleF = filt("lowpass", 80), rumbleG = gain();
  loop(B.brown).connect(rumbleF).connect(rumbleG).connect(chRumble);
  const flutter = wander(9);
  flutter.connect(rumbleG.gain);
  const sub = osc("triangle", 34), subG = gain();
  sub.connect(subG).connect(chRumble);
  const drive = c.createWaveShaper(), curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i / 511.5 - 1) * 3.2;
    curve[i] = Math.tanh(x) / Math.tanh(3.2);
  }
  drive.curve = curve;
  drive.oversample = "2x";
  const roarH = filt("highpass", 45), roarF = filt("lowpass", 400, 0.9), roarIn = gain(1.6), roarG = gain(), churn = wander(14);
  loop(B.pink).connect(roarH).connect(roarF).connect(roarIn).connect(drive).connect(roarG).connect(chRoar);
  churn.connect(roarG.gain);
  const bodyF = filt("bandpass", 170, 1.1), bodyG = gain();
  loop(B.brown).connect(bodyF).connect(bodyG).connect(chRumble);
  const crackH = filt("highpass", 700), crackF = filt("lowpass", 7e3), crackG = gain(), crackSrc = loop(B.crackle);
  crackSrc.connect(crackH).connect(crackF).connect(crackG).connect(chCrackle.in);
  const shockF = filt("highpass", 250), shockL = filt("lowpass", 6500), shockG = gain(), bursts = wander(2.5), shockFar = gain(0.9), shockSrc = loop(B.shock);
  shockSrc.connect(shockF).connect(shockL).connect(shockG).connect(chCrackle.in);
  bursts.connect(shockG.gain);
  chCrackle.out.connect(shockFar).connect(room);
  const whine = osc("sine", 600), whineG = gain(), vib = wander(5);
  vib.gain.value = 18;
  vib.connect(whine.frequency);
  whine.connect(whineG).connect(chWhine);
  const hullF = filt("bandpass", 95, 3), hullG = gain();
  loop(B.brown).connect(hullF).connect(hullG).connect(chHull);
  const jets = [-0.55, 0.55].map((pan) => {
    const f = filt("bandpass", 3400, 1.1), g = gain(), p = c.createStereoPanner();
    p.pan.value = pan;
    loop(B.white).connect(f).connect(g).connect(p).connect(chan("jets", cont).in);
    return { f, g, p, was: 0, popAt: 0 };
  });
  const windF = filt("bandpass", 300, 0.8), windG = gain();
  loop(B.white).connect(windF).connect(windG).connect(chan("wind", cont).in);
  const buffet = wander(6);
  buffet.connect(windG.gain);
  const chHeat = chan("heat", cont).in, plasmaF = filt("lowpass", 300), plasmaG = gain();
  loop(B.brown).connect(plasmaF).connect(plasmaG).connect(chHeat);
  const sizzleF = filt("bandpass", 3200, 0.9), sizzleG = gain();
  loop(B.crackle).connect(sizzleF).connect(sizzleG).connect(chHeat);
  const heatWobble = wander(4);
  heatWobble.connect(plasmaG.gain);
  const spaceG = gain();
  spaceG.connect(chan("cabin", cont).in);
  const fanF = filt("bandpass", 380, 0.7), fanL = filt("lowpass", 1100);
  loop(B.pink).connect(fanF).connect(fanL).connect(gain(0.7)).connect(spaceG);
  const pumpF = filt("bandpass", 260, 2), pumpG = gain(0.8), pumpCycle = wander(0.6);
  pumpCycle.gain.value = 0.45;
  pumpCycle.connect(pumpG.gain);
  loop(B.brown).connect(pumpF).connect(pumpG).connect(spaceG);
  const mains = osc("sawtooth", 100), mainsF = filt("lowpass", 420);
  mains.connect(mainsF).connect(gain(0.07)).connect(spaceG);
  const armF = filt("bandpass", 1800, 0.8), armH = filt("highpass", 900), armG = gain();
  loop(B.white).connect(armH).connect(armF).connect(armG).connect(chan("arm", cont).in);
  const retune = () => {
    const t2 = c.currentTime;
    for (const ch of kept) tuneCh(ch, t2);
    crackSrc.playbackRate.setTargetAtTime(P("crackle"), t2, 0.05);
    shockSrc.playbackRate.setTargetAtTime(P("crackle"), t2, 0.05);
    for (const j of jets) j.f.frequency.setTargetAtTime(3400 * P("jets"), t2, 0.05);
    sizzleF.frequency.setTargetAtTime(3200 * P("heat"), t2, 0.05);
    const pc = P("cabin");
    fanF.frequency.setTargetAtTime(380 * pc, t2, 0.05);
    fanL.frequency.setTargetAtTime(1100 * pc, t2, 0.05);
    pumpF.frequency.setTargetAtTime(260 * pc, t2, 0.05);
    mains.frequency.setTargetAtTime(100 * pc, t2, 0.05);
  };
  retune();
  const shot = (id, air = 1, wet = 0.4, inside = false) => {
    const f = filt("lowpass", inside ? 18e3 : 700 + 19e3 * air * air);
    f.connect(bus);
    if (wet > 0) {
      const w = gain(wet * (inside ? 0.25 : air));
      f.connect(w).connect(room);
    }
    return chan(id, f, false).in;
  };
  let pf = 1;
  const use = (id) => {
    if (!soundOn() || !tuneOf(id).on) return false;
    pf = tuneOf(id).pitch;
    return true;
  };
  const hz = (f) => Math.min(2e4, Math.max(10, f * pf));
  const env = (p, t2, a, v, d, long = false) => {
    p.setValueAtTime(1e-4, t2);
    p.linearRampToValueAtTime(v, t2 + a);
    if (long) p.exponentialRampToValueAtTime(v * 0.25, t2 + a + d * 0.66);
    p.exponentialRampToValueAtTime(1e-4, t2 + a + d);
  };
  const noise = (dst, t2, buf, type, f0, f1, a, v, d, q = 0.7, long = false) => {
    const s = c.createBufferSource(), f = filt(type, f0, q), g = gain();
    s.buffer = buf;
    s.loop = true;
    f.frequency.setValueAtTime(hz(f0), t2);
    f.frequency.exponentialRampToValueAtTime(hz(f1), t2 + a + d);
    env(g.gain, t2, a, v, d, long);
    s.connect(f).connect(g).connect(dst);
    s.start(t2, Math.random() * (buf.duration - 0.5));
    s.stop(t2 + a + d + 0.05);
  };
  const tone = (dst, t2, type, f0, f1, a, v, d) => {
    const o = c.createOscillator(), g = gain();
    o.type = type;
    o.frequency.setValueAtTime(hz(f0), t2);
    o.frequency.exponentialRampToValueAtTime(hz(f1), t2 + a + d);
    env(g.gain, t2, a, v, d);
    o.connect(g).connect(dst);
    o.start(t2);
    o.stop(t2 + a + d + 0.05);
  };
  const ring = (dst, t2, base, v, d) => {
    [1, 2.76, 5.4, 8.93, 13.3].forEach((k, i) => tone(dst, t2, "sine", base * k * (1 + (Math.random() - 0.5) * 0.02), base * k, 2e-3, v / (1 + i * 0.8), d / (1 + i * 0.6)));
  };
  const ting = (id, air, t2, base, v, d) => {
    if (!soundOn() || !tuneOf(id).on) return;
    const was = pf;
    pf = tuneOf(id).pitch;
    ring(shot(id, air, 0.3, true), t2, base, v, d);
    pf = was;
  };
  const clunk = (dst, t2, v, own, air = 1) => {
    tone(dst, t2, "sine", 150, 60, 3e-3, v, 0.14);
    noise(dst, t2, B.white, "bandpass", 1400, 900, 2e-3, v * 0.6, 0.05, 2);
    if (own) ting(own, air, t2, 420, v * 0.25, 0.35);
    else ring(dst, t2, 420, v * 0.25, 0.35);
  };
  const now = () => c.currentTime + 5e-3;
  const ignite = (big, air, cough) => {
    if (!use("ignite")) return;
    const t2 = now(), d = shot("ignite", air, big ? 0.6 : 0.3), k = (big ? 0.7 : 0.35) * (cough ? 0.6 : 1);
    noise(d, t2, B.white, "highpass", 2500, 1800, 1e-3, 0.22 * k, 0.03);
    tone(d, t2, "sine", 130, 38, 4e-3, 0.3 * k, 0.35);
    noise(d, t2 + 0.02, B.brown, "lowpass", 180, 1300, 0.12, 0.35 * k, 0.5);
    noise(d, t2 + 0.03, B.crackle, "bandpass", 1200, 2600, 0.08, 0.12 * k * air, 0.4, 0.8);
  };
  const shutdown = (big, air, peak2, grounded = false) => {
    if (!use("shutdown")) return;
    const t2 = now(), d = shot("shutdown", air, 0.5), k = (big ? 1 : 0.5) * peak2;
    noise(d, t2, B.brown, "lowpass", 500, 50, 0.01, 0.28 * k, 1.3);
    if (big) [0, 0.2, 0.42].forEach((at3, i) => tone(d, t2 + at3, "sine", 70, 40, 0.02, 0.12 * k / (i + 1), 0.25));
    if (!grounded) clunk(shot("shutdown", air, 0.2, true), t2 + 0.08, 0.05, "shutdownRing", air);
  };
  let ventAt = -99;
  const vent = (big, k) => {
    if (c.currentTime - ventAt < 3 || !use("cutHiss")) return;
    ventAt = c.currentTime;
    const t2 = now() + 0.5, d = shot("cutHiss", 1, 0.25, true), v = 0.6 * (big ? 1 : 0.42) * Math.max(0.4, k);
    noise(d, t2, B.white, "highpass", 2600, 1500, 0.015, 0.045 * v, 1.4, 0.7, true);
    noise(d, t2, B.white, "bandpass", 1100, 700, 0.03, 0.025 * v, 0.6, 1.2);
  };
  const purgeValve = (t2) => {
    if (!use("purgeRing")) return;
    noise(shot("purgeRing", 1, 0, true), t2, B.white, "bandpass", 1850, 1850, 1e-3, 0.095, 0.025, 1.2);
  };
  const purge = () => {
    if (!use("purge")) return;
    const t2 = now(), d = shot("purge", 1, 0.5);
    noise(d, t2 + 0.15, B.white, "highpass", 2600, 1400, 0.15, 0.08, 2.2);
    noise(d, t2 + 0.15, B.white, "bandpass", 900, 600, 0.3, 0.03, 1.8, 1.5);
    purgeValve(t2);
  };
  const clamps = () => {
    if (!use("clamps")) return;
    const t2 = now(), d = shot("clamps", 1, 0.6);
    clunk(d, t2, 0.14);
    clunk(d, t2 + 0.07, 0.11);
    tone(d, t2, "sine", 70, 32, 5e-3, 0.22, 0.6);
  };
  const runDry = () => {
    if (!tuneOf("sputter").on) return;
    const t2 = c.currentTime, p = sputter.gain;
    p.cancelScheduledValues(t2);
    p.setValueAtTime(1, t2);
    [[0.06, 0.35], [0.14, 1], [0.27, 0.2], [0.36, 0.85], [0.52, 0.1], [0.6, 0.6], [0.8, 0.05], [0.9, 0.4], [1.15, 0.02]].forEach(([at3, v]) => p.linearRampToValueAtTime(v, t2 + at3));
    p.setValueAtTime(1, t2 + 2.5);
  };
  const groan = (air) => {
    if (!use("groan")) return;
    const t2 = now(), d = shot("groan", air, 0.3, true), o = c.createOscillator(), f = filt("bandpass", 320, 9), g = gain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(hz(48), t2);
    o.frequency.linearRampToValueAtTime(hz(41), t2 + 1.6);
    f.frequency.setValueAtTime(hz(340), t2);
    f.frequency.exponentialRampToValueAtTime(hz(170), t2 + 1.6);
    env(g.gain, t2, 0.4, 0.06, 1.3);
    o.connect(f).connect(g).connect(d);
    o.start(t2);
    o.stop(t2 + 1.8);
    noise(d, t2 + 0.2, B.crackle, "bandpass", 600, 400, 0.3, 0.05, 1, 3);
  };
  const separation = (air) => {
    if (!use("separation")) return;
    const t2 = now(), d = shot("separation", air, 0.5), inside = shot("separation", air, 0.3, true);
    [0, 0.033, 0.071].forEach((at3, i) => {
      noise(d, t2 + at3, B.white, "highpass", 1800, 1200, 1e-3, 0.25 / (1 + i * 0.3), 0.025);
      tone(d, t2 + at3, "sine", 110, 45, 2e-3, 0.2, 0.18);
    });
    ting("sepRing", air, t2 + 0.01, 310, 0.06, 1.4);
    noise(inside, t2 + 0.05, B.white, "highpass", 1400, 900, 0.02, 0.05, 0.8);
  };
  const thud = (d, t2, v) => {
    tone(d, t2, "sine", 64, 33, 4e-3, 0.42 * v, 0.34);
    noise(d, t2, B.brown, "lowpass", 460, 90, 3e-3, 0.4 * v, 0.28);
    noise(d, t2 + 5e-3, B.white, "bandpass", 240, 150, 2e-3, 0.06 * v, 0.1, 1.2);
    tone(d, t2 + 0.1, "sine", 50, 34, 4e-3, 0.13 * v, 0.22);
  };
  const legs = (down, dur) => {
    const id = down ? "gear" : "legsUp";
    if (!use(id)) return;
    const t2 = now(), d = shot(id, 1, 0.12, true), o = c.createOscillator(), f = filt("lowpass", hz(240), 1.2), g = gain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(hz(down ? 52 : 66), t2);
    o.frequency.linearRampToValueAtTime(hz(down ? 68 : 50), t2 + dur);
    g.gain.setValueAtTime(1e-4, t2);
    g.gain.linearRampToValueAtTime(0.07, t2 + 0.2);
    g.gain.setValueAtTime(0.07, t2 + dur - 0.15);
    g.gain.linearRampToValueAtTime(1e-4, t2 + dur);
    o.connect(f).connect(g).connect(d);
    o.start(t2);
    o.stop(t2 + dur + 0.05);
    noise(d, t2, B.brown, "lowpass", 420, 650, 0.2, 0.08, dur - 0.2);
    thud(d, t2 + dur, down ? 1 : 0.7);
  };
  const space = () => {
    if (!use("space")) return;
    const t2 = now(), d = shot("space", 1, 0.9, true);
    [523.3, 784, 1046.5, 1568].forEach((f, i) => tone(d, t2 + i * 0.18, "sine", f, f * 1.003, 1.2, 0.018 / (1 + i * 0.5), 3.5));
    noise(d, t2, B.brown, "lowpass", 900, 120, 0.4, 0.07, 2.5);
  };
  const entry = () => {
    if (!use("entry")) return;
    const t2 = now(), d = shot("entry", 1, 0.5);
    noise(d, t2, B.white, "lowpass", 150, 1800, 2.2, 0.07, 1.5);
  };
  const touchdown = (air, level) => {
    if (use("touchdown")) {
      const t2 = now(), d = shot("touchdown", air, 0.4), inside = shot("touchdown", air, 0.2, true);
      tone(d, t2, "sine", 90, 44, 4e-3, 0.4, 0.3);
      noise(d, t2, B.crackle, "bandpass", 1300, 800, 5e-3, 0.18, 0.4, 0.9);
      noise(inside, t2 + 0.01, B.white, "bandpass", 1800, 900, 0.01, 0.06, 0.4, 1.5);
    }
    if (level > 0.05) shutdown(false, air, Math.max(0.4, level));
    settle(air, 0);
  };
  const settle = (air, from) => {
    if (!use("settle")) return;
    const t2 = now() - from, inside = shot("settle", air, 0.2, true);
    const creak = c.createOscillator(), cf = filt("bandpass", hz(900), 12), cg = gain();
    creak.type = "sawtooth";
    creak.frequency.setValueAtTime(hz(70), t2 + 0.7);
    creak.frequency.linearRampToValueAtTime(hz(58), t2 + 1.3);
    env(cg.gain, t2 + 0.7, 0.15, 0.03, 0.5);
    creak.connect(cf).connect(cg).connect(inside);
    creak.start(t2 + 0.7);
    creak.stop(t2 + 1.5);
    noise(inside, t2 + 1.1, B.white, "highpass", 2200, 1600, 0.2, 0.015, 1.8);
  };
  const boom = (vol, far, air = 1) => {
    if (!use(far ? "boomFar" : "boom")) return;
    const t2 = now() + (far ? 0.35 : 0), k = vol * (far ? 0.6 : 0.85);
    const lp = filt("lowpass", far ? 700 : 900 + 19e3 * air), d = chan(far ? "boomFar" : "boom", lp, false).in;
    lp.connect(bus);
    const wet = gain(far ? 1 : 0.9 * Math.max(0.3, air));
    lp.connect(wet).connect(room);
    if (air > 0.2) [[0.42, 0.38, 1100], [1.05, 0.24, 700], [1.9, 0.14, 420]].forEach(([at3, v, f]) => {
      const dl = c.createDelay(3), g = gain(v * air), ef = filt("lowpass", f);
      dl.delayTime.value = at3;
      lp.connect(dl).connect(ef).connect(g).connect(bus);
    });
    if (!far) {
      cont.gain.cancelScheduledValues(t2);
      cont.gain.setTargetAtTime(0.08, t2, 0.01);
      cont.gain.setTargetAtTime(0.5, t2 + 0.6, 0.8);
    }
    const crush = c.createWaveShaper(), cv = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) {
      const x = (i / 1023.5 - 1) * 6;
      cv[i] = Math.tanh(x) / Math.tanh(6);
    }
    crush.curve = cv;
    crush.oversample = "4x";
    const crushOut = gain(0.6);
    crush.connect(crushOut).connect(d);
    if (!far) noise(crush, t2, B.white, "lowpass", 12e3, 900, 1e-3, 0.9 * k, 0.09);
    noise(crush, t2, B.pink, "lowpass", far ? 900 : 3500, 110, 0.012, 1 * k, 2.4);
    noise(d, t2, B.brown, "lowpass", 75, 40, 0.02, 1.1 * k, 3.8, 0.5);
    noise(d, t2 + 0.05, B.brown, "lowpass", 160, 60, 0.05, 0.6 * k, 2.6, 0.5);
    for (let i = 0, at3 = 0.14; i < 4; i++, at3 += 0.14 + Math.random() * 0.45) {
      const p = c.createStereoPanner(), v = k * (0.75 - i * 0.12), cr = c.createWaveShaper();
      cr.curve = cv;
      p.pan.value = (Math.random() - 0.5) * 1.3;
      cr.connect(p).connect(d);
      noise(cr, t2 + at3, B.pink, "lowpass", far ? 700 : 2400, 120, 8e-3, 0.8 * v, 1.3);
      noise(p, t2 + at3, B.brown, "lowpass", 90, 45, 0.02, 0.6 * v, 1.6, 0.5);
    }
    const fb = c.createBufferSource(), ff = filt("lowpass", 300, 0.9), fg = gain(), roll = wander(4.5), rollG = gain(0);
    fb.buffer = B.brown;
    fb.loop = true;
    ff.frequency.setValueAtTime(hz(300), t2);
    ff.frequency.exponentialRampToValueAtTime(hz(1400), t2 + 0.6);
    ff.frequency.exponentialRampToValueAtTime(hz(180), t2 + 6);
    fg.gain.setValueAtTime(1e-4, t2);
    fg.gain.linearRampToValueAtTime(0.55 * k, t2 + 0.35);
    fg.gain.exponentialRampToValueAtTime(1e-4, t2 + 7);
    roll.connect(rollG);
    rollG.gain.setValueAtTime(0.25 * k, t2);
    rollG.gain.exponentialRampToValueAtTime(1e-4, t2 + 7);
    rollG.connect(fg.gain);
    fb.connect(ff).connect(fg).connect(d);
    fb.start(t2, Math.random() * 2);
    fb.stop(t2 + 7.1);
    noise(d, t2 + 0.3, B.crackle, "bandpass", 1400, 500, 0.8, 0.3 * k, 9, 0.7, true);
    noise(d, t2 + 0.3, B.pink, "bandpass", 500, 260, 1, 0.12 * k, 9, 0.8, true);
    for (let i = 0; i < 14; i++) {
      const at3 = 0.6 + Math.random() * 3.6, v = (0.06 + Math.random() * 0.16) * k * (far ? 0.5 : 1);
      noise(d, t2 + at3, B.brown, "lowpass", 500, 120, 3e-3, v, 0.2, 0.6);
      noise(d, t2 + at3, B.pink, "lowpass", 1800, 300, 1e-3, v * 0.35, 0.06);
    }
    noise(d, t2 + 0.4, B.brown, "lowpass", 220, 60, 1.2, 0.4 * k, 10, 0.7, true);
  };
  const pop = (i) => {
    if (!use("jets")) return;
    const t2 = now(), d = gain(1);
    d.connect(jets[i].p);
    noise(d, t2, B.white, "highpass", 1600, 1200, 3e-3, 0.06, 0.07);
  };
  const beep = (alt) => {
    if (!use("beep")) return;
    const t2 = now(), d = shot("beep", 1, 0.05, true);
    tone(d, t2, "sine", alt < 10 ? 2093 : 1760, alt < 10 ? 2093 : 1760, 4e-3, 0.022, 0.05);
  };
  let lv0 = 0, own0 = 0, thr0 = 0, cutting = false, peak = 0, air0 = 1, legs0 = 1, surge = 0, nextBeep = 0, dead = false, armed = 0;
  let radarArmed = false;
  const side = [0, 0];
  return {
    frame(s, dt, step2 = "") {
      if (dead) return;
      const b = s.body;
      let lv = 0, big = s.big;
      side[0] = side[1] = 0;
      for (let k2 = 0; k2 < b.thrusters.length; k2++) {
        const T = b.thrusters[k2];
        if (T.side) side[T.dx < 0 ? 0 : 1] = Math.max(side[T.dx < 0 ? 0 : 1], s.lvl[k2]);
        else lv = Math.max(lv, s.lvl[k2]);
      }
      if (s.over) {
        lv = 0;
        side[0] = side[1] = 0;
      }
      const own = lv, dying = s.booster?.on ? s.booster.cut : 0;
      if (dying > lv) {
        lv = dying;
        big = true;
      }
      const air = clamp(Math.sqrt(s.rho / 0.6), 0, 1), vac = 1 - air;
      const ground2 = lv > 0.01 ? clamp(1 - s.alt / 90, 0, 1) : 0;
      surge += (clamp((lv - lv0) / Math.max(dt, 1e-3), -3, 3) - surge) * Math.min(1, dt * 10);
      if (own0 < 0.02 && own >= 0.02 && !s.over) ignite(s.big, air, s.resting && s.dud > 0);
      const coughing = s.resting && s.dud > 0;
      if (thr0 >= 0.05 && s.thr < 0.05 && peak > 0.3 && !s.over && !coughing) {
        shutdown(s.big, air, peak, s.resting);
        vent(s.big, peak);
        cutting = true;
        peak = 0;
      }
      if (!cutting && own > peak) peak = own;
      if (own < 0.05) {
        if (peak > 0.3 && !s.crashed && !coughing && !s.landed) shutdown(s.big, air, peak);
        peak = 0;
        cutting = false;
      }
      if (legs0 >= 0.999 && s.legs < 0.999) legs(false, 2.5);
      if (air0 > 0.03 && air <= 0.03 && !s.resting && !s.over) space();
      if (s.resting || s.over) {
        radarArmed = false;
        nextBeep = 0;
      } else if (s.alt >= 6) radarArmed = true;
      if (radarArmed && !s.big && s.gearCmd && s.vv < -0.5 && s.alt < 250) {
        nextBeep -= dt;
        if (nextBeep <= 0) {
          beep(s.alt);
          nextBeep = 0.07 + 0.85 * clamp(s.alt / 250, 0, 1);
        }
      }
      for (let i = 0; i < 2; i++) {
        const j = jets[i];
        if (j.was < 0.05 && side[i] >= 0.05 && s.t - j.popAt > 0.08) {
          pop(i);
          j.popAt = s.t;
        }
        j.was = side[i];
        to(j.g.gain, side[i] * 0.05 * (0.4 + 0.6 * air), 0.02);
      }
      lv0 = lv;
      own0 = own;
      thr0 = s.over ? 0 : s.thr;
      air0 = air;
      legs0 = s.legs;
      armed = step2 === "sep" && s.stage === 0 && !s.over ? armed + dt : 0;
      to(armG.gain, armed > 0 ? 0.11 * Math.min(1, 0.25 + armed / 1.2) : 0, armed > 0 ? 0.25 : 0.02);
      to(armF.frequency, (1800 + 1700 * Math.min(1, armed / 1.5)) * P("arm"), 0.3);
      const k = big ? 1 : 0.5, near = 1 + 0.9 * ground2, loud = Math.pow(lv, 0.6);
      const rg = loud * 0.1 * (0.35 + 0.65 * air) * near * k;
      to(rumbleG.gain, rg);
      to(flutter.gain, rg * 0.55);
      const pr = P("rumble");
      to(rumbleF.frequency, (70 + 380 * lv * (0.4 + 0.6 * air) * (big ? 1 : 1.6)) * pr);
      to(sub.frequency, ((big ? 30 : 46) + (big ? 14 : 22) * lv) * pr, 0.15);
      to(subG.gain, lv * 0.06 * k * near);
      const roar = loud * lv * 0.11 * air * near * k;
      to(roarG.gain, roar);
      to(churn.gain, roar * 0.35);
      to(roarF.frequency, clamp((220 + (big ? 1300 : 2200) * lv * air + Math.max(0, surge) * 500) * P("roar"), 60, 12e3), 0.08);
      to(bodyG.gain, loud * 0.12 * (0.3 + 0.7 * air) * near * k);
      to(bodyF.frequency, (big ? 150 + 60 * lv : 230 + 90 * lv) * pr, 0.15);
      to(crackG.gain, lv * lv * 0.075 * Math.pow(air, 1.5) * k * near);
      const snap = lv * lv * lv * Math.pow(air, 1.2) * smooth(40, 260, s.alt) * (big ? 1 : 0.3);
      to(shockG.gain, 0.32 * snap, 0.2);
      to(bursts.gain, 0.2 * snap, 0.2);
      to(whine.frequency, (big ? 520 + 780 * lv : 1300 + 1500 * lv) * P("whine"), 0.12);
      to(whineG.gain, lv * 4e-3 * air * (big ? 1 : 0.8));
      to(hullF.frequency, (big ? 95 : 140) * P("hull"), 0.2);
      to(hullG.gain, lv * 0.08 * vac * (big ? 1 : 0.45));
      to(engVerb.gain, 0.25 * air * (0.5 + ground2));
      const push = s.over ? 0 : clamp(Math.log10(1 + s.q / 50) / 2.3, 0, 1);
      to(windG.gain, 0.05 * push, 0.1);
      to(windF.frequency, (250 + Math.min(s.speed, 600) * 5) * P("wind"), 0.15);
      to(buffet.gain, 0.045 * push * push, 0.1);
      const hot = s.over ? 0 : clamp(s.heat * 1.6 - 0.15, 0, 1) * Math.max(0, -Math.cos(s.a - s.pro));
      to(plasmaG.gain, 0.08 * hot, 0.15);
      to(plasmaF.frequency, (250 + 700 * hot) * P("heat"), 0.2);
      to(heatWobble.gain, 0.04 * hot, 0.15);
      to(sizzleG.gain, 0.03 * hot, 0.15);
      to(spaceG.gain, s.resting || s.over ? 0 : 0.04 * (0.25 + 0.75 * vac), 1.5);
    },
    // Sonar ping: a soft high note with a long tail, and a fainter echo.
    ping() {
      if (dead || !use("sonar")) return;
      const t2 = now(), d = shot("sonar", 1, 0.6, true);
      tone(d, t2, "sine", 1180, 1120, 6e-3, 0.03, 0.9);
      tone(d, t2 + 0.28, "sine", 1180, 1120, 0.01, 9e-3, 0.7);
    },
    event(e, s) {
      if (dead) return;
      const air = clamp(Math.sqrt(s.rho / 0.6), 0, 1);
      if (e === "liftoff") clamps();
      else if (e === "misfire") purge();
      else if (e === "maxq") groan(air);
      else if (e === "burnout") runDry();
      else if (e === "sep") {
        separation(air);
        if (lv0 > 0.05) {
          shutdown(true, air, lv0);
          vent(true, lv0);
        }
        peak = 0;
        cutting = false;
        thr0 = 0;
      } else if (e === "gear") legs(true, 1.3);
      else if (e === "entry") entry();
      else if (e === "touchdown") touchdown(air, lv0);
      else if (e === "crash") boom(1, false, air);
      else if (e === "collide") boom(1.3, false, air);
    },
    boom,
    stop() {
      if (dead) return;
      dead = true;
      const t2 = c.currentTime;
      cont.gain.cancelScheduledValues(t2);
      cont.gain.setTargetAtTime(0, t2, 0.06);
      engVerb.gain.setTargetAtTime(0, t2, 0.06);
      bus.gain.setTargetAtTime(0, t2 + 2.5, 0.4);
      for (const n of all) try {
        n.stop(t2 + 4);
      } catch {
      }
      window.setTimeout(() => {
        try {
          bus.disconnect();
          roomOut.disconnect();
        } catch {
        }
      }, 4500);
    }
  };
}

// src/game/booster-outline.svg
var booster_outline_default = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="400 40 225 1460" width="225" height="1460"><title>Booster</title><desc>The booster, in outlines: its centre line at x 512.5, its feet on y 1480. Its legs and engine bell are drawn by the game, which moves them.</desc>\n<path d="M447 240 L447 90 A22 22 0 0 1 469 68 L556 68 A22 22 0 0 1 578 90 L578 240 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M447 240 L578 240 L578 284 L447 284 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M447 240 L436 250 L436 282 L447 284 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M578 240 L589 250 L589 282 L578 284 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M447 284 L578 284 L578 1352 L447 1352 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M447 296 L578 296 M447 306 L578 306" fill="none" stroke="#a7b5b9" opacity="0.7"/>\n<path d="M447 829 L578 829" fill="none" stroke="#a7b5b9" opacity="0.57"/>\n<path d="M466 306 L466 1050 L456 1074 L456 1112 M478 306 L478 1050 L468 1074 L468 1112" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M533 870 L553 870 L556 873 L556 917 L553 920 L533 920 L530 917 L530 873 L533 870" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M534.5 875.5 L537.5 875.5 L537.5 878.5 L534.5 878.5 Z M548.5 875.5 L551.5 875.5 L551.5 878.5 L548.5 878.5 Z M534.5 911.5 L537.5 911.5 L537.5 914.5 L534.5 914.5 Z M548.5 911.5 L551.5 911.5 L551.5 914.5 L548.5 914.5 Z" fill="#a7b5b9" opacity="0.73"/>\n<path d="M464 1352 Q467 1170 482 1105 Q497 1170 500 1352 M524 1352 Q527 1170 542 1105 Q557 1170 560 1352" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M455 1352 L570 1352 L585 1396 L440 1396 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n</svg>\n';

// src/game/capsule-outline.svg
var capsule_outline_default = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 15 320 640" width="320" height="640"><title>Spacecraft flight study</title><desc>Native vector geometry; grid 0; stroke 0.5; faces 0; interior 0. Transparent background.</desc><path d="M135 91 L149 88 L154 118 L134 124 Z" fill="rgb(5,12,15)" opacity="0.28"/><path d="M184 329 L193 329 L193 347 L184 347 Z" fill="rgb(5,12,15)" opacity="0.28"/><path d="M187 114 L191 114 L191 120 L187 120 Z" fill="rgb(5,12,15)" opacity="0.28"/><path d="M189 126 L193 126 L193 132 L189 132 Z" fill="rgb(5,12,15)" opacity="0.28"/><path d="M192 206 L196 206 L196 212 L192 212 Z" fill="rgb(5,12,15)" opacity="0.28"/><path d="M192 217 L196 217 L196 223 L192 223 Z" fill="rgb(5,12,15)" opacity="0.28"/><path d="M123 430 L121.83 432.83 L119 434 L116.17 432.83 L115 430 L116.17 427.17 L119 426 L121.83 427.17 Z" fill="rgb(55,52,47)" opacity="0.28"/><path d="M90.94 488.07 L89.77 490.9 L86.94 492.07 L84.12 490.9 L82.94 488.07 L84.12 485.24 L86.94 484.07 L89.77 485.24 Z" fill="rgb(55,52,47)" opacity="0.28"/><path d="M113.4 449.89 L112.23 452.72 L109.4 453.89 L106.57 452.72 L105.4 449.89 L106.57 447.06 L109.4 445.89 L112.23 447.06 Z" fill="rgb(55,52,47)" opacity="0.28"/><path d="M57.99 559.54 L56.82 562.37 L53.99 563.54 L51.16 562.37 L49.99 559.54 L51.16 556.71 L53.99 555.54 L56.82 556.71 Z" fill="rgb(55,52,47)" opacity="0.28"/><path d="M205 430 L203.83 432.83 L201 434 L198.17 432.83 L197 430 L198.17 427.17 L201 426 L203.83 427.17 Z" fill="rgb(55,52,47)" opacity="0.28"/><path d="M237.06 488.07 L235.88 490.9 L233.06 492.07 L230.23 490.9 L229.06 488.07 L230.23 485.24 L233.06 484.07 L235.88 485.24 Z" fill="rgb(55,52,47)" opacity="0.28"/><path d="M214.6 449.89 L213.43 452.72 L210.6 453.89 L207.77 452.72 L206.6 449.89 L207.77 447.06 L210.6 445.89 L213.43 447.06 Z" fill="rgb(55,52,47)" opacity="0.28"/><path d="M270.01 559.54 L268.84 562.37 L266.01 563.54 L263.18 562.37 L262.01 559.54 L263.18 556.71 L266.01 555.54 L268.84 556.71 Z" fill="rgb(55,52,47)" opacity="0.28"/><path d="M151 30 L169 30 L177 39 L187 65 L133 65 L143 39 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M133 65 L187 65 L203 155 L198 167 L119 167 L117 155 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M120 167 L198 167 L203 179 L116 179 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M116 179 L203 179 L203 382 L188 416 L132 416 L116 382 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M109 386 L129 392 L141 418 L179 418 L192 392 L211 386 L221 443 L207 474 L113 474 L99 443 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M140 444 L180 444 L190 460 L190 478 L130 478 L130 460 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M145 420 L175 420 L175 441 L145 441 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M149 478 L171 478 L171 490 L185 522 L135 522 L149 490 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M114.58 426.37 L82.52 484.44 L91.37 491.7 L123.42 433.63 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M83.37 485.62 L50.41 557.09 L57.56 561.99 L90.52 490.52 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M130.17 456.1 L109.91 447.99 L108.89 451.79 L129.15 459.9 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M108.09 448.69 L95.25 469.44 L97.87 471.85 L110.71 451.1 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M41.88 557.61 L65.86 556.48 L66.09 561.47 L42.12 562.6 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M196.58 433.63 L228.63 491.7 L237.48 484.44 L205.42 426.37 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M229.48 490.52 L262.44 561.99 L269.59 557.09 L236.63 485.62 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M190.85 459.9 L211.11 451.79 L210.09 447.99 L189.83 456.1 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M209.29 451.1 L222.13 471.85 L224.75 469.44 L211.91 448.69 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M254.14 556.48 L278.12 557.61 L277.88 562.6 L253.91 561.47 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.81"/><path d="M135 91 L149 88 L154 118 L134 124 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M184 329 L193 329 L193 347 L184 347 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M187 114 L191 114 L191 120 L187 120 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M189 126 L193 126 L193 132 L189 132 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M192 206 L196 206 L196 212 L192 212 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M192 217 L196 217 L196 223 L192 223 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M123 430 L121.83 432.83 L119 434 L116.17 432.83 L115 430 L116.17 427.17 L119 426 L121.83 427.17 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M90.94 488.07 L89.77 490.9 L86.94 492.07 L84.12 490.9 L82.94 488.07 L84.12 485.24 L86.94 484.07 L89.77 485.24 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M113.4 449.89 L112.23 452.72 L109.4 453.89 L106.57 452.72 L105.4 449.89 L106.57 447.06 L109.4 445.89 L112.23 447.06 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M57.99 559.54 L56.82 562.37 L53.99 563.54 L51.16 562.37 L49.99 559.54 L51.16 556.71 L53.99 555.54 L56.82 556.71 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M205 430 L203.83 432.83 L201 434 L198.17 432.83 L197 430 L198.17 427.17 L201 426 L203.83 427.17 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M237.06 488.07 L235.88 490.9 L233.06 492.07 L230.23 490.9 L229.06 488.07 L230.23 485.24 L233.06 484.07 L235.88 485.24 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M214.6 449.89 L213.43 452.72 L210.6 453.89 L207.77 452.72 L206.6 449.89 L207.77 447.06 L210.6 445.89 L213.43 447.06 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M270.01 559.54 L268.84 562.37 L266.01 563.54 L263.18 562.37 L262.01 559.54 L263.18 556.71 L266.01 555.54 L268.84 556.71 Z" fill="none" stroke="#a7b5b9" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.77"/><path d="M119 247 L139 265 L154 397 L181 397" fill="none" stroke="#8f9c9f" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.62"/><path d="M117 179 L203 179" fill="none" stroke="#8f9c9f" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.62"/><path d="M143 39 L151 30 L169 30" fill="none" stroke="#e0e3dc" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.92"/><path d="M133 65 L117 155" fill="none" stroke="#e0e3dc" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.92"/><path d="M120 167 L198 167" fill="none" stroke="#e0e3dc" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.92"/><path d="M116 179 L134 179" fill="none" stroke="#e0e3dc" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.92"/><path d="M116 179 L116 247 L139 265" fill="none" stroke="#e0e3dc" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.92"/><path d="M109 386 L129 392" fill="none" stroke="#e0e3dc" stroke-width="0.5" stroke-linejoin="miter" stroke-linecap="butt" vector-effect="non-scaling-stroke" opacity="0.92"/></svg>\n';

// src/game/apollo-outline.svg
var apollo_outline_default = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 20 220 210" width="220" height="210"><title>Apollo LM</title><desc>The Apollo lunar module, in outlines: its centre line at x 110, its feet on y 222. Its legs are drawn by the game, which moves them.</desc>\n<path d="M 58 120 L 54 88 L 66 64 L 92 56 L 128 56 L 150 66 L 160 92 L 156 120 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 100 46 L 120 46 L 120 56 L 100 56 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 72 76 L 86 72 L 84 90 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 58 100 L 156 100 M 110 56 L 110 100" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n<path d="M 40 86 L 52 86 L 52 96 L 40 96 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 40 91 L 32 91 M 46 86 L 46 80" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n<path d="M 168 86 L 180 86 L 180 96 L 168 96 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 180 91 L 188 91 M 174 86 L 174 80" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n<path d="M 140 62 L 150 42" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n<path d="M 146 38 A 6 6 0 1 0 158 38 A 6 6 0 1 0 146 38 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 48 120 L 172 120 L 172 166 L 48 166 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 80 120 L 80 166 M 140 120 L 140 166 M 48 143 L 80 143 M 140 143 L 172 143" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n<path d="M 100 166 L 120 166 L 127 184 L 93 184 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n</svg>\n';

// src/game/mercury-outline.svg
var mercury_outline_default = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="40 20 140 210" width="140" height="210"><title>Mercury</title><desc>The Mercury capsule, in outlines: its centre line at x 110, its feet on y 222. Its legs are drawn by the game, which moves them.</desc>\n<path d="M 102 42 L 118 42 L 118 66 L 102 66 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 110 42 L 110 30" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n<path d="M 96 66 L 124 66 L 124 92 L 96 92 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 70 180 L 94 92 L 126 92 L 150 180 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 98 180 L 106 92 M 122 180 L 114 92" fill="none" stroke="#a7b5b9" opacity="0.4"/>\n<path d="M 104 114 L 116 114 L 118 128 L 102 128 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 68 180 L 152 180 Q 110 192 68 180 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 98 184 L 122 184 L 124 196 L 96 196 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 96 190 L 76 182 M 124 190 L 144 182" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n</svg>\n';

// src/game/bedstead-outline.svg
var bedstead_outline_default = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 40 180 190" width="180" height="190"><title>Flying Bedstead</title><desc>The Lunar Landing Research Vehicle, in outlines: its centre line at x 110, its feet on y 222. Its legs are drawn by the game, which moves them. Its pilot's seat is an open outline, so it adds no weight to one side.</desc>
<path d="M 58 150 L 162 150 M 70 96 L 150 96 M 58 150 L 70 96 M 162 150 L 150 96 M 58 150 L 150 96 M 162 150 L 70 96" fill="none" stroke="#a7b5b9" opacity="0.7"/>
<path d="M 48 150 L 58 150 M 172 150 L 162 150" fill="none" stroke="#a7b5b9" opacity="0.7"/>
<path d="M 40 146 L 48 146 L 48 154 L 40 154 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>
<path d="M 172 146 L 180 146 L 180 154 L 172 154 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>
<path d="M 65 132 A 11 11 0 1 0 87 132 A 11 11 0 1 0 65 132 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>
<path d="M 133 132 A 11 11 0 1 0 155 132 A 11 11 0 1 0 133 132 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>
<path d="M 150 104 L 176 104 L 176 112 L 150 112 M 164 104 L 164 88 L 176 88" fill="none" stroke="#a7b5b9" opacity="0.7"/>
<path d="M 98 62 L 122 62 L 124 160 L 96 160 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>
<path d="M 94 56 L 126 56 L 122 62 L 98 62 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>
<path d="M 100 160 L 120 160 L 124 172 L 96 172 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>
</svg>
`;

// src/game/luna-outline.svg
var luna_outline_default = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 30 180 200" width="180" height="200"><title>Luna 16</title><desc>Luna 16, in outlines: its centre line at x 110, its feet on y 222. Its return rocket and capsule on top, its landing base below. Its legs are drawn by the game, which moves them.</desc>\n<path d="M 103 59 L 92 38 M 117 59 L 128 38" fill="none" stroke="#a7b5b9" opacity="0.7"/>\n<path d="M 123.0 70.0 L 121.3 76.5 L 116.5 81.3 L 110.0 83.0 L 103.5 81.3 L 98.7 76.5 L 97.0 70.0 L 98.7 63.5 L 103.5 58.7 L 110.0 57.0 L 116.5 58.7 L 121.3 63.5 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 100 84 L 120 84 L 120 110 L 100 110 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 94 110 L 126 110 L 126 150 L 94 150 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 94 126 L 126 126" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n<path d="M 162 156 L 178 100 L 184 96" fill="none" stroke="#a7b5b9" opacity="0.7"/>\n<path d="M 50 160 L 58 160 L 58 168 L 50 168 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 162 160 L 170 160 L 170 168 L 162 168 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 58 150 L 162 150 L 162 178 L 58 178 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 67 164 A 13 13 0 1 0 93 164 A 13 13 0 1 0 67 164 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 127 164 A 13 13 0 1 0 153 164 A 13 13 0 1 0 127 164 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 100 150 L 120 150 L 120 178 L 100 178 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 100 178 L 120 178 L 124 192 L 96 192 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n</svg>\n';

// src/game/surveyor-outline.svg
var surveyor_outline_default = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 40 180 190" width="180" height="190"><title>Surveyor</title><desc>Surveyor, in outlines: its centre line at x 110, its feet on y 222. Its mast, panel and dish above; its frame, its engine and its two side engines below. Its legs are drawn by the game, which moves them.</desc>\n<path d="M 106 112 L 114 112 L 114 62 L 106 62 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 84 52 L 136 60 L 134 70 L 82 62 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 128 76 Q 144 68 152 84 Q 138 90 128 76 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 140 80 L 118 98" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n<path d="M 58 168 L 162 168 L 148 112 L 72 112 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 78 122 L 102 122 L 102 156 L 78 156 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 118 122 L 142 122 L 142 156 L 118 156 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 110 112 L 110 168" fill="none" stroke="#a7b5b9" opacity="0.6"/>\n<path d="M 98 168 L 122 168 L 126 182 L 94 182 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 68 168 L 82 168 L 84 178 L 66 178 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n<path d="M 138 168 L 152 168 L 154 178 L 136 178 Z" fill="none" stroke="#a7b5b9" opacity="0.81"/>\n</svg>\n';

// src/game/drawing.ts
function partsOf(svg, cuts) {
  const parts = cuts.map(() => []);
  for (const [, tag] of svg.matchAll(/<path ([^>]+?)\/>/g)) {
    const at3 = (k) => tag.match(new RegExp(`${k}="([^"]+)"`))?.[1];
    const d = at3("d"), ys = [...d.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
    const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
    const fill = at3("fill"), stroke = at3("stroke");
    let part = 0;
    cuts.forEach((y, i) => {
      if (cy >= y) part = i;
    });
    parts[part].push({ d, fill: fill && fill !== "none" ? fill : void 0, stroke, opacity: Number(at3("opacity") ?? 1) });
  }
  return parts;
}
var CAPSULE_PART = { nose: 0, capsule: 1, tank: 2, engine: 3 };
var CAPSULE = { shapes: partsOf(capsule_outline_default, [0, 65, 179, 386]), cx: 160, feet: 562, scale: 0.1 };
var APOLLO = { shapes: partsOf(apollo_outline_default, [0, 120]), cx: 110, feet: 222, scale: 34 / (90 / 44) / 190 };
var MERCURY = { shapes: partsOf(mercury_outline_default, [0, 92]), cx: 110, feet: 222, scale: 40 / (90 / 44) / 180 };
var APOLLO_LEG = { hinge: [54, 126], foot: [17, 222], strut: [50, 162] };
var MERCURY_LEG = { hinge: [72, 178], foot: [54, 222], strut: [72, 178], knee: [48, 198] };
var BEDSTEAD = { shapes: partsOf(bedstead_outline_default, [0]), cx: 110, feet: 222, scale: 40 / (90 / 44) / 166 };
var LUNA = { shapes: partsOf(luna_outline_default, [0, 150]), cx: 110, feet: 222, scale: 46 / (90 / 44) / 165 };
var SURVEYOR = { shapes: partsOf(surveyor_outline_default, [0, 112]), cx: 110, feet: 222, scale: 40 / (90 / 44) / 170 };
var BEDSTEAD_LEG = { hinge: [60, 150], foot: [30, 222], strut: [60, 150] };
var LUNA_LEG = { hinge: [60, 152], foot: [28, 222], strut: [60, 178] };
var SURVEYOR_LEG = { hinge: [66, 114], foot: [26, 222], strut: [72, 162] };
var BOOSTER = { shapes: partsOf(booster_outline_default, [0, 290, 1345]), cx: 512.5, feet: 1480, scale: 44 / 1412 };
var BOOSTER_LEG = { hinge: [84, 1356], out: 221, down: 124, strut: [66, 1205], root: 28, tip: 7 };

// src/game/land.ts
var WAVES = [[1, 1], [2, 0.5], [3, 0.3], [5, 0.13], [8, 0.05]];
var EASE = 30;
var ROUGH = [[64, 4.5], [26, 2.2], [11, 1]];
var PAD_THICK = 8;
var rng = (seed2) => () => {
  seed2 = seed2 + 1831565813 | 0;
  let t2 = Math.imul(seed2 ^ seed2 >>> 15, 1 | seed2);
  t2 = t2 + Math.imul(t2 ^ t2 >>> 7, 61 | t2) ^ t2;
  return ((t2 ^ t2 >>> 14) >>> 0) / 4294967296;
};
function heightAt(l, x) {
  const n = l.top.length - 1, f = Math.min(n, Math.max(0, x * l.k)), i = Math.min(n - 1, Math.floor(f));
  return l.top[i] + (l.top[i + 1] - l.top[i]) * (f - i);
}
var slopeAt = (l, x) => {
  const d = 1.5 / l.k;
  return (heightAt(l, x + d) - heightAt(l, x - d)) / (2 * d);
};
function courseOf(seed2, wpx, hpx, k, size, count2) {
  const rnd = rng(seed2 ^ 1540483477), n = Math.max(2, Math.round(wpx)), H2 = hpx, top = new Float32Array(n + 1);
  const FLAT = size / 2 + 6, edge = FLAT + 50, start = edge, span = n - edge - start;
  const lo = H2 * 0.03, hi = H2 * 0.7, padLo = H2 * 0.06, padHi = H2 * 0.52;
  const xs = [start], hs = [H2 * (0.12 + rnd() * 0.1)];
  const gaps = Array.from({ length: count2 }, () => 0.85 + rnd() * 0.5), all = gaps.reduce((a, b) => a + b, 0);
  for (let i = 1, gone = 0; i <= count2; i++) {
    gone += gaps[i - 1];
    const x = start + span * (gone / all);
    const step2 = H2 * (0.08 + rnd() * 0.22) * (rnd() < 0.5 ? -1 : 1);
    let h = hs[i - 1] + step2;
    if (h < padLo || h > padHi) h = hs[i - 1] - step2;
    xs.push(x);
    hs.push(Math.min(padHi, Math.max(padLo, h)));
  }
  const under = xs.map(() => false), tallOf = (i) => Math.max(112, 150 - 30 * (0.7 + 0.6 * (i / count2)));
  for (let i = 2; i < count2; i++) {
    const deep = Math.min(hs[i - 1], hs[i + 1]) - tallOf(i) - 45 - H2 * 0.04 * rnd();
    if (!under[i - 1] && deep >= padLo && rnd() < 0.2 + 0.45 * (i / count2)) {
      under[i] = true;
      hs[i] = deep;
    }
  }
  const sits = xs.map((x0, i) => {
    const hard = 0.7 + 0.6 * (i / count2), h0 = hs[i], r = rnd();
    if (i === 0 || under[i]) return { kind: "plain", sh: null };
    const nearCave = under[i - 1] || under[i + 1];
    if (!nearCave && i >= 2 && r < 0.12 + 0.22 * (i / count2)) {
      const floor = Math.max(padLo, h0 - H2 * 0.12 * rnd());
      hs[i] = floor;
      const rim = Math.min(hi * 0.94, floor + H2 * (0.3 + 0.16 * rnd()) * hard), out2 = FLAT + 30;
      return { kind: "pit", sh: [out2, rim, out2, rim] };
    }
    if (!nearCave && i >= 2 && r < 0.12 + 0.22 * (i / count2) + 0.14 * hard) {
      const cliff = Math.min(hi * 0.94, h0 + H2 * (0.2 + 0.12 * rnd()) * hard), drop2 = Math.max(lo, h0 - H2 * (0.12 + 0.1 * rnd()) * hard);
      return rnd() < 0.5 ? { kind: "ledge", sh: [FLAT + 30, cliff, FLAT + 40, drop2] } : { kind: "ledge", sh: [FLAT + 40, drop2, FLAT + 30, cliff] };
    }
    const wall = FLAT + EASE + 12 + rnd() * 30;
    if (rnd() < 0.22 * hard) {
      const a = h0 + H2 * (0.12 + rnd() * 0.12) * hard, b = h0 + H2 * (0.12 + rnd() * 0.12) * hard;
      return { kind: "valley", sh: [wall, a, wall, b] };
    }
    if (rnd() < 0.18 * hard) {
      const a = h0 - H2 * (0.1 + rnd() * 0.1) * hard, b = h0 - H2 * (0.1 + rnd() * 0.1) * hard;
      return { kind: "peak", sh: [wall, a, wall, b] };
    }
    return { kind: "plain", sh: null };
  });
  const steep = (st) => st.kind === "pit" || st.kind === "ledge";
  const px = [], ph = [];
  const put = (x, h) => {
    if (px.length && x < px[px.length - 1] + 28) return;
    px.push(x);
    ph.push(Math.min(hi, Math.max(lo, h)));
  };
  const SHAPES = ["ridge", "peaks", "spire", "mesa", "canyon", "step", "roll"];
  let last2 = "";
  const caves = [];
  let into = 0;
  for (let i = 0; i < xs.length; i++) {
    const hard = 0.7 + 0.6 * (i / count2), x0 = xs[i], st = sits[i], sh = st.sh;
    if (sh) put(x0 - sh[0], sh[1]);
    put(x0 - FLAT, hs[i]);
    put(x0 + FLAT, hs[i]);
    if (sh) put(x0 + sh[2], sh[3]);
    if (i === xs.length - 1) break;
    const next = sits[i + 1], h0 = steep(st) ? sh[3] : hs[i], h1 = steep(next) ? next.sh[1] : hs[i + 1];
    const a = (sh ? x0 + sh[2] : x0 + FLAT) + 20, b = xs[i + 1] - (next.sh ? Math.max(next.sh[0], FLAT + EASE) : FLAT + EASE) - 70, w = Math.max(40, b - a);
    const up = Math.max(h0, h1), down = Math.min(h0, h1), at3 = (f) => a + w * f;
    if (under[i + 1]) {
      const sx = at3(0.3 + 0.15 * rnd());
      put(sx, h0);
      put(sx + 32, h1);
      into = sx + 85;
      last2 = "cave";
      continue;
    }
    if (under[i]) {
      const x1 = at3(0.4 + 0.2 * rnd());
      put(x1 + 53, h0);
      put(x1 + 85, h1);
      caves.push({ x0: into, x1, tall: tallOf(i), capL: hs[i - 1], capR: h1 });
      last2 = "cave";
      continue;
    }
    let shape;
    do
      shape = SHAPES[Math.floor(rnd() * SHAPES.length)];
    while (shape === last2);
    last2 = shape;
    if (shape === "ridge") {
      put(at3(0.3 + rnd() * 0.4), up + H2 * (0.1 + rnd() * 0.15) * hard);
    } else if (shape === "peaks") {
      const t2 = up + H2 * (0.08 + rnd() * 0.12) * hard;
      put(at3(0.25), t2);
      put(at3(0.5), down - H2 * 0.04);
      put(at3(0.75), t2 + H2 * (rnd() - 0.5) * 0.1);
    } else if (shape === "spire") {
      const m = 0.3 + rnd() * 0.4, half2 = Math.max(0.08, 45 / w);
      put(at3(m - half2), (up + down) / 2);
      put(at3(m), up + H2 * (0.2 + rnd() * 0.18) * hard);
      put(at3(m + half2), (up + down) / 2);
    } else if (shape === "mesa") {
      const t2 = up + H2 * (0.06 + rnd() * 0.1) * hard;
      put(at3(0.15), t2);
      put(at3(0.85), t2);
    } else if (shape === "canyon") {
      put(at3(0.2), h0);
      put(at3(0.35), lo);
      put(at3(0.65), lo);
      put(at3(0.8), h1);
    } else if (shape === "step") {
      put(at3(0.45), h0 + H2 * 0.02);
      put(at3(0.55), h1 + H2 * 0.02);
    } else {
      put(at3(0.33), (h0 + h1) / 2 + H2 * (rnd() - 0.5) * 0.12);
      put(at3(0.66), (h0 + h1) / 2 + H2 * (rnd() - 0.5) * 0.12);
    }
  }
  px.unshift(0);
  ph.unshift(ph[0] + H2 * 0.05);
  px.push(n);
  ph.push(ph[ph.length - 1] + H2 * 0.08);
  const waves = WAVES.map(([times, tall]) => ({ times: times * n / 700, tall: tall * H2 * 0.022 * (0.55 + 0.9 * rnd()), at: rnd() }));
  for (let i = 0, j = 0; i < n; i++) {
    while (j < px.length - 2 && i > px[j + 1]) j++;
    const f = (i - px[j]) / Math.max(1, px[j + 1] - px[j]), e = (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, f)))) / 2;
    let v = ph[j] + (ph[j + 1] - ph[j]) * e;
    for (const wv of waves) v += wv.tall * Math.sin(2 * Math.PI * (wv.times * (i / n) + wv.at));
    top[i] = v;
  }
  for (const [across, tall] of ROUGH) {
    const knots = Float32Array.from({ length: Math.ceil(n / across) + 2 }, () => rnd() * 2 - 1);
    for (let i = 0; i < n; i++) {
      const f = i / across, j = Math.floor(f), e = smooth(0, 1, f - j);
      top[i] += tall * (0.6 + 0.8 * Math.min(1, top[i] / (H2 * 0.5))) * (knots[j] + (knots[j + 1] - knots[j]) * e);
    }
  }
  for (let i = 0; i < n; i++) top[i] = Math.min(hi, Math.max(lo, top[i]));
  for (let p = 0; p < xs.length; p++) {
    const at3 = Math.round(xs[p]), floor = hs[p];
    for (let d = -(FLAT + EASE); d <= FLAT + EASE; d++) {
      const i = at3 + d;
      if (i >= 0 && i < n) top[i] = floor + (top[i] - floor) * smooth(0, 1, (Math.abs(d) - FLAT) / EASE);
    }
  }
  let roof, cap;
  const bumpy = (across, len) => {
    const kn = Float32Array.from({ length: Math.ceil(len / across) + 2 }, () => rnd() * 2 - 1);
    return (u) => {
      const f = u / across, j = Math.floor(f);
      return kn[j] + (kn[j + 1] - kn[j]) * smooth(0, 1, f - j);
    };
  };
  if (caves.length) {
    roof = new Float32Array(n + 1).fill(NaN);
    cap = new Float32Array(n + 1).fill(NaN);
    for (const c of caves) {
      const i0 = Math.ceil(c.x0), i1 = Math.min(n - 1, Math.floor(c.x1)), r = bumpy(18, i1 - i0), t2 = bumpy(34, i1 - i0), t22 = bumpy(12, i1 - i0);
      for (let i = i0; i <= i1; i++) {
        const u = i - i0, f = u / Math.max(1, i1 - i0), under2 = top[i] + c.tall + 3 * r(u);
        const end = Math.min(i - i0, i1 - i), wear = 12 * (1 - smooth(0, 1, end / 16)), lift = 7 * (1 - smooth(0, 1, end / 10));
        roof[i] = (under2 + lift) / k;
        cap[i] = (Math.max(under2 + 35, c.capL + (c.capR - c.capL) * smooth(0, 1, f) + H2 * 0.04 * Math.sin(Math.PI * f) + 6 * t2(u) * Math.sin(Math.PI * f) + 2 * t22(u)) - wear) / k;
      }
    }
  }
  const wrecks = [];
  for (let i = 1; i < xs.length - 1; i++) {
    if (rnd() > 0.35 + 0.4 * (i / count2)) continue;
    for (let tries = 0; tries < 12; tries++) {
      const x = Math.round(xs[i] + FLAT + EASE + 30 + rnd() * Math.max(1, xs[i + 1] - xs[i] - 2 * (FLAT + EASE + 30))), sl = (top[Math.min(n - 1, x + 3)] - top[Math.max(0, x - 3)]) / 6;
      if (Math.abs(sl) > 0.6 || caves.some((c) => x > c.x0 - 30 && x < c.x1 + 30)) continue;
      wrecks.push({ x: x / k, y: top[x] / k, a: Math.atan(sl) + (rnd() - 0.5) * 2.2, s: 0.8 + rnd() * 0.3, kind: rnd() < 0.6 ? 0 : 1 });
      break;
    }
  }
  for (let i = 0; i < n; i++) top[i] /= k;
  top[n] = top[n - 1];
  let peak = 0;
  for (let i = 0; i < n; i++) if (top[i] > peak) peak = top[i];
  const launch = { x: xs[0] / k, y: hs[0] / k + 32 / k, len: size / k, thick: 6 / k };
  const count22 = Math.max(40, Math.min(200 * Math.max(1, Math.round(n / 1600)), Math.round(n * hpx / 8800)));
  const stars2 = new Float32Array(count22 * 5);
  for (let i = 0; i < count22 * 5; i += 5) {
    const brightness = Math.pow(rnd(), 3), altitude = rnd();
    stars2[i] = rnd() * n;
    stars2[i + 1] = Math.pow(altitude, 1.18) * hpx * 0.82;
    stars2[i + 2] = 0.45 + brightness * 0.68;
    stars2[i + 3] = (0.24 + brightness * 0.55) * (1 - altitude * 0.32);
    stars2[i + 4] = rnd();
  }
  return { w: n / k, h: hpx / k, k, top, launch, peak, stars: stars2, course: xs.slice(1).map((x, i) => ({ x: x / k, y: hs[i + 1] / k })), roof, cap, caves: caves.map((c) => ({ x0: c.x0 / k, x1: c.x1 / k })), wrecks };
}
var ROCK = { roof: 0, cap: 0, sr: 0, sc: 0, x0: 0, x1: 0 };
function rockAt(l, x) {
  if (!l.roof || !l.cap) return null;
  const n = l.top.length - 1, f = x * l.k, i = Math.floor(f);
  if (i < 0 || i >= n) return null;
  const r0 = l.roof[i], r1 = l.roof[i + 1], c0 = l.cap[i], c1 = l.cap[i + 1];
  if (Number.isNaN(r0) || Number.isNaN(r1)) return null;
  const t2 = f - i;
  ROCK.roof = r0 + (r1 - r0) * t2;
  ROCK.cap = c0 + (c1 - c0) * t2;
  ROCK.sr = (r1 - r0) * l.k;
  ROCK.sc = (c1 - c0) * l.k;
  const c = l.caves?.find((c2) => x >= c2.x0 - 1 / l.k && x <= c2.x1 + 1 / l.k);
  ROCK.x0 = c ? Math.ceil(c.x0 * l.k) / l.k : -Infinity;
  ROCK.x1 = c ? Math.min(n - 1, Math.floor(c.x1 * l.k)) / l.k : Infinity;
  return ROCK;
}
function outOfRock(r, x, y, out2) {
  const lr = Math.hypot(r.sr, 1), lc = Math.hypot(r.sc, 1), down = (y - r.roof) / lr, up = (r.cap - y) / lc, left = x - r.x0, right = r.x1 - x;
  const d = Math.min(down, up, left, right);
  if (d === down) {
    out2.nx = r.sr / lr;
    out2.ny = -1 / lr;
  } else if (d === up) {
    out2.nx = -r.sc / lc;
    out2.ny = 1 / lc;
  } else if (d === left) {
    out2.nx = -1;
    out2.ny = 0;
  } else {
    out2.nx = 1;
    out2.ny = 0;
  }
  out2.d = d;
  return out2;
}
var IN = { d: 0, nx: 0, ny: 0 };
function surfaceAt(l, pad2, x, y, out2) {
  const sl = slopeAt(l, x), len = Math.hypot(sl, 1);
  out2.d = (y - heightAt(l, x)) / len;
  out2.nx = -sl / len;
  out2.ny = 1 / len;
  out2.pad = false;
  const r = rockAt(l, x);
  if (r) {
    const lr = Math.hypot(r.sr, 1), lc = Math.hypot(r.sc, 1);
    let d, nx, ny;
    if (y < r.roof) {
      d = (r.roof - y) / lr;
      nx = r.sr / lr;
      ny = -1 / lr;
    } else if (y > r.cap) {
      d = (y - r.cap) / lc;
      nx = -r.sc / lc;
      ny = 1 / lc;
    } else {
      const o = outOfRock(r, x, y, IN);
      d = -o.d;
      nx = o.nx;
      ny = o.ny;
    }
    if (d < out2.d) {
      out2.d = d;
      out2.nx = nx;
      out2.ny = ny;
    }
  }
  deckSurface(l.launch, x, y, out2);
  if (l.past) for (const p of l.past) deckSurface(p, x, y, out2);
  if (pad2 && !pad2.gone) deckSurface(pad2, x, y, out2);
  return out2;
}
function deckSurface(pad2, x, y, out2) {
  const dx = x - pad2.x, mid = pad2.y - pad2.thick / 2, ox = Math.abs(dx) - pad2.len / 2, oy = Math.abs(y - mid) - pad2.thick / 2, sx = dx >= 0 ? 1 : -1, sy = y >= mid ? 1 : -1;
  let d, nx = 0, ny = 0;
  if (ox > 0 && oy > 0) {
    d = Math.hypot(ox, oy);
    nx = sx * ox / d;
    ny = sy * oy / d;
  } else if (oy > ox) {
    d = oy;
    ny = sy;
  } else {
    d = ox;
    nx = sx;
  }
  if (d < out2.d) {
    out2.d = d;
    out2.nx = nx;
    out2.ny = ny;
    out2.pad = true;
  }
}
function strike(l, pad2, x, y, dx, dy, far, out2) {
  if (surfaceAt(l, pad2, x, y, out2).d <= 0) return 0;
  for (let t2 = 0.75, t0 = 0; t2 <= far; t0 = t2, t2 += 0.75) {
    if (surfaceAt(l, pad2, x + dx * t2, y + dy * t2, out2).d > 0) continue;
    let a = t0, b = t2;
    for (let i = 0; i < 8; i++) {
      const m = (a + b) / 2;
      if (surfaceAt(l, pad2, x + dx * m, y + dy * m, out2).d <= 0) b = m;
      else a = m;
    }
    surfaceAt(l, pad2, x + dx * b, y + dy * b, out2);
    return b;
  }
  return -1;
}
function wallsOf(l, pad2, gx, gy, x0, y0, cell, out2) {
  out2.fill(0);
  for (let i = 0; i < gx; i++) {
    const top = Math.min(gy, Math.max(0, Math.floor((Math.min(heightAt(l, x0 + i * cell), heightAt(l, x0 + (i + 1) * cell)) - y0) / cell)));
    for (let j = 0; j < top; j++) out2[j * gx + i] = 255;
  }
  if (l.roof) for (let i = 0; i < gx; i++) {
    const a = rockAt(l, x0 + i * cell), r0 = a?.roof, c0 = a?.cap, b = rockAt(l, x0 + (i + 1) * cell);
    if (r0 === void 0 || c0 === void 0 || !b) continue;
    const j0 = Math.max(0, Math.ceil((Math.max(r0, b.roof) - y0) / cell)), j1 = Math.min(gy, Math.floor((Math.min(c0, b.cap) - y0) / cell));
    for (let j = j0; j < j1; j++) out2[j * gx + i] = 255;
  }
  const fillDeck = (pad3) => {
    const i0 = Math.ceil((pad3.x - pad3.len / 2 - x0) / cell), i1 = Math.floor((pad3.x + pad3.len / 2 - x0) / cell) - 1, j0 = Math.ceil((pad3.y - pad3.thick - y0) / cell), j1 = Math.floor((pad3.y - y0) / cell) - 1;
    for (let j = Math.max(0, j0); j <= Math.min(gy - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(gx - 1, i1); i++) out2[j * gx + i] = 255;
  };
  fillDeck(l.launch);
  if (l.past) for (const p of l.past) fillDeck(p);
  if (pad2 && !pad2.gone) fillDeck(pad2);
  return out2;
}
function nightPad(seed2, i, count2) {
  if (i < 2) return false;
  let x = (seed2 ^ Math.imul(i + 1, 668265261)) >>> 0;
  x = Math.imul(x ^ x >>> 15, 739982445) >>> 0;
  x = Math.imul(x ^ x >>> 12, 695872825) >>> 0;
  return ((x ^ x >>> 15) >>> 0) / 4294967296 < 0.12 + 0.28 * (i / Math.max(1, count2 - 1));
}
function crater(l, x, y, r, deep) {
  let near = false;
  for (let m = x - 3; m <= x + 3 && !near; m += 0.25) near = Math.hypot(m - x, heightAt(l, m) - y) <= 3;
  if (!near) return false;
  const slope = (m) => heightAt(l, m + 0.5) - heightAt(l, m - 0.5);
  if (Math.abs(slope(x)) > 1.5) {
    const down = slope(x) > 0 ? -1 : 1;
    for (let go = 0; go < 3 * r && Math.abs(slope(x)) > 0.6; go += 0.25) x += down * 0.25;
    y = heightAt(l, x);
  }
  const k = l.k, n = l.top.length - 1, keep = (m) => Math.abs(m - l.launch.x) < l.launch.len / 2 + 4 || (l.past ?? []).some((p) => Math.abs(m - p.x) < p.len / 2 + 4) || (l.course ?? []).some((p) => Math.abs(m - p.x) < 70 / k);
  let changed = false;
  for (let i = Math.max(0, Math.floor((x - 1.4 * r) * k)); i <= Math.min(n, Math.ceil((x + 1.4 * r) * k)); i++) {
    const m = i / k, u = Math.abs(m - x) / r;
    if (keep(m)) continue;
    const dent = u < 1 ? -deep * (1 - u * u) ** 1.5 + deep * 0.25 * smooth(0.6, 1, u) : deep * 0.25 * (1 - smooth(1, 1.4, u));
    const level = 1 - smooth(deep, 2.5 * deep, Math.abs(l.top[i] - y));
    if (level <= 0) continue;
    l.top[i] = Math.max(0.5, l.top[i] + dent * level);
    changed = true;
  }
  return changed;
}

// src/game/vehicle.ts
function rings(d) {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [], out2 = [];
  const SKIP = { C: 4, S: 2, Q: 2, T: 0, A: 5 };
  let cur = [], x = 0, y = 0, cmd = "", i = 0;
  const num = () => Number(toks[i++]);
  while (i < toks.length) {
    const from = i;
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(), c = cmd.toUpperCase();
    if (c === "Z") {
      if (cur.length) out2.push({ pts: cur, closed: true });
      cur = [];
    } else if (c === "M") {
      if (cur.length) out2.push({ pts: cur, closed: false });
      x = (rel ? x : 0) + num();
      y = (rel ? y : 0) + num();
      cur = [[x, y]];
      cmd = rel ? "l" : "L";
    } else if (c === "H") {
      x = (rel ? x : 0) + num();
      cur.push([x, y]);
    } else if (c === "V") {
      y = (rel ? y : 0) + num();
      cur.push([x, y]);
    } else if (c === "L" || c in SKIP) {
      i += SKIP[c] ?? 0;
      x = (rel ? x : 0) + num();
      y = (rel ? y : 0) + num();
      cur.push([x, y]);
    }
    if (i === from) i++;
  }
  if (cur.length) out2.push({ pts: cur, closed: false });
  return out2;
}
function polyOf(pts) {
  const n = pts.length;
  if (n < 3) return null;
  let a = 0, cx = 0, cy = 0, j = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n], c = x0 * y1 - x1 * y0;
    a += c;
    cx += (x0 + x1) * c;
    cy += (y0 + y1) * c;
    j += c * (x0 * x0 + x0 * x1 + x1 * x1 + y0 * y0 + y0 * y1 + y1 * y1);
  }
  a /= 2;
  if (Math.abs(a) < 1e-6) return null;
  cx /= 6 * a;
  cy /= 6 * a;
  return { pts, area: Math.abs(a), cx, cy, iz: Math.max(0, Math.abs(j / 12) - Math.abs(a) * (cx * cx + cy * cy)) };
}
function rocketOf(shapes, frame2, spec) {
  const parts = shapes.map((list) => {
    const polys = [], each = [];
    for (const s of list) {
      const all = [];
      let closed = false;
      for (const r of rings(s.d)) {
        const pts = r.pts.map(([x, y]) => [(x - frame2.cx) * frame2.scale, (frame2.feet - y) * frame2.scale]);
        all.push(...pts);
        closed ||= r.closed;
        if (s.stroke && r.closed) {
          const p = polyOf(pts);
          if (p) polys.push(p);
        }
      }
      each.push({ pts: all, closed, stroke: !!s.stroke });
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, area = 0;
    for (const p of polys) {
      area += p.area;
      for (const [x, y] of p.pts) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
    const mid = (minX + maxX) / 2, half2 = (maxX - minX) / 2, legs = [];
    for (const side of [-1, 1]) {
      const mine2 = [], pts = [];
      each.forEach((e, i) => {
        if (!e.closed || !e.pts.length) return;
        const cx = e.pts.reduce((a, p) => a + p[0], 0) / e.pts.length;
        if ((cx - mid) * side > half2 * 0.25) {
          mine2.push(i);
          if (e.stroke) pts.push(...e.pts);
        }
      });
      if (!pts.length) continue;
      const top = pts.reduce((a, p) => p[1] > a[1] ? p : a), low = Math.min(...pts.map((p) => p[1])), feet = pts.filter((p) => p[1] < low + 0.35);
      legs.push({ side, shapes: mine2, top, foot: [feet.reduce((a, p) => a + p[0], 0) / feet.length, feet.reduce((a, p) => a + p[1], 0) / feet.length] });
    }
    return { polys, minX, maxX, minY, maxY, area, legs };
  });
  return { spec, frame: frame2, parts };
}
function flank(p, y, side) {
  let x = (p.minX + p.maxX) / 2;
  for (const q of p.polys) for (let i = 0; i < q.pts.length; i++) {
    const [x0, y0] = q.pts[i], [x1, y1] = q.pts[(i + 1) % q.pts.length];
    if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
    const at3 = x0 + (y - y0) / (y1 - y0) * (x1 - x0);
    if ((at3 - x) * side > 0) x = at3;
  }
  return x;
}
function mountOf(p, where, up = 0.1) {
  const mid = (p.minX + p.maxX) / 2, half2 = (p.maxX - p.minX) / 2;
  if (where === "base") {
    let best = null, low = Infinity;
    for (const q of p.polys) {
      if (Math.abs(q.cx - mid) > half2 * 0.25) continue;
      const y2 = Math.min(...q.pts.map((v) => v[1]));
      if (y2 < low) {
        low = y2;
        best = q;
      }
    }
    if (!best) return { x: mid, y: p.minY, w: half2 * 0.5 };
    const xs = best.pts.filter((v) => v[1] < low + 0.05).map((v) => v[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
    return { x: (x0 + x1) / 2, y: low, w: x1 - x0 || half2 * 0.5 };
  }
  const y = p.minY + (p.maxY - p.minY) * up, x = flank(p, y, where === "left" ? -1 : 1);
  return { x: mid + (x - mid) * 0.97, y, w: half2 * 0.16 };
}
function bodyOf(r, from, to = r.spec.stages.length) {
  const stages = r.spec.stages.slice(from, to), parts = stages.flatMap((s) => s.parts), st = stages[0];
  const polys = [], pts = [];
  let dry = 0, mx = 0, my = 0, side = 0, ax = 0, ay = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, core = 0;
  const lumps = [];
  for (const k of parts) {
    const p = r.parts[k], sp = r.spec.parts[k], per = sp.dry / Math.max(1e-6, p.area);
    for (const q of p.polys) {
      polys.push(q);
      lumps.push({ m: q.area * per, x: q.cx, y: q.cy, i: q.iz * per });
      side += q.area;
      ax += q.cx * q.area;
      ay += q.cy * q.area;
      for (const [x, y] of q.pts) {
        pts.push(x, y);
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
    const mid = (p.minX + p.maxX) / 2, half2 = (p.maxX - p.minX) / 2;
    for (const q of p.polys) if (Math.abs(q.cx - mid) <= half2 * 0.25) core = Math.max(core, Math.max(...q.pts.map((v) => v[0])) - Math.min(...q.pts.map((v) => v[0])));
    if (sp.ballast) lumps.push({ m: sp.ballast, x: mid, y: p.minY + 0.3, i: sp.ballast * (half2 * 2) ** 2 / 12 });
  }
  for (const l of lumps) {
    dry += l.m;
    mx += l.m * l.x;
    my += l.m * l.y;
  }
  const dx = mx / dry, dy = my / dry;
  let di = 0;
  for (const l of lumps) di += l.i + l.m * ((l.x - dx) ** 2 + (l.y - dy) ** 2);
  const tanks = stages.map((s, i) => {
    const p = r.parts[s.tank], big = p.polys.reduce((a, b) => b.area > a.area ? b : a, p.polys[0]);
    const xs = big.pts.map((v) => v[0]), ys = big.pts.map((v) => v[1]);
    return { stage: from + i, x: big.cx, y: big.cy, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  });
  const thrusters = st.thrusters.map((t2) => {
    const at3 = mountOf(r.parts[t2.part], t2.mount, t2.at), c = t2.cant * Math.PI / 180, out2 = t2.mount === "left" ? -1 : t2.mount === "right" ? 1 : 0;
    return { x: at3.x, y: at3.y, dx: out2 * Math.sin(c), dy: -Math.cos(c), thrust: t2.thrust, ve: t2.ve, gimbal: t2.gimbal * Math.PI / 180, spool: t2.spool, plume: t2.plume, width: t2.mouth ?? at3.w, roll: -out2, side: t2.role === "side", split: t2.role === "split" };
  });
  for (const T of thrusters) if (T.side) {
    const rx = T.x - dx, ry = T.y - dy, tz = rx * -T.dy - ry * -T.dx;
    T.roll = tz < 0 ? 1 : -1;
  }
  let gear = null;
  if (st.gear) {
    const low = r.parts[st.parts[st.parts.length - 1]], src = r.parts[st.gear.legs], sc = st.gear.scale, mid = (low.minX + low.maxX) / 2, y = low.minY + (low.maxY - low.minY) * 0.04;
    gear = { part: st.gear.legs, scale: sc, legs: src.legs.map((l) => ({ side: l.side, shapes: l.shapes, pivot: l.top, hinge: [mid + (flank(low, y, l.side) - mid) * 0.93, y], foot: [(l.foot[0] - l.top[0]) * sc, (l.foot[1] - l.top[1]) * sc], stow: l.side * STOW, knee: l.top, bend: 0 })) };
  }
  let fold = null;
  if (st.fold) {
    const at3 = st.parts[st.parts.length - 1], d = Math.PI / 180;
    fold = { part: at3, scale: 1, legs: r.parts[at3].legs.map((l) => {
      const fx = l.foot[0] - l.top[0], fy = l.foot[1] - l.top[1], out2 = Math.atan2(l.side * fx, -fy);
      return { side: l.side, shapes: l.shapes, pivot: l.top, hinge: l.top, foot: [fx, fy], stow: l.side * (5 * d - out2), knee: [l.top[0] + fx / 2, l.top[1] + fy / 2], bend: l.side * (165 * d) };
    }) };
  }
  return {
    stage: from,
    parts,
    polys,
    hull: Float64Array.from(pts),
    dry,
    dx,
    dy,
    di,
    tanks,
    thrusters,
    gear,
    fold,
    minX,
    maxX,
    minY,
    maxY,
    length: maxY - minY,
    core: core || maxX - minX,
    side,
    front: Math.PI * ((core || maxX - minX) / 2) ** 2,
    cpx: ax / side,
    cpy: ay / side,
    cd: st.cd,
    sas: st.sas
  };
}
function massOf(b, props, out2) {
  let m = b.dry, mx = b.dry * b.dx, my = b.dry * b.dy;
  for (const t2 of b.tanks) {
    const p = props[t2.stage];
    m += p;
    mx += p * t2.x;
    my += p * t2.y;
  }
  const cx = mx / m, cy = my / m;
  let i = b.di + b.dry * ((b.dx - cx) ** 2 + (b.dy - cy) ** 2);
  for (const t2 of b.tanks) {
    const p = props[t2.stage];
    i += p * (t2.w * t2.w + t2.h * t2.h) / 12 + p * ((t2.x - cx) ** 2 + (t2.y - cy) ** 2);
  }
  out2.m = m;
  out2.cx = cx;
  out2.cy = cy;
  out2.i = i;
  return out2;
}
var STOW = 160 * Math.PI / 180;
var legTurn = (l, out2) => l.stow * (1 - out2);
function footOf(l, out2, to) {
  const a = legTurn(l, out2), c = Math.cos(a), s = Math.sin(a);
  to[0] = l.hinge[0] + l.foot[0] * c - l.foot[1] * s;
  to[1] = l.hinge[1] + l.foot[0] * s + l.foot[1] * c;
  return to;
}
var LANDER_SPEC = {
  parts: [{ dry: 500 }, { dry: 3600, ballast: 2e3 }, { dry: 26e3 }, { dry: 32e3 }],
  // nose, capsule, tank, engine
  stages: [
    {
      name: "Booster",
      parts: [2, 3],
      prop: 32e3,
      tank: 2,
      fold: true,
      sas: 1.6,
      cd: { nose: 0.4, tail: 0.9, side: 1.1 },
      thrusters: [{ part: 3, mount: "base", role: "main", cant: 0, thrust: 142e4, ve: 2600, gimbal: 11, spool: 0.7, plume: "main" }]
    },
    {
      name: "Capsule",
      parts: [0, 1],
      prop: 3900,
      tank: 1,
      gear: { legs: 3, scale: 0.36 },
      sas: 2.6,
      cd: { nose: 0.45, tail: 1.3, side: 1.15 },
      thrusters: [
        { part: 1, mount: "base", role: "main", cant: 0, thrust: 15e4, ve: 1800, gimbal: 0, spool: 0.1, mouth: 1.5, plume: "vac" },
        { part: 1, mount: "left", at: 0.8, role: "side", cant: 70, thrust: 3e4, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.5, plume: "jet" },
        { part: 1, mount: "right", at: 0.8, role: "side", cant: 70, thrust: 3e4, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.5, plume: "jet" }
      ]
    }
  ]
};
var APOLLO_SPEC = {
  parts: [{ dry: 1500 }, { dry: 1300, ballast: 500 }],
  // ascent stage, descent stage
  stages: [
    {
      name: "Apollo LM",
      parts: [0, 1],
      prop: 1700,
      tank: 1,
      sas: 2,
      cd: { nose: 0.8, tail: 1.2, side: 1.2 },
      thrusters: [
        { part: 1, mount: "base", role: "main", cant: 0, thrust: 9e4, ve: 2e3, gimbal: 6, spool: 0.4, mouth: 1.6, plume: "vac" },
        { part: 0, mount: "left", at: 0.33, role: "side", cant: 70, thrust: 7500, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.4, plume: "jet" },
        { part: 0, mount: "right", at: 0.33, role: "side", cant: 70, thrust: 7500, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.4, plume: "jet" }
      ]
    }
  ]
};
var MERCURY_SPEC = {
  parts: [{ dry: 300 }, { dry: 1100, ballast: 600 }],
  // nose, cone
  stages: [
    {
      name: "Mercury",
      parts: [0, 1],
      prop: 490,
      tank: 1,
      sas: 0,
      cd: { nose: 0.45, tail: 1.3, side: 1.15 },
      thrusters: [
        { part: 1, mount: "base", role: "main", cant: 0, thrust: 39e3, ve: 1800, gimbal: 0, spool: 0.1, mouth: 1.1, plume: "vac" },
        { part: 0, mount: "left", at: 0.6, role: "side", cant: 70, thrust: 7e3, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: "jet" },
        { part: 0, mount: "right", at: 0.6, role: "side", cant: 70, thrust: 7e3, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: "jet" }
      ]
    }
  ]
};
var BEDSTEAD_SPEC = {
  parts: [{ dry: 3e3 }],
  stages: [
    {
      name: "Flying Bedstead",
      parts: [0],
      prop: 700,
      tank: 0,
      sas: 0,
      cd: { nose: 1, tail: 1.2, side: 1.3 },
      thrusters: [
        { part: 0, mount: "base", role: "main", cant: 0, thrust: 47e3, ve: 6e3, gimbal: 0, spool: 2.25, mouth: 1.4, plume: "vac" },
        { part: 0, mount: "left", at: 0.19, role: "side", cant: 20, thrust: 5700, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: "jet" },
        { part: 0, mount: "right", at: 0.19, role: "side", cant: 20, thrust: 5700, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: "jet" }
      ]
    }
  ]
};
var LUNA_SPEC = {
  parts: [{ dry: 1600 }, { dry: 1400 }],
  // return rocket and capsule, landing base
  stages: [
    {
      name: "Luna 16",
      parts: [0, 1],
      prop: 1750,
      tank: 0,
      sas: 2.2,
      cd: { nose: 0.6, tail: 1.2, side: 1.2 },
      thrusters: [
        { part: 1, mount: "base", role: "main", cant: 0, thrust: 67e3, ve: 2e3, gimbal: 0, spool: 0.22, mouth: 1.2, plume: "vac" },
        { part: 1, mount: "left", at: 0.6, role: "side", cant: 20, thrust: 9e3, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: "jet" },
        { part: 1, mount: "right", at: 0.6, role: "side", cant: 20, thrust: 9e3, ve: 1800, gimbal: 0, spool: 0.05, mouth: 0.35, plume: "jet" }
      ]
    }
  ]
};
var SURVEYOR_SPEC = {
  parts: [{ dry: 300 }, { dry: 900 }],
  // mast, panel and dish; frame
  stages: [
    {
      name: "Surveyor",
      parts: [0, 1],
      prop: 400,
      tank: 1,
      sas: 2.2,
      cd: { nose: 0.8, tail: 1.2, side: 1.2 },
      thrusters: [
        { part: 1, mount: "base", role: "main", cant: 0, thrust: 8500, ve: 2e3, gimbal: 0, spool: 0.22, mouth: 1.2, plume: "vac" },
        { part: 1, mount: "left", at: 0.08, role: "split", cant: 0, thrust: 6300, ve: 2e3, gimbal: 0, spool: 0.22, mouth: 0.8, plume: "jet" },
        { part: 1, mount: "right", at: 0.08, role: "split", cant: 0, thrust: 6300, ve: 2e3, gimbal: 0, spool: 0.22, mouth: 0.8, plume: "jet" }
      ]
    }
  ]
};
var BOOSTER_SPEC = {
  parts: [{ dry: 900 }, { dry: 4300 }, { dry: 1800, ballast: 1e3 }],
  // top, tank, engine
  stages: [
    {
      name: "Booster",
      parts: [0, 1, 2],
      prop: 5e3,
      tank: 1,
      sas: 0.4,
      cd: { nose: 0.4, tail: 0.9, side: 1.1 },
      thrusters: [{ part: 2, mount: "base", role: "main", cant: 0, thrust: 178e3, ve: 2200, gimbal: 12, spool: 0.35, mouth: 1.6, plume: "vac" }]
    }
  ]
};

// src/game/flight.ts
var wrap = (a) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
var KINDS = ["booster", "capsule", "apollo", "mercury", "bedstead", "luna", "surveyor"];
var K = 90 / 44;
var G = 11.5;
var RHO = 1.2;
var FLY = { g: 17, thrust: 1.2, turn: 0.8, size: 0.7, wind: 1.4, hold: 1, vane: 1 };
var WIND = { now: 0 };
function windAt(l, x, y) {
  let rim = -Infinity;
  for (let d = -12; d <= 12; d += 4) rim = Math.max(rim, heightAt(l, x + d));
  return WIND.now * FLY.wind * smooth(rim - 2, rim + 6, y);
}
var SAFE = { vn: 9, vt: 8, tilt: 12 * Math.PI / 180, spin: 0.4 };
var LIMITS = { mercury: { vn: 5 }, surveyor: { vn: 3 }, luna: { tilt: 6 * Math.PI / 180 } };
var BRACED = { style: "brace", w: 0.7, pad: 1.1 };
var LOOKS = { mercury: { style: "knee", w: 0.45, pad: 0.9 }, bedstead: { style: "plain", w: 0.5, pad: 1.2 }, luna: { style: "brace", w: 0.6, pad: 1.4 }, surveyor: { style: "brace", w: 1, pad: 1.9 } };
var HARD = { vn: 2, vt: 2.5 };
var STEEP = 30 * Math.PI / 180;
var SQUARE = 20 * Math.PI / 180;
var REFUEL = 2.5;
var LAIN = 1.5;
var STRANDED = 2;
var LID = 8;
var CLAMP = 1;
var FOLD = 3;
var DEPLOY = 2.5;
var RAISE = 25;
var LOWER = 80;
var SWING = 0.12;
var HOLD = 4;
var BOUNCE = 0.1;
var GRIP = 0.7;
var SPRING = 85;
var DAMPING = 10;
var MAX_TRAVEL = 0.8;
var sag = () => FLY.g / SPRING;
function touchPoints(body, legs) {
  const p = [];
  for (const l of legs) p.push(l.foot[0], l.foot[1]);
  for (const l of legs) for (let u = 0.25; u < 1; u += 0.25) p.push(l.hinge[0] + (l.foot[0] - l.hinge[0]) * u, l.hinge[1] + (l.foot[1] - l.hinge[1]) * u);
  for (const q of body.polys) for (let i = 0; i < q.pts.length; i++) {
    const [x0, y0] = q.pts[i], [x1, y1] = q.pts[(i + 1) % q.pts.length], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5));
    for (let j = 0; j < n; j++) p.push(x0 + (x1 - x0) * j / n, y0 + (y1 - y0) * j / n);
  }
  return Float64Array.from(p);
}
function craftOf(kind2, drawing, body, legs, tank, pad2) {
  return { kind: kind2, drawing, body, legs, tank, pts: touchPoints(body, legs), gimbal: body.thrusters.reduce((g, T) => T.side ? g : Math.max(g, T.gimbal), 0), pad: pad2, safe: { ...SAFE, ...LIMITS[kind2] }, look: ((L) => ({ ...L, w: L.w * FLY.size, pad: L.pad * FLY.size }))(LOOKS[kind2] ?? BRACED) };
}
var legAngle = (l, out2) => Math.PI / 2 - l.side * (Math.PI / 2 + l.down) * smooth(0, 1, out2);
function lander(kind2, d, spec, L, pad2) {
  const body = bodyOf(rocketOf(d.shapes, d, spec), 0), tank = spec.stages[0].prop;
  const inM = ([x, y], side) => [side * (d.cx - x) * d.scale, (d.feet - y) * d.scale];
  const [hx, hy] = L.hinge, [fx, fy] = L.foot, bend = L.knee ? Math.abs((fx - hx) * (L.knee[1] - hy) - (fy - hy) * (L.knee[0] - hx)) / Math.hypot(fx - hx, fy - hy) * d.scale : 0.22;
  const legs = [-1, 1].map((side) => ({ side, hinge: inM(L.hinge, side), foot: inM(L.foot, side), len: 0, down: 0, strut: inM(L.strut, side), bend }));
  return craftOf(kind2, d, body, legs, tank, pad2);
}
var at = (d, f) => ({ ...d, scale: d.scale * f });
var MAKE = {
  capsule: (f) => {
    const c = at(CAPSULE, f), body = bodyOf(rocketOf(c.shapes, c, LANDER_SPEC), 1);
    const legs = body.gear.legs.map((l) => ({ side: l.side, hinge: l.hinge, foot: footOf(l, 1, [0, 0]), len: 0, down: 0, strut: [l.hinge[0] * 0.8, l.hinge[1] + 1.6 * f], bend: 0.22 * f }));
    return craftOf("capsule", c, body, legs, LANDER_SPEC.stages[1].prop, 40);
  },
  apollo: (f) => lander("apollo", at(APOLLO, f), APOLLO_SPEC, APOLLO_LEG, 58),
  mercury: (f) => lander("mercury", at(MERCURY, f), MERCURY_SPEC, MERCURY_LEG, 40),
  bedstead: (f) => lander("bedstead", at(BEDSTEAD, f), BEDSTEAD_SPEC, BEDSTEAD_LEG, 58),
  luna: (f) => lander("luna", at(LUNA, f), LUNA_SPEC, LUNA_LEG, 64),
  surveyor: (f) => lander("surveyor", at(SURVEYOR, f), SURVEYOR_SPEC, SURVEYOR_LEG, 60),
  booster: (f) => {
    const b = at(BOOSTER, f), body = bodyOf(rocketOf(b.shapes, b, BOOSTER_SPEC), 0), L = BOOSTER_LEG;
    const inM = ([x, y], side) => [side * x * b.scale, (b.feet - y) * b.scale];
    const legs = [-1, 1].map((side) => {
      const l = { side, hinge: inM(L.hinge, side), foot: [0, 0], len: Math.hypot(L.out, L.down) * b.scale, down: Math.atan2(L.down, L.out), strut: inM(L.strut, side), bend: 0 };
      const a = legAngle(l, 1);
      l.foot = [l.hinge[0] + Math.cos(a) * l.len, l.hinge[1] + Math.sin(a) * l.len];
      return l;
    });
    return craftOf("booster", b, body, legs, BOOSTER_SPEC.stages[0].prop, 64);
  }
};
var CRAFTS = Object.fromEntries(KINDS.map((k) => [k, MAKE[k](FLY.size)]));
var fuelOf = (s) => s.props[s.craft.body.stage] / s.craft.tank;
var worldX = (s, bx, by) => s.x + (bx - s.mass.cx) * Math.cos(s.a) + (by - s.mass.cy) * Math.sin(s.a);
var worldY = (s, bx, by) => s.y - (bx - s.mass.cx) * Math.sin(s.a) + (by - s.mass.cy) * Math.cos(s.a);
function exhaust(s, T) {
  if (!T.gimbal || T.side) return [T.dx, T.dy];
  const c = Math.cos(s.swing), n = Math.sin(s.swing);
  return [T.dx * c - T.dy * n, T.dx * n + T.dy * c];
}
var kneeIndex = (leg) => (2 + leg * 3 + 1) * 2;
function setTravel(s, i, travel) {
  const l = s.craft.legs[i], [hx, hy] = l.hinge, pt = s.points, N = s.craft.legs.length;
  if (s.craft.kind === "booster") {
    const a = legAngle(l, s.legs), fx2 = hx + Math.cos(a) * l.len, fy2 = hy + Math.sin(a) * l.len + travel;
    pt[i * 2] = fx2;
    pt[i * 2 + 1] = fy2;
    for (let k2 = 0; k2 < 3; k2++) {
      const u = (k2 + 1) / 4, j = (N + i * 3 + k2) * 2;
      pt[j] = hx + (fx2 - hx) * u;
      pt[j + 1] = hy + (fy2 - hy) * u;
    }
    return;
  }
  const [fx, fy] = l.foot;
  if (pt[i * 2 + 1] === fy + travel) return;
  const dx = fx - hx, dy = fy + travel - hy, span = Math.hypot(dx, dy);
  const linkLengthSq = (dx * dx + (fy - hy) ** 2) / 4 + l.bend ** 2;
  const offset = Math.sqrt(linkLengthSq - span * span / 4);
  const kx = hx + dx / 2 - l.side * dy / span * offset;
  const ky = hy + dy / 2 + l.side * dx / span * offset;
  const k = kneeIndex(i);
  pt[i * 2 + 1] = fy + travel;
  pt[k - 2] = (hx + kx) / 2;
  pt[k - 1] = (hy + ky) / 2;
  pt[k] = kx;
  pt[k + 1] = ky;
  pt[k + 2] = (kx + fx) / 2;
  pt[k + 3] = (ky + fy + travel) / 2;
}
var SEEN = { d: 0, nx: 0, ny: 1, pad: false };
function legsFor(s, l, pad2, dt) {
  if (s.craft.kind !== "booster") return;
  const alt = surfaceAt(l, pad2, worldX(s, 0, 0), worldY(s, 0, 0), SEEN).d;
  if (s.on) s.down = true;
  else if (s.down && alt > RAISE && s.vy > 1) s.down = false;
  else if (!s.down && alt < LOWER && s.vy < -0.5) {
    s.down = true;
    s.ev.push("gear");
  }
  const was = s.legs;
  s.legs = clamp(s.legs + (s.down ? dt / DEPLOY : -dt / FOLD), 0, 1);
  if (s.legs !== was) for (let i = 0; i < s.craft.legs.length; i++) setTravel(s, i, 0);
}
function stand(s, x, y, a) {
  const f = s.craft.legs, fmx = (f[0].foot[0] + f[1].foot[0]) / 2, fmy = f[0].foot[1];
  const dx = s.mass.cx - fmx, dy = s.mass.cy - (fmy + sag()), c = Math.cos(a), n = Math.sin(a);
  s.a = a;
  s.x = x + dx * c + dy * n;
  s.y = y - dx * n + dy * c;
  s.legs = 1;
  s.down = true;
  for (let i = 0; i < f.length; i++) setTravel(s, i, sag());
  s.vx = s.vy = s.w = 0;
  s.thr = 0;
  s.lvl.fill(0);
  s.swing = 0;
  s.lain = 0;
  s.stuck = 0;
  s.held = 0;
}
function shipAt(l, kind2, fuel = 1, x = l.launch.x, on2 = l.launch) {
  const craft = CRAFTS[kind2], props = craft.body.stage === 0 ? [craft.tank * fuel] : [0, craft.tank * fuel];
  const s = { craft, points: craft.pts.slice(), x: 0, y: 0, vx: 0, vy: 0, a: 0, w: 0, mass: massOf(craft.body, props, { m: 0, cx: 0, cy: 0, i: 0 }), props, thr: 0, steer: 0, lvl: new Float32Array(craft.body.thrusters.length), swing: 0, on: "launch", legs: 1, down: true, dead: false, lain: 0, stuck: 0, ev: [], hit: null, came: 0, held: 0 };
  stand(s, x, on2.y, 0);
  return s;
}
var blowUpOn = (s) => blowUp(s, s.x, s.y);
function blowUp(s, x, y, side = 0) {
  s.dead = true;
  s.on = null;
  s.hit = { x, y, side };
  s.thr = 0;
  s.lvl.fill(0);
  s.ev.push("crash");
}
function approach(s, p) {
  const SAFE2 = s.craft.safe, legs = s.craft.legs;
  if (s.dead || s.on) return -1;
  const fx = worldX(s, (legs[0].foot[0] + legs[1].foot[0]) / 2, legs[0].foot[1]), fy = worldY(s, 0, legs[0].foot[1]);
  const up = fy - p.y, off = Math.abs(fx - p.x);
  if (up < -1 || up > 60 || off > p.len / 2 + 30) return -1;
  if (Math.abs(s.a) > SAFE2.tilt || Math.abs(s.w) > SAFE2.spin || off >= p.len / 2) return 0;
  const m = s.mass, c = Math.cos(s.a), n = Math.sin(s.a);
  for (const l of legs) {
    const bx = l.foot[0] - m.cx, by = l.foot[1] - m.cy, rx = bx * c + by * n, ry = -bx * n + by * c;
    const vx = s.vx + s.w * ry, vy = s.vy - s.w * rx;
    if (-vy > SAFE2.vn || Math.abs(vx) > SAFE2.vt) return 0;
  }
  return 1;
}
function step(s, l, pad2, dt) {
  if (s.dead) return;
  const C = s.craft, b = C.body, st = b.stage, fuel = s.props[st], FMY = C.legs[0].foot[1], FEET_N = C.legs.length;
  const m0 = massOf(b, s.props, s.mass), cx0 = m0.cx, cy0 = m0.cy;
  const c = Math.cos(s.a), n = Math.sin(s.a);
  const most2 = C.gimbal;
  if (most2 > 0) s.swing += (clamp(Math.abs(s.steer) < 0.05 ? -HOLD * FLY.hold * s.w : s.steer, -1, 1) * most2 - s.swing) * (1 - Math.exp(-dt / SWING));
  let mx = 0, mt = 0;
  for (const T of b.thrusters) if (!T.side) {
    mx += T.x * T.thrust;
    mt += T.thrust;
  }
  mx = mt > 0 ? mx / mt : cx0;
  let fx = 0, fy = 0, tz = 0, burn = 0;
  for (let k = 0; k < b.thrusters.length; k++) {
    const T = b.thrusters[k], want = fuel <= 0 ? 0 : T.side ? clamp(s.steer * T.roll, 0, 1) : T.split ? clamp(s.thr, 0, 1) * (1 - 0.85 * clamp(-s.steer * T.roll, 0, 1)) : clamp(s.thr, 0, 1);
    s.lvl[k] += (want - s.lvl[k]) * (1 - Math.exp(-dt / T.spool));
    const u = s.lvl[k];
    if (u < 2e-3) continue;
    const [ex, ey] = exhaust(s, T), F = T.thrust * u * (T.side ? FLY.turn : FLY.thrust), bx = -ex * F, by = -ey * F, rx = T.side ? T.x - cx0 : T.x - mx, ry = T.y - cy0;
    fx += bx;
    fy += by;
    tz += rx * by - ry * bx;
    burn += F / T.ve;
  }
  if (s.on) {
    s.props[st] = Math.max(0, fuel - burn * dt);
    if ((s.on === "pad" || s.on === "launch") && s.lvl[0] < 0.02) s.props[st] = Math.min(C.tank, s.props[st] + C.tank / REFUEL * dt);
    const lift = (-fx * n + fy * c) / (m0.m * FLY.g);
    const travel = sag() * clamp(1 - lift, 0, 1);
    const unload = s.points[1] - FMY - travel;
    s.x += unload * n;
    s.y += unload * c;
    for (let i = 0; i < FEET_N; i++) setTravel(s, i, travel);
    if (s.on === "launch") s.held = lift > 1.02 ? s.held + dt : 0;
    if (lift > 1.02 && (s.on !== "launch" || s.held >= CLAMP)) {
      s.on = null;
      s.stuck = 0;
      s.came = 0;
      s.held = 0;
      s.ev.push("liftoff");
    } else {
      moved(s, cx0, cy0);
      if (s.on === "hill" && s.props[st] <= 0) {
        s.stuck += dt;
        if (s.stuck > STRANDED) blowUp(s, s.x, s.y);
      }
      return;
    }
  }
  const air = (vx) => {
    const speed = Math.hypot(vx, s.vy);
    if (speed <= 0.1) return [0, 0, 0];
    const vax = vx * n + s.vy * c, vlat = vx * c - s.vy * n, k = 0.5 * RHO * speed;
    const ay2 = -k * vax * b.front * (vax > 0 ? b.cd.nose : b.cd.tail), ax2 = -k * vlat * b.side * b.cd.side;
    return [ax2, ay2, FLY.vane * ((b.cpx - cx0) * ay2 - (b.cpy - cy0) * ax2) + k * b.side * b.length * b.length * 0.06 * s.w];
  };
  const wind = windAt(l, s.x, s.y), [ax, ay, turn] = air(s.vx - wind);
  fx += ax;
  fy += ay;
  tz += wind ? air(s.vx)[2] : turn;
  let wd = -tz / m0.i;
  if (Math.abs(s.steer) < 0.05) wd -= b.sas * FLY.hold * s.w;
  s.vx += (fx * c + fy * n) / m0.m * dt;
  s.vy += ((-fx * n + fy * c) / m0.m - FLY.g) * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.w += wd * dt;
  s.a = wrap(s.a + s.w * dt);
  if (burn > 0) {
    s.props[st] = Math.max(0, fuel - burn * dt);
    moved(s, cx0, cy0);
  }
  legsFor(s, l, pad2, dt);
  if (s.y > l.h + LID) {
    s.y = l.h + LID;
    if (s.vy > 0) s.vy = 0;
  }
  if (sides(s, l)) return;
  meet(s, l, pad2, dt);
}
function moved(s, cx0, cy0) {
  massOf(s.craft.body, s.props, s.mass);
  const bx = s.mass.cx - cx0, by = s.mass.cy - cy0;
  s.x += bx * Math.cos(s.a) + by * Math.sin(s.a);
  s.y += -bx * Math.sin(s.a) + by * Math.cos(s.a);
}
function sides(s, l) {
  const m = s.mass, c = Math.cos(s.a), n = Math.sin(s.a);
  for (let i = 0; i < s.points.length; i += 2) {
    const rx = (s.points[i] - m.cx) * c + (s.points[i + 1] - m.cy) * n, ry = -(s.points[i] - m.cx) * n + (s.points[i + 1] - m.cy) * c, px = s.x + rx;
    if (px >= 0 && px <= l.w) continue;
    blowUp(s, px < 0 ? 0 : l.w, s.y + ry, px < 0 ? -1 : 1);
    return true;
  }
  return false;
}
var OUT = { d: 0, nx: 0, ny: 0 };
var HIT = { depth: 0, nx: 0, ny: 1, what: 0, rx: 0, ry: 0, px: 0, py: 0, deck: null };
function probe(s, l, pad2, i, c, n, pts = s.points) {
  const m = s.mass, rx = (pts[i] - m.cx) * c + (pts[i + 1] - m.cy) * n, ry = -(pts[i] - m.cx) * n + (pts[i + 1] - m.cy) * c, px = s.x + rx, py = s.y + ry;
  let depth = 0, nx = 0, ny = 1, what = 0, hit = null;
  const under = heightAt(l, px) - py;
  if (under > 0) {
    const sl = slopeAt(l, px), len = Math.hypot(sl, 1);
    nx = -sl / len;
    ny = 1 / len;
    depth = under * ny;
  }
  const r = rockAt(l, px);
  if (r && py > r.roof && py < r.cap) {
    const o = outOfRock(r, px, py, OUT);
    if (o.d > depth) {
      what = 4;
      depth = o.d;
      nx = o.nx;
      ny = o.ny;
    }
  }
  const past = l.past;
  for (let slot = 0, n2 = 2 + (past ? past.length : 0); slot < n2; slot++) {
    const deck = slot === 0 ? l.launch : slot === 1 ? pad2 : past[slot - 2];
    if (!deck) continue;
    const dx = px - deck.x, h = deck.len / 2;
    if (Math.abs(dx) >= h || py >= deck.y || py <= deck.y - deck.thick) continue;
    const up = deck.y - py, down = py - (deck.y - deck.thick), left = dx + h, right = h - dx;
    const least = Math.min(up, down, left, right);
    if (least <= depth) continue;
    depth = least;
    what = least === up ? slot === 1 ? 1 : 3 : 2;
    hit = deck;
    nx = least === left ? -1 : least === right ? 1 : 0;
    ny = least === up ? 1 : least === down ? -1 : 0;
  }
  HIT.depth = depth;
  HIT.nx = nx;
  HIT.ny = ny;
  HIT.what = what;
  HIT.rx = rx;
  HIT.ry = ry;
  HIT.px = px;
  HIT.py = py;
  HIT.deck = hit;
  return depth > 0;
}
function meet(s, l, pad2, dt) {
  const SAFE2 = s.craft.safe;
  const m = s.mass, c = Math.cos(s.a), n = Math.sin(s.a), PTS = s.craft.pts, FEET_N = s.craft.legs.length, FMY = s.craft.legs[0].foot[1];
  let touched = false, footOnHill = false, other = false;
  let deck = null;
  let supported = 0, dvx = 0, dvy = 0, dw = 0;
  for (let i = 0; i < FEET_N && s.legs >= 1; i++) {
    let travel = 0;
    if (probe(s, l, pad2, i * 2, c, n, PTS)) {
      const { depth, nx, ny, what, rx, ry } = HIT;
      const alignment = nx * n + ny * c;
      if (ny > 0 && alignment > 0.55) {
        const vx = s.vx + s.w * ry, vy = s.vy - s.w * rx;
        const vn = vx * nx + vy * ny, vt = vx * ny - vy * nx;
        const lim = what === 4 ? HARD : SAFE2, cn = s.vx * nx + s.vy * ny, ct = s.vx * ny - s.vy * nx;
        if (-cn > lim.vn || Math.abs(ct) > lim.vt) {
          blowUp(s, HIT.px, HIT.py);
          return;
        }
        travel = Math.min(MAX_TRAVEL, depth / alignment);
        const impulse = 0.5 * m.m * Math.max(0, SPRING * travel - DAMPING * vn) * dt;
        const grip = clamp(-vt * m.m / 2, -GRIP * impulse, GRIP * impulse);
        const jx = nx * impulse + ny * grip, jy = ny * impulse - nx * grip;
        dvx += jx / m.m;
        dvy += jy / m.m;
        dw += (ry * jx - rx * jy) / m.i;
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
    if (!probe(s, l, pad2, i, c, n) || HIT.depth < 1e-7) continue;
    touched = true;
    const foot = i < FEET_N * 2 && s.legs >= 1, pvx = s.vx + s.w * HIT.ry, pvy = s.vy - s.w * HIT.rx;
    const feet = foot && HIT.what !== 2 && HIT.what !== 4, ux = feet ? s.vx : pvx, uy = feet ? s.vy : pvy;
    const vn = ux * HIT.nx + uy * HIT.ny, vt = ux * HIT.ny - uy * HIT.nx;
    const lim = feet ? SAFE2 : HARD;
    if (-vn > lim.vn || Math.abs(vt) > lim.vt) {
      blowUp(s, HIT.px, HIT.py);
      return;
    }
    if (!foot || HIT.what === 2 || HIT.what === 4) other = true;
  }
  s.vx += dvx;
  s.vy += dvy;
  s.w += dw;
  if (supported) s.w *= Math.exp(-(footOnHill ? 24 : 4) * dt);
  if (!touched) {
    s.lain = 0;
    s.came = 0;
    return;
  }
  const f0x = worldX(s, s.points[0], s.points[1]), f1x = worldX(s, s.points[2], s.points[3]);
  const meanTravel = (s.points[1] + s.points[3]) / 2 - FMY;
  const settled = Math.abs(meanTravel - sag()) < 0.04 && supported === FEET_N && Math.hypot(s.vx, s.vy) < 0.22 && Math.abs(s.w) < 0.045;
  if (settled && deck && !footOnHill && !other && Math.abs(f0x - deck.x) < deck.len / 2 && Math.abs(f1x - deck.x) < deck.len / 2 && Math.abs(s.a) < SAFE2.tilt && Math.abs(s.w) < SAFE2.spin) {
    stand(s, (f0x + f1x) / 2, deck.y, 0);
    s.on = deck === pad2 ? "pad" : "launch";
    s.ev.push("touchdown");
    return;
  }
  if (settled && footOnHill && !deck && !other) {
    const g0 = heightAt(l, f0x), g1 = heightAt(l, f1x), span = f1x - f0x, lean = -Math.atan2(g1 - g0, span);
    if (span > 0 && Math.abs(lean) < STEEP && Math.abs(wrap(s.a - lean)) < SQUARE && Math.abs(s.w) < 0.8) {
      stand(s, f0x + span / 2, (g0 + g1) / 2, lean);
      s.on = "hill";
      s.ev.push("touchdown");
      return;
    }
  }
  for (let i = 0; i < PTS.length; i += 2) {
    if (!probe(s, l, pad2, i, c, n) || HIT.depth < 1e-7) continue;
    const { nx, ny, rx, ry } = HIT, pvx = s.vx + s.w * ry, pvy = s.vy - s.w * rx, vn = pvx * nx + pvy * ny, vt = pvx * ny - pvy * nx;
    if (vn < 0) {
      const rn = rx * ny - ry * nx, j = -(1 + BOUNCE) * vn / (1 / m.m + rn * rn / m.i);
      s.vx += j * nx / m.m;
      s.vy += j * ny / m.m;
      s.w -= rn * j / m.i;
      const tx = ny, ty = -nx, rt = rx * ty - ry * tx, jt = clamp(-vt / (1 / m.m + rt * rt / m.i), -GRIP * j, GRIP * j);
      s.vx += jt * tx / m.m;
      s.vy += jt * ty / m.m;
      s.w -= rt * jt / m.i;
    }
    s.x += nx * HIT.depth;
    s.y += ny * HIT.depth;
  }
  if (Math.hypot(s.vx, s.vy) < 1.5 && Math.abs(s.w) < 0.05) {
    s.lain += dt;
    if (s.lain > LAIN) blowUp(s, s.x, s.y);
  } else s.lain = 0;
}

// src/game/heatWake.ts
var SHIMMER = { enabled: true, strength: 24, length: 200, width: 200, speed: 114, flutter: 100 };
var HeatWake = class {
  constructor(layer) {
    this.layer = layer;
    layer.hidden = false;
    const keep = document.createElement("i");
    keep.style.cssText = "width:1px;height:1px;top:auto;bottom:0;mask-image:none";
    layer.appendChild(keep);
    this.patches = Array.from({ length: 12 }, () => {
      const element = document.createElement("i");
      element.hidden = true;
      layer.appendChild(element);
      return { element, source: null, distance: 0, phase: 0 };
    });
  }
  patches;
  next = 0;
  untilEmission = 0;
  clear() {
    for (const patch of this.patches) {
      patch.source = null;
      patch.element.hidden = true;
    }
    this.untilEmission = 0;
    this.shown = false;
  }
  shown = false;
  dispose() {
    this.layer.replaceChildren();
  }
  frame(dt, tune2, source) {
    if (!tune2.enabled || tune2.strength === 0) {
      if (this.shown) this.clear();
      return;
    }
    const elapsed = dt * tune2.speed / 100;
    const flutter = tune2.flutter / 100;
    if (source && source.clearance > 4) {
      const spacing = (32 + 70 * source.thrust) * tune2.length / 800;
      const speed = 75 + 100 * source.thrust;
      this.untilEmission -= elapsed;
      while (this.untilEmission <= 0) {
        const patch = this.patches[this.next];
        this.next = (this.next + 1) % this.patches.length;
        patch.source = source;
        patch.distance = -(elapsed + this.untilEmission) * speed;
        patch.phase = Math.random() * 2 * Math.PI;
        this.untilEmission += spacing / speed * (0.92 + Math.random() * 0.16);
      }
    } else {
      this.untilEmission = 0;
    }
    let visible = false;
    for (const patch of this.patches) {
      const air = patch.source;
      if (!air) continue;
      const distance = patch.distance += elapsed * (75 + 100 * air.thrust);
      const reach = Math.min((32 + 70 * air.thrust) * tune2.length / 100, air.clearance);
      const age = distance / reach;
      if (age >= 1) {
        patch.source = null;
        patch.element.hidden = true;
        continue;
      }
      const phase = patch.phase + distance * 0.13;
      const ripple = Math.sin(phase) + 0.4 * Math.sin(phase * 2.7);
      const fullWidth = (18 + 22 * air.thrust) * tune2.width / 100;
      const sway = fullWidth * flutter * (0.025 + 0.12 * age) * ripple;
      const width = fullWidth * (0.48 + age * 0.8) * (1 + 0.12 * flutter * Math.sin(phase));
      const height = Math.min(reach * (0.24 + 0.1 * age), 2 * (reach - distance));
      const x = air.x + air.dx * distance - air.dy * sway;
      const y = air.y + air.dy * distance + air.dx * sway;
      const tilt = Math.atan2(-air.dx, air.dy) + flutter * 0.12 * Math.sin(phase);
      const strength = Math.min(1, air.thrust * 1.4) * (1 - age) ** 1.25;
      const style = patch.element.style;
      style.width = `${width}px`;
      style.height = `${height}px`;
      style.opacity = String(strength * (1 - flutter * 0.24 * (1 + Math.sin(phase * 1.7))));
      style.transform = `translate(${x}px, ${y}px) rotate(${tilt}rad) translate(-50%, -50%)`;
      patch.element.hidden = false;
      visible = true;
    }
    this.shown = visible;
  }
};

// src/game/fire.ts
var GX = 768;
var GY = 384;
var DYE = 3;
var LIGHT = 2;
var ROUNDS = 22;
var COARSE = 2;
var SWIRL = 14;
var LIFT = 24;
var BOIL = 70;
var HUSH = 28;
var CATCH = 0.3;
var BURN = 5.5;
var RICH = 1.5;
var HEAT = 1.45;
var ROOM = 2.2;
var FADE = 0.2;
var MOST = 6e6;
var JET = 0.45;
var FROST = 2.6;
var GRIP2 = 300;
var TILE = 32;
var FEW = 4;
var REACH = 2;
var HOLD2 = 10;
var LATE = 8;
var GALE = 0.8;
var none = new Float32Array(3);
var CLOUDS = {
  smoke: { cool: 0.62, quench: 0.12, mix: 0.02, slow: 0.02, wet: 0, makes: 0.6, swell: 0, rise: 0.1, stays: 4.5, bands: 0.8, blast: 1, start: 0.8, carry: 0, unsteady: 0, kick: 0, taper: 0, soft: 0, patchy: 0, lump: 10, lumpy: 0, shadow: 0, steps: 5, glow: 0, lit: 0, dark: none, pale: none, line: 0.14, thaw: 2, melt: 0.3, sink: 0.4 },
  steam: { cool: 0.36, quench: 0.5, mix: 0.04, slow: 0.018, wet: 4, makes: 1.3, swell: 0.8, rise: 0.17, stays: 7, bands: 0.32, blast: 1, start: 1.6, carry: 0, unsteady: 1, kick: 1.65, taper: 0.88, soft: 1, patchy: 0.67, lump: 6, lumpy: 0.59, shadow: 0.19, steps: 5, glow: 1.35, lit: 1, dark: new Float32Array([0.16, 0.19, 0.26]), pale: new Float32Array([0.9, 0.92, 0.95]), line: 0.1, thaw: 4, melt: 0.1, sink: 0.6 },
  dust: { cool: 0.5, quench: 0.25, mix: 0.03, slow: 0.03, wet: 0, makes: 0.9, swell: 0.4, rise: 0.14, stays: 5, bands: 0.32, blast: 1, start: 0.8, carry: 0, unsteady: 0, kick: 0, taper: 0, soft: 0, patchy: 0, lump: 14, lumpy: 0.5, shadow: 0.16, steps: 5, glow: 0.5, lit: 1, dark: new Float32Array([0.17, 0.14, 0.12]), pale: new Float32Array([0.72, 0.62, 0.48]), line: 0.1, thaw: 3.4, melt: 0.14, sink: 0.6 },
  // Air around a rocket in flight (the carried window): vented gas, condensation, and short-lived friction heating.
  vapor: { cool: 0.8, quench: 0.2, mix: 4e-3, slow: 0.02, wet: 0, makes: 0, swell: 0, rise: 0, stays: 1.6, bands: 0.4, blast: 1, start: 0.8, carry: 0, unsteady: 0, kick: 0, taper: 0, soft: 0, patchy: 0, lump: 5, lumpy: 0.55, shadow: 0.05, steps: 5, glow: 0, lit: 1, dark: new Float32Array([0.34, 0.38, 0.48]), pale: new Float32Array([0.92, 0.94, 0.97]), line: 0.1, thaw: 4, melt: 0.1, sink: 0.6 }
};
var cloudOf = (c) => CLOUDS[c];
var VS = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
var HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; out vec4 o;
uniform vec2 px;        // one cell of what's being written
uniform float ground;   // how far up the window the ground is (below it, solid); under 0: no ground
uniform sampler2D walls; uniform float walled; uniform vec2 wpx;   // what else is solid in the window, if anything (walled): a picture of it, over a half solid; and one cell of that picture
bool solid(vec2 q) { return q.y < ground || (walled > 0.0 && texture(walls, q).r > 0.5); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
var PRESSURE_AT = `
uniform sampler2D prs;
float P(vec2 q, float c) { if (q.x < 0.0 || q.x > 1.0 || q.y > 1.0 || (ground <= 0.0 && q.y < 0.0)) return 0.0; if (solid(q)) return c; return texture(prs, q).x; }`;
var PAINT = `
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
var LUMPS = `
uniform float lump, lumpy, time; uniform vec2 size, drift;   // (drift: how far the air has gone through the window, metres: its lumps go with it)
float lumps(vec2 m) { m += drift; return 1.0 - lumpy * 0.5 + lumpy * ((1.0 - abs(2.0 * noise(m / lump + vec2(time * 0.03, -time * 0.06)) - 1.0)) * 0.78 + (1.0 - abs(2.0 * noise(m / (lump * 0.42) + vec2(-time * 0.05, -time * 0.09)) - 1.0)) * 0.22); }`;
var FS = {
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
}`
};
var Prog = class {
  constructor(gl, vs, src) {
    this.gl = gl;
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, HEAD + src);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(fs) ?? "shader");
    this.p = gl.createProgram();
    gl.attachShader(this.p, vs);
    gl.attachShader(this.p, fs);
    gl.bindAttribLocation(this.p, 0, "p");
    gl.linkProgram(this.p);
    if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.p) ?? "program");
  }
  p;
  at = /* @__PURE__ */ new Map();
  loc(n) {
    let l = this.at.get(n);
    if (l === void 0) {
      l = this.gl.getUniformLocation(this.p, n);
      this.at.set(n, l);
    }
    return l;
  }
};
var Fire = class {
  // gush: vacuum cloud expansion, own sizes per second
  // gx, gy: air grid size; fine: dye resolution multiple
  constructor(gx = GX, gy = GY, fine = DYE) {
    this.gx = gx;
    this.gy = gy;
    this.fine = fine;
    try {
      const gl = this.canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
      if (!gl || !gl.getExtension("EXT_color_buffer_float")) return;
      this.gl = gl;
      this.smoothFloats = !!gl.getExtension("OES_texture_float_linear");
      const vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, VS);
      gl.compileShader(vs);
      for (const k in FS) this.progs[k] = new Prog(gl, vs, FS[k]);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const two = (w, h, f) => ({ a: this.tex(w, h, f), b: this.tex(w, h, f) });
      this.tx = Math.ceil(gx / TILE);
      this.ty = Math.ceil(gy / TILE);
      this.on = new Uint8Array(this.tx * this.ty);
      this.busy = this.tex(this.tx, this.ty, gl.RGBA8);
      this.some = this.tex(Math.ceil(gx / FEW), Math.ceil(gy / FEW), gl.R8);
      this.vel = two(gx, gy, gl.RGBA16F);
      this.prs = two(Math.ceil(gx / COARSE), Math.ceil(gy / COARSE), gl.R16F);
      this.div = this.tex(gx, gy, gl.R16F);
      this.curl = this.tex(gx, gy, gl.R16F);
      this.dye = two(gx * fine, gy * fine, gl.RGBA16F);
      this.lightmap = this.tex(gx * fine / LIGHT, gy * fine / LIGHT, gl.RGBA16F);
      this.duskmap = this.tex(gx * fine / LIGHT, gy * fine / LIGHT, gl.RGBA16F);
      this.noWalls = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.noWalls);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 1, 1);
      this.canvas.addEventListener("webglcontextlost", () => {
        this.ok = false;
        this.live = 0;
      });
      this.ok = true;
    } catch (e) {
      console.warn("Fire: not on this graphics card", e);
      this.ok = false;
    }
  }
  canvas = document.createElement("canvas");
  ok = false;
  // WebGL2 with float targets is available; otherwise callers fall back to bitmaps
  live = 0;
  // seconds of simulation left with no new input; 0 means idle and nothing is drawn
  gl;
  progs = {};
  vel;
  dye;
  prs;
  div;
  curl;
  lightmap;
  duskmap;
  unseen = 0;
  // frames since any of the window was on screen
  dirty = [0, 0, 0, 0];
  // region of the canvas drawn this frame: left, top, right, bottom, in canvas pixels
  // active blast front: centre in window coords, radius and speed in m, remaining strength 1 to 0
  front = null;
  carried = 0;
  // how much swell and rise are suppressed for fast cloud during ignition
  blown = false;
  // an explosion happened: fire now burns as a wreck, whatever engine feeds it
  // The window: world anchor, up vector, size in m, ground height as a fraction of it, draw scale, drift velocity.
  ax = 0;
  ay = 0;
  ux = 0;
  uy = 1;
  wm = 256;
  hm = 128;
  base = 0.5;
  solid = false;
  big = 1;
  avx = 0;
  avy = 0;
  cloud = CLOUDS.smoke;
  lamp = 0;
  // how fire burns and what it leaves: the cloud's own kind until an explosion, then smoke
  burns = CLOUDS.smoke;
  sooty = true;
  // Walls: solid-cell texture on the air grid, terrain height for the blast front (floor), and the flame light's position.
  wallTex = null;
  noWalls;
  walled = false;
  floor = null;
  lampU = 0.5;
  lampV = 0;
  // Tiles (see TILE): how many across and up; which are worked on this step, as a mask and as rectangles in tile
  // units (null: all of them); masks of where things were, each with the pan it was true at and the last step it
  // counts for; read-backs in flight; and the count of steps and of cells panned.
  tx = 1;
  ty = 1;
  busy;
  some;
  on = new Uint8Array(1);
  zone = null;
  rects = null;
  marks = [];
  seenAt = -1e9;
  reads = [];
  spare = [];
  steps = 0;
  pannedBy = 0;
  epoch = 0;
  spots = null;
  // spots: where on screen to draw, when not everywhere
  puts = [];
  time = 0;
  m = new Float32Array(9);
  flat = new Float32Array(18);
  cw = 1;
  ch = 1;
  dpr = 1;
  grids = /* @__PURE__ */ new WeakMap();
  smoothFloats = false;
  used = false;
  // anything drawn on the canvas this frame
  // Carried window (follow): contents' world velocity, shift still owed, wind past the rocket (rvx, rvy),
  // total drift, last step length, and blow-back speed multiplier.
  follows = false;
  fvx = 0;
  fvy = 0;
  owx = 0;
  owy = 0;
  rvx = 0;
  rvy = 0;
  dx = 0;
  dy = 0;
  h0 = 1 / 60;
  rush = 1;
  // Live tuning (gas.ts): cold lifetime and sink multipliers, turbulence multiplier, cloud lifetime in vacuum (s),
  // and heat cooling time (s; 0 uses the cloud kind's).
  dial = { lasts: 1, falls: 1, wild: 1, thin: 1.2, cool: 0, gush: 0 };
  tex(w, h, format) {
    const gl = this.gl, t2 = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t2);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t2, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { t: t2, f, w, h };
  }
  run(name, to, u) {
    const gl = this.gl, p = this.progs[name];
    gl.useProgram(p.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null);
    if (to) {
      gl.viewport(0, 0, to.w, to.h);
      gl.uniform2f(p.loc("px"), 1 / to.w, 1 / to.h);
    }
    gl.uniform1f(p.loc("ground"), this.solid ? this.base : -1);
    gl.uniform1f(p.loc("walled"), this.walled ? 1 : 0);
    gl.uniform2f(p.loc("wpx"), 1 / this.gx, 1 / this.gy);
    let unit = 0;
    for (const k in u) {
      const v = u[k], l = p.loc(k);
      if (l === null) continue;
      if (typeof v === "number") gl.uniform1f(l, v);
      else if (v instanceof Float32Array) {
        if (k === "to") gl.uniformMatrix3fv(l, false, v);
        else gl.uniform3fv(l, v);
      } else if (Array.isArray(v)) {
        if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
        else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
      } else {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, v.t);
        gl.uniform1i(l, unit++);
      }
    }
    const wl = p.loc("walls");
    if (wl !== null) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.walled && this.wallTex ? this.wallTex : this.noWalls);
      gl.uniform1i(wl, unit);
    }
    const z = this.zone, s = this.spots;
    if (!to && s) {
      for (const b of s) if (this.box(b[0], b[1], b[2], b[3])) gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    if (!z || !to) {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    for (const r of z) {
      this.cut(to, r);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  // Scissor to a rectangle of tiles (see boxes), in a target's own cells.
  cut(t2, r) {
    const kx = t2 === this.busy ? 1 : t2 === this.some ? TILE / FEW : TILE * t2.w / this.gx, ky = t2 === this.busy ? 1 : t2 === this.some ? TILE / FEW : TILE * t2.h / this.gy;
    const x0 = Math.floor(r[0] * kx), y0 = Math.floor(r[1] * ky);
    this.gl.scissor(x0, y0, Math.min(t2.w, Math.ceil(r[2] * kx)) - x0, Math.min(t2.h, Math.ceil(r[3] * ky)) - y0);
  }
  // Rectangles [x0, y0, x1, y1), in tiles, covering the tiles set in a mask (want: 1) or not set (want: 0): runs along
  // each row, joined to the same run in the row below.
  boxes(mask, want) {
    const out2 = [], { tx, ty } = this;
    let open = [];
    for (let y = 0; y < ty; y++) {
      const row = [];
      for (let x = 0; x < tx; x++) {
        if (mask[y * tx + x] !== want) continue;
        let x1 = x + 1;
        while (x1 < tx && mask[y * tx + x1] === want) x1++;
        const up = open.find((r) => r[0] === x && r[2] === x1);
        if (up) {
          up[3] = y + 1;
          row.push(up);
        } else {
          const r = [x, y, x1, y + 1];
          out2.push(r);
          row.push(r);
        }
        x = x1;
      }
      open = row;
    }
    return out2;
  }
  // Which tiles to work on this step. cells: how far the contents are about to be panned. Returns false when it
  // can't be known, and then all are.
  choose(cells, h) {
    const gl = this.gl, { tx, ty } = this, n = tx * ty;
    while (this.reads.length) {
      const r = this.reads[0], got = gl.clientWaitSync(r.sync, 0, 0);
      if (got === gl.TIMEOUT_EXPIRED) break;
      this.reads.shift();
      gl.deleteSync(r.sync);
      this.spare.push(r.buf);
      if (got === gl.WAIT_FAILED || r.epoch !== this.epoch) continue;
      const px = new Uint8Array(n * 4), mask = new Uint8Array(n);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, r.buf);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      for (let i = 0; i < n; i++) mask[i] = px[i * 4] ? 1 : 0;
      this.marks = this.marks.filter((m) => m.till !== Infinity);
      this.marks.push({ mask, pan: r.pan, till: Infinity });
      this.seenAt = r.step;
    }
    const mine2 = new Uint8Array(n);
    const span = (u0, v0, u1, v1) => {
      const x0 = Math.max(0, Math.floor(u0 * this.gx / TILE)), x1 = Math.min(tx - 1, Math.floor(u1 * this.gx / TILE)), y0 = Math.max(0, Math.floor(v0 * this.gy / TILE)), y1 = Math.min(ty - 1, Math.floor(v1 * this.gy / TILE));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) mine2[y * tx + x] = 1;
    };
    for (const p of this.puts) {
      if (p.at > this.time) continue;
      const far = p.r * 3;
      span(Math.min(p.ax, p.bx) - far / this.wm, Math.min(p.ay, p.by) - far / this.hm, Math.max(p.ax, p.bx) + far / this.wm, Math.max(p.ay, p.by) + far / this.hm);
    }
    const fr = this.front;
    if (fr) {
      const r = fr.far + fr.speed * h + 20 + fr.far * 0.1;
      span(fr.u - r / this.wm, fr.v - r / this.hm, fr.u + r / this.wm, fr.v + r / this.hm);
    }
    this.marks = this.marks.filter((m) => m.till >= this.steps);
    this.marks.push({ mask: mine2, pan: this.pannedBy, till: this.steps + HOLD2 });
    if (this.follows || this.steps - this.seenAt > LATE) return false;
    const on2 = new Uint8Array(n);
    for (const m of this.marks) {
      const a = (this.pannedBy - m.pan) / TILE, b = (this.pannedBy + cells - m.pan) / TILE, lo = Math.floor(-Math.max(a, b)) - REACH, hi = Math.ceil(-Math.min(a, b)) + REACH;
      for (let y = 0; y < ty; y++) for (let x = 0; x < tx; x++) {
        if (!m.mask[y * tx + x]) continue;
        for (let yy = Math.max(0, y - REACH); yy <= Math.min(ty - 1, y + REACH); yy++) for (let xx = Math.max(0, x + lo); xx <= Math.min(tx - 1, x + hi); xx++) on2[yy * tx + xx] = 1;
      }
    }
    const gone = new Uint8Array(n);
    let any = false;
    for (let i = 0; i < n; i++) if (!on2[i] && (!this.rects || this.on[i])) {
      gone[i] = 1;
      any = true;
    }
    if (any) {
      gl.enable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      const out2 = this.boxes(gone, 1);
      for (const t2 of [this.vel.a, this.vel.b, this.dye.a, this.dye.b, this.prs.a, this.prs.b, this.div, this.curl]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, t2.f);
        gl.viewport(0, 0, t2.w, t2.h);
        for (const r of out2) {
          this.cut(t2, r);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
      }
      gl.disable(gl.SCISSOR_TEST);
    }
    this.on = on2;
    this.rects = this.boxes(on2, 1);
    return true;
  }
  // For the dev readout: tiles worked on last step, of how many, in how many rectangles, and how many steps old the
  // read-back was.
  get tiles() {
    const of = this.tx * this.ty;
    return { on: this.rects ? this.on.reduce((a, b) => a + b, 0) : of, of, rects: this.rects ? this.rects.length : 1, late: Math.min(99, this.steps - this.seenAt) };
  }
  // Ask the GPU which tiles hold anything, of those worked on; the answer comes a frame or two later (choose).
  sense() {
    const gl = this.gl, b = this.busy;
    if (this.zone) gl.enable(gl.SCISSOR_TEST);
    this.run("some", this.some, { vel: this.vel.a, dye: this.dye.a, few: FEW, fined: this.fine });
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.f);
    gl.viewport(0, 0, b.w, b.h);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.zone) gl.enable(gl.SCISSOR_TEST);
    this.run("busy", b, { src: this.some, per_: TILE / FEW });
    gl.disable(gl.SCISSOR_TEST);
    if (this.reads.length >= 4) return;
    const buf = this.spare.pop() ?? gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, b.w * b.h * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, b.w, b.h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.spare.push(buf);
      return;
    }
    gl.flush();
    this.reads.push({ buf, sync, pan: this.pannedBy, step: this.steps, epoch: this.epoch });
  }
  swap(p) {
    const t2 = p.a;
    p.a = p.b;
    p.b = t2;
  }
  clear() {
    this.live = 0;
    this.puts.length = 0;
    this.marks = [];
    this.rects = null;
    this.zone = null;
    this.seenAt = -1e9;
    this.epoch++;
    if (!this.ok) return;
    const gl = this.gl;
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    for (const t2 of [this.vel.a, this.vel.b, this.dye.a, this.dye.b, this.prs.a, this.prs.b, this.div, this.curl, this.lightmap, this.duskmap]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t2.f);
      gl.viewport(0, 0, t2.w, t2.h);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }
  // Place the window: standing on the ground at a point, or centred on a point in the air. ux, uy: up; w, h: size, m;
  // big: draw scale; vx, vy: drift, m/s; cloud: what heat leaves.
  place(x, y, ux, uy, w, h, ground2, big = 1, vx = 0, vy = 0, cloud = "smoke") {
    this.clear();
    this.cloud = this.burns = CLOUDS[cloud];
    this.sooty = cloud === "smoke";
    this.lamp = 0;
    this.blown = false;
    this.unseen = 0;
    this.front = null;
    this.carried = 0;
    this.ax = x;
    this.ay = y;
    this.ux = ux;
    this.uy = uy;
    this.wm = w;
    this.hm = h;
    this.solid = ground2;
    this.base = ground2 ? 0.04 : 0.5;
    this.big = big;
    this.avx = vx;
    this.avy = vy;
    this.follows = false;
    this.fvx = this.fvy = this.owx = this.owy = this.rvx = this.rvy = this.dx = this.dy = 0;
    this.rush = 1;
  }
  // Solid cells besides the ground: one byte per air-grid cell (gx by gy, from the lower left), solid above 127.
  // Pass again when it changes; null removes the walls.
  wall(cells) {
    if (!this.ok) return;
    this.walled = !!cells;
    if (!cells) return;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    if (!this.wallTex) {
      this.wallTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.wallTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, this.gx, this.gy);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.wallTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.gx, this.gy, gl.RED, gl.UNSIGNED_BYTE, cells);
  }
  // air grid size, for building wall masks
  get cells() {
    return [this.gx, this.gy];
  }
  // world position of the flame that lights the cloud; with walls it isn't at the window's foot centre
  lampAt(x, y) {
    this.lampU = this.u(x, y);
    this.lampV = this.v(x, y);
  }
  // wreck fire out: revert to the engine's cloud kind
  calm() {
    this.burns = this.cloud;
    this.sooty = this.cloud === CLOUDS.smoke;
    this.blown = false;
  }
  // release the GL context now rather than at garbage collection
  dispose() {
    this.ok = false;
    this.live = 0;
    try {
      this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
    }
  }
  // keep simulating for at least this many seconds
  wake(seconds) {
    if (this.ok) this.live = Math.max(this.live, seconds);
  }
  // Slide the window by dx metres as the view scrolls. Contents stay put in the world, shifted through the window
  // in whole cells with the remainder carried over; if idle, the window simply moves. The caller re-sends walls.
  pan(dx) {
    if (this.live <= 0) this.ax += dx;
    else this.panned += dx;
  }
  // window centre, world x
  get x() {
    return this.ax;
  }
  panned = 0;
  // initial velocity of a carried window's contents when it is first placed
  ride(vx, vy, rho) {
    const held2 = 1 - Math.exp(-rho * GRIP2 * 0.2);
    this.fvx = vx * (1 - held2);
    this.fvy = vy * (1 - held2);
    this.follows = true;
  }
  // Carry the window with a moving point (x, y), drawn big times its size. Contents are not carried: in air they come
  // to rest and blow back past the rocket; in vacuum they keep their release velocity and fall under (gx, gy).
  // vx, vy: rocket velocity; sx, sy: how far the window was moved against it since last frame; rho: air density;
  // rush: blow-back speed multiplier, since an enlarged rocket at true speed makes the air crawl. Call every frame,
  // before adding inputs.
  follow(x, y, vx, vy, sx, sy, big, gx, gy, rho, dt, rush = 1) {
    if (!this.ok || dt <= 0) return;
    const held2 = 1 - Math.exp(-rho * GRIP2 * dt);
    this.fvx += gx * dt;
    this.fvy += gy * dt;
    this.fvx -= this.fvx * held2;
    this.fvy -= this.fvy * held2;
    this.owx += (this.fvx - vx) * dt * rush - sx;
    this.owy += (this.fvy - vy) * dt * rush - sy;
    this.rvx = (vx - this.fvx) * rush + sx / dt;
    this.rvy = (vy - this.fvy) * rush + sy / dt;
    this.ax = x;
    this.ay = y;
    this.big = big;
    this.rush = rush;
    this.follows = true;
  }
  // world point to window coords, 0 to 1 across and up
  u(x, y) {
    return ((x - this.ax) * this.uy - (y - this.ay) * this.ux) / (this.big * this.wm) + 0.5;
  }
  v(x, y) {
    return ((x - this.ax) * this.ux + (y - this.ay) * this.uy) / (this.big * this.hm) + this.base;
  }
  // whether a world point is well inside the window (edge: margin as a share of width and height)
  holds(x, y, edge = 0.25) {
    if (!this.ok || this.live <= 0) return false;
    const u = this.u(x, y), v = this.v(x, y);
    return u > edge && u < 1 - edge && v > -0.05 && v < 1 - edge;
  }
  // Exhaust along a world segment, r m wide: sets velocity (m/s, world) and heat, with smoke. how: blend 0 to 1;
  // wait: delay, s; last: duration, s (0: this frame only). heat < 0 sets velocity only and leaves the dye alone.
  // sharp > 1 gives a flat-topped column that ends short instead of a soft edge.
  jet(x0, y0, x1, y1, r, vx, vy, heat, smoke, how, wait = 0, last2 = 0, sharp = 1) {
    if (!this.ok) return;
    const b = this.big, lx = this.rvx * this.h0, ly = this.rvy * this.h0;
    vx = (vx - this.fvx) * this.rush;
    vy = (vy - this.fvy) * this.rush;
    x0 += lx;
    y0 += ly;
    x1 += lx;
    y1 += ly;
    this.puts.push({ at: this.time + wait, till: this.time + wait + last2, ax: this.u(x0, y0), ay: this.v(x0, y0), bx: this.u(x1, y1), by: this.v(x1, y1), r: r / b, vx: (vx * this.uy - vy * this.ux) / b, vy: (vx * this.ux + vy * this.uy) / b, heat, smoke: this.sooty ? 0 : smoke, push: 0, set: how, rough: sharp > 1 ? 0.15 : 0.35, sharp, fuel: 0, air: true, dye: heat >= 0 });
    if (heat >= 0 || !this.follows) this.live = Math.max(this.live, this.cloud.stays + 3 + wait + last2);
  }
  // Add cloud along a world segment, r m wide, unevenly, for the flow to shape. Unlike jet, which sets a fixed
  // amount and so gives a shape that never moves.
  feed(x0, y0, x1, y1, r, cloud) {
    if (!this.ok || this.sooty || cloud <= 0) return;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0, y0), ay: this.v(x0, y0), bx: this.u(x1, y1), by: this.v(x1, y1), r: r / this.big, vx: 0, vy: 0, heat: 0, smoke: cloud, push: 0, set: 0, rough: 0.7, sharp: 1, fuel: 0, air: false, dye: true });
    this.live = Math.max(this.live, this.cloud.stays + 3);
  }
  // Release cold gas along a world segment, r m wide: chill (fog, in air) and cloud (the gas itself, in vacuum).
  // In a carried window it is laid one step upwind, so the stream is continuous rather than a row of puffs.
  chill(x0, y0, x1, y1, r, cold, cloud = 0) {
    if (!this.ok || cold <= 0 && cloud <= 0) return;
    x1 += this.rvx * this.h0;
    y1 += this.rvy * this.h0;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0, y0), ay: this.v(x0, y0), bx: this.u(x1, y1), by: this.v(x1, y1), r: r / this.big, vx: 0, vy: 0, heat: -cold, smoke: this.sooty ? 0 : cloud, push: 0, set: 0, rough: 0.7, sharp: 1, fuel: 0, air: false, dye: true });
    this.live = Math.max(this.live, 4);
  }
  // Chill the air along a world segment toward cold (how: blend strength), leaving velocity alone. For air cooled
  // by expansion rather than by released gas.
  frost(x0, y0, x1, y1, r, cold, how) {
    if (!this.ok || cold <= 0) return;
    const lx = this.rvx * this.h0, ly = this.rvy * this.h0;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0 + lx, y0 + ly), ay: this.v(x0 + lx, y0 + ly), bx: this.u(x1 + lx, y1 + ly), by: this.v(x1 + lx, y1 + ly), r: r / this.big, vx: 0, vy: 0, heat: -cold, smoke: 0, push: 0, set: how, rough: 0.55, sharp: 1, fuel: 0, air: false, dye: true });
    this.live = Math.max(this.live, 3);
  }
  // Reset the air along a world segment to neutral: no heat, chill or cloud (how: blend strength). Used where
  // pressure recovers behind a shock and the condensation vanishes.
  warm(x0, y0, x1, y1, r, how) {
    if (!this.ok) return;
    const lx = this.rvx * this.h0, ly = this.rvy * this.h0;
    this.puts.push({ at: this.time, till: 0, ax: this.u(x0 + lx, y0 + ly), ay: this.v(x0 + lx, y0 + ly), bx: this.u(x1 + lx, y1 + ly), by: this.v(x1 + lx, y1 + ly), r: r / this.big, vx: 0, vy: 0, heat: 0, smoke: 0, push: 0, set: how, rough: 0.5, sharp: 1, fuel: 0, air: false, dye: true });
  }
  // A burst at a world point: r m across, with heat, smoke and push (swelling, own sizes per second); wait: delay, s;
  // fuel: unburnt fuel added, which burns once lit.
  blast(x, y, r, heat, smoke, push, wait = 0, rough = 0.6, fuel = 0) {
    if (!this.ok) return;
    const u = this.u(x, y), v = this.v(x, y);
    this.puts.push({ at: this.time + wait, till: 0, ax: u, ay: v, bx: u, by: v, r: r / this.big, vx: 0, vy: 0, heat, smoke: this.sooty ? 0 : smoke, push, set: 0, rough, sharp: 1, fuel, air: true, dye: true });
    this.live = Math.max(this.live, this.cloud.stays + 3 + wait);
  }
  // An explosion at a world point. S: scale (1 = the rocket); grounded: on the ground, so nothing goes down.
  // A fireball with secondary bursts, fast streamers that curl as they slow, a dust skirt along the ground, a few
  // late pockets, then the wreck burning on. ux, uy: surface normal where it differs from the window's up.
  boom(x, y, S2, grounded, ux = this.ux, uy = this.uy) {
    if (!this.ok) return;
    this.burns = CLOUDS.smoke;
    this.sooty = true;
    this.blown = true;
    this.lamp = Math.max(this.lamp, 1.6);
    this.front = { u: this.u(x + ux * (grounded ? 3 * this.big * S2 : 0), y + uy * (grounded ? 3 * this.big * S2 : 0)), v: this.v(x + ux * (grounded ? 3 * this.big * S2 : 0), y + uy * (grounded ? 3 * this.big * S2 : 0)), far: 8 * S2, speed: 300 * S2, left: 1 };
    const r = Math.random, B = this.big * S2, cx = x + ux * (grounded ? 3 * B : 0), cy = y + uy * (grounded ? 3 * B : 0);
    const way = () => {
      const a = grounded ? Math.PI * (0.05 + 0.9 * r()) : Math.PI * 2 * r(), c = Math.cos(a), n = Math.sin(a);
      return [c * uy + n * ux, -c * ux + n * uy];
    };
    this.blast(cx, cy, 12 * B, 0, 0, 0, 0, 0.9, 1.5);
    for (let i = 0; i < 6; i++) {
      const [dx, dy] = way(), d = (7 + 9 * r()) * B;
      this.blast(cx + dx * d, cy + dy * d, (5 + 4 * r()) * B, 0, 0, 0, 0, 1, 1.1);
    }
    this.blast(cx, cy, 6.5 * B, 1.5, 0, 40, 0, 1);
    for (let i = 0; i < 4; i++) {
      const [dx, dy] = way(), d = (5 + 8 * r()) * B;
      this.blast(cx + dx * d, cy + dy * d, (3 + 3 * r()) * B, 1.2, 0, 20, 0.02 + r() * 0.14, 1);
    }
    for (let i = 0; i < 11; i++) {
      const [dx, dy] = way(), v = (130 + 150 * r()) * B, wide = (1.1 + 1.3 * r()) * B, wait = 0.03 + r() * 0.1;
      this.blast(cx + dx * 9 * B, cy + dy * 9 * B, wide * 2.2, 0, 0, 0, wait, 0.8, 0.9);
      this.jet(cx + dx * 4 * B, cy + dy * 4 * B, cx + dx * 13 * B, cy + dy * 13 * B, wide, dx * v, dy * v, 1.4, 0, 0.85, wait, 0.14 + 0.2 * r());
    }
    if (grounded) for (const side of [-1, 1]) {
      const tx = uy * side, ty = -ux * side, gx = x + ux * 1.6 * B, gy = y + uy * 1.6 * B;
      this.jet(gx + tx * 6 * B, gy + ty * 6 * B, gx + tx * 17 * B, gy + ty * 17 * B, 2.2 * B, tx * 125 * B, ty * 125 * B, 0.3, 1.3, 0.8, 0, 0.22);
    }
    for (let i = 0; i < 3; i++) {
      const [dx, dy] = way(), d = (6 + 13 * r()) * B, wait = 0.35 + 0.7 * r();
      this.blast(cx + dx * d, cy + dy * d, 4.5 * B, 0, 0, 0, wait - 0.05, 1, 1.2);
      this.blast(cx + dx * d, cy + dy * d, 3 * B, 1.3, 0, 16, wait, 1);
    }
    if (grounded) for (let i = 0; i < 3; i++) {
      const o = (r() - 0.5) * 18 * B, fx = x + uy * o + ux * 1.5 * B, fy = y - ux * o + uy * 1.5 * B;
      this.jet(fx, fy, fx + ux * 2 * B, fy + uy * 2 * B, (2 + 2 * r()) * B, ux * 12 * B, uy * 12 * B, 0.95, 0.5, 0.22, 0.3 + r() * 0.5, 4 + 4 * r());
    }
  }
  // GPU timing: when on, each step and draw is timed with a query; results (ms) are collected into spent
  // a frame or two later.
  timing = false;
  spent = { step: [], draw: [] };
  timer;
  timings = [];
  timed(what, go) {
    const gl = this.gl;
    if (this.timer === void 0) this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    const T = this.timer;
    if (!this.timing || !T) return go();
    const lost = gl.getParameter(T.GPU_DISJOINT_EXT);
    this.timings = this.timings.filter(({ q: q2, what: what2 }) => {
      if (!gl.getQueryParameter(q2, gl.QUERY_RESULT_AVAILABLE)) return true;
      if (!lost) this.spent[what2].push(gl.getQueryParameter(q2, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q2);
      return false;
    });
    const q = gl.createQuery();
    gl.beginQuery(T.TIME_ELAPSED_EXT, q);
    const out2 = go();
    gl.endQuery(T.TIME_ELAPSED_EXT);
    this.timings.push({ q, what });
    return out2;
  }
  // air: atmospheric density, 0 to 1 (0: nothing rises, no drag, smoke doesn't linger)
  step(dt, air) {
    this.timed("step", () => this.work(dt, air));
  }
  work(dt, air) {
    if (!this.ok || this.live <= 0) {
      this.puts.length = 0;
      this.ax += this.panned;
      this.panned = 0;
      return false;
    }
    const gl = this.gl, h = Math.min(dt, 1 / 30), a = Math.min(1, Math.max(0, air)), size = [this.wm, this.hm], per = [h / this.wm, h / this.hm], cell = this.wm / this.gx, grid = [this.gx * this.fine, this.gy * this.fine];
    this.time += h;
    this.live -= h;
    this.ax += this.avx * h;
    this.ay += this.avy * h;
    if (this.unseen > 60) {
      this.puts = this.puts.filter((p) => p.at > this.time);
      return false;
    }
    if (!this.choose(this.follows ? 0 : Math.round(this.panned / cell), h)) this.rects = null;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    let n = 0, bright = 0;
    const K2 = this.cloud, B = this.burns;
    gl.enable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    for (const p of this.puts) {
      if (p.at > this.time) {
        this.puts[n++] = p;
        continue;
      }
      if (p.till > this.time) this.puts[n++] = p;
      if (p.set > 0) bright = Math.max(bright, p.heat * Math.min(1, p.set * 1.2));
      const far = p.r * (p.sharp > 1 ? 1.9 : 3), u0 = Math.min(p.ax, p.bx) - far / this.wm, u1 = Math.max(p.ax, p.bx) + far / this.wm, v0 = Math.min(p.ay, p.by) - far / this.hm, v1 = Math.max(p.ay, p.by) + far / this.hm;
      const clip = (t2) => {
        const x0 = Math.max(0, Math.floor(u0 * t2.w)), y0 = Math.max(0, Math.floor(v0 * t2.h));
        gl.scissor(x0, y0, Math.max(0, Math.min(t2.w, Math.ceil(u1 * t2.w)) - x0), Math.max(0, Math.min(t2.h, Math.ceil(v1 * t2.h)) - y0));
      };
      const u = { a: [p.ax, p.ay], b: [p.bx, p.by], size, r: p.r, set: p.set, rough: p.rough, sharp: p.sharp, seed: (p.ax * 91.7 + p.ay * 37.3 + this.time * 13.1) % 100 };
      if (p.set > 0) {
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.colorMask(true, true, false, false);
        if (p.air) {
          clip(this.vel.a);
          this.run("put", this.vel.a, { ...u, out_: 0, val: [p.vx, p.vy, 0, 0] });
        }
        gl.colorMask(true, true, true, true);
        if (p.dye) {
          clip(this.dye.a);
          this.run("put", this.dye.a, { ...u, out_: 0, val: [p.heat, p.smoke, 0, 0] });
        }
      } else {
        gl.blendFunc(gl.ONE, gl.ONE);
        if (p.push > 0) {
          clip(this.vel.a);
          this.run("put", this.vel.a, { ...u, out_: p.push * p.r * 0.5, val: [0, 0, 0, 0] });
        }
        if (p.fuel > 0) {
          gl.colorMask(false, false, true, false);
          clip(this.vel.a);
          this.run("put", this.vel.a, { ...u, out_: 0, val: [0, 0, p.fuel, 0] });
          gl.colorMask(true, true, true, true);
        }
        clip(this.dye.a);
        this.run("put", this.dye.a, { ...u, out_: 0, val: [p.heat, p.smoke, p.push, 0] });
      }
    }
    this.puts.length = n;
    const fr = this.front;
    if (fr) {
      fr.far += fr.speed * h;
      fr.speed = Math.max(140, fr.speed * Math.exp(-h * 1.5));
      fr.left *= Math.exp(-h * 3.4);
      if (fr.left < 0.04 || fr.far > Math.max(this.wm, this.hm)) this.front = null;
      else {
        const wide = 2.5 + fr.far * 0.03, r = (fr.far + wide * 3) / this.wm, rv = (fr.far + wide * 3) / this.hm, t2 = this.vel.a;
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.scissor(Math.max(0, Math.floor((fr.u - r) * t2.w)), Math.max(0, Math.floor((fr.v - rv) * t2.h)), Math.ceil(2 * r * t2.w) + 1, Math.ceil(2 * rv * t2.h) + 1);
        this.run("front", t2, { mid: [fr.u, fr.v], size, far: fr.far, wide, knock: 45 * fr.left });
        if (this.solid && fr.v - this.base < fr.far / this.hm) {
          const out2 = Math.sqrt(Math.max(0, fr.far * fr.far - ((fr.v - this.base) * this.hm) ** 2)) / this.wm, d = this.dye.a;
          for (let side = -1; side <= 1; side += 2) {
            const pu = fr.u + side * out2, pv = this.base + 1.4 / this.hm, pr = 2.2 + fr.far * 0.02;
            gl.scissor(Math.max(0, Math.floor((pu - pr * 3 / this.wm) * d.w)), Math.max(0, Math.floor((pv - pr * 3 / this.hm) * d.h)), Math.ceil(pr * 6 / this.wm * d.w) + 1, Math.ceil(pr * 6 / this.hm * d.h) + 1);
            this.run("put", d, { a: [pu, pv], b: [pu, pv], size, r: pr, set: 0, rough: 0.8, sharp: 1, seed: (pu * 57.3 + this.time * 9.1) % 100, out_: 0, val: [0.12 * fr.left, 0, 0, 1.1 * fr.left] });
          }
        } else if (this.walled && this.floor) {
          const cx = this.ax + (fr.u - 0.5) * this.wm, cy = this.ay + (fr.v - this.base) * this.hm, d = this.dye.a, pr = 2.2 + fr.far * 0.02, f = this.floor;
          if (Math.abs(f(cx) - cy) < fr.far) for (let side = -1; side <= 1; side += 2) {
            let px = NaN, py = 0;
            for (let o = 1.5; o <= fr.far; o += 1.5) {
              const x = cx + side * o, y = f(x);
              if (Math.hypot(x - cx, y - cy) >= fr.far) {
                px = x;
                py = y + 1.4;
                break;
              }
            }
            if (Number.isNaN(px)) continue;
            const pu = this.u(px, py), pv = this.v(px, py);
            gl.scissor(Math.max(0, Math.floor((pu - pr * 3 / this.wm) * d.w)), Math.max(0, Math.floor((pv - pr * 3 / this.hm) * d.h)), Math.ceil(pr * 6 / this.wm * d.w) + 1, Math.ceil(pr * 6 / this.hm * d.h) + 1);
            this.run("put", d, { a: [pu, pv], b: [pu, pv], size, r: pr, set: 0, rough: 0.8, sharp: 1, seed: (pu * 57.3 + this.time * 9.1) % 100, out_: 0, val: [0.12 * fr.left, 0, 0, 1.1 * fr.left] });
          }
        }
      }
    }
    this.lamp += (bright - this.lamp) * (1 - Math.exp(-h / (bright > this.lamp ? 0.2 : 0.8)));
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    const shift2 = [0, 0], windy = this.follows ? 1 : 0;
    let blow = 0;
    if (this.follows) {
      const sw = this.big * this.wm, sh = this.big * this.hm, sx = (this.owx * this.uy - this.owy * this.ux) / sw, sy = (this.owx * this.ux + this.owy * this.uy) / sh;
      shift2[0] = Math.round(sx * this.gx) / this.gx;
      shift2[1] = Math.round(sy * this.gy) / this.gy;
      const rx = (sx - shift2[0]) * sw, ry = (sy - shift2[1]) * sh;
      this.owx = rx * this.uy + ry * this.ux;
      this.owy = -rx * this.ux + ry * this.uy;
      this.dx -= shift2[0] * this.wm;
      this.dy -= shift2[1] * this.hm;
      this.h0 = h;
      blow = Math.hypot(this.rvx, this.rvy) / this.big;
    } else if (this.panned) {
      const cells = Math.round(this.panned / cell);
      if (cells) {
        const by = cells / this.gx;
        shift2[0] = -by;
        this.ax += cells * cell;
        this.panned -= cells * cell;
        this.pannedBy += cells;
        for (const p of this.puts) {
          p.ax -= by;
          p.bx -= by;
        }
        if (this.front) this.front.u -= by;
      }
    }
    const drift = [this.dx, this.dy], rising = LIFT * a * (this.follows ? 0.35 : 1), D = this.dial, cools = D.cool > 0 ? D.cool : B.cool;
    this.zone = this.rects;
    if (this.zone) gl.enable(gl.SCISSOR_TEST);
    this.run("spin", this.curl, { vel: this.vel.a });
    this.run("force", this.vel.b, { vel: this.vel.a, curl: this.curl, dye: this.dye.a, dt: h, swirl: SWIRL * (0.3 + 0.7 * a) * D.wild, lift: rising, sink: K2.sink * D.falls, rise: K2.rise, carry: this.carried, hush: HUSH, boil: BOIL * (0.3 + 0.7 * a) * D.wild, rough: 1.6 * (0.25 + 0.75 * a) * D.wild, gale: GALE * blow * Math.max(0, D.wild - 1), drift, time: this.time, size });
    this.swap(this.vel);
    this.run("spread", this.div, { vel: this.vel.a, dye: this.dye.a, cell });
    this.run("ease", this.prs.b, { src: this.prs.a, keep: 0.8 });
    this.swap(this.prs);
    for (let i = 0; i < ROUNDS; i++) {
      this.run("press", this.prs.b, { prs: this.prs.a, div: this.div, coarse: COARSE });
      this.swap(this.prs);
    }
    this.run("level", this.vel.b, { prs: this.prs.a, vel: this.vel.a, coarse: COARSE });
    this.swap(this.vel);
    this.run("move", this.vel.b, { vel: this.vel.a, dye: this.dye.a, per, shift: shift2, windy, dt: h, slow: K2.slow * a, keep: Math.exp(-h * (0.06 + 0.4 * a)), fade: Math.exp(-h * FADE), rate: BURN * (0.25 + 0.75 * a), catch_: CATCH, rich: RICH });
    this.swap(this.vel);
    this.run("carry", this.dye.b, { vel: this.vel.a, dye: this.dye.a, per, size, shift: shift2, drift, windy, gush: D.gush * (1 - a) * h / 0.12, gushy: D.gush * (1 - a), thaw: Math.exp(-h / (K2.thaw * D.lasts)), melt: K2.melt / D.lasts * h, time: this.time, dt: h, mixing: B.mix * a, wet: B.wet * a, swell: B.swell / 0.12, carry: this.carried, hush: HUSH, bloom: 0.5 * this.carried * h / 0.12, yield_: HEAT, room: ROOM / 0.12, cool: B.quench * B.cool / cools * h, soot: B.makes * (0.35 + 0.65 * a), sooty: this.sooty ? 1 : 0, keep: [Math.exp(-h / cools), Math.exp(-h / (D.thin + (K2.stays - D.thin) * a)), Math.exp(-h / 0.12), Math.exp(-h / (1.2 + (CLOUDS.smoke.stays - 1.2) * a))] });
    this.swap(this.dye);
    this.run("light", this.lightmap, { dye: this.dye.a, grid, size, drift, frost: FROST, time: this.time, lit: K2.lit, lamp: this.lamp, lampAt: this.walled ? [this.lampU, this.lampV] : [0.5, this.solid ? this.base : 0], lump: K2.lump, lumpy: K2.lumpy, shadow: K2.shadow });
    if (this.sooty) this.run("dusk", this.duskmap, { dye: this.dye.a, grid, size });
    this.sense();
    this.zone = null;
    this.steps++;
    return true;
  }
  // Size the canvas to the screen (w by h CSS px at dpr), capped at MOST pixels, and clear it. Returns false if
  // there is nothing to draw on.
  begin(w, h, dpr) {
    this.used = false;
    this.dirty[0] = this.dirty[1] = 1e9;
    this.dirty[2] = this.dirty[3] = -1e9;
    if (!this.ok) return false;
    const gl = this.gl, d = dpr * Math.min(1, Math.sqrt(MOST / Math.max(1, w * dpr * h * dpr))), cw = Math.max(1, Math.round(w * d)), ch = Math.max(1, Math.round(h * d));
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    if (gl.drawingBufferWidth !== cw || gl.drawingBufferHeight !== ch) return false;
    this.cw = cw;
    this.ch = ch;
    this.dpr = d;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return true;
  }
  // scissor to a screen-space box; false if it is off screen
  box(x0, y0, x1, y1) {
    const gl = this.gl, d = this.dpr;
    x0 = Math.max(0, Math.floor(x0 * d));
    x1 = Math.min(this.cw, Math.ceil(x1 * d));
    y0 = Math.max(0, Math.floor(y0 * d));
    y1 = Math.min(this.ch, Math.ceil(y1 * d));
    if (x1 <= x0 || y1 <= y0) return false;
    const m = this.dirty;
    m[0] = Math.min(m[0], x0);
    m[1] = Math.min(m[1], y0);
    m[2] = Math.max(m[2], x1);
    m[3] = Math.max(m[3], y1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.cw, this.ch);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, this.ch - y1, x1 - x0, y1 - y0);
    return true;
  }
  // Draw the fire as cam sees it. cols: the flame's six colours, coolest to hottest.
  draw(cam, cols) {
    if (!this.ok || this.live <= 0) return;
    this.timed("draw", () => this.drawn(cam, cols));
  }
  drawn(cam, cols) {
    const gl = this.gl;
    const det = cam.m11 * cam.m22 - cam.m12 * cam.m21, i11 = cam.m22 / det, i12 = -cam.m12 / det, i21 = -cam.m21 / det, i22 = cam.m11 / det;
    const sw = this.big * this.wm, sh = this.big * this.hm, A = this.uy / sw, B = -this.ux / sw, D = this.ux / sh, E = this.uy / sh;
    const ux = A * i11 + B * i21, uy = A * i12 + B * i22, vx = D * i11 + E * i21, vy = D * i12 + E * i22;
    const m = this.m;
    m[0] = ux;
    m[1] = vx;
    m[2] = 0;
    m[3] = uy;
    m[4] = vy;
    m[5] = 0;
    m[8] = 1;
    m[6] = 0.5 - (this.ax * this.uy - this.ay * this.ux) / sw - ux * cam.tx - uy * cam.ty;
    m[7] = this.base - (this.ax * this.ux + this.ay * this.uy) / sh - vx * cam.tx - vy * cam.ty;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 4; i++) {
      const du = ((i & 1) - 0.5) * sw, dv = ((i >> 1) - this.base) * sh, wx = this.ax + this.uy * du + this.ux * dv, wy = this.ay - this.ux * du + this.uy * dv;
      const sx = cam.m11 * wx + cam.m12 * wy + cam.tx, sy = cam.m21 * wx + cam.m22 * wy + cam.ty;
      x0 = Math.min(x0, sx);
      x1 = Math.max(x1, sx);
      y0 = Math.min(y0, sy);
      y1 = Math.max(y1, sy);
    }
    const d = this.dpr;
    if (Math.min(this.cw, Math.ceil(x1 * d)) <= Math.max(0, Math.floor(x0 * d)) || Math.min(this.ch, Math.ceil(y1 * d)) <= Math.max(0, Math.floor(y0 * d))) {
      this.unseen++;
      return;
    }
    this.unseen = 0;
    const spots = [];
    if (!this.rects) spots.push([x0, y0, x1, y1]);
    else for (const r of this.rects) {
      let sx0 = Infinity, sy0 = Infinity, sx1 = -Infinity, sy1 = -Infinity;
      for (let i = 0; i < 4; i++) {
        const u = Math.min(1, r[i & 1 ? 2 : 0] * TILE / this.gx), v = Math.min(1, r[i >> 1 ? 3 : 1] * TILE / this.gy), du = (u - 0.5) * sw, dv = (v - this.base) * sh, wx = this.ax + this.uy * du + this.ux * dv, wy = this.ay - this.ux * du + this.uy * dv;
        const sx = cam.m11 * wx + cam.m12 * wy + cam.tx, sy = cam.m21 * wx + cam.m22 * wy + cam.ty;
        sx0 = Math.min(sx0, sx);
        sx1 = Math.max(sx1, sx);
        sy0 = Math.min(sy0, sy);
        sy1 = Math.max(sy1, sy);
      }
      spots.push([Math.max(x0, sx0 - 1), Math.max(y0, sy0 - 1), Math.min(x1, sx1 + 1), Math.min(y1, sy1 + 1)]);
    }
    this.spots = spots;
    gl.disable(gl.BLEND);
    for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) this.flat[i * 3 + k] = cols[i][k] / 255;
    this.run("draw", null, { dye: this.dye.a, lightmap: this.lightmap, duskmap: this.duskmap, res: [this.cw, this.ch], grid: [this.gx * this.fine, this.gy * this.fine], lgrid: [this.gx * this.fine / LIGHT, this.gy * this.fine / LIGHT], size: [this.wm, this.hm], drift: [this.dx, this.dy], frost: FROST, dpr: this.dpr, time: this.time, bands: this.burns.bands, lit: this.cloud.lit, lump: this.cloud.lump, lumpy: this.cloud.lumpy, steps: Math.max(2, Math.round(this.cloud.steps)), glowing: this.cloud.glow, dark: this.cloud.dark, pale: this.cloud.pale, to: m, cols: this.flat, lineA: this.cloud.line, lineB: CLOUDS.smoke.line, line: LINE, shock: this.front ? [this.front.u, this.front.v, this.front.far, this.front.left] : [0, 0, 0, 0] });
    this.spots = null;
    gl.disable(gl.SCISSOR_TEST);
    this.used = true;
  }
  // Draw an engine flame from its heat grid (gw by gh cells, nozzle at the middle of row `row`). (a11, a21) is one
  // cell across on screen, (a12, a22) one cell along, nozzle at (x, y). cols: six RGB colours, 0 to 1. gd, gsin, gcos:
  // ground distance along the axis in cells, and its orientation. False if unsupported; the caller draws the bitmap.
  flame(heat, gw, gh, row, a11, a21, a12, a22, x, y, cols, alpha, gd, gsin, gcos) {
    if (!this.ok || !this.smoothFloats) return false;
    const gl = this.gl;
    let t2 = this.grids.get(heat);
    gl.activeTexture(gl.TEXTURE0);
    if (!t2) {
      t2 = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t2);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, gw, gh);
      this.grids.set(heat, t2);
    }
    gl.bindTexture(gl.TEXTURE_2D, t2);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gw, gh, gl.RED, gl.FLOAT, heat);
    const det = a11 * a22 - a12 * a21, m = this.m;
    if (Math.abs(det) < 1e-9) return true;
    m[0] = a22 / det / gw;
    m[3] = -a12 / det / gw;
    m[6] = 0.5 - (a22 * x - a12 * y) / det / gw;
    m[1] = -a21 / det / gh;
    m[4] = a11 / det / gh;
    m[7] = row / gh - (-a21 * x + a11 * y) / det / gh;
    m[2] = 0;
    m[5] = 0;
    m[8] = 1;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 4; i++) {
      const lx = ((i & 1) - 0.5) * gw, ly = (i >> 1) * gh - row, sx = a11 * lx + a12 * ly + x, sy = a21 * lx + a22 * ly + y;
      x0 = Math.min(x0, sx);
      x1 = Math.max(x1, sx);
      y0 = Math.min(y0, sy);
      y1 = Math.max(y1, sy);
    }
    if (!this.box(x0, y0, x1, y1)) return true;
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    this.run("jet", null, { heat: { t: t2, f: null, w: gw, h: gh }, res: [this.cw, this.ch], grid: [gw, gh], dpr: this.dpr, bands: JET, alpha, time: this.clock, row, cut: new Float32Array([gcos > 0.05 ? gd : 1e9, gsin, gcos]), to: m, cols });
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    this.used = true;
    return true;
  }
  clock = 0;
  // animation clock for the flame streaks, independent of the simulation
  tick(dt) {
    this.clock = (this.clock + dt) % 1e3;
  }
};
var LINE = new Float32Array([0.655, 0.71, 0.725]);

// src/game/fx.ts
var SMOKE = 0;
var DUST = 1;
var FIRE = 2;
var SPARK = 3;
var GAS = 4;
var GRIT = 5;
var EMBER = 6;
var MAX = 2600;
var PIECES = 38;
var WRECK_BURN = 4.5;
var WRECKS = 480;
function half(pts, qx, qy, nx, ny) {
  const out2 = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], da = (a[0] - qx) * nx + (a[1] - qy) * ny, db = (b[0] - qx) * nx + (b[1] - qy) * ny;
    if (da >= 0) out2.push(a);
    if (da >= 0 !== db >= 0) {
      const t2 = da / (da - db);
      out2.push([a[0] + (b[0] - a[0]) * t2, a[1] + (b[1] - a[1]) * t2]);
    }
  }
  return out2;
}
var areaOf = (pts) => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
};
function shatter(pts, size, out2, vary = 0, depth = 0) {
  if (pts.length < 3) return;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const w = x1 - x0, h = y1 - y0, long = Math.max(w, h);
  if (long <= size * (1 - vary + 2 * vary * Math.random()) || depth > 8) {
    if (areaOf(pts) > 0.06) out2.push(pts);
    return;
  }
  const a = (w > h ? 0 : Math.PI / 2) + (Math.random() - 0.5), nx = Math.cos(a), ny = Math.sin(a), off = (Math.random() - 0.5) * long * 0.3, qx = (x0 + x1) / 2 + nx * off, qy = (y0 + y1) / 2 + ny * off;
  shatter(half(pts, qx, qy, nx, ny), size, out2, vary, depth + 1);
  shatter(half(pts, qx, qy, -nx, -ny), size, out2, vary, depth + 1);
}
var dot = (stops) => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at3, col] of stops) r.addColorStop(at3, col);
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return c;
};
var Fx = class {
  x = new Float32Array(MAX);
  y = new Float32Array(MAX);
  vx = new Float32Array(MAX);
  vy = new Float32Array(MAX);
  age = new Float32Array(MAX);
  life = new Float32Array(MAX);
  size = new Float32Array(MAX);
  grow = new Float32Array(MAX);
  kind = new Uint8Array(MAX);
  n = 0;
  wx = new Float32Array(MAX);
  wy = new Float32Array(MAX);
  // ember target: the air velocity it relaxes toward
  sprite = [
    dot([[0, "rgba(182,180,178,0.3)"], [0.45, "rgba(160,158,158,0.2)"], [0.78, "rgba(140,140,144,0.06)"], [1, "rgba(120,120,128,0)"]]),
    dot([[0, "rgba(150,142,132,0.2)"], [0.5, "rgba(128,120,112,0.09)"], [1, "rgba(110,104,98,0)"]]),
    dot([[0, "rgba(255,250,224,1)"], [0.25, "rgba(255,214,110,0.9)"], [0.6, "rgba(238,110,40,0.42)"], [1, "rgba(120,30,20,0)"]]),
    dot([[0, "rgba(255,244,214,1)"], [0.4, "rgba(255,190,90,0.7)"], [1, "rgba(255,120,40,0)"]]),
    dot([[0, "rgba(238,242,246,0.5)"], [0.45, "rgba(226,232,238,0.24)"], [1, "rgba(214,220,228,0)"]]),
    dot([[0, "rgba(168,150,128,0.42)"], [0.5, "rgba(146,130,112,0.2)"], [1, "rgba(124,110,96,0)"]])
  ];
  pieces = [];
  surf = { d: 0, nx: 0, ny: 1 };
  rings = [];
  flash = 0;
  shake = 0;
  quality = 1;
  fluid = false;
  // true when fire.ts draws fire and smoke, so none are spawned here
  // Darkness 0..1. In the dark a cold piece's outline shows only as much as lit() (0..1) lights its position.
  dark = 0;
  lit = () => 0;
  add(kind2, x, y, vx, vy, life, size, grow) {
    if (this.n >= MAX) return;
    const i = this.n++;
    this.kind[i] = kind2;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.age[i] = 0;
    this.life[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
  }
  step(dt, w) {
    const { x, y, vx, vy, age, life, size, grow, kind: kind2 } = this, S2 = this.surf, ux = 0, uy = 1, rho = w.rho, g = w.g;
    for (let i = this.n - 1; i >= 0; i--) {
      age[i] += dt;
      if (age[i] >= life[i]) {
        const j = --this.n;
        if (i !== j) {
          x[i] = x[j];
          y[i] = y[j];
          vx[i] = vx[j];
          vy[i] = vy[j];
          age[i] = age[j];
          life[i] = life[j];
          size[i] = size[j];
          grow[i] = grow[j];
          kind2[i] = kind2[j];
          this.wx[i] = this.wx[j];
          this.wy[i] = this.wy[j];
        }
        continue;
      }
      const k = kind2[i];
      if (k === SPARK) {
        vx[i] -= ux * g * dt;
        vy[i] -= uy * g * dt;
        const d = Math.exp(-rho * 0.5 * dt);
        vx[i] *= d;
        vy[i] *= d;
      } else if (k === EMBER) {
        const q = 1 - Math.exp(-grow[i] * dt);
        vx[i] += (this.wx[i] - vx[i]) * q - ux * g * dt;
        vy[i] += (this.wy[i] - vy[i]) * q - uy * g * dt;
      } else if (k === GAS) {
        const d = Math.exp(-(0.3 + rho * 3.2) * dt);
        vx[i] = vx[i] * d - ux * g * 0.05 * rho * dt;
        vy[i] = vy[i] * d - uy * g * 0.05 * rho * dt;
      } else if (k === GRIT) {
        const d = Math.exp(-(0.6 + rho * 1.6) * dt);
        vx[i] = vx[i] * d - ux * g * 0.12 * dt;
        vy[i] = vy[i] * d - uy * g * 0.12 * dt;
      } else if (k === FIRE) {
        const d = Math.exp(-(1.2 + rho * 2.5) * dt);
        vx[i] = vx[i] * d + ux * rho * 7 * dt;
        vy[i] = vy[i] * d + uy * rho * 7 * dt;
      } else {
        const d = Math.exp(-(0.25 + rho * 1.3) * dt);
        vx[i] = vx[i] * d + ux * (rho * 1.3 - (1 - Math.min(1, rho)) * g * 0.4) * dt;
        vy[i] = vy[i] * d + uy * (rho * 1.3 - (1 - Math.min(1, rho)) * g * 0.4) * dt;
      }
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      if (k !== EMBER) size[i] += grow[i] * dt;
      if (w.surface(x[i], y[i], S2).d < size[i] * 0.3) {
        const vn = vx[i] * S2.nx + vy[i] * S2.ny, lift = size[i] * 0.3 - S2.d;
        x[i] += S2.nx * lift;
        y[i] += S2.ny * lift;
        if (vn < 0) {
          const b = k === SPARK || k === EMBER ? 1.35 : 1;
          vx[i] -= S2.nx * vn * b;
          vy[i] -= S2.ny * vn * b;
        }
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
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].t += dt;
      if (this.rings[i].t > 0.9) this.rings.splice(i, 1);
    }
    this.flash *= Math.exp(-dt * 7);
    this.shake *= Math.exp(-dt * 4.5);
  }
  // Advances a wreck piece by h seconds. Gravity is multiplied by the draw scale so oversized pieces still appear to
  // fall at the right rate; air barely slows them. At the ground a piece is a rigid body: its lowest corner takes the
  // hit, so nothing sinks, and the impulse there bounces it (less than it came down), applies friction and spins it,
  // so it tumbles, lands on an edge, rocks and lies flat. Still on two corners for 0.25 s, it comes to rest.
  fall(d, w, h) {
    const S2 = this.surf, g = w.g * d.k, drag = Math.exp(-w.rho * 0.04 * h);
    d.vx *= drag;
    d.vy = (d.vy - g * h) * drag;
    d.x += d.vx * h;
    d.y += d.vy * h;
    d.a += d.w * h;
    if (w.surface(d.x, d.y, S2).d > d.rad * d.k + 3) {
      d.calm = 0;
      return;
    }
    const c = Math.cos(d.a), s = Math.sin(d.a), pts = d.pts, k = d.k;
    let low = Infinity, lx = 0, ly = 0, down = 0, ux = 0, uy = 1;
    for (let j = 0; j < pts.length; j += 2) {
      const ox = (pts[j] * c + pts[j + 1] * s) * k, oy = (-pts[j] * s + pts[j + 1] * c) * k, up = w.surface(d.x + ox, d.y + oy, S2).d;
      if (up < 0.15 * k && S2.ny > 0.2) down++;
      if (up < low) {
        low = up;
        lx = ox;
        ly = oy;
        ux = S2.nx;
        uy = S2.ny;
      }
    }
    if (low < 0) {
      if (uy > 0.2) d.contactTime += h;
      d.x -= ux * low;
      d.y -= uy * low;
      const cvx = d.vx + d.w * ly, cvy = d.vy - d.w * lx, vn = cvx * ux + cvy * uy;
      if (vn < 0) {
        const I = 0.3 * d.rad * d.rad * k * k, rn = lx * uy - ly * ux, j = -(1 + (vn < -2.5 * k ? d.bounce : 0)) * vn / (1 + rn * rn / I);
        const tx = uy, ty = -ux, rt = lx * ty - ly * tx, jt = Math.max(-0.55 * j, Math.min(0.55 * j, -(cvx * tx + cvy * ty) / (1 + rt * rt / I))), Jx = ux * j + tx * jt, Jy = uy * j + ty * jt;
        d.vx += Jx;
        d.vy += Jy;
        d.w = (d.w - (lx * Jy - ly * Jx) / I) * 0.985;
        if (j > 14 * k && d.hot > 0.15) for (let i = 0; i < 2; i++) this.add(SPARK, d.x + lx, d.y + ly, d.vx * 0.4 + tx * (Math.random() - 0.5) * 26 * k + ux * Math.random() * 14 * k, d.vy * 0.4 + ty * (Math.random() - 0.5) * 26 * k + uy * Math.random() * 14 * k, 0.25 + Math.random() * 0.4, 0.8 * k, 0);
      }
      if (down >= 2) {
        const ease = Math.exp(-h * 3.5);
        d.vx *= ease;
        d.vy *= ease;
        d.w *= Math.exp(-h * 5);
      }
    }
    d.calm = Math.hypot(d.vx, d.vy) < 1.5 * k && Math.abs(d.w) < 1.2 && down >= 2 ? d.calm + h : 0;
    if (d.calm > 0.25 || low < 0 && uy > 0.2 && d.contactTime > 14) {
      d.rest = true;
      d.vx = d.vy = d.w = 0;
      if (d.burns && d.settledFor === 0) d.fuel = Math.max(d.fuel, WRECK_BURN);
    }
  }
  // Vents gas at (x, y) in direction (dx, dy) from a body moving at (vx, vy). In air it's a jet that slows and spreads
  // within a second or so; in vacuum it bursts out wide and fast and thins away.
  vent(x, y, dx, dy, vx, vy, rho, n, speed, size) {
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
  explode(at3, body, mass, ux, uy, scale2, big = 1, aloft = false) {
    const q = this.quality, rnd = Math.random, B = scale2 * big, soft = !this.fluid;
    if (soft) for (let i = 0; i < 150 * q * scale2; i++) {
      const a = rnd() * Math.PI * 2, sp = Math.pow(rnd(), 0.7) * 62 * B;
      this.add(FIRE, at3.x + (rnd() - 0.5) * 8 * big, at3.y + (rnd() - 0.5) * 8 * big, Math.cos(a) * sp + ux * 14 * big, Math.sin(a) * sp + uy * 14 * big, 0.45 + rnd() * 1.1, (2.5 + rnd() * 4.5) * B, 7 * B);
    }
    for (let i = 0; i < 110 * q * scale2; i++) {
      const a = rnd() * Math.PI * 2, sp = (30 + rnd() * 120) * B;
      this.add(SPARK, at3.x, at3.y, Math.cos(a) * sp + ux * 40 * big, Math.sin(a) * sp + uy * 40 * big, 0.7 + rnd() * 1.6, (0.9 + rnd() * 0.9) * big, 0);
    }
    if (soft) for (let i = 0; i < 70 * q * scale2; i++) {
      const a = rnd() * Math.PI * 2, sp = rnd() * 26 * B;
      this.add(SMOKE, at3.x + (rnd() - 0.5) * 10 * big, at3.y + (rnd() - 0.5) * 10 * big, Math.cos(a) * sp + ux * 9 * big, Math.sin(a) * sp + uy * 9 * big, 1.6 + rnd() * 2.4, (3 + rnd() * 5) * B, 4 * B);
    }
    if (soft && !aloft) for (let i = 0; i < 90 * q * scale2; i++) {
      const dir = rnd() < 0.5 ? -1 : 1, sp = 10 + rnd() * 70;
      this.add(DUST, at3.x, at3.y, -uy * dir * sp + ux * rnd() * 12, ux * dir * sp + uy * rnd() * 12, 1.5 + rnd() * 2.5, 3 + rnd() * 4, 7);
    }
    if (soft) this.rings.push({ x: at3.x, y: at3.y, t: 0, size: 190 * B });
    this.flash = Math.max(this.flash, 0.85 * Math.min(1, scale2));
    this.shake = Math.max(this.shake, 16 * scale2);
    if (!body || !mass) return;
    const c = Math.cos(at3.a), n = Math.sin(at3.a), all = body.polys.reduce((sum, q2) => sum + q2.area, 0), most2 = Math.max(14, Math.min(PIECES, Math.round(all / 14))), room = most2;
    if (this.pieces.length + room > WRECKS) this.pieces.splice(0, this.pieces.length + room - WRECKS);
    const chunks = [], bits = [], rest = [];
    for (const poly of body.polys) shatter(poly.pts, 9, chunks);
    chunks.sort((p, q2) => areaOf(q2) - areaOf(p));
    chunks.forEach((chunk, i) => {
      if (i === 0) bits.push(chunk);
      else if (i < 3) {
        const parts = [];
        shatter(chunk, i === 1 ? 7 : 5, parts);
        parts.sort((p, q2) => areaOf(q2) - areaOf(p));
        if (parts.length) bits.push(parts[0]);
        for (const p of parts.slice(1)) shatter(p, 1.8 + 3 * rnd(), rest, 0.4);
      } else shatter(chunk, 1.8 + 3 * rnd() ** 1.5, rest, 0.4);
    });
    const chiefs = bits.length;
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1)), t2 = rest[i];
      rest[i] = rest[j];
      rest[j] = t2;
    }
    bits.push(...rest.slice(0, Math.max(0, room - chiefs)));
    let burning = 0;
    for (let at0 = 0; at0 < bits.length; at0++) {
      const bit = bits[at0];
      let mx = 0, my = 0, rad = 0;
      for (const [px, py] of bit) {
        mx += px / bit.length;
        my += py / bit.length;
      }
      const path2 = new Path2D(), pts = new Float32Array(bit.length * 2);
      bit.forEach(([px, py], i) => {
        pts[i * 2] = px - mx;
        pts[i * 2 + 1] = py - my;
        rad = Math.max(rad, Math.hypot(px - mx, py - my));
        if (i) path2.lineTo(px - mx, py - my);
        else path2.moveTo(px - mx, py - my);
      });
      path2.closePath();
      const bx = mx - mass.cx, by = my - mass.cy, wx = bx * c + by * n, wy = -bx * n + by * c, away = Math.hypot(wx, wy) || 1;
      let pvx, pvy;
      if (aloft) {
        const turn = (rnd() - 0.5) * 1.1, tc = Math.cos(turn), ts = Math.sin(turn), sp = (18 + rnd() * 30) * Math.pow(3 / Math.max(0.8, rad), 0.9) * big;
        pvx = (wx / away * tc - wy / away * ts) * sp;
        pvy = (wx / away * ts + wy / away * tc) * sp;
      } else {
        const side = (wx * uy - wy * ux) / away + (rnd() - 0.5) * 1.3 < 0 ? -1 : 1, chief = at0 < chiefs, blown = !chief && rnd() < 0.2;
        const out2 = side * (chief ? 3 + rnd() * 9 : blown ? 55 + rnd() * 95 : (2 + rnd() * 12) * Math.max(0.7, Math.min(1.3, Math.pow(2.2 / rad, 0.4)))) * big, lift = (chief ? 4 + rnd() * 5 : blown ? 8 + rnd() * 20 : 5 + rnd() * 9) * big;
        pvx = uy * out2 + ux * lift;
        pvy = -ux * out2 + uy * lift;
      }
      this.pieces.push({ path: path2, pts, rad, x: at3.x + wx * big, y: at3.y + wy * big, vx: at3.vx * 0.2 + pvx, vy: at3.vy * 0.2 + pvy, a: at3.a, w: (rnd() - 0.5) * 14 / Math.max(0.7, rad / 1.5), hot: 0.7 + rnd() * 0.5, rest: false, settledFor: 0, k: big, bounce: 0.25 + rnd() * 0.22, calm: 0, contactTime: 0, opacity: 1, burns: (at0 === 0 || rnd() < 0.34) && ++burning <= 14, fuel: 5 + rnd() * 9 });
    }
  }
  // Draws to the screen, with the context at one unit per CSS pixel; the pass behind the rocket comes first. Smoke,
  // dust and fire are soft, numerous and overlapping: drawn directly at retina size that's tens of millions of pixels
  // a frame. So they go to a layer at LOW scale, composited over the view once, which soft particles survive
  // unharmed. Sparks are small and sharp, so they're drawn directly.
  layer = document.createElement("canvas");
  lg = this.layer.getContext("2d");
  // The ground changed (a crater at x, r metres across), so pieces resting on it fall again. Only those: waking every
  // piece on the course made each of them rock, and relit the burning ones, on every crash anywhere.
  wake(x, r) {
    for (const d of this.pieces) if (d.rest && Math.abs(d.x - x) <= r + d.rad * d.k + 2) {
      d.rest = false;
      d.calm = 0;
      d.contactTime = 0;
    }
  }
  draw(g, cam, front) {
    const { x, y, vx, vy, age, life, size, grow, kind: kind2, sprite, layer, lg } = this, LOW = 0.3, lw = Math.max(1, Math.ceil(cam.w * LOW)), lh = Math.max(1, Math.ceil(cam.h * LOW));
    if (layer.width !== lw || layer.height !== lh) {
      layer.width = lw;
      layer.height = lh;
    }
    lg.globalCompositeOperation = "source-over";
    lg.globalAlpha = 1;
    lg.clearRect(0, 0, lw, lh);
    lg.globalCompositeOperation = g.globalCompositeOperation = front ? "lighter" : "source-over";
    let soft = false;
    for (let i = 0; i < this.n; i++) {
      const k = kind2[i];
      const hard = k === SPARK || k === EMBER;
      if ((k === FIRE || hard) !== front) continue;
      const sx = cam.m11 * x[i] + cam.m12 * y[i] + cam.tx, sy = cam.m21 * x[i] + cam.m22 * y[i] + cam.ty, r = Math.max(hard ? 1 : 1.5, size[i] * cam.k * 1.6);
      if (sx < -r || sy < -r || sx > cam.w + r || sy > cam.h + r) continue;
      const a = age[i] / life[i];
      if (hard && this.fluid) {
        const rx = vx[i] - (cam.vx ?? 0), ry = vy[i] - (cam.vy ?? 0), T = k === EMBER ? 0.05 : 0.035;
        let tx = (cam.m11 * rx + cam.m12 * ry) * T, ty = (cam.m21 * rx + cam.m22 * ry) * T;
        const len = Math.hypot(tx, ty), up = len < 2 ? 2 / (len || 1) : 1;
        if (len < 2) {
          tx = len ? tx * up : 2;
          ty *= up;
        }
        let bx = 0, by = 0;
        if (k === EMBER) {
          const ax = (this.wx[i] - vx[i]) * grow[i] * T * T * 0.5 * up, ay = (this.wy[i] - vy[i]) * grow[i] * T * T * 0.5 * up;
          bx = cam.m11 * ax + cam.m12 * ay;
          by = cam.m21 * ax + cam.m22 * ay;
        }
        g.globalAlpha = (1 - a) * (1 - a * a);
        g.strokeStyle = a < 0.3 ? "#fff4d6" : a < 0.65 ? "#ffb85a" : "#ff8a3a";
        g.lineWidth = Math.max(k === EMBER ? 1.3 : 1, Math.min(2.4, r * 0.4));
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(sx, sy);
        if (k === EMBER) g.quadraticCurveTo(sx - tx / 2, sy - ty / 2, sx - tx + bx, sy - ty + by);
        else g.lineTo(sx - tx, sy - ty);
        g.stroke();
        continue;
      }
      if (hard) {
        g.globalAlpha = 1 - a;
        g.drawImage(sprite[SPARK], sx - r, sy - r, r * 2, r * 2);
        continue;
      }
      const q = Math.max(1, r * LOW);
      lg.globalAlpha = k === FIRE ? (1 - a) * (1 - a) : k === GAS ? Math.min(1, a * 20) * (1 - a) ** 1.6 : Math.min(1, a * 8) * (1 - a) * 0.9;
      lg.drawImage(sprite[k], sx * LOW - q, sy * LOW - q, q * 2, q * 2);
      soft = true;
    }
    g.globalAlpha = 1;
    g.lineCap = "butt";
    if (soft) {
      g.imageSmoothingEnabled = true;
      g.drawImage(layer, 0, 0, lw, lh, 0, 0, lw / LOW, lh / LOW);
    }
    g.globalAlpha = 1;
    if (!front) return;
    g.globalCompositeOperation = "source-over";
    for (const d of this.pieces) {
      const sx = cam.m11 * d.x + cam.m12 * d.y + cam.tx, sy = cam.m21 * d.x + cam.m22 * d.y + cam.ty;
      if (sx < -80 || sy < -80 || sx > cam.w + 80 || sy > cam.h + 80) continue;
      const s = Math.max(cam.k * d.k, 0.5);
      g.save();
      g.transform(cam.m11 / cam.k * s, cam.m21 / cam.k * s, cam.m12 / cam.k * s, cam.m22 / cam.k * s, sx, sy);
      g.rotate(-d.a);
      g.lineWidth = 1 / s;
      g.fillStyle = "#0b0b0b";
      const h = Math.min(1, d.hot);
      g.strokeStyle = `rgb(${Math.round(120 + 135 * h)},${Math.round(128 + 13 * h)},${Math.round(131 - 76 * h)})`;
      const seen2 = this.dark > 0 ? 1 - this.dark * (1 - Math.max(Math.min(1, d.hot / 0.25), this.lit(d.x, d.y))) : 1;
      g.globalAlpha = d.opacity;
      g.fill(d.path);
      g.globalAlpha = (0.55 + 0.3 * h) * d.opacity * seen2;
      if (g.globalAlpha > 4e-3) g.stroke(d.path);
      g.restore();
    }
    g.globalAlpha = 1;
    for (const ring of this.rings) {
      const sx = cam.m11 * ring.x + cam.m12 * ring.y + cam.tx, sy = cam.m21 * ring.x + cam.m22 * ring.y + cam.ty, t2 = ring.t / 0.9, r = Math.max(2, ring.size * (1 - (1 - t2) ** 3) * cam.k);
      g.globalAlpha = (1 - t2) * 0.7;
      g.strokeStyle = "#fff1d0";
      g.lineWidth = 1 + 3 * (1 - t2);
      g.beginPath();
      g.arc(sx, sy, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
};

// src/game/gas.ts
var WRITTEN2 = {
  // On the pad and after landing: amount, how long it hangs, how fast it falls.
  padMuch: 0,
  padLasts: 1,
  padFalls: 1,
  // Climbing: amount, trail length, fall rate, and how much nearby air is dragged up with the rocket.
  climbMuch: 0,
  climbLasts: 0.3,
  climbFalls: 1.5,
  climbClings: 0.25,
  // Vents in vacuum: speed multiplier, amount, spread, lifetime in seconds.
  spaceSpeed: 3.2,
  spaceMuch: 0.7,
  spaceSpread: 1.6,
  spaceLasts: 0.7,
  // Vapour cone: amount, size, and start offset from the nose as a share of body length (negative is ahead of it).
  coneMuch: 0.15,
  coneSize: 1,
  coneAt: -0.025,
  // Re-entry: heat, thickness on the shield, streak lifetime in seconds, turbulence, blow-back speed (0 matches ground
  // speed, 1 matches the capsule's drawn scale), width past the shoulders, spark count.
  entryHeat: 0.15,
  entryThick: 0.4,
  entryStreak: 0.2,
  entryWild: 10.9,
  entryRush: 1,
  entryWide: 1.4,
  entrySparks: 1.8
};
var GAS2 = { ...WRITTEN2 };

// src/game/plume.ts
var STAGES = ["pad", "climb", "space"];
var LAG = 0.25;
var HEATS = [0.05, 0.15, 0.3, 0.45, 0.65, 0.95];
var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
var FLAME = [[64, 26, 18], [140, 50, 22], [222, 100, 30], [246, 146, 50], [255, 200, 105], [255, 244, 204]];
var BLUE = [[38, 32, 93], [98, 119, 236], [90, 196, 247], [218, 140, 220], [240, 130, 88], [252, 239, 137]];
var PALE = [[40, 52, 110], [86, 120, 210], [124, 163, 235], [162, 196, 249], [205, 226, 255], [244, 249, 255]];
var GAS3 = [[70, 84, 120], [123, 141, 180], [172, 189, 223], [204, 218, 243], [233, 240, 252], [255, 255, 255]];
var look = (n, cols) => ({ ...n, cols: cols.map((c) => [...c]) });
var MAIN = {
  id: "main",
  w: 128,
  h: 256,
  sc: 1,
  rev: 0,
  nozzle: { up: 12.5, down: 5, glow: 1, col: [255, 214, 150] },
  look: {
    pad: look({ len: 9.2, wide: 3.4, at: 0.53, end: 0.9, flare: 1.85, pinch: 0.39, fade: 0.73, rag: 0.68, flutter: 4.85, body: 0.29, core: 0.95, coreLen: 0.62, coreWide: 0.8, coreTaper: 0.7, shock: 1.7, gap: 1.9, reach: 0.85, alpha: 1 }, FLAME),
    climb: look({ len: 11, wide: 2.4, at: 0.65, end: 6.1, flare: 5, pinch: 0.18, fade: 0.55, rag: 0.22, flutter: 5, body: 0.34, core: 2, coreLen: 0.49, coreWide: 1.25, coreTaper: 0.04, shock: 2.9, gap: 2, reach: 0.79, alpha: 1 }, FLAME),
    space: look({ len: 8.1, wide: 3, at: 0.46, end: 3.9, flare: 0.9, pinch: 0, fade: 0.76, rag: 0.69, flutter: 3.3, body: 0.32, core: 0.64, coreLen: 0.34, coreWide: 0.73, coreTaper: 0.06, shock: 2.35, gap: 1.9, reach: 0.81, alpha: 1 }, BLUE)
  }
};
var VAC = {
  id: "vac",
  w: 64,
  h: 128,
  sc: 0.6,
  rev: 0,
  nozzle: { up: 8, down: 4, glow: 0.8, col: [255, 214, 150] },
  look: {
    pad: look({ len: 11.7, wide: 3.2, at: 1, end: 6.7, flare: 5, pinch: 0, fade: 0.51, rag: 0.24, flutter: 5, body: 0.45, core: 2, coreLen: 0.75, coreWide: 1.5, coreTaper: 1, shock: 5, gap: 2.8, reach: 0.52, alpha: 0.75 }, PALE),
    climb: look({ len: 8.8, wide: 3.95, at: 1, end: 1.6, flare: 2.3, pinch: 0, fade: 0.75, rag: 0.41, flutter: 2.5, body: 0.42, core: 1.85, coreLen: 0.77, coreWide: 0.8, coreTaper: 0.7, shock: 3.55, gap: 1.9, reach: 0.85, alpha: 0.75 }, PALE),
    space: look({ len: 8, wide: 3.6, at: 1, end: 3.6, flare: 5, pinch: 0, fade: 0.93, rag: 0, flutter: 0, body: 0.4, core: 0.92, coreLen: 0.45, coreWide: 1.5, coreTaper: 0.69, shock: 0.5, gap: 1.9, reach: 0.85, alpha: 0.75 }, PALE)
  }
};
var JET2 = {
  id: "jet",
  w: 32,
  h: 56,
  sc: 0.35,
  rev: 0,
  nozzle: { up: 8, down: 3, glow: 0.5, col: [255, 214, 150] },
  look: {
    pad: look({ len: 7.5, wide: 1.95, at: 0.05, end: 1.9, flare: 3.9, pinch: 0, fade: 0.72, rag: 0.32, flutter: 1.8, body: 0.51, core: 0.95, coreLen: 0.85, coreWide: 0.8, coreTaper: 0.7, shock: 4.35, gap: 2.4, reach: 1, alpha: 0.6 }, GAS3),
    climb: look({ len: 5.1, wide: 1.3, at: 0.4, end: 0.8, flare: 2, pinch: 0, fade: 0.35, rag: 0.32, flutter: 1.8, body: 0.36, core: 0.95, coreLen: 0.62, coreWide: 0.8, coreTaper: 0.7, shock: 2.5, gap: 1.9, reach: 0.85, alpha: 0.6 }, GAS3),
    space: look({ len: 5, wide: 2.45, at: 0.79, end: 3.4, flare: 3.75, pinch: 0, fade: 0.32, rag: 0.1, flutter: 1, body: 0.24, core: 0.95, coreLen: 0.62, coreWide: 0.8, coreTaper: -0.22, shock: 0, gap: 1.9, reach: 0.85, alpha: 0.7 }, GAS3)
  }
};
var KINDS2 = { main: MAIN, vac: VAC, jet: JET2 };
var NOZZLE_ROW = 8;
var PIXEL = false;
var Plume = class {
  kind;
  W;
  H;
  canvas;
  ctx;
  img;
  u32;
  lut = new Uint32Array(256);
  luts = [];
  rev = -1;
  mf = -1;
  mv = -1;
  heat;
  prev;
  tmp;
  // For fire.ts, which redraws the plume sharp: displayed heat, the six colours blended between stages, and opacity.
  get shown() {
    return this.prev;
  }
  six = new Float32Array(18);
  alpha = 1;
  time = 0;
  full = 0.8;
  // For 17 points from nozzle to tail: the angle in radians between the current heading and the one each was
  // emitted at; the previous heading; and each point's resulting sideways offset in cells.
  turn = new Float32Array(17);
  last = NaN;
  off = new Float32Array(17);
  lit = false;
  // anything left to draw
  picture = true;
  // false skips the canvas update while the GPU draws the flame from `shown`
  get tailOffset() {
    return this.off[14];
  }
  // displacement near the flame tip, in plume cells
  L = 0;
  // current length, in cells
  dust = 0;
  // how hard it hits the ground, 0..1
  quality = 1;
  // speck-count multiplier, lowered when frames run long
  constructor(kind2) {
    this.kind = kind2;
    this.W = kind2.w;
    this.H = kind2.h;
    this.canvas = document.createElement("canvas");
    this.canvas.width = kind2.w;
    this.canvas.height = kind2.h;
    this.ctx = this.canvas.getContext("2d");
    this.img = this.ctx.createImageData(kind2.w, kind2.h);
    this.u32 = new Uint32Array(this.img.data.buffer);
    const n = kind2.w * kind2.h;
    this.heat = new Float32Array(n);
    this.prev = new Float32Array(n);
    this.tmp = new Float32Array(n);
  }
  // Heat to colour: 256 steps over heat 0..1.3, interpolated between a Look's six colours, or stepped when PIXEL.
  table(l) {
    const out2 = new Uint32Array(256), s = l.cols, last2 = HEATS.length - 1;
    for (let i = 0; i < 256; i++) {
      const h = i / 255 * 1.3;
      let k = -1;
      for (let j = 0; j <= last2; j++) if (h >= HEATS[j]) k = j;
      if (k < 0) continue;
      const a = s[k], b = s[Math.min(last2, k + 1)], t2 = PIXEL || k === last2 ? 0 : clamp((h - HEATS[k]) / (HEATS[k + 1] - HEATS[k]), 0, 1);
      const al = PIXEL ? 1 : clamp((h - HEATS[0]) / 0.2, 0, 1) * clamp(l.alpha, 0, 1);
      const c = (x) => Math.round(a[x] + (b[x] - a[x]) * t2);
      out2[i] = (Math.round(al * 255) << 24 | c(2) << 16 | c(1) << 8 | c(0)) >>> 0;
    }
    return out2;
  }
  // Rebuilds the stage-blended colour table only when the blend moves by 0.02 or a Look changes.
  tint(f, v) {
    const fresh2 = this.rev !== this.kind.rev;
    if (fresh2) {
      this.rev = this.kind.rev;
      this.luts = STAGES.map((st) => this.table(this.kind.look[st]));
    }
    if (!fresh2 && Math.abs(f - this.mf) < 0.02 && Math.abs(v - this.mv) < 0.02) return;
    this.mf = f;
    this.mv = v;
    const lp = this.kind.look.pad, lc = this.kind.look.climb, ls = this.kind.look.space, mid = (a, b, c) => {
      const m = a + (b - a) * f;
      return m + (c - m) * v;
    };
    for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) this.six[i * 3 + k] = mid(lp.cols[i][k], lc.cols[i][k], ls.cols[i][k]) / 255;
    this.alpha = clamp(mid(lp.alpha, lc.alpha, ls.alpha), 0, 1);
    const [P, C, S2] = this.luts;
    for (let i = 0; i < 256; i++) {
      const p = P[i], c = C[i], s = S2[i], m = (sh) => {
        const a = (p >>> sh & 255) + ((c >>> sh & 255) - (p >>> sh & 255)) * f;
        return Math.round(a + ((s >>> sh & 255) - a) * v);
      };
      this.lut[i] = (m(24) << 24 | m(16) << 16 | m(8) << 8 | m(0)) >>> 0;
    }
  }
  // Adds a speck's heat to the grid: bilinear over four cells, or, where the plume is wide and specks are sparse, a
  // pyramid R cells each way so it reads as gas instead of dots.
  splat(x, y, v, R = 0) {
    const W = this.W, H2 = this.H, h = this.heat;
    if (R > 0) {
      const x02 = Math.round(x), y02 = Math.round(y), q = R + 1, k = v / (q * q * q * q);
      for (let dy = -R; dy <= R; dy++) {
        const yy = y02 + dy;
        if (yy < 1 || yy >= H2 - 1) continue;
        const wy = (q - Math.abs(dy)) * k;
        for (let dx = -R; dx <= R; dx++) {
          const xx = x02 + dx;
          if (xx >= 1 && xx < W - 1) h[yy * W + xx] += wy * (q - Math.abs(dx));
        }
      }
      return;
    }
    const x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H2 - 1) return;
    const fx = x - x0, fy = y - y0, i = y0 * W + x0;
    h[i] += v * (1 - fx) * (1 - fy);
    h[i + 1] += v * fx * (1 - fy);
    h[i + W] += v * (1 - fx) * fy;
    h[i + W + 1] += v * fx * fy;
  }
  // Called every frame with the world heading in radians. Emitted gas advances along the direction it was thrown;
  // gas leaving this frame is spread between the old and new heading.
  curve(theta, dt) {
    const n = 16, t2 = this.turn, d = Number.isNaN(this.last) ? 0 : Math.atan2(Math.sin(this.last - theta), Math.cos(this.last - theta)), shift2 = Math.min(n, dt / LAG * n);
    this.last = theta;
    if (Math.abs(d) > 0.8) {
      t2.fill(0);
      return;
    }
    for (let k = n; k >= 0; k--) {
      const q = k - shift2;
      if (q <= 0) t2[k] = shift2 > 0 ? d * (k / shift2) : 0;
      else {
        const i = Math.floor(q), f = q - i;
        t2[k] = (i >= n ? t2[n] : t2[i] + (t2[i + 1] - t2[i]) * f) + d;
      }
    }
  }
  // t: throttle 0..1. vac: blend from the climb Look to the space Look, 0..1 (how thin the air is). fast: blend from
  // the pad Look to the climb Look, 0..1 (how close to flying speed). Ground, when near: gd cells from the nozzle along
  // the ground normal, which in grid space is gcos along the axis and gsin across it. cut: exhaust that reaches the
  // ground stops there instead of spreading, and fire.ts carries it on.
  step(t2, vac, fast, gd, gsin, gcos, cut = false) {
    const { W, H: H2, heat, prev, tmp } = this, sc = this.kind.sc, f = clamp(fast, 0, 1), v = clamp(vac, 0, 1);
    this.dust = 0;
    if (t2 < 0.02 && !this.lit) return;
    heat.fill(0);
    this.time++;
    this.tint(f, v);
    this.full = t2 > 0.98 ? Math.min(1.25, this.full + 0.45 / 300) : Math.max(0.8, this.full - 0.45 / 12);
    if (t2 >= 0.02) {
      const P = this.kind.look.pad, C = this.kind.look.climb, S2 = this.kind.look.space;
      const mix = (k) => {
        const a = P[k] + (C[k] - P[k]) * f;
        return a + (S2[k] - a) * v;
      };
      const pulse = 1 + Math.sin(this.time * 0.35) * 0.05 * (1.2 - t2) + (Math.random() - 0.5) * 0.12 * (1.3 - t2);
      const w100 = clamp((t2 - 0.85) / 0.15, 0, 1), mouth = 12.8 * sc, half2 = mouth / 2;
      const L = mix("len") * mouth * (0.08 + 0.92 * t2) * pulse * (1 + (this.full - 1) * w100);
      const belly = 1 + (mix("wide") - 1) * (0.35 + 0.65 * t2), at3 = clamp(mix("at"), 0.05, 1), tip = mix("end") * clamp((t2 - 0.15) / 0.6, 0, 1);
      const flare = Math.max(0.3, mix("flare")), pinch = clamp(mix("pinch"), 0, 0.9);
      const width = (a) => {
        let w;
        if (a < at3 || at3 >= 1) w = 1 + (belly - 1) * (1 - Math.pow(1 - Math.min(1, a / at3), flare));
        else {
          const u = (a - at3) / (1 - at3);
          w = belly + (tip - belly) * u * u * (3 - 2 * u);
        }
        if (pinch > 0) {
          const q = a / 0.06;
          w *= 1 - pinch * q * Math.exp(1 - q);
        }
        return half2 * Math.max(0.05, w);
      };
      const nBase = Math.floor(200 + t2 * 900), n = Math.floor(nBase * Math.min(sc * sc, 3) * this.quality), nCore = Math.floor(n * 0.4), nSheath = Math.max(1, n - nCore);
      const fade = clamp(mix("fade"), 0.05, 1), rag = clamp(mix("rag"), 0, 0.9), wobble = mix("flutter"), bright = 0.7 + 0.3 * t2, body = mix("body"), core = mix("core"), tm = this.time;
      const coreL = L * mix("coreLen") * (0.7 + 0.3 * t2), coreW = half2 * mix("coreWide"), taper = mix("coreTaper");
      const peak = Math.pow(clamp((t2 - 0.25) / 0.75, 0, 1), 1.3) * Math.max(0, mix("shock")), gap = Math.max(2, mix("gap") * mouth * (0.58 + 0.42 * t2)), far = clamp(mix("reach"), 0, 1);
      const cx = W / 2, hit = gcos > 0.05 ? gd / gcos : Infinity, near = gd < L * 1.3, ti = -hit * gsin;
      this.L = L;
      const off = this.off, turn = this.turn;
      off[0] = 0;
      for (let k = 0; k < 16; k++) off[k + 1] = off[k] + Math.tan(clamp((turn[k] + turn[k + 1]) / 2, -0.7, 0.7)) * (L / 16);
      const sway = (a) => {
        const q = clamp(a, 0, 1) * 16, i = Math.min(15, q | 0);
        return off[i] + (off[i + 1] - off[i]) * (q - i);
      };
      if (isFinite(hit) && hit > -4) this.dust = clamp((L - hit) / (L * 0.6), 0, 1) * Math.min(1, t2 * 1.5);
      for (let i = 0; i < n; i++) {
        let lat, along, hot, R = 0;
        if (i < nCore) {
          const a = Math.random(), wc = coreW * (taper >= 0 ? Math.max(0.08, 1 - taper * a) : 1 - taper * (belly - 1) * a);
          along = a * coreL;
          lat = (Math.random() + Math.random() - 1) * wc + (Math.random() - 0.5) * a * wobble;
          hot = core * bright * Math.pow(1 - a, 1.4) * wc * coreL / nCore;
        } else {
          const xi = Math.random() * 2 - 1, reach = 1 - rag * (0.5 + 0.3 * Math.sin(xi * 5.3 + tm * 0.11) + 0.2 * Math.sin(xi * 11.9 - tm * 0.19));
          const a = Math.random() * reach, u = Math.max(0, (a / reach - (1 - fade)) / fade), w = width(a);
          along = a * L;
          lat = xi * w + (Math.random() - 0.5) * 2 * a * wobble;
          hot = body * bright * (1 - 0.45 * a) * (1 - u * u) * (1 - 0.4 * xi * xi) * Math.pow(half2 / Math.max(half2, w), 0.3) * 2 * w * L * reach / nSheath;
          R = w > 30 ? 5 : w > 21 ? 4 : w > 14 ? 3 : w > 9 ? 2 : w > 6.5 ? 1 : 0;
        }
        if (peak > 0) lat *= 1 - 0.16 * Math.min(1, peak) * (1 - along / L) * Math.cos(2 * Math.PI * along / gap);
        let px = lat + sway(along / L), py = along;
        if (near) {
          const deep = py * gcos + px * gsin - gd;
          if (deep >= 0 && cut) continue;
          if (deep >= 0) {
            const tc = px * gcos - py * gsin, to = tc + (tc >= ti ? 1 : -1) * (deep * 1.2 + Math.random() * 2), up = gd - 1 - Math.random() * 2.5;
            px = gcos * to + gsin * up;
            py = -gsin * to + gcos * up;
          }
        }
        this.splat(cx + px, NOZZLE_ROW + py, hot * (0.8 + Math.random() * 0.4), R);
      }
      if (peak > 0.02) for (let kk = 1; kk <= 80; kk++) {
        const dd = gap * kk * Math.max(0.55, 1 - 0.03 * kk);
        if (dd > L * far || dd > hit - 2) break;
        const fd = peak * (0.1 + (0.02 - 0.1) * Math.min(1, dd / L)), w = Math.max(1.4, width(dd / L) * 0.5), hy = gap * 0.38;
        for (let yy = -Math.ceil(hy * 1.6); yy <= Math.ceil(hy * 0.9); yy++) {
          const hw = yy <= 0 ? w * Math.pow(Math.max(0, (yy + hy * 1.6) / (hy * 1.6)), 0.8) : w * Math.sqrt(Math.max(0, 1 - (yy / (hy * 0.9)) ** 2));
          if (hw < 0.4) continue;
          for (let xx = -Math.ceil(hw); xx <= Math.ceil(hw); xx++) this.splat(cx + xx + sway(dd / L), NOZZLE_ROW + dd + yy, 1.5 * fd * Math.pow(Math.max(0, 1 - Math.abs(xx) / (hw + 0.5)), 0.7) * (0.55 + 0.45 * (yy + hy * 1.6) / (hy * 2.5)));
        }
      }
      for (let y = 1; y < H2 - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) tmp[i] = heat[i] * 0.4 + (heat[i - 1] + heat[i + 1] + heat[i - W] + heat[i + W]) * 0.12 + (heat[i - W - 1] + heat[i - W + 1] + heat[i + W - 1] + heat[i + W + 1]) * 0.03;
      heat.set(tmp);
    }
    const lut = this.lut, out2 = this.u32, keep = 0.45 + 0.33 * v;
    let any = false;
    for (let i = 0; i < heat.length; i++) {
      const h = heat[i] * (1 - keep) + prev[i] * keep;
      prev[i] = h;
      const c = PIXEL ? h + BAYER[((i / W | 0) & 3) * 4 + (i % W & 3)] * 0.07 : h;
      if (c < 0.05) {
        out2[i] = 0;
        continue;
      }
      any = true;
      out2[i] = lut[c >= 1.3 ? 255 : c * 196.15 | 0];
    }
    this.lit = any;
    if (this.picture && (any || t2 >= 0.02)) this.ctx.putImageData(this.img, 0, 0);
  }
  clear() {
    this.turn.fill(0);
    this.last = NaN;
    this.heat.fill(0);
    this.prev.fill(0);
    this.u32.fill(0);
    this.lit = false;
    this.ctx.clearRect(0, 0, this.W, this.H);
  }
};

// src/game/paint.ts
var FOG = { height: 164, base: 10, upper: 13, middle: 90, remaining: 3, lift: 32, blur: 90, glow: 8, soft: 97 };
var tile = null;
function grainTile() {
  if (tile?.grain === LOOK.grain) return tile.c;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ng = c.getContext("2d"), px = ng.createImageData(128, 128);
  for (let i = 0; i < px.data.length; i += 4) {
    px.data[i] = px.data[i + 1] = px.data[i + 2] = 255;
    px.data[i + 3] = Math.round(Math.random() * LOOK.grain);
  }
  ng.putImageData(px, 0, 0);
  tile = { c, grain: LOOK.grain };
  return c;
}
var LOOK = { ridgeTop: 0.81, ridgeFoot: 0.54, ridgeTopEnd: 0.97, ridgeFootEnd: 0.92, ridgeTopGrey: 15, ridgeFootGrey: 26, ridgeEdge: 0.07, caveDark: 0.87, caveFade: 60, grain: 2 };
var DARK = { all: 1, most: 1, dusk: 20, dawn: 20, reach: 124, every: 2, edge: 1.5, bright: 0.89, stays: 3.3, light: 99, warmth: 1.15, lamp: 1.3 };
var RAYS = 360;
var STARS = 0.25;
var EDGE = "#c3cdd0";
var BG = "#0b0b0b";
var LINE2 = "#a7b5b9";
var HILL = "#000";
var YELLOW = "#ffd60a";
var AMBER = "255,159,10";
var GO = "52,199,89";
var DULL = [96, 14, 8];
var RED = [226, 72, 24];
var WIDER = 1.25;
var TALLER = 1.16;
var CELL = 0.6;
var MOST2 = 1280;
var TALL = { booster: 5.3, capsule: 1.1, mercury: 1.1 };
function outlineSpan(c) {
  const b = c.body;
  let y0 = Infinity;
  for (const T of b.thrusters) if (!T.side) y0 = Math.min(y0, T.y);
  if (!Number.isFinite(y0)) y0 = b.minY;
  return { y0, top: Math.min(b.maxY, y0 + b.core * (TALL[c.kind] ?? 0.93)) };
}
var Painter = class {
  // starry: optional canvas for the stars, under the haze, scrolling at STARS of ground speed
  constructor(back, front, wake2, starry) {
    this.back = back;
    this.front = front;
    this.starry = starry;
    this.wake = new HeatWake(wake2);
    this.sky = back.getContext("2d");
    this.g = front.getContext("2d");
    this.look = this.lookOf(this.cur);
  }
  fx = new Fx();
  g;
  sky;
  w = 0;
  h = 0;
  dpr = 1;
  sw = 0;
  scroll = 0;
  // px; view offset in a world wider than the view (multiplayer; 0 solo)
  looks = /* @__PURE__ */ new Map();
  cur = CRAFTS.apollo;
  look;
  hills = new Path2D();
  // a course's far ridge, scrolling at half speed (none outside courses)
  ridge = null;
  rock = null;
  hollows = [];
  // rock over each cave, and each cave's dark interior
  fire = null;
  gpu = false;
  owed = 0;
  win = { x0: 0, y0: 0, cell: 1, gx: 2, gy: 2 };
  cells = new Uint8Array(4);
  airAt = 0;
  // requested centre of the air window in a wide world
  vac = new Plume(VAC);
  jets = [new Plume(JET2), new Plume(JET2)];
  hot = new Float32Array(4);
  flame = MAIN.look.pad.cols;
  cam = { m11: K, m12: 0, m21: 0, m22: -K, tx: 0, ty: 0, k: K, w: 0, h: 0, vx: 0, vy: 0 };
  t = 0;
  sheet = 0;
  ship = null;
  vents = [];
  thr0 = 0;
  peakU = 0;
  cutAt = -99;
  land = null;
  pad = null;
  surf = { d: 0, nx: 0, ny: 1, pad: false };
  // ground and air for loose debris (fx.ts)
  world = {
    g: G,
    rho: RHO,
    surface: (x, y, out2) => {
      if (this.land) {
        const s = surfaceAt(this.land, this.pad, x, y, this.surf);
        out2.d = s.d;
        out2.nx = s.nx;
        out2.ny = s.ny;
      } else {
        out2.d = 1e9;
        out2.nx = 0;
        out2.ny = 1;
      }
      return out2;
    }
  };
  wake;
  // Multiplayer: other players' rockets as last heard, set by the page each frame, with their names.
  others = [];
  ui = 1;
  // course px per window px: names above rockets are scaled by it to stay 11 px on screen at any zoom
  ready = false;
  // the local player pressed R; draws a check after their name
  deep = 0;
  // progress through the course, 0 to 1; the far ridge changes with it
  dim = 0;
  // darkness, 0 to 1, when flying to a night pad (eased by page.ts)
  pings = [];
  pinged = -Infinity;
  pingsMade = 0;
  // sonar pings so far; the page plays a sound for each new one
  // Sonar dots found this flight (x, y, pad; three per dot), and the course map from every flight that landed on a
  // pad (x, y, pad, light-up time; four per dot), which stays lit.
  mapped = [];
  wasOn = "launch";
  charted = [];
  chartedAt = /* @__PURE__ */ new Set();
  simple = false;
  // multiplayer: every rocket drawn as a plain outline
  cold = new Float32Array(4);
  // switch the current craft, building its look on first use
  flying(c) {
    if (c === this.cur) return;
    this.cur = c;
    this.look = this.lookOf(c);
  }
  lookOf(c) {
    const had = this.looks.get(c);
    if (had) return had;
    const look3 = { parts: c.drawing.shapes.map((list) => list.map((s) => ({ path: new Path2D(s.d), src: s.d, fill: s.fill, stroke: s.stroke, opacity: s.opacity, closed: /z\s*$/i.test(s.d) }))), alone: null, dish: [], outline: new Float64Array(0) };
    if (c.kind === "capsule") this.shield(c, look3, c.drawing.shapes[CAPSULE_PART.capsule]);
    look3.outline = this.outlineOf(c, look3);
    this.looks.set(c, look3);
    return look3;
  }
  // The capsule's base ring: the lowest closed four-point stroke, if it is a thin band. Its lower edge is bowed into
  // a heat-shield curve starting a third of the way down each side.
  shield(c, look3, list) {
    let best = -1, low = -Infinity, top = Infinity, pts = [];
    list.forEach((sh, i) => {
      if (!sh.stroke || !/z\s*$/i.test(sh.d)) return;
      const p = [...sh.d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]), y12 = Math.max(...p.map((q) => q[1]));
      top = Math.min(top, ...p.map((q) => q[1]));
      if (p.length === 4 && y12 >= low) {
        low = y12;
        best = i;
        pts = p;
      }
    });
    if (best < 0) return;
    const y0 = Math.min(...pts.map((q) => q[1])), y1 = low, up = pts.filter((q) => q[1] < (y0 + y1) / 2).sort((a, b) => a[0] - b[0]), dn = pts.filter((q) => q[1] >= (y0 + y1) / 2).sort((a, b) => a[0] - b[0]);
    if (up.length !== 2 || dn.length !== 2 || y1 - y0 > (y1 - top) * 0.25) return;
    const f = 0.3, yr = y0 + (y1 - y0) * f, xl = up[0][0] + (dn[0][0] - up[0][0]) * f, xr = up[1][0] + (dn[1][0] - up[1][0]) * f, mx = (xl + xr) / 2, cy = 2 * y1 - yr, D = c.drawing;
    look3.alone = look3.parts[CAPSULE_PART.capsule].map((d, i) => i === best ? { ...d, path: new Path2D(`M${up[0][0]} ${y0}L${up[1][0]} ${y0}L${xr} ${yr}Q${mx} ${cy} ${xl} ${yr}Z`) } : d);
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, x = (1 - u) * (1 - u) * xr + 2 * u * (1 - u) * mx + u * u * xl, y = (1 - u) * (1 - u) * yr + 2 * u * (1 - u) * cy + u * u * yr;
      look3.dish.push([(x - D.cx) * D.scale, (D.feet - y) * D.scale]);
    }
  }
  // convex hull in the craft's frame, anticlockwise; for the capsule, the dish replaces the flat ring's corners
  outlineOf(c, look3) {
    const b = c.body, p = [], dish = look3.dish.length > 0;
    for (let i = 0; i < b.hull.length; i += 2) if (!dish || b.hull[i + 1] > b.minY + 0.05) p.push([b.hull[i], b.hull[i + 1]]);
    if (dish) p.push(...look3.dish);
    p.sort((a, c2) => a[0] - c2[0] || a[1] - c2[1]);
    const turn = (o, a, c2) => (a[0] - o[0]) * (c2[1] - o[1]) - (a[1] - o[1]) * (c2[0] - o[0]);
    const lo = [], hi = [];
    for (const q of p) {
      while (lo.length >= 2 && turn(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
      lo.push(q);
    }
    for (let i = p.length - 1; i >= 0; i--) {
      const q = p[i];
      while (hi.length >= 2 && turn(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
      hi.push(q);
    }
    return Float64Array.from(lo.slice(0, -1).concat(hi.slice(0, -1)).flat());
  }
  // outline at height y in the craft's frame: centre and half-width
  across(y) {
    const O = this.look.outline;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < O.length; i += 2) {
      const j = (i + 2) % O.length, x0 = O[i], y0 = O[i + 1], x1 = O[j], y1 = O[j + 1];
      if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
      const x = x0 + (y - y0) / (y1 - y0) * (x1 - x0);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    return lo > hi ? [0, 0] : [(lo + hi) / 2, (hi - lo) / 2];
  }
  dirAt(s, dx, dy) {
    const c = Math.cos(s.a), n = Math.sin(s.a), l = Math.hypot(dx, dy) || 1;
    return [(dx * c + dy * n) / l, (-dx * n + dy * c) / l];
  }
  // sw: sky width, as wide as the world; the page slides it under the view
  resize(w, h, dpr, sw = w) {
    this.wake.clear();
    this.w = this.cam.w = w;
    this.h = this.cam.h = h;
    this.dpr = dpr;
    this.sw = sw;
    this.front.width = Math.round(w * dpr);
    this.front.height = Math.round(h * dpr);
    this.sd = Math.min(dpr, 16384 / Math.max(1, sw));
    this.back.width = Math.round(sw * this.sd);
    this.back.height = Math.round(h * this.sd);
    if (this.starry) {
      this.starry.width = Math.round((w + (sw - w) * STARS) * dpr);
      this.starry.height = Math.round(h * dpr);
    }
  }
  sd = 1;
  // sky canvas pixels per CSS px
  backed = null;
  // course the backdrop was built for
  dispose() {
    this.wake.dispose();
    this.fire?.dispose();
    this.fire = null;
  }
  // terrain cratered at x, r metres across: rebuild its path and the air's walls; the sky glow is left as is
  dent(l, x, r) {
    this.arcs = /* @__PURE__ */ new WeakMap();
    this.fx.wake(x, r);
    const h = this.h, n = l.top.length - 1, hills = new Path2D();
    hills.moveTo(-40, h + 40);
    for (let i = -40; i <= n + 40; i += 2) hills.lineTo(i, h - l.top[Math.min(n, Math.max(0, i))] * l.k);
    hills.lineTo(Math.max(this.w, n) + 40, h + 40);
    hills.closePath();
    this.hills = hills;
    this.walls(this.pad);
  }
  // Rebuild the static layers on a new game or resize. The terrain profile also bounds the air simulation.
  backdrop(l) {
    const w = this.w, h = this.h, n = l.top.length - 1, fresh2 = l !== this.backed;
    this.land = this.backed = l;
    const hills = new Path2D();
    hills.moveTo(-40, h + 40);
    for (let i = -40; i <= n + 40; i += 2) hills.lineTo(i, h - l.top[Math.min(n, Math.max(0, i))] * l.k);
    hills.lineTo(Math.max(w, n) + 40, h + 40);
    hills.closePath();
    this.hills = hills;
    this.depth(l);
    this.drawSky();
    const wide = l.w * l.k > w + 1, wm = (wide ? w / l.k : l.w) * WIDER, cell = Math.max(CELL, wm / MOST2), gx = 2 * Math.ceil(wm / cell / 2), gy = 2 * Math.ceil(l.h * TALLER / (wm / gx) / 2), hm = gy * (wm / gx);
    if (fresh2) {
      this.mapped = [];
      this.found.clear();
      this.charted = [];
      this.chartedAt.clear();
      this.pings = [];
      this.fx.pieces.length = 0;
    }
    this.fire?.dispose();
    const F = this.fire = new Fire(gx, gy, 2);
    F.timing = this.timed;
    this.fx.fluid = F.ok;
    this.airAt = wide ? (this.scroll + w / 2) / l.k : l.w / 2;
    F.place(this.airAt, hm / 2, 0, 1, wm, hm, false, 1, 0, 0, "dust");
    F.floor = (x) => heightAt(l, x);
    this.win = { x0: this.airAt - wm / 2, y0: 0, cell: wm / gx, gx, gy };
    this.cells = new Uint8Array(gx * gy);
    this.walls(this.pad);
  }
  depth(l) {
    this.ridge = null;
    this.rock = null;
    this.hollows = [];
    if (!l.course) return;
    const h = this.h, n = l.top.length - 1;
    if (l.roof && l.cap && l.caves) {
      const rock = new Path2D(), k = l.k, roof = l.roof, cap = l.cap;
      for (const c of l.caves) {
        const i0 = Math.ceil(c.x0 * k), i1 = Math.min(n - 1, Math.floor(c.x1 * k)), dark = new Path2D();
        rock.moveTo(i0, h - roof[i0] * k);
        for (let i = i0 + 1; i <= i1; i++) rock.lineTo(i, h - roof[i] * k);
        for (let i = i1; i >= i0; i--) rock.lineTo(i, h - cap[i] * k);
        rock.closePath();
        dark.moveTo(i0, h - roof[i0] * k);
        for (let i = i0; i <= i1; i++) dark.lineTo(i, h - roof[i] * k);
        dark.lineTo(i1, h + 40);
        dark.lineTo(i0, h + 40);
        dark.closePath();
        this.hollows.push({ path: dark, x0: i0, x1: i1 });
      }
      this.rock = rock;
    }
    let seed2 = 0;
    for (let i = 0; i < n; i += 97) seed2 = seed2 * 31 + Math.round(l.top[i] * 100) >>> 0;
    const rnd = () => {
      seed2 = seed2 * 1664525 + 1013904223 >>> 0;
      return seed2 / 4294967296;
    };
    const span = this.w + Math.max(0, n - this.w) * 0.5 + 80;
    const noise = (every) => {
      const at3 = Array.from({ length: Math.ceil((span + 80) / every) + 2 }, rnd);
      return (x) => {
        const u = (x + 40) / every, i = Math.floor(u), f = u - i, e = f * f * (3 - 2 * f);
        return at3[i] + (at3[i + 1] - at3[i]) * e;
      };
    };
    const broad = noise(520), mid = noise(190), peaks = noise(240), lumpy = noise(70), fine = noise(23), finer = noise(9), rough = noise(640), sharp = noise(900);
    const ridge = new Path2D();
    ridge.moveTo(-40, h + 40);
    for (let x = -40; x <= span; x += 2) {
      const r = 0.15 + 1.35 * rough(x) ** 1.5, p = 1 - (2 * peaks(x) - 1) ** 2;
      let v = h * (0.3 + 0.2 * broad(x) + 0.08 * mid(x)) + h * 0.12 * p ** 2 * sharp(x) ** 2 * (0.5 + mid(x));
      v += r * h * (0.022 * (lumpy(x) - 0.5) + 9e-3 * (fine(x) - 0.5) + 4e-3 * (finer(x) - 0.5));
      ridge.lineTo(x, h - v);
    }
    ridge.lineTo(span, h + 40);
    ridge.closePath();
    this.ridge = ridge;
  }
  relook() {
    this.grained = null;
    this.drawSky();
  }
  // a tuning value changed
  grained = null;
  drawSky() {
    const settings = FOG;
    const l = this.land;
    if (!l) return;
    const g = this.sky, d = this.sd, ds = this.starry ? this.dpr : d, w = this.sw, h = this.h, hills = this.hills;
    const st = this.starry?.getContext("2d") ?? g, sw = this.starry ? this.starry.width / ds : w;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    st.setTransform(ds, 0, 0, ds, 0, 0);
    st.fillStyle = BG;
    st.fillRect(0, 0, sw, h);
    for (let i = 0; i < l.stars.length; i += 5) {
      const [x, y, radius, light, colour] = l.stars.subarray(i, i + 5);
      if (x > sw + 4) continue;
      st.globalAlpha = light;
      st.fillStyle = colour < 0.2 ? "#ffdfbf" : colour > 0.65 ? "#cddfff" : "#f1f4fa";
      if (light > 0.55) {
        st.shadowBlur = 2.8 * ds;
        st.shadowColor = st.fillStyle;
      }
      st.beginPath();
      st.arc(x, y, radius, 0, Math.PI * 2);
      st.fill();
      st.shadowBlur = 0;
    }
    st.globalAlpha = 1;
    g.globalAlpha = 1;
    const crest = h - l.peak * l.k, ceiling = crest - settings.height / 100 * Math.max(180, crest - h * 0.45);
    const soft = settings.soft / 100;
    const ease = (t2) => soft <= 0 ? 1 : 1 - smooth(0, 1, (t2 - (1 - soft)) / soft);
    const ramp = (from, to, at3) => {
      const wash = g.createLinearGradient(0, from, 0, to);
      for (let i = 0; i <= 32; i++) {
        const t2 = i / 32;
        wash.addColorStop(t2, `rgba(255,255,255,${Math.max(0, at3(t2) * ease(t2))})`);
      }
      return wash;
    };
    const mid = settings.middle / 100, left = settings.remaining / 100;
    const upper = (ctx2, alpha) => {
      ctx2.fillStyle = ramp(crest, ceiling, (t2) => alpha * (t2 < mid ? 1 + (left - 1) * (t2 / mid) : left * (1 - (t2 - mid) / (1 - mid))));
      ctx2.fillRect(0, ceiling, w, h - ceiling);
    };
    g.fillStyle = ramp(h, ceiling, (t2) => settings.base / 100 * (1 - t2));
    g.fillRect(0, ceiling, w, h - ceiling);
    upper(g, settings.upper / 100);
    g.save();
    g.translate(0, -settings.lift);
    g.filter = `blur(${settings.blur * d}px)`;
    g.fillStyle = `rgba(255,255,255,${settings.glow / 100})`;
    g.fill(hills);
    if (this.rock) g.fill(this.rock);
    g.restore();
    if (LOOK.grain > 0) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = g.createPattern(grainTile(), "repeat");
      g.fillRect(0, 0, this.back.width, this.back.height);
      g.restore();
    }
  }
  // solid cells in the air: hills and the current pad (call again when a pad appears or goes)
  walls(pad2) {
    this.pad = pad2;
    const l = this.land, W = this.win;
    if (l && this.fire?.ok) this.fire.wall(wallsOf(l, pad2, W.gx, W.gy, W.x0, W.y0, W.cell, this.cells));
  }
  // advance loose debris by dt of game time
  step(dt) {
    this.fx.step(dt, this.world);
  }
  // GPU times (ms) for the air's steps and draws since last asked
  airTiles() {
    return this.fire?.tiles ?? null;
  }
  airMs() {
    const F = this.fire;
    if (!F) return { step: [], draw: [] };
    const got = F.spent;
    F.spent = { step: [], draw: [] };
    return got;
  }
  timed = false;
  timing(on2) {
    this.timed = on2;
    if (this.fire) {
      this.fire.timing = on2;
      this.fire.spent = { step: [], draw: [] };
    }
  }
  // ---- flight events ----
  // Explosion where it struck: the air's blast, thrown out from that surface, and the craft in pieces. At a side of
  // the view there's no surface, so it goes off in the air in all directions and pieces fly straight out.
  explode(s) {
    const l = this.land, F = this.fire, h = s.hit;
    if (!l || !h) return;
    if (h.side) {
      if (F?.ok) {
        F.boom(h.x, h.y, 1, false);
        F.lampAt(h.x, h.y);
        this.flame = MAIN.look.pad.cols;
      }
      this.fx.explode({ x: s.x, y: s.y, vx: s.vx, vy: s.vy, a: s.a }, s.craft.body, s.mass, -h.side, 0, 1, 1, true);
      this.vents.length = 0;
      return;
    }
    const S2 = surfaceAt(l, this.pad, h.x, h.y, this.surf), nx = S2.nx, ny = S2.ny, gx = h.x - nx * S2.d, gy = h.y - ny * S2.d;
    if (F?.ok) {
      F.boom(gx, gy, 1, true, nx, ny);
      F.lampAt(gx, gy);
      this.flame = MAIN.look.pad.cols;
    }
    this.fx.explode({ x: s.x, y: s.y, vx: 0, vy: 0, a: s.a }, s.craft.body, s.mass, nx, ny, 1, 1, false);
    this.vents.length = 0;
  }
  // Gas vented from both sides for a second or two, tapering: after engine cut (with the hiss) and after touchdown.
  gas(what, much = 1) {
    const t2 = this.t, y = this.cur.body.minY + 0.8;
    if (what === "cut") this.vents.push({ from: t2 + 0.5, to: t2 + 1.5, rate: 7 * much, y, down: 0.2, speed: 12, r: 0.7 });
    else {
      this.fire?.wake(3);
      this.vents.push({ from: t2 + 1.1, to: t2 + 2.9, rate: 7, y, down: 0.05, speed: 9, r: 0.6 });
    }
  }
  // Touchdown on a hill: dust thrown out along the ground under each foot, scaled by impact speed. Not called for pads.
  grit(s) {
    const F = this.fire, l = this.land;
    if (!F?.ok || !l) return;
    F.wake(3);
    const hard = clamp(s.came / 6, 0.25, 1);
    for (let i = 0; i < s.craft.legs.length; i++) {
      const bx = s.points[2 * i], by = s.points[2 * i + 1];
      const x = worldX(s, bx, by), y = worldY(s, bx, by), S2 = surfaceAt(l, this.pad, x, y, this.surf), ux = S2.nx, uy = S2.ny, tx = uy, ty = -ux, x0 = x + ux * 0.7, y0 = y + uy * 0.7;
      F.blast(x0, y0, 1.5, 0, 0.8 * hard, 5 * hard, 0, 0.8);
      for (let side = -1; side <= 1; side += 2) F.jet(x0 + tx * side * 0.4, y0 + ty * side * 0.4, x0 + tx * side * 2.6, y0 + ty * side * 2.6, 0.8, tx * side * 13 * hard + ux * 2, ty * side * 13 * hard + uy * 2, 0, 0.75 * hard, 0.6, 0, 0.1);
    }
  }
  // ---- a frame ----
  screen() {
    const d = this.dpr;
    this.g.setTransform(d, 0, 0, d, 0, 0);
  }
  sx(x) {
    return this.cam.m11 * x + this.cam.tx;
  }
  sy(y) {
    return this.cam.m22 * y + this.cam.ty;
  }
  // dt: game time elapsed; t: wall-clock time, for the pad lamp
  frame(dt, l, pad2, s, t2) {
    this.flying(s.craft);
    if (s !== this.ship) {
      this.ship = s;
      this.hot.fill(0);
      this.sheet = 0;
    }
    const g = this.g, d = this.dpr, c = this.cam, { w, h } = this, F = this.fire;
    this.t += dt;
    this.land = l;
    const shake = this.fx.shake;
    c.tx = (Math.random() - 0.5) * shake - this.scroll;
    c.ty = h + (Math.random() - 0.5) * shake;
    this.screen();
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.clearRect(0, 0, w, h);
    if (this.ridge) {
      g.setTransform(d, 0, 0, d, d * (c.tx + this.scroll * 0.5), d * (c.ty - h));
      const haze = g.createLinearGradient(0, h * 0.35, 0, h);
      const L = LOOK, grey = (v2, a) => `rgba(${v2},${v2 + 1},${v2 + 2},${a})`;
      const f = this.deep, top = L.ridgeTop + (L.ridgeTopEnd - L.ridgeTop) * f, foot = L.ridgeFoot + (L.ridgeFootEnd - L.ridgeFoot) * f;
      haze.addColorStop(0, grey(L.ridgeTopGrey, top));
      haze.addColorStop(1, grey(L.ridgeFootGrey, foot));
      if (this.dim > 0) {
        const v2 = Math.round(11 * this.dim);
        g.globalAlpha = this.dim;
        g.fillStyle = `rgb(${v2},${v2},${v2})`;
        g.fill(this.ridge);
      }
      g.globalAlpha = 1 - this.dim;
      g.fillStyle = haze;
      g.fill(this.ridge);
      if (LOOK.grain > 0) {
        if (!this.grained || this.grained.d !== d) {
          const p = g.createPattern(grainTile(), "repeat");
          p.setTransform(new DOMMatrix([1 / d, 0, 0, 1 / d, 0, 0]));
          this.grained = { p, d };
        }
        g.fillStyle = this.grained.p;
        g.fill(this.ridge);
      }
      if (L.ridgeEdge > 0) {
        g.lineWidth = 1;
        g.strokeStyle = `rgba(167,181,185,${L.ridgeEdge})`;
        g.stroke(this.ridge);
      }
    }
    if (this.hollows.length) {
      g.setTransform(d, 0, 0, d, d * c.tx, d * (c.ty - h));
      for (const o of this.hollows) {
        const fade = g.createLinearGradient(o.x0, 0, o.x1, 0), e = Math.min(0.45, Math.max(1e-3, LOOK.caveFade) / (o.x1 - o.x0)), a = LOOK.caveDark;
        fade.addColorStop(0, "rgba(9,10,10,0)");
        fade.addColorStop(e, `rgba(9,10,10,${a})`);
        fade.addColorStop(1 - e, `rgba(9,10,10,${a})`);
        fade.addColorStop(1, "rgba(9,10,10,0)");
        g.fillStyle = fade;
        g.fill(o.path);
      }
    }
    this.fx.draw(g, c, false);
    this.gpu = !!F && F.begin(w, h, d);
    F?.tick(dt);
    this.burn(dt, s);
    if (!s.dead) this.craft(s, l, pad2, dt, true);
    else this.wake.frame(dt, SHIMMER, null);
    this.engines(l, pad2, dt);
    this.lay();
    g.setTransform(d, 0, 0, d, d * c.tx, d * (c.ty - h));
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    if (l.wrecks) this.wrecks(l);
    const v = Math.round(11 * this.dim);
    g.fillStyle = v ? `rgb(${v},${v},${v})` : HILL;
    g.fill(this.hills);
    if (this.rock) g.fill(this.rock);
    if (l.past) for (const p of l.past) this.slab(p, t2, null, l, true);
    if (l.launch.ground) this.slab(l.launch, t2, null, l, true);
    else this.launchDeck(l, t2);
    this.cave = s.dead ? 0 : this.caveAt(l, s);
    this.glowAt.a = 0;
    this.track(s, t2);
    if (Math.max(this.dim, this.cave) > 0.01) this.dark(l, pad2, s, t2);
    this.fx.dark = Math.max(this.dim, this.cave);
    this.fx.lit = this.litAt;
    if (pad2) this.slab(pad2, t2, s, l);
    for (const o of this.others) if (!o.s.dead) this.other(o.s);
    if (!s.dead) {
      this.hull(s);
      this.breathe(s, dt);
      if (F?.ok && F.live > 0.5) this.body(s, F, 0.85);
    }
    this.screen();
    this.fx.draw(g, c, true);
    this.names(s);
    g.globalCompositeOperation = "source-over";
    if (this.fx.flash > 0.02) {
      g.globalAlpha = Math.min(1, this.fx.flash);
      g.fillStyle = "#fff0cd";
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
    }
  }
  // Step the air and draw it to its canvas, with burning wreck pieces: each drags air and leaves fire and smoke while
  // flying, and keeps burning where it lands.
  burn(dt, s) {
    const F = this.fire, l = this.land, down = !!s.on || s.dead;
    if (!F?.ok || !l) return;
    if (l.w * l.k > this.w + 1) {
      const want = (this.scroll + this.w / 2) / l.k;
      F.pan(want - this.airAt);
      this.airAt = want;
    }
    const rewall = () => {
      const x0 = F.x - this.win.cell * this.win.gx / 2;
      if (F.live > 0 && Math.abs(x0 - this.win.x0) > 1e-6) {
        this.win.x0 = x0;
        this.walls(this.pad);
      }
    };
    rewall();
    F.dial.lasts = down ? GAS2.padLasts : GAS2.climbLasts;
    F.dial.falls = down ? GAS2.padFalls : GAS2.climbFalls;
    if (F.live <= 0) {
      if (!this.fx.pieces.some((p) => p.rest && p.burns && p.fuel > 0)) return;
      F.wake(1);
    }
    let burning = false;
    for (const p of this.fx.pieces) {
      if (!p.burns || p.fuel <= 0) continue;
      burning = true;
      if (!F.holds(p.x, p.y, 0.03)) continue;
      const r = clamp(p.rad * 0.45, 0.8, 2.4) * p.k, lit = Math.min(1, p.fuel / 2) * p.opacity;
      if (!p.rest) F.jet(p.x, p.y, p.x, p.y, r, p.vx, p.vy, 0.9 * lit, 0.5, 0.5);
      else F.jet(p.x, p.y, p.x, p.y + r, r, 0, 9, 0.95 * lit, 0.45 * lit, 0.25);
    }
    if (F.blown && !burning) F.calm();
    this.owed += dt;
    if (this.owed >= 1 / 62) {
      F.step(this.owed, RHO);
      this.owed = 0;
    }
    rewall();
    if (this.gpu) F.draw(this.cam, this.flame);
  }
  // Composite the air canvas (and engine flames) under the craft, copying only the drawn region.
  lay() {
    const g = this.g, F = this.fire;
    if (!F || !this.gpu || !F.used) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    const [x0, y0, x1, y1] = F.dirty, rx = this.front.width / F.canvas.width, ry = this.front.height / F.canvas.height;
    if (x1 > x0 && y1 > y0) g.drawImage(F.canvas, x0, y0, x1 - x0, y1 - y0, x0 * rx, y0 * ry, (x1 - x0) * rx, (y1 - y0) * ry);
  }
  // Other players' engines, run like the local craft's, each with its own plumes and nozzle heat, all feeding one air.
  engines(l, pad2, dt) {
    for (const o of this.others) {
      if (o.s.dead) continue;
      let k = this.kits.get(o.s);
      if (!k) {
        k = { vac: new Plume(VAC), jets: [new Plume(JET2), new Plume(JET2)], hot: new Float32Array(4), sheet: 0 };
        this.kits.set(o.s, k);
      }
      const vac = this.vac, jets = this.jets, hot = this.hot, sheet = this.sheet, flame = this.flame;
      this.vac = k.vac;
      this.jets = k.jets;
      this.hot = k.hot;
      this.sheet = k.sheet;
      this.craft(o.s, l, pad2, dt, false);
      k.sheet = this.sheet;
      this.vac = vac;
      this.jets = jets;
      this.hot = hot;
      this.sheet = sheet;
      this.flame = flame;
    }
  }
  kits = /* @__PURE__ */ new WeakMap();
  // A craft's thrusters: for each, its nozzle and exhaust direction, what that line hits within 120 m and the surface's
  // slope, and its plume stepped (cut at the surface for main engines; the air takes over there). Main engines near the
  // ground drive a jet through the air and a hot, dusty sheet out along the surface both ways; side jets don't. The heat
  // shimmer follows the strongest main engine.
  craft(s, l, pad2, dt, own) {
    const g = this.g, c = this.cam, b = s.craft.body, F = this.fire, cs = Math.cos(s.a), sn = Math.sin(s.a), S2 = this.surf, d = this.dpr;
    const fast = smooth(0.05, 0.65, Math.hypot(s.vx, s.vy) / 300);
    let jet = 0, struck = false, flamed = false, shim = -1, shimX = 0, shimY = 0, shimDx = 0, shimDy = 0, clear = 0;
    for (let i = 0; i < b.thrusters.length; i++) {
      const T = b.thrusters[i], u = s.lvl[i], pl = T.plume === "vac" ? this.vac : this.jets[jet++ & 1], out2 = T.width * 0.75;
      const [ex, ey] = exhaust(s, T), bx = T.x + ex * out2 - s.mass.cx, by = T.y + ey * out2 - s.mass.cy, nx = s.x + bx * cs + by * sn, ny = s.y - bx * sn + by * cs;
      const wx = ex * cs + ey * sn, wy = -ex * sn + ey * cs, lx = wy, ly = -wx, cell = T.width / (12.8 * pl.kind.sc);
      const far = u > 2e-3 || pl.lit ? strike(l, pad2, nx, ny, wx, wy, 120, S2) : -1, met = far >= 0, ux = met ? S2.nx : 0, uy = met ? S2.ny : 1, onPad = met && S2.pad;
      const facing = met ? -(wx * ux + wy * uy) : 0, gcos = facing > 0.05 ? facing : 0, gsin = gcos ? -(lx * ux + ly * uy) : 0, gd = gcos ? far * gcos / cell : 1e9;
      const wet = !!F?.ok && !T.side;
      pl.curve(Math.atan2(wx, wy), dt);
      pl.picture = !(this.gpu && this.fire?.ok);
      pl.step(u, 0, fast, gd, gsin, gcos, wet);
      if (!T.side && u > shim) {
        const start = Math.min(pl.L * cell * (14 / 16), met ? far / 3 : Infinity), bend = pl.tailOffset * cell;
        shim = u;
        shimX = this.sx(nx + wx * start + lx * bend);
        shimY = this.sy(ny + wy * start + ly * bend);
        shimDx = wx;
        shimDy = -wy;
        clear = met ? (far - start) * K : Infinity;
      }
      let hits = false;
      if (F && wet && u > 0.02 && gcos > 0.2 && far * gcos < 120) {
        const ix = nx + wx * far, iy = ny + wy * far, W = T.width, tx = uy, ty = -ux, Kc = cloudOf("dust");
        const hit = pl.dust * (onPad ? 0.35 : 1.3);
        const reach = Math.min(far - W * 0.7, pl.L * cell * 1.15), vj = 110 + 190 * u, hx = ix + ux * W * 0.22, hy = iy + uy * W * 0.22;
        if (reach > W * 0.2) F.jet(nx + wx * W * 0.15, ny + wy * W * 0.15, nx + wx * reach, ny + wy * reach, W * 0.44, wx * vj, wy * vj, 0, 0, 0.9, 0, 0, 2);
        if (hit > 0.02) F.jet(ix + ux * W * 0.5, iy + uy * W * 0.5, ix + ux * W * 0.12, iy + uy * W * 0.12, W * 0.4, wx * vj * 0.3, wy * vj * 0.3, 1.7 * hit, 0.2, 0.8);
        this.sheet = Math.min(W * 5, this.sheet + Math.max(40, (70 + 150 * u) * hit * Kc.blast * 0.6) * dt);
        if (hit > 0.02) for (let side = -1; side <= 1; side += 2) {
          const vw = (70 + 150 * u) * hit * Kc.blast, near = Math.min(1.1, Math.max(0.3, this.sheet / W));
          F.jet(hx + tx * side * W * 0.1, hy + ty * side * W * 0.1, hx + tx * side * W * near, hy + ty * side * W * near, W * 0.26, tx * side * vw, ty * side * vw, 1.2 * hit, 0.5, 0.85);
        }
        F.lampAt(ix, iy);
        if (!F.blown && !flamed) {
          this.flame = pl.kind.look.pad.cols;
          flamed = true;
        }
        hits = struck = true;
      }
      const N = pl.kind.nozzle, want = Math.pow(clamp((u - 0.5) / 0.5, 0, 1), 1.5);
      this.hot[i] += (want - this.hot[i]) * (1 - Math.exp(-dt / Math.max(0.1, want > this.hot[i] ? N.up : N.down)));
      if (F?.ok && !T.side && !hits && u > 0.05 && F.live > 0) {
        const was = F.live, reach = Math.min(pl.L * cell, 52), vj = 110 + 190 * u;
        F.jet(nx + wx * T.width * 0.4, ny + wy * T.width * 0.4, nx + wx * reach, ny + wy * reach, T.width * 0.5, s.vx + wx * vj, s.vy + wy * vj, -1, 0, 0.8, 0, 0, 2);
        F.live = was;
      }
      if (!pl.lit) continue;
      const a11 = c.m11 * lx * cell, a21 = c.m22 * ly * cell, a12 = c.m11 * wx * cell, a22 = c.m22 * wy * cell;
      const px = this.sx(nx), py = this.sy(ny);
      if (this.gpu && F && F.flame(pl.shown, pl.W, pl.H, NOZZLE_ROW, a11, a21, a12, a22, px, py, pl.six, pl.alpha, gd, gsin, gcos)) continue;
      g.setTransform(d * a11, d * a21, d * a12, d * a22, d * px, d * py);
      g.globalCompositeOperation = "lighter";
      g.imageSmoothingEnabled = !PIXEL;
      g.drawImage(pl.canvas, -pl.W / 2, -NOZZLE_ROW);
      g.globalCompositeOperation = "source-over";
      g.imageSmoothingEnabled = true;
    }
    if (own) this.wake.frame(dt, SHIMMER, shim < 0.045 ? null : { x: shimX, y: shimY, dx: shimDx, dy: shimDy, thrust: shim, clearance: clear });
    if (!struck) this.sheet = Math.max(0, this.sheet - 40 * dt);
  }
  // The craft as an obstacle in the air, moving with it so flow goes around and closes behind: three thick strokes up
  // its middle, each as wide as the body there, plus a slab across its base. Doesn't keep the air alive on its own.
  body(s, F, firm) {
    const b = s.craft.body, mid = (b.minX + b.maxX) / 2, half2 = b.core / 2, was = F.live;
    const put = (x0, y0, x1, y1, r) => F.jet(worldX(s, x0, y0), worldY(s, x0, y0), worldX(s, x1, y1), worldY(s, x1, y1), r, s.vx, s.vy, -1, 0, firm, 0, 0, 3);
    const N = 3, lo = b.minY + half2 * 0.9, hi = b.maxY - b.length * 0.05;
    let r0 = Math.min(half2, this.across(lo)[1]);
    for (let i = 0; i < N; i++) {
      const y0 = lo + (hi - lo) * i / N, y1 = lo + (hi - lo) * (i + 1) / N, r1 = Math.min(half2, this.across(y1)[1]), r = Math.max(0.5, Math.min(r0, r1) * 0.94);
      put(mid, y0, mid, Math.max(y0, y1 - r * 0.6), r);
      r0 = r1;
    }
    put(mid - half2 * 0.55, b.minY + half2 * 0.42, mid + half2 * 0.55, b.minY + half2 * 0.42, half2 * 0.42);
    F.live = was;
  }
  // Gas from a side port at (bx, by) in the craft's frame, pointing (dx, dy): speed, m/s; jet width r, m; amount per
  // second. Cold gas chills the damp air to fog, which falls and clears as it warms; left behind in still air, it
  // streams down the side.
  port(s, bx, by, dx, dy, speed, r, much, dt) {
    const x = worldX(s, bx, by), y = worldY(s, bx, by), [wx, wy] = this.dirAt(s, dx, dy), W = this.fire;
    if (!W?.ok) {
      if (Math.random() < much * dt * 4 * this.fx.quality) this.fx.vent(x, y, wx, wy, s.vx, s.vy, RHO, 1, speed, r * 1.5);
      return;
    }
    const far = r * 2.5, held2 = 0.15;
    W.jet(x, y, x + wx * far, y + wy * far, r, s.vx * held2 + wx * speed, s.vy * held2 + wy * speed, -1, 0, 0.5);
    W.chill(x - s.vx * dt, y - s.vy * dt, x + wx * r, y + wy * r, r, much * dt);
  }
  flank(y, side) {
    const [c, w] = this.across(y);
    return w > 0 ? c + side * w : side * this.cur.body.core / 2;
  }
  breathe(s, dt) {
    const t2 = this.t, b = s.craft.body;
    let own = 0;
    b.thrusters.forEach((T, i) => {
      if (!T.side) own = Math.max(own, s.lvl[i]);
    });
    if (this.thr0 >= 0.05 && s.thr < 0.05 && this.peakU > 0.3 && t2 - this.cutAt > 3) {
      this.gas("cut", 0.6);
      this.cutAt = t2;
      this.peakU = 0;
    }
    this.peakU = own < 0.05 ? 0 : Math.max(this.peakU, own);
    this.thr0 = s.thr;
    for (let i = this.vents.length - 1; i >= 0; i--) {
      const v = this.vents[i];
      if (t2 > v.to) {
        this.vents.splice(i, 1);
        continue;
      }
      if (t2 < v.from) continue;
      const much = v.rate * (1 - (t2 - v.from) / (v.to - v.from));
      for (let side = -1; side <= 1; side += 2) this.port(s, this.flank(v.y, side), v.y, side, -v.down, v.speed, v.r, much, dt);
    }
  }
  shapes(list) {
    const g = this.g;
    g.fillStyle = BG;
    for (const d of list) {
      if (d.stroke && d.closed) g.fill(d.path);
    }
    for (const d of list) {
      g.globalAlpha = d.opacity;
      if (d.fill) {
        g.fillStyle = d.fill;
        g.fill(d.path);
      } else if (d.stroke) {
        g.strokeStyle = d.stroke;
        g.stroke(d.path);
      }
    }
    g.globalAlpha = 1;
  }
  // Simplified drawing with a stronger silhouette: seams (faint open lines) dropped; every edge stroked at triple
  // width in the edge colour, then shapes filled over so only the outer 1.5 px shows; then interior edges, faint.
  // Keyed by look and part list, so a hull drawn every frame is filtered once.
  kept = /* @__PURE__ */ new WeakMap();
  crisp(look3, parts) {
    const g = this.g, w = g.lineWidth, key = parts.join();
    let byParts = this.kept.get(look3);
    if (!byParts) {
      byParts = /* @__PURE__ */ new Map();
      this.kept.set(look3, byParts);
    }
    let kept = byParts.get(key);
    if (!kept) {
      const list = parts.flatMap((p) => look3.parts[p]);
      const nums = (d) => (d.src.match(/-?[\d.]+/g) ?? []).map(Number), boxes = list.filter((d) => d.closed && !/[aA]/.test(d.src)).map((d) => {
        const n = nums(d), xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      });
      const inside = (x, y) => boxes.some(([x0, y0, x1, y1]) => x >= x0 - 0.5 && x <= x1 + 0.5 && y >= y0 - 0.5 && y <= y1 + 0.5);
      kept = list.filter((d) => {
        if (!d.stroke) return false;
        if (d.closed) return true;
        const n = nums(d);
        for (let i = 0; i + 1 < n.length; i += 2) if (!inside(n[i], n[i + 1])) return true;
        return false;
      });
      byParts.set(key, kept);
    }
    g.lineJoin = "round";
    g.lineCap = "round";
    g.strokeStyle = EDGE;
    g.lineWidth = w * 3;
    for (const d of kept) g.stroke(d.path);
    g.lineWidth = w;
    g.fillStyle = BG;
    for (const d of kept) if (d.closed) g.fill(d.path);
    g.strokeStyle = LINE2;
    g.globalAlpha = 0.35;
    for (const d of kept) if (d.closed) g.stroke(d.path);
    g.globalAlpha = 1;
  }
  toDrawing() {
    const D = this.cur.drawing;
    this.g.scale(D.scale, -D.scale);
    this.g.translate(-D.cx, -D.feet);
  }
  // a hot nozzle glowing: fills the caller's traced cone with its heat colour, fainter at the throat (x0, y0) than
  // at the lip (x1, y1)
  glowing(T, heat, x0, y0, x1, y1) {
    const N = KINDS2[T.plume].nozzle, h = clamp(heat, 0, 1), a = Math.min(1, h * 1.5 * N.glow);
    if (a < 0.02) return;
    const g = this.g, u = h < 0.5 ? h * 2 : h * 2 - 1, from = h < 0.5 ? DULL : RED, to = h < 0.5 ? RED : N.col;
    const col = `${Math.round(from[0] + (to[0] - from[0]) * u)},${Math.round(from[1] + (to[1] - from[1]) * u)},${Math.round(from[2] + (to[2] - from[2]) * u)}`;
    const fill = g.createLinearGradient(x0, y0, x1, y1);
    fill.addColorStop(0, `rgba(${col},${(a * 0.4).toFixed(3)})`);
    fill.addColorStop(1, `rgba(${col},${a.toFixed(3)})`);
    g.globalCompositeOperation = "lighter";
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = `rgba(${col},${(a * 0.9).toFixed(3)})`;
    g.stroke();
    g.globalCompositeOperation = "source-over";
  }
  // A plain outline as wide as the rocket and TALL times as high (booster column 5.3, capsule cone 1.1, lander box
  // and cabin 0.93), feet where they are.
  outline(s) {
    const g = this.g, d = this.dpr, b = s.craft.body, c = this.cam, kind2 = s.craft.kind;
    g.setTransform(d * c.m11, 0, 0, d * c.m22, d * c.tx, d * c.ty);
    g.translate(s.x, s.y);
    g.rotate(-s.a);
    g.translate(-s.mass.cx, -s.mass.cy);
    const { y0, top } = outlineSpan(s.craft), mid = (b.minX + b.maxX) / 2, half2 = b.core / 2, h = top - y0;
    g.lineJoin = "round";
    g.lineCap = "round";
    g.strokeStyle = "#a7b5b9";
    g.fillStyle = "#0b0b0b";
    g.lineWidth = 1.4 / K;
    g.beginPath();
    for (let i = 0; i < s.craft.legs.length; i++) {
      const fx = s.points[i * 2], fy = s.points[i * 2 + 1], side = fx < mid ? -1 : 1;
      g.moveTo(mid + side * half2 * (kind2 === "booster" ? 1 : 0.9), y0 + h * (kind2 === "booster" ? 0.02 : 0.06));
      g.lineTo(fx, fy);
    }
    g.stroke();
    g.lineWidth = 1.2 / K;
    const shape = (pts) => {
      g.beginPath();
      for (let i = 0; i < pts.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, pts[i], pts[i + 1]);
      g.closePath();
      g.fill();
      g.stroke();
    };
    if (kind2 === "booster") shape([mid - half2, y0, mid + half2, y0, mid + half2, top, mid - half2, top]);
    else if (kind2 === "capsule" || kind2 === "mercury") this.cone(s, mid, half2, y0, top);
    else {
      const box2 = y0 + h * 0.46;
      shape([mid - half2, y0, mid + half2, y0, mid + half2, box2, mid - half2, box2]);
      shape([mid - half2 * 0.57, box2, mid + half2 * 0.57, box2, mid + half2 * 0.43, top, mid - half2 * 0.43, top]);
    }
  }
  // capsule cone with some depth: lit from the view's upper left whatever its rotation, shaded across, lit edge
  // brighter; heat shield and window
  cone(s, mid, half2, y0, top) {
    const g = this.g, h = top - y0, lx = -0.6 * Math.cos(s.a) - 0.8 * Math.sin(s.a), ly = 0.8 * Math.cos(s.a) - 0.6 * Math.sin(s.a);
    const P = [mid - half2, y0, mid + half2, y0, mid + half2 * 0.6, top, mid - half2 * 0.6, top], cy = y0 + h / 2;
    const path2 = new Path2D();
    for (let i = 0; i < 8; i += 2) (i ? path2.lineTo : path2.moveTo).call(path2, P[i], P[i + 1]);
    path2.closePath();
    const r = Math.max(half2, h / 2), shade = g.createLinearGradient(mid + lx * r, cy + ly * r, mid - lx * r, cy - ly * r);
    shade.addColorStop(0, "#3d474b");
    shade.addColorStop(0.5, "#1a1e20");
    shade.addColorStop(1, "#050606");
    g.fillStyle = shade;
    g.fill(path2);
    const band = h * 0.16, sag2 = h * 0.07, inset = half2 * (0.4 * band) / h;
    g.beginPath();
    g.moveTo(mid - half2, y0);
    g.quadraticCurveTo(mid, y0 - sag2 * 2, mid + half2, y0);
    g.lineTo(mid + half2 - inset, y0 + band);
    g.lineTo(mid - half2 + inset, y0 + band);
    g.closePath();
    g.fillStyle = "#050505";
    g.fill();
    g.lineWidth = 0.9 / K;
    g.strokeStyle = "rgba(167,181,185,0.55)";
    g.stroke();
    const wy = y0 + h * 0.62, ww = half2 * 0.36, wh = h * 0.2, wx = mid - ww / 2, rr = Math.min(ww, wh) * 0.3;
    g.beginPath();
    g.roundRect(wx, wy, ww, wh, rr);
    g.fillStyle = "#020303";
    g.fill();
    g.lineWidth = 0.8 / K;
    g.strokeStyle = "rgba(167,181,185,0.7)";
    g.stroke();
    const glint = g.createLinearGradient(mid + lx * ww, wy + wh / 2 + ly * wh, mid - lx * ww, wy + wh / 2 - ly * wh);
    glint.addColorStop(0, "rgba(190,205,210,0.45)");
    glint.addColorStop(0.5, "rgba(190,205,210,0)");
    g.fillStyle = glint;
    g.fill();
    g.lineWidth = 1.2 / K;
    g.strokeStyle = "#a7b5b9";
    g.stroke(path2);
    const lit = lx < 0 ? [P[0], P[1], P[6], P[7]] : [P[2], P[3], P[4], P[5]], up = ly > 0.2;
    g.beginPath();
    g.moveTo(lit[0], lit[1]);
    g.lineTo(lit[2], lit[3]);
    if (up) g.lineTo(lx < 0 ? P[4] : P[6], top);
    g.strokeStyle = `rgba(225,233,236,${(0.35 + 0.5 * Math.abs(lx)).toFixed(2)})`;
    g.stroke();
  }
  // wrecks of earlier rockets: a capsule on its side or a booster section, half buried (the ground is drawn over them),
  // dark with faint outlines, plus a bent leg and debris
  wrecks(l) {
    const g = this.g, h = this.h, k = l.k;
    g.lineJoin = "round";
    g.lineWidth = 1;
    for (const w of l.wrecks) {
      g.save();
      g.translate(w.x * k, h - w.y * k + 3 * w.s);
      g.rotate(-w.a);
      g.scale(w.s, w.s);
      g.fillStyle = "#0b0b0b";
      g.strokeStyle = "rgba(167,181,185,0.38)";
      g.beginPath();
      if (w.kind === 0) {
        g.moveTo(-7, 4);
        g.lineTo(7, 4);
        g.lineTo(4.2, -11);
        g.lineTo(1, -11.5);
        g.lineTo(-0.5, -9);
        g.lineTo(-4.2, -11);
        g.closePath();
      } else {
        g.moveTo(-22, 3);
        g.lineTo(18, 3);
        g.lineTo(20, -1);
        g.lineTo(17, -3);
        g.lineTo(19, -6);
        g.lineTo(-22, -6);
        g.closePath();
      }
      g.fill();
      g.stroke();
      g.strokeStyle = "rgba(167,181,185,0.22)";
      g.beginPath();
      if (w.kind === 0) {
        g.moveTo(-6, 2);
        g.lineTo(-11, -2);
        g.lineTo(-14, 3);
        g.moveTo(-5, -4);
        g.lineTo(5, -4);
      } else {
        for (let x = -14; x <= 10; x += 8) {
          g.moveTo(x, 3);
          g.lineTo(x, -6);
        }
      }
      g.stroke();
      g.fillStyle = "rgba(167,181,185,0.3)";
      g.fillRect(10, 1, 2.5, 1.5);
      g.fillRect(-17, 0, 2, 2);
      g.fillRect(14, -2, 1.5, 1.5);
      g.restore();
    }
  }
  // The craft in place: lander legs (styled by Craft.look), nozzles glowing by heat, then solid outlines so nothing
  // shows through (the capsule with its heat-shield base), then booster legs over its sides.
  hull(s) {
    const crisp = s.craft.kind === "apollo";
    if (this.simple && !crisp) {
      this.outline(s);
      return;
    }
    const g = this.g, d = this.dpr, b = s.craft.body, c = this.cam, look3 = this.look, line = crisp ? EDGE : LINE2, fill = BG;
    g.setTransform(d * c.m11, 0, 0, d * c.m22, d * c.tx, d * c.ty);
    g.translate(s.x, s.y);
    g.rotate(-s.a);
    g.translate(-s.mass.cx, -s.mass.cy);
    g.lineJoin = "miter";
    if (s.craft.kind !== "booster") s.craft.legs.forEach((leg, i) => {
      const k = kneeIndex(i), kneeX = s.points[k], kneeY = s.points[k + 1];
      const footX = s.points[i * 2], footY = s.points[i * 2 + 1];
      g.strokeStyle = line;
      g.fillStyle = fill;
      g.lineWidth = 1 / K;
      const strut = (x0, y0, x1, y1, w2) => {
        const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l * w2 / 2, ny = (x1 - x0) / l * w2 / 2;
        g.beginPath();
        g.moveTo(x0 + nx, y0 + ny);
        g.lineTo(x1 + nx, y1 + ny);
        g.lineTo(x1 - nx, y1 - ny);
        g.lineTo(x0 - nx, y0 - ny);
        g.closePath();
        g.fill();
        g.stroke();
      };
      const L = s.craft.look, w = L.w, p = L.pad;
      if (L.style === "knee") {
        strut(kneeX, kneeY, footX, footY + 0.5, w);
        strut(...leg.hinge, kneeX, kneeY, w);
        g.beginPath();
        g.arc(kneeX, kneeY, w * 1.2, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.beginPath();
        g.moveTo(footX - p * 0.55, footY + 0.6);
        g.lineTo(footX + p * 0.55, footY + 0.6);
        g.lineTo(footX + p, footY);
        g.lineTo(footX - p, footY);
        g.closePath();
        g.fill();
        g.stroke();
        return;
      }
      if (L.style === "brace") {
        g.globalAlpha = 0.8;
        g.beginPath();
        g.moveTo(...leg.strut);
        g.lineTo(kneeX, kneeY);
        g.stroke();
        g.globalAlpha = 1;
      }
      strut(kneeX, kneeY, footX, footY + 0.4, w);
      strut(...leg.hinge, kneeX, kneeY, w);
      g.beginPath();
      if (L.style === "brace") {
        g.moveTo(footX - p, footY);
        g.quadraticCurveTo(footX, footY + p, footX + p, footY);
      } else {
        g.moveTo(footX - p, footY);
        g.lineTo(footX + p, footY);
        g.lineTo(footX + p * 0.7, footY + 0.6);
        g.lineTo(footX - p * 0.7, footY + 0.6);
      }
      g.closePath();
      g.fill();
      g.stroke();
    });
    b.thrusters.forEach((T, i) => {
      const [ex, ey] = exhaust(s, T), qx = -ey, qy = ex, w0 = T.width * 0.28, w1 = T.width * 0.5, len = T.width * 0.75;
      g.beginPath();
      g.moveTo(T.x - qx * w0 - ex * 0.2, T.y - qy * w0 - ey * 0.2);
      g.lineTo(T.x + qx * w0 - ex * 0.2, T.y + qy * w0 - ey * 0.2);
      g.lineTo(T.x + qx * w1 + ex * len, T.y + qy * w1 + ey * len);
      g.lineTo(T.x - qx * w1 + ex * len, T.y - qy * w1 + ey * len);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = 1 / K;
      g.strokeStyle = line;
      g.globalAlpha = 0.8;
      g.stroke();
      g.globalAlpha = 1;
      this.glowing(T, this.hot[i], T.x - ex * 0.2, T.y - ey * 0.2, T.x + ex * len, T.y + ey * len);
    });
    if (crisp) {
      g.save();
      this.toDrawing();
      g.lineWidth = 1 / (K * this.cur.drawing.scale);
      this.crisp(look3, b.parts);
      g.restore();
      return;
    }
    for (const p of b.parts) {
      g.save();
      this.toDrawing();
      g.lineWidth = 1 / (K * this.cur.drawing.scale);
      this.shapes(p === CAPSULE_PART.capsule && s.craft.kind === "capsule" && look3.alone ? look3.alone : look3.parts[p]);
      g.restore();
    }
    if (s.craft.kind === "booster") this.legs(s);
  }
  // booster legs: deployed by so much, each foot where its spring puts it
  legs(s) {
    const g = this.g, u = this.cur.drawing.scale, px = 1 / K, out2 = s.legs;
    g.lineJoin = "round";
    g.lineCap = "round";
    const shape = (pts) => {
      g.beginPath();
      pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.closePath();
      g.fillStyle = BG;
      g.fill();
      g.strokeStyle = LINE2;
      g.lineWidth = px;
      g.stroke();
    };
    s.craft.legs.forEach((l, i) => {
      const [hx, hy] = l.hinge, fx = s.points[i * 2], fy = s.points[i * 2 + 1], a = legAngle(l, out2);
      if (out2 > 0.02) {
        const tx = fx - Math.cos(a) * 10 * u, ty = fy - Math.sin(a) * 10 * u;
        g.beginPath();
        g.moveTo(l.strut[0], l.strut[1]);
        g.lineTo(tx, ty);
        g.strokeStyle = LINE2;
        g.lineWidth = 14 * u + 2 * px;
        g.stroke();
        g.strokeStyle = BG;
        g.lineWidth = Math.max(0, 14 * u);
        g.stroke();
      }
      const nx = -Math.sin(a), ny = Math.cos(a), dx = Math.cos(a), dy = Math.sin(a), w0 = BOOSTER_LEG.root * u, w1 = BOOSTER_LEG.tip * u;
      shape([[hx + nx * w0, hy + ny * w0], [fx + nx * w1, fy + ny * w1], [fx - nx * w1, fy - ny * w1], [hx - nx * w0, hy - ny * w0]]);
      g.globalAlpha = 0.6;
      g.beginPath();
      g.moveTo(hx + dx * 10 * u, hy + dy * 10 * u);
      g.lineTo(fx - dx * 14 * u, fy - dy * 14 * u);
      g.stroke();
      g.globalAlpha = 1;
      const cap = (BOOSTER_LEG.tip + 3) * u;
      if (out2 > 0.5) {
        const half2 = (22 + 12 * out2) * u;
        shape([[fx - half2, fy], [fx + half2, fy], [fx + half2, fy + 12 * u], [fx - half2, fy + 12 * u]]);
      } else shape([[fx - cap, fy - 6 * u], [fx + cap, fy - 6 * u], [fx + cap, fy + 8 * u], [fx - cap, fy + 8 * u]]);
    });
    g.lineJoin = "miter";
    g.lineCap = "butt";
  }
  launchDeck(l, t2) {
    const g = this.g, deck = l.launch, width = deck.len * K, top = deck.thick * K;
    const x = deck.x * K - width / 2, y = this.h - deck.y * K;
    g.save();
    g.translate(x, y);
    const ground2 = 32, bay = (width - 12) / 4;
    g.fillStyle = "#0b1013";
    g.fillRect(5, top, width - 10, ground2 - top);
    g.strokeStyle = "#3c474e";
    g.lineWidth = 1.4;
    g.beginPath();
    for (let i = 0; i <= 4; i++) {
      const post = 6 + bay * i;
      g.fillStyle = "#39434a";
      g.fillRect(post - 1.5, top, 3, ground2 - top);
      g.fillStyle = "#272c2f";
      g.fillRect(post - 4, ground2 - 3, 8, 4);
      if (i < 4) {
        g.moveTo(post, ground2 - 4);
        g.lineTo(post + bay, top + 1);
        g.moveTo(post, top + 1);
        g.lineTo(post + bay, ground2 - 4);
      }
    }
    g.stroke();
    g.fillStyle = "#252c32";
    g.fillRect(0, 0, width, top);
    g.fillStyle = "#616d73";
    g.fillRect(0, 0, width, 1);
    for (const end of [0, width - 19]) {
      g.fillStyle = "#b28a45";
      for (let i = 0; i < 3; i++) {
        const x0 = end + i * 5;
        g.beginPath();
        g.moveTo(x0, top);
        g.lineTo(x0 + 3, top);
        g.lineTo(x0 + 6, 2);
        g.lineTo(x0 + 3, 2);
        g.fill();
      }
      const mast = end === 0 ? 3 : width - 3;
      g.fillStyle = "#515c62";
      g.fillRect(mast - 1, -6, 2, 6);
      const lit = t2 % 1.6 < 0.28;
      g.shadowColor = "#ff922c";
      g.shadowBlur = lit ? 7 * this.dpr : 0;
      g.fillStyle = lit ? "#ffbb68" : "#74462a";
      g.fillRect(mast - 1.5, -8, 3, 2);
      g.shadowBlur = 0;
    }
    g.restore();
  }
  // Another player's rocket: hull drawn like the local one, without nozzle glow (its exhaust runs in engines()).
  other(s) {
    const cur = this.cur, look3 = this.look, hot = this.hot;
    this.cur = s.craft;
    this.look = this.lookOf(s.craft);
    this.hot = this.cold;
    this.hull(s);
    this.cur = cur;
    this.look = look3;
    this.hot = hot;
  }
  // each player's name, 18 px above their rocket
  names(me) {
    if (!this.simple) return;
    const g = this.g, c = this.cam;
    const u = this.ui;
    g.font = `400 ${11 * u}px "Space Mono", monospace`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    for (const { s, name, ready } of [...this.others, { s: me, name: "You", ready: this.ready }]) {
      if (s.dead || !name) continue;
      const b = s.craft.body, top = outlineSpan(s.craft).top, x = worldX(s, (b.minX + b.maxX) / 2, top), y = worldY(s, 0, top);
      const sx = c.m11 * x + c.tx, sy = c.m22 * Math.max(y, s.y) + c.ty - 18 * u;
      g.fillStyle = s === me ? "rgba(238,238,238,0.7)" : "rgba(220,220,220,0.5)";
      g.fillText(name, sx, sy);
      if (ready) {
        const w = g.measureText(name).width / 2 + 4 * u;
        g.strokeStyle = "#34c759";
        g.lineWidth = 1.5 * u;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.beginPath();
        g.moveTo(sx + w, sy - 4 * u);
        g.lineTo(sx + w + 2.5 * u, sy - 1.5 * u);
        g.lineTo(sx + w + 7 * u, sy - 7 * u);
        g.stroke();
      }
    }
  }
  // A pad: a slab p.len long and PAD_THICK thick in slanted yellow and black bands, a lamp on a mast at its right end
  // and a windsock at its left. Fades in and out over 0.3 s. grey: a plain grey slab (multiplayer launch pad).
  slab(p, t2, s, l, grey = false) {
    const g = this.g, PAD_LEN = Math.round(p.len * K), x = Math.round(p.x * K - PAD_LEN / 2), y = Math.round(this.h - p.y * K);
    const shown = Math.min(1, (t2 - p.born) / 0.3) * (p.gone ? Math.max(0, 1 - (t2 - p.gone) / 0.3) : 1);
    const a = shown * (grey ? 1 : 1 - this.dim);
    const far = s ? Math.hypot(p.x - s.x, p.y - s.y) / Math.max(1, DARK.reach) : 0;
    const seen2 = shown * (1 - Math.max(this.dim, this.cave) * smooth(DARK.lamp, DARK.lamp + 0.2, far));
    if (a <= 0.01) {
      if (seen2 > 0.01 && !grey) this.lamp(p, t2, s, x + PAD_LEN - 2.5, y - 6.5, seen2);
      return;
    }
    g.save();
    g.globalAlpha = a;
    if (p.ground) {
      for (let i = 0, n = Math.max(2, Math.round(PAD_LEN / 24)); i <= n; i++) {
        const px = x + 3 + (PAD_LEN - 6) * i / n, gy = Math.round(this.h - heightAt(l, px / K) * K);
        if (gy - y <= PAD_THICK + 1) continue;
        g.fillStyle = "#39434a";
        g.fillRect(px - 1.5, y + PAD_THICK, 3, gy - y - PAD_THICK + 2);
        g.fillStyle = "#272c2f";
        g.fillRect(px - 4, gy - 2, 8, 4);
      }
    }
    g.beginPath();
    g.rect(x, y, PAD_LEN, PAD_THICK);
    g.clip();
    if (grey) {
      g.fillStyle = "#252c32";
      g.fillRect(x, y, PAD_LEN, PAD_THICK);
      g.fillStyle = "#616d73";
      g.fillRect(x, y, PAD_LEN, 1);
      g.restore();
      g.globalAlpha = 1;
      return;
    }
    g.fillStyle = YELLOW;
    g.fillRect(x, y, PAD_LEN, PAD_THICK);
    g.fillStyle = BG;
    for (let i = -PAD_THICK; i < PAD_LEN; i += 10) {
      g.beginPath();
      g.moveTo(x + i, y + PAD_THICK);
      g.lineTo(x + i + 5, y + PAD_THICK);
      g.lineTo(x + i + 5 + PAD_THICK, y);
      g.lineTo(x + i + PAD_THICK, y);
      g.closePath();
      g.fill();
    }
    g.restore();
    const lx = x + PAD_LEN - 2.5, ly = y - 6.5;
    g.globalAlpha = a;
    g.fillStyle = "rgba(255,255,255,0.35)";
    g.fillRect(lx - 0.5, y - 5, 1, 5);
    this.lamp(p, t2, s, lx, ly, seen2);
    g.globalAlpha = a;
    this.sock(x + 3, y, windAt(l, p.x, p.y + 1), t2, p.x);
    g.globalAlpha = 1;
  }
  // pad lamp: blinks amber until approached, then steady (green on a good approach, else amber); green once used;
  // always lit on a night pad in the dark; off if the pad is dark
  lamp(p, t2, s, lx, ly, a) {
    const g = this.g, near = !s ? -1 : s.on === "pad" ? 1 : approach(s, p), lit = !p.dark && (p.used || near >= 0 || t2 % 1 < 0.25 || !!p.night && this.dim > 0.5), LAMP = p.used || near === 1 ? GO : AMBER;
    g.globalAlpha = a;
    if (lit) {
      const glow = g.createRadialGradient(lx, ly, 0, lx, ly, 10);
      glow.addColorStop(0, `rgba(${LAMP},0.45)`);
      glow.addColorStop(1, `rgba(${LAMP},0)`);
      g.fillStyle = glow;
      g.fillRect(lx - 10, ly - 10, 20, 20);
    }
    g.fillStyle = lit ? `rgb(${LAMP})` : `rgba(${LAMP},0.3)`;
    g.beginPath();
    g.arc(lx, ly, 1.75, 0, Math.PI * 2);
    g.fill();
  }
  // depth into a cave's darkness: 0 outside or under open sky, 1 past the fade-in from its mouth
  cave = 0;
  caveAt(l, s) {
    const k = l.k, px = s.x * k, i = Math.round(px), roof = l.roof?.[Math.min(l.top.length - 1, Math.max(0, i))];
    if (roof === void 0 || Number.isNaN(roof) || s.y >= roof) return 0;
    for (const o of this.hollows) {
      if (px <= o.x0 || px >= o.x1) continue;
      const e = Math.min(0.45 * (o.x1 - o.x0), Math.max(1e-3, LOOK.caveFade));
      return Math.min(1, Math.min(px - o.x0, o.x1 - px) / e);
    }
    return 0;
  }
  // Night or cave darkness: the ground's edge lit only near the engine, warm, by thrust and height. Sonar pings every
  // DARK.every s out to DARK.reach m at 156 m/s, lighting what they reach as dots that fade over DARK.stays s and with
  // distance (the pad's top in yellow). A yellow chevron 30 px out points to the pad when it is beyond sonar range.
  dark(l, pad2, s, t2) {
    const g = this.g, h = this.h, D = Math.max(this.dim, this.cave), k = l.k, PING = DARK.every, REACH2 = DARK.reach, SOUND = 156, LAST = DARK.stays;
    const X = (x) => x * k, Y = (y) => h - y * k;
    if (!s.dead) {
      let burn = 0;
      for (let i = 0; i < s.lvl.length; i++) if (!s.craft.body.thrusters[i].side) burn = Math.max(burn, s.lvl[i]);
      const gy = heightAt(l, s.x), near = Math.max(0, 1 - (s.y - gy) / 90);
      if (burn > 0.02 && near > 0) {
        const r = DARK.light * (0.6 + 0.4 * burn), cx = X(s.x), cy = Y(gy), a = burn * near * D * DARK.warmth;
        const lit = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        lit.addColorStop(0, `rgba(230,190,140,${0.8 * a})`);
        lit.addColorStop(1, "rgba(230,190,140,0)");
        const n = l.top.length - 1, i0 = Math.max(0, 2 * Math.floor((cx - r) / 2)), i1 = Math.min(n, Math.ceil(cx + r)), edge = new Path2D();
        for (let i = i0; i <= i1; i += 2) edge.lineTo(i, h - l.top[i] * k);
        g.lineWidth = 1;
        g.strokeStyle = lit;
        g.stroke(edge);
        this.glowAt.x = s.x;
        this.glowAt.y = gy;
        this.glowAt.r = r / k;
        this.glowAt.a = Math.min(1, a / 0.8);
      }
    }
    this.now = t2;
    if (!s.dead && (this.dim > 0.5 || this.cave > 0.05) && t2 - this.pinged >= PING) {
      this.pinged = t2;
      this.pingsMade++;
      this.pings.push(this.ping(l, pad2, s.x, s.y, t2, REACH2, SOUND));
    }
    this.pings = this.pings.filter((p) => t2 - p.t < 260 / SOUND + LAST);
    g.lineWidth = 1;
    for (const p of this.pings) {
      g.globalAlpha = 1;
      const r = (t2 - p.t) * SOUND;
      if (r >= 0 && r < p.reach) {
        g.strokeStyle = `rgba(195,205,208,${0.16 * (1 - r / p.reach) * D})`;
        g.beginPath();
        const n = p.stop.length, step2 = Math.PI * 2 / n, cx = X(p.x), cy = Y(p.y);
        for (let i = 0; i < n; i++) {
          if (p.stop[i] <= r) continue;
          let j = i;
          while (j + 1 < n && p.stop[j + 1] > r) j++;
          g.moveTo(cx + Math.cos(-i * step2) * r * k, cy + Math.sin(-i * step2) * r * k);
          g.arc(cx, cy, r * k, -i * step2, -(j + 1) * step2, true);
          i = j;
        }
        g.stroke();
      }
      const b = p.back;
      for (let i = 0; i < b.length; i += 5) {
        const when = b[i + 2];
        if (t2 < when) continue;
        if (!b[i + 4]) {
          b[i + 4] = 1;
          if (!s.on && !s.dead) this.keep(b[i], b[i + 1], b[i + 3]);
        }
        const far = Math.max(0, 1 - Math.hypot(b[i] - s.x, b[i + 1] - s.y) / REACH2);
        const a = (1 - (t2 - when) / LAST) * D * far;
        if (a <= 0) continue;
        const sz = DARK.edge * (1 + 0.5 * Math.max(0, 1 - (t2 - when) / 0.25));
        g.fillStyle = b[i + 3] ? "rgb(255,214,10)" : "rgb(195,205,208)";
        g.globalAlpha = Math.min(1, b[i + 3] ? a * (0.4 + DARK.bright) : a * DARK.bright);
        g.fillRect(X(b[i]) - sz / 2, Y(b[i + 1]) - sz / 2, sz, sz);
      }
    }
    const c = this.charted, x0 = (-this.cam.tx - 4) / k, x1 = (this.w - this.cam.tx + 4) / k;
    g.fillStyle = "rgb(195,205,208)";
    for (let i = 0; i < c.length; i += 4) {
      if (c[i] < x0 || c[i] > x1) continue;
      const a = 0.5 * Math.min(1, (t2 - c[i + 3]) / 0.13) * D * DARK.bright;
      if (a <= 0) continue;
      g.globalAlpha = Math.min(1, a);
      g.fillRect(X(c[i]) - DARK.edge / 2, Y(c[i + 1]) - DARK.edge / 2, DARK.edge, DARK.edge);
    }
    g.globalAlpha = 1;
    if (s.dead || s.on) return;
    const sx = X(s.x), sy = Y(s.y);
    if (pad2 && Math.hypot(pad2.x - s.x, pad2.y - s.y) > REACH2) {
      const a = Math.atan2(Y(pad2.y) - sy, X(pad2.x) - sx);
      g.save();
      g.translate(sx + Math.cos(a) * 30, sy + Math.sin(a) * 30);
      g.rotate(a);
      g.globalAlpha = 0.9 * D;
      g.fillStyle = YELLOW;
      g.beginPath();
      g.moveTo(5, 0);
      g.lineTo(-3, -4);
      g.lineTo(-1, 0);
      g.lineTo(-3, 4);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.globalAlpha = 1;
  }
  // Each frame: on liftoff, reset the flight's map; on landing on a pad, merge it into the course map.
  track(s, t2) {
    const on2 = s.dead ? null : s.on;
    if (this.wasOn && !on2 && !s.dead) {
      this.mapped = [];
      this.found.clear();
    }
    if (on2 === "pad" && this.wasOn !== "pad") {
      const m = this.mapped;
      for (let i = 0; i < m.length; i += 3) {
        const key = Math.round(m[i] * 8) * 65536 + Math.round(m[i + 1] * 8) + 32768;
        if (m[i + 2] || this.chartedAt.has(key)) continue;
        this.chartedAt.add(key);
        this.charted.push(m[i], m[i + 1], m[i + 2], t2 + Math.hypot(m[i] - s.x, m[i + 1] - s.y) / 300);
      }
      this.mapped = [];
      this.found.clear();
    }
    this.wasOn = on2;
  }
  found = /* @__PURE__ */ new Set();
  // how lit a ground point is at night, 0 to 1: by the engine's light and by pings that reached it, fading like their dots
  glowAt = { x: 0, y: 0, r: 1, a: 0 };
  now = 0;
  litAt = (x, y) => {
    const L = this.glowAt;
    let v = L.a > 0 ? L.a * Math.max(0, 1 - Math.hypot(x - L.x, y - L.y) / L.r) : 0;
    for (const p of this.pings) {
      const d = Math.hypot(x - p.x, y - p.y);
      if (d >= p.reach) continue;
      const since = this.now - (p.t + d / 156);
      if (since >= 0) v = Math.max(v, 1 - since / DARK.stays);
    }
    return Math.min(1, v);
  };
  // keep a dot for the flight's map once; pings revisit the same spots, so dots are keyed by position
  keep(x, y, pad2) {
    const key = Math.round(x * 8) * 65536 + Math.round(y * 8) + 32768;
    if (this.found.has(key)) return;
    this.found.add(key);
    this.mapped.push(x, y, pad2);
  }
  // arc length along a ground line at each pixel column, m, cached until a crater changes it
  arcs = /* @__PURE__ */ new WeakMap();
  arcOf(a, k) {
    let out2 = this.arcs.get(a);
    if (out2) return out2;
    out2 = new Float32Array(a.length);
    let run2 = 0, last2 = NaN;
    for (let i = 0; i < a.length; i++) {
      const v = a[i];
      if (!Number.isNaN(v) && !Number.isNaN(last2)) run2 += Math.hypot(1 / k, v - last2);
      out2[i] = run2;
      last2 = v;
    }
    this.arcs.set(a, out2);
    return out2;
  }
  // A ping from (x, y): points along the ground and cave rock, plus the pad's top, within reach and line of sight.
  // Five numbers per point: x, y, arrival time, is-pad, kept-for-map. Also how far the wave travels in each of
  // RAYS directions before it meets ground, rock or a pad, so its ring stops there.
  ping(l, pad2, x, y, t2, reach, sound) {
    const k = l.k, n = l.top.length - 1, back = [], roof = l.roof, cap = l.cap;
    const col = (m) => Math.min(n, Math.max(0, Math.round(m * k)));
    const solid = (px, py) => {
      if (py < heightAt(l, px) - 0.3) return true;
      if (roof && cap) {
        const i = col(px), r = roof[i];
        if (!Number.isNaN(r) && py > r + 0.3 && py < cap[i] - 0.3) return true;
      }
      return false;
    };
    const seen2 = (px, py) => {
      const d = Math.hypot(px - x, py - y), steps = Math.ceil(d / 3);
      for (let i = 1; i < steps; i++) {
        const f = i / steps;
        if (solid(x + (px - x) * f, y + (py - y) * f)) return false;
      }
      return true;
    };
    const take = (px, py, isPad) => {
      const d = Math.hypot(px - x, py - y);
      if (d < reach && seen2(px, py)) back.push(px, py, t2 + d / sound, isPad, 0);
    };
    const line = (a) => {
      const arc = this.arcOf(a, k);
      for (let i = Math.max(1, col(x - reach)); i <= col(x + reach); i++) {
        const py = a[i];
        if (Number.isNaN(py) || Number.isNaN(a[i - 1])) continue;
        const px = i / k, d = Math.hypot(px - x, py - y), gap = 1.5 * (d < reach * 0.45 ? 1 : d < reach * 0.75 ? 2 : 4);
        if (Math.floor(arc[i] / gap) !== Math.floor(arc[i - 1] / gap)) take(px, py, 0);
      }
    };
    line(l.top);
    if (roof && cap) {
      line(roof);
      line(cap);
    }
    if (pad2) for (let px = pad2.x - pad2.len / 2; px <= pad2.x + pad2.len / 2; px += 1.5) take(px, pad2.y, 1);
    const slabs = [pad2, l.launch, ...l.past ?? []].filter((b) => !!b);
    const hits = (px, py) => solid(px, py) || slabs.some((b) => Math.abs(px - b.x) <= b.len / 2 && py <= b.y && py >= b.y - b.thick);
    const stop = new Float32Array(RAYS).fill(reach);
    for (let i = 0; i < RAYS; i++) {
      const ux = Math.cos(i / RAYS * Math.PI * 2), uy = Math.sin(i / RAYS * Math.PI * 2);
      for (let d = 0.5; d < reach; d += 0.5) if (hits(x + ux * d, y + uy * d)) {
        stop[i] = d;
        break;
      }
    }
    return { t: t2, x, y, reach, back, stop };
  }
  // Windsock at a pad's left end: a 16 px pole (as tall as the lamp mast) and an 11 px sock in four red and white
  // bands, narrowing from 4 px to 2. Hangs down in still air, level at 7 m/s, flutters more in stronger wind.
  sock(x, y, wind, t2, seed2) {
    const g = this.g, top = y - 16, s = Math.min(1, Math.abs(wind) / 7), dir = wind < 0 ? -1 : 1;
    g.fillStyle = "rgba(255,255,255,0.35)";
    g.fillRect(x - 0.5, top, 1, 16);
    const a = (0.12 + 0.88 * s) * (Math.PI / 2) + Math.sin(t2 * (6 + 6 * s) + seed2) * 0.12 * s;
    const ux = Math.sin(a) * dir, uy = Math.cos(a), nx = uy, ny = -ux, L = 11;
    for (let i = 0; i < 4; i++) {
      const u0 = i / 4 * L, u1 = (i + 1) / 4 * L, w0 = 2 - i / 4 * 0.9, w1 = 2 - (i + 1) / 4 * 0.9;
      const k0 = Math.sin(t2 * 11 + seed2 + i) * 0.4 * s * (i / 4), k1 = Math.sin(t2 * 11 + seed2 + i + 1) * 0.4 * s * ((i + 1) / 4);
      g.fillStyle = i % 2 ? "#ececec" : "#ff453a";
      g.beginPath();
      g.moveTo(x + ux * u0 + nx * (w0 + k0), top + uy * u0 + ny * (w0 + k0));
      g.lineTo(x + ux * u1 + nx * (w1 + k1), top + uy * u1 + ny * (w1 + k1));
      g.lineTo(x + ux * u1 - nx * (w1 - k1), top + uy * u1 - ny * (w1 - k1));
      g.lineTo(x + ux * u0 - nx * (w0 - k0), top + uy * u0 - ny * (w0 - k0));
      g.closePath();
      g.fill();
    }
  }
};

// src/icons.ts
var NS = "http://www.w3.org/2000/svg";
var PATHS = {
  rocket: [
    "M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5",
    "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09",
    "M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z",
    "M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05"
  ],
  sound: [
    "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z",
    "M16 9a5 5 0 0 1 0 6",
    "M19.364 18.364a9 9 0 0 0 0-12.728"
  ],
  copy: ["M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z", "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"],
  check: ["M20 6 9 17l-5-5"],
  night: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"],
  auto: ["M12 8a2.83 2.83 0 0 0 4 4 4 4 0 1 1-4-4", "M12 2v2", "M12 20v2", "m4.9 4.9 1.4 1.4", "m17.7 17.7 1.4 1.4", "M2 12h2", "M20 12h2", "m6.3 17.7-1.4 1.4", "m19.1 4.9-1.4 1.4"],
  leave: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5", "M21 12H9"],
  muted: [
    "M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z",
    "m16.5 14.5 5-5",
    "m16.5 9.5 5 5"
  ]
};
function icon(name, size, stroke) {
  const svg = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": stroke, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, String(v));
  for (const d of PATHS[name]) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

// src/state.ts
var state = () => window.lobby?.state;
var count = (v) => typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
async function readBest(kind2) {
  const own = count(await state()?.get(`best:${kind2}`).catch(() => 0));
  return own || kind2 !== "capsule" ? own : count(await state()?.get("best").catch(() => 0));
}
async function keepBest(kind2, run2) {
  const s = state(), was = await readBest(kind2);
  if (!s || run2 <= was) return was;
  await s.set(`best:${kind2}`, run2).catch(() => void 0);
  return run2;
}
var readSound = async () => await state()?.get("sound").catch(() => true) !== false;
var keepSound = (on2) => state()?.set("sound", on2).catch(() => void 0);
var readNight = async () => await state()?.get("night").catch(() => true) !== false;
var keepNight = (on2) => state()?.set("night", on2).catch(() => void 0);
var cutName = (v) => typeof v === "string" ? [...v.trim()].slice(0, 32).join("").trim() : "";
var readName = async () => cutName(await state()?.get("name").catch(() => ""));
var keepName = (name) => state()?.set("name", name).catch(() => void 0);

// src/page.ts
var TIME = 1.5;
var H = 1 / 120;
var AGAIN = 2.5;
var FUEL_TICKS = 28;
var KEY = { ArrowUp: "up", KeyW: "up", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
var $ = (s) => document.querySelector(s);
var box = $(".game");
var world = $(".world");
var sky = $(".sky");
var stars = $(".stars");
var ground = $(".ground");
var wake = $(".wake");
var meter = $(".fuel");
var track = $(".fuel-track");
var bestBox = $(".best");
var bestNum = $(".best b");
var mute = $(".mute");
var quit = $(".quit");
var copy = $(".copy");
var live = $(".live");
var net = $(".net");
var ms = $(".ms");
var hint = $(".hint");
var readBox = $(".read");
var ask = $(".ask");
var askName = $(".ask input");
var board = $(".board");
var say = $(".say");
var arrow = $(".arrow");
for (let i = 0; i < FUEL_TICKS; i++) track.append(Object.assign(document.createElement("i"), { className: "is-lit" }));
var showBest = (n) => {
  bestNum.textContent = String(n);
  bestBox.setAttribute("aria-label", `Your best: ${n} ${n === 1 ? "pad" : "pads"} landed in a row`);
};
var showSound = () => {
  const on2 = soundOn();
  mute.replaceChildren(icon(on2 ? "sound" : "muted", 15, 1.7));
  mute.setAttribute("aria-pressed", String(!on2));
  mute.setAttribute("aria-label", on2 ? "Mute the game" : "Turn the sound back on");
  mute.title = on2 ? "Mute (M)" : "Sound on (M)";
};
var toggleSound = () => {
  setSound(!soundOn());
  showSound();
  void keepSound(soundOn());
};
var nightBox = $(".night");
var isNight = () => together?.game ? together.game.night === true : DARK.all > 0;
var showNight = () => {
  const on2 = isNight(), guest = together?.role === "guest";
  nightBox.disabled = guest;
  if (guest) {
    nightBox.title = on2 ? "Night: the host\u2019s choice" : "Auto: the host\u2019s choice";
  }
  nightBox.replaceChildren(icon(on2 ? "night" : "auto", 15, 1.7));
  nightBox.setAttribute("aria-pressed", String(on2));
  nightBox.setAttribute("aria-label", on2 ? "Night: every pad in the dark. Switch to auto" : "Auto: some pads in the dark. Switch to night");
  if (!guest) nightBox.title = on2 ? "Night (N)" : "Auto (N)";
};
var nightRead = readNight();
var toggleNight = () => {
  if (together?.role === "guest") return;
  DARK.all = (together?.game ? together.game.night : DARK.all > 0) ? 0 : 1;
  showNight();
  void keepNight(DARK.all > 0);
  if (together) void lobby()?.send({ t: "night", on: DARK.all > 0 });
};
var seed = Math.floor(Math.random() * 2147483647);
var paint = new Painter(sky, ground, wake, stars);
var voice = flightSound();
var keys = { up: false, left: false, right: false };
var S = { d: 0, nx: 0, ny: 1, pad: false };
var land = null;
var ship = null;
var pad = null;
var t = 0;
var last = performance.now();
var again = 0;
var fitting = 0;
var fitted = [0, 0];
var displayedPercent = -1;
var litTicks = -1;
var kind = "apollo";
var solo = null;
var at2 = 0;
var anew = 0;
var held = null;
var dragAt = null;
var view = 0;
var viewDpr = 0;
var scroll = 0;
var zoom = 1;
var shift = 0;
var SOLO_PAD = 120;
var SOLO_PADS = 10;
var run = 0;
var most = 0;
var fetchBest = (k) => void readBest(k).then((n) => {
  if (k === kind && n > most) {
    most = n;
    showBest(most);
  }
});
var landed = () => {
  run += 1;
  if (run <= most) return;
  most = run;
  showBest(most);
  const k = kind;
  void keepBest(k, run).then((kept) => {
    if (k === kind && kept > most) {
      most = kept;
      showBest(most);
    }
  });
};
var fit = () => {
  if (together?.game) {
    build();
    return;
  }
  world.style.cssText = "";
  sky.style.cssText = "";
  stars.style.cssText = "";
  const w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  fitted = [w, h];
  solo = { w: WORLD_W, h: WORLD_H };
  land = courseOf(seed, solo.w, solo.h, K, SOLO_PAD, SOLO_PADS);
  const L = land.launch, floor = L.y - 32 / K;
  const start = { x: L.x, y: floor + PAD_THICK / K, len: SOLO_PAD / K, thick: PAD_THICK / K, born: 0, gone: 0, used: true, ground: true };
  land.launch = start;
  view = 0;
  scale();
  ship = shipAt(land, kind, ship && !ship.dead ? fuelOf(ship) : 1);
  at2 = 0;
  pad = soloPad(0);
  paint.walls(pad);
  held = null;
  scroll = clamp(land.launch.x * K - view / 2, 0, Math.max(0, solo.w - view));
};
var soloPad = (i) => {
  const c = land?.course?.[i];
  return c ? { x: c.x, y: c.y + PAD_THICK / K, len: SOLO_PAD / K, thick: PAD_THICK / K, born: t, gone: 0, used: false, ground: true, night: nightPad(seed, i, SOLO_PADS) } : null;
};
var nextPad = () => {
  if (!land || !pad) return;
  (land.past ??= []).push(land.launch);
  land.launch = pad;
  at2 += 1;
  pad = soloPad(at2);
  if (!pad) anew = t + 1.5;
  paint.walls(pad);
};
var refit = () => {
  if (together?.game || solo && land) {
    scale();
    return;
  }
  if (!land) {
    fit();
    return;
  }
  if (box.clientWidth === fitted[0] && box.clientHeight === fitted[1]) return;
  window.clearTimeout(fitting);
  fitting = window.setTimeout(fit, 150);
};
var heard = { body: null, lvl: [0, 0, 0], thr: 0, stage: 1, big: true, t: 0, over: false, resting: true, crashed: false, landed: true, dud: 0, booster: null, rho: RHO, alt: 0, q: 0, speed: 0, vv: 0, heat: 0, a: 0, pro: 0, legs: 1, gearCmd: true };
var hear = (s, l, there) => {
  const sp = Math.hypot(s.vx, s.vy);
  let alt = Infinity;
  for (let i = 0; i < s.craft.legs.length; i++) {
    const bx = s.points[2 * i], by = s.points[2 * i + 1];
    alt = Math.min(alt, surfaceAt(l, there, worldX(s, bx, by), worldY(s, bx, by), S).d);
  }
  heard.body = s.craft.body;
  heard.stage = s.craft.body.stage;
  heard.big = s.craft.kind === "booster";
  heard.legs = s.legs;
  heard.gearCmd = s.down;
  heard.lvl = s.lvl;
  heard.thr = s.thr;
  heard.t = t;
  heard.over = heard.crashed = s.dead;
  heard.resting = heard.landed = !!s.on;
  heard.alt = Math.max(0, alt);
  heard.speed = sp;
  heard.q = 0.5 * RHO * sp * sp;
  heard.vv = s.vy;
  heard.heat = Math.sqrt(RHO) * (sp / 100) ** 3;
  heard.a = s.a;
  if (sp > 0.5) heard.pro = Math.atan2(s.vx, s.vy);
  return heard;
};
var skyShown = 1;
var sun = 1;
var pingsHeard = 0;
var wasNight = true;
var quick = false;
var night = (real) => {
  const making = !!pad && !pad.used && !pad.dark && ship?.on !== "pad";
  const dark = isNight() || making && !!pad.night;
  if (isNight() !== wasNight) {
    wasNight = isNight();
    quick = true;
  }
  const dusk = quick ? 1.2 : DARK.dusk, dawn = quick ? 1.2 : DARK.dawn;
  sun = clamp(sun + (dark ? real / Math.max(0.1, dusk) : -real / Math.max(0.1, dawn)), 0, 1);
  if (sun === 0 || sun === 1) quick = false;
  paint.dim = DARK.most * sun * sun * (3 - 2 * sun);
  const shown = 1 - paint.dim;
  if (Math.abs(shown - skyShown) > 4e-3 || shown !== skyShown && (shown === 0 || shown === 1) || !sky.style.opacity) {
    skyShown = shown;
    sky.style.opacity = shown.toFixed(3);
  }
};
var readout = (s) => {
  const on2 = (paint.dim > 0.5 || paint.cave > 0.05) && !s.dead && !s.on;
  readBox.classList.toggle("is-on", on2);
  if (!on2 || !land) return;
  const [down, across, high] = readBox.children, safe = s.craft.safe;
  const num = (v, over) => `<b class="${over ? "is-over" : ""}">${Math.abs(v).toFixed(1)}</b> <i>m/s</i>`;
  const put = (el, html) => {
    if (el.innerHTML !== html) el.innerHTML = html;
  }, feet = worldY(s, 0, s.craft.legs[0].foot[1]);
  put(down, `${s.vy <= 0 ? "\u2193" : "\u2191"} ${num(s.vy, -s.vy > safe.vn)}`);
  put(across, `${s.vx >= 0 ? "\u2192" : "\u2190"} ${num(s.vx, Math.abs(s.vx) > safe.vt)}`);
  put(high, `<i>${Math.max(0, feet - heightAt(land, s.x)).toFixed(0)} m up</i>`);
  const g = together?.game ?? solo, b = s.craft.body, x = shift + (s.x * K - paint.scroll) * zoom, y = ((g?.h ?? 0) - s.y * K) * zoom, out2 = b.core / 2 * K * zoom + 30, w = box.clientWidth, left = x > w * 0.7;
  readBox.style.left = left ? "" : `${Math.round(x + out2)}px`;
  readBox.style.right = left ? `${Math.round(w - x + out2)}px` : "";
  readBox.style.top = `${Math.round(y)}px`;
};
var hash = (sd, n) => {
  let x = (sd ^ Math.imul(n, 2654435761)) >>> 0;
  x = Math.imul(x ^ x >>> 16, 2246822507) >>> 0;
  x = Math.imul(x ^ x >>> 13, 3266489909) >>> 0;
  return ((x ^ x >>> 16) >>> 0) / 4294967296;
};
var windFor = (sd, i, of, now) => {
  const far = i / Math.max(1, of), steady = (hash(sd, i * 7 + 1) * 2 - 1) * (1 + 8 * far);
  const u = now / 1.6, j = Math.floor(u), f = u - j, e = f * f * (3 - 2 * f), a = hash(sd, 1e3 + i * 97 + j), b = hash(sd, 1001 + i * 97 + j);
  return steady + ((a + (b - a) * e) * 2 - 1) * (0.8 + 3.5 * far);
};
var dig = (s) => {
  if (!land || !s.hit) return;
  const f = FLY.size * (s.craft.kind === "booster" ? 1.6 : 1);
  if (crater(land, s.hit.x, s.hit.y, 10 * f, 5 * f)) paint.dent(land, s.hit.x, 10 * f);
};
var advance = (real) => {
  if (!land || !ship) return;
  t += real;
  const there = pad && !pad.gone ? pad : null;
  const hands = !together?.game || together.game.phase === "play" && mine()?.flying === true && !(together.game.closed && ship.on);
  ship.steer = hands ? (keys.right ? 1 : 0) - (keys.left ? 1 : 0) : 0;
  ship.thr += clamp((hands && keys.up ? 1 : 0) - ship.thr, -real * 8, real * 3.2);
  const g = together?.game, clock = Date.now() / 1e3;
  WIND.now = g ? g.phase === "play" || g.phase === "between" ? windFor(g.seed, g.round, g.pads, clock) : 0 : solo ? windFor(seed, at2 + 1, SOLO_PADS, clock) : 0;
  const deep = g ? g.phase === "play" || g.phase === "between" ? (g.round - 1) / Math.max(1, g.pads - 1) : 0 : solo ? at2 / (SOLO_PADS - 1) : 0;
  paint.deep += (clamp(deep, 0, 1) - paint.deep) * (1 - Math.exp(-real / 3));
  const was = ship.on;
  for (let left = real * TIME; left > 1e-6; left -= H) step(ship, land, there, Math.min(H, left));
  if (together?.game) touching(ship);
  const now = hear(ship, land, there);
  for (const e of ship.ev) {
    if (e === "touchdown") {
      voice?.event("touchdown", now);
      paint.gas("land");
      if (together?.game) {
        if (ship.on === "pad" && pad) {
          pad.used = true;
          landedOn();
        } else if (ship.on === "hill") paint.grit(ship);
      } else if (ship.on === "pad" && pad) {
        if (!pad.used) {
          landed();
          pad.used = true;
          nextPad();
        }
      } else if (ship.on === "hill") paint.grit(ship);
    } else if (e === "liftoff") {
      if (was === "launch") voice?.event("liftoff", now);
    } else if (e === "gear") voice?.event("gear", now);
    else if (e === "crash") {
      paint.explode(ship);
      dig(ship);
      voice?.event("crash", now);
      again = t + (together?.game ? 2 : AGAIN);
      run = 0;
    }
  }
  ship.ev.length = 0;
  if (!together?.game && anew && t >= anew) {
    anew = 0;
    seed = Math.floor(Math.random() * 2147483647);
    fit();
    return;
  }
  if (ship.dead && t >= again) {
    if (!together?.game) ship = shipAt(land, kind);
    else if (mine()?.flying && together.game.phase !== "over") {
      const home = (mine()?.landed ?? 0) > 0 && pad ? pad : null, s = placeMe(home ?? land.launch);
      if (s) {
        if (home) s.on = "pad";
        ship = s;
      } else again = t + 0.3;
    }
  }
  paint.step(real * TIME);
  voice?.frame(now, real);
  const fuel = ship.dead ? 0 : clamp(fuelOf(ship), 0, 1);
  const percent = Math.round(fuel * 100);
  if (percent !== displayedPercent) {
    displayedPercent = percent;
    meter.setAttribute("aria-valuenow", String(percent));
  }
  meter.classList.toggle("is-low", fuel < 0.2);
  const filled = Math.ceil(fuel * FUEL_TICKS);
  if (filled !== litTicks) {
    litTicks = filled;
    Array.from(track.children).forEach((tick, i) => tick.classList.toggle("is-lit", i < filled));
  }
};
var perf = $(".perf");
var tiles = () => {
  const a = paint.airTiles();
  return a ? `
tiles ${a.on}/${a.of} in ${a.rects}, read ${a.late} late` : "";
};
var fresh = () => ({ frames: 0, cpu: 0, cpuMax: 0, step: [], draw: [], since: performance.now() });
var seen = fresh();
var tune = $(".tune");
tune.addEventListener("keydown", (e) => e.stopPropagation());
var notePerf = (at3, cpu) => {
  const air = paint.airMs();
  seen.frames++;
  seen.cpu += cpu;
  seen.cpuMax = Math.max(seen.cpuMax, cpu);
  seen.step.push(...air.step);
  seen.draw.push(...air.draw);
  if (at3 - seen.since < 1e3) return;
  const f = (n) => n.toFixed(2).padStart(6);
  const line = (name, l) => `${name} ${l.length ? f(l.reduce((a, b) => a + b, 0) / l.length) : "     \u2013"} ms  worst ${l.length ? f(Math.max(...l)) : "     \u2013"}`;
  perf.textContent = `${Math.round(seen.frames * 1e3 / (at3 - seen.since))} fps
${line("frame", [seen.cpu / seen.frames]).replace(/worst.*/, `worst ${f(seen.cpuMax)}`)}
${line("air  ", seen.step)}
${line("drawn", seen.draw)}${tiles()}`;
  seen = fresh();
  seen.since = at3;
};
var frames = 0;
var framesFrom = 0;
var fps = 0;
var path = "";
var showNet = () => {
  if (!together) return;
  const parts = [], alone = (together.game?.players.length ?? 1) < 2;
  if (together.role === "host") parts.push("host");
  else if (together.rtt) parts.push(`${Math.max(1, Math.round(together.rtt))} ms`);
  if (path && !alone) parts.push(path);
  if (fps) parts.push(`${fps} fps`);
  ms.textContent = parts.join(" \xB7 ");
  ms.title = together.role === "host" ? "You host this game, so nothing of yours waits on the network. Others see their round trip to you." : "Round trip to the host, how Lobby reaches them, and frames per second. Your own rocket never waits on it.";
};
var countFrames = (at3) => {
  frames++;
  if (at3 - framesFrom < 1e3) return;
  if (at3 - framesFrom < 2e3) {
    fps = Math.round(frames * 1e3 / (at3 - framesFrom));
    showNet();
  }
  frames = 0;
  framesFrom = at3;
};
var frame = (at3) => {
  requestAnimationFrame(frame);
  const real = clamp((at3 - last) / 1e3, 0, 0.05), began = performance.now();
  last = at3;
  advance(real);
  if (together) countFrames(at3);
  if (together?.game || solo) follow(real);
  if (together?.game) {
    others(real);
    tellWhere(at3);
    talk(at3);
  }
  if (land && ship) {
    night(real);
    paint.frame(real * TIME, land, pad, ship, t);
    readout(ship);
    if (paint.pingsMade !== pingsHeard) {
      pingsHeard = paint.pingsMade;
      voice?.ping();
    }
  }
  if (!perf.hidden) notePerf(at3, performance.now() - began);
};
var TOGETHER = "apollo";
var lobby = () => window.lobby?.shared;
var SPOT = 60;
var WORLD_W = 10800;
var WORLD_H = 800;
var padSize = (g) => Math.min(g.w * 0.25, Math.max(180, g.spots * SPOT + 40));
var together = null;
var people = /* @__PURE__ */ new Map();
var mine = () => together?.game?.players.find((x) => x.p === together.you);
var ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
var scale = () => {
  const g = together?.game ?? solo;
  if (!g) {
    world.style.cssText = "";
    sky.style.cssText = "";
    stars.style.cssText = "";
    zoom = 1;
    shift = 0;
    return;
  }
  if (innerWidth < 1 || innerHeight < 1) return;
  const k = innerHeight / g.h, wide = Math.min(g.w, Math.ceil(innerWidth / k));
  zoom = k;
  shift = (innerWidth - wide * k) / 2;
  paint.ui = 1 / k;
  world.style.cssText = `width:${wide}px;height:${g.h}px;left:${shift}px;transform:scale(${k})`;
  const dpr = Math.min((window.devicePixelRatio || 1) * k, 16384 / (wide + (g.w - wide) * STARS));
  if ((view !== wide || Math.abs(dpr - viewDpr) > 0.01) && land) {
    view = wide;
    viewDpr = dpr;
    paint.resize(view, g.h, dpr, g.w);
    sky.style.cssText = `width:${g.w}px;transition:opacity 500ms ease-out`;
    stars.style.cssText = `width:${view + (g.w - view) * STARS}px;transition:opacity 500ms ease-out`;
    paint.backdrop(land);
    paint.walls(pad);
  }
};
var look2 = (by) => {
  const g = together?.game ?? solo;
  if (g && view && land) held = clamp((held ?? scroll) + by / zoom, 0, Math.max(0, g.w - view));
};
var follow = (real) => {
  const game = together?.game, g = game ?? solo, v = view;
  if (!land || !v || !g) return;
  const x = (game ? mine()?.flying : true) && ship ? ship.x : (pad ?? land.launch).x;
  const most2 = Math.max(0, g.w - v), want = clamp(x * K - v / 2, 0, most2);
  if (held !== null) scroll = held = clamp(held, 0, most2);
  else {
    scroll += (want - scroll) * (1 - Math.pow(0.03, real));
    if (Math.abs(want - scroll) < 0.2) scroll = want;
  }
  paint.scroll = Math.round(scroll * 2) / 2;
  sky.style.transform = `translateX(${-paint.scroll}px)`;
  stars.style.transform = `translateX(${-paint.scroll * STARS}px)`;
  const px = pad && (!game || game.phase === "play") ? pad.x * K - paint.scroll : NaN, off = px < -8 ? -1 : px > v + 8 ? 1 : 0;
  arrow.hidden = !off;
  if (off) {
    arrow.classList.toggle("is-left", off < 0);
    arrow.style.top = `${Math.round((g.h - pad.y * K) * zoom - 18)}px`;
  }
};
var placeMe = (d = land.launch) => {
  const g = together.game, me = mine(), l = land, wide = widthOf(TOGETHER);
  const n = Math.max(1, g.spots), each = d.len / n, spot = Math.min(n - 1, Math.max(0, me?.spot ?? 0));
  const lo = d.x - d.len / 2 + wide / 2, hi = d.x + d.len / 2 - wide / 2, want = clamp(d.x - d.len / 2 + each * (spot + 0.5), lo, hi);
  const there = [...people].filter(([p, o]) => counts(p, o)).map(([, o]) => o).filter((o) => !o.dead && Math.abs(o.x - d.x) <= d.len / 2 + wide && o.y - d.y < 30).map((o) => o.x);
  const clear = (x) => there.every((o) => Math.abs(o - x) >= wide * GAP);
  for (let k = 0; k <= Math.ceil(hi - lo); k++) for (const x of [want + k, want - k]) if (x >= lo && x <= hi && clear(x)) return shipAt(l, TOGETHER, 1, x, d);
  return null;
};
var GAP = 1.5;
var widthOf = (k) => {
  const p = CRAFTS[k].pts;
  let a = Infinity, b = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    a = Math.min(a, p[i]);
    b = Math.max(b, p[i]);
  }
  return b - a;
};
var build = () => {
  const g = together.game, key = `${g.seed}:${g.w}:${g.h}:${g.spots}`;
  if (g.w === 0) return;
  if (key === together.built && land) {
    scale();
    return;
  }
  together.built = key;
  fitted = [g.w, g.h];
  land = courseOf(g.seed, g.w, g.h, K, padSize(g), g.pads);
  const L = land.launch, floor = L.y - 32 / K;
  const start = { x: L.x, y: floor + PAD_THICK / K, len: padSize(g) / K, thick: PAD_THICK / K, born: 0, gone: 0, used: true, ground: true };
  land.launch = together.start = start;
  solo = null;
  view = 0;
  scale();
  together.round = -1;
  pads(g);
  ship = mine()?.flying ? placeMe() ?? shipAt(land, TOGETHER, 1, land.launch.x, land.launch) : null;
  if (!ship) {
    ship = shipAt(land, TOGETHER);
    ship.dead = true;
  }
  for (const o of people.values()) o.s = shipAt(land, o.s.craft.kind);
  held = null;
  scroll = clamp(land.launch.x * K - view / 2, 0, Math.max(0, g.w - view));
};
var pads = (g) => {
  if (!land?.course || !together.start || g.round === together.round) return;
  together.round = g.round;
  held = null;
  const list = [];
  const len = padSize(g) / K, thick = PAD_THICK / K;
  (land.course ?? []).slice(0, g.round).forEach((c, i) => list.push({ x: c.x, y: c.y + thick, len, thick, born: 0, gone: 0, used: false, ground: true, night: nightPad(g.seed, i, g.pads) }));
  together.pads = list;
  const near = (x) => [...people.entries()].some(([p, o]) => p < together.you && !o.dead && Math.abs(o.x - x) < widthOf(TOGETHER) * GAP && Math.abs(o.y - (ship?.y ?? 0)) < 5);
  const stays = !!ship && !ship.dead && ship.on === "pad" && !!pad && g.round >= 2 && Math.abs(pad.x - list[g.round - 2].x) < 1e-6 && !near(ship.x);
  pad = g.phase === "play" || g.phase === "between" ? list[g.round - 1] ?? null : null;
  if (pad) pad.used = false;
  land.launch = g.round >= 2 ? list[g.round - 2] : together.start;
  land.past = g.round >= 2 ? [together.start, ...list.slice(0, g.round - 2)] : [];
  paint.walls(pad);
  if (mine()?.flying && ship) ship = stays ? shipAt(land, TOGETHER, 1, ship.x, land.launch) : placeMe() ?? shipAt(land, TOGETHER, 1, land.launch.x, land.launch);
};
var landedOn = () => {
  const g = together?.game;
  if (g?.phase === "play" && mine()?.landed === 0) void lobby()?.send({ t: "landed", round: g.round });
  if (pad) pad.dark = true;
};
var touching = (s) => {
  if (s.dead || s.on) return;
  for (const [p, o] of people) {
    if (!o.on || o.dead || !counts(p, o)) continue;
    const pts = o.s.points, high = outlineSpan(o.s.craft).top;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      if (pts[i + 1] > high) continue;
      const x = worldX(o.s, pts[i], pts[i + 1]), y = worldY(o.s, pts[i], pts[i + 1]);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    y1 = Math.max(y1, worldY(o.s, 0, high));
    for (let i = 0; i < s.points.length; i += 2) {
      const x = worldX(s, s.points[i], s.points[i + 1]), y = worldY(s, s.points[i], s.points[i + 1]);
      if (x > x0 - 0.3 && x < x1 + 0.3 && y > y0 - 0.3 && y < y1 + 0.3) {
        blowUpOn(s);
        return;
      }
    }
  }
};
var counts = (p, o) => performance.now() - o.seen <= 3e3 && !!together?.game?.players.some((x) => x.p === p && x.flying);
var others = (real) => {
  const g = together.game, list = [], now = performance.now(), waiting = g.phase === "waiting" || g.phase === "count";
  const ease = 1 - Math.pow(0.55, real * 60);
  for (const [p, o] of people) {
    const who = g.players.find((x2) => x2.p === p);
    if (!who?.flying || now - o.seen > 3e3) continue;
    const s = o.s;
    if (o.dead && !o.was) {
      o.was = true;
      s.x = o.x;
      s.y = o.y;
      s.a = o.a;
      s.vx = o.vx;
      s.vy = o.vy;
      s.hit = { x: o.hx, y: o.hy, side: 0 };
      s.dead = true;
      paint.explode(s);
      dig(s);
    }
    if (!o.dead && o.was) {
      o.was = false;
      s.dead = false;
      s.x = o.x;
      s.y = o.y;
      s.a = o.a;
    }
    if (o.dead) continue;
    const ahead = o.on ? 0 : Math.min(0.5, (now - o.seen) / 1e3 + together.lag) * TIME;
    const x = o.x + o.vx * ahead, y = o.y + o.vy * ahead, a = o.a + o.w * ahead;
    s.x += (x - s.x) * ease;
    s.y += (y - s.y) * ease;
    s.a += (a - s.a) * ease;
    if (Math.hypot(x - s.x, y - s.y) > 40) {
      s.x = x;
      s.y = y;
      s.a = a;
    }
    s.vx = o.vx;
    s.vy = o.vy;
    s.w = o.w;
    s.on = o.on ? "pad" : null;
    const T = s.craft.body.thrusters;
    for (let i = 0; i < T.length; i++) s.lvl[i] = T[i].side ? 0 : o.lv;
    list.push({ s, name: who.name, ready: waiting && who.ready });
  }
  paint.others = list;
  paint.ready = waiting && mine()?.ready === true;
};
var tellWhere = (now) => {
  if (!ship || !together || now - together.sent < 50 || !mine()?.flying) return;
  together.sent = now;
  if (now - together.pinged > 2e3) {
    together.pinged = now;
    void lobby()?.send({ t: "ping", n: now }, { fast: true });
  }
  let lv = 0;
  ship.craft.body.thrusters.forEach((T, i) => {
    if (!T.side) lv = Math.max(lv, ship.lvl[i]);
  });
  const r = (v, d) => +v.toFixed(d);
  const at3 = { t: "at", x: r(ship.x, 2), y: r(ship.y, 2), a: r(ship.a, 3), vx: r(ship.vx, 2), vy: r(ship.vy, 2), w: r(ship.w, 3), lv: r(lv, 2), l: ship.legs, on: ship.on && !ship.dead ? 1 : 0, d: ship.dead ? 1 : 0, hx: r(ship.hit?.x ?? ship.x, 2), hy: r(ship.hit?.y ?? ship.y, 2) };
  const same = `${at3.x} ${at3.y} ${at3.a} ${at3.lv} ${at3.l} ${at3.on} ${at3.d}`;
  if ((at3.on || at3.d) && same === together.said && now - together.saidAt < 500) return;
  together.said = same;
  together.saidAt = now;
  void lobby()?.send(at3, { fast: true });
};
var talk = (now) => {
  if (!together?.game || now - together.told < 200) return;
  together.told = now;
  const g = together.game, me = mine(), left = Math.max(0, together.ends - now), secs = Math.ceil(left / 1e3);
  const ready = g.players.filter((x) => x.flying && x.ready).length, flying = g.players.filter((x) => x.flying);
  let main = "", sub = "", dim = false;
  if (!me?.flying && g.phase !== "waiting") {
    main = "Watching";
    sub = "You'll fly in the next game.";
  } else if (me && !me.flying) {
    main = "Watching";
    sub = "Six fly at once: you\u2019ll fly when a place comes free.";
  } else if (g.phase === "waiting") {
    if (g.players.length === 1) main = "Waiting for others";
    else if (me?.ready) {
      const wait = flying.filter((x) => !x.ready).map((x) => x.name);
      main = wait.length ? `Waiting for ${wait.join(", ")}` : "Starting";
    } else main = "Press R when you\u2019re ready";
    sub = g.players.length === 1 ? together.role === "host" ? "Invite them with the copy button, top right" : "" : together.role === "host" && ready >= 2 && !me?.ready ? "" : together.role === "host" && ready >= 2 ? "S starts now" : "";
  } else if (g.phase === "count") main = String(Math.max(1, secs));
  else if (g.phase === "play") {
    if (me && me.landed > 0) {
      main = `Landed ${ordinal(me.landed)}`;
      sub = together.ends ? "Waiting for the rest" : "";
    } else if (g.closed) {
      const up = ship && !ship.dead && !ship.on;
      main = up ? "Time\u2019s up \xB7 land now" : "You missed this pad";
      sub = up ? "Miss, and you start the next pad with everyone" : "You\u2019ll start the next one with everyone";
    } else if (together.ends) {
      main = `0:${String(secs).padStart(2, "0")}`;
      sub = "to lift off";
      dim = !!ship && !ship.dead && !ship.on;
    }
  } else if (g.phase === "between") main = g.round >= g.pads ? "" : "Next pad";
  else if (g.phase === "over") {
    const top = [...g.players].sort((a, b) => b.points - a.points)[0];
    main = top ? `${top.p === together.you ? "You win" : `${top.name} wins`} \xB7 ${top.points} points` : "Game over";
    sub = together.role === "host" ? "S plays again" : "Waiting for the host";
  }
  say.children[0].textContent = main;
  say.children[1].textContent = sub;
  say.classList.toggle("is-dim", dim);
  const rows = [...g.players].sort((a, b) => g.phase === "waiting" ? a.spot - b.spot : b.points - a.points);
  board.replaceChildren(...rows.map((x) => {
    const row = document.createElement("p"), who = document.createElement("span"), what = document.createElement("b");
    who.textContent = x.p === together.you ? "You" : x.name;
    what.textContent = !x.flying ? "watching" : g.phase === "waiting" || g.phase === "count" ? x.ready ? "\u2713" : "\u2013" : String(x.points);
    row.classList.toggle("is-you", x.p === together.you);
    row.classList.toggle("is-ok", g.phase === "waiting" && x.ready || g.phase === "play" && x.landed > 0);
    row.append(who, what);
    return row;
  }));
};
var fromHost = (data) => {
  if (!together || typeof data !== "object" || data === null) return;
  const m = data;
  if (m.t === "game") {
    const g = data;
    if (![g.seed, g.w, g.h, g.spots, g.round, g.pads, g.left].every(Number.isFinite) || !Array.isArray(g.players)) return;
    g.players = g.players.filter((x) => x && Number.isFinite(x.p) && KINDS.includes(x.kind)).map((x) => ({ ...x, name: String(x.name ?? "").slice(0, 32) }));
    const first = !together.game;
    together.game = g;
    showNight();
    together.ends = g.left >= 0 ? performance.now() + g.left : 0;
    for (const p of [...people.keys()]) if (!g.players.some((x) => x.p === p)) people.delete(p);
    if (first) {
      paint.simple = true;
      hint.classList.add("is-gone");
      box.classList.add("is-together");
    }
    build();
    if (land) pads(g);
    const me = mine();
    if (together.role === "host" && me && hostName && me.name !== hostName && performance.now() - together.named > 1e3) {
      together.named = performance.now();
      void lobby()?.send({ t: "name", name: hostName });
    }
    if (me && !me.flying && ship && !ship.dead) ship.dead = true;
    if (me?.flying && ship?.dead && g.phase === "waiting") ship = placeMe() ?? ship;
    together.told = 0;
    return;
  }
  if (m.t === "pong") {
    const n = data.n;
    if (typeof n === "number" && Number.isFinite(n)) {
      const rtt = performance.now() - n, one = clamp(rtt / 2e3 + 0.025, 0, 0.3);
      together.lag += (one - together.lag) * 0.5;
      together.rtt = together.rtt ? together.rtt + (rtt - together.rtt) * 0.5 : rtt;
      showNet();
    }
    return;
  }
  if (m.t === "pos" && land) {
    const list = data.list;
    if (!Array.isArray(list)) return;
    const n = (v) => typeof v === "number" && Number.isFinite(v) ? v : 0;
    for (const e of list) {
      if (!e || e.p === together.you || ![e.p, e.x, e.y, e.a].every(Number.isFinite) || !KINDS.includes(e.kind) || !together.game?.players.some((x) => x.p === e.p)) continue;
      let o = people.get(e.p);
      if (!o || o.s.craft.kind !== e.kind) {
        const s = shipAt(land, e.kind);
        s.x = e.x;
        s.y = e.y;
        s.a = e.a;
        o = { s, name: "", x: e.x, y: e.y, a: e.a, vx: 0, vy: 0, w: 0, lv: 0, on: true, dead: false, hx: e.x, hy: e.y, seen: 0, was: false };
        people.set(e.p, o);
      }
      o.x = e.x;
      o.y = e.y;
      o.a = e.a;
      o.vx = n(e.vx);
      o.vy = n(e.vy);
      o.w = n(e.w);
      o.hx = n(e.hx) || e.x;
      o.hy = n(e.hy) || e.y;
      o.lv = clamp(n(e.lv), 0, 1);
      o.s.legs = clamp(n(e.l), 0, 1);
      o.on = e.on === 1;
      o.dead = e.d === 1;
      o.seen = performance.now();
    }
  }
};
var showState = (now) => {
  const on2 = now.state !== "reconnecting";
  live.classList.toggle("is-off", !on2);
  live.title = on2 ? "Live" : "Reconnecting";
  live.setAttribute("aria-label", live.title);
  path = now.path === "direct" || now.path === "relay" ? now.path : "";
  showNet();
};
var leaving = false;
var enter = (now) => {
  if (leaving) return;
  showState(now);
  if (together) return;
  together = { role: now.role, you: now.you, game: null, built: "", round: -1, ends: 0, told: 0, sent: 0, pads: [], lag: 0.05, rtt: 0, pinged: 0, named: 0, said: "", saidAt: 0 };
  say.hidden = false;
  board.hidden = false;
  quit.hidden = false;
  net.hidden = false;
  copy.hidden = !(now.role === "host" && typeof lobby()?.copyInvitation === "function");
  const label = now.role === "host" ? "End the game for everyone (H)" : "Leave the game (H)";
  quit.setAttribute("aria-label", label.replace(" (H)", ""));
  quit.title = label;
  void lobby()?.send({ t: "hello", w: WORLD_W, h: WORLD_H });
  if (now.role === "host") void nightRead.then(() => {
    if (together?.role === "host") void lobby()?.send({ t: "night", on: DARK.all > 0 });
  });
  showNight();
};
var leave = () => {
  if (!together) return;
  together = null;
  people.clear();
  paint.others = [];
  paint.simple = false;
  say.hidden = true;
  board.hidden = true;
  arrow.hidden = true;
  quit.hidden = true;
  net.hidden = true;
  ms.textContent = "";
  fps = 0;
  frames = 0;
  framesFrom = 0;
  copy.hidden = true;
  box.classList.remove("is-together");
  world.style.cssText = "";
  sky.style.cssText = "";
  stars.style.cssText = "";
  paint.scroll = 0;
  showNight();
  fit();
};
var hostName = "";
var nameRead = readName().then((n) => {
  hostName = n;
});
var askForName = () => {
  if (!lobby() || together || leaving || !ask.hidden) return;
  void nameRead.then(() => {
    askName.value = hostName;
    ask.hidden = false;
    hint.classList.add("is-gone");
    keys.up = keys.left = keys.right = false;
    askName.focus();
    askName.select();
  });
};
var stopAsking = () => {
  ask.hidden = true;
  askName.blur();
};
var askDone = () => {
  const name = cutName(askName.value);
  if (!name) return;
  hostName = name;
  void keepName(name);
  stopAsking();
  void hostOrLeave();
};
ask.addEventListener("submit", (e) => e.preventDefault());
askName.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.key === "Enter") {
    e.preventDefault();
    askDone();
  } else if (e.key === "Escape") {
    e.preventDefault();
    stopAsking();
  }
});
var hostOrLeave = async () => {
  const shared = lobby();
  if (!shared) return;
  if (together) {
    leaving = true;
    leave();
    void shared.leave().catch(() => void 0).finally(() => {
      leaving = false;
    });
    return;
  }
  const opened = await shared.open().catch((e) => ({ ok: false, reason: e instanceof Error ? e.message : "The game could not be opened." }));
  if (!opened.ok) {
    say.hidden = false;
    say.children[0].textContent = "";
    say.children[1].textContent = opened.reason;
    setTimeout(() => {
      if (!together) say.hidden = true;
    }, 4e3);
    return;
  }
  const now = await shared.current();
  if (now) enter(now);
};
var CANCELLED = "The person did not join.";
var joinGame = async () => {
  const shared = lobby();
  if (!shared || together || leaving) return;
  const asked = typeof shared.join === "function" ? shared.join().catch((e) => ({ ok: false, reason: e instanceof Error ? e.message : "The game could not be joined." })) : Promise.resolve({ ok: false, reason: "Update Lobby to join a game from here." });
  const joined = await asked;
  if (!joined.ok) {
    if (joined.reason === CANCELLED) return;
    say.hidden = false;
    say.children[0].textContent = "";
    say.children[1].textContent = joined.reason;
    setTimeout(() => {
      if (!together) say.hidden = true;
    }, 4e3);
    return;
  }
  const now = await shared.current();
  if (now) enter(now);
};
var joinIfIn = async () => {
  const shared = lobby();
  if (!shared) return;
  try {
    shared.onMessage(fromHost);
    shared.onChange((now2) => {
      if (now2) {
        enter(now2);
        return;
      }
      const was = together?.role;
      leave();
      if (was && !leaving) {
        say.hidden = false;
        say.children[0].textContent = was === "guest" ? "The host ended the game" : "The game ended";
        say.children[1].textContent = "";
        setTimeout(() => {
          if (!together) say.hidden = true;
        }, 4e3);
      }
    });
  } catch {
    return;
  }
  const now = await shared.current().catch(() => void 0);
  if (now) enter(now);
};
addEventListener("resize", () => {
  if (together?.game || solo) scale();
});
setInterval(() => {
  if (together) void lobby()?.send({ t: "here" }, { fast: true });
}, 1e3);
addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === "KeyM") {
    if (!e.repeat) toggleSound();
    return;
  }
  if (e.code === "KeyN") {
    if (!e.repeat) toggleNight();
    return;
  }
  if (false) {
    if (!e.repeat) showPerf(perf.hidden);
    return;
  }
  if (false) {
    if (!e.repeat) {
      if (!tune.childElementCount) buildTune();
      tune.hidden = !tune.hidden;
    }
    return;
  }
  if (!ask.hidden) return;
  if (e.code === "KeyH") {
    e.preventDefault();
    if (!e.repeat) {
      if (together) void hostOrLeave();
      else askForName();
    }
    return;
  }
  if (e.code === "KeyJ") {
    if (!e.repeat) void joinGame();
    return;
  }
  if (e.code === "KeyR") {
    if (!e.repeat && together?.game?.phase === "waiting" && mine()?.flying) void lobby()?.send({ t: "ready", on: !mine().ready });
    return;
  }
  if (e.code === "KeyS") {
    if (!e.repeat && together?.role === "host") {
      const ph = together.game?.phase;
      if (ph === "waiting") void lobby()?.send({ t: "start" });
      else if (ph === "over") void lobby()?.send({ t: "again" });
    }
    return;
  }
  const k = KEY[e.code];
  if (!k) return;
  keys[k] = true;
  e.preventDefault();
  held = null;
  hint.classList.add("is-gone");
});
addEventListener("keyup", (e) => {
  const k = KEY[e.code];
  if (k) keys[k] = false;
});
addEventListener("wheel", (e) => {
  if (e.ctrlKey || e.target?.closest?.(".tune, .ask")) return;
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerWidth : 1;
  look2((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit);
}, { passive: false });
box.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.target.closest("button, input, a, .tune, .ask, .board")) return;
  dragAt = e.clientX;
  box.setPointerCapture(e.pointerId);
});
box.addEventListener("pointermove", (e) => {
  if (dragAt === null) return;
  look2(dragAt - e.clientX);
  dragAt = e.clientX;
  box.classList.add("is-dragged");
});
var drop = () => {
  dragAt = null;
  box.classList.remove("is-dragged");
};
box.addEventListener("pointerup", drop);
box.addEventListener("pointercancel", drop);
addEventListener("blur", () => {
  keys.up = keys.left = keys.right = false;
});
document.addEventListener("visibilitychange", () => hold(document.visibilityState === "hidden"));
mute.addEventListener("click", () => {
  toggleSound();
  mute.blur();
});
nightBox.addEventListener("click", () => {
  toggleNight();
  nightBox.blur();
});
quit.replaceChildren(icon("leave", 15, 1.7));
copy.replaceChildren(icon("copy", 15, 1.7));
var copied = 0;
copy.addEventListener("click", () => {
  copy.blur();
  void lobby()?.copyInvitation?.().then((r) => {
    if (!r.ok) {
      copy.title = r.reason;
      return;
    }
    copy.replaceChildren(icon("check", 15, 1.7));
    copy.title = "Copied";
    clearTimeout(copied);
    copied = window.setTimeout(() => {
      copy.replaceChildren(icon("copy", 15, 1.7));
      copy.title = "Copy invitation";
    }, 1500);
  });
});
quit.addEventListener("click", () => {
  quit.blur();
  void hostOrLeave();
});
new ResizeObserver(refit).observe(box);
fit();
showBest(0);
showSound();
showNight();
requestAnimationFrame(frame);
requestAnimationFrame(() => box.classList.add("is-in"));
fetchBest(kind);
void joinIfIn();
void readSound().then((on2) => {
  if (on2 !== soundOn()) {
    setSound(on2);
    showSound();
  }
});
nightRead.then((on2) => {
  DARK.all = on2 ? 1 : 0;
  sun = on2 ? 1 : 0;
  wasNight = on2;
  showNight();
});
