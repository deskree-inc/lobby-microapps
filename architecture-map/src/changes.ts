// The Changes map: which parts of a project change most, and which change together, over the last 90 days. It comes
// from git alone, with no agent: one git log, asked for in Lobby's own dialog, lists each commit's time and the
// files it touched (never its message or who made it). Each file is counted to the part of the map whose path
// holds it, the longest path first; two parts change together when one commit touches both.
import { GIT, NOT_OURS } from './code';
import { obj, tidy, type ArchMap } from './read';

export const DAYS = 90;
const MOST = 3000;   // commits read, the newest first
const WIDE = 50;     // a commit touching more files than this (a rename, a format) says nothing of what goes together
// (each commit: a NUL, its time, then its files, one a line)
export const logArgs = (folder: string) => [GIT, '-c', 'core.quotePath=false', '-C', folder, 'log', `--since=${DAYS}.days.ago`, '-n', String(MOST), '--no-merges', '--name-only', '--format=%x00%ct'];
const LOCK = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|Gemfile\.lock|poetry\.lock|uv\.lock|composer\.lock|Podfile\.lock|go\.sum)$/;

// A part's changes: the commits that touched it, how many of its files they touched, when the last one was, and
// the files changed most.
export interface PartChange { id: string; commits: number; files: number; last: number; top: { file: string; n: number }[] }
// Two parts, and the commits that touched both.
export interface Pair { a: string; b: string; n: number }
// loose: the changes in no part, by folder. cut: git's answer was cut short, or held more commits than are read.
export interface Changes { days: number; commits: number; parts: PartChange[]; pairs: Pair[]; loose: { path: string; n: number }[]; cut?: true }
export interface KeptChanges extends Changes { v: 1; project: string; map: number; at: number }

// (a path as the agent wrote it, to the folder or file it names: "src/app/**" is src/app)
const plain = (p: string) => { const t = tidy(p), star = t.indexOf('*'); return star < 0 ? t : tidy(t.slice(0, star).replace(/[^/]*$/, '')); };

export function changesOf(log: string, m: ArchMap, cut: boolean): Changes {
  const homes = m.parts.filter((p) => p.kind !== 'outside').flatMap((p) => [...new Set(p.paths.map(plain))].map((path) => ({ path, id: p.id }))).sort((a, b) => b.path.length - a.path.length);
  const holds = (path: string, f: string) => path === '.' || f === path || f.startsWith(`${path}/`);
  // a file's parts: those whose path holds it, the longest path only (two parts may share one)
  const cache = new Map<string, string[]>();
  const partsOf = (f: string) => {
    let got = cache.get(f);
    if (!got) {
      const first = homes.find((h) => holds(h.path, f));
      got = first ? [...new Set(homes.filter((h) => h.path.length === first.path.length && holds(h.path, f)).map((h) => h.id))] : [];
      cache.set(f, got);
    }
    return got;
  };
  const by = new Map(homes.map((h): [string, { commits: number; last: number; files: Map<string, number> }] => [h.id, { commits: 0, last: 0, files: new Map() }]));
  const pairs = new Map<string, number>(), loose = new Map<string, number>();
  let commits = 0, read = 0;
  for (const chunk of log.split('\0')) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean), at = Number(lines[0]);
    if (!lines.length || !Number.isFinite(at)) continue;
    read++;
    const files = [...new Set(lines.slice(1))].filter((f) => !NOT_OURS.test(f) && !LOCK.test(f));
    if (!files.length) continue;
    commits++;
    const touched = new Set<string>(), stray = new Set<string>();
    for (const f of files) {
      const ids = partsOf(f);
      if (!ids.length) stray.add(f.split('/').slice(0, -1).slice(0, 2).join('/') || '.');
      for (const id of ids) { touched.add(id); const c = by.get(id)!; c.files.set(f, (c.files.get(f) ?? 0) + 1); }
    }
    for (const d of stray) loose.set(d, (loose.get(d) ?? 0) + 1);
    for (const id of touched) { const c = by.get(id)!; c.commits++; c.last = Math.max(c.last, at * 1000); }
    if (files.length > WIDE) continue;
    const ids = [...touched].sort();
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.set(`${ids[i]}>${ids[j]}`, (pairs.get(`${ids[i]}>${ids[j]}`) ?? 0) + 1);
  }
  const parts = [...by].map(([id, c]): PartChange => ({ id, commits: c.commits, files: c.files.size, last: c.last, top: [...c.files].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([file, n]) => ({ file, n })) }));
  // Two parts go together when 2 commits or more touched both, and that is a quarter or more of the commits of the
  // one that changed less. The 12 pairs that did so most.
  const n = (id: string) => by.get(id)?.commits ?? 0;
  const together = [...pairs].map(([k, v]): Pair => { const [a, b] = k.split('>') as [string, string]; return { a, b, n: v }; })
    .filter((p) => p.n >= 2 && p.n >= Math.min(n(p.a), n(p.b)) / 4).sort((x, y) => y.n - x.n).slice(0, 12);
  return {
    days: DAYS, commits, parts, pairs: together,
    loose: [...loose].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([path, v]) => ({ path, n: v })),
    ...(cut || read >= MOST ? { cut: true as const } : {}),
  };
}

// As it is kept, one per project, until the project is read again or this is.
export function keptChangesOf(raw: unknown): KeptChanges | undefined {
  const o = obj(raw);
  if (!o || o.v !== 1 || typeof o.project !== 'string' || typeof o.map !== 'number' || typeof o.at !== 'number' || typeof o.commits !== 'number' || !Array.isArray(o.parts) || !Array.isArray(o.pairs) || !Array.isArray(o.loose)) return undefined;
  return raw as KeptChanges;
}
