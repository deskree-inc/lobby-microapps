// The flight's sounds as they were tuned in Mission Control's mixer: every sound audio.ts makes, by the stage it's
// heard in, and for each whether it plays, how loud, how high, and how heavy (more of its lows and less of its highs,
// or the other way).

export type StageId = 'pad' | 'climb' | 'sep' | 'space' | 'entry' | 'landing' | 'boom';
export type SoundId =
  | 'ignite' | 'purge' | 'purgeRing' | 'clamps' | 'rumble' | 'roar'
  | 'crackle' | 'whine' | 'wind' | 'groan' | 'legsUp' | 'shutdown' | 'shutdownRing' | 'cutHiss' | 'sputter'
  | 'arm' | 'separation' | 'sepRing'
  | 'cabin' | 'hull' | 'jets' | 'space'
  | 'entry' | 'heat'
  | 'gear' | 'beep' | 'sonar' | 'touchdown' | 'settle'
  | 'boom' | 'boomFar';
export type Sound = { id: SoundId; name: string; stage: StageId; loop: boolean; note: string; only?: boolean };   // (only: just on and off, nothing to turn)
export type Tune = { on: boolean; level: number; pitch: number; weight: number };   // level ×, 0..2; pitch ×, 0.5..2; weight −1 light .. 1 heavy

export const STAGES: { id: StageId; name: string }[] = [
  { id: 'pad', name: 'On the pad' }, { id: 'climb', name: 'Climbing' }, { id: 'sep', name: 'Separation' }, { id: 'space', name: 'In space' },
  { id: 'entry', name: 'Entry' }, { id: 'landing', name: 'Landing' }, { id: 'boom', name: 'Explosions' },
];
const SOUNDS: Sound[] = [
  { id: 'ignite', name: 'Ignition', stage: 'pad', loop: false, note: 'The igniter’s crack and the whump as it catches (each cough of a misfire too)' },
  { id: 'purge', name: 'Misfire purge', stage: 'pad', loop: false, note: 'Valves shut, nitrogen hissing out of the lines' },
  { id: 'purgeRing', name: 'Purge valve', stage: 'pad', loop: false, note: 'A short click as the purge valves shut' },
  { id: 'clamps', name: 'Clamps release', stage: 'pad', loop: false, note: 'Two clanks and a thud as the pad lets it go' },
  { id: 'rumble', name: 'Engine rumble', stage: 'pad', loop: true, note: 'The deep, wavering low end, the sub-bass under it, and its body' },
  { id: 'roar', name: 'Engine roar', stage: 'pad', loop: true, note: 'The jet’s own roar, driven hard' },
  { id: 'crackle', name: 'Full-thrust crackle', stage: 'climb', loop: true, note: 'The popping of shock waves, once it’s climbing away at full thrust' },
  { id: 'whine', name: 'Turbopump whine', stage: 'climb', loop: true, note: 'The pumps, carried by the air only' },
  { id: 'wind', name: 'Wind and buffeting', stage: 'climb', loop: true, note: 'The air pushing on it, shaking it round max-Q' },
  { id: 'groan', name: 'Max-Q groan', stage: 'climb', loop: false, note: 'The structure under its greatest load' },
  { id: 'legsUp', name: 'Legs folding', stage: 'climb', loop: false, note: 'The booster’s legs coming up, off the pad' },
  { id: 'shutdown', name: 'Engine cut', stage: 'climb', loop: false, note: 'The roar dropping away, the valves closing' },
  { id: 'shutdownRing', name: 'Engine cut ring', stage: 'climb', loop: false, note: 'The metal ting as the valves close' },
  { id: 'cutHiss', name: 'Engine cut hiss', stage: 'climb', loop: false, note: 'The lines venting as the valves shut, the moment the throttle’s let go' },
  { id: 'sputter', name: 'Booster running dry', stage: 'climb', loop: false, only: true, note: 'The engine coughing out as its propellant goes' },
  { id: 'arm', name: 'Pushers filling', stage: 'sep', loop: true, note: 'The hiss building before separation' },
  { id: 'separation', name: 'Separation', stage: 'sep', loop: false, note: 'The pyros, the pushers’ hiss, the booster falling away' },
  { id: 'sepRing', name: 'Separation ring', stage: 'sep', loop: false, note: 'The joint ringing as it lets go' },
  { id: 'cabin', name: 'Cabin systems', stage: 'space', loop: true, note: 'Fans, a pump cycling, the electrics, heard inside' },
  { id: 'hull', name: 'Engine through the hull', stage: 'space', loop: true, note: 'What’s left of an engine where there’s no air to carry it' },
  { id: 'jets', name: 'Side jets', stage: 'space', loop: true, note: 'The jets that turn it, a hiss each side' },
  { id: 'space', name: 'Edge of space', stage: 'space', loop: false, note: 'The shimmer as the air runs out' },
  { id: 'entry', name: 'The way in', stage: 'entry', loop: false, note: 'The air coming back, thickening' },
  { id: 'heat', name: 'Entry heat', stage: 'entry', loop: true, note: 'The roar and sizzle of coming in hot' },
  { id: 'gear', name: 'Landing gear', stage: 'landing', loop: false, note: 'Hydraulics, then the heavy thud as it locks' },
  { id: 'beep', name: 'Radar altimeter', stage: 'landing', loop: false, note: 'The beeps counting the ground in' },
  { id: 'sonar', name: 'Sonar', stage: 'landing', loop: false, note: 'A faint ping each time the sonar goes out, in the dark' },
  { id: 'touchdown', name: 'Touchdown', stage: 'landing', loop: false, note: 'The feet meeting the ground, grit under them' },
  { id: 'settle', name: 'Settling', stage: 'landing', loop: false, note: 'The metal creaking and the lines venting after touchdown' },
  { id: 'boom', name: 'Explosion', stage: 'boom', loop: false, note: 'A rocket’s worth of propellant going up, close' },
  { id: 'boomFar', name: 'Explosion far off', stage: 'boom', loop: false, note: 'A booster coming down out there' },
];

// Sound defaults copied from the mixer.
const WRITTEN: Partial<Record<SoundId, Partial<Tune>>> = {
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
  boomFar: { level: 0.3, pitch: 0.7, weight: 0.15 },
};
const PLAIN: Tune = { on: true, level: 1, pitch: 1, weight: 0 };
export const written = (id: SoundId): Tune => ({ ...PLAIN, ...WRITTEN[id] });

const tunes = new Map<SoundId, Tune>();
for (const s of SOUNDS) tunes.set(s.id, written(s.id));
export const tuneOf = (id: SoundId) => tunes.get(id)!;
