// What Code city keeps in Lobby's state: the last city read for each project (so it is drawn again at once), which
// project was shown last, and a short summary the widget and the list_hotspots tool read.
import type { Churn, FileEntry } from './git';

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

// The tool agents call: what changes most in the project last drawn, and its largest files.
export function serveTools() {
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
