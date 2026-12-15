// The map as an isometric drawing, in one of seven shapes.
// System: a project's parts as blocks on the floor, the links between them as lines along it.
//   a block        a part; its footprint and height by how much of the code it is (1 to 3); shared code is small
//   its column     what it is, left to right: what runs, what keeps state, what is outside, shared code. Within a
//                  column, the parts in the order the flows reach them
//   a ring         a run of blocks of one kind in one place, both written along it; a wider gap sets one ring apart
//                  from the next, down a column and across columns
//   a line         a link, on the floor from the front of the part it starts at to the front of the part it reaches,
//                  through the gaps between rows and columns only, its corners rounded; dashed when it is a guess
// Code: the project's code in parts the way its folders group it (code.ts), and which part imports which.
//   a block        a part, a group of folders; its size by its code files against the biggest part's. An outside
//                  service its code imports is a small block of its own
//   its column     what it is, left to right: apps, APIs, services, libraries, data, tooling, then what is outside
//   a ring         parts of one role in one place
//   a line         one part's imports of another's code, how many on it; dashed when imports don't show it (a call
//                  over HTTP or IPC the agent named)
// Dependencies: what the project leans on that it does not own, and which part leans on it.
//   a block        left to right: the project's parts that lean on anything, as on the system; then what is outside
//                  (a service, a system API); then the packages its manifests name, the version asked for under each
//                  name, bigger the more parts import it. The ones only for building and testing are one block
//   a line         from a part to what it leans on: its link to what is outside, as on the system, or an import
// Data: where state lives, from the system's own links.
//   a block        what keeps state (a store, or something outside a part reads from or writes to), on the right,
//                  how many parts write it and read it under its name; on the left, the parts that touch any
//   a line         a part's link to what keeps state, as on the system: it reads, it writes
// Changes: which parts change most, from git's log (changes.ts).
//   a block        a part of the system with code of its own, where it stands there; its size by the commits that
//                  touched it against the most, and how many under its name
//   a line         two parts that change together: the commits that touched both, how many on it
// Screens: what a person sees, and how they move between its screens (screens.ts).
//   a block        a screen, the path or name it opens by under its name; bigger the more moves it has
//   its column     how many moves it is from where the product opens, left to right
//   a ring         the screens of one area of the product at one distance
//   a line         a move from one screen to another, with what the person does; dashed when it is a guess
// Flow: one flow, its steps in the order they happen.
//   a block        a part the flow passes through, left to right in the order it first reaches them
//   its lane       a line on the floor, from the block toward the viewer
//   a step         a line across the lanes from the part it leaves to the part it reaches, an arrow at that end, with
//                  its number and its words on it; each step a row further from the blocks than the one before.
//                  Before the first, a short line into its lane: what starts the flow
import * as k from './iso-kit';
import type { Changes } from './changes';
import { ROLE_KIND, ROLE_NAME, ROLES, type CodeMap } from './code';
import { cut, holdersOf, KINDS, KIND_NAME, packagesOf, type ArchMap, type At, type Deps, type Flow, type Kind, type Part } from './read';
import { depthsOf, SCR, type Screens } from './screens';

export const W = 560, H = 440;
const PAD = 12, STRIP = 18;
const SIDE = [0, 58, 70, 82], TALL = [0, 12, 20, 30];
const COL = 156, ROW = 132, GAP = 44;
const HATCH = 3, HATCH_W = 0.6;
export const ACTUAL = 1.6;

export const SHAPES = ['system', 'code', 'data', 'deps', 'changes', 'screens', 'flow'] as const;
export type Shape = (typeof SHAPES)[number];
// A ring: what is written along it, and its colour when all in it are of one kind.
type Ring = { key: string; name: string; where?: string; kind?: Kind };
// A block: its part, with a key of its own (a part may have several blocks), its name on the map and the line under
// it, if any.
type Box = Part & { key: string; label: string; under?: string; ring: Ring; plan: k.Plan; h: number; cx: number; cy: number };
type Item = { part: Part; key: string; label: string; under?: string; size: number; ring: Ring };
type Col = { set: string; items: Item[] };
type Group = Ring & { plan: k.Plan };

// (its size, 1 to 3: a third of the biggest part's files or more is 3, a tenth or more 2. What is outside and shared
// code are 1)
// A block's size, of three, by its share of the biggest.
const sizeOf = (n: number, most: number) => (n >= most / 3 ? 3 : n >= most / 10 ? 2 : 1);
function sizesOf(parts: Part[]): Map<string, number> {
  const small = (p: Part) => p.kind === 'outside' || p.kind === 'code';
  const weight = (p: Part) => (small(p) ? 0 : p.files ?? 0), most = Math.max(1, ...parts.map(weight));
  return new Map(parts.map((p) => {
    const h = weight(p);
    return [p.id, small(p) ? 1 : sizeOf(h, most)];
  }));
}

// one set's items as columns: all in one, or, past 6, side by side in columns of 5 at most
function colsOf(set: string, items: Item[]): Col[] {
  const per = items.length > 6 ? Math.ceil(items.length / Math.ceil(items.length / 5)) : items.length, out: Col[] = [];
  for (let i = 0; i < items.length; i += per) out.push({ set, items: items.slice(i, i + per) });
  return out;
}

// System's columns: one per kind present, the parts in it one behind another in the order the flows reach them,
// those in the same place next to each other.
// (tune: another map of the same parts gives a block a size of its own, or a line under its name)
function systemCols(map: ArchMap, tune?: (p: Part) => { size?: number; under?: string } | undefined): Col[] {
  const sizes = sizesOf(map.parts), reached = new Map<string, number>();
  for (const f of map.flows) for (const s of f.steps) for (const id of [s.from, s.to]) if (!reached.has(id)) reached.set(id, reached.size);
  const rank = (p: Part) => reached.get(p.id) ?? Infinity;
  return KINDS.filter((kind) => map.parts.some((p) => p.kind === kind)).flatMap((kind) => {
    const all = map.parts.filter((p) => p.kind === kind).sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)));
    const places = [...new Set(all.map((p) => p.where ?? ''))];
    const mine = places.flatMap((w) => all.filter((p) => (p.where ?? '') === w));
    return colsOf(kind, mine.map((p): Item => ({ part: p, key: p.id, label: p.name, size: sizes.get(p.id) ?? 1, ring: { key: `${kind}|${p.where ?? ''}`, name: KIND_NAME[kind], kind, ...(p.where ? { where: p.where } : {}) }, ...tune?.(p) })));
  });
}

// Code's columns and lines: a column for each role, its parts in rings by place, biggest first; a line for each
// link, the imports' count on it. (A part's colour is its role's: apps, APIs, services and tooling as what runs,
// data as what keeps state, libraries as shared code, outside services as what is outside.)
function codeCols(cm: CodeMap): { cols: Col[]; links: Wire[] } {
  const most = Math.max(1, ...cm.parts.map((p) => p.files));
  const cols = ROLES.filter((role) => cm.parts.some((p) => p.role === role)).flatMap((role) => {
    const all = cm.parts.filter((p) => p.role === role).sort((a, b) => b.files - a.files);
    const mine = [...new Set(all.map((p) => p.where ?? ''))].flatMap((w) => all.filter((p) => (p.where ?? '') === w));
    return colsOf(role, mine.map((p): Item => {
      const kind = ROLE_KIND[p.role];
      return {
        part: { id: p.id, name: p.name, kind, about: p.about, paths: p.paths, files: p.files, ...(p.where ? { where: p.where } : {}), ...(p.role === 'tooling' ? { tooling: true as const } : {}) },
        key: p.id, label: p.name, size: p.outside ? 1 : sizeOf(p.files, most),
        ring: { key: `${role}|${p.where ?? ''}`, name: ROLE_NAME[role], kind, ...(p.where ? { where: p.where } : {}) },
      };
    }));
  });
  const links = cm.links.map((l): Wire => ({ from: l.from, to: l.to, how: l.n ? 'imports' : 'talks to', what: l.what, ...(l.n ? { sure: true as const } : {}) }));
  return { cols, links };
}

// the blocks: each column's x and each block's y run on from the one before, then both are centred. GAP more floor
// sets apart two columns of different sets, and two rings down one column.
function boxesOf(cols: Col[]): Box[] {
  const run = <T>(items: T[], step: number, apart: (a: T, b: T) => boolean) => {
    const at = items.map(() => 0);
    for (let i = 1; i < items.length; i++) at[i] = at[i - 1]! + step + (apart(items[i - 1]!, items[i]!) ? GAP : 0);
    const mid = (at[0]! + at[at.length - 1]!) / 2;
    return at.map((v) => v - mid);
  };
  const xs = run(cols, COL, (a, b) => a.set !== b.set);
  return cols.flatMap((col, c) => {
    const ys = run(col.items, ROW, (a, b) => a.ring.key !== b.ring.key);
    return col.items.map(({ part, size, ...it }, r) => {
      const s = SIDE[size]!, cx = xs[c]!, cy = ys[r]!;
      return { ...part, ...it, plan: { x: cx - s / 2, y: cy - s / 2, w: s, d: s, r: 5 }, h: TALL[size]!, cx, cy };
    });
  });
}

// the groups: in each column, a run of blocks in one ring
function groupsOf(boxes: Box[]): Group[] {
  const out: { ring: Ring; boxes: Box[] }[] = [];
  for (const b of boxes) {
    const g = out[out.length - 1];
    if (g && g.ring.key === b.ring.key && g.boxes[0]!.cx === b.cx) g.boxes.push(b);
    else out.push({ ring: b.ring, boxes: [b] });
  }
  return out.map(({ ring, boxes: bs }) => {
    const x0 = Math.min(...bs.map((b) => b.plan.x)) - PAD, x1 = Math.max(...bs.map((b) => b.plan.x + b.plan.w)) + PAD + STRIP;
    const y0 = Math.min(...bs.map((b) => b.plan.y)) - PAD, y1 = Math.max(...bs.map((b) => b.plan.y + b.plan.d)) + PAD;
    return { ...ring, plan: { x: x0, y: y0, w: x1 - x0, d: y1 - y0, r: 10 } };
  });
}

// a link's line on the floor, both ends on a block's front edge; n sets it a few units off the others
function wireOf(a: Box, b: Box, n: number): k.Point3[] {
  const off = ((n % 5) - 2) * 4, ya = a.cy + ROW / 2 + off, yb = b.cy + ROW / 2 + off, xl = a.cx + Math.sign(b.cx - a.cx || 1) * (COL / 2) + off;
  const ax = a.cx + off, bx = b.cx - off;
  return [[ax, a.cy + a.plan.d / 2, 0], [ax, ya, 0], [xl, ya, 0], [xl, yb, 0], [bx, yb, 0], [bx, b.cy + b.plan.d / 2, 0]];
}

// a line through points with its corners rounded
function rounded(pts: k.Flat[], r: number) {
  if (pts.length < 3) return k.pathOf(pts);
  const f = (n: number) => Math.round(n * 10) / 10;
  let d = `M${f(pts[0]![0])} ${f(pts[0]![1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1]!, [x, y] = pts[i]!, [nx, ny] = pts[i + 1]!;
    const l1 = Math.hypot(x - px, y - py) || 1, l2 = Math.hypot(nx - x, ny - y) || 1, c1 = Math.min(r, l1 / 2), c2 = Math.min(r, l2 / 2);
    d += `L${f(x - ((x - px) / l1) * c1)} ${f(y - ((y - py) / l1) * c1)}Q${f(x)} ${f(y)} ${f(x + ((nx - x) / l2) * c2)} ${f(y + ((ny - y) / l2) * c2)}`;
  }
  const [lx, ly] = pts[pts.length - 1]!;
  return `${d}L${f(lx)} ${f(ly)}`;
}

// the floor's grid: a line every 40, past the blocks by pad
function gridOf(boxes: Box[], P: k.Projection, pad: number) {
  if (!boxes.length) return '';
  const xs = boxes.map((b) => b.cx), ys = boxes.map((b) => b.cy), step = 40;
  const x0 = Math.floor((Math.min(...xs) - pad) / step) * step, x1 = Math.max(...xs) + pad, y0 = Math.floor((Math.min(...ys) - pad) / step) * step, y1 = Math.max(...ys) + pad;
  let d = '';
  for (let x = x0; x <= x1; x += step) d += k.lineOnTop([x, y0], [x, y1], 0, P);
  for (let y = y0; y <= y1; y += step) d += k.lineOnTop([x0, y], [x1, y], 0, P);
  return d;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A line between two blocks: a link of the map, or a part's import of a package.
// (at: the line of the project that shows it; sure: shown by the code another way, as imports are. With neither,
// it is a guess. both: it runs neither way, as two parts that change together)
interface Wire { from: string; to: string; how: string; what: string; at?: At; sure?: true; both?: true }
// A map laid out once: its blocks, the lines drawn between them, the projection fitted to them, and where things
// are on the drawing. wired: the lines are the map's own links, in their order, so a flow's steps can be numbered
// along them. flow: a flow's lanes and steps, drawn, and the words
// that go on them (n: a step's number; what starts the flow has none).
interface Note { at: k.Flat; n?: number; text: string }
export interface Layout {
  wired: boolean;
  links: Wire[];
  flow?: { svg: string; notes: Note[] };
  boxes: Box[];
  byId: Map<string, Box>;
  P: k.Projection;
  at(p: k.Point3): k.Flat;
}

// A flow's blocks in a row, a lane from each, and a row for what starts it and for each step after.
const LANE = 128, STEP = 38, LEAD = 30;
function flowLayout(map: ArchMap, flow: Flow): Layout {
  const sizes = sizesOf(map.parts), ids = [...new Set(flow.steps.flatMap((s) => [s.from, s.to]))];
  const parts = ids.flatMap((id) => map.parts.find((p) => p.id === id) ?? []);
  const boxes = parts.map((p, i): Box => {
    const size = sizes.get(p.id) ?? 1, s = SIDE[size]!, cx = (i - (parts.length - 1) / 2) * LANE;
    return { ...p, key: p.id, label: p.name, ring: { key: p.id, name: p.name }, plan: { x: cx - s / 2, y: -s / 2, w: s, d: s, r: 5 }, h: TALL[size]!, cx, cy: 0 };
  });
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const steps = flow.steps.flatMap((s) => { const a = byId.get(s.from), b = byId.get(s.to); return a && b ? [{ a, b, what: s.what }] : []; });
  const row = (n: number) => SIDE[3]! / 2 + LEAD + n * STEP, end = row(steps.length) + STEP / 2;
  const first = steps[0]?.a, lead = first && first.cx - LANE / 2;
  const P = k.fitProjection([...boxes.flatMap((b) => [...k.boxCorners(b.plan, 0, b.h), [b.cx, end, 0] as k.Point3]), [lead ?? 0, row(0), 0]], W, H, { pad: 30, azimuth: 40 });
  const at = (p: k.Point3) => k.iso(p, P);
  const svg: string[] = [], notes: Note[] = [];
  // a line along a row, an arrow at the end it reaches
  const arrow = (x0: number, x1: number, y: number) => {
    const s = Math.sign(x1 - x0) || 1;
    svg.push(k.lineSvg(k.lineOnTop([x0, y], [x1, y], 0, P) + k.onTop([[x1 - s * 7, y - 3.5], [x1, y], [x1 - s * 7, y + 3.5]], 0, P), { tone: 'lit', className: 'arch-step' }));
  };
  // (each lane in its block's colour, so it reads as that block's against the floor's grid)
  for (const b of boxes) svg.push(`<g data-kind="${b.kind}">${k.lineSvg(k.lineOnTop([b.cx, b.plan.y + b.plan.d], [b.cx, end], 0, P), { tone: 'mid', className: 'arch-lane' })}</g>`);
  if (first && lead !== undefined) {
    arrow(lead, first.cx, row(0));
    if (flow.starts) notes.push({ at: at([(lead + first.cx) / 2, row(0), 0]), text: flow.starts });
  }
  steps.forEach(({ a, b, what }, i) => {
    const y = row(i + 1);
    if (a !== b) arrow(a.cx, b.cx, y);
    svg.push(k.lineSvg(k.ring(a.cx, y, 2.2, 0, P, 12), { tone: 'lit', className: 'arch-step' }));
    notes.push({ at: at([(a.cx + b.cx) / 2, y, 0]), n: i + 1, text: what });
  });
  return { wired: false, links: [], flow: { svg: svg.join(''), notes }, boxes, byId, P, at };
}

// Dependencies' columns and lines: the links between a part and what is outside, and a line from each part to each
// package it imports; then only what a line touches, the project's own parts first, what is outside next, and the
// packages last, in one ring.
function depsCols(map: ArchMap, deps: Deps): { cols: Col[]; links: Wire[] } {
  const outside = new Set(map.parts.filter((p) => p.kind === 'outside').map((p) => p.id)), pkgs = packagesOf(deps, map);
  const links: Wire[] = [
    ...map.links.filter((l) => outside.has(l.from) !== outside.has(l.to)),
    ...pkgs.flatMap((p) => p.parts.map((part): Wire => ({ from: part, to: p.id, how: 'imports', what: p.about || p.name, ...(p.at ? { at: p.at } : {}) }))),
  ];
  const used = new Set(links.flatMap((l) => [l.from, l.to])), cols = systemCols({ ...map, parts: map.parts.filter((p) => used.has(p.id)) });
  const ring: Ring = { key: 'pkg', name: 'Packages', ...(deps.more ? { where: `${deps.more} more` } : {}) };
  const packages = colsOf('pkg', pkgs.map((p): Item => ({
    part: { id: p.id, name: p.name, kind: 'code', about: p.about, paths: [] }, key: p.id, label: p.name, ...(p.v ? { under: p.v } : {}), ring,
    size: p.parts.length >= 4 ? 3 : p.parts.length >= 2 ? 2 : 1,
  })));
  return { cols: [...cols.filter((c) => c.set !== 'outside'), ...cols.filter((c) => c.set === 'outside'), ...packages], links };
}

// Data's columns and lines: what keeps state on the right, the parts that touch it on the left, and the links
// between them. Under what keeps state, how many parts write it and read it.
function dataCols(map: ArchMap): { cols: Col[]; links: Wire[] } {
  const { holders, links } = holdersOf(map), held = new Map(holders.map((h) => [h.part.id, h]));
  const used = new Set([...held.keys(), ...links.flatMap((l) => [l.from, l.to])]);
  const cols = systemCols({ ...map, parts: map.parts.filter((p) => used.has(p.id)) }, (p) => {
    const h = held.get(p.id);
    if (!h) return undefined;
    const says = [h.writes.length && `${h.writes.length} write`, h.reads.length && `${h.reads.length} read`, h.uses.length && `${h.uses.length} use`].filter(Boolean).join(' · ');
    return says ? { under: says } : undefined;
  });
  const holds = (c: Col) => c.items.some((i) => held.has(i.part.id));
  return { cols: [...cols.filter((c) => !holds(c)), ...cols.filter(holds)], links };
}

// Changes' columns and lines: the system's parts that have code of their own, each as big as the commits that
// touched it against the most, and a line between two that change together.
function changesCols(map: ArchMap, ch: Changes): { cols: Col[]; links: Wire[] } {
  const by = new Map(ch.parts.map((c) => [c.id, c])), most = Math.max(1, ...ch.parts.map((c) => c.commits));
  const cols = systemCols({ ...map, parts: map.parts.filter((p) => by.has(p.id)) }, (p) => {
    const n = by.get(p.id)!.commits;
    return { size: n ? sizeOf(n, most) : 1, under: n ? `${n} ${n === 1 ? 'commit' : 'commits'}` : 'no changes' };
  });
  const links = ch.pairs.map((x): Wire => ({ from: x.a, to: x.b, how: 'change together', what: `${x.n} commits touched both`, sure: true, both: true }));
  return { cols, links };
}

// Screens' columns and lines: a column for each distance from where the product opens, its screens in rings by
// area; a line for each move.
function screensCols(sc: Screens): { cols: Col[]; links: Wire[] } {
  const depth = depthsOf(sc), degree = new Map<string, number>();
  for (const m of sc.moves) for (const id of [m.from, m.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
  const cols = [...new Set(depth.values())].sort((a, b) => a - b).flatMap((d) => {
    const all = sc.screens.filter((s) => depth.get(s.id) === d);
    const mine = [...new Set(all.map((s) => s.area ?? ''))].flatMap((a) => all.filter((s) => (s.area ?? '') === a));
    return colsOf(`d${d}`, mine.map((s): Item => {
      const n = degree.get(s.id) ?? 0;
      return {
        part: { id: `${SCR}${s.id}`, name: s.name, kind: 'runs', about: s.about, paths: [], ...(s.at ? { at: s.at } : {}) },
        key: `${SCR}${s.id}`, label: s.name, ...(s.route ? { under: cut(s.route, 28) } : {}), size: n >= 6 ? 3 : n >= 3 ? 2 : 1,
        ring: { key: `${d}|${s.area ?? ''}`, name: s.area ?? (d ? 'Screens' : 'Entry'), kind: 'runs' },
      };
    }));
  });
  const links = sc.moves.map((m): Wire => ({ from: `${SCR}${m.from}`, to: `${SCR}${m.to}`, how: 'goes to', what: m.how, ...(m.at ? { at: m.at } : {}) }));
  return { cols, links };
}

// (more: the reads of their own some maps are drawn from, when they have been made)
export interface More { deps: Deps | null; code: CodeMap | null; changes: Changes | null; screens: Screens | null }
export function layoutOf(map: ArchMap, shape: Shape, flowId: string | null, more: More): Layout {
  const flow = shape === 'flow' ? map.flows.find((f) => f.id === flowId) : undefined;
  if (flow) return flowLayout(map, flow);
  const leans = shape === 'deps' && more.deps ? depsCols(map, more.deps) : shape === 'code' && more.code ? codeCols(more.code)
    : shape === 'data' ? dataCols(map) : shape === 'changes' && more.changes ? changesCols(map, more.changes) : shape === 'screens' && more.screens ? screensCols(more.screens) : undefined;
  const boxes = boxesOf(leans ? leans.cols : systemCols(map));
  const P = k.fitProjection(boxes.length ? boxes.flatMap((b) => [...k.boxCorners(b.plan, 0, b.h), [b.cx, b.cy + ROW / 2 + 10, 0] as k.Point3]) : [[0, 0, 0]], W, H, { pad: 30, azimuth: 40 });
  return { wired: shape === 'system', links: leans ? leans.links : map.links, boxes, byId: new Map(boxes.map((x) => [x.id, x])), P, at: (p) => k.iso(p, P) };
}

// The floor: grid, hatch patterns and rings with their names. Drawn once a map; reach is how far the grid runs.
export function floorSvg(L: Layout, reach: number): string {
  const groups = L.flow ? [] : groupsOf(L.boxes), out: string[] = [];   // (a flow's blocks stand in no ring)
  out.push(k.lineSvg(gridOf(L.boxes, L.P, reach), { tone: 'faint', className: 'arch-grid' }));
  const step = HATCH / ACTUAL, wide = HATCH_W / ACTUAL;
  out.push(`<defs>${KINDS.map((r) => `<pattern id="arch-hatch-${r}" data-kind="${r}" patternUnits="userSpaceOnUse" width="${step}" height="${step}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${step}" class="arch-hatch-line" stroke-width="${wide}"/></pattern>`).join('')}</defs>`);
  for (const g of groups) {
    // (a name is cut to what its ring's side holds)
    const fits = Math.max(4, Math.floor((g.plan.d - 14) / (6 * 0.56)));
    const role = g.name.length > fits ? `${cut(g.name, fits - 1)}…` : g.name, place = g.where && g.where[0]!.toUpperCase() + g.where.slice(1);
    const where = place?.toLowerCase() === role.toLowerCase() ? undefined : place;   // (not "Shared code · Shared code")
    const one = !where || (role.length + where.length + 5) * 6 * 0.56 <= g.plan.d - 14;
    const name = `${esc(role)}${where ? (one ? `<tspan class="is-where">  ·  ${esc(where)}</tspan>` : `<tspan class="is-where" x="0" dy="6.8" font-size="5.2">${esc(where)}</tspan>`) : ''}`;
    out.push(`<g${g.kind ? ` data-kind="${g.kind}"` : ''}><path class="arch-group" d="${k.planOutline(g.plan, 0, L.P, 6)}"/><text class="arch-group-name" transform="${k.topMatrix([g.plan.x + g.plan.w - (one ? 5 : 10), g.plan.y + g.plan.d - 7], 0, L.P, 'y')}" font-size="6">${name}</text></g>`);
  }
  return out.join('');
}

// The links and the blocks, drawn once for each map with every state each can be in already there: what is pointed
// at or picked only switches classes on them (page.ts), so each change fades in and out instead of being drawn anew.
// A link: the line it is at rest, the lit line it is when it leads to what is pointed at, and the same two dotted for
// the links into it; a link with no line of the project behind it is a guess, and dashed. A block: its edge, and the
// lit edge it has when pointed at or picked.
export function partsSvg(L: Layout): string {
  const out: string[] = [];
  L.links.forEach((l, i) => {
    const a = L.byId.get(l.from), b = L.byId.get(l.to);
    if (!a || !b) return;
    const d = rounded(wireOf(a, b, i).map((p) => L.at(p)), 5);
    const lines = [
      k.lineSvg(d, { tone: 'mid', className: 'arch-rest' }),
      k.lineSvg(d, { tone: 'mid', dotted: true, className: 'arch-rest is-used' }),
      k.lineSvg(d, { tone: 'lit', className: 'arch-lit' }),
      k.lineSvg(d, { tone: 'lit', dotted: true, className: 'arch-lit is-used' }),
    ].join('');
    out.push(`<g class="arch-link${l.at || l.sure ? '' : ' is-guess'}" data-link="${i}"><path class="arch-hit" data-link="${i}" d="${d}"/>${lines}</g>`);
  });
  if (L.flow) out.push(L.flow.svg);
  const order = [...L.boxes].sort((a, b) => k.depthOf([a.cx, a.cy, 0], L.P) - k.depthOf([b.cx, b.cy, 0], L.P));
  for (const b of order) {
    const paths = k.slabOf(b.plan, 0, b.h, L.P, 4);
    const hatch = paths.shades.map((d, i) => (d && i < 2 ? `<path class="arch-hatch" d="${d}"/>` : '')).join('');
    const crease = paths.crease ? `<path class="iso-line iso-crease" data-tone="mid" d="${paths.crease}"/>` : '';
    const lit = k.lineSvg(paths.outline, { tone: 'lit', className: 'arch-lit' });
    out.push(`<g data-kind="${b.kind}" data-part="${esc(b.id)}" class="arch-part"><g class="iso-solid"><path class="iso-fill" d="${paths.fill}"/>${hatch}${crease}<path class="iso-line iso-edge" data-tone="mid" d="${paths.outline}"/>${lit}</g></g>`);
  }
  return out.join('');
}

// Where a link's words sit: the middle of the stretch its line runs between two columns.
export function midOf(L: Layout, a: Box, b: Box, n: number): k.Flat {
  const w = wireOf(a, b, n);
  return L.at([(w[2]![0] + w[3]![0]) / 2, (w[2]![1] + w[3]![1]) / 2, 0]);
}

// Where a flow's step number sits: halfway along its link's whole line, so the links out of one block, which share
// their first stretch, carry their numbers apart.
export function halfwayOf(L: Layout, a: Box, b: Box, n: number): k.Flat {
  const w = wireOf(a, b, n), len = (i: number) => Math.hypot(w[i + 1]![0] - w[i]![0], w[i + 1]![1] - w[i]![1]);
  let left = w.slice(1).reduce((sum, _, i) => sum + len(i), 0) / 2;
  for (let i = 0; i < w.length - 1; i++) {
    const l = len(i);
    if (left <= l && l > 0) { const u = left / l; return L.at([w[i]![0] + (w[i + 1]![0] - w[i]![0]) * u, w[i]![1] + (w[i + 1]![1] - w[i]![1]) * u, 0]); }
    left -= l;
  }
  return midOf(L, a, b, n);
}
