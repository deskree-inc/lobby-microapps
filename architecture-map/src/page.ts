// The architecture map's page: the person's projects on the left, in a panel that folds away, filtered by the agent
// that worked in them; the picked project's map beside it, full width once the panel is folded. A map is built by the
// person's agent, on their click, and kept until they rebuild it.
import { cardOf } from './card';
import { floorSvg, layoutOf, partsSvg, wireOf, type Layout } from './draw';
import { el, icon, spinner } from './icons';
import { keptForRead, promptFor, readAnswer, savedOf, type Saved } from './map';
import { createView, type View } from './view';

type Harness = Project['harnesses'][number];
type Filter = 'all' | Harness;
const HARNESS_NAME: Record<Harness, string> = { 'claude-code': 'Claude Code', codex: 'Codex', cursor: 'Cursor' };
const FILTER_NAME = (f: Filter) => (f === 'all' ? 'All agents' : HARNESS_NAME[f]);
const HARNESSES: Harness[] = ['claude-code', 'codex', 'cursor'];
const lobby = window.lobby;

// ---- what is kept: the panel's state, and each project's map under a key of its own, with a short list of the
// maps for the widget
interface Ui { filter: Filter; selected: string | null; collapsed: boolean; brief: boolean }
interface IndexEntry { project: string; name: string; at: number; parts: number }
const keyOf = (project: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < project.length; i++) h = Math.imul(h ^ project.charCodeAt(i), 0x01000193);
  return `map:${(h >>> 0).toString(16)}`;
};
const uiOf = (raw: unknown): Ui => {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    filter: o.filter === 'all' || HARNESSES.includes(o.filter as Harness) ? (o.filter as Filter) : 'all',
    selected: typeof o.selected === 'string' ? o.selected : null,
    collapsed: o.collapsed === true,
    brief: o.brief === true,
  };
};
const indexOf = (raw: unknown): IndexEntry[] => (Array.isArray(raw) ? raw.filter((x): x is IndexEntry => !!x && typeof x === 'object' && typeof x.project === 'string' && typeof x.at === 'number') : []);

// ---- the page's parts
const $ = <T extends Element>(sel: string) => document.querySelector(sel) as T;
const app = $<HTMLElement>('.app'), list = $<HTMLElement>('.list'), seg = $<HTMLElement>('.filter');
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

let ui: Ui = { filter: 'all', selected: null, collapsed: false, brief: false };
let projects: Project[] = [];
let index: IndexEntry[] = [];
const saved = new Map<string, Saved | null>();         // a project's map, null when it has none; absent: not read yet
let building: { project: string; taskId?: string; at: number; text: string } | null = null;
const problem = new Map<string, { text: string; allow: boolean }>();
let layout: Layout | null = null, shownFor: string | null = null;
let hover: string | null = null, hoverLink: number | null = null, picked: string | null = null;
// (a Lobby from before onTrackpad has none: the view then takes a pause in the steps for the fingers lifting)
const view: View = createView(stage, svg, tags, undefined, typeof lobby.onTrackpad === 'function' ? (cb) => lobby.onTrackpad(cb) : undefined);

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
  if (saved.has(p.id)) return saved.get(p.id) ?? null;
  const got = savedOf(await lobby.state.get(keyOf(p.id)).catch(() => undefined));
  const s = got && got.project === p.id ? got : null;
  saved.set(p.id, s);
  return s;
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
  b.setAttribute('aria-label', 'Agent');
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
    mi.append(on ? icon('tick', 14) : el('span', 'tick-space'), el('span', '', FILTER_NAME(f)));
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
  drawFilter();
  seg.querySelector<HTMLElement>('.c-selector')?.focus();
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
    row.title = folderOf(p);
    row.append(el('span', 'grow', p.name));
    if (building?.project === p.id) row.append(spinner());
    else {
      const kept = index.find((x) => x.project === p.id);
      if (kept) row.append(el('span', 'trail', `${kept.parts} parts`));
    }
    row.addEventListener('click', () => select(p.id));
    list.append(row);
  }
}

async function select(id: string) {
  if (ui.selected === id) return;
  ui.selected = id;
  picked = null;
  saveUi();
  drawList();
  await drawMain();
}

function fold(collapsed: boolean) {
  ui.collapsed = collapsed;
  app.classList.toggle('is-folded', collapsed);
  saveUi();
}
$<HTMLElement>('.fold').addEventListener('click', () => fold(true));
$<HTMLElement>('.unfold').addEventListener('click', () => fold(false));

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
  if (!p) { clearMap(); showEmpty(projects.length ? [el('h2', '', 'Pick a project'), 'Its map shows here.'] : await noProjects()); return; }
  // The name, with a chevron that folds the folder and the summary away.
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
    row.append(spinner(), el('span', 'tick', readingText(p)));
    showEmpty([row, 'A big project takes a few minutes.', button('Cancel', '', cancel)]);
    return;
  }
  if (!s) {
    clearMap();
    const parts: (HTMLElement | string)[] = [el('h2', '', 'No map yet'), lines('Build it now? It uses your default agent and only reads the project.', 'Works best with Claude Opus at medium effort.')];
    if (trouble) parts.push(el('p', 'trouble', trouble.text));
    parts.push(trouble?.allow ? button('Allow', 'primary', () => allow(p)) : button('Build map', 'primary', () => build(p)));
    showEmpty(parts);
    return;
  }
  if (s.map.summary) about.append(el('p', 'summary', s.map.summary));
  acts.append(el('span', 'built', `Built ${ago(s.at)}`));
  const re = button('Rebuild', '', () => build(p));
  re.prepend(icon('rebuild', 14));
  re.title = 'Read the project again';
  acts.append(re);
  if (trouble) acts.prepend(el('span', 'trouble', trouble.text));
  drawMap(p, s);
}

const readingText = (_p: Project) => `Building architecture map… ${building ? Math.round((Date.now() - building.at) / 1000) : 0}s`;
setInterval(() => {
  const tick = document.querySelector('.reading .tick'), p = current();
  if (tick && p && building?.project === p.id) tick.textContent = readingText(p);
}, 1000);

// One paragraph, a line each.
function lines(...text: string[]) {
  const p = el('p', '');
  text.forEach((t, i) => p.append(...(i ? [document.createElement('br'), t] : [t])));
  return p;
}

async function noProjects(): Promise<(HTMLElement | string)[]> {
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
  floor.replaceChildren();
  partsG.replaceChildren();
  tags.replaceChildren();
  tagOf.clear();
  card.hidden = true;
  stage.classList.remove('has-card');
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
    svg.setAttribute('aria-label', `${s.map.summary} ${s.map.parts.length} parts, ${s.map.links.length} links.`);
    hover = null; hoverLink = null;
    if (picked && !layout.byId.has(picked)) picked = null;
  }
  redraw(s);
  if (fresh) {
    // The pan and the fit keep to the blocks and links, with a little room round them, not the whole floor.
    const b = (svg.querySelector('g.parts') as SVGGElement).getBBox(), pad = 16;
    view.bound({ x: b.x - pad, y: b.y - pad, w: b.width + pad * 2, h: b.height + pad * 2 });
    view.fit(false);
  }
}

// The links, blocks, names and card, as what's pointed at and picked stand now: classes switched on what drawMap drew,
// so each change fades (page.css).
const tagOf = new Map<string, HTMLElement>();
const linkTag = el('span', 'is-link');
function redraw(s: Saved | null = current() ? saved.get(current()!.id) ?? null : null) {
  if (!layout || !s) return;
  const L = layout, focus = picked ?? hover, links = s.map.links;
  const joined = picked ? new Set([picked, ...links.filter((l) => l.from === picked || l.to === picked).flatMap((l) => [l.from, l.to])]) : null;
  const mine = (l: { from: string; to: string }) => !picked || l.from === picked || l.to === picked;
  const anyFocus = hoverLink !== null || !!focus;
  for (const g of partsG.querySelectorAll<SVGGElement>('.arch-link')) {
    const i = Number(g.dataset.link), l = links[i]!;
    const near = hoverLink !== null ? hoverLink === i : !!focus && (l.from === focus || l.to === focus), on = near && mine(l);
    g.classList.toggle('is-on', on);
    g.classList.toggle('is-dim', anyFocus && !on);
    g.classList.toggle('is-used', !!focus && l.to === focus);
    g.classList.toggle('is-off', !mine(l));   // (a link away from the picked part can't be pointed at)
  }
  for (const g of partsG.querySelectorAll<SVGGElement>('.arch-part')) {
    const id = g.dataset.part!;
    g.classList.toggle('is-hot', id === focus || id === picked);
    g.classList.toggle('is-dim', !!joined && !joined.has(id));
  }
  for (const [id, t] of tagOf) {
    t.classList.toggle('is-on', id === picked);
    t.classList.toggle('is-hot', id === focus && id !== picked);
    t.classList.toggle('is-dim', !!joined && !joined.has(id));
  }
  // The link's label: filled in and placed when a link is pointed at; when none is, it only fades, keeping its words.
  const l = hoverLink !== null ? links[hoverLink] : undefined, a = l && L.byId.get(l.from), b = l && L.byId.get(l.to);
  if (l && a && b) {
    const w = wireOf(a, b, hoverLink!), [x, y] = L.at([(w[2]![0] + w[3]![0]) / 2, (w[2]![1] + w[3]![1]) / 2, 0]);
    const way = focus ? (l.to === focus ? 'Used by' : l.from === focus ? 'Uses' : null) : null;
    linkTag.replaceChildren(...(way ? [el('i', '', way)] : []), el('b', '', l.what), el('em', '', `${a.name} → ${b.name}`));
    linkTag.style.setProperty('--x', String(x));
    linkTag.style.setProperty('--y', String(y));
  }
  linkTag.classList.toggle('is-shown', !!(l && a && b));
  const part = picked ? s.map.parts.find((x) => x.id === picked) : undefined;
  card.hidden = !part;
  stage.classList.toggle('has-card', !!part);
  if (part) card.replaceChildren(...cardOf(part, s.map, (id) => { picked = id; redraw(); }, () => { picked = null; redraw(); }));
}

// What's pointed at and clicked, on the drawing.
svg.addEventListener('pointerover', (e) => {
  const t = e.target as Element, part = t.closest('.arch-part') as SVGGElement | null, hit = t.closest('.arch-hit') as SVGPathElement | null;
  const h = part?.dataset.part ?? null, l = hit ? Number(hit.dataset.link) : null;
  if (h !== hover || l !== hoverLink) { hover = h; hoverLink = l; redraw(); }
});
svg.addEventListener('pointerleave', () => { if (hover || hoverLink !== null) { hover = null; hoverLink = null; redraw(); } });
// (the part pressed on, kept from the press: a hover between the press and the release draws the blocks again, and
// the click then lands on the layer above them)
let pressed: string | null = null;
stage.addEventListener('pointerdown', (e) => { pressed = ((e.target as Element).closest('.arch-part') as SVGGElement | null)?.dataset.part ?? null; }, true);
stage.addEventListener('click', (e) => {
  if (view.wasDrag()) return;
  const t = e.target as Element;
  if (t.closest('[data-still]')) return;
  picked = (t.closest('.arch-part') as SVGGElement | null)?.dataset.part ?? pressed;
  pressed = null;
  redraw();
});
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picked) { picked = null; redraw(); } });

// ---- building a map: one read-only task on the person's agent, in the project they picked, started by their click
async function build(p: Project) {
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
    { prompt: promptFor(folder, !!before), ...(before ? { data: keptForRead(before.map) } : {}), project: folder },
    (e) => {
      if (e.type === 'text') { run.text += e.text; return; }
      if (building === run) building = null;
      void finish(p, run.text, e.outcome);
    },
  );
  if (!started.ok) {
    if (building === run) building = null;
    problem.set(p.id, { text: started.reason, allow: /switched off/i.test(started.reason) });
  } else run.taskId = started.taskId;
  drawList();
  await drawMain();
}

async function finish(p: Project, text: string, outcome: 'completed' | 'failed' | 'cancelled') {
  const map = outcome === 'completed' ? readAnswer(text) : undefined;
  if (map) {
    const s: Saved = { project: p.id, name: p.name, at: Date.now(), map };
    saved.set(p.id, s);
    index = [{ project: p.id, name: p.name, at: s.at, parts: map.parts.length }, ...index.filter((x) => x.project !== p.id)];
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
  await loadProjects();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !building) void loadProjects(); });
})();
