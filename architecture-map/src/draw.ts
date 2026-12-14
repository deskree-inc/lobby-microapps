// The map as an isometric drawing, in one of four shapes.
// System: a project's parts as blocks on the floor, the links between them as lines along it.
//   a block        a part; its footprint and height by how much of the code it is (1 to 3); shared code is small
//   its column     what it is, left to right: what runs, what keeps state, what is outside, shared code. Within a
//                  column, the parts in the order the flows reach them
//   a ring         a run of blocks of one kind in one place, both written along it; a wider gap sets one ring apart
//                  from the next, down a column and across columns
//   a line         a link, on the floor from the front of the part it starts at to the front of the part it reaches,
//                  through the gaps between rows and columns only, its corners rounded; dashed when it is a guess
// Folders: the same parts by where their code is, with no lines.
//   a block        a folder or a file a part names, by its path, in that part's colour, with the part's name under it; its
//                  size by the part's files, shared out over the folders it names. A part with three folders is
//                  three blocks, and a folder two parts name is two
//   a ring         a top folder that holds two blocks or more, its name along it; what is alone in its top folder
//                  stands in one last ring, for the project's own top level
// Dependencies: what the project leans on that it does not own, and which part leans on it.
//   a block        left to right: the project's parts that lean on anything, as on the system; then what is outside
//                  (a service, a system API); then the packages its manifests name, the version asked for under each
//                  name, bigger the more parts import it. The ones only for building and testing are one block
//   a line         from a part to what it leans on: its link to what is outside, as on the system, or an import
// Flow: one flow, its steps in the order they happen.
//   a block        a part the flow passes through, left to right in the order it first reaches them
//   its lane       a line on the floor, from the block toward the viewer
//   a step         a line across the lanes from the part it leaves to the part it reaches, an arrow at that end, with
//                  its number and its words on it; each step a row further from the blocks than the one before.
//                  Before the first, a short line into its lane: what starts the flow
import * as k from './iso-kit';
import { cut, KINDS, KIND_NAME, outerPaths, packagesOf, type ArchMap, type At, type Deps, type Flow, type Kind, type Part } from './read';

export const W = 560, H = 440;
const PAD = 12, STRIP = 18;
const SIDE = [0, 58, 70, 82], TALL = [0, 12, 20, 30];
const COL = 156, ROW = 132, GAP = 44;
const HATCH = 3, HATCH_W = 0.6;
export const ACTUAL = 1.6;

export const SHAPES = ['system', 'folders', 'deps', 'flow'] as const;
export type Shape = (typeof SHAPES)[number];
// A ring: what is written along it, and its colour when all in it are of one kind.
type Ring = { key: string; name: string; where?: string; kind?: Kind };
// A block: its part, with a key of its own (a part may have several blocks), its name on the map and the line under
// it, if any; dir: the folder or file it is, when it is one.
type Box = Part & { key: string; label: string; under?: string; dir?: string; ring: Ring; plan: k.Plan; h: number; cx: number; cy: number };
type Item = { part: Part; key: string; label: string; under?: string; dir?: string; size: number; ring: Ring };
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
function systemCols(map: ArchMap): Col[] {
  const sizes = sizesOf(map.parts), reached = new Map<string, number>();
  for (const f of map.flows) for (const s of f.steps) for (const id of [s.from, s.to]) if (!reached.has(id)) reached.set(id, reached.size);
  const rank = (p: Part) => reached.get(p.id) ?? Infinity;
  return KINDS.filter((kind) => map.parts.some((p) => p.kind === kind)).flatMap((kind) => {
    const all = map.parts.filter((p) => p.kind === kind).sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)));
    const places = [...new Set(all.map((p) => p.where ?? ''))];
    const mine = places.flatMap((w) => all.filter((p) => (p.where ?? '') === w));
    return colsOf(kind, mine.map((p): Item => ({ part: p, key: p.id, label: p.name, size: sizes.get(p.id) ?? 1, ring: { key: `${kind}|${p.where ?? ''}`, name: KIND_NAME[kind], kind, ...(p.where ? { where: p.where } : {}) } })));
  });
}

// Folders' columns: a block for each folder or file a part names (not one inside another it names), the top folders
// that hold two or more each a ring, biggest first, and the rest in one last ring. A part says how many files it
// has, not how many are in each folder: they are shared out evenly, so a block's size is a rough one.
const TOP = 'Top level', LONG = 26;
function folderCols(map: ArchMap): Col[] {
  const all = map.parts.flatMap((part) => {
    const outer = outerPaths(part.paths);
    return outer.map((path) => ({ part, path, top: path === '.' || !path.includes('/') && /\.[a-z0-9]+$/i.test(path) ? '' : path.split('/')[0]!, files: (part.files ?? 0) / outer.length }));
  });
  const most = Math.max(1, ...all.map((e) => e.files)), sum = (es: typeof all) => es.reduce((n, e) => n + e.files, 0);
  const tops = [...new Set(all.map((e) => e.top))].filter((t) => t && all.filter((e) => e.top === t).length > 1).sort((a, b) => sum(all.filter((e) => e.top === b)) - sum(all.filter((e) => e.top === a)));
  const short = (s: string) => { if (s.length <= LONG) return s; const end = s.split('/').pop()!; return `…/${end.length > LONG ? `…${end.slice(-(LONG - 1)).replace(/^[\uDC00-\uDFFF]/, '')}` : end}`; };
  return [...tops, ''].flatMap((top) => {
    const mine = all.filter((e) => (tops.includes(e.top) ? e.top : '') === top).sort((a, b) => b.files - a.files);
    const ring: Ring = { key: `dir|${top}`, name: top || TOP };
    return colsOf(ring.key, mine.map((e): Item => ({
      part: e.part, key: `${e.part.id}|${e.path}`, under: e.part.name, dir: e.path, ring,
      label: e.path === '.' ? 'Files at the top' : short(e.path),
      size: sizeOf(e.files, most),
    })));
  });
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
interface Wire { from: string; to: string; how: string; what: string; at?: At }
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
  for (const b of boxes) svg.push(k.lineSvg(k.lineOnTop([b.cx, b.plan.y + b.plan.d], [b.cx, end], 0, P), { tone: 'mid', className: 'arch-lane' }));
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

export function layoutOf(map: ArchMap, shape: Shape, flowId: string | null, deps: Deps | null): Layout {
  const flow = shape === 'flow' ? map.flows.find((f) => f.id === flowId) : undefined;
  if (flow) return flowLayout(map, flow);
  const leans = shape === 'deps' && deps ? depsCols(map, deps) : undefined;
  const boxes = boxesOf(leans ? leans.cols : shape === 'folders' ? folderCols(map) : systemCols(map));
  const P = k.fitProjection(boxes.length ? boxes.flatMap((b) => [...k.boxCorners(b.plan, 0, b.h), [b.cx, b.cy + ROW / 2 + 10, 0] as k.Point3]) : [[0, 0, 0]], W, H, { pad: 30, azimuth: 40 });
  return { wired: shape === 'system', links: leans ? leans.links : shape === 'system' ? map.links : [], boxes, byId: new Map(boxes.map((x) => [x.id, x])), P, at: (p) => k.iso(p, P) };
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
    out.push(`<g class="arch-link${l.at ? '' : ' is-guess'}" data-link="${i}"><path class="arch-hit" data-link="${i}" d="${d}"/>${lines}</g>`);
  });
  if (L.flow) out.push(L.flow.svg);
  const order = [...L.boxes].sort((a, b) => k.depthOf([a.cx, a.cy, 0], L.P) - k.depthOf([b.cx, b.cy, 0], L.P));
  for (const b of order) {
    const paths = k.slabOf(b.plan, 0, b.h, L.P, 4);
    const hatch = paths.shades.map((d, i) => (d && i < 2 ? `<path class="arch-hatch" d="${d}"/>` : '')).join('');
    const crease = paths.crease ? `<path class="iso-line iso-crease" data-tone="mid" d="${paths.crease}"/>` : '';
    const lit = k.lineSvg(paths.outline, { tone: 'lit', className: 'arch-lit' });
    out.push(`<g data-kind="${b.kind}" data-part="${esc(b.id)}" data-key="${esc(b.key)}" class="arch-part"><g class="iso-solid"><path class="iso-fill" d="${paths.fill}"/>${hatch}${crease}<path class="iso-line iso-edge" data-tone="mid" d="${paths.outline}"/>${lit}</g></g>`);
  }
  return out.join('');
}

// What the map can count on its blocks: the choices built into the code, where it is weak, or what must stay true.
export const MARKS = ['decisions', 'weak', 'rules'] as const;
export type Mark = (typeof MARKS)[number];
// How many of them each block carries, by the block's key. Each one is its part's (a rule, each of its parts'), and
// its line says which file it stands on: among a part's folders it goes to the one that holds that file, the
// deepest when two do, and to the part's first block when none does.
export function marksOf(map: ArchMap, what: Mark, boxes: Box[]): Map<string, number> {
  const found = what === 'decisions' ? map.decisions.map((d) => ({ part: d.part, file: d.at.file }))
    : what === 'weak' ? map.weak.map((w) => ({ part: w.part, file: w.at.file }))
      : map.rules.flatMap((r) => r.parts.map((part) => ({ part, file: r.at.file })));
  const out = new Map<string, number>();
  for (const f of found) {
    const mine = boxes.filter((b) => b.id === f.part);
    const holds = (b: Box) => b.dir !== undefined && (b.dir === '.' ? !f.file.includes('/') : f.file === b.dir || f.file.startsWith(`${b.dir}/`));
    const hit = mine.filter(holds).sort((a, b) => b.dir!.length - a.dir!.length)[0] ?? mine[0];
    if (hit) out.set(hit.key, (out.get(hit.key) ?? 0) + 1);
  }
  return out;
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
