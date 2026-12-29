// The game's page: pick a project and read its city with git, then play rounds of five. Each round the camera flies
// to a building with no name, the person's agent writes a clue, and the person picks the file from four. Every
// piece of text from git, Lobby or the agent goes on the page with textContent.
import { lastOf } from './folders';
import { NOT_GIT, diffArgs, diffPurpose, logArgs, logPurpose, parseList, parseLog, parseTree, treeArgs, treePurpose, type FileEntry } from './git';
import { CLUE_PROMPT, baseName, clueData, decoys, folderOf, mask, parseClues, pickTargets, points, rank, shuffle, type Clue, type Rand, type Target } from './game';
import { plan } from './layout';
import { CityMap } from './map';
import { announce, keep, queuedFor, readCity, readHistory, readQueue, readStats, saveCity, saveGame, saveRound, serveTools, toLearn, type Round } from './store';

// The tools first, before anything waits, so they are registered even when the page is loaded unseen for a call.
serveTools();

const lobby = window.lobby;
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const select = $<HTMLSelectElement>('.project'), readBtn = $<HTMLButtonElement>('.read'), playBtn = $<HTMLButtonElement>('.play');
const meta = $('.city-meta'), best = $('.best'), notice = $('.notice'), mapEmpty = $('.map-empty'), legend = $('.map-legend');
const intro = $('.intro'), roundBox = $('.round'), clueEl = $('.clue'), whyNote = $('.why-note'), choicesEl = $('.choices');
const hintBtn = $<HTMLButtonElement>('.hint'), quitBtn = $<HTMLButtonElement>('.quit'), reveal = $('.reveal'), verdict = $('.verdict'), about = $('.about');
const hintText = $('.hint-text'), flew = $('.flew'), nextBtn = $<HTMLButtonElement>('.next'), over = $('.over'), learn = $('.learn'), learnList = $('.learn-list');

interface Place { folder: string; name: string; label: string }
interface City { folder: string; name: string; files: FileEntry[]; recent: Map<string, number>; pending: Set<string>; at: number }
interface Game {
  folder: string; name: string; targets: Target[]; choices: string[][]; clues: Map<number, Clue>;
  i: number; score: number; streak: number; right: number; hint: boolean; answered?: string;
  taskId?: string; text: string; message: number; done: boolean; failed?: string;
}

const map = new CityMap($<HTMLCanvasElement>('.map'));
let places: Place[] = [];
let city: City | undefined;
let game: Game | undefined;
let reading = false;
// Saves run one after another, so the game's total never reads the stats before the last round's save.
let saving: Promise<unknown> = Promise.resolve();
const queueSave = <T>(job: () => Promise<T>): Promise<T> => { const p = saving.then(job, job); saving = p.catch(() => undefined); return p; };
const rand: Rand = Math.random;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

function say(text: string, kind: 'info' | 'warning' | 'danger' = 'info', buttons: { text: string; go: () => void; primary?: boolean }[] = []) {
  notice.hidden = false;
  notice.className = `notice c-callout ${kind === 'info' ? '' : kind}`;
  notice.replaceChildren(el('span', 'grow', text), ...buttons.map((b) => { const x = el('button', `c-btn${b.primary ? ' primary' : ''}`, b.text); x.type = 'button'; x.addEventListener('click', b.go); return x; }));
}
const unsay = () => { notice.hidden = true; notice.replaceChildren(); };
function allow(text: string, perms: string[], again: () => void) {
  say(text, 'warning', [
    { text: 'Open settings', go: () => void lobby.openSettings() },
    { text: 'Allow', primary: true, go: async () => { if (await lobby.permissions.request(perms).catch(() => false)) { unsay(); again(); } } },
  ]);
}

async function loadProjects() {
  let projects: Project[] = [];
  try { projects = await lobby.sessions.projects(); } catch { projects = []; }
  places = projects.flatMap((p) => p.places.map((pl) => ({ folder: pl.folder, name: p.name, label: p.places.length > 1 ? `${p.name} · ${pl.branch ?? lastOf(pl.folder)}` : p.name })));
  select.replaceChildren(...places.map((p) => { const o = el('option', '', p.label); o.value = p.folder; return o; }));
  const last = (await lobby.state.get('last').catch(() => undefined)) as string | undefined;
  if (last && places.some((p) => p.folder === last)) select.value = last;
  if (!places.length) {
    mapEmpty.hidden = false;
    mapEmpty.textContent = 'No projects yet. Once an agent has worked in a git repository with Lobby watching, it shows up here.';
    allow('Lost in the city lists the projects your agents work in, and has your agent read the file of each round. Allow it to read your projects with your agent.', ['agent-projects'], () => void start());
  }
}

const place = () => places.find((p) => p.folder === select.value);

async function showCity(folder: string) {
  const got = await readCity(folder).catch(() => undefined);
  const p = places.find((x) => x.folder === folder);
  city = got ? { folder, name: p?.name ?? got.kept.name, files: got.files, recent: got.recent, pending: got.pending, at: got.kept.at } : undefined;
  draw();
  if (!city) return;
  map.setCity(plan(city.files, 1600, 1000), city.recent, city.pending);
}

// Reads a project with git: its files, what changed in the last two weeks, and what is not committed yet. Lobby asks
// before each command, unless the person chose to always run it.
async function read(folder: string, name: string): Promise<boolean> {
  if (reading) return false;
  reading = true;
  unsay();
  draw();
  try {
    const run = async (argv: string[], purpose: string) => {
      const r = await lobby.commands.run(argv, { purpose, timeoutMs: 60_000 }).catch((e: unknown) => ({ ok: false as const, reason: (e as Error).message }));
      if (!r.ok) {
        if (/switched off/i.test(r.reason)) allow('Lost in the city runs git to read your project, and Lobby has commands switched off for it.', ['commands'], () => void read(folder, name));
        else if (!/chose not to run/i.test(r.reason)) say(r.reason, 'danger');
        return undefined;
      }
      return r;
    };
    const tree = await run(treeArgs(folder), treePurpose(name));
    if (!tree) return false;
    if (tree.code !== 0) { say(NOT_GIT.test(tree.stderr) ? `${name} isn't a git repository with a commit yet, so there is no city to read.` : `git couldn't list the files of ${name}.`, 'danger'); return false; }
    const files = parseTree(tree.stdout);
    if (tree.truncated) say(`${name} has more files than Lobby passes back at once, so only part of the city was read.`, 'warning');
    const log = await run(logArgs(folder), logPurpose(name));
    if (!log) return false;
    const diff = await run(diffArgs(folder), diffPurpose(name));
    if (!diff) return false;
    const kept = keep(folder, name, files, log.code === 0 ? parseLog(log.stdout) : new Map(), diff.code === 0 ? parseList(diff.stdout) : []);
    try { await saveCity(kept); } catch { say('Lost in the city couldn\'t keep this city: its saved state is full.', 'warning'); }
    reading = false;
    await showCity(folder);
    return true;
  } finally {
    reading = false;
    draw();
  }
}

// Play: reads the city first when it was never read, picks five buildings, and has the person's agent write the five
// clues in one task. Round one starts as soon as its clue is in. Lobby starts a task that reads a project only right
// after a click, so a first read (where Lobby may ask about git) ends with "press Play" instead of starting one.
async function play() {
  const p = place();
  if (!p || reading) return;
  if (game?.taskId && !game.done) void lobby.agent.cancel(game.taskId).catch(() => undefined);
  game = undefined;
  if (!city || city.folder !== p.folder) {
    if (await read(p.folder, p.name)) say('The city is read. Press Play to start.');
    return;
  }
  const history = await readHistory();
  const asked = new Set(history.filter((r) => r.folder === p.folder).slice(-30).map((r) => r.path));
  const queued = queuedFor(await readQueue(), p.folder, p.name, city.files);
  const targets = pickTargets(city.files, city.recent, city.pending, queued, asked, Date.now(), rand).filter((t) => map.has(t.path));
  if (targets.length < 2) { say(`${p.name} has too few code files to play on.`, 'warning'); return; }
  const g: Game = { folder: p.folder, name: p.name, targets, choices: targets.map((t) => shuffle([t.path, ...decoys(city!.files, t.path, rand)], rand)), clues: new Map(), i: 0, score: 0, streak: 0, right: 0, hint: false, text: '', message: 0, done: false };
  game = g;
  unsay();
  const started = await lobby.agent.run({ prompt: CLUE_PROMPT, data: clueData(p.folder, targets), project: p.folder }, (e) => {
    if (game !== g) return;
    if (e.type === 'text') {
      // only the highest-numbered message is the answer; what came before is the agent on its way
      const n = e.message ?? 0;
      if (n > g.message) { g.message = n; g.text = ''; }
      if (n === g.message) g.text += e.text;
      for (const [i, c] of parseClues(g.text, targets.length)) if (!g.clues.has(i)) g.clues.set(i, c);
    } else {
      g.done = true;
      for (const [i, c] of parseClues(g.text, targets.length, true)) if (!g.clues.has(i)) g.clues.set(i, c);
      if (e.outcome === 'failed') g.failed = e.reason ?? 'Your agent couldn\'t write the clues. Try again.';
      else if (e.outcome === 'cancelled') g.failed = 'The clues were stopped before they were written.';
      else if (g.clues.size < targets.length) g.failed = 'Your agent didn\'t write a clue for every building.';
    }
    drawRound();
  });
  if (game !== g) return;
  if (!started.ok) {
    game = undefined;
    if (/right after a click/i.test(started.reason)) say('Press Play again to start.', 'info');
    else if (/switched off|not allowed|permission/i.test(started.reason)) allow('Lost in the city has your agent read each building\'s file to write its clue, and that is switched off.', ['agent-read', 'agent-projects'], () => void play());
    else say(started.reason, 'danger');
    draw();
    return;
  }
  g.taskId = started.taskId;
  map.flyTo(targets[0]!.path);
  draw();
}

// A round opens once its clue is in; or, when the task ended having written the others, without one.
const canGuess = (g: Game) => g.clues.has(g.i + 1) || (g.done && g.clues.size > 0);

function guess(path: string) {
  const g = game;
  if (!g || g.answered !== undefined || !canGuess(g)) return;
  const t = g.targets[g.i]!;
  const correct = path === t.path;
  const won = points(correct, g.hint, g.streak);
  g.answered = path;
  g.score += won;
  g.streak = correct ? g.streak + 1 : 0;
  if (correct) g.right++;
  map.reveal(t.path, correct ? undefined : path);
  const c = g.clues.get(g.i + 1);
  const round: Round = { at: Date.now(), project: g.name, folder: g.folder, path: t.path, correct, hint: g.hint, points: won, ...(c ? { about: c.about } : {}), guess: path };
  void queueSave(() => saveRound(round)).then(() => drawLearn(), () => undefined);
  void announce('round-scored', { project: g.name, path: t.path, correct, points: won, streak: g.streak, hint: g.hint });
  // Code city flies to the answer too, when it is installed and its page is open (it labels the file, so only now).
  if (typeof lobby.tools?.call === 'function') {
    lobby.tools.call('code-city', 'go_to_file', { path: t.path, project: g.folder, why: correct ? 'You named it in Lost in the city' : 'The one you missed in Lost in the city' })
      .then((r) => { if (game === g && (r as { ok?: boolean } | null)?.ok) flew.hidden = false; }, () => undefined);
  }
  drawRound();
}

async function next() {
  const g = game;
  if (!g || g.answered === undefined) return;
  if (g.i + 1 >= g.targets.length) return finish();
  g.i++;
  g.answered = undefined;
  g.hint = false;
  flew.hidden = true;
  map.flyTo(g.targets[g.i]!.path);
  drawRound();
}

async function finish() {
  const g = game;
  if (!g) return;
  const { stats, best: isBest } = await queueSave(() => saveGame(g.score)).catch(() => ({ stats: undefined, best: false }));
  void announce('game-over', { project: g.name, score: g.score, rounds: g.targets.length, correct: g.right, best: isBest });
  if (g.taskId && !g.done) void lobby.agent.cancel(g.taskId).catch(() => undefined);
  game = undefined;
  void drawBest();
  map.overview();
  over.hidden = false;
  $('.over-score').textContent = `${g.score} points · ${g.right} of ${g.targets.length} right`;
  $('.over-rank').textContent = isBest ? `${rank(g.score)}. A new best!` : `${rank(g.score)}${stats ? `. Your best is ${stats.best}.` : '.'}`;
  draw();
}

// The board on the right: before a game, the intro; in a game, the round; after one, the score.
function drawRound() {
  const g = game;
  roundBox.hidden = !g;
  hintText.hidden = !!g;
  intro.hidden = !!g || !over.hidden;
  ($('.s-round .n')).textContent = g ? `${g.i + 1}/${g.targets.length}` : '–';
  ($('.s-score .n')).textContent = String(g?.score ?? 0);
  ($('.s-streak .n')).textContent = String(g?.streak ?? 0);
  if (!g) return;
  const t = g.targets[g.i]!, c = g.clues.get(g.i + 1);
  const open = canGuess(g);
  clueEl.classList.toggle('waiting', !c && !open);
  clueEl.textContent = c ? mask(c.clue, t.path) : open ? 'Your agent wrote no clue for this one. Guess from where it stands in the city.' : g.failed ?? 'Your agent is reading the file and writing a clue…';
  clueEl.classList.toggle('failed', !open && !!g.failed);
  whyNote.textContent = t.why === 'asked' ? `An agent asked you to learn this one${t.note ? `: ${t.note}` : '.'}` : t.why === 'uncommitted' ? 'An agent is editing it now.' : t.why === 'recent' ? 'Changed in the last two weeks.' : '';
  const choices = g.choices[g.i]!;
  choicesEl.replaceChildren(...choices.map((path, k) => {
    const b = el('button', 'choice');
    b.type = 'button';
    b.dataset.path = path;
    b.disabled = !open || g.answered !== undefined;
    b.append(el('span', 'choice-key', String(k + 1)), el('span', 'choice-name', baseName(path)), el('span', 'choice-dir', folderOf(path) || '(top)'));
    if (g.answered !== undefined) b.classList.add(path === t.path ? 'right' : path === g.answered ? 'wrong' : 'dim');
    b.addEventListener('click', () => guess(path));
    return b;
  }));
  hintBtn.disabled = !open || g.hint || g.answered !== undefined;
  hintBtn.textContent = g.hint ? `Folder: ${folderOf(t.path) || '(top of the project)'}` : 'Hint: show its folder';
  reveal.hidden = g.answered === undefined;
  if (g.answered !== undefined) {
    const right = g.answered === t.path;
    verdict.className = `verdict ${right ? 'yes' : 'no'}`;
    verdict.textContent = right ? `Right: ${t.path}  +${points(true, g.hint, g.streak - 1)}` : `It was ${t.path}`;
    about.textContent = c?.about ?? '';
    nextBtn.textContent = g.i + 1 >= g.targets.length ? 'See the score' : 'Next building';
  }
  if (g.failed && !open) {
    say(g.failed, 'danger', [{ text: 'Try again', primary: true, go: () => void play() }]);
  }
}

const changedCount = (c: City) => new Set([...c.recent.keys(), ...c.pending]).size;

function draw() {
  const p = place();
  readBtn.disabled = !p || reading;
  readBtn.textContent = reading ? 'Reading…' : city && city.folder === p?.folder ? 'Read again' : 'Read the city';
  playBtn.disabled = !p || reading;
  playBtn.textContent = game ? 'New game' : 'Play';
  select.disabled = reading || !places.length;
  const shown = city && city.folder === p?.folder;
  meta.textContent = shown ? `${plural(city!.files.length, 'file')} · ${changedCount(city!)} changed lately · read ${ago(city!.at)}` : '';
  mapEmpty.hidden = !!shown || !places.length;
  if (!shown && places.length) mapEmpty.textContent = reading ? 'Reading the city…' : 'Press Play, or Read the city, to see this project from the air. Lobby asks before git runs.';
  legend.hidden = !shown;
  drawRound();
}

async function drawBest() {
  const s = await readStats().catch(() => undefined);
  best.textContent = s && s.games ? `Best ${s.best}` : '';
}

async function drawLearn() {
  const list = toLearn(await readHistory().catch(() => [])).slice(0, 8);
  learn.hidden = !list.length;
  learnList.replaceChildren(...list.map((r) => {
    const li = el('li', 'learn-item');
    li.append(el('span', 'learn-path', r.path), el('span', 'learn-about', r.about ? `${r.about}` : r.project));
    li.title = r.project;
    return li;
  }));
}

select.addEventListener('change', () => { if (game?.taskId && !game.done) void lobby.agent.cancel(game.taskId).catch(() => undefined); game = undefined; over.hidden = true; void lobby.state.set('last', select.value).catch(() => undefined); void showCity(select.value); });
readBtn.addEventListener('click', () => { const p = place(); if (p) void read(p.folder, p.name); });
playBtn.addEventListener('click', () => { over.hidden = true; void play(); });
$('.again').addEventListener('click', () => { over.hidden = true; void play(); });
hintBtn.addEventListener('click', () => { if (!game || game.answered !== undefined) return; game.hint = true; map.hint(game.targets[game.i]!.path); drawRound(); });
nextBtn.addEventListener('click', () => void next());
quitBtn.addEventListener('click', () => void finish());
document.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (!game || e.metaKey || e.ctrlKey || e.altKey || tag === 'SELECT') return;
  const k = Number(e.key);
  if (k >= 1 && k <= 4 && game.answered === undefined) { const path = game.choices[game.i]?.[k - 1]; if (path) guess(path); }
  // (Enter on the focused Next button is its own click; on any other, such as Play, it means Next, never a new game)
  else if ((e.key === 'Enter' || e.key === ' ') && e.target !== nextBtn && game.answered !== undefined) { e.preventDefault(); void next(); }
  else if (e.key.toLowerCase() === 'h' && !hintBtn.disabled) hintBtn.click();
});
window.addEventListener('pagehide', () => { if (game?.taskId && !game.done) void lobby.agent.cancel(game.taskId).catch(() => undefined); });

async function start() {
  await loadProjects();
  if (place()) await showCity(select.value);
  draw();
  void drawBest();
  void drawLearn();
}
void start();
