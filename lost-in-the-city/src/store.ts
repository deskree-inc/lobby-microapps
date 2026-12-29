// What Lost in the city keeps in Lobby's state, and the tools agents call. Kept: the last city read for each project
// (its files, what changed lately, what is not committed), every round played, the totals, and the files agents
// asked the person to learn.
import { flat, inside, lastOf } from './folders';
import type { FileEntry } from './git';
import { baseName, type Queued } from './game';

export interface Kept { v: 1; folder: string; name: string; at: number; files: [string, number][]; recent: [string, number][]; pending: string[] }
export interface Round { at: number; project: string; folder: string; path: string; correct: boolean; hint: boolean; points: number; about?: string; guess?: string }
export interface Stats { v: 1; games: number; rounds: number; correct: number; best: number; bestAt?: number; day?: string; dayRounds: number; dayCorrect: number; dayPoints: number }

const KEEP = 4;
const HISTORY = 200;
const QUEUE = 20;
export const EMPTY: Stats = { v: 1, games: 0, rounds: 0, correct: 0, best: 0, dayRounds: 0, dayCorrect: 0, dayPoints: 0 };
export const today = (t = Date.now()) => new Date(t).toDateString();

const lobby = () => window.lobby;

export function keyOf(folder: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < folder.length; i++) { h ^= folder.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `city:${(h >>> 0).toString(16)}`;
}

export function keep(folder: string, name: string, files: FileEntry[], recent: Map<string, number>, pending: string[], at = Date.now()): Kept {
  const known = new Set(files.map((f) => f.path));
  return { v: 1, folder, name, at, files: files.map((f) => [f.path, f.size]), recent: [...recent].filter(([p]) => known.has(p)), pending: pending.filter((p) => known.has(p)) };
}

export function unkeep(raw: unknown): { files: FileEntry[]; recent: Map<string, number>; pending: Set<string>; kept: Kept } | undefined {
  const o = raw as Kept | undefined;
  if (!o || typeof o !== 'object' || o.v !== 1 || typeof o.folder !== 'string' || !Array.isArray(o.files) || !Array.isArray(o.recent)) return undefined;
  return {
    kept: o,
    files: o.files.filter((f) => Array.isArray(f) && typeof f[0] === 'string').map(([path, size]) => ({ path, size: Number(size) || 0 })),
    recent: new Map(o.recent.filter((r) => Array.isArray(r) && typeof r[0] === 'string').map(([p, t]) => [p, Number(t) || 0])),
    pending: new Set((o.pending ?? []).filter((p) => typeof p === 'string')),
  };
}

export async function saveCity(kept: Kept): Promise<void> {
  const list = ((await lobby().state.get('cities')) as string[] | undefined) ?? [];
  const key = keyOf(kept.folder);
  const next = [key, ...list.filter((k) => k !== key)];
  for (const old of next.slice(KEEP)) await lobby().state.remove(old);
  await lobby().state.set(key, kept as unknown as JsonValue);
  await lobby().state.set('cities', next.slice(0, KEEP));
  await lobby().state.set('last', kept.folder);
}

export async function readCity(folder: string) {
  return unkeep(await lobby().state.get(keyOf(folder)));
}

export async function readHistory(): Promise<Round[]> {
  const h = await lobby().state.get('history');
  return Array.isArray(h) ? (h as unknown as Round[]).filter((r) => r && typeof r.path === 'string') : [];
}

export async function readStats(): Promise<Stats> {
  const s = (await lobby().state.get('stats')) as Stats | undefined;
  if (!s || s.v !== 1) return { ...EMPTY };
  return s.day === today() ? s : { ...s, day: today(), dayRounds: 0, dayCorrect: 0, dayPoints: 0 };
}

export async function saveRound(r: Round): Promise<Stats> {
  const history = [...(await readHistory()), r].slice(-HISTORY);
  const s = await readStats();
  const next: Stats = { ...s, day: today(r.at), rounds: s.rounds + 1, correct: s.correct + (r.correct ? 1 : 0), dayRounds: s.dayRounds + 1, dayCorrect: s.dayCorrect + (r.correct ? 1 : 0), dayPoints: s.dayPoints + r.points };
  await lobby().state.set('history', history as unknown as JsonValue);
  await lobby().state.set('stats', next as unknown as JsonValue);
  // A file the person got right comes off the list agents asked them to learn.
  if (r.correct) await setQueue((await readQueue()).filter((q) => !(q.path === r.path && (!q.project || matches(q.project, r.folder, r.project)))));
  return next;
}

export async function saveGame(score: number, at = Date.now()): Promise<{ stats: Stats; best: boolean }> {
  const s = await readStats();
  const best = score > s.best;
  const next: Stats = { ...s, games: s.games + 1, ...(best ? { best: score, bestAt: at } : {}) };
  await lobby().state.set('stats', next as unknown as JsonValue);
  return { stats: next, best };
}

// The files the person missed and has not got right since, newest first: what is left to learn.
export function toLearn(history: Round[]): Round[] {
  const out = new Map<string, Round>();
  for (const r of history) {
    const k = `${r.folder}\0${r.path}`;
    if (r.correct) out.delete(k); else out.set(k, r);
  }
  return [...out.values()].reverse();
}

export async function readQueue(): Promise<Queued[]> {
  const q = await lobby().state.get('queue');
  return Array.isArray(q) ? (q as unknown as Queued[]).filter((x) => x && typeof x.path === 'string') : [];
}
const setQueue = (q: Queued[]) => lobby().state.set('queue', q.slice(-QUEUE) as unknown as JsonValue);

export const matches = (asked: string, folder: string, name: string) => {
  const a = flat(asked.trim()).toLowerCase();
  return a === flat(folder).toLowerCase() || a === name.toLowerCase() || a === lastOf(folder).toLowerCase();
};

// The asked files that belong to a city: its own path, an absolute path inside its folder, or the end of a path when
// only one file ends that way.
export function queuedFor(queue: Queued[], folder: string, name: string, files: FileEntry[]): Queued[] {
  const paths = files.map((f) => f.path);
  const out: Queued[] = [];
  for (const q of queue) {
    if (q.project && !matches(q.project, folder, name)) continue;
    let p = q.path.trim().replace(/\\/g, '/');
    if (inside(p, folder)) p = p.slice(folder.length + 1);
    p = p.replace(/^(\.\/)+/, '');
    const hits = paths.includes(p) ? [p] : paths.filter((f) => f.endsWith(`/${p}`));
    if (hits.length === 1) out.push({ ...q, path: hits[0]! });
  }
  return out;
}

// Tells any microapp that listens, such as a daily bingo card, how a round or a game went.
export async function announce(event: 'round-scored' | 'game-over', data: JsonValue): Promise<void> {
  const ev = lobby().events;
  if (typeof ev?.publish !== 'function') return;
  await ev.publish(event, data).catch(() => undefined);
}

export function serveTools() {
  document.modelContext.registerTool({
    name: 'quiz_me_on',
    execute: async (input: unknown) => {
      const { path, project, why } = (input ?? {}) as { path?: unknown; project?: unknown; why?: unknown };
      if (typeof path !== 'string' || !path.trim()) return { ok: false, reason: 'Give the path of a file.' };
      const q: Queued = { path: path.trim().slice(0, 1000), at: Date.now(), ...(typeof project === 'string' && project.trim() ? { project: project.trim().slice(0, 400) } : {}), ...(typeof why === 'string' && why.trim() ? { why: why.trim().slice(0, 140) } : {}) };
      const rest = (await readQueue()).filter((x) => !(x.path === q.path && x.project === q.project));
      await setQueue([...rest, q]);
      return { ok: true, queued: rest.length + 1, note: `${baseName(q.path)} comes up in the person's next game of Lost in the city on that project, until they get it right.` };
    },
  });
  document.modelContext.registerTool({
    name: 'get_city_scores',
    execute: async () => {
      const [s, history] = await Promise.all([readStats(), readHistory()]);
      return {
        games: s.games, rounds: s.rounds, correct: s.correct, best: s.best,
        today: { rounds: s.dayRounds, correct: s.dayCorrect, points: s.dayPoints },
        lastRounds: history.slice(-10).reverse().map((r) => ({ project: r.project, path: r.path, correct: r.correct, at: new Date(r.at).toISOString() })),
        stillToLearn: toLearn(history).slice(0, 15).map((r) => ({ project: r.project, path: r.path, about: r.about ?? null })),
      };
    },
  });
}
