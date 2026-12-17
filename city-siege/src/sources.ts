// Reading the siege from the other microapps, through their tools, and keeping it in this microapp's state. Every
// read goes through tools.call, which needs the "uses" switch for that app; an app that is not installed, or whose
// switch is off, is reported as offline and its monsters stay as they were.
import { EMPTY, MAX_ALIVE, SOURCES, advance, fromCrew, fromNotes, fromPrs, fromQuestions, type Fallen, type Monster, type Siege, type Sighting, type Source, type Turn } from './siege';

export const KEY = 'siege';
const CALL_MS = 20_000;

export interface Building { path: string; size: number; commits: number }
/** Code city's last drawn project: its biggest and busiest files, which become the real buildings of its district. */
export interface Skyline { project: string; folder: string; files: Building[] }

/** How the last read of each source went: how many problems it gave, or why it could not be read. */
export type Status = Record<Source, { ok: true; count: number } | { ok: false; reason: string }>;
export interface Read { sightings: Sighting[]; read: Set<Source>; status: Status; skyline?: Skyline }

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('It did not answer in time.')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

const call = (app: string, tool: string, input: Record<string, unknown>) => withTimeout(window.lobby.tools.call(app, tool, input), CALL_MS);

function why(e: unknown, app: string): string {
  const text = e instanceof Error ? e.message : String(e ?? '');
  // (Lobby's words: "may not use" when the person switched this app's use of it off, "does not list that tool"
  // when that app is not installed, or is a version without the tool)
  if (/may not use/i.test(text)) return `Switched off: allow "${app}" in this app's settings.`;
  if (/does not list|not installed/i.test(text)) return `${app} is not installed.`;
  if (/in time/i.test(text)) return `${app} did not answer in time.`;
  return `${app} could not be read.`;
}

const READERS: Record<Source, { app: string; id: string; tool: string; input: Record<string, unknown>; parse: (v: unknown) => Sighting[]; ready?: (v: unknown) => string | undefined }> = {
  check: {
    app: 'PR radar', id: 'pr-radar', tool: 'list_prs', input: { filter: 'failing' }, parse: fromPrs,
    // (PR radar answers from its last refresh; before its first one it knows nothing, which is not "all fixed")
    ready: (v) => ((v as { readAt?: unknown } | null)?.readAt ? undefined : 'Not read yet: refresh PR radar once.'),
  },
  blocker: { app: 'Handoff notes', id: 'handoff-notes', tool: 'list_notes', input: { kind: 'blocker', limit: 200 }, parse: fromNotes },
  question: { app: 'Ask-me desk', id: 'ask-me-desk', tool: 'list_questions', input: { limit: 100 }, parse: fromQuestions },
  collision: { app: 'Crew radio', id: 'crew-radio', tool: 'who_is_touching', input: {}, parse: fromCrew },
};
export const APP_OF: Record<Source, string> = { check: 'pr-radar', blocker: 'handoff-notes', question: 'ask-me-desk', collision: 'crew-radio' };

/** Reads every source at once, and Code city's skyline. */
export async function readAll(): Promise<Read> {
  const status = {} as Status, read = new Set<Source>(), sightings: Sighting[] = [];
  const [skyline] = await Promise.all([
    readSkyline(),
    ...SOURCES.map(async (s) => {
      const r = READERS[s];
      try {
        const value = await call(r.id, r.tool, r.input);
        const notReady = r.ready?.(value);
        if (notReady) { status[s] = { ok: false, reason: notReady }; return; }
        const found = r.parse(value);
        sightings.push(...found);
        read.add(s);
        status[s] = { ok: true, count: found.length };
      } catch (e) {
        status[s] = { ok: false, reason: why(e, r.app) };
      }
    }),
  ]);
  return { sightings, read, status, ...(skyline ? { skyline } : {}) };
}

async function readSkyline(): Promise<Skyline | undefined> {
  try {
    const v = (await call('code-city', 'list_hotspots', {})) as Record<string, unknown> | null;
    if (!v || typeof v.project !== 'string' || !v.project) return undefined;
    const files = new Map<string, Building>();
    for (const b of Array.isArray(v.largest) ? v.largest : []) {
      if (b && typeof b.path === 'string') files.set(b.path, { path: b.path, size: Number(b.size) || 0, commits: 0 });
    }
    for (const h of Array.isArray(v.mostChanged) ? v.mostChanged : []) {
      if (!h || typeof h.path !== 'string') continue;
      const had = files.get(h.path);
      files.set(h.path, { path: h.path, size: had?.size ?? 0, commits: Number(h.commits) || 0 });
    }
    return { project: v.project, folder: typeof v.folder === 'string' ? v.folder : '', files: [...files.values()].slice(0, 24) };
  } catch {
    return undefined;
  }
}

// --- Kept in state ---

function isMonster(v: unknown): v is Monster {
  const m = v as Monster;
  return !!m && typeof m.id === 'string' && SOURCES.includes(m.source) && typeof m.title === 'string' && typeof m.born === 'number' && typeof m.project === 'string';
}
function isFallen(v: unknown): v is Fallen {
  const f = v as Fallen;
  return !!f && typeof f.id === 'string' && SOURCES.includes(f.source) && typeof f.points === 'number' && typeof f.slain === 'number' && typeof f.born === 'number';
}

export async function readSiege(): Promise<Siege> {
  const v = (await window.lobby.state.get(KEY)) as Siege | undefined;
  if (!v || v.v !== 1) return { ...EMPTY, alive: [], fallen: [] };
  return {
    v: 1, at: Number(v.at) || 0,
    alive: Array.isArray(v.alive) ? v.alive.filter(isMonster).slice(-MAX_ALIVE) : [],
    fallen: Array.isArray(v.fallen) ? v.fallen.filter(isFallen) : [],
  };
}

export interface Kept { status?: Status; skyline?: Skyline }
export async function readKept(): Promise<Kept> {
  const v = (await window.lobby.state.get('seen')) as Kept | undefined;
  return v && typeof v === 'object' ? v : {};
}

let queue: Promise<unknown> = Promise.resolve();

/** Reads every source and folds what it found into the siege, one read at a time in this frame. Tells every frame,
 *  and any microapp that listens, which monsters landed and which fell. */
export function siegeTurn(): Promise<Turn & { status: Status; skyline?: Skyline }> {
  const run = queue.then(async () => {
    const found = await readAll();
    const turn = advance(await readSiege(), found.sightings, found.read);
    await window.lobby.state.set(KEY, turn.siege as unknown as JsonValue);
    const kept = await readKept();
    const skyline = found.skyline ?? kept.skyline;
    await window.lobby.state.set('seen', { status: found.status, ...(skyline ? { skyline } : {}) } as unknown as JsonValue);
    announce(turn);
    return { ...turn, status: found.status, ...(skyline ? { skyline } : {}) };
  });
  queue = run.catch(() => undefined);
  return run;
}

// --- Events ---

export const EVENTS = { landed: 'monster-landed', slain: 'monster-slain' } as const;

function announce(turn: Turn): void {
  const ev = window.lobby.events;
  if (typeof ev?.publish !== 'function') return;
  for (const m of turn.landed.slice(0, 10)) {
    void ev.publish(EVENTS.landed, { id: m.id, source: m.source, project: m.project, title: m.title }).catch(() => undefined);
  }
  for (const f of turn.slain.slice(0, 10)) {
    void ev.publish(EVENTS.slain, { id: f.id, source: f.source, project: f.project, title: f.title, level: f.level, boss: f.boss, points: f.points }).catch(() => undefined);
  }
}

/** Calls back when another app says its problems changed, or when another frame of this app finished a turn. Returns
 *  false when this Lobby has no events. */
export function onNews(cb: () => void, onOwn: () => void): boolean {
  const ev = window.lobby.events;
  if (typeof ev?.on !== 'function') return false;
  for (const e of ['note-added', 'note-changed']) ev.on('handoff-notes', e, cb);
  for (const e of ['question-asked', 'question-answered', 'question-withdrawn']) ev.on('ask-me-desk', e, cb);
  ev.on('crew-radio', 'collision', cb);
  ev.on('city-siege', EVENTS.landed, onOwn);
  ev.on('city-siege', EVENTS.slain, onOwn);
  return true;
}
