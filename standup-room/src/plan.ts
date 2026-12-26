// When the team meets next, kept in a folder the team shares (a shared drive, say), so it reaches people who are not
// online at the same time. Lobby's relay keeps nothing and is not used here: the drive carries the files.
//
// Each Lobby writes one file of its own, "Standup schedule/<its id>.json", and reads everyone's. Two people never write
// the same file, so the drive has no conflict to settle. A change counts one up from every change its writer had seen,
// and the highest count is the plan; for two made apart with the same count, the later one, then the higher id, so
// every Lobby picks the same one.
// What a teammate's file holds is other people's words: it is checked here, and shown as text only.

const FOLDER = 1;                  // the second folder lobby.json declares; the first is folder.ts's
const DIR = 'Standup schedule';
const FILES_MAX = 200;             // teammates' files read
const BYTES_MAX = 4096;            // a file larger than this is not one of ours
const NAME_MAX = 32;               // Lobby's own limit for a person's name
const DAY = 86_400_000;

/** A standup still counts as the next one this long after it was to start, for whoever is late. */
export const LATE_MS = 15 * 60_000;
/** How long before a standup people are reminded. Lobby wakes the app every 5 minutes, so it comes 5 to 10 before. */
export const SOON_MS = 10 * 60_000;

export const REPEATS = ['once', 'weekdays', 'weekly'] as const;
export type Repeat = (typeof REPEATS)[number];
/** The first standup, how it repeats, and the time zone it was planned in, whose clock it keeps to all year. */
export type Plan = { at: number; repeat: Repeat; zone: string };
/** One Lobby's latest change: the plan it set, or null when it called the standups off. */
export type Change = { v: 1; id: string; count: number; saved: number; by: string; plan: Plan | null };

const files = () => window.lobby.folders!;
const state = () => window.lobby.state;

// --- when it is ------------------------------------------------------------------------------------------------

export const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const zoneOk = (zone: string) => { try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; } };

// The clock on the wall in a zone at a moment, written as if it were UTC, so days can be counted on it.
function wall(ms: number, zone: string): number {
  const p: Record<string, number> = {};
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(ms)) p[x.type] = Number(x.value);
  return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute);
}
// The moment a zone's clock shows w. The second look corrects a guess made on the other side of a clock change.
function moment(w: number, zone: string): number {
  const first = w - (wall(w, zone) - w);
  return first - (wall(first, zone) - w);
}

/** When the plan's next standup starts, or null when there is none left. */
export function nextOf(plan: Plan | null, now: number): number | null {
  if (!plan) return null;
  if (plan.repeat === 'once') return plan.at + LATE_MS > now ? plan.at : null;
  const start = wall(plan.at, plan.zone);
  // From two days before now, so neither a clock change nor a zone far away skips one.
  for (let i = Math.max(0, Math.floor((now - plan.at) / DAY) - 2), end = i + 12; i <= end; i++) {
    const day = new Date(start + i * DAY).getUTCDay();
    if (plan.repeat === 'weekly' ? i % 7 !== 0 : day === 0 || day === 6) continue;
    const at = moment(start + i * DAY, plan.zone);
    if (at + LATE_MS > now) return at;
  }
  return null;
}

export const timeOf = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** "Today, 10:00 AM", "Tomorrow, 10:00 AM" or "Mon, Dec 28, 10:00 AM", on this person's own clock. */
export function dayAndTime(at: number, now = Date.now()): string {
  const day = (ms: number) => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  const away = Math.round((day(at) - day(now)) / 86_400_000);
  const name = away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : new Date(at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return `${name}, ${timeOf(at)}`;
}

// --- the team's folder -----------------------------------------------------------------------------------------

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v < 8.64e15 - 14 * DAY;
const nameOf = (v: unknown) => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

/** A change read from a file, or null when it is not one. */
export function changeOf(text: string): Change | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isObject(v) || v.v !== 1 || typeof v.id !== 'string' || !/^[0-9a-f]{16}$/.test(v.id)) return null;
  if (!Number.isSafeInteger(v.count) || (v.count as number) < 1 || (v.count as number) > 1e9 || !isTime(v.saved)) return null;
  let plan: Plan | null = null;
  if (v.plan !== null) {
    const p = v.plan;
    if (!isObject(p) || !isTime(p.at) || !REPEATS.includes(p.repeat as Repeat) || typeof p.zone !== 'string' || !zoneOk(p.zone)) return null;
    plan = { at: p.at, repeat: p.repeat as Repeat, zone: p.zone };
  }
  return { v: 1, id: v.id, count: v.count as number, saved: v.saved, by: nameOf(v.by), plan };
}

/** The change everyone goes by. */
export function latest(all: Change[]): Change | null {
  return all.reduce<Change | null>((a, b) => (!a || b.count > a.count || (b.count === a.count && (b.saved > a.saved || (b.saved === a.saved && b.id > a.id))) ? b : a), null);
}

/** Whether this Lobby can give the app a folder at all. */
export const supported = (): boolean => typeof window.lobby.folders?.pick === 'function';

/** Whether the team's folder is picked and switched on, and its own name (never its path). */
export async function status(): Promise<{ ready: boolean; name: string | null }> {
  if (!supported()) return { ready: false, name: null };
  try {
    const f = (await files().list())[FOLDER];
    return { ready: f?.ready === true, name: f?.name ?? null };
  } catch { return { ready: false, name: null }; }
}

/** Opens Lobby's folder dialog. Works only right after a click. */
export async function pick(): Promise<boolean> {
  if (!supported()) return false;
  if ((await files().pick(FOLDER).catch(() => ({ ok: false }))).ok !== true) return false;
  await state().remove(SEEN).catch(() => undefined);   // it may be another team's
  return true;
}

// What each file last held, for when the drive lists a file it cannot open just now: kept online only with no
// connection, or half arrived.
const SEEN = 'team-seen';
async function readAll(): Promise<Change[]> {
  const kept = await state().get(SEEN).catch(() => undefined);
  const was = isObject(kept) ? kept : {};
  // No "Standup schedule" yet reads as no files.
  const list = (await files().entries(FOLDER, DIR).catch(() => [])).filter((e) => e.kind === 'file' && e.name.endsWith('.json') && e.size <= BYTES_MAX).slice(0, FILES_MAX);
  const read = await Promise.all(list.map(async (e) => {
    const text = await files().read(FOLDER, `${DIR}/${e.name}`).catch(() => '');
    const old = was[e.name];
    return [e.name, changeOf(text) ?? (typeof old === 'string' ? changeOf(old) : null)] as const;
  }));
  const seen: Record<string, string> = {};
  for (const [name, c] of read) if (c) seen[name] = JSON.stringify(c);
  if (JSON.stringify(seen) !== JSON.stringify(was)) await state().set(SEEN, seen as never).catch(() => undefined);
  return read.flatMap(([, c]) => (c ? [c] : []));
}

/** What the team goes by now, or null when nobody planned anything or there is no folder. */
export async function current(): Promise<Change | null> {
  return (await status()).ready ? latest(await readAll()) : null;
}

// This Lobby's own id, made once: its file's name.
const ME = 'team-id';
async function myId(): Promise<string> {
  const had = await state().get(ME).catch(() => undefined);
  if (typeof had === 'string' && /^[0-9a-f]{16}$/.test(had)) return had;
  const id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await state().set(ME, id);
  return id;
}

/** Sets the plan for everyone, or calls it off with null. Rejects when it could not be saved. */
export async function save(plan: Plan | null): Promise<Change> {
  const id = await myId();
  const count = Math.max(0, ...(await readAll()).map((c) => c.count)) + 1;
  const mine: Change = { v: 1, id, count, saved: Date.now(), by: await myName(), plan };
  await files().write(FOLDER, `${DIR}/${id}.json`, `${JSON.stringify(mine, null, 2)}\n`);
  return mine;
}

// The name this person last had in a standup: a page learns it only inside one.
const NAME = 'team-name';
const myName = async () => nameOf(await state().get(NAME).catch(() => ''));
export async function calledMe(name: string): Promise<void> {
  if (nameOf(name) && nameOf(name) !== (await myName())) await state().set(NAME, nameOf(name)).catch(() => undefined);
}

// --- reminders ------------------------------------------------------------------------------------------------

const REMIND = 'remind';           // whether this person turned reminders on
const REMINDED = 'reminded';       // the start of the standup they were last reminded of
export const reminding = async () => (await state().get(REMIND).catch(() => undefined)) === true;

/** Asks Lobby to turn reminders on. Works only right after a click. */
export async function askToRemind(): Promise<boolean> {
  const on = await window.lobby.permissions.request(['notifications', 'background']).catch(() => false);
  if (on) await state().set(REMIND, true).catch(() => undefined);
  return on;
}
export const stopReminding = () => state().set(REMIND, false).catch(() => undefined);

/** On each wake: reminds this person once of a standup about to start, or just started. */
export async function remind(now = Date.now()): Promise<boolean> {
  if (!(await reminding())) return false;
  const c = await current();
  const at = nextOf(c?.plan ?? null, now);
  if (at === null || at - now > SOON_MS) return false;
  if ((await state().get(REMINDED).catch(() => undefined)) === at) return false;
  // Already in a standup: nothing to be reminded of.
  if (await window.lobby.shared.current().catch(() => undefined)) return false;
  await state().set(REMINDED, at).catch(() => undefined);
  const min = Math.round((at - now) / 60_000);
  const body = min > 0 ? `It starts in ${min} ${min === 1 ? 'minute' : 'minutes'}.` : min === 0 ? 'It starts now.' : `It was to start ${-min} ${min === -1 ? 'minute' : 'minutes'} ago.`;
  const { ok } = await window.lobby.notify({ title: `Standup at ${timeOf(at)}`, body }).catch(() => ({ ok: false }));
  // Notifications were switched off in Lobby's settings: the button offers to turn reminders on again.
  if (!ok) await stopReminding();
  return ok;
}

/** Listens for Lobby's wakes. With the widget and the page both open, both are woken: the widget waits for the page. */
export function onWake(): void {
  if (typeof window.lobby.onWake !== 'function') return;
  window.lobby.onWake(() => {
    void (async () => {
      const where = await window.lobby.surface?.().catch(() => undefined);
      if (where === 'widget') await new Promise((r) => setTimeout(r, 3000));
      await remind();
    })();
  });
}
