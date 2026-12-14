// The architecture map's page: the person's projects on the left, in a panel that folds away, filtered by the agent
// that worked in them; the picked project's map beside it, full width once the panel is folded. A map is built by the
// person's agent, on their click, and kept until they rebuild it.
import { count, partCard, projectCard, type Acts } from './card';
import { chatPanel, keptOf, TALKS, WAY, WAY_TEXT, type Kept, type Made, type Talk, type Turn } from './chat';
import { floorSvg, halfwayOf, layoutOf, midOf, partsSvg, type Layout } from './draw';
import { el, icon, spinner } from './icons';
import { chatData, chatPrompt, judge, keptForRead, movedOf, promptFor, readAnswer, readReply, replyWords, savedOf, type About, type ArchMap, type Saved } from './read';
import { createView, type View } from './view';

type Harness = Project['harnesses'][number];
type Filter = 'all' | Harness;
const HARNESS_NAME: Record<Harness, string> = { 'claude-code': 'Claude Code', codex: 'Codex', cursor: 'Cursor' };
const FILTER_NAME = (f: Filter) => (f === 'all' ? 'All agents' : HARNESS_NAME[f]);
const HARNESSES: Harness[] = ['claude-code', 'codex', 'cursor'];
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
const chatKeyOf = (project: string) => `chat:${hashOf(project)}`;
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

let ui: Ui = { filter: 'all', selected: null, collapsed: false, brief: false, hidden: false, wide: WIDE.first };
let projects: Project[] = [];
let index: IndexEntry[] = [];
const saved = new Map<string, Saved | null>();         // a project's map, null when it has none; absent: not read yet
let building: { project: string; taskId?: string; at: number; text: string } | null = null;
// ---- chat: whether it has the panel, and per project its conversations and the maps they made (absent: not read
// yet), the conversation that is open, and the made map on the stage in place of the project's own
let chat = false, chatView: 'talk' | 'list' = 'talk', chatHid = false, chatFor: string | null = null;
const kept = new Map<string, Kept>(), talkOf = new Map<string, string>(), shownOf = new Map<string, string>();
// The question on its way: one at a time.
// (msgs: the reply so far, one entry for each message the agent has written, by the number Lobby gives it; shown:
// how many of their characters, counted across them in order, are let out; ended: how its task ended, once it has;
// stop: Stop was pressed before the task had its id)
interface Asking { project: string; talk: Talk; q: string; about?: About; msgs: { n: number; text: string }[]; shown: number; ended?: 'completed' | 'failed' | 'cancelled'; taskId?: string; stop?: true; at: number }
let asking: Asking | null = null;
const chatTrouble = new Map<string, { text: string; allow: boolean }>();
let layersOpen = false;
const problem = new Map<string, { text: string; allow: boolean }>();
let layout: Layout | null = null, shownFor: string | null = null;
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

async function mapFor(p: Project): Promise<Saved | null> {
  if (!kept.has(p.id)) {
    const k = keptOf(await lobby.state.get(chatKeyOf(p.id)).catch(() => undefined));
    if (!kept.has(p.id)) kept.set(p.id, k);
  }
  if (saved.has(p.id)) return saved.get(p.id) ?? null;
  const got = savedOf(await lobby.state.get(keyOf(p.id)).catch(() => undefined));
  const s = got && got.project === p.id ? got : null;
  saved.set(p.id, s);
  return s;
}
// The map a conversation made that is on the stage, if one is; and what the stage shows: that, or the project's own.
const madeOn = (p: Project | null): Made | null => (p && kept.get(p.id)?.made.find((m) => m.id === shownOf.get(p.id))) || null;
function onStage(): Saved | null {
  const p = current(), m = madeOn(p);
  return !p ? null : m ? { v: 2, project: p.id, name: m.name, at: m.at, map: m.map } : saved.get(p.id) ?? null;
}

// ---- the projects panel
// The agent filter: a button that opens a menu below it, as Lobby's settings pickers do; a click elsewhere or Escape
// puts it away.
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
  const menu = el('div', 'c-menu');
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Agent');
  for (const f of ['all', ...present] as Filter[]) {
    const on = f === ui.filter, mi = el('button', `mi${on ? ' on' : ''}`);
    mi.type = 'button';
    mi.setAttribute('role', 'menuitemradio');
    mi.setAttribute('aria-checked', String(on));
    mi.append(el('span', 'name', FILTER_NAME(f)), on ? icon('tick', 14) : el('span', 'tick-space'));
    mi.addEventListener('click', () => { ui.filter = f; saveUi(); closeFilter(); drawList(); });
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
  seg.append(menu);
}
function closeFilter() {
  if (!filterOpen) return;
  filterOpen = false;
  const within = seg.contains(document.activeElement);   // (a click elsewhere keeps the focus it took)
  drawFilter();
  if (within) seg.querySelector<HTMLElement>('.c-selector')?.focus();
}
document.addEventListener('click', () => closeFilter());
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFilter(); });

function drawList() {
  const q = search.value.trim().toLowerCase();
  const byAgent = projects.filter((p) => ui.filter === 'all' || p.harnesses.includes(ui.filter));
  const shown = q ? byAgent.filter((p) => p.name.toLowerCase().includes(q)) : byAgent;
  find.hidden = projects.length === 0;
  list.replaceChildren();
  if (!shown.length) {
    list.append(el('p', 'none', q && byAgent.length ? `No projects match “${search.value.trim()}”.`
      : projects.length ? `No projects ${HARNESS_NAME[ui.filter as Harness]} worked in.` : 'No projects yet.'));
  }
  for (const p of shown) {
    const row = el('button', `c-row${p.id === ui.selected ? ' on' : ''}`);
    row.type = 'button';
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
}

async function select(id: string) {
  if (ui.selected === id) return;
  ui.selected = id;
  picked = null;
  open = null;
  layersOpen = false;
  saveUi();
  drawList();
  await drawMain();
}

function fold(collapsed: boolean) {
  ui.collapsed = collapsed;
  app.classList.toggle('is-folded', collapsed);
  side.inert = collapsed;   // (slid out of sight, it is out of the Tab order too)
  saveUi();
}
$<HTMLElement>('.fold').addEventListener('click', () => fold(true));
$<HTMLElement>('.unfold').addEventListener('click', () => fold(false));

// The panel at the right: put away and brought back, and as wide as its left edge is dragged.
const grip = $<HTMLElement>('.grip');
function hidePanel(hidden: boolean) {
  ui.hidden = hidden;
  if (!hidden && lists.size) { lists = new Set(); redraw(); }   // (brought back, it opens with every list folded)
  app.classList.toggle('is-bare', hidden);
  card.inert = hidden;
  saveUi();
}
function widen(px: number) {
  ui.wide = Math.round(Math.max(WIDE.least, Math.min(WIDE.most, app.clientWidth - 360, px)));
  app.style.setProperty('--card-w', `${ui.wide}px`);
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
  chev.setAttribute('aria-expanded', String(!ui.brief));
  chev.setAttribute('aria-label', ui.brief ? 'Show details' : 'Hide details');
  chev.append(icon('chevron', 14));
  chev.addEventListener('click', () => {
    ui.brief = !ui.brief;
    saveUi();
    head.classList.toggle('is-brief', ui.brief);
    chev.setAttribute('aria-expanded', String(!ui.brief));
    chev.setAttribute('aria-label', ui.brief ? 'Show details' : 'Hide details');
  });
  title.append(el('b', '', p.name), chev);
  const layer = el('span', 'layer');   // (the name of a made map, while one is on the stage: drawActs)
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
    clearMap(s);
    const row = el('div', 'reading');
    row.append(spinner(), el('span', 'tick', readingText()));
    showEmpty([row, 'This usually takes a few minutes.', button('Cancel', '', cancel)]);
    return;
  }
  if (!s) {
    clearMap();
    const parts: (HTMLElement | string)[] = [el('h2', '', 'No map yet'), 'Build it now? It uses your default agent and only reads the project.'];
    if (trouble) { const t = el('p', 'trouble', trouble.text); t.setAttribute('role', 'alert'); parts.push(t); }
    parts.push(trouble?.allow ? button('Allow', 'primary', () => allow(p)) : button('Build map', 'primary', () => build(p)));
    showEmpty(parts);
    return;
  }
  drawActs();
  drawMap(p, onStage() ?? s);
}

// Over the map's top right: the maps this project has (its own, and those its conversations made), the chat, and,
// while the panel is put away, the button that brings it back. (Rebuild is in the panel.)
function drawActs() {
  const p = current(), made = p ? kept.get(p.id)?.made ?? [] : [], on = madeOn(p), s = p ? saved.get(p.id) : null;
  const layer = head.querySelector<HTMLElement>('.layer');
  if (layer) { layer.textContent = on?.name ?? ''; layer.hidden = !on; }
  if (!p || !s || building?.project === p.id) { acts.replaceChildren(); return; }
  const out: HTMLElement[] = [];
  if (made.length) {
    const wrap = el('div', 'layers'), b = el('button', `c-ibtn${layersOpen ? ' is-hover' : ''}`);
    b.type = 'button';
    b.title = 'Maps';
    b.setAttribute('aria-label', 'Maps');
    b.setAttribute('aria-haspopup', 'menu');
    b.setAttribute('aria-expanded', String(layersOpen));
    b.append(icon('layers', 16));
    b.addEventListener('click', (e) => { e.stopPropagation(); layersOpen = !layersOpen; drawActs(); if (layersOpen) acts.querySelector<HTMLElement>('.mi.on')?.focus(); });
    wrap.append(b);
    if (layersOpen) {
      const menu = el('div', 'c-menu');
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', 'Maps');
      const item = (name: string, when: string, id: string | null) => {
        const sel = (on?.id ?? null) === id, mi = el('button', `mi${sel ? ' on' : ''}`);
        mi.type = 'button';
        mi.setAttribute('role', 'menuitemradio');
        mi.setAttribute('aria-checked', String(sel));
        mi.append(el('span', 'name', name), el('span', 'k', when), sel ? icon('tick', 14) : el('span', 'tick-space'));
        mi.addEventListener('click', () => { layersOpen = false; showMade(id); });
        menu.append(mi);
      };
      item('Project map', ago(s.at), null);
      menu.append(el('hr'));
      for (const m of made) item(m.name, ago(m.at), m.id);
      menu.addEventListener('click', (e) => e.stopPropagation());
      menu.addEventListener('keydown', (e) => {
        const all = [...menu.querySelectorAll<HTMLElement>('.mi')], at = all.indexOf(document.activeElement as HTMLElement);
        const to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[e.key];
        if (to === undefined) return;
        e.preventDefault();
        all[(to + all.length) % all.length]?.focus();
      });
      wrap.append(menu);
    }
    out.push(wrap);
  }
  const talk = el('button', `c-ibtn${chat ? ' is-hover' : ''}`);
  talk.type = 'button';
  talk.title = chat ? 'Close chat' : 'Chat';
  talk.setAttribute('aria-label', 'Chat');
  talk.setAttribute('aria-pressed', String(chat));
  talk.append(icon('chat', 16));
  talk.addEventListener('click', () => setChat(!chat));
  const show = el('button', 'c-ibtn show');
  show.type = 'button';
  show.title = 'Show panel';
  show.setAttribute('aria-label', 'Show panel');
  show.append(icon('panel', 16));
  show.addEventListener('click', () => hidePanel(false));
  acts.replaceChildren(...out, talk, show);   // (not append: two of these draws can overlap)
}
function closeLayers() {
  if (!layersOpen) return;
  layersOpen = false;
  drawActs();
}
document.addEventListener('click', () => closeLayers());
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLayers(); });

// A made map on the stage, or (null) the project's own back on it.
function showMade(id: string | null) {
  const p = current();
  if (!p) return;
  if (id) shownOf.set(p.id, id); else shownOf.delete(p.id);
  picked = null;
  open = null;
  drawActs();
  const s = onStage();
  if (s) drawMap(p, s);
}

// The chat takes the panel, bringing it back if it was put away, and opens on the project's conversations with the
// box to ask in under them; closed, the panel is as it was.
function setChat(on: boolean, keep = false) {
  if (chat === on) return;
  chat = on;
  if (on) { chatView = 'list'; chatHid = ui.hidden; if (ui.hidden) hidePanel(false); }
  else if (chatHid && !keep) hidePanel(true);
  cardFor = null;
  chatFor = null;
  drawActs();
  redraw();
  if (on) panel.focus();
}

const readingText = () => `Building architecture map… ${building ? Math.round((Date.now() - building.at) / 1000) : 0}s`;
setInterval(() => {
  const tick = document.querySelector('.reading .tick'), p = current();
  if (tick && p && building?.project === p.id) tick.textContent = readingText();
}, 1000);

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

function clearMap(s?: Saved | null) {
  layout = null;
  shownFor = null;
  svg.removeAttribute('aria-label');
  floor.replaceChildren();
  partsG.replaceChildren();
  tags.replaceChildren();
  tagOf.clear();
  card.hidden = true;
  app.classList.remove('has-card');
  cardFor = null;
  framedFor = null;
  hint.hidden = true;
  stage.classList.toggle('is-faded', !!s);
}

function drawMap(p: Project, s: Saved) {
  stage.classList.remove('is-faded');
  hint.hidden = false;
  const fresh = shownFor !== `${p.id}@${s.at}`;
  if (fresh) {
    layout = layoutOf(s.map);
    shownFor = `${p.id}@${s.at}`;
    floor.innerHTML = floorSvg(layout, 1600);
    partsG.innerHTML = partsSvg(layout, s.map);
    tagOf.clear();
    tags.replaceChildren();
    for (const b of layout.boxes) {
      const t = el('span', '', b.name), [x, y] = layout.at([b.cx, b.cy, b.h]);
      t.style.setProperty('--x', String(x));
      t.style.setProperty('--y', String(y));
      tagOf.set(b.id, t);
      tags.append(t);
    }
    linkTag.className = 'is-link';
    tags.append(linkTag);
    stepsFor = null;
    svg.setAttribute('aria-label', `${s.map.summary} ${count(s.map.parts.length, 'part')}, ${count(s.map.links.length, 'link')}.`);
    hover = null; hoverLink = null;
    if (picked && !layout.byId.has(picked)) picked = null;
    if (open && !lightOf(s.map, open)) open = null;
  }
  if (fresh) {
    // The pan and the fit keep to the blocks and links, with a little room round them, not the whole floor.
    const b = partsG.getBBox(), pad = 16;
    view.bound({ x: b.x - pad, y: b.y - pad, w: b.width + pad * 2, h: b.height + pad * 2 });
    view.fit(false);
    framedFor = `${shownFor}||`;
  }
  redraw(s);
}

// The view goes in on what a picked part or an open row lights: the part and what it is linked to, a flow's parts, a
// decision's part. With neither, it goes back out to the whole map, unless the person has moved it since.
let framedFor: string | null = null;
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
      const i = along(s.from, s.to) >= 0 ? along(s.from, s.to) : along(s.to, s.from);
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
const tagOf = new Map<string, HTMLElement>();
const linkTag = el('span', 'is-link');
let stepsFor: string | null = null, cardFor: string | null = null;
function redraw(s: Saved | null = onStage()) {
  if (!layout || !s) return;
  const L = layout, focus = picked ?? hover, links = s.map.links;
  const joined = picked ? new Set([picked, ...links.filter((l) => l.from === picked || l.to === picked).flatMap((l) => [l.from, l.to])]) : null;
  const mine = (l: { from: string; to: string }) => !picked || l.from === picked || l.to === picked;
  // (an open row lights the map while no part is picked, and stays lit as the pointer moves over the map: pointing
  // at a block or a link then only adds that one to what is lit)
  const lit = !picked && open ? lightOf(s.map, open) : null;
  const anyFocus = hoverLink !== null || !!focus || !!lit;
  for (const g of partsG.querySelectorAll<SVGGElement>('.arch-link')) {
    const i = Number(g.dataset.link), l = links[i]!;
    const near = lit ? lit.links.has(i) || hoverLink === i : hoverLink !== null ? hoverLink === i : !!focus && (l.from === focus || l.to === focus), on = near && mine(l);
    g.classList.toggle('is-on', on);
    g.classList.toggle('is-dim', anyFocus && !on);
    g.classList.toggle('is-used', !lit && !!focus && l.to === focus);
    g.classList.toggle('is-off', !mine(l));   // (a link away from the picked part can't be pointed at)
  }
  const kept = joined ?? lit?.parts ?? null;
  for (const g of partsG.querySelectorAll<SVGGElement>('.arch-part')) {
    const id = g.dataset.part!;
    g.classList.toggle('is-hot', id === focus || id === picked || (!!lit?.hot && lit.parts.has(id)));
    g.classList.toggle('is-dim', !!kept && !kept.has(id));
  }
  for (const [id, t] of tagOf) {
    t.classList.toggle('is-on', id === picked);
    t.classList.toggle('is-hot', (id === focus && id !== picked) || (!!lit?.hot && lit.parts.has(id)));
    t.classList.toggle('is-dim', !!kept && !kept.has(id));
  }
  // An open flow's step numbers, each on the link its step goes along; drawn when the flow changes.
  const stepKey = lit?.links.size ? open : null;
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
  const part = picked ? s.map.parts.find((x) => x.id === picked) : undefined, lighted = `${shownFor}|${picked ?? ''}|${open ?? ''}`;
  if (lighted !== framedFor) { framedFor = lighted; frame(joined ?? lit?.parts ?? null); }
  const subject = `${shownFor}|${picked ?? ''}`;
  if (subject !== listsFor) { listsFor = subject; lists = new Set(); }
  const p = current(), on = madeOn(p), built = `${on ? 'Drawn' : 'Built'} ${ago(s.at)}`, trouble = p ? problem.get(p.id)?.text : undefined;
  const key = `${lighted}|${[...lists].join(',')}|${built}|${trouble ?? ''}`;
  card.hidden = false;
  app.classList.add('has-card');
  card.classList.toggle('is-chat', chat);
  if (chat) { cardFor = null; drawChat(s); return; }
  if (key === cardFor) return;
  const turned = cardFor?.split('|')[1] !== (picked ?? '');
  cardFor = key;
  // (a made map is of one thing, by request: it is not held to what a whole project's map must say, and not rebuilt)
  const gaps = on ? [] : judge(s.map).problems;
  const acts: Acts = {
    open,
    go: (id) => { picked = id; redraw(); },
    toggle: (k) => { open = open === k ? null : k; redraw(); },
    lists,
    fold: (k) => { lists = new Set(lists); if (!lists.delete(k)) lists.add(k); redraw(); },
    hide: () => hidePanel(true),
    ...(p && !on ? { again: () => void build(p, gaps), rebuild: () => void build(p) } : {}),
  };
  const of = { folder: p ? folderOf(p) : '', short: p ? shortPath(folderOf(p)) : '', built, ...(trouble && !on ? { trouble } : {}), ...(on ? { made: on.name } : {}) };
  // (the panel is drawn anew, so the button just pressed is gone: the one in its place takes the focus it had)
  const held = card.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.k : undefined;
  card.replaceChildren(...(part ? partCard(part, s.map, acts) : projectCard(of, s.map, acts, gaps, on ? undefined : s.moved)));
  if (held) card.querySelector<HTMLElement>(`[data-k="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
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
  // (a part picked while the chat is open: the chat stays, and the next question is about that part. Its panel
  // is a click on Show panel, or on Close chat, away.)
  redraw();
});
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || (!picked && !open)) return;
  if (picked) picked = null; else open = null;
  redraw();
});

// ---- building a map: one read-only task on the person's agent, in the project they picked, started by their click
async function build(p: Project, refused?: string[]) {
  if (building?.project === p.id) return;   // (a second click on the button while the first is starting)
  if (building) {
    problem.set(p.id, { text: `Wait for ${projects.find((x) => x.id === building!.project)?.name ?? 'the other'} map to finish.`, allow: false });
    await drawMain();
    return;
  }
  const folder = folderOf(p), before = saved.get(p.id) ?? null;
  problem.delete(p.id);
  building = { project: p.id, at: Date.now(), text: '' };
  const run = building;
  const started = await lobby.agent.run(
    { prompt: promptFor(folder, { again: !!before, ...(refused?.length ? { refused } : {}) }), ...(before ? { data: keptForRead(before.map) } : {}), project: folder },
    (e) => {
      if (e.type === 'text') { run.text += e.text; return; }
      if (building === run) building = null;
      // (whatever goes wrong reading the answer, the Building screen is left)
      void finish(p, run.text, e.outcome, before).catch(() => { problem.set(p.id, { text: 'The agent\'s answer could not be read as a map. Try again.', allow: false }); drawList(); void drawMain(); });
    },
  ).catch((err: unknown) => ({ ok: false as const, reason: `The build could not start: ${(err as Error).message}` }));
  if (!started.ok) {
    if (building === run) building = null;
    problem.set(p.id, { text: started.reason, allow: /switched off/i.test(started.reason) });
  } else run.taskId = started.taskId;
  drawList();
  await drawMain();
}

async function finish(p: Project, text: string, outcome: 'completed' | 'failed' | 'cancelled', before: Saved | null) {
  const map = outcome === 'completed' ? readAnswer(text) : undefined;
  if (map) {
    problem.delete(p.id);
    const moved = before ? movedOf(before.map, map) : [];
    const s: Saved = { v: 2, project: p.id, name: p.name, at: Date.now(), map, ...(moved.length ? { moved } : {}) };
    saved.set(p.id, s);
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

async function cancel() {
  if (building?.taskId) await lobby.agent.cancel(building.taskId);
}

// ---- chat: each question is one read-only task on the person's agent, in the project, started by their Return
// or click. The map on the stage, what is picked on it and the conversation so far go in the task's data.
// (set by the question on its way: lets out at once what it was pacing, when the page goes out of sight)
let unpaced = () => {};
document.addEventListener('visibilitychange', () => { if (document.hidden) unpaced(); });
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
function aboutOf(map: ArchMap): About | null {
  const cut = (s: string) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);
  if (picked) { const part = map.parts.find((x) => x.id === picked); return part ? { what: 'part', id: part.id, name: part.name } : null; }
  if (!open) return null;
  const at = open.indexOf(':'), what = open.slice(0, at) as About['what'], id = open.slice(at + 1);
  const name = what === 'flow' ? map.flows.find((x) => x.id === id)?.name : what === 'decision' ? map.decisions.find((x) => x.id === id)?.what
    : what === 'weak' ? map.weak.find((x) => x.id === id)?.what : what === 'rule' ? map.rules.find((x) => x.id === id)?.what : undefined;
  return name ? { what, id, name: cut(name) } : null;
}
// A reply's messages as far as they are let out: each one's words, the last one's without the map it may end in.
const sizeOf = (run: Asking) => run.msgs.reduce((n, m) => n + m.text.length, 0);
function outOf(run: Asking): { parts: string[]; drawing: boolean } {
  const parts: string[] = [];
  let left = run.shown;
  for (const m of run.msgs) { if (left <= 0) break; parts.push(m.text.slice(0, left)); left -= m.text.length; }
  if (!parts.length) return { parts, drawing: false };
  const last = replyWords(parts.pop()!);
  return { parts: [...parts, last.words], drawing: last.drawing };
}
const openTalk = (p: Project): Talk | null => {
  const id = talkOf.get(p.id);
  return !id ? null : kept.get(p.id)?.talks.find((t) => t.id === id) ?? (asking?.project === p.id && asking.talk.id === id ? asking.talk : null);
};

const panel = chatPanel({
  // (a question written under the list of conversations starts a new one)
  send: (words) => { const p = current(); if (!p) return; if (chatView === 'list') { talkOf.delete(p.id); chatView = 'talk'; } void ask(p, words); },
  stop: () => { if (!asking) return; if (asking.taskId) void lobby.agent.cancel(asking.taskId); else asking.stop = true; },
  close: () => setChat(false),
  fresh: () => { const p = current(); if (p) talkOf.delete(p.id); chatView = 'talk'; redraw(); panel.focus(); },
  open: (id) => { const p = current(); if (p) talkOf.set(p.id, id); chatView = 'talk'; redraw(); },
  list: () => { chatView = 'list'; redraw(); },
  show: (id) => showMade(id),
  forget: () => { picked = null; open = null; redraw(); },
});

// The chat in the panel, drawn again only when what it shows changes (an answer on its way is put in by its own
// events, not by a draw).
function drawChat(s: Saved) {
  const p = current(), k = p && kept.get(p.id);
  if (!p || !k) return;
  if (card.firstElementChild !== panel.root) card.replaceChildren(panel.root);
  const talk = openTalk(p), running = asking && asking.project === p.id && asking.talk === talk ? asking : null;
  const about = aboutOf(s.map), trouble = chatTrouble.get(p.id);
  const key = [p.id, chatView, talk?.id, talk?.turns.length, !!running, about?.what, about?.id, shownOf.get(p.id), !!asking || !!building, trouble?.text, k.talks.length, k.made.length].join('|');
  if (key === chatFor) return;
  chatFor = key;
  panel.draw({
    view: chatView, talk, talks: k.talks, made: k.made,
    running: running ? { q: running.q, ...(running.about ? { about: running.about } : {}), at: running.at } : null,
    busy: !!asking || !!building, about, shown: shownOf.get(p.id) ?? null, ago,
    ...(trouble ? { trouble: { text: trouble.text, ...(trouble.allow ? { allow: () => void allow(p).then(() => { chatTrouble.delete(p.id); redraw(); }) } : {}) } } : {}),
  });
  if (running) { const r = outOf(running); panel.stream(r.parts, r.drawing); }
}

async function ask(p: Project, words: string) {
  const k = kept.get(p.id), s = onStage();
  if (!k || !s || asking || building) return;
  chatTrouble.delete(p.id);
  const talk = openTalk(p) ?? { id: uid(), at: Date.now(), turns: [] }, about = aboutOf(s.map), folder = folderOf(p);
  const run: Asking = { project: p.id, talk, q: words, ...(about ? { about } : {}), msgs: [], shown: 0, at: Date.now() };
  asking = run;
  talkOf.set(p.id, talk.id);
  redraw();
  const said = talk.turns.map((t) => ({ asked: t.q, answered: t.a, ...(t.made ? { drew: k.made.find((m) => m.id === t.made)?.name ?? 'a map' } : {}) }));
  // A reply is let out a little each frame, and only while its conversation is shown. Lobby sends it in pieces of
  // a few words as the agent writes it (an earlier Lobby, a whole message at once): either way it comes in evenly,
  // and its end waits for the last of it.
  let frame = 0;
  unpaced = () => { if (frame) { cancelAnimationFrame(frame); step(); } };
  const seen = () => asking === run && chat && chatView === 'talk' && !document.hidden && current()?.id === p.id && openTalk(p) === talk;
  const step = () => {
    frame = 0;
    const size = sizeOf(run);
    if (!seen()) run.shown = size;
    else if (run.shown < size) {
      run.shown = Math.min(size, run.shown + Math.max(4, Math.ceil((size - run.shown) / 24)));
      const r = outOf(run);
      panel.stream(r.parts, r.drawing);
    }
    if (run.shown < size) frame = requestAnimationFrame(step);
    else if (run.ended) void answered(p, run, run.ended);
  };
  const started = await lobby.agent.run(
    { prompt: chatPrompt(folder), data: chatData(s.map, madeOn(p)?.name ?? 'Project map', about, said, words), project: folder },
    (e) => {
      // (what the agent writes after it has used a tool is a new message, with a higher number: the last one is
      // its answer, the ones before it what it said on the way. A Lobby that gives no number sends one message.)
      if (e.type === 'text') {
        const n = e.message ?? 0, m = run.msgs.find((x) => x.n === n);
        if (m) m.text += e.text; else run.msgs.push({ n, text: e.text });
      } else run.ended = e.outcome;
      // (a page that is not shown draws no frames: nothing is paced there)
      if (document.hidden) { cancelAnimationFrame(frame); step(); } else frame ||= requestAnimationFrame(step);
    },
  ).catch((err: unknown) => ({ ok: false as const, reason: `The question could not be sent: ${(err as Error).message}` }));
  if (!started.ok) {
    if (asking === run) asking = null;
    if (!talk.turns.length && talkOf.get(p.id) === talk.id) talkOf.delete(p.id);
    chatTrouble.set(p.id, { text: started.reason, allow: /switched off/i.test(started.reason) });
    redraw();
  } else {
    run.taskId = started.taskId;
    if (run.stop) void lobby.agent.cancel(run.taskId);
  }
}

// A reply's end: what was said on the way, the answer's words and its map are kept with the conversation, the newest conversations are kept, and
// the maps of a conversation that is dropped go with it. A map just made goes on the stage.
async function answered(p: Project, run: Asking, outcome: 'completed' | 'failed' | 'cancelled') {
  const k = kept.get(p.id);
  if (asking === run) asking = null;
  if (!k) return;
  const texts = run.msgs.map((m) => m.text), last = texts.pop() ?? '';
  const way = texts.map((t) => t.trim().slice(0, WAY_TEXT)).filter(Boolean).slice(-WAY);
  const r = outcome === 'completed' ? readReply(last) : { words: replyWords(last).words };
  const turn: Turn = { q: run.q, ...(run.about ? { about: run.about } : {}), ...(way.length ? { way } : {}), a: r.words.trim(), at: Date.now() };
  if (outcome === 'cancelled') turn.note = 'Stopped.';
  else if (outcome === 'failed') turn.note = 'The agent stopped before it finished. Ask again.';
  else if ('lost' in r && r.lost) turn.note = 'The map could not be drawn. Ask again.';
  else if (!turn.a && !('made' in r && r.made)) turn.note = 'The agent gave no answer. Ask again.';
  let made: Made | undefined;
  if ('made' in r && r.made) {
    made = { id: uid(), name: r.made.name, at: Date.now(), talk: run.talk.id, map: r.made.map };
    turn.made = made.id;
  }
  run.talk.turns.push(turn);
  run.talk.at = turn.at;
  const talks = [run.talk, ...k.talks.filter((t) => t.id !== run.talk.id)].slice(0, TALKS);
  const next: Kept = { v: 1, talks, made: [...(made ? [made] : []), ...k.made].filter((m) => talks.some((t) => t.id === m.talk)) };
  kept.set(p.id, next);
  // (a conversation open in the panel that the newest twenty no longer hold is closed with them)
  if (talkOf.has(p.id) && !talks.some((t) => t.id === talkOf.get(p.id))) talkOf.delete(p.id);
  if (shownOf.has(p.id) && !next.made.some((m) => m.id === shownOf.get(p.id))) shownOf.delete(p.id);
  try {
    await lobby.state.set(chatKeyOf(p.id), next as unknown as JsonValue);
  } catch (err) {
    chatTrouble.set(p.id, { text: `The conversation is shown but could not be kept: ${(err as Error).message}`, allow: false });
  }
  if (current()?.id !== p.id) return;
  // (the map goes on the stage when the person is still in the conversation that asked for it)
  if (made && chat && openTalk(p) === run.talk) showMade(made.id);
  else { drawActs(); const s = onStage(); if (s && shownFor !== `${p.id}@${s.at}`) drawMap(p, s); else redraw(); }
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
  app.classList.toggle('is-folded', ui.collapsed);
  app.classList.toggle('is-bare', ui.hidden);
  side.inert = ui.collapsed;
  card.inert = ui.hidden;
  app.style.setProperty('--card-w', `${ui.wide}px`);
  await loadProjects();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !building) void loadProjects(); });
})();
