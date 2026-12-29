// What the page and the widget share: the projects watched, the last read of each repository, the refresh that
// reads them with gh, the counts, and the list_prs tool. Everything is kept in the microapp's own state.
import { GONE, ghProblem, isRepo, prArgs, prPurpose, readPrs, remoteArgs, remotePurpose, repoOf, type Pr } from "./github";
import { message, whatsNew } from "./news";

const lobby = window.lobby;

// A watched project: its folder, and the repository its git remote names (null: not on GitHub).
export type Watched = { project: string; name: string; folder: string; repo: string | null };
// The last read of one repository: when, its pull requests, or why it failed.
export type RepoSnap = { at: number; prs: Pr[]; problem?: string };
export type Snapshot = { v: 1; at: number; viewer: string; repos: Record<string, RepoSnap> };

export const AUTO_EVERY = 10 * 60_000;
// A refresh holds this key while it runs, so the page and the widget don't both run one; one older than this is
// taken to have been cut off (the page closed half way).
const RUNNING_FOR = 3 * 60_000;

const KEYS = { watch: "watch", snap: "snapshot", auto: "auto", running: "running", tried: "tried" };
const empty = (): Snapshot => ({ v: 1, at: 0, viewer: "", repos: {} });
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export async function readWatch(): Promise<Watched[]> {
  const v = await lobby.state.get(KEYS.watch).catch(() => undefined);
  return Array.isArray(v) ? v.filter((w): w is Watched => isObj(w) && typeof w.project === "string" && typeof w.name === "string"
    && typeof w.folder === "string" && (w.repo === null || (typeof w.repo === "string" && isRepo(w.repo)))) as Watched[] : [];
}
export const writeWatch = (list: Watched[]) => lobby.state.set(KEYS.watch, list as unknown as JsonValue);

export async function readSnap(): Promise<Snapshot> {
  const v = await lobby.state.get(KEYS.snap).catch(() => undefined);
  return isObj(v) && v.v === 1 && isObj(v.repos) && typeof v.at === "number" ? v as unknown as Snapshot : empty();
}
const writeSnap = (s: Snapshot) => lobby.state.set(KEYS.snap, s as unknown as JsonValue);

export const readAuto = async () => (await lobby.state.get(KEYS.auto).catch(() => false)) === true;
export const writeAuto = (on: boolean) => lobby.state.set(KEYS.auto, on);

// The repositories to read: one each, however many projects (or worktrees) share it.
export const reposOf = (watch: Watched[]) => [...new Set(watch.flatMap((w) => (w.repo ? [w.repo] : [])))];

// The pull requests of the watched repositories, as last read; a repository no longer watched is left out.
export function prsOf(snap: Snapshot, watch: Watched[]): Pr[] {
  return reposOf(watch).flatMap((r) => snap.repos[r]?.prs ?? []).sort((a, b) => b.updated.localeCompare(a.updated));
}
export const needsReview = (p: Pr) => p.asked && !p.mine;
export const failing = (p: Pr) => p.checks === "failing";
export function counts(prs: Pr[]) {
  return { reviews: prs.filter(needsReview).length, failing: prs.filter(failing).length, mineFailing: prs.filter((p) => p.mine && failing(p)).length, mine: prs.filter((p) => p.mine).length, open: prs.length };
}

// A command's answer: its output, or why it gave none. declined: the person said Don't run, so the refresh stops
// without a word; off: commands are switched off.
export type Ran = { ok: true; code: number; stdout: string; stderr: string } | { ok: false; reason: string; declined?: boolean; off?: boolean };
async function run(argv: string[], purpose: string): Promise<Ran> {
  const r = await lobby.commands.run(argv, { purpose, timeoutMs: 60_000 }).catch((e: unknown) => ({ ok: false as const, reason: (e as Error).message }));
  if (r.ok) return r;
  return { ok: false, reason: r.reason, declined: /chose not to run/i.test(r.reason), off: /switched off/i.test(r.reason) };
}

// The repository a project's git remote names: a string, null when it is not on GitHub, or the command's refusal.
export async function findRepo(name: string, folder: string): Promise<{ repo: string | null } | { ran: Ran & { ok: false } }> {
  const r = await run(remoteArgs(folder), remotePurpose(name));
  if (!r.ok) return { ran: r };
  return { repo: r.code === 0 ? repoOf(r.stdout) ?? null : null };
}

export type Progress = { repo: string; done: number; of: number };
export type Outcome = { ok: true; snap: Snapshot } | { ok: false; reason: string; declined?: boolean; off?: boolean; busy?: boolean };

// Reads each watched repository with gh, one after another, keeping each as it comes so the widget sees it at once.
// A repository gh can't read keeps its last pull requests, with the problem beside them. Stops at the first command
// Lobby refuses or the person declines: the rest would be refused too.
export async function refresh(onProgress?: (p: Progress) => void): Promise<Outcome> {
  const lock = await lobby.state.get(KEYS.running).catch(() => undefined);
  if (typeof lock === "number" && Date.now() - lock < RUNNING_FOR) return { ok: false, reason: "A refresh is already running.", busy: true };
  await lobby.state.set(KEYS.running, Date.now()).catch(() => undefined);
  await lobby.state.set(KEYS.tried, Date.now()).catch(() => undefined);
  try {
    const repos = reposOf(await readWatch());
    let snap = await readSnap();
    for (const [i, listed] of repos.entries()) {
      let repo = listed;
      onProgress?.({ repo, done: i, of: repos.length });
      let r = await run(prArgs(repo), prPurpose(repo));
      if (!r.ok) return { ok: false, reason: r.reason, declined: r.declined, off: r.off };
      let read = readPrs(repo, r.stdout);
      // A repository renamed or moved since it was watched: GitHub's search finds nothing under the old name. Follow it
      // to its name now, keep that for the watched project, and read it there.
      if (read?.moved && r.code === 0) {
        const now = read.moved;
        await writeWatch((await readWatch()).map((w) => (w.repo === repo ? { ...w, repo: now } : w)));
        const kept = await readSnap();
        delete kept.repos[repo];
        await writeSnap(kept);
        repo = now;
        r = await run(prArgs(repo), prPurpose(repo));
        if (!r.ok) return { ok: false, reason: r.reason, declined: r.declined, off: r.off };
        read = readPrs(repo, r.stdout);
      }
      snap = await readSnap();
      const last = snap.repos[repo];
      snap.repos[repo] = read?.gone && r.code === 0
        ? { at: Date.now(), prs: [], problem: GONE }
        : read && !read.moved && r.code === 0
          ? { at: Date.now(), prs: read.prs }
          : { at: last?.at ?? 0, prs: last?.prs ?? [], problem: ghProblem(r.code, r.stderr) };
      if (read?.viewer) snap.viewer = read.viewer;
      snap.at = Date.now();
      await writeSnap(snap);
    }
    // Repositories no longer watched are dropped from what is kept.
    const watching = reposOf(await readWatch());
    for (const r of Object.keys(snap.repos)) if (!watching.includes(r)) delete snap.repos[r];
    snap.at = Date.now();
    await writeSnap(snap);
    return { ok: true, snap };
  } finally {
    await lobby.state.remove(KEYS.running).catch(() => undefined);
  }
}
// True when auto refresh is on and the last refresh started more than AUTO_EVERY ago: one the person declined, or
// that commands being off stopped, counts too, so Lobby's dialog comes at most once every AUTO_EVERY.
export async function due(): Promise<boolean> {
  if (!(await readAuto())) return false;
  if (reposOf(await readWatch()).length === 0) return false;
  const tried = await lobby.state.get(KEYS.tried).catch(() => undefined);
  return Date.now() - Math.max((await readSnap()).at, typeof tried === "number" ? tried : 0) >= AUTO_EVERY;
}

// The refresh auto refresh runs, from the widget, the page or a wake: only when one is due, and afterwards a
// notification when a review was newly asked of the person or checks newly fail on a pull request of theirs. A
// refresh the person starts never notifies: they are looking. With notifications switched off Lobby refuses quietly.
export async function autoRefresh(onProgress?: (p: Progress) => void): Promise<Outcome | null> {
  if (!(await due())) return null;
  const before = await readSnap();
  const out = await refresh(onProgress);
  if (out.ok) {
    const told = message(whatsNew(before, out.snap, reposOf(await readWatch())));
    if (told) await lobby.notify?.(told).catch(() => undefined);
  }
  return out;
}

// Wakes from Lobby while it runs, every few minutes (lobby.json's "wake"), under the "Run on its own" switch: the
// widget or the page gets them when open, and otherwise Lobby loads the page unseen for a minute. An older Lobby has
// no wakes.
export const onWake = (cb: () => void) => lobby.onWake?.(cb);

// "just now", "5 min ago", "3 h ago", "2 d ago"
export function ago(t: number | string, now = Date.now()): string {
  const ms = now - (typeof t === "number" ? t : Date.parse(t));
  if (!Number.isFinite(ms)) return "";
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.floor(m / 60)} h ago`;
  return `${Math.floor(m / 1440)} d ago`;
}

// The list_prs tool: the pull requests as last read, never a new read (a read asks the person in Lobby's dialog,
// which an agent's call should not do). Served by the page and the widget alike.
const FILTERS = ["needs-review", "failing", "mine", "all"] as const;
const MAX_PRS = 150;
export async function listPrs(input: { filter?: string; repo?: string }) {
  const [watch, snap] = await Promise.all([readWatch(), readSnap()]);
  const filter = (FILTERS as readonly string[]).includes(input.filter ?? "") ? input.filter! : "all";
  let prs = prsOf(snap, watch);
  if (input.repo) prs = prs.filter((p) => p.repo.toLowerCase() === input.repo!.toLowerCase());
  if (filter === "needs-review") prs = prs.filter(needsReview);
  if (filter === "failing") prs = prs.filter(failing);
  if (filter === "mine") prs = prs.filter((p) => p.mine);
  const repos = reposOf(watch);
  return {
    readAt: snap.at ? new Date(snap.at).toISOString() : null,
    note: snap.at ? "As of the last refresh in the PR radar microapp; the person refreshes it there." : "Nothing read yet: the person refreshes it in the PR radar microapp.",
    viewer: snap.viewer || null,
    repos: repos.map((r) => ({ repo: r, readAt: snap.repos[r]?.at ? new Date(snap.repos[r].at).toISOString() : null, problem: snap.repos[r]?.problem ?? null })),
    total: prs.length,
    prs: prs.slice(0, MAX_PRS).map((p) => ({
      repo: p.repo, number: p.number, title: p.title, url: p.url, author: p.author, draft: p.draft, updatedAt: p.updated,
      reviewDecision: p.review, reviewRequestedFromYou: p.asked, yours: p.mine, checks: p.checks, failingChecks: p.failing.map((c) => c.name),
      linesAdded: p.added ?? null, linesRemoved: p.removed ?? null,
    })),
  };
}
