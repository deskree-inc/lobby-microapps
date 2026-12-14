// What the rocket keeps, in Lobby's state for the microapp (the page and the widget share it): your best run with each
// one you can fly, whether the sound is on, and night or day. (A best kept before there were two is the
// capsule's: it was the only one then.) Read afresh before each change, so two windows never write over each other's best.

import { type Kind } from './game/flight';   // (only the page reads this: it loads the game anyway)

type State = { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> };
const state = (): State | undefined => (window as unknown as { lobby?: { state?: State } }).lobby?.state;

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export async function readBest(kind: Kind) {
  const own = count(await state()?.get(`best:${kind}`).catch(() => 0));
  return own || kind !== 'capsule' ? own : count(await state()?.get('best').catch(() => 0));
}
// (a run kept only if it's better than what's there now; gives back the best after it)
export async function keepBest(kind: Kind, run: number) {
  const s = state(), was = await readBest(kind);
  if (!s || run <= was) return was;
  await s.set(`best:${kind}`, run).catch(() => undefined);
  return run;
}
export const readSound = async () => (await state()?.get('sound').catch(() => true)) !== false;
export const keepSound = (on: boolean) => state()?.set('sound', on).catch(() => undefined);
// (night: every pad flown to in the dark; else, auto, only the pads a course has dark)
export const readNight = async () => (await state()?.get('night').catch(() => true)) !== false;   // (night unless it's been turned off)
export const keepNight = (on: boolean) => state()?.set('night', on).catch(() => undefined);

