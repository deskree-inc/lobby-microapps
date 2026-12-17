// The city seen from above: a squarified treemap where each folder is a district and each file a building, its
// plot sized by the file's size. Pure, so it is tested in node; the page draws what it returns.
import type { FileEntry } from './git';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Plot extends Rect { path: string; size: number }
export interface District extends Rect { path: string; depth: number }
export interface Plan { width: number; height: number; plots: Plot[]; districts: District[] }

interface Node { name: string; path: string; value: number; size: number; kids: Map<string, Node>; file: boolean }

const weight = (size: number) => Math.sqrt(Math.max(size, 1)) + 8;
export const MAX_FILES = 6000;

function tree(files: FileEntry[]): Node {
  const root: Node = { name: '', path: '', value: 0, size: 0, kids: new Map(), file: false };
  for (const f of files) {
    const parts = f.path.split('/');
    let at = root;
    parts.forEach((part, i) => {
      const file = i === parts.length - 1;
      let next = at.kids.get(part);
      if (!next) { next = { name: part, path: parts.slice(0, i + 1).join('/'), value: 0, size: 0, kids: new Map(), file }; at.kids.set(part, next); }
      at = next;
    });
    at.size = f.size;
  }
  const sum = (n: Node): number => (n.value = n.file ? weight(n.size) : [...n.kids.values()].reduce((a, k) => a + sum(k), 0));
  sum(root);
  return root;
}

// The worst aspect ratio of a row of values laid along a side of length `side`.
function worst(row: number[], side: number, scale: number): number {
  const s = row.reduce((a, v) => a + v, 0) * scale;
  let max = 0, min = Infinity;
  for (const v of row) { max = Math.max(max, v); min = Math.min(min, v); }
  const s2 = s * s, w2 = side * side;
  return Math.max((w2 * max * scale) / s2, s2 / (w2 * min * scale));
}

function squarify(nodes: Node[], box: Rect, out: (n: Node, r: Rect) => void) {
  const items = nodes.filter((n) => n.value > 0).sort((a, b) => b.value - a.value);
  let rect = { ...box };
  let total = items.reduce((a, n) => a + n.value, 0);
  let i = 0;
  while (i < items.length) {
    const scale = (rect.w * rect.h) / total;
    const side = Math.min(rect.w, rect.h);
    const row: Node[] = [items[i]!];
    let j = i + 1;
    while (j < items.length && worst([...row, items[j]!].map((n) => n.value), side, scale) <= worst(row.map((n) => n.value), side, scale)) row.push(items[j++]!);
    const rowSum = row.reduce((a, n) => a + n.value, 0);
    const thick = (rowSum * scale) / side;
    let off = 0;
    for (const n of row) {
      const len = (n.value * scale) / thick;
      out(n, rect.w >= rect.h ? { x: rect.x, y: rect.y + off, w: thick, h: len } : { x: rect.x + off, y: rect.y, w: len, h: thick });
      off += len;
    }
    rect = rect.w >= rect.h ? { x: rect.x + thick, y: rect.y, w: rect.w - thick, h: rect.h } : { x: rect.x, y: rect.y + thick, w: rect.w, h: rect.h - thick };
    total -= rowSum;
    i = j;
  }
}

// keep: files that must be drawn even when the city is cut down to its largest MAX_FILES.
export function plan(files: FileEntry[], width = 1600, height = 1000, keep: Set<string> = new Set()): Plan {
  let use = files;
  if (files.length > MAX_FILES) {
    const must = files.filter((f) => keep.has(f.path));
    const rest = files.filter((f) => !keep.has(f.path)).sort((a, b) => b.size - a.size).slice(0, MAX_FILES - must.length);
    use = [...must, ...rest];
  }
  const plots: Plot[] = [], districts: District[] = [];
  const place = (n: Node, r: Rect, depth: number) => {
    if (n.file) { plots.push({ path: n.path, size: n.size, ...inset(r, 0.6) }); return; }
    if (depth > 0) districts.push({ path: n.path, depth, ...r });
    const pad = depth === 0 ? 0 : Math.min(4, Math.max(1, Math.min(r.w, r.h) * 0.03));
    const inner = { x: r.x + pad, y: r.y + pad, w: Math.max(0, r.w - 2 * pad), h: Math.max(0, r.h - 2 * pad) };
    squarify([...n.kids.values()], inner, (k, kr) => place(k, kr, depth + 1));
  };
  place(tree(use), { x: 0, y: 0, w: width, h: height }, 0);
  return { width, height, plots, districts };
}

function inset(r: Rect, by: number): Rect {
  const b = Math.min(by, r.w / 4, r.h / 4);
  return { x: r.x + b, y: r.y + b, w: r.w - 2 * b, h: r.h - 2 * b };
}
