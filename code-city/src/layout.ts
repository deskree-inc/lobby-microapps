// The city's plan, from the files alone: each folder is a district, laid out as a squarified treemap inside its
// parent, and each file a building on a plot of its own. A plot's area grows slowly with the file's size, and its
// height faster, so big files stand out as towers without flattening the rest. Pure, so it can be tested in node.
// Height follows the logarithm of the size, so a 200 KB file is a few times taller than a 2 KB one, not a hundred.
import type { FileEntry } from './git';

export interface Rect { x: number; z: number; w: number; d: number }
export interface District extends Rect { path: string; name: string; depth: number; files: number; bytes: number }
export interface Building extends Rect { path: string; size: number; height: number; base: number; index: number }
export interface Plan { districts: District[]; buildings: Building[]; side: number; files: number; bytes: number; depth: number }

interface Node { name: string; path: string; weight: number; files: number; bytes: number; kids: Node[]; file?: FileEntry & { index: number } }

export const footprint = (size: number) => 1 + Math.log2(1 + size / 2048);
export const heightOf = (size: number) => Math.min(26, Math.max(0.6, 3.2 * Math.log2(1 + size / 700)));
export const STEP = 0.35;              // how much each district stands above the one holding it

const padOf = (depth: number) => Math.max(0.25, 1.1 - depth * 0.2);

function tree(files: FileEntry[]): Node {
  const root: Node = { name: '', path: '', weight: 0, files: 0, bytes: 0, kids: [] };
  const dirs = new Map<string, Node>([['', root]]);
  files.forEach((f, index) => {
    const parts = f.path.split('/');
    let at = root, path = '';
    for (const part of parts.slice(0, -1)) {
      path = path ? `${path}/${part}` : part;
      let next = dirs.get(path);
      if (!next) { next = { name: part, path, weight: 0, files: 0, bytes: 0, kids: [] }; dirs.set(path, next); at.kids.push(next); }
      at = next;
    }
    at.kids.push({ name: parts[parts.length - 1]!, path: f.path, weight: footprint(f.size), files: 1, bytes: f.size, kids: [], file: { ...f, index } });
  });
  // A folder that holds only one folder is drawn as that folder (src/main/java/... becomes one district).
  const fold = (n: Node): Node => {
    n.kids = n.kids.map((k) => (k.file ? k : fold(k)));
    while (n !== root && n.kids.length === 1 && !n.kids[0]!.file) {
      const only = n.kids[0]!;
      n.kids = only.kids; n.path = only.path; n.name = `${n.name}/${only.name}`;
    }
    return n;
  };
  fold(root);
  const sum = (n: Node, depth: number): void => {
    if (n.file) return;
    for (const k of n.kids) sum(k, depth + 1);
    n.files = n.kids.reduce((a, k) => a + k.files, 0);
    n.bytes = n.kids.reduce((a, k) => a + k.bytes, 0);
    // room for the district's own edge, all round
    const inner = n.kids.reduce((a, k) => a + k.weight, 0), pad = padOf(depth);
    n.weight = (Math.sqrt(inner) + 2 * pad) ** 2;
  };
  sum(root, 0);
  return root;
}

// Squarified treemap (Bruls, Huizing and van Wijk): rows of items laid along the shorter side, each row kept while
// it makes the worst aspect ratio better.
export function squarify<T extends { weight: number }>(items: T[], r: Rect): (T & Rect)[] {
  const out: (T & Rect)[] = [];
  const total = items.reduce((a, i) => a + i.weight, 0);
  if (!items.length || total <= 0) return out;
  const scale = (r.w * r.d) / total;
  const rest = [...items].sort((a, b) => b.weight - a.weight).map((i) => ({ i, a: i.weight * scale }));
  let { x, z, w, d } = r;
  while (rest.length) {
    const side = Math.min(w, d);
    const row: typeof rest = [];
    let rowA = 0;
    const worst = (rr: typeof rest, s: number) => {
      const mx = Math.max(...rr.map((e) => e.a)), mn = Math.min(...rr.map((e) => e.a));
      return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
    };
    while (rest.length) {
      const next = rest[0]!;
      if (row.length && worst([...row, next], rowA + next.a) > worst(row, rowA)) break;
      row.push(next); rowA += next.a; rest.shift();
    }
    const thick = rowA / side;
    let along = 0;
    for (const e of row) {
      const len = e.a / thick;
      if (w >= d) out.push({ ...e.i, x, z: z + along, w: thick, d: len });
      else out.push({ ...e.i, x: x + along, z, w: len, d: thick });
      along += len;
    }
    if (w >= d) { x += thick; w -= thick; } else { z += thick; d -= thick; }
  }
  return out;
}

export function plan(files: FileEntry[]): Plan {
  const root = tree(files);
  const side = Math.sqrt(root.weight) * 1.6;
  const districts: District[] = [], buildings: Building[] = [];
  let deepest = 0;
  const place = (n: Node, r: Rect, depth: number) => {
    deepest = Math.max(deepest, depth);
    if (n !== root) districts.push({ ...r, path: n.path, name: n.name, depth, files: n.files, bytes: n.bytes });
    const pad = padOf(depth) * (side / (Math.sqrt(root.weight)));
    const inner = { x: r.x + pad, z: r.z + pad, w: Math.max(0.01, r.w - 2 * pad), d: Math.max(0.01, r.d - 2 * pad) };
    for (const k of squarify(n.kids, inner)) {
      if (k.file) {
        const m = Math.min(k.w, k.d) * 0.14;
        buildings.push({ x: k.x + m, z: k.z + m, w: Math.max(0.05, k.w - 2 * m), d: Math.max(0.05, k.d - 2 * m), path: k.file.path, size: k.file.size, height: heightOf(k.file.size), base: depth * STEP, index: k.file.index });
      } else place(k, k, depth + 1);
    }
  };
  place(root, { x: -side / 2, z: -side / 2, w: side, d: side }, 0);
  return { districts, buildings, side, files: root.files, bytes: root.bytes, depth: deepest };
}

// A file's kind, for its colour: by its extension, in a few families.
const KINDS: [RegExp, string][] = [
  [/\.(tsx?|mts|cts)$/i, 'ts'], [/\.(jsx?|mjs|cjs)$/i, 'js'], [/\.(py|pyi)$/i, 'py'], [/\.(go)$/i, 'go'], [/\.(rs)$/i, 'rs'],
  [/\.(java|kt|kts|scala|groovy)$/i, 'jvm'], [/\.(swift|m|mm|h|c|cc|cpp|hpp|cs)$/i, 'native'], [/\.(rb|php|ex|exs|erl|lua|pl)$/i, 'script'],
  [/\.(css|scss|sass|less|html?|vue|svelte|astro)$/i, 'web'], [/\.(md|mdx|txt|rst|adoc)$/i, 'docs'],
  [/\.(json|ya?ml|toml|ini|xml|lock|env|cfg|conf)$/i, 'config'], [/\.(png|jpe?g|gif|svg|webp|ico|woff2?|ttf|mp[34]|wav|pdf)$/i, 'asset'],
  [/(^|\/)(test|tests|__tests__|spec)\/|\.(test|spec)\.[a-z]+$/i, 'test'],
];
export function kindOf(path: string): string {
  if (KINDS[KINDS.length - 1]![0].test(path)) return 'test';
  for (const [re, k] of KINDS) if (re.test(path)) return k;
  return 'other';
}
export const KIND_NAMES: Record<string, string> = {
  ts: 'TypeScript', js: 'JavaScript', py: 'Python', go: 'Go', rs: 'Rust', jvm: 'JVM', native: 'C family and Swift', script: 'Scripts',
  web: 'Markup and styles', docs: 'Docs', config: 'Config', asset: 'Assets', test: 'Tests', other: 'Other',
};
export const KIND_COLORS: Record<string, string> = {
  ts: '#4f8ff7', js: '#e8c547', py: '#46b37a', go: '#3cc6d6', rs: '#e07a43', jvm: '#c35b5b', native: '#9a7ce0', script: '#d66aa8',
  web: '#f0884f', docs: '#b9c0cc', config: '#7d8796', asset: '#5f6b7a', test: '#7bd389', other: '#8f96a3',
};

// How bright a building glows: most for a file changed today and often, fading to nothing at 21 days.
export function recency(churn: { commits: number; last: number } | undefined, now: number): number {
  if (!churn?.last) return 0;
  const days = Math.max(0, (now - churn.last) / 86_400_000);
  return 1.1 * Math.max(0, 1 - days / 21) ** 2 * (0.2 + 0.8 * Math.min(1, churn.commits / 8));
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function ago(t: number, now: number): string {
  const s = Math.max(0, (now - t) / 1000);
  if (s < 90) return 'just now';
  if (s < 5400) return `${Math.round(s / 60)} minutes ago`;
  if (s < 129600) return `${Math.round(s / 3600)} hours ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
