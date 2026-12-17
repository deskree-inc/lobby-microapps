// The full page: the city with its monsters, the score, the picked monster's card, and what each monster's app
// reported. It scans when it opens, when another app says its problems changed, every minute while on show, and
// when the person presses Scan now.
import { Scene } from './scene';
import { SOURCES, SPECIES, age, bossOf, healthOf, levelOf, plural, projectKey, scoreOf, type Fallen, type Monster, type Siege, type Source } from './siege';
import { onNews, readKept, readSiege, siegeTurn, type Skyline, type Status } from './sources';
import { serveTools } from './tools';

// The tool comes first, so it is registered before anything waits (as `lobby check --tools` needs).
serveTools();

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

const ui = {
  healthFill: $('.health-fill'), healthNum: $('.health-num'), score: $('.score'), today: $('.today'), readAt: $('.read-at'),
  scan: $<HTMLButtonElement>('.scan'), banner: $('.banner'),
  card: $('.card'), kind: $('.card-kind'), title: $('.card-title'), meta: $('.card-meta'), detail: $('.card-detail'), how: $('.card-how'),
  goto: $<HTMLButtonElement>('.goto'), openPr: $<HTMLButtonElement>('.open-pr'), scout: $<HTMLButtonElement>('.scout'), status: $('.card-status'),
  plan: $('.plan'), planText: $('.plan-text'), planStop: $<HTMLButtonElement>('.plan-stop'),
  monstersTitle: $('.monsters-title'), monsters: $('.monsters'), empty: $('.empty'),
  fallenTitle: $('.fallen-title'), bestiary: $('.bestiary'), fallen: $('.fallen'),
  sources: $('.sources'), share: $<HTMLButtonElement>('.share'), shareStatus: $('.share-status'),
};

let siege: Siege = { v: 1, alive: [], fallen: [], at: 0 };
let skyline: Skyline | undefined;
let status: Status | undefined;
let picked: string | undefined;

const scene = new Scene($<HTMLCanvasElement>('.city'), { onPick: (m) => pick(m?.id) });

// --- Drawing the page ---

function render(news: { landed?: Monster[]; slain?: Fallen[] } = {}): void {
  const now = Date.now();
  scene.set(siege.alive, skyline, news);
  const health = healthOf(siege.alive, now), score = scoreOf(siege.fallen, now), boss = bossOf(siege.alive, now);
  ui.healthFill.style.width = `${health}%`;
  ui.healthFill.classList.toggle('hurt', health < 70 && health >= 35);
  ui.healthFill.classList.toggle('falling', health < 35);
  ui.healthNum.textContent = String(health);
  ui.score.textContent = score.points.toLocaleString();
  ui.today.textContent = String(score.today);
  ui.readAt.textContent = siege.at ? `Scanned ${new Date(siege.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';

  // Every monster, the fiercest first.
  const ranked = [...siege.alive].sort((a, b) => levelOf(b, now) - levelOf(a, now) || a.born - b.born);
  ui.monstersTitle.textContent = siege.alive.length ? plural(siege.alive.length, 'monster', 'monsters') : 'Monsters';
  ui.monsters.replaceChildren(...ranked.map((m) => {
    const li = el('li');
    const b = el('button', `monster${m.id === picked ? ' on' : ''}`);
    b.type = 'button';
    b.dataset.id = m.id;
    const text = el('span', 'monster-text');
    text.append(el('span', 'monster-title', m.title), el('span', `monster-meta${boss?.id === m.id ? ' boss' : ''}`,
      [boss?.id === m.id ? `Boss, level ${levelOf(m, now)}` : `${SPECIES[m.source].name}, level ${levelOf(m, now)}`, projectName(m.project), age(now - m.born)].filter(Boolean).join(' · ')));
    b.append(el('span', `dot ${m.source}`), text);
    b.addEventListener('click', () => pick(m.id));
    li.append(b);
    return li;
  }));
  ui.empty.textContent = siege.alive.length ? '' : siege.at
    ? 'No monsters. Every check passes, no blocker is open, every question is answered and no two agents share files.'
    : 'Scanning your apps for problems…';

  // The fallen: a count per kind, then the latest kills.
  ui.fallenTitle.textContent = siege.fallen.length ? `Fallen (${siege.fallen.length})` : 'Fallen';
  ui.bestiary.replaceChildren(...SOURCES.map((s) => {
    const li = el('li', 'beast');
    li.append(el('span', `dot ${s}`), el('span', '', `${score.bySpecies[s]} ${score.bySpecies[s] === 1 ? SPECIES[s].name : SPECIES[s].plural}`));
    li.title = `From ${SPECIES[s].from}, in ${SPECIES[s].app}`;
    return li;
  }));
  ui.fallen.replaceChildren(...[...siege.fallen].reverse().slice(0, 30).map((f) => {
    const li = el('li');
    li.append(el('span', `dot ${f.source}`), el('span', 'fallen-text', f.title), el('span', '', `in ${age(f.slain - f.born)}`), el('span', 'pts', `+${f.points}`));
    li.title = `${f.boss ? 'Boss' : SPECIES[f.source].name}, level ${f.level}, fixed ${new Date(f.slain).toLocaleString()}`;
    return li;
  }));

  renderSources();
  renderCard();
}

const projectName = (p: string) => (p ? p.replace(/\.git$/i, '').replace(/\/+$/, '').split('/').pop() ?? p : '');

function renderSources(): void {
  ui.sources.replaceChildren(...SOURCES.map((s) => {
    const li = el('li', 'source'), st = status?.[s];
    li.append(el('span', 'source-name', SPECIES[s].app));
    const state = el('span', `source-state${st && !st.ok ? ' off' : ''}`,
      !st ? 'Not scanned yet' : st.ok ? (st.count ? `${plural(st.count, SPECIES[s].name, SPECIES[s].plural)}` : 'All clear') : st.reason);
    li.append(state);
    return li;
  }));
}

// --- The picked monster ---

function pick(id: string | undefined): void {
  if (id !== picked) { stopScout(); ui.status.textContent = ''; ui.status.classList.remove('bad'); }
  picked = id;
  scene.pick(id);
  render();
}

const HOW: Record<Source, string> = {
  check: 'Dies when the pull request\'s checks pass, or it is merged or closed. PR radar says so at its next refresh.',
  blocker: 'Dies when the blocker note is closed in Handoff notes.',
  question: 'Dies when you answer the question in Ask-me desk, or the agent withdraws it.',
  collision: 'Dies when one of the two agents clears its intent on Crew radio, or the intent runs out.',
};

function renderCard(): void {
  const m = siege.alive.find((x) => x.id === picked);
  ui.card.classList.toggle('hidden', !m);
  if (!m) return;
  const now = Date.now(), boss = bossOf(siege.alive, now)?.id === m.id;
  ui.card.className = `card ${m.source}`;
  ui.kind.textContent = `${boss ? 'Boss ' : ''}${SPECIES[m.source].name}, level ${levelOf(m, now)}`;
  ui.title.textContent = m.title;
  ui.meta.textContent = [`From ${SPECIES[m.source].from}`, projectName(m.project), m.file ?? m.place, `standing ${age(now - m.born)}`].filter(Boolean).join(' · ');
  // (the detail starts with the title when the whole text fit in it: show only what it adds)
  ui.detail.textContent = m.detail.startsWith(m.title) ? m.detail.slice(m.title.length).trim() : m.detail;
  ui.how.textContent = HOW[m.source];
  ui.goto.classList.toggle('hidden', !(m.file ?? m.place));
  ui.openPr.classList.toggle('hidden', !m.url);
}

ui.goto.addEventListener('click', async () => {
  const m = siege.alive.find((x) => x.id === picked);
  const where = m?.file ?? m?.place;
  if (!m || !where) return;
  ui.goto.disabled = true;
  say('Asking Code city…');
  try {
    const r = (await window.lobby.tools.call('code-city', 'go_to_file', { path: where, ...(m.project ? { project: m.project } : {}), why: `${SPECIES[m.source].name}: ${m.title}`.slice(0, 140) })) as { ok?: boolean; path?: string; reason?: string } | null;
    if (r?.ok) say(`Code city points at ${r.path ?? where}. Open Code city to fly there.`);
    else say(r?.reason ?? 'Code city could not find that file.', true);
  } catch (e) {
    say(e instanceof Error && /may not use/i.test(e.message) ? 'Allow "Code city" in this app\'s settings first.' : 'Code city is not installed, or did not answer.', true);
  } finally {
    ui.goto.disabled = false;
  }
});

ui.openPr.addEventListener('click', async () => {
  const m = siege.alive.find((x) => x.id === picked);
  if (m?.url && !(await window.lobby.openLink(m.url))) say('The link could not be opened.', true);
});

function say(text: string, bad = false): void {
  ui.status.textContent = text;
  ui.status.classList.toggle('bad', bad);
}

// --- The scout: a read-only agent task that reads the project and writes a short battle plan ---

let scoutTask: string | undefined;
let folders: Map<string, string> | undefined;

async function readFolders(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const p of await window.lobby.sessions.projects().catch(() => [])) {
    const place = p.places.find((x) => !x.worktree) ?? p.places[0];
    if (place) { out.set(projectKey(p.name), place.folder); out.set(projectKey(place.folder), place.folder); }
  }
  return out;
}

const SCOUT_PROMPT = [
  'You are the scout in City siege, a game where each real problem in the person\'s work is a monster on their city.',
  'The problem is described in the data below. Find where it most likely lives and how to beat it.',
  'Write a short battle plan of at most 120 words: the files most likely involved, then the first two steps to fix it.',
  'Plain sentences, no headings. Read only; change nothing.',
  'If you can name the one file to start in, also call the go_to_file tool of Code city with that file, so the person sees it.',
].join(' ');

ui.scout.addEventListener('click', async () => {
  const m = siege.alive.find((x) => x.id === picked);
  if (!m) return;
  if (scoutTask) return;
  folders ??= await readFolders();
  if (folders.size === 0) {
    // (no project list yet: ask once, from this click; the next click sends the scout with the project to read)
    const yes = await window.lobby.permissions.request(['agent-read', 'agent-projects']).catch(() => false);
    folders = yes ? await readFolders() : new Map();
    if (yes && folders.size) { say('Allowed. Press Send a scout to send it.'); return; }
    if (!yes) say('Without reading your projects, the scout works from the problem alone.');
  }
  const folder = m.project ? folders.get(projectKey(m.project)) : undefined;
  say('');
  ui.plan.classList.remove('hidden');
  ui.planText.textContent = 'The scout sets out…';
  ui.planStop.classList.remove('hidden');
  const data = JSON.stringify({ kind: SPECIES[m.source].from, app: SPECIES[m.source].app, project: m.project, title: m.title, detail: m.detail, file: m.file ?? m.place, url: m.url, standingFor: age(Date.now() - m.born) });
  const prompt = folder ? `${SCOUT_PROMPT} The project is the folder ${folder}.` : SCOUT_PROMPT;
  const answer: string[] = [];
  let top = -1;
  const started = await window.lobby.agent.run({ prompt, data, ...(folder ? { project: folder } : {}) }, (e) => {
    if (e.type === 'text') {
      const n = e.message ?? 0;
      if (n > top) { top = n; answer.length = 0; }
      if (n === top) answer.push(e.text);
      ui.planText.textContent = answer.join('') || 'The scout is looking…';
    } else {
      scoutTask = undefined;
      ui.planStop.classList.add('hidden');
      if (e.outcome === 'failed') ui.planText.textContent = e.reason ?? 'The scout did not come back.';
      else if (e.outcome === 'cancelled') ui.planText.textContent = answer.join('') || 'Called back.';
    }
  });
  if (!started.ok) {
    ui.planText.textContent = started.reason;
    ui.planStop.classList.add('hidden');
    return;
  }
  scoutTask = started.taskId;
});

function stopScout(): void {
  if (scoutTask) void window.lobby.agent.cancel(scoutTask);
  scoutTask = undefined;
  ui.plan.classList.add('hidden');
}
ui.planStop.addEventListener('click', () => { if (scoutTask) void window.lobby.agent.cancel(scoutTask); });
$('.card-close').addEventListener('click', () => pick(undefined));

// --- Scanning ---

let scanning = false, again = false, unseen = false;
async function scan(): Promise<void> {
  if (unseen) return;
  if (scanning) { again = true; return; }
  scanning = true;
  ui.scan.disabled = true;
  try {
    const first = siege.at === 0;
    const turn = await siegeTurn();
    siege = turn.siege;
    skyline = turn.skyline;
    status = turn.status;
    render({ landed: turn.landed, slain: turn.slain });
    announce(first ? [] : turn.landed, turn.slain);
  } catch (e) {
    ui.readAt.textContent = e instanceof Error ? e.message : 'The scan failed.';
  } finally {
    scanning = false;
    ui.scan.disabled = false;
    if (again) { again = false; void scan(); }
  }
}

let bannerTimer = 0;
function announce(landed: Monster[], slain: Fallen[]): void {
  const words: string[] = [];
  if (slain.length) {
    const pts = slain.reduce((n, f) => n + f.points, 0);
    words.push(slain.some((f) => f.boss) ? `The boss falls! +${pts}` : `${plural(slain.length, 'monster falls', 'monsters fall')}. +${pts}`);
  }
  if (landed.length) words.push(`${plural(landed.length, 'monster lands', 'monsters land')}.`);
  if (!words.length) return;
  ui.banner.textContent = words.join(' ');
  clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => { ui.banner.textContent = ''; }, 4000);
}

// Another frame (the widget, or a page in another window) scanned: show what it kept.
async function reload(): Promise<void> {
  const [s, kept] = await Promise.all([readSiege(), readKept()]);
  const had = new Set(siege.alive.map((m) => m.id));
  const now = new Set(s.alive.map((m) => m.id));
  const slain = s.fallen.filter((f) => had.has(f.id) && !now.has(f.id) && f.slain >= siege.at);
  const landed = s.alive.filter((m) => !had.has(m.id));
  siege = s;
  skyline = kept.skyline ?? skyline;
  status = kept.status ?? status;
  render({ landed: siege.at ? landed : [], slain });
}

let soon = 0;
const scanSoon = () => { clearTimeout(soon); soon = window.setTimeout(() => void scan(), 600); };

ui.scan.addEventListener('click', () => void scan());
ui.share.addEventListener('click', async () => {
  const yes = await window.lobby.permissions.request(['outside-tools']).catch(() => false);
  ui.shareStatus.textContent = yes ? 'Your agent sessions outside Lobby can now call list_monsters.' : 'Not shared. You can switch it on in Lobby\'s settings.';
});
onNews(scanSoon, () => { if (!scanning) void reload(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scanSoon(); });
setInterval(() => { if (document.visibilityState === 'visible') void scan(); }, 60_000);
// (the clock moves even with nothing new: monsters age, and the boss may rise)
setInterval(() => { if (document.visibilityState === 'visible' && !scanning) render(); }, 30_000);
window.addEventListener('pagehide', stopScout);

void (async () => {
  const [s, kept] = await Promise.all([readSiege(), readKept()]);
  siege = s;
  skyline = kept.skyline;
  status = kept.status;
  render();
  // (a page Lobby loads unseen for a tool call only answers it, without asking every other app)
  unseen = (await window.lobby.surface?.().catch(() => 'page')) === 'background';
  await scan();
})();

// (for the end-to-end tests: where a monster stands on the canvas)
(window as unknown as { siegeSpot: (id: string) => { x: number; y: number } | undefined }).siegeSpot = (id) => scene.spotOf(id);
