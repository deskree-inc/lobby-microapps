// The map drawn as the IDE drew it: a project's parts as blocks on the floor, the links between them as lines along
// it, ported from its architecture view.
//   a block        a part; its footprint and height by how much of the code it is (1 to 3)
//   its column     its role, left to right in the order a request travels: app, API, services, libraries, data,
//                  infrastructure, tooling
//   a ring         a run of blocks of one role in one place, its role and place engraved along it
//   a line         a link, on the floor from the front of the part that uses to the front of the part used, through
//                  the gaps between rows and columns only, its corners rounded
import * as k from './iso-kit';
import { ROLES, ROLE_NAME, type ArchMap, type Part, type Role } from './map';

export const W = 560, H = 440;
const PAD = 12, STRIP = 18;
const SIDE = [0, 58, 70, 82], TALL = [0, 12, 20, 30];
const COL = 156, ROW = 132;
export const HATCH = 3, HATCH_W = 0.6, ACTUAL = 1.6;

export type Box = Part & { size: number; plan: k.Plan; h: number; cx: number; cy: number };
type Group = { key: string; role: Role; where?: string; plan: k.Plan };

// (its size, 1 to 3: a third of the biggest part's code or more is 3, a tenth or more 2. An outside service is 1)
function sizesOf(parts: Part[]): Map<string, number> {
  const weight = (p: Part) => (p.outside ? 0 : p.kb ?? p.files ?? 0), most = Math.max(1, ...parts.map(weight));
  return new Map(parts.map((p) => {
    const h = weight(p);
    return [p.id, p.outside ? 1 : h >= most / 3 ? 3 : h >= most / 10 ? 2 : 1];
  }));
}

// the blocks: a column per role present, the parts in it one behind another, those that run in the same place next
// to each other; a role with more than 6 parts takes columns of 5 at most, side by side
export function boxesOf(parts: Part[]): Box[] {
  const sizes = sizesOf(parts);
  const cols = ROLES.filter((r) => parts.some((p) => p.role === r)).flatMap((role) => {
    const all = parts.filter((p) => p.role === role), places = [...new Set(all.map((p) => p.where ?? ''))];
    const mine = places.flatMap((w) => all.filter((p) => (p.where ?? '') === w));
    const per = mine.length > 6 ? Math.ceil(mine.length / Math.ceil(mine.length / 5)) : mine.length;
    const out: { parts: Part[] }[] = [];
    for (let i = 0; i < mine.length; i += per) out.push({ parts: mine.slice(i, i + per) });
    return out;
  });
  return cols.flatMap((col, c) => col.parts.map((p, r) => {
    const size = sizes.get(p.id) ?? 1, s = SIDE[size]!, cx = (c - (cols.length - 1) / 2) * COL, cy = (r - (col.parts.length - 1) / 2) * ROW;
    return { ...p, size, plan: { x: cx - s / 2, y: cy - s / 2, w: s, d: s, r: 5 }, h: TALL[size]!, cx, cy };
  }));
}

// the groups: in each column, a run of blocks of one role in one place, ringed on the floor
function groupsOf(boxes: Box[]): Group[] {
  const out: (Group & { boxes: Box[] })[] = [];
  for (const b of boxes) {
    const g = out[out.length - 1];
    if (g && g.role === b.role && g.where === b.where && g.boxes[0]!.cx === b.cx) g.boxes.push(b);
    else out.push({ key: `${b.role}:${b.where ?? ''}:${b.cx}`, role: b.role, where: b.where, plan: b.plan, boxes: [b] });
  }
  return out.map(({ boxes: bs, ...g }) => {
    const x0 = Math.min(...bs.map((b) => b.plan.x)) - PAD, x1 = Math.max(...bs.map((b) => b.plan.x + b.plan.w)) + PAD + STRIP;
    const y0 = Math.min(...bs.map((b) => b.plan.y)) - PAD, y1 = Math.max(...bs.map((b) => b.plan.y + b.plan.d)) + PAD;
    return { ...g, plan: { x: x0, y: y0, w: x1 - x0, d: y1 - y0, r: 10 } };
  });
}

// a link's line on the floor, both ends on a block's front edge; n sets it a few units off the others
export function wireOf(a: Box, b: Box, n: number): k.Point3[] {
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

// A map laid out once: its blocks, the projection fitted to them, and where things are on the drawing.
export interface Layout {
  boxes: Box[];
  byId: Map<string, Box>;
  P: k.Projection;
  at(p: k.Point3): k.Flat;
  unit: number;          // drawing units per floor unit, for the grid's reach
}

export function layoutOf(map: ArchMap): Layout {
  const boxes = boxesOf(map.parts);
  const P = k.fitProjection(boxes.length ? boxes.flatMap((b) => [...k.boxCorners(b.plan, 0, b.h), [b.cx, b.cy + ROW / 2 + 10, 0] as k.Point3]) : [[0, 0, 0]], W, H, { pad: 30, azimuth: 40 });
  const a = k.iso([0, 0, 0], P), b = k.iso([40, 0, 0], P);
  return { boxes, byId: new Map(boxes.map((x) => [x.id, x])), P, at: (p) => k.iso(p, P), unit: Math.hypot(b[0] - a[0], b[1] - a[1]) / 40 || 1 };
}

// The floor: grid, hatch patterns and rings with their names. Drawn once a map; reach is how far the grid runs.
export function floorSvg(L: Layout, reach: number): string {
  const groups = groupsOf(L.boxes), out: string[] = [];
  out.push(k.lineSvg(gridOf(L.boxes, L.P, reach), { tone: 'faint', className: 'arch-grid' }));
  const step = HATCH / ACTUAL, wide = HATCH_W / ACTUAL;
  out.push(`<defs>${ROLES.map((r) => `<pattern id="arch-hatch-${r}" data-role="${r}" patternUnits="userSpaceOnUse" width="${step}" height="${step}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${step}" class="arch-hatch-line" stroke-width="${wide}"/></pattern>`).join('')}</defs>`);
  for (const g of groups) {
    const role = ROLE_NAME[g.role].toUpperCase(), where = g.where?.toUpperCase();
    const one = !where || (role.length + where.length + 5) * 5.4 * 0.66 <= g.plan.d - 14;
    const name = `${esc(role)}${where ? (one ? `<tspan class="is-where">  ·  ${esc(where)}</tspan>` : `<tspan class="is-where" x="0" dy="6.2" font-size="4.6">${esc(where)}</tspan>`) : ''}`;
    out.push(`<g data-role="${g.role}"><path class="arch-group" d="${k.planOutline(g.plan, 0, L.P, 6)}"/><text class="arch-group-name" transform="${k.topMatrix([g.plan.x + g.plan.w - (one ? 5 : 10), g.plan.y + g.plan.d - 7], 0, L.P, 'y')}" font-size="5.4">${name}</text></g>`);
  }
  return out.join('');
}

// The links and the blocks, drawn again whenever what's pointed at or picked changes. focus: the part pointed at or
// picked; picked: the part whose card is open; hoverLink: the link pointed at.
export function partsSvg(L: Layout, map: ArchMap, focus: string | null, picked: string | null, hoverLink: number | null): string {
  const out: string[] = [];
  const joined = picked ? new Set([picked, ...map.links.filter((l) => l.from === picked || l.to === picked).flatMap((l) => [l.from, l.to])]) : null;
  const mine = (l: { from: string; to: string }) => !picked || l.from === picked || l.to === picked;
  const anyFocus = hoverLink !== null || !!focus;
  map.links.forEach((l, i) => {
    const a = L.byId.get(l.from), b = L.byId.get(l.to);
    if (!a || !b) return;
    const near = hoverLink !== null ? hoverLink === i : !!focus && (l.from === focus || l.to === focus);
    const on = near && mine(l), dim = anyFocus && !on, d = rounded(wireOf(a, b, i).map((p) => L.at(p)), 5);
    const usedBy = !!focus && l.to === focus;
    out.push(`<g class="arch-link${dim ? ' is-dim' : ''}">${mine(l) ? `<path class="arch-hit" data-link="${i}" d="${d}"/>` : ''}${k.lineSvg(d, { tone: on ? 'lit' : 'mid', dotted: usedBy })}</g>`);
  });
  const order = [...L.boxes].sort((a, b) => k.depthOf([a.cx, a.cy, 0], L.P) - k.depthOf([b.cx, b.cy, 0], L.P));
  for (const b of order) {
    const hot = focus === b.id || picked === b.id, paths = k.slabOf(b.plan, 0, b.h, L.P, 4);
    const hatch = paths.shades.map((d, i) => (d && i < 2 ? `<path class="arch-hatch" d="${d}"/>` : '')).join('');
    const crease = paths.crease ? `<path class="iso-line iso-crease" data-tone="mid" d="${paths.crease}"/>` : '';
    const lit = hot ? k.lineSvg(paths.outline, { tone: 'lit' }) : '';
    out.push(`<g data-role="${b.role}" data-part="${esc(b.id)}" class="arch-part${joined && !joined.has(b.id) ? ' is-dim' : ''}"><g class="iso-solid"><path class="iso-fill" d="${paths.fill}"/>${hatch}${crease}<path class="iso-line iso-edge" data-tone="${hot ? 'hi' : 'mid'}" d="${paths.outline}"/>${lit}</g></g>`);
  }
  return out.join('');
}
