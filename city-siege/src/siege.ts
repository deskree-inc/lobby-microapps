// The rules of the siege, with no reading or drawing in them: what each real problem becomes as a monster, how a
// monster grows with age, which one is the boss, what killing one is worth, and how the city's health falls. The
// page, the widget and the tool all keep to these, and the unit tests run them as they are.

/** Where a monster comes from: a failing check (PR radar), a blocker note (Handoff notes), an open question
 *  (Ask-me desk) or two agents in the same files (Crew radio). */
export type Source = 'check' | 'blocker' | 'question' | 'collision';
export const SOURCES: readonly Source[] = ['check', 'blocker', 'question', 'collision'];

/** Each kind of monster, as the person meets it. */
export const SPECIES: Record<Source, { name: string; plural: string; from: string; app: string; color: string }> = {
  check: { name: 'Redcap', plural: 'Redcaps', from: 'a failing check', app: 'PR radar', color: '#ff5a4e' },
  blocker: { name: 'Wallbug', plural: 'Wallbugs', from: 'a blocker note', app: 'Handoff notes', color: '#e0a33a' },
  question: { name: 'Askling', plural: 'Asklings', from: 'an open question', app: 'Ask-me desk', color: '#5aa8ff' },
  collision: { name: 'Twinhorn', plural: 'Twinhorns', from: 'two agents in the same files', app: 'Crew radio', color: '#b57cff' },
};

/** A real problem as one read finds it. `id` stays the same from one read to the next while the problem lasts. */
export interface Sighting {
  id: string;
  source: Source;
  /** The project, as the source names it: a folder, owner/name or a name. Empty when it names none. */
  project: string;
  title: string;
  detail: string;
  /** A file the problem points at, when one is known. */
  file?: string;
  /** A folder it points at, when it names a folder and no file. */
  place?: string;
  url?: string;
  urgent?: boolean;
  /** When the problem began, as its source says, in ms. */
  since?: number;
}

/** A monster on the city: a sighting, and when it landed. */
export interface Monster extends Sighting { born: number; seen: number }

/** A monster that died because its problem was fixed. */
export interface Fallen { id: string; source: Source; project: string; title: string; born: number; slain: number; level: number; boss: boolean; points: number }

export interface Siege { v: 1; alive: Monster[]; fallen: Fallen[]; at: number }
export const EMPTY: Siege = { v: 1, alive: [], fallen: [], at: 0 };
export const MAX_FALLEN = 300;
export const MAX_ALIVE = 200;

const HOUR = 3_600_000;
export const BOSS_AGE = 24 * HOUR;
export const QUICK = HOUR;

// --- Projects and files ---

/** A project's short name, the key districts go by: the last part of a folder or of owner/name, in lower case. */
export function projectKey(project: string): string {
  const parts = project.trim().replace(/\\/g, '/').replace(/\.git$/i, '').split('/').filter(Boolean);
  return (parts.pop() ?? '').toLowerCase();
}

const EXT = /\.(tsx?|jsx?|mjs|cjs|json|md|css|scss|html?|py|go|rs|rb|java|kt|swift|c|h|cc|cpp|hpp|cs|php|ya?ml|toml|sh|sql|vue|svelte|lock|txt|xml|gradle|ex|exs|dart|lua|zig)$/i;
const PATHLIKE = /(?:^|[\s"'`(\[])((?:\.{0,2}\/)?(?:[\w@.-]+\/)*[\w@-][\w@.-]*\.[A-Za-z][A-Za-z0-9]{0,7})(?=$|[\s"'`)\],:;!?]|\.(?:\s|$))/g;

/** The first file a piece of text names, such as `src/auth/login.ts` or `page.css`, or undefined. A word with a dot
 *  counts only with a slash in it or a known file ending, so "e.g." and "v1.2" are not files. */
export function fileIn(text: string): string | undefined {
  for (const m of text.matchAll(PATHLIKE)) {
    const p = m[1].replace(/^\.\//, '');
    if (/^\d+(\.\d+)+$/.test(p) || /^https?:/i.test(p)) continue;
    if (EXT.test(p)) return p;
  }
  return undefined;
}

/** Whether a path looks like a file rather than a folder. */
export const looksLikeFile = (p: string) => EXT.test(p) || /\/[^/]+\.[A-Za-z0-9]{1,8}$/.test(p) || /^[^/]+\.[A-Za-z][A-Za-z0-9]{0,7}$/.test(p);

/** Whether two ways of writing a file name the same one: equal, or one ends with the other at a slash. */
export function sameFile(a: string, b: string): boolean {
  const x = a.replace(/^\.?\//, '').toLowerCase(), y = b.replace(/^\.?\//, '').toLowerCase();
  if (!x || !y) return false;
  return x === y || x.endsWith('/' + y) || y.endsWith('/' + x);
}

// --- Reading what the other apps give back ---
// Each one's value came from another microapp: anything not in the shape expected is left out.

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 400) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
const time = (v: unknown) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : undefined; };
const list = (v: unknown, key: string) => (isObj(v) && Array.isArray(v[key]) ? (v[key] as unknown[]).filter(isObj) : []);

/** PR radar's list_prs, filter "failing": one Redcap per pull request with failing checks. */
export function fromPrs(value: unknown): Sighting[] {
  return list(value, 'prs').filter((p) => p.checks === 'failing' && typeof p.number === 'number').map((p) => {
    const repo = str(p.repo, 140), checks = Array.isArray(p.failingChecks) ? p.failingChecks.map((c) => str(c, 80)).filter(Boolean) : [];
    const url = str(p.url, 400);
    return {
      id: `check:${repo.toLowerCase()}#${p.number}`, source: 'check' as const, project: repo,
      title: `#${p.number} ${str(p.title, 200)}`,
      detail: checks.length ? `Failing: ${checks.slice(0, 6).join(', ')}${checks.length > 6 ? ` and ${checks.length - 6} more` : ''}` : 'Checks are failing.',
      ...(url.startsWith('https://') ? { url } : {}),
    };
  });
}

/** Handoff notes' list_notes, kind "blocker": one Wallbug per open blocker. */
export function fromNotes(value: unknown): Sighting[] {
  return list(value, 'notes').filter((n) => n.kind === 'blocker' && typeof n.id === 'string' && n.closed === undefined).map((n) => {
    const text = str(n.text, 2000), file = fileIn(text), by = str(n.by, 80);
    return {
      id: `note:${str(n.id, 40)}`, source: 'blocker' as const, project: str(n.project),
      title: text.length > 90 ? text.slice(0, 89) + '…' : text, detail: by ? `${text}\n— ${by}` : text,
      ...(file ? { file } : {}), ...(time(n.written) ? { since: time(n.written) } : {}),
    };
  });
}

/** Ask-me desk's list_questions: one Askling per open question. An urgent one is fiercer. */
export function fromQuestions(value: unknown): Sighting[] {
  return list(value, 'questions').filter((q) => q.status === 'open' && typeof q.id === 'string').map((q) => {
    const text = str(q.question, 1000), file = fileIn(`${text} ${str(q.assumption)} `), by = str(q.by, 80);
    const assumption = str(q.assumption);
    return {
      id: `question:${str(q.id, 40)}`, source: 'question' as const, project: str(q.project),
      title: text.length > 90 ? text.slice(0, 89) + '…' : text,
      detail: [text, assumption ? `Meanwhile: ${assumption}` : '', by ? `— ${by}` : ''].filter(Boolean).join('\n'),
      ...(file ? { file } : {}), ...(q.urgent === true ? { urgent: true } : {}), ...(time(q.asked) ? { since: time(q.asked) } : {}),
    };
  });
}

/** Crew radio's who_is_touching with no paths: one Twinhorn per collision between two agents. */
export function fromCrew(value: unknown): Sighting[] {
  return list(value, 'collisions').map((c) => {
    const two = Array.isArray(c.between) ? c.between.filter(isObj) : [];
    const where = Array.isArray(c.where) ? c.where.map((w) => str(w, 200)).filter(Boolean) : [];
    if (two.length < 2 || where.length === 0) return undefined;
    const pair = two.slice(0, 2).map((i) => ({ agent: str(i.agent, 40) || 'an agent', person: str(i.person, 60) })).sort((x, y) => x.agent.localeCompare(y.agent));
    const who = pair.map((i) => i.agent);
    const project = str(two[0].project, 100) || str(two[1].project, 100);
    const first = where.find((w) => w !== '(whole project)') ?? '';
    const since = Math.max(time(two[0].since) ?? 0, time(two[1].since) ?? 0);
    return {
      id: `collision:${projectKey(project)}:${pair.map((i) => `${i.person}/${i.agent}`).join('+').toLowerCase()}:${where.slice().sort().join(',').toLowerCase()}`, source: 'collision' as const, project,
      title: `${who[0]} and ${who[1]} in ${where.slice(0, 2).join(', ')}`,
      detail: `${pair.map((i) => (i.person ? `${i.agent} (${i.person})` : i.agent)).join(' and ')} both work in ${where.join(', ')}.`,
      ...(first && looksLikeFile(first) ? { file: first } : first ? { place: first } : {}), ...(since ? { since } : {}),
    } satisfies Sighting;
  }).filter((s): s is NonNullable<typeof s> => s !== undefined);
}

// --- The siege, from one read to the next ---

export interface Turn { siege: Siege; landed: Monster[]; slain: Fallen[] }

/** Folds one read into the siege. A problem seen for the first time lands as a monster; one already there keeps
 *  its age and takes the new words; one no longer seen dies, but only when its source was read this time, since a
 *  source that could not be read says nothing about whether its problems were fixed. */
export function advance(prev: Siege, seen: Sighting[], read: ReadonlySet<Source>, now = Date.now()): Turn {
  const before = new Map(prev.alive.map((m) => [m.id, m]));
  const landed: Monster[] = [], alive: Monster[] = [], slain: Fallen[] = [];
  const ids = new Set<string>();
  for (const s of seen) {
    if (ids.has(s.id)) continue;
    ids.add(s.id);
    const old = before.get(s.id);
    if (old) alive.push({ ...s, born: old.born, seen: now });
    else {
      const m: Monster = { ...s, born: Math.min(now, s.since ?? now), seen: now };
      alive.push(m);
      landed.push(m);
    }
  }
  const boss = bossOf(prev.alive, now);
  for (const m of prev.alive) {
    if (ids.has(m.id)) continue;
    if (!read.has(m.source)) { alive.push(m); continue; }
    slain.push(fall(m, now, boss?.id === m.id));
  }
  // (a problem that comes back, such as a note reopened, lands again with a new birth, so id and birth name a kill)
  const fallenKeys = new Set(prev.fallen.map((f) => `${f.id}@${f.born}`));
  const fallen = [...prev.fallen, ...slain.filter((f) => !fallenKeys.has(`${f.id}@${f.born}`))].slice(-MAX_FALLEN);
  alive.sort((a, b) => a.born - b.born);
  return { siege: { v: 1, alive: alive.slice(-MAX_ALIVE), fallen, at: now }, landed, slain };
}

/** A monster's level: 1 when it lands, then one more each time its age doubles (1 h, 3 h, 7 h, 15 h, 31 h...), at
 *  most 9. An urgent question starts one level up. */
export function levelOf(m: Pick<Monster, 'born' | 'urgent'>, now = Date.now()): number {
  const hours = Math.max(0, now - m.born) / HOUR;
  return Math.min(9, 1 + Math.floor(Math.log2(1 + hours)) + (m.urgent ? 1 : 0));
}

/** The boss: the oldest monster, once it has stood a day. */
export function bossOf(alive: readonly Monster[], now = Date.now()): Monster | undefined {
  let oldest: Monster | undefined;
  for (const m of alive) if (!oldest || m.born < oldest.born) oldest = m;
  return oldest && now - oldest.born >= BOSS_AGE ? oldest : undefined;
}

/** What a kill is worth: 10 a level, three times that for the boss, and 10 more when the problem was fixed within
 *  an hour of landing. */
export function pointsFor(level: number, boss: boolean, age: number): number {
  return level * 10 * (boss ? 3 : 1) + (age <= QUICK ? 10 : 0);
}

function fall(m: Monster, now: number, boss: boolean): Fallen {
  const level = levelOf(m, now);
  return { id: m.id, source: m.source, project: m.project, title: m.title, born: m.born, slain: now, level, boss, points: pointsFor(level, boss, now - m.born) };
}

/** The city's health, 100 at peace: each monster takes 3 a level, the boss 20 more. */
export function healthOf(alive: readonly Monster[], now = Date.now()): number {
  const boss = bossOf(alive, now);
  const hurt = alive.reduce((sum, m) => sum + levelOf(m, now) * 3, 0) + (boss ? 20 : 0);
  return Math.max(0, 100 - hurt);
}

export interface Score { points: number; today: number; todayPoints: number; quickest?: Fallen; bosses: number; bySpecies: Record<Source, number> }

/** The score, from the fallen: every point ever, kills today, the quickest fix and the bosses felled. */
export function scoreOf(fallen: readonly Fallen[], now = Date.now()): Score {
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const bySpecies = { check: 0, blocker: 0, question: 0, collision: 0 } as Record<Source, number>;
  let points = 0, today = 0, todayPoints = 0, bosses = 0, quickest: Fallen | undefined;
  for (const f of fallen) {
    points += f.points;
    bySpecies[f.source] = (bySpecies[f.source] ?? 0) + 1;
    if (f.boss) bosses++;
    if (f.slain >= midnight.getTime()) { today++; todayPoints += f.points; }
    if (!quickest || f.slain - f.born < quickest.slain - quickest.born) quickest = f;
  }
  return { points, today, todayPoints, bosses, bySpecies, ...(quickest ? { quickest } : {}) };
}

// --- Words ---

/** "12 min", "3 h", "2 days". */
export function age(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 60) return `${Math.max(1, m)} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h`;
  return `${Math.floor(h / 24)} days`;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
