// The page: pick a project, build its city from git, walk around it, and watch it light up while agents edit.
import { DAYS, NOT_GIT, diffArgs, editedBetween, logArgs, parseList, parseLog, parseNumstat, parseTree, treeArgs, untrackedArgs, type Churn, type FileEntry } from './git';
import { KIND_COLORS, KIND_NAMES, ago, bytes, kindOf, plan as planOf, recency, type Plan } from './layout';
import { City, webglWorks, type Look } from './scene';
import { EVENT, GOTO_FRESH, announce, keep, keyOf, readGoto, save, serveTools, summarize, unkeep, type Goto } from './store';

// The tool comes first, so it is registered before anything waits (as `lobby check --tools` needs).
serveTools((g) => void applyGoto(g));

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const projectSel = $<HTMLSelectElement>('.project'), select = $<HTMLSelectElement>('.folder'), buildBtn = $<HTMLButtonElement>('.build'), liveBtn = $<HTMLButtonElement>('.live');
const homeBtn = $<HTMLButtonElement>('.home'), status = $('.status'), empty = $('.empty'), emptyText = $('.empty-text');
const allow = $<HTMLButtonElement>('.allow'), emptyBuild = $<HTMLButtonElement>('.empty-build'), panel = $('.panel'), tip = $('.tip');

// A project: a git repository (its main folder and each worktree), or a folder outside git, which has no city to draw.
interface Place { folder: string; label: string; name: string; main: boolean }
interface Group { id: string; name: string; git: boolean; places: Place[] }
interface Shown { folder: string; name: string; files: FileEntry[]; churn: Map<string, Churn>; plan: Plan; byPath: Map<string, number>; at: number; cut: boolean }

let places: Place[] = [];
let groups: Group[] = [];
let shown: Shown | undefined;
let city: City | undefined;
let live = false;
let busy = false;
let lastSeen = new Map<string, number>();          // session key to the last event seen
let tree: Map<string, number> | undefined;          // the working tree's changes at the last look
let looking = false, again = false, lookTimer = 0;
const feed: { path: string; at: number }[] = [];
let agentsHere = 0;
let records: SessionRecord[] = [];

const say = (text: string, problem = false) => { status.textContent = text; status.classList.toggle('problem', problem); };
const short = (p: string) => p.split('/').slice(-2).join('/');
const parentOf = (p: string) => p.split('/').slice(0, -1).join('/');

// What the empty stage offers: nothing, a button to allow what the page needs, or a button to build the city.
function showEmpty(text: string, offer: 'allow' | 'build' | false = false) {
  empty.hidden = false;
  emptyText.textContent = text;
  allow.hidden = offer !== 'allow';
  emptyBuild.hidden = offer !== 'build';
}
const askToBuild = () => showEmpty('Press Build city to read this project with git: its files and sizes, and which files changed in the last 30 days. Lobby asks before each git command, and Always run this command makes it quiet.', 'build');

const where = (pl: Project['places'][number]) => (pl.worktree ? `${pl.branch ?? 'detached'} · ${pl.folder.split('/').pop()}` : `${pl.branch ?? 'main folder'} (main folder)`);

// The folder select holds the places of the project chosen, the main folder first; it hides while there is only one.
function fillFolders(g: Group, folder?: string) {
  select.replaceChildren(...g.places.map((p) => { const o = document.createElement('option'); o.value = p.folder; o.textContent = p.label; return o; }));
  select.hidden = g.places.length < 2;
  select.value = folder && g.places.some((p) => p.folder === folder) ? folder : (g.places.find((p) => p.main) ?? g.places[0]!).folder;
}
// Makes this folder the one chosen, whichever project holds it.
function choose(folder: string): boolean {
  const g = groups.find((x) => x.places.some((p) => p.folder === folder));
  if (!g) return false;
  projectSel.value = g.id;
  fillFolders(g, folder);
  return true;
}

async function loadProjects(): Promise<void> {
  let projects: Project[] = [];
  try { projects = await window.lobby.sessions.projects(); } catch { projects = []; }
  groups = projects.map((p) => ({
    id: p.id, name: p.name, git: p.places.some((pl) => pl.branch !== null || pl.worktree),
    places: p.places.map((pl) => ({ folder: pl.folder, name: p.name, main: !pl.worktree, label: where(pl) })).sort((a, b) => Number(b.main) - Number(a.main)),
  }));
  places = groups.flatMap((g) => g.places);
  // Two projects can share a name (a clone and the original): the folder they are in tells them apart.
  const named = new Map<string, number>();
  for (const g of groups) named.set(g.name, (named.get(g.name) ?? 0) + 1);
  const option = (g: Group) => {
    const o = document.createElement('option');
    const home = g.places.find((p) => p.main) ?? g.places[0]!;
    o.value = g.id; o.disabled = !g.git;
    o.textContent = `${g.name}${(named.get(g.name) ?? 0) > 1 ? ` · ${parentOf(home.folder).split('/').pop() || '/'}` : ''}${g.git && g.places.length > 1 ? ` (${g.places.length})` : ''}`;
    return o;
  };
  const repos = groups.filter((g) => g.git), loose = groups.filter((g) => !g.git);
  const out: HTMLElement[] = repos.map(option);
  if (loose.length) { const og = document.createElement('optgroup'); og.label = 'Not git repositories'; og.append(...loose.map(option)); out.push(og); }
  projectSel.replaceChildren(...out);
  const none = repos.length === 0;
  projectSel.disabled = select.disabled = buildBtn.disabled = liveBtn.disabled = none;
  if (none) {
    select.hidden = true;
    const feed = await window.lobby.sessions.read();
    if (!feed.granted) showEmpty('Code city draws each project your agents work in as a city: folders are districts, files are buildings. Allow it to see your projects and read them with git.', 'allow');
    else showEmpty('No git projects yet. Once an agent has worked in a git repository, it shows up here.');
  }
}

function looksOf(s: Shown, now = Date.now()): Look[] {
  return s.plan.buildings.map((b) => ({ color: KIND_COLORS[kindOf(b.path)] ?? KIND_COLORS.other!, glow: recency(s.churn.get(b.path), now) }));
}

function draw(s: Shown, keepView = false) {
  if (!city) {
    if (!webglWorks()) { showEmpty('This Mac could not start 3D drawing (WebGL) for the page.'); return; }
    city = new City($<HTMLCanvasElement>('.city'), $('.labels'));
    city.onHover = (i, x, y) => {
      const b = shown?.plan.buildings[i];
      if (!b || !shown) { tip.hidden = true; return; }
      tip.hidden = false;
      $('.tip-path').textContent = b.path;
      $('.tip-meta').textContent = metaOf(b.path, b.size);
      const r = $('.stage').getBoundingClientRect();
      tip.style.transform = `translate(${Math.min(x - r.left + 14, r.width - 300)}px, ${y - r.top + 14}px)`;
    };
    city.onPick = (i) => {
      showPicked(i);
      const b = shown?.plan.buildings[i];
      if (b && shown) void announce(shown.name, b.path, 'person');
    };
  }
  empty.hidden = true;
  panel.hidden = false;
  city.show(s.plan, looksOf(s), keepView);
  $('.name').textContent = s.name;
  const changed = s.files.filter((f) => s.churn.has(f.path)).length;
  $('.facts').textContent = `${s.files.length.toLocaleString()} files, ${bytes(s.plan.bytes)}. ${changed.toLocaleString()} changed in ${DAYS} days.${s.cut ? ' Too big to draw whole: some files are left out.' : ''}`;
  renderHot(s);
  renderLegend(s);
  showPicked(-1);
  renderAgents();
}

function metaOf(path: string, size: number): string {
  const c = shown?.churn.get(path);
  const changes = c ? `${c.commits} ${c.commits === 1 ? 'commit' : 'commits'} in ${DAYS} days, last ${ago(c.last, Date.now())}` : `no commits in ${DAYS} days`;
  return `${KIND_NAMES[kindOf(path)]}, ${bytes(size)}. ${changes}.`;
}

function item(path: string, n: string, onClick: () => void): HTMLLIElement {
  const li = document.createElement('li'), btn = document.createElement('button'), p = document.createElement('span'), c = document.createElement('span');
  btn.type = 'button'; btn.className = 'hot-item'; btn.title = path;
  p.className = 'hot-path'; p.textContent = `\u200e${path}`;
  c.className = 'hot-n'; c.textContent = n;
  btn.append(p, c);
  btn.addEventListener('click', onClick);
  li.append(btn);
  return li;
}

function focusPath(path: string) {
  const i = shown?.byPath.get(path);
  if (i === undefined || !city) return;
  city.focus(i);
  showPicked(i);
}

function renderHot(s: Shown) {
  const hot = [...s.churn].filter(([p]) => s.byPath.has(p)).sort((a, b) => b[1].commits - a[1].commits).slice(0, 8);
  const list = $('.hot');
  if (!hot.length) { const li = document.createElement('li'); li.className = 'hot-n'; li.textContent = `Nothing committed in ${DAYS} days.`; list.replaceChildren(li); return; }
  list.replaceChildren(...hot.map(([p, c]) => item(p, String(c.commits), () => focusPath(p))));
}

function renderLegend(s: Shown) {
  const count = new Map<string, number>();
  for (const f of s.files) { const k = kindOf(f.path); count.set(k, (count.get(k) ?? 0) + 1); }
  $('.legend').replaceChildren(...[...count].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k]) => {
    const li = document.createElement('li'), sw = document.createElement('span');
    sw.className = 'swatch'; sw.style.background = KIND_COLORS[k] ?? '#888';
    li.append(sw, document.createTextNode(KIND_NAMES[k] ?? k));
    return li;
  }));
}

function renderFeed() {
  const box = $('.feed-box');
  box.hidden = !live || feed.length === 0;
  $('.feed').replaceChildren(...feed.slice(0, 8).map((e) => item(e.path, ago(e.at, Date.now()), () => focusPath(e.path))));
}

function renderAgents() {
  const el = $('.agents');
  el.classList.toggle('busy', agentsHere > 0);
  el.textContent = agentsHere > 0 ? `${agentsHere} ${agentsHere === 1 ? 'agent is' : 'agents are'} working here now.` : 'No agent is working here now.';
}

let pickedPath = '';
function showPicked(i: number) {
  const b = shown?.plan.buildings[i], box = $('.picked');
  box.hidden = !b;
  pickedPath = b?.path ?? '';
  if (!b) return;
  $('.picked-path').textContent = b.path;
  $('.picked-meta').textContent = metaOf(b.path, b.size);
}

$('.reveal').addEventListener('click', () => {
  if (!shown || !pickedPath) return;
  const dir = parentOf(pickedPath);
  void window.lobby.showFolder(dir ? `${shown.folder}/${dir}` : shown.folder);
});

function adopt(folder: string, name: string, files: FileEntry[], churn: Map<string, Churn>, at: number, cut: boolean, keepView = false) {
  const plan = planOf(files);
  shown = { folder, name, files, churn, plan, at, cut, byPath: new Map(plan.buildings.map((b, i) => [b.path, i])) };
  tree = undefined;
  feed.length = 0;
  draw(shown, keepView);
  countAgents();
}

async function restore(folder: string): Promise<boolean> {
  const got = unkeep(await window.lobby.state.get(keyOf(folder)));
  if (!got || got.kept.folder !== folder) return false;
  adopt(folder, got.kept.name, got.files, got.churn, got.kept.at, !!got.kept.cut);
  say(`Read ${ago(got.kept.at, Date.now())}. Build city again to read it afresh.`);
  return true;
}

async function build(): Promise<void> {
  const place = places.find((p) => p.folder === select.value);
  if (!place || busy) return;
  busy = true; buildBtn.disabled = true;
  try {
    say('Reading the files with git…');
    const t = await window.lobby.commands.run(treeArgs(place.folder), { purpose: 'to list the files of this project and their sizes, with git', timeoutMs: 60_000 });
    if (!t.ok) return say(t.reason, true);
    if (t.code !== 0) return say(NOT_GIT.test(t.stderr) ? 'This folder is not a git repository with a commit yet.' : (t.stderr.trim().split('\n')[0] || 'git could not list the files.'), true);
    // (output cut short may end in half a line: leave that one out)
    const files = parseTree(t.stdout);
    if (t.truncated) files.pop();
    if (!files.length) return say('git lists no files in this project.', true);
    say('Reading the last 30 days of changes…');
    const l = await window.lobby.commands.run(logArgs(place.folder), { purpose: 'to see which files changed in the last 30 days, with git log (times and file names only)', timeoutMs: 60_000 });
    const churn = l.ok && l.code === 0 ? parseLog(l.stdout) : new Map<string, Churn>();
    const at = Date.now();
    adopt(place.folder, place.name, files, churn, at, t.truncated);
    say(l.ok && l.code === 0 ? `${files.length.toLocaleString()} buildings.` : `${files.length.toLocaleString()} buildings. Without the changes, so nothing glows.`, !(l.ok && l.code === 0));
    try { await save(keep(place.folder, place.name, files, churn, t.truncated, at), summarize(place.folder, place.name, files, churn, at)); } catch { /* too big to keep: drawn anyway */ }
    if (live) void look();
  } finally {
    busy = false; buildBtn.disabled = false;
  }
}

// Live: when a session in this project moves, look at the working tree, and light what changed since the last look.
const inside = (cwd: string, folder: string) => cwd === folder || cwd.startsWith(`${folder}/`);

function countAgents(now?: SessionRecord[]) {
  if (now) records = now;
  agentsHere = shown ? records.filter((r) => inside(r.cwd, shown!.folder) && (r.status === 'running' || r.status === 'waiting')).length : 0;
  renderAgents();
}

async function look(): Promise<void> {
  if (!live || !shown || !city) return;
  if (looking) { again = true; return; }
  looking = true;
  const s = shown;
  try {
    const d = await window.lobby.commands.run(diffArgs(s.folder), { purpose: 'to see which files an agent is changing now, with git diff (file names and line counts)', timeoutMs: 20_000 });
    if (!d.ok) { setLive(false); return say(d.reason, true); }
    const u = await window.lobby.commands.run(untrackedArgs(s.folder), { purpose: 'to see which new files an agent has added, with git ls-files', timeoutMs: 20_000 });
    if (s !== shown) return;
    const now = parseNumstat(d.ok && d.code === 0 ? d.stdout : '');
    if (u.ok && u.code === 0) for (const f of parseList(u.stdout)) if (!now.has(f)) now.set(f, 0);
    if (tree) {
      const edited = editedBetween(tree, now);
      const known = edited.filter((p) => s.byPath.has(p));
      city.edited(known.map((p) => s.byPath.get(p)!));
      const at = Date.now();
      for (const p of edited) { const old = feed.findIndex((e) => e.path === p); if (old >= 0) feed.splice(old, 1); feed.unshift({ path: p, at }); }
      feed.length = Math.min(feed.length, 20);
      if (edited.length) say(`${short(edited[0]!)}${edited.length > 1 ? ` and ${edited.length - 1} more` : ''} changed ${ago(at, at)}.`);
    } else say(`Watching ${s.name}. Buildings light up as agents edit them.`);
    tree = now;
    renderFeed();
  } finally {
    looking = false;
    if (again) { again = false; schedule(1500); }
  }
}

function schedule(ms = 2500) {
  window.clearTimeout(lookTimer);
  lookTimer = window.setTimeout(() => void look(), ms);
}

function setLive(on: boolean) {
  live = on;
  liveBtn.setAttribute('aria-pressed', String(on));
  if (!on) { tree = undefined; window.clearTimeout(lookTimer); renderFeed(); say('Live is off.'); }
}

window.lobby.sessions.onChange((f) => {
  countAgents(f.records);
  if (!live || !shown) return;
  let moved = false;
  for (const r of f.records) {
    if (!inside(r.cwd, shown.folder)) continue;
    if (lastSeen.get(r.key) !== r.lastEventAt) { moved = moved || lastSeen.has(r.key) || r.status === 'running'; lastSeen.set(r.key, r.lastEventAt); }
  }
  if (moved) schedule();
});
// While an agent works here and nothing else wakes the page, look now and then.
window.setInterval(() => { if (live && agentsHere > 0) void look(); }, 20_000);

buildBtn.addEventListener('click', () => void build());
homeBtn.addEventListener('click', () => city?.home());
liveBtn.addEventListener('click', () => {
  if (!live && !shown) return say('Build the city first, then turn on Live.', true);
  setLive(!live);
  if (live) { say('Live: looking at the working tree…'); void look(); }
});
async function changed() {
  await window.lobby.state.set('last', select.value);
  if (live) setLive(false);
  if (!(await restore(select.value))) {
    shown = undefined;
    panel.hidden = true;
    askToBuild();
    say('');
  }
}
select.addEventListener('change', () => void changed());
projectSel.addEventListener('change', () => {
  const g = groups.find((x) => x.id === projectSel.value);
  if (!g) return;
  fillFolders(g);
  void changed();
});
emptyBuild.addEventListener('click', () => void build());
allow.addEventListener('click', async () => {
  if (await window.lobby.permissions.request(['sessions', 'commands'])) { await start(); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (shown) countAgents();
  void freshGoto();
});

// Go to file: an agent (through the go_to_file tool) or another microapp asked to look at one file. Fly there,
// drawing that project's kept city first when another one is shown.
let seenGoto = 0;
async function applyGoto(g: Goto): Promise<void> {
  if (g.at <= seenGoto) return;
  seenGoto = g.at;
  if (!shown || shown.folder !== g.folder) {
    if (live) setLive(false);
    choose(g.folder);
    if (!(await restore(g.folder))) return;
  }
  const i = shown?.byPath.get(g.path);
  if (i === undefined || !city) return say(`An agent pointed at ${g.path}, which is not in this city. Build it again to see new files.`, true);
  city.focus(i);
  city.point(i);
  showPicked(i);
  say(`An agent pointed at ${g.path}${g.why ? `: ${g.why}` : '.'}`);
}
async function freshGoto(): Promise<void> {
  const g = await readGoto().catch(() => undefined);
  if (g && Date.now() - g.at < GOTO_FRESH) await applyGoto(g);
}
if (typeof window.lobby.events?.on === 'function') {
  window.lobby.events.on('code-city', EVENT, (d) => {
    if ((d as { by?: string } | null)?.by === 'agent') void freshGoto();
  });
}

async function start() {
  await loadProjects();
  const last = (await window.lobby.state.get('last')) as string | undefined;
  // The project shown last if it is a git repository; otherwise the first one (a folder outside git has no city).
  const git = groups.filter((g) => g.git);
  if (!git.length) return;
  const folder = git.some((g) => g.places.some((p) => p.folder === last)) ? last! : git[0]!.places.find((p) => p.main)?.folder ?? git[0]!.places[0]!.folder;
  choose(folder);
  if (!(await restore(folder))) askToBuild();
  const feedNow = await window.lobby.sessions.read();
  for (const r of feedNow.records) lastSeen.set(r.key, r.lastEventAt);
  countAgents(feedNow.records);
  await freshGoto();
}

void start();
