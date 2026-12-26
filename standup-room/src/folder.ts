// The folder finished standups are saved in, when the person picked one: the first folder lobby.json
// declares (the second is the team's, in plan.ts). Each standup is a folder of its own there, named by its day and time, with three Markdown files:
// summary.md, transcript.md and tasks.md. They are the person's files: they stay when Standup room or Lobby goes.
// Without a folder, or on a Lobby that cannot give a page one, standups are kept in Lobby's state alone (past.ts).

import { docsOf, type Docs, type Past } from './protocol';

const FOLDER = 0;
const DIRS = 'dirs';        // state: a standup's id to its folder's name, so one saved again goes to the same place
const DIRS_MAX = 60;
const files = () => window.lobby.folders!;
const state = () => window.lobby.state;

/** Whether this Lobby can give a page a folder at all. */
export const supported = (): boolean => typeof window.lobby.folders?.pick === 'function';

/** Whether a folder is picked and switched on, and its own name (never its path). */
export async function status(): Promise<{ ready: boolean; name: string | null }> {
  if (!supported()) return { ready: false, name: null };
  try {
    const [f] = await files().list();
    return { ready: f?.ready === true, name: f?.name ?? null };
  } catch { return { ready: false, name: null }; }
}

/** Opens Lobby's folder dialog. Works only right after a click. */
export async function pick(): Promise<boolean> {
  if (!supported()) return false;
  if ((await files().pick(FOLDER).catch(() => ({ ok: false }))).ok !== true) return false;
  written.clear();   // it may be another folder, with nothing written in it yet
  return true;
}

const two = (n: number) => String(n).padStart(2, '0');
/** A standup's folder: "2026-12-23 14.32 Daily meeting", so they sort by day in Finder. */
function dirOf(at: number, name: string): string {
  const d = new Date(at);
  const safe = name.replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, '-').replace(/^[.\s]+/, '').trim().slice(0, 60).trim() || 'Standup';
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())} ${safe}`;
}
// Two standups in one minute keep a folder each: the second is "… Daily meeting 2".
function free(dir: string, taken: Set<string>): string {
  let out = dir;
  for (let n = 2; taken.has(out); n++) out = `${dir} ${n}`;
  return out;
}
const DIR = /^(\d{4})-(\d{2})-(\d{2}) (\d{2})\.(\d{2}) (.+)$/;

/** Which folder each standup kept in state was saved to. */
export async function dirsById(): Promise<Record<string, string>> {
  const v = await state().get(DIRS).catch(() => undefined);
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {};
}

const written = new Map<string, string>();   // a standup's id to what was last written of it
let queue: Promise<unknown> = Promise.resolve();

/** Writes a standup's three files, once for each change of what they say. Resolves to whether they are on disk. */
export function save(p: Past, name: string): Promise<boolean> {
  const next = queue.then(async () => {
    if (!(await status()).ready) return false;
    const docs = docsOf(p, name);
    const now = JSON.stringify(docs);
    if (written.get(p.id) === now) return true;
    const map = await dirsById();
    const dir = map[p.id] ?? free(dirOf(p.at, name), new Set(Object.values(map)));
    // Which folder is this standup's is noted first, so the list never shows a standup and its own files as two.
    if (map[p.id] !== dir) {
      const kept = Object.entries({ ...map, [p.id]: dir }).slice(-DIRS_MAX);
      await state().set(DIRS, Object.fromEntries(kept) as never).catch(() => undefined);
    }
    try {
      await files().write(FOLDER, `${dir}/summary.md`, docs.summary);
      await files().write(FOLDER, `${dir}/transcript.md`, docs.transcript);
      await files().write(FOLDER, `${dir}/tasks.md`, docs.tasks);
    } catch { return false; }
    written.set(p.id, now);
    return true;
  });
  queue = next.catch(() => undefined);
  return next;
}

/** The standups in the folder, newest first, read from their folders' names. */
export async function saved(): Promise<{ dir: string; name: string; at: number }[]> {
  if (!(await status()).ready) return [];
  const all = await files().entries(FOLDER, '').catch(() => []);
  const out: { dir: string; name: string; at: number }[] = [];
  for (const e of all) {
    const m = e.kind === 'folder' ? DIR.exec(e.name) : null;
    if (m) out.push({ dir: e.name, name: m[6]!, at: new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!).getTime() });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Writes the standups the folder does not hold yet. One already there is left as it is: the person may have changed it. */
export async function fill(past: Past[], name: string): Promise<void> {
  const there = new Set((await saved()).map((s) => s.dir));
  const map = await dirsById();
  for (const p of past) if (!there.has(map[p.id] ?? '')) await save(p, name);
}

/** A saved standup's three files as text; a file that is gone reads as nothing. */
export async function read(dir: string): Promise<Docs> {
  const one = (file: string) => files().read(FOLDER, `${dir}/${file}`).catch(() => '');
  const [summary, transcript, tasks] = await Promise.all([one('summary.md'), one('transcript.md'), one('tasks.md')]);
  return { summary, transcript, tasks };
}
