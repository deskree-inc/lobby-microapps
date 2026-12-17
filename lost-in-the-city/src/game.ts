// The rules of Lost in the city, kept pure so they are tested in node: which files make fair targets, which files
// are offered beside the right one, how the agent's clues are read, and how a guess scores.
import type { FileEntry } from './git';

export const ROUNDS = 5;
export const CHOICES = 4;
const MAX_BYTES = 200_000;
const HOT = 0.8;

// Files a person could recognise from what they do: code, styles, docs and config, never generated or vendored
// files, lock files or pictures.
const TEXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|kts|swift|m|mm|c|h|cc|cpp|hpp|cs|php|scala|ex|exs|erl|clj|lua|dart|sh|zsh|bash|sql|graphql|gql|proto|css|scss|sass|less|html|vue|svelte|astro|md|mdx|json|ya?ml|toml)$/i;
const SKIP_DIR = /(^|\/)(node_modules|vendor|dist|build|out|coverage|\.next|\.nuxt|target|__snapshots__|fixtures?|third_party|\.git)\//i;
const SKIP_FILE = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|npm-shrinkwrap\.json|composer\.lock|Gemfile\.lock|Cargo\.lock|poetry\.lock|go\.sum|CHANGELOG\.md)$|\.min\.(js|css)$|\.d\.ts$|\.snap$|\.generated\./i;

export function playable(f: FileEntry): boolean {
  return f.size > 40 && f.size <= MAX_BYTES && TEXT.test(f.path) && !SKIP_DIR.test(f.path) && !SKIP_FILE.test(f.path);
}

export const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1);
export const folderOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const extOf = (p: string) => { const b = baseName(p), i = b.lastIndexOf('.'); return i > 0 ? b.slice(i + 1).toLowerCase() : ''; };
const topOf = (p: string) => (p.includes('/') ? p.slice(0, p.indexOf('/')) : '');

export type Why = 'asked' | 'uncommitted' | 'recent' | 'any';
export interface Target { path: string; why: Why; note?: string }
export interface Queued { path: string; project?: string; why?: string; at: number }

// A random number source, so tests can fix the draw.
export type Rand = () => number;

export function seeded(seed: number): Rand {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 0x100000000; };
}

function weighted<T>(items: { item: T; w: number }[], rand: Rand): T | undefined {
  const total = items.reduce((a, x) => a + x.w, 0);
  if (total <= 0) return undefined;
  let r = rand() * total;
  for (const x of items) { r -= x.w; if (r < 0) return x.item; }
  return items[items.length - 1]?.item;
}

// The files of one game, favouring what agents touched: first the files an agent asked the person to learn, then the
// edits not committed yet, then files changed lately (the newer the likelier), and only then any other file. A file
// asked about in the person's last rounds on this project waits its turn, unless nothing else is left.
export function pickTargets(files: FileEntry[], recent: Map<string, number>, pending: Set<string>, queued: Queued[], asked: Set<string>, now: number, rand: Rand, n = ROUNDS): Target[] {
  const fair = files.filter(playable);
  const known = new Set(fair.map((f) => f.path));
  const out: Target[] = [];
  const taken = new Set<string>();
  const take = (path: string, why: Why, note?: string) => { taken.add(path); out.push({ path, why, ...(note ? { note } : {}) }); };
  for (const q of queued) if (out.length < n && known.has(q.path) && !taken.has(q.path)) take(q.path, 'asked', q.why);
  for (const fresh of [true, false]) {
    while (out.length < n) {
      const hot: { item: Target; w: number }[] = [], cold: { item: Target; w: number }[] = [];
      for (const f of fair) {
        if (taken.has(f.path) || (fresh && asked.has(f.path))) continue;
        const last = recent.get(f.path);
        if (pending.has(f.path)) hot.push({ item: { path: f.path, why: 'uncommitted' }, w: 4 });
        else if (last !== undefined) { const days = Math.max(0, (now - last) / 86_400_000); hot.push({ item: { path: f.path, why: 'recent' }, w: 1 + 3 / (1 + days) }); }
        else cold.push({ item: { path: f.path, why: 'any' }, w: 1 });
      }
      // four rounds in five go to what agents touched, while any is left; the fifth to the rest of the city
      const got = weighted(hot.length && (!cold.length || rand() < HOT) ? hot : cold, rand);
      if (!got) break;
      take(got.path, got.why);
    }
  }
  return out;
}

// The wrong answers beside the right one: the same kind of file where there is one, one from the same folder (the
// hard one), one from the same part of the city, and the rest from anywhere. No two share a name.
export function decoys(files: FileEntry[], target: string, rand: Rand, n = CHOICES - 1): string[] {
  const fair = files.filter((f) => playable(f) && f.path !== target);
  const names = new Set([baseName(target)]);
  const out: string[] = [];
  const ext = extOf(target), dir = folderOf(target), top = topOf(target);
  const pick = (test: (p: string) => boolean) => {
    if (out.length >= n) return;
    const pool = fair.filter((f) => !out.includes(f.path) && !names.has(baseName(f.path)) && test(f.path)).map((f) => ({ item: f.path, w: extOf(f.path) === ext ? 3 : 1 }));
    const got = weighted(pool, rand);
    if (got) { out.push(got); names.add(baseName(got)); }
  };
  pick((p) => folderOf(p) === dir);
  pick((p) => topOf(p) === top && folderOf(p) !== dir);
  while (out.length < n) { const before = out.length; pick(() => true); if (out.length === before) break; }
  return out;
}

export function shuffle<T>(list: T[], rand: Rand): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

// What the agent is asked, and what it is given as data (the paths, which come from the person's project).
export const CLUE_PROMPT = [
  'You write clues for a guessing game about the code of the project you can read.',
  'The data lists numbered files of that project, by their path in it. Read each file, then write exactly one line for it, in this form:',
  '<number> | <clue> | <about>',
  '<clue> is one sentence of at most 20 words on what the file does or holds, so that someone who knows the code could recognise it. Never use the file\'s name, its folders\' names, or any word taken from its path.',
  '<about> is one plain sentence on what the file is for, which may name things.',
  'Write nothing else: no heading, no code, no blank lines, no markdown. Start with 1 and keep the order.',
].join('\n');

export const clueData = (folder: string, targets: Target[]) => [`Project folder: ${folder}`, ...targets.map((t, i) => `${i + 1}. ${t.path}`)].join('\n');

export interface Clue { clue: string; about: string }

// The clues in what the agent has written so far: complete lines only, so a line still being written is not read.
export function parseClues(text: string, n: number, complete = false): Map<number, Clue> {
  const out = new Map<number, Clue>();
  const lines = text.split('\n');
  if (!complete) lines.pop();
  for (const raw of lines) {
    const m = /^\s*(?:[-*]\s*)?\**(\d{1,2})\**\s*[|.):]\s*(.+?)\s*\|\s*(.+?)\s*$/.exec(raw.replace(/`/g, ''));
    if (!m) continue;
    const i = Number(m[1]);
    if (i < 1 || i > n || out.has(i)) continue;
    out.set(i, { clue: tidy(m[2]!), about: tidy(m[3]!) });
  }
  return out;
}
const tidy = (s: string) => s.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);

// A clue that names the file anyway has the name blotted out.
export function mask(clue: string, path: string): string {
  const base = baseName(path), stem = base.includes('.') ? base.slice(0, base.indexOf('.')) : base;
  let out = clue;
  for (const word of [path, base, stem].filter((w) => w.length >= 3)) {
    out = out.replace(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '▒▒▒');
  }
  return out;
}

// 100 for a right guess, 50 with the hint, plus 10 for each right guess in a row before it (up to 100).
export function points(correct: boolean, hint: boolean, streak: number): number {
  return correct ? (hint ? 50 : 100) + 10 * Math.min(10, streak) : 0;
}
export const MAX_GAME = ROUNDS * 100 + 10 * ((ROUNDS - 1) * ROUNDS) / 2;

export function rank(score: number): string {
  return score >= 550 ? 'Mayor' : score >= 420 ? 'Cab driver' : score >= 280 ? 'Local' : score >= 140 ? 'Commuter' : 'Tourist';
}
