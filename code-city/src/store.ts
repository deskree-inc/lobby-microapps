// What Code city keeps in Lobby's state: the last city read for each project (so it is drawn again at once), which
// project was shown last, and a short summary the widget and the list_hotspots tool read.
import type { Churn, FileEntry } from './git';
import { cityFor, findFile, type CityRef } from './goto';

export interface Kept { v: 1; folder: string; name: string; at: number; files: [string, number][]; churn: [string, number, number][]; cut?: true }
export interface Hot { path: string; commits: number; last: number }
export interface Summary { v: 1; folder: string; name: string; at: number; files: number; bytes: number; changed: number; hot: Hot[]; biggest: { path: string; size: number }[]; skyline: number[] }

const KEEP = 4;   // cities kept, the most recent first

export function keyOf(folder: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < folder.length; i++) { h ^= folder.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `city:${(h >>> 0).toString(16)}`;
}

export function keep(folder: string, name: string, files: FileEntry[], churn: Map<string, Churn>, cut: boolean, at = Date.now()): Kept {
  return { v: 1, folder, name, at, files: files.map((f) => [f.path, f.size]), churn: [...churn].map(([p, c]) => [p, c.commits, c.last]), ...(cut ? { cut: true as const } : {}) };
}

export function unkeep(raw: unknown): { files: FileEntry[]; churn: Map<string, Churn>; kept: Kept } | undefined {
  const o = raw as Kept | undefined;
  if (!o || typeof o !== 'object' || o.v !== 1 || typeof o.folder !== 'string' || !Array.isArray(o.files) || !Array.isArray(o.churn)) return undefined;
  return {
    kept: o,
    files: o.files.filter((f) => Array.isArray(f) && typeof f[0] === 'string').map(([path, size]) => ({ path, size: Number(size) || 0 })),
    churn: new Map(o.churn.filter((c) => Array.isArray(c) && typeof c[0] === 'string').map(([p, n, l]) => [p, { commits: Number(n) || 0, last: Number(l) || 0 }])),
  };
}

export function summarize(folder: string, name: string, files: FileEntry[], churn: Map<string, Churn>, at = Date.now()): Summary {
  const known = new Set(files.map((f) => f.path));
  const hot = [...churn].filter(([p]) => known.has(p)).sort((a, b) => b[1].commits - a[1].commits || b[1].last - a[1].last).slice(0, 15).map(([path, c]) => ({ path, commits: c.commits, last: c.last }));
  const biggest = [...files].sort((a, b) => b.size - a.size).slice(0, 10).map((f) => ({ path: f.path, size: f.size }));
  // 28 heights for the widget's skyline: the biggest files, shuffled into a fixed order so it reads as a city
  const tall = [...files].sort((a, b) => b.size - a.size).slice(0, 28).map((f) => Math.sqrt(f.size));
  const top = Math.max(1, ...tall);
  const skyline = tall.map((h, i) => ({ h: h / top, k: (i * 17) % 29 })).sort((a, b) => a.k - b.k).map((e) => Math.round(e.h * 100) / 100);
  return { v: 1, folder, name, at, files: files.length, bytes: files.reduce((a, f) => a + f.size, 0), changed: [...churn.keys()].filter((p) => known.has(p)).length, hot, biggest, skyline };
}

export async function save(kept: Kept, summary: Summary): Promise<void> {
  const list = ((await window.lobby.state.get('cities')) as string[] | undefined) ?? [];
  const key = keyOf(kept.folder);
  const next = [key, ...list.filter((k) => k !== key)];
  for (const old of next.slice(KEEP)) await window.lobby.state.remove(old);
  await window.lobby.state.set(key, kept as unknown as JsonValue);
  await window.lobby.state.set('cities', next.slice(0, KEEP));
  await window.lobby.state.set('summary', summary as unknown as JsonValue);
  await window.lobby.state.set('last', kept.folder);
}

export async function readSummary(): Promise<Summary | undefined> {
  const s = (await window.lobby.state.get('summary')) as Summary | undefined;
  return s && s.v === 1 ? s : undefined;
}

// Where an agent or another microapp last asked Code city to look. The page flies there when it is open, and when
// it is next opened within GOTO_FRESH.
export interface Goto { v: 1; folder: string; name: string; path: string; at: number; why?: string }
export const GOTO_FRESH = 10 * 60_000;
export const EVENT = 'file-focused';

export async function readGoto(): Promise<Goto | undefined> {
  const g = (await window.lobby.state.get('goto')) as Goto | undefined;
  return g && g.v === 1 && typeof g.folder === 'string' && typeof g.path === 'string' ? g : undefined;
}

export async function keptCities(): Promise<CityRef[]> {
  const keys = ((await window.lobby.state.get('cities')) as string[] | undefined) ?? [];
  const out: CityRef[] = [];
  for (const k of keys) {
    const got = unkeep(await window.lobby.state.get(k));
    if (got) out.push({ folder: got.kept.folder, name: got.kept.name, files: got.files.map((f) => f.path) });
  }
  return out;
}

// Tells every open frame of Code city (and any microapp that hears it) which file to look at. An older Lobby has no
// events: the frame that ran the tool is told directly, through onGoto.
export async function announce(name: string, path: string, by: 'agent' | 'person', why?: string): Promise<void> {
  const ev = window.lobby.events;
  if (typeof ev?.publish !== 'function') return;
  await ev.publish(EVENT, { project: name, path, by, ...(why ? { why } : {}) }).catch(() => undefined);
}

// The tools agents call: what changes most in the project last drawn, and its largest files; and go_to_file.
export function serveTools(onGoto: (g: Goto) => void = () => {}) {
  document.modelContext.registerTool({
    name: 'go_to_file',
    description: 'Flies Code city\'s 3D view to one file of a project and highlights it, so the person sees where you are working or what you mean. path is the file\'s path in the project (or absolute, or just its end, like page.ts, when only one file ends that way); project is the project\'s folder or name, and defaults to the city drawn last. why is a short note shown beside it.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', maxLength: 1000, description: 'The file: a path in the project, an absolute path, or the end of one.' },
        project: { type: 'string', maxLength: 400, description: 'The project\'s folder or name. Optional.' },
        why: { type: 'string', maxLength: 140, description: 'A short note on why, shown to the person. Optional.' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    execute: async (input: unknown) => {
      const { path, project, why } = (input ?? {}) as { path?: unknown; project?: unknown; why?: unknown };
      if (typeof path !== 'string') return { ok: false, reason: 'Give the path of a file.' };
      const cities = await keptCities();
      if (!cities.length) return { ok: false, reason: 'Code city has not drawn a project yet. Ask the person to open Code city and build one.' };
      const city = cityFor(cities, path, typeof project === 'string' ? project : undefined);
      if (!city) return { ok: false, reason: 'Code city has not drawn that project. It has drawn: ' + cities.map((c) => c.name).join(', ') + '.' };
      const found = findFile(city, path);
      if (!found.ok) return found;
      const note = typeof why === 'string' && why.trim() ? why.trim().slice(0, 140) : undefined;
      const g: Goto = { v: 1, folder: city.folder, name: city.name, path: found.path, at: Date.now(), ...(note ? { why: note } : {}) };
      await window.lobby.state.set('goto', g as unknown as JsonValue);
      onGoto(g);
      await announce(city.name, found.path, 'agent', note);
      return { ok: true, project: city.name, path: found.path, note: 'Code city flies to it now if its page is open, or when the person opens it in the next 10 minutes.' };
    },
  });
  document.modelContext.registerTool({
    name: 'list_hotspots',
    description: 'Lists the files that changed most often in the last 30 days, and the largest files, of the project last drawn in Code city. Use it to find the busy or oversized parts of a codebase before refactoring.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    execute: async () => {
      const s = await readSummary();
      if (!s) return { project: null, note: 'No city has been drawn yet. Open Code city and build a project first.' };
      return { project: s.name, folder: s.folder, readAt: new Date(s.at).toISOString(), files: s.files, filesChangedInLast30Days: s.changed, mostChanged: s.hot.map((h) => ({ path: h.path, commits: h.commits, lastChanged: new Date(h.last).toISOString() })), largest: s.biggest };
    },
  });
}
