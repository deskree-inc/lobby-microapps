// The architecture map's page: the person's projects on the left, in a panel that folds away, filtered by the agent
// that worked in them; the picked project's map beside it, full width once the panel is folded. A map is built by the
// person's agent, on their click, and kept until they rebuild it.
import { count, packageCard, partCard, projectCard, type Acts } from './card';
import { floorSvg, halfwayOf, layoutOf, marksOf, MARKS, midOf, partsSvg, SHAPES, type Layout, type Mark, type Shape } from './draw';
import { el, icon, spinner } from './icons';
import { depsData, depsPrompt, judge, keptDepsOf, keptForRead, movedOf, DEV, packagesOf, PKG, promptFor, readAnswer, readDeps, savedOf, stepOf, STEPS, type ArchMap, type KeptDeps, type Saved } from './read';
import { createView, type View } from './view';

type Harness = Project['harnesses'][number];
type Filter = 'all' | Harness;
const HARNESS_NAME: Record<Harness, string> = { 'claude-code': 'Claude Code', codex: 'Codex', cursor: 'Cursor' };
const FILTER_NAME = (f: Filter) => (f === 'all' ? 'All agents' : HARNESS_NAME[f]);
const HARNESSES = Object.keys(HARNESS_NAME) as Harness[];
const lobby = window.lobby;

// ---- what is kept: the panel's state, and each project's map under a key of its own, with a short list of the
// maps for the widget
// (collapsed: the projects panel is folded; hidden and wide: the panel at the right is put away, and how wide it is)
interface Ui { filter: Filter; selected: string | null; collapsed: boolean; brief: boolean; hidden: boolean; wide: number }
const WIDE = { least: 260, most: 560, first: 320 };
interface IndexEntry { v: 2; project: string; name: string; at: number; parts: number }
const hashOf = (project: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < project.length; i++) h = Math.imul(h ^ project.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
};
const keyOf = (project: string) => `map:${hashOf(project)}`;
const depsKeyOf = (project: string) => `deps:${hashOf(project)}`;
const uiOf = (raw: unknown): Ui => {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    filter: o.filter === 'all' || HARNESSES.includes(o.filter as Harness) ? (o.filter as Filter) : 'all',
    selected: typeof o.selected === 'string' ? o.selected : null,
    collapsed: o.collapsed === true,
    brief: o.brief === true,
    hidden: o.hidden === true,
    wide: typeof o.wide === 'number' && o.wide >= WIDE.least && o.wide <= WIDE.most ? Math.round(o.wide) : WIDE.first,
  };
};
const indexOf = (raw: unknown): IndexEntry[] => (Array.isArray(raw) ? raw.filter((x): x is IndexEntry => !!x && typeof x === 'object' && x.v === 2 && typeof x.project === 'string' && typeof x.at === 'number') : []);

// ---- the page's parts
const $ = <T extends Element>(sel: string) => document.querySelector(sel) as T;
const app = $<HTMLElement>('.app'), side = $<HTMLElement>('.side'), list = $<HTMLElement>('.list'), seg = $<HTMLElement>('.filter');
const find = $<HTMLLabelElement>('.find'), search = find.querySelector('input')!;
find.prepend(icon('search', 14));
search.addEventListener('input', () => drawList());
// Escape clears what was typed; the agent menu's Escape handler closes that menu.
search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; drawList(); } });
const stage = $<HTMLElement>('.stage'), svg = $<SVGSVGElement>('.arch-svg'), floor = $<SVGGElement>('.floor'), partsG = $<SVGGElement>('.parts');
const tags = $<HTMLElement>('.tags'), card = $<HTMLElement>('.card'), empty = $<HTMLElement>('.empty'), head = $<HTMLElement>('.head');
const acts = $<HTMLElement>('.acts'), hint = $<HTMLElement>('.hint');
$<HTMLElement>('.fold').append(icon('panel'));
$<HTMLElement>('.unfold').append(icon('panel'));

let ui: Ui = uiOf(null);
let projects: Project[] = [];
let index: IndexEntry[] = [];
const saved = new Map<string, Saved | null>();         // a project's map, null when it has none; absent: not read yet
// (what a project depends on, read apart from its map, the first time that map is asked for: null when not read
// yet; absent: not looked for yet)
const deps = new Map<string, KeptDeps | null>();
// The read on its way, one at a time: of a project's map, or of what it depends on.
// (said: the number of the agent's message the text last came from; stop: Cancel was pressed before the task had
// an id to cancel by)
interface Run { project: string; what: 'map' | 'deps'; taskId?: string; at: number; text: string; said?: number; stop?: boolean }
let building: Run | null = null;
// What went wrong for a project, shown on its screen. (wait: the read was refused while another ran, said until
// that one ends)
const problem = new Map<string, { text: string; allow: boolean; wait?: boolean }>();
// The shape the map is drawn in: the system, until another is picked from the menu over the map. It is not kept:
// the page always opens on the system.
// (flowId: the flow drawn, while the shape is a flow)
let shape: Shape = 'system', flowId: string | null = null;
// What the map counts on its blocks, if anything: picked from the menu beside Maps, and not kept either.
let show: Mark | null = null;
const MARK_NAME: Record<Mark, string> = { decisions: 'Decisions', weak: 'Weak spots', rules: 'Rules' };
// (the menu over the map that is open)
let menuOpen: 'maps' | 'show' | null = null;
const SHAPE_NAME: Record<Shape, [string, string]> = { system: ['System', 'How it runs'], folders: ['Folders', 'Where the code is'], deps: ['Dependencies', 'What it leans on'], flow: ['Flow', 'Step by step'] };
const depsOn = () => deps.get(ui.selected ?? '') ?? null;
const shapeKey = () => (shape === 'flow' ? `flow:${flowId}` : shape === 'deps' ? `deps:${depsOn()?.at}` : shape);
// (readFor: the read on the stage, as "project@when"; shownFor: that read in the shape it is drawn in)
let layout: Layout | null = null, readFor: string | null = null, shownFor: string | null = null;
let hover: string | null = null, hoverLink: number | null = null, picked: string | null = null;
// The row open in the panel, as "flow:id", "decision:id", "weak:id" or "rule:id": with no part picked it lights its
// place on the map.
let open: string | null = null;
// The panel's lists that are open: none, until the person opens one. It starts over
// each time the panel turns to another project or part.
let lists = new Set<string>(), listsFor = '';
// While the map moves under the pointer, what slides under it is not pointed at, and nothing fades. (A fade on one
// part of the drawing, while the whole drawing is drawn again each frame, leaves frames with the blocks, the names
// and the bar over the map missing.) When it comes to rest, what the pointer is on is pointed at again.
let moving = 0, pointer: { x: number; y: number } | null = null;
function onMove() {
  if (!moving) stage.classList.add('is-moving');
  clearTimeout(moving);
  moving = window.setTimeout(() => {
    moving = 0;
    stage.classList.remove('is-moving');
    if (pointer) point(document.elementFromPoint(pointer.x, pointer.y));
  }, 140);
}
// (a Lobby from before onTrackpad has none: the view then takes a pause in the steps for the fingers lifting)
const view: View = createView(stage, svg, tags, onMove, typeof lobby.onTrackpad === 'function' ? (cb) => lobby.onTrackpad(cb) : undefined);

const saveUi = () => void lobby.state.set('ui', { ...ui }).catch(() => undefined);
const current = () => projects.find((p) => p.id === ui.selected) ?? null;
const folderOf = (p: Project) => (p.places.find((x) => !x.worktree) ?? p.places[0])?.folder ?? p.id;
// A home folder shows as ~, as a shell would.
const shortPath = (f: string) => f.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, '~');
const ago = (at: number) => {
  const m = Math.max(0, Math.round((Date.now() - at) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

// (a storage read that fails is not kept as "none": it is tried again the next time the project is drawn)
const FAILED = Symbol('failed');
const stored = (key: string) => lobby.state.get(key).catch((): typeof FAILED => FAILED);
async function mapFor(p: Project): Promise<Saved | null> {
  if (!saved.has(p.id)) {
    const raw = await stored(keyOf(p.id));
    if (raw === FAILED) return null;
    const got = savedOf(raw);
    if (!saved.has(p.id)) saved.set(p.id, got && got.project === p.id ? got : null);
  }
  const s = saved.get(p.id) ?? null;
  if (s && !deps.has(p.id)) {
    const raw = await stored(depsKeyOf(p.id));
    const got = raw === FAILED ? undefined : keptDepsOf(raw);
    // (kept for the map before this one: as if not read)
    if (raw !== FAILED && !deps.has(p.id)) deps.set(p.id, got && got.project === p.id && got.map === s.at ? got : null);
  }
  return s;
}
// The map on the stage: the picked project's.
const onStage = (): Saved | null => { const p = current(); return (p && saved.get(p.id)) || null; };

// ---- menus: a button that opens a list below it, as Lobby's settings pickers do. Arrows, Home and End move along
// it; a click elsewhere, Escape or the focus leaving it puts it away.
type MenuItem = { name: string; says?: string; on: boolean; go: () => void } | 'line';
function menuEl(label: string, items: MenuItem[], close: () => void): HTMLElement {
  const menu = el('div', 'c-menu');
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', label);
  for (const it of items) {
    if (it === 'line') { menu.append(el('hr')); continue; }
    const mi = el('button', `mi${it.on ? ' on' : ''}`), name = el('span', 'name', it.name);
    mi.type = 'button';
    mi.tabIndex = -1;   // (one Tab stop: the arrows move along it)
    mi.setAttribute('role', 'menuitemradio');
    mi.setAttribute('aria-checked', String(it.on));
    name.title = it.name;   // (a long one is cut short)
    mi.append(name, ...(it.says !== undefined ? [el('span', 'k', it.says)] : []), it.on ? icon('tick', 14) : el('span', 'tick-space'));
    mi.addEventListener('click', it.go);
    menu.append(mi);
  }
  menu.addEventListener('click', (e) => e.stopPropagation());
  menu.addEventListener('keydown', (e) => {
    const all = [...menu.querySelectorAll<HTMLElement>('.mi')], at = all.indexOf(document.activeElement as HTMLElement);
    const to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all[(to + all.length) % all.length]?.focus();
  });
  // (Tab out of it, or a click on something that takes the focus: the button that opened it is left alone, as its
  // own click toggles it)
  menu.addEventListener('focusout', (e) => { if (!menu.parentElement?.contains(e.relatedTarget as Node | null)) close(); });
  return menu;
}

// ---- the projects panel
// The agent filter: a menu under a button.
let filterOpen = false;
function drawFilter() {
  const present = HARNESSES.filter((h) => projects.some((p) => p.harnesses.includes(h)));
  seg.replaceChildren();
  seg.hidden = present.length === 0;
  const b = el('button', `c-selector outline full${filterOpen ? ' on' : ''}`);
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-expanded', String(filterOpen));
  b.setAttribute('aria-label', `Agent: ${FILTER_NAME(ui.filter)}`);
  const chev = icon('chevron', 14);
  chev.classList.add('chev');
  b.append(el('span', '', FILTER_NAME(ui.filter)), chev);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    filterOpen = !filterOpen;
    drawFilter();
    if (filterOpen) seg.querySelector<HTMLElement>('.mi.on')?.focus();
  });
  seg.append(b);
  if (!filterOpen) return;
  seg.append(menuEl('Agent', (['all', ...present] as Filter[]).map((f) => ({ name: FILTER_NAME(f), on: f === ui.filter, go: () => { ui.filter = f; saveUi(); closeFilter(); drawList(); } })), () => closeFilter()));
}
// (true when it was open)
function closeFilter(): boolean {
  if (!filterOpen) return false;
  filterOpen = false;
  const within = seg.contains(document.activeElement);   // (a click elsewhere keeps the focus it took)
  drawFilter();
  if (within) seg.querySelector<HTMLElement>('.c-selector')?.focus();
  return true;
}
document.addEventListener('click', () => closeFilter());
// (an Escape that puts a menu away does nothing else: the map's own Escape skips it)
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && closeFilter()) e.preventDefault(); });

function drawList() {
  const q = search.value.trim().toLowerCase();
  const byAgent = projects.filter((p) => ui.filter === 'all' || p.harnesses.includes(ui.filter));
  const shown = q ? byAgent.filter((p) => p.name.toLowerCase().includes(q)) : byAgent;
  find.hidden = projects.length === 0;
  // (the rows are drawn anew: the one that had the focus gives it to the one in its place)
  const held = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
  list.replaceChildren();
  if (!shown.length) {
    list.append(el('p', 'none', q && byAgent.length ? `No projects match “${search.value.trim()}”.`
      : projects.length ? `No projects ${HARNESS_NAME[ui.filter as Harness]} worked in.` : 'No projects yet.'));
  }
  for (const p of shown) {
    const row = el('button', `c-row${p.id === ui.selected ? ' on' : ''}`);
    row.type = 'button';
    row.dataset.id = p.id;
    if (p.id === ui.selected) row.setAttribute('aria-current', 'true');
    row.title = folderOf(p);
    row.append(el('span', 'grow', p.name));
    if (building?.project === p.id) row.append(spinner());
    else {
      const kept = index.find((x) => x.project === p.id);
      if (kept) row.append(el('span', 'trail', count(kept.parts, 'part')));
    }
    row.addEventListener('click', () => select(p.id));
    list.append(row);
  }
  if (held) list.querySelector<HTMLElement>(`[data-id="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
}

async function select(id: string) {
  if (ui.selected === id) return;
  ui.selected = id;
  picked = null;
  open = null;
  menuOpen = null;
  if (shape === 'flow' || shape === 'deps') shape = 'system';   // (a flow is one project's, and what another depends on may not be read yet)
  saveUi();
  drawList();
  await drawMain();
}

// The two panels, folded or shown and as wide as kept. (A panel out of sight is out of the Tab order too.)
function applyUi() {
  app.classList.toggle('is-folded', ui.collapsed);
  app.classList.toggle('is-bare', ui.hidden);
  side.inert = ui.collapsed;
  card.inert = ui.hidden;
  app.style.setProperty('--card-w', `${ui.wide}px`);
}
// (the button pressed goes out of sight: the one that undoes it takes the focus)
function fold(collapsed: boolean) {
  ui.collapsed = collapsed;
  applyUi();
  saveUi();
  $<HTMLElement>(collapsed ? '.unfold' : '.fold').focus({ preventScroll: true });
}
$<HTMLElement>('.fold').addEventListener('click', () => fold(true));
$<HTMLElement>('.unfold').addEventListener('click', () => fold(false));

// The panel at the right: put away and brought back, and as wide as its left edge is dragged.
const grip = $<HTMLElement>('.grip');
function hidePanel(hidden: boolean) {
  ui.hidden = hidden;
  if (!hidden && lists.size) { lists = new Set(); redraw(); }   // (brought back, it opens with every list folded)
  applyUi();
  saveUi();
  (hidden ? acts.querySelector<HTMLElement>('.show') : card.querySelector<HTMLElement>('.hide'))?.focus({ preventScroll: true });
}
function widen(px: number) {
  ui.wide = Math.round(Math.max(WIDE.least, Math.min(WIDE.most, app.clientWidth - 360, px)));
  app.style.setProperty('--card-w', `${ui.wide}px`);
  grip.setAttribute('aria-valuenow', String(ui.wide));
}
grip.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  grip.setPointerCapture(e.pointerId);
  app.classList.add('is-sizing');
  const move = (m: PointerEvent) => widen(app.getBoundingClientRect().right - m.clientX);
  const up = () => {
    grip.removeEventListener('pointermove', move);
    app.classList.remove('is-sizing');
    saveUi();
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('lostpointercapture', up, { once: true });   // (lifting and a cancelled press both end in it)
});
grip.addEventListener('dblclick', () => { widen(WIDE.first); saveUi(); });
// (and from the keyboard: the arrows move its edge, Home puts it back)
grip.addEventListener('keydown', (e) => {
  const to = ({ ArrowLeft: ui.wide + 20, ArrowRight: ui.wide - 20, Home: WIDE.first } as Record<string, number>)[e.key];
  if (to === undefined) return;
  e.preventDefault();
  widen(to);
  saveUi();
});

// ---- the main area: the map, or what stands in for it
function button(text: string, cls: string, onClick: () => void) {
  const b = el('button', `c-btn ${cls}`, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function showEmpty(parts: (HTMLElement | string)[]) {
  empty.replaceChildren(...parts.map((x) => (typeof x === 'string' ? el('p', '', x) : x)));
  empty.hidden = false;
}

async function drawMain() {
  const p = current();
  head.replaceChildren();
  acts.replaceChildren();
  empty.hidden = true;
  if (!p) { clearMap(); showEmpty(projects.length ? [el('h2', '', 'Pick a project'), 'Its map shows here.'] : noProjects()); return; }
  // The name, with a chevron that folds the folder away. (With a map, only the name shows: page.css.)
  const title = el('div', 'title'), about = el('div', 'about');
  const chev = el('button', 'c-ibtn chev');
  chev.type = 'button';
  const says = () => { chev.setAttribute('aria-expanded', String(!ui.brief)); chev.setAttribute('aria-label', ui.brief ? 'Show details' : 'Hide details'); };
  says();
  chev.append(icon('chevron', 14));
  chev.addEventListener('click', () => {
    ui.brief = !ui.brief;
    saveUi();
    head.classList.toggle('is-brief', ui.brief);
    says();
  });
  title.append(el('b', '', p.name), chev);
  const layer = el('span', 'layer');   // (the shape the map is in, when it is not the system: drawActs)
  layer.hidden = true;
  title.append(layer);
  const where = el('div', 'where');
  where.title = folderOf(p);
  where.append(icon('folder', 14), el('span', '', shortPath(folderOf(p))));
  about.append(where);
  head.classList.toggle('is-brief', ui.brief);
  head.append(title, about);
  const s = await mapFor(p);
  if (current() !== p) return;
  const trouble = problem.get(p.id);
  if (building?.project === p.id) {
    clearMap();
    const row = el('div', 'reading'), step = el('p', 'step'), stop = button('Cancel', '', cancel);
    const [doing, under] = readingText();
    row.append(spinner(), el('span', 'tick', doing));
    step.textContent = under;
    step.setAttribute('role', 'status');   // (the step is said as it changes; the seconds beside it are not)
    showEmpty([row, step, stop]);
    // (the button that started it is gone: Cancel takes the focus it had)
    if (document.activeElement === document.body) stop.focus({ preventScroll: true });
    return;
  }
  if (!s) {
    clearMap();
    const parts: (HTMLElement | string)[] = [el('h2', '', 'No map yet'), 'Build it now? It uses your default agent and only reads the project.'];
    if (trouble) parts.push(troubleEl(trouble.text));
    parts.push(trouble?.allow ? button('Allow', 'primary', () => allow(p)) : button('Build map', 'primary', () => build(p)));
    showEmpty(parts);
    return;
  }
  drawActs();
  drawMap(p, s);
}

// Over the map's top right: the shapes the map can be drawn in and what it can count on its blocks, each in a menu
// under its button, and, while the panel is put away, the button that brings it back. (Rebuild is in the panel.)
// Beside the project's name, the shape the map is in when it is not the system, and what it counts.
function menuOf(key: 'maps' | 'show', glyph: 'layers' | 'eye', title: string, label: string, lit: boolean, items: MenuItem[]): HTMLElement {
  const isOpen = menuOpen === key, wrap = el('div', 'layers'), b = el('button', `c-ibtn${isOpen || lit ? ' is-hover' : ''}`);
  b.type = 'button';
  b.title = title;
  b.dataset.menu = key;
  b.setAttribute('aria-label', label);
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-expanded', String(isOpen));
  b.append(icon(glyph, 16));
  b.addEventListener('click', (e) => { e.stopPropagation(); menuOpen = isOpen ? null : key; drawActs(); if (menuOpen) acts.querySelector<HTMLElement>('.mi.on')?.focus(); });
  wrap.append(b);
  if (isOpen) wrap.append(menuEl(title, items, () => closeMenu()));
  return wrap;
}
// The shape to draw: the one picked, unless what it needs is gone. (A flow the read no longer has, after a rebuild,
// and what it depends on, not read and with no read on its way: back to the system.)
function shapeNow(p: Project | null, s: Saved | null) {
  if (shape === 'flow' && s && !s.map.flows.some((f) => f.id === flowId)) shape = 'system';
  if (shape === 'deps' && !(p && deps.get(p.id)) && building?.project !== p?.id) shape = 'system';
}
function drawActs() {
  const p = current(), s = onStage(), there = !!p && !!s && building?.project !== p.id;
  shapeNow(p, s);
  const flow = s && shape === 'flow' ? s.map.flows.find((f) => f.id === flowId) : undefined, leans = depsOn();
  const layer = head.querySelector<HTMLElement>('.layer');
  if (layer) {
    layer.textContent = [shape === 'system' ? '' : flow ? `Flow · ${flow.name}` : SHAPE_NAME[shape][0], show ? MARK_NAME[show] : ''].filter(Boolean).join(' · ');
    layer.title = layer.textContent;   // (a long flow's name is cut short)
    layer.hidden = !there || !layer.textContent;
  }
  if (!there || !s) { acts.replaceChildren(); return; }
  // The whole project two ways, then each of its flows.
  const maps = menuOf('maps', 'layers', 'Maps', `Map: ${flow ? flow.name : SHAPE_NAME[shape][0]}`, false, [
    // (what it depends on is read the first time it is picked: the menu says so until it has been)
    ...SHAPES.filter((sh) => sh !== 'flow').map((sh): MenuItem => ({ name: SHAPE_NAME[sh][0], says: sh === 'deps' && !leans ? 'Reads the project' : SHAPE_NAME[sh][1], on: sh === shape, go: () => showShape(sh) })),
    ...(s.map.flows.length ? ['line' as const] : []),
    ...s.map.flows.map((f): MenuItem => ({ name: f.name, says: SHAPE_NAME.flow[0], on: f === flow, go: () => showShape('flow', f.id) })),
  ]);
  // Nothing, or one of the three, each with how many the read found.
  const counts = menuOf('show', 'eye', 'Show on the map', `Show on the map: ${show ? MARK_NAME[show] : 'nothing'}`, !!show, [
    { name: 'Nothing', says: '', on: !show, go: () => showMarks(null) },
    'line',
    ...MARKS.map((m): MenuItem => ({ name: MARK_NAME[m], says: String(s.map[m].length), on: m === show, go: () => showMarks(m) })),
  ]);
  const panel = el('button', 'c-ibtn show');
  panel.type = 'button';
  panel.title = 'Show panel';
  panel.setAttribute('aria-label', 'Show panel');
  panel.append(icon('panel', 16));
  panel.addEventListener('click', () => hidePanel(false));
  acts.replaceChildren(counts, maps, panel);   // (not append: two of these draws can overlap)
}
// (true when one was open)
function closeMenu(focus = false): boolean {
  const was = menuOpen;
  if (!was) return false;
  menuOpen = null;
  drawActs();
  if (focus) acts.querySelector<HTMLElement>(`[data-menu="${was}"]`)?.focus();
  return true;
}
document.addEventListener('click', () => closeMenu());
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && closeMenu(acts.contains(document.activeElement))) e.preventDefault(); });

// What the map counts on its blocks, or nothing. Its list opens in the panel, the project's or a part's.
function showMarks(to: Mark | null) {
  menuOpen = null;
  show = to;
  if (to) lists = new Set([...lists, to]);
  drawActs();
  acts.querySelector<HTMLElement>('[data-menu="show"]')?.focus();
  redraw();
}

// The map in another shape. What is picked and open stays so: a part picked on the system is lit among the folders.
// A flow opens its own row in the panel, where its steps are listed, with no part picked.
function showShape(to: Shape, flow?: string) {
  const p = current(), s = onStage();
  menuOpen = null;
  shape = to;
  if (to === 'flow' && flow) {
    flowId = flow;
    picked = null;
    open = `flow:${flow}`;
    listsFor = `${readFor}|`;
    lists = new Set([...lists, 'flows']);
  }
  if (to !== 'deps' && picked?.startsWith(PKG)) picked = null;   // (a package is on one map only)
  if (to === 'deps' && p && s && !deps.get(p.id)) { void readLeans(p, s); return; }
  drawActs();
  acts.querySelector<HTMLElement>('[data-menu="maps"]')?.focus();
  if (p && s) drawMap(p, s);
}

// What a build says while it runs: the step of the read the agent is on and for how long it has read, and under it
// how far along that is. The agent says which step it starts (read.ts); until it has, it is reading the project.
const readingText = (): [string, string] => {
  const secs = building ? Math.round((Date.now() - building.at) / 1000) : 0;
  if (building?.what === 'deps') return [`Reading what it depends on… ${secs}s`, 'One short read: its manifests, and who imports what.'];
  const { step, writing } = stepOf(building?.text ?? '');
  const doing = writing ? 'Writing the map' : step ? STEPS[step - 1]! : 'Reading the project';
  return [`${doing}… ${secs}s`, writing ? 'Almost done.' : step ? `Step ${step} of ${STEPS.length} · this usually takes a few minutes.` : 'This usually takes a few minutes.'];
};
// (once a second while a read runs, and not at all after)
let ticking = 0;
function tickReading() {
  if (ticking) return;
  ticking = window.setInterval(() => {
    if (!building) { clearInterval(ticking); ticking = 0; return; }
    const tick = document.querySelector('.reading .tick'), under = document.querySelector('.empty .step'), p = current();
    if (!tick || !p || building.project !== p.id) return;
    const [doing, says] = readingText();
    tick.textContent = doing;
    if (under && under.textContent !== says) under.textContent = says;
  }, 1000);
}

// What went wrong, as an alert: said when it is new, not each time the screen is drawn again.
let alerted = '';
function troubleEl(text: string): HTMLElement {
  const t = el('p', 'trouble', text);
  if (text !== alerted) { alerted = text; t.setAttribute('role', 'alert'); }
  return t;
}

function noProjects(): (HTMLElement | string)[] {
  return [
    el('h2', '', 'See your projects'),
    'Allow access to list the projects your agents worked in.',
    button('Allow', 'primary', () => void allow(null)),
  ];
}

async function allow(p: Project | null) {
  const ok = await lobby.permissions.request(['agent-read', 'agent-projects']);
  if (!ok) return;
  if (p) problem.delete(p.id);
  await loadProjects();
}

function clearMap() {
  layout = null;
  readFor = null;
  shownFor = null;
  marksFor = '';
  svg.removeAttribute('aria-label');
  floor.replaceChildren();
  partsG.replaceChildren();
  tags.replaceChildren();
  tagOf.length = 0;
  card.hidden = true;
  app.classList.remove('has-card');
  cardFor = null;
  framedFor = null;
  hint.hidden = true;
}

function drawMap(p: Project, s: Saved) {
  hint.hidden = false;
  readFor = `${p.id}@${s.at}`;
  const fresh = shownFor !== `${readFor}@${shapeKey()}`;
  if (fresh) {
    layout = layoutOf(s.map, shape, flowId, depsOn());
    shownFor = `${readFor}@${shapeKey()}`;
    floor.innerHTML = floorSvg(layout, 1600);
    partsG.innerHTML = partsSvg(layout);
    tagOf.length = 0;
    tags.replaceChildren();
    for (const b of layout.boxes) {
      const t = el('span', b.under ? 'is-two' : '', b.label), [x, y] = layout.at([b.cx, b.cy, b.h]);
      if (b.under) t.append(el('em', '', b.under));
      t.style.setProperty('--x', String(x));
      t.style.setProperty('--y', String(y));
      tagOf.push([b.id, b.key, t]);
      tags.append(t);
    }
    // A flow's words: what starts it, and each step's number and what happens in it.
    for (const n of layout.flow?.notes ?? []) {
      const t = el('span', 'is-note');
      if (n.n) t.append(el('i', '', String(n.n)));
      t.append(document.createTextNode(n.text));
      t.style.setProperty('--x', String(n.at[0]));
      t.style.setProperty('--y', String(n.at[1]));
      tags.append(t);
    }
    linkTag.className = 'is-link';
    tags.append(linkTag);
    stepsFor = null;
    svg.setAttribute('aria-label', shape === 'deps' ? `What ${p.name} depends on: ${count(layout.boxes.filter((b) => b.id.startsWith(PKG) && b.id !== DEV).length, 'package')} and ${count(layout.boxes.filter((b) => b.kind === 'outside').length, 'outside service')}, with the parts that use them.` : layout.flow ? `${s.map.flows.find((f) => f.id === flowId)?.name ?? 'A flow'}: ${count(layout.flow.notes.filter((n) => n.n).length, 'step')} through ${count(layout.boxes.length, 'part')}.` : layout.wired ? `${s.map.summary} ${count(s.map.parts.length, 'part')}, ${count(s.map.links.length, 'link')}.` : `${s.map.summary} ${count(layout.boxes.length, 'folder')} of ${count(new Set(layout.boxes.map((b) => b.id)).size, 'part')}.`);
    hover = null; hoverLink = null;
    if (picked && !layout.byId.has(picked) && !s.map.parts.some((x) => x.id === picked)) picked = null;
    if (open && !lightOf(s.map, open)) open = null;
    // The pan and the fit keep to the blocks and links, with a little room round them, not the whole floor.
    const b = partsG.getBBox(), pad = 16;
    view.bound({ x: b.x - pad, y: b.y - pad, w: b.width + pad * 2, h: b.height + pad * 2 });
    view.fit(false);
    framedFor = framedKey(null, null);
  }
  redraw(s);
}

// The view goes in on what a picked part or an open row lights: the part and what it is linked to, a flow's parts, a
// decision's part. With neither, it goes back out to the whole map, unless the person has moved it since.
let framedFor: string | null = null;
const framedKey = (pick: string | null, row: string | null) => `${shownFor}|${pick ?? ''}|${row ?? ''}`;
function frame(parts: Iterable<string> | null) {
  const want = parts ? new Set(parts) : null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of partsG.querySelectorAll<SVGGElement>('.arch-part')) {
    if (!want?.has(g.dataset.part!)) continue;
    const b = g.getBBox();
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
  }
  if (x1 > x0) view.frame({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  else view.unframe();
}

// What an open row lights on the map: a flow's links, each with the numbers of the steps along it, and its parts; a
// decision's or a weak spot's part; a rule's parts. Nothing for a row that is no longer in the map.
interface Light { links: Map<number, number[]>; parts: Set<string>; hot: boolean }
function lightOf(map: ArchMap, key: string): Light | null {
  const at = key.indexOf(':'), what = key.slice(0, at), id = key.slice(at + 1);
  if (what === 'flow') {
    const f = map.flows.find((x) => x.id === id);
    if (!f) return null;
    const links = new Map<number, number[]>(), parts = new Set<string>();
    f.steps.forEach((s, n) => {
      const along = (a: string, b: string) => map.links.findIndex((l) => l.from === a && l.to === b);
      const ahead = along(s.from, s.to), i = ahead >= 0 ? ahead : along(s.to, s.from);
      if (i >= 0) links.set(i, [...(links.get(i) ?? []), n + 1]);
      parts.add(s.from).add(s.to);
    });
    return { links, parts, hot: false };
  }
  const on = what === 'decision' ? map.decisions.find((x) => x.id === id)?.part : what === 'weak' ? map.weak.find((x) => x.id === id)?.part : undefined;
  const parts = what === 'rule' ? map.rules.find((x) => x.id === id)?.parts : on ? [on] : undefined;
  return parts ? { links: new Map(), parts: new Set(parts), hot: true } : null;
}

// The links, blocks, names and panel, as what's pointed at, picked and open stand now: classes switched on what
// drawMap drew, so each change fades (page.css).
// (each block's name, with the id of its part and the block's own key: in folders a part has a name over each of
// its blocks)
const tagOf: [string, string, HTMLElement][] = [];
// What is counted on the blocks, by block, and the drawing and kind it was counted for.
let marks: Map<string, number> | null = null, marksFor = '';
const linkTag = el('span', 'is-link');
let stepsFor: string | null = null, cardFor: string | null = null;
function redraw(s: Saved | null = onStage()) {
  if (!layout || !s) return;
  const L = layout, focus = picked ?? hover, links = L.links;
  const joined = picked ? new Set([picked, ...links.filter((l) => l.from === picked || l.to === picked).flatMap((l) => [l.from, l.to])]) : null;
  const mine = (l: { from: string; to: string }) => !picked || l.from === picked || l.to === picked;
  // (an open row lights the map while no part is picked, and stays lit as the pointer moves over the map: pointing
  // at a block or a link then only adds that one to what is lit)
  const lit = !picked && open ? lightOf(s.map, open) : null;
  const anyFocus = hoverLink !== null || !!focus || !!lit;
  for (const g of partsG.querySelectorAll<SVGGElement>('.arch-link')) {
    const i = Number(g.dataset.link), l = links[i]!;
    const near = lit ? (L.wired && lit.links.has(i)) || hoverLink === i : hoverLink !== null ? hoverLink === i : !!focus && (l.from === focus || l.to === focus), on = near && mine(l);
    g.classList.toggle('is-on', on);
    g.classList.toggle('is-dim', anyFocus && !on);
    g.classList.toggle('is-used', !lit && !!focus && l.to === focus);
    g.classList.toggle('is-off', !mine(l));   // (a link away from the picked part can't be pointed at)
  }
  const kept = joined ?? lit?.parts ?? null;
  // What is counted on the blocks: the number goes on each block's name when the drawing or the kind changes. While
  // nothing is picked or open, a block with none stands back.
  if (marksFor !== `${shownFor}|${show}`) {
    marksFor = `${shownFor}|${show}`;
    marks = show ? marksOf(s.map, show, L.boxes) : null;
    for (const [, key, t] of tagOf) {
      t.querySelector('i.n')?.remove();
      const n = marks?.get(key);
      if (n) t.insertBefore(el('i', 'n', String(n)), t.querySelector('em'));
    }
  }
  const back = (id: string, key: string) => (kept ? !kept.has(id) : !!marks && !marks.has(key));
  for (const g of partsG.querySelectorAll<SVGGElement>('.arch-part')) {
    const id = g.dataset.part!;
    g.classList.toggle('is-hot', id === focus || id === picked || (!!lit?.hot && lit.parts.has(id)));
    g.classList.toggle('is-dim', back(id, g.dataset.key!));
  }
  for (const [id, key, t] of tagOf) {
    t.classList.toggle('is-on', id === picked);
    t.classList.toggle('is-hot', (id === focus && id !== picked) || (!!lit?.hot && lit.parts.has(id)));
    t.classList.toggle('is-dim', back(id, key));
  }
  // An open flow's step numbers, each on the link its step goes along; drawn when the flow changes.
  const stepKey = L.wired && lit?.links.size ? open : null;
  if (stepKey !== stepsFor) {
    stepsFor = stepKey;
    for (const t of tags.querySelectorAll('.is-step')) t.remove();
    for (const [i, ns] of lit?.links ?? []) {
      const l = links[i]!, a = L.byId.get(l.from), b = L.byId.get(l.to);
      if (!a || !b) continue;
      const t = el('span', 'is-step', ns.join(' · ')), [x, y] = halfwayOf(L, a, b, i);
      t.style.setProperty('--x', String(x));
      t.style.setProperty('--y', String(y));
      tags.append(t);
    }
  }
  // The link's label: filled in and placed when a link is pointed at; when none is, it only fades, keeping its words.
  const l = hoverLink !== null ? links[hoverLink] : undefined, a = l && L.byId.get(l.from), b = l && L.byId.get(l.to);
  if (l && a && b) {
    const [x, y] = midOf(L, a, b, hoverLink!);
    linkTag.replaceChildren(el('i', '', `${l.how}${l.at ? '' : ' · a guess'}`), el('b', '', l.what || l.how), el('em', '', `${a.name} → ${b.name}`));
    linkTag.style.setProperty('--x', String(x));
    linkTag.style.setProperty('--y', String(y));
  }
  linkTag.classList.toggle('is-shown', !!(l && a && b));
  // The panel: the picked part's, else the project's. Drawn again only when what it shows changes, not on each hover.
  const part = picked ? s.map.parts.find((x) => x.id === picked) : undefined, leans = depsOn();
  const pkg = picked?.startsWith(PKG) && leans ? packagesOf(leans, s.map).find((x) => x.id === picked) : undefined, lighted = framedKey(picked, open);
  // (a flow drawn step by step is already all in view: its own row open moves nothing)
  if (lighted !== framedFor) { framedFor = lighted; frame(shape === 'flow' && !picked && open === `flow:${flowId}` ? null : joined ?? lit?.parts ?? null); }
  const subject = `${readFor}|${picked ?? ''}`;
  if (subject !== listsFor) { listsFor = subject; lists = new Set([...(show ? [show] : []), ...(pkg ? ['used'] : [])]); }   // (what the map counts is open in the panel, and a package's users)
  const p = current()!, built = `Built ${ago(s.at)}`, trouble = problem.get(p.id)?.text;   // (a map is on the stage: a project is picked)
  const key = `${lighted}|${[...lists].join(',')}|${built}|${trouble ?? ''}`;
  card.hidden = false;
  app.classList.add('has-card');
  if (key === cardFor) return;
  const turned = cardFor?.split('|')[1] !== (picked ?? '');
  cardFor = key;
  const gaps = judge(s.map).problems;
  const acts: Acts = {
    open,
    go: (id) => { picked = id; redraw(); },
    // (while a flow is drawn, opening another flow's row draws that one)
    toggle: (k) => {
      open = open === k ? null : k;
      if (shape !== 'flow' || !open?.startsWith('flow:') || open === `flow:${flowId}`) { redraw(); return; }
      flowId = open.slice(5);
      drawActs();
      drawMap(p, s);
    },
    lists,
    fold: (k) => { lists = new Set(lists); if (!lists.delete(k)) lists.add(k); redraw(); },
    hide: () => hidePanel(true),
    again: () => void build(p, gaps),
    rebuild: () => void build(p),
    trouble: troubleEl,
  };
  const of = { folder: folderOf(p), short: shortPath(folderOf(p)), built, ...(trouble ? { trouble } : {}) };
  // (the panel is drawn anew, so the button just pressed is gone: the one in its place takes the focus it had)
  const held = card.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.k : undefined;
  card.replaceChildren(...(part ? partCard(part, s.map, acts) : pkg ? packageCard(pkg, s.map, acts) : projectCard(of, s.map, acts, gaps, s.moved)));
  const same = held ? card.querySelector<HTMLElement>(`[data-k="${CSS.escape(held)}"]`) : null;
  if (same) same.focus({ preventScroll: true });
  // (the panel turned under the focus, to a part or back: its title, or the first thing in it, takes it)
  else if (document.activeElement === document.body && turned) card.querySelector<HTMLElement>('h3, button')?.focus({ preventScroll: true });
  if (turned) card.scrollTop = 0;
}

// What's pointed at and clicked, on the drawing.
function point(t: Element | null) {
  const part = svg.contains(t) ? t!.closest('.arch-part') as SVGGElement | null : null, hit = svg.contains(t) ? t!.closest('.arch-hit') as SVGPathElement | null : null;
  const h = part?.dataset.part ?? null, l = hit ? Number(hit.dataset.link) : null;
  if (h !== hover || l !== hoverLink) { hover = h; hoverLink = l; redraw(); }
}
svg.addEventListener('pointerover', (e) => { if (!moving) point(e.target as Element); });
stage.addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY }; }, { passive: true });
stage.addEventListener('pointerleave', () => { pointer = null; });
svg.addEventListener('pointerleave', () => { if (hover || hoverLink !== null) { hover = null; hoverLink = null; redraw(); } });
// (the part pressed on, kept from the press: a hover between the press and the release draws the blocks again, and
// the click then lands on the layer above them)
let pressed: string | null = null;
stage.addEventListener('pointerdown', (e) => { pressed = ((e.target as Element).closest('.arch-part') as SVGGElement | null)?.dataset.part ?? null; }, true);
stage.addEventListener('click', (e) => {
  if (view.wasDrag()) return;
  const t = e.target as Element;
  // (a button over the map that its own click drew again is no longer in the page, and is not the floor)
  if (!t.isConnected || t.closest('[data-still]')) return;
  const to = (t.closest('.arch-part') as SVGGElement | null)?.dataset.part ?? pressed;
  // (a click on the bare floor puts away the picked part, or with none picked, the open row's light)
  if (!to && !picked) open = null;
  picked = to;
  pressed = null;
  redraw();
});
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || (!picked && !open)) return;
  if (picked) picked = null; else open = null;
  redraw();
});

// ---- reading: one read-only task on the person's agent, in the project they picked, started by their click, one
// at a time. It is a project's map, or what the project depends on.
// (a read asked for while another runs is refused, saying which, until that one ends)
function busy(p: Project): boolean {
  if (!building) return false;
  problem.set(p.id, { text: `Wait for ${building.project === p.id ? 'this' : projects.find((x) => x.id === building!.project)?.name ?? 'the other'} read to finish.`, allow: false, wait: true });
  return true;
}
async function startRead(p: Project, what: Run['what'], req: Parameters<typeof lobby.agent.run>[0], ended: (text: string, outcome: 'completed' | 'failed' | 'cancelled') => Promise<void>) {
  problem.delete(p.id);
  const run: Run = { project: p.id, what, at: Date.now(), text: '' };
  building = run;
  tickReading();
  const unread = what === 'map' ? 'The agent\'s answer could not be read as a map. Try again.' : 'The agent\'s answer could not be read. Pick Dependencies to try again.';
  const started = await lobby.agent.run(req, (e) => {
    if (e.type === 'text') {
      // (Lobby sends each of the agent's messages in pieces, with nothing between one message and the next: a new
      // message starts a new line, as each "step n" and the answer must)
      if (run.said !== undefined && e.message !== run.said) run.text += '\n';
      run.said = e.message;
      run.text += e.text;
      return;
    }
    if (building === run) building = null;
    for (const [id, t] of problem) if (t.wait) problem.delete(id);
    // (whatever goes wrong reading the answer, the reading screen is left)
    void ended(run.text, e.outcome).catch(() => { problem.set(p.id, { text: unread, allow: false }); drawList(); void drawMain(); });
  }).catch((err: unknown) => ({ ok: false as const, reason: `The read could not start: ${(err as Error).message}` }));
  if (!started.ok) {
    if (building === run) building = null;
    problem.set(p.id, { text: started.reason, allow: /switched off/i.test(started.reason) });
  } else {
    run.taskId = started.taskId;
    if (run.stop) void lobby.agent.cancel(started.taskId).catch(() => undefined);   // (Cancel was pressed while it started)
  }
  drawList();
  await drawMain();
}

async function cancel() {
  if (!building) return;
  if (building.taskId) await lobby.agent.cancel(building.taskId).catch(() => undefined);
  else building.stop = true;
}

// The map.
async function build(p: Project, refused?: string[]) {
  if (building?.project === p.id && building.what === 'map') return;   // (a second click on the button while the first is starting)
  if (busy(p)) { await drawMain(); return; }
  const folder = folderOf(p), before = saved.get(p.id) ?? null;
  await startRead(p, 'map', { prompt: promptFor(folder, { again: !!before, ...(refused?.length ? { refused } : {}) }), ...(before ? { data: keptForRead(before.map) } : {}), project: folder },
    (text, outcome) => finish(p, text, outcome, before));
}

async function finish(p: Project, text: string, outcome: 'completed' | 'failed' | 'cancelled', before: Saved | null) {
  const map = outcome === 'completed' ? readAnswer(text) : undefined;
  if (map) {
    problem.delete(p.id);
    const moved = before ? movedOf(before.map, map) : [];
    const s: Saved = { v: 2, project: p.id, name: p.name, at: Date.now(), map, ...(moved.length ? { moved } : {}) };
    saved.set(p.id, s);
    // (what it depends on was read for the map before this one: it is read again when next asked for)
    if (deps.get(p.id)) { deps.set(p.id, null); void lobby.state.remove(depsKeyOf(p.id)).catch(() => undefined); }
    index = [{ v: 2, project: p.id, name: p.name, at: s.at, parts: map.parts.length }, ...index.filter((x) => x.project !== p.id)];
    try {
      await lobby.state.set(keyOf(p.id), s as unknown as JsonValue);
      await lobby.state.set('index', index as unknown as JsonValue);
    } catch (err) {
      problem.set(p.id, { text: `The map is shown but could not be kept: ${(err as Error).message}`, allow: false });
    }
  } else if (outcome !== 'cancelled') {
    problem.set(p.id, { text: outcome === 'failed' ? 'The agent stopped before it finished. Try again.' : 'The agent\'s answer could not be read as a map. Try again.', allow: false });
  }
  drawList();
  if (current()?.id === p.id) await drawMain();
}

// What a project depends on: a second, shorter read, started by the person's click on that map the first time, and
// kept until the project is read again.
async function readLeans(p: Project, s: Saved) {
  if (busy(p)) { shape = 'system'; await drawMain(); return; }
  const folder = folderOf(p);
  await startRead(p, 'deps', { prompt: depsPrompt(folder), data: depsData(s.map), project: folder }, async (text, outcome) => {
    const got = outcome === 'completed' ? readDeps(text) : undefined;
    if (got) {
      const kept: KeptDeps = { v: 1, project: p.id, map: s.at, at: Date.now(), ...got };
      deps.set(p.id, kept);
      await lobby.state.set(depsKeyOf(p.id), kept as unknown as JsonValue).catch((err: unknown) => { problem.set(p.id, { text: `What it depends on is shown but could not be kept: ${(err as Error).message}`, allow: false }); });
    } else if (outcome !== 'cancelled') {
      problem.set(p.id, { text: outcome === 'failed' ? 'The agent stopped before it finished. Pick Dependencies to try again.' : 'The agent\'s answer could not be read. Pick Dependencies to try again.', allow: false });
    }
    drawList();
    if (current()?.id === p.id) await drawMain();
  });
}

// ---- start
async function loadProjects() {
  projects = await lobby.sessions.projects().catch(() => []);
  drawFilter();
  drawList();
  await drawMain();
}

(async () => {
  ui = uiOf(await lobby.state.get('ui').catch(() => undefined));
  index = indexOf(await lobby.state.get('index').catch(() => undefined));
  applyUi();
  grip.setAttribute('aria-valuenow', String(ui.wide));
  await loadProjects();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !building) void loadProjects(); });
})();
