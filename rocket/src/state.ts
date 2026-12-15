// Settings kept in Lobby's per-microapp state, shared by the page and the widget: the best run for each craft,
// sound on or off, and night mode. The best is re-read before every write so two windows never overwrite each other.

import { type Kind } from './game/flight';

type State = { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> };
const state = (): State | undefined => (window as unknown as { lobby?: { state?: State } }).lobby?.state;

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

// A best saved under the old 'best' key predates the other craft and belongs to the capsule.
export async function readBest(kind: Kind) {
  const own = count(await state()?.get(`best:${kind}`).catch(() => 0));
  return own || kind !== 'capsule' ? own : count(await state()?.get('best').catch(() => 0));
}
// Saves the run only if it beats the stored best. Returns the best afterwards.
export async function keepBest(kind: Kind, run: number) {
  const s = state(), was = await readBest(kind);
  if (!s || run <= was) return was;
  await s.set(`best:${kind}`, run).catch(() => undefined);
  return run;
}
export const readSound = async () => (await state()?.get('sound').catch(() => true)) !== false;
export const keepSound = (on: boolean) => state()?.set('sound', on).catch(() => undefined);
// Night on: every pad is flown in the dark. Off (auto): only the pads a course sets at night. Defaults to on.
export const readNight = async () => (await state()?.get('night').catch(() => true)) !== false;
export const keepNight = (on: boolean) => state()?.set('night', on).catch(() => undefined);
// The name the host plays under, asked for on H. Lobby asks guests for theirs when they join.
export const cutName = (v: unknown) => (typeof v === 'string' ? [...v.trim()].slice(0, 32).join('').trim() : '');
export const readName = async () => cutName(await state()?.get('name').catch(() => ''));
export const keepName = (name: string) => state()?.set('name', name).catch(() => undefined);

