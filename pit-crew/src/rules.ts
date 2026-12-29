// The race's rules, with nothing of the page or Lobby in them: how a session's status makes a run and its pit stops,
// how far a car has gone, how a pit stop scores, and how a bet settles. Every function takes the time it works at.
import type { Commit, FileChange } from "./git";

const MIN = 60_000, HOUR = 60 * MIN;
// A commit a little before a run's start (the clock of git and of the hook differ) or up to this long after its end
// still counts for it.
const EARLY = MIN, GRACE = 5 * MIN;
export const LAP = 250;               // track units in one lap: a changed line is one, a commit 25
export const COMMIT = 25;
export const KEEP_DONE = 60;          // finished runs kept
export const KEEP_PITS = 400;         // pit stops kept
export const KEEP_BETS = 100;

// A run: one stretch of a session working, from the person's prompt to when it stops (idle, finished or gone).
// known: Pit crew saw it start, so start is its real start; otherwise start is when Pit crew first saw it.
export type OpenPit = { from: number; tool?: string; clocked: boolean };
export type Run = {
  id: string; key: string; title: string; cwd: string; harness: string;
  start: number; known: boolean; end: number | null;
  pit: OpenPit | null; pits: number; pitMs: number;
  branch?: string | null;
  pr?: { number: number; url: string; title: string; merged: boolean; at: number } | null;
};
// A pit stop: the time a session waited on the person. clocked: Pit crew watched it start and end, so it scores.
export type Pit = { id: string; runId: string; key: string; title: string; from: number; to: number; tool?: string; clocked: boolean };
export type Book = { v: 1; runs: Record<string, Run>; done: Run[]; pits: Pit[] };
export const emptyBook = (): Book => ({ v: 1, runs: {}, done: [], pits: [] });

export type Happening =
  | { type: "start"; run: Run }
  | { type: "pit-in"; run: Run }
  | { type: "pit-out"; run: Run; pit: Pit }
  | { type: "finish"; run: Run };

export const live = (r: SessionRecord) => r.status === "running" || r.status === "waiting";
// Only Claude's desktop app gives its sessions a title: any other car goes by its agent and its folder.
const AGENT: Record<string, string> = { "claude-code": "Claude Code", codex: "Codex", cursor: "Grok Build", opencode: "OpenCode", antigravity: "Antigravity" };
const titleOf = (r: SessionRecord) => (r.title?.trim() || `${Object.hasOwn(AGENT, r.harness) ? AGENT[r.harness] : r.harness} in ${folderName(r.cwd)}`).slice(0, 200);

// Moves the book on to what the feed says now. watching: this frame saw the feed before, so a change in it happened
// just now; false for the first feed a frame gets, when a change may have happened long before.
// The hook's event times are used where they are exact: a session's last event is the one that made it wait, and
// the first one after the person answered.
export function step(book: Book, records: SessionRecord[], now: number, watching: boolean): { book: Book; happened: Happening[] } {
  const b: Book = { v: 1, runs: { ...book.runs }, done: [...book.done], pits: [...book.pits] };
  const happened: Happening[] = [];
  const at = (t: number) => Math.min(t, now);
  const closePit = (run: Run, to: number, clocked: boolean) => {
    const open = run.pit!;
    const pit: Pit = { id: `${run.id}@${open.from}`, runId: run.id, key: run.key, title: run.title, from: open.from, to: Math.max(open.from, to), clocked: open.clocked && clocked, ...(open.tool ? { tool: open.tool } : {}) };
    if (!b.pits.some((p) => p.id === pit.id)) b.pits.push(pit);
    run.pit = null;
    run.pits += 1;
    run.pitMs += pit.to - pit.from;
    return pit;
  };
  const finish = (run: Run, end: number, clocked: boolean) => {
    if (run.pit) happened.push({ type: "pit-out", run, pit: closePit(run, end, clocked) });
    run.end = Math.max(run.start, end);
    delete b.runs[run.key];
    if (!b.done.some((d) => d.id === run.id)) b.done.push(run);
    happened.push({ type: "finish", run });
  };
  const seen = new Set<string>();
  for (const r of records) {
    seen.add(r.key);
    let run = b.runs[r.key] ? { ...b.runs[r.key] } : undefined;
    if (run) { run.title = titleOf(r); b.runs[r.key] = run; }
    if (live(r) && !run) {
      const recent = watching && now - r.lastEventAt < 2 * MIN;
      // A session first seen waiting has worked at least since the event that made it wait.
      const start = recent || r.status === "waiting" ? at(r.lastEventAt) : now;
      run = { id: `${r.key}#${start}`, key: r.key, title: titleOf(r), cwd: r.cwd, harness: r.harness, start, known: recent, end: null, pit: null, pits: 0, pitMs: 0 };
      b.runs[r.key] = run;
      happened.push({ type: "start", run });
    }
    if (!run) continue;
    if (r.status === "waiting" && !run.pit) {
      run.pit = { from: Math.max(run.start, at(r.lastEventAt)), clocked: true, ...(r.waitingTool ? { tool: r.waitingTool.slice(0, 80) } : {}) };
      happened.push({ type: "pit-in", run });
    } else if (r.status === "running" && run.pit) {
      happened.push({ type: "pit-out", run, pit: closePit(run, r.lastEventAt >= run.pit.from ? at(r.lastEventAt) : now, watching) });
    } else if (!live(r)) {
      finish(run, r.lastEventAt >= run.start ? at(r.lastEventAt) : now, watching);
    }
  }
  // A session gone from the feed: its run ends now, its pit stop unclocked.
  for (const key of Object.keys(b.runs)) if (!seen.has(key)) finish({ ...b.runs[key] }, now, false);
  b.done = b.done.sort((x, y) => (x.end ?? 0) - (y.end ?? 0)).slice(-KEEP_DONE);
  b.pits = b.pits.sort((x, y) => x.to - y.to).slice(-KEEP_PITS);
  return { book: b, happened };
}

// A pit stop's points: 100 for no wait at all, 50 at 30 seconds, about 9 at 5 minutes.
export const pitPoints = (ms: number) => Math.round(100 * 30_000 / (30_000 + Math.max(0, ms)));
export function grade(ms: number): { name: string; tier: "gold" | "silver" | "bronze" | "slow" } {
  if (ms <= 15_000) return { name: "Lightning", tier: "gold" };
  if (ms <= 60_000) return { name: "Quick", tier: "silver" };
  if (ms <= 5 * MIN) return { name: "Slow", tier: "bronze" };
  return { name: "Asleep at the wall", tier: "slow" };
}

// The local day a time falls in, as 2026-12-17.
export function dayOf(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Today's crew: the clocked pit stops that ended today, the best and the average, and the points.
export type Day = { stops: number; best: number | null; average: number | null; points: number; slow: number };
export function dayStats(pits: Pit[], now: number): Day {
  const today = pits.filter((p) => p.clocked && dayOf(p.to) === dayOf(now));
  const ms = today.map((p) => p.to - p.from);
  return {
    stops: today.length,
    best: ms.length ? Math.min(...ms) : null,
    average: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null,
    points: ms.reduce((a, m) => a + pitPoints(m), 0),
    slow: ms.filter((m) => m > 5 * MIN).length,
  };
}

// The work a run did, from its folder's last read: the commits made while it ran, the lines changed not committed
// yet (only while it runs or once read after it ended), how many files, and the distance on the track.
export type FolderRead = { at: number; branch: string | null; commits: Commit[]; diff: FileChange[]; problem?: string };
export type Work = { commits: number; lines: number; files: number; distance: number; laps: number; read: boolean };
export function workOf(run: Run, read: FolderRead | undefined, now: number): Work {
  if (!read || read.at < run.start) return { commits: 0, lines: 0, files: 0, distance: 0, laps: 0, read: false };
  const end = run.end ?? now;
  const commits = read.commits.filter((c) => c.at >= run.start - EARLY && c.at <= end + GRACE);
  const files = new Set<string>();
  let lines = 0;
  for (const c of commits) for (const f of c.files) { files.add(f.path); lines += f.add + f.del; }
  // What is not committed counts while the run is on, or when the read came after it ended.
  if (run.end === null || read.at >= run.end) for (const f of read.diff) { files.add(f.path); lines += f.add + f.del; }
  const distance = lines + COMMIT * commits.length;
  return { commits: commits.length, lines, files: files.size, distance, laps: distance / LAP, read: true };
}

// A bet on a run: its length in minutes, the files it touches, and what it costs, each optional. cost settles from
// Spend meter's spend for the project today: costBase is that spend when the bet was placed.
export type Score = { guess: number; actual: number; points: number };
export type Bet = {
  id: string; runId: string; key: string; title: string; cwd: string; placedAt: number;
  minutes?: number; files?: number; cost?: number; costBase?: number; costDay?: string;
  settled?: { at: number; minutes?: Score | null; files?: Score | null; cost?: Score | null; points: number; notes: string[] };
};

// How close a guess came: 100 within a tenth, 60 within a quarter, 25 within a half, else nothing. floor keeps a tiny
// actual (no files, a few cents) from making every guess far off.
export function guessPoints(guess: number, actual: number, floor = 1): number {
  const err = Math.abs(guess - actual) / Math.max(Math.abs(actual), floor);
  return err <= 0.1 ? 100 : err <= 0.25 ? 60 : err <= 0.5 ? 25 : 0;
}

// What Spend meter last said for a project today; null when it has not read since `after`, or said nothing usable.
export type Spend = { asOf: number; day: string; costUsd: number } | null;
export const VOID_AFTER = 24 * HOUR;

// Settles what it can of a bet on a finished run; a part still waiting on a read stays open, until VOID_AFTER.
export function settle(bet: Bet, run: Run, read: FolderRead | undefined, spend: Spend, now: number): Bet {
  if (bet.settled || run.end === null) return bet;
  const end = run.end, notes: string[] = [];
  const late = now - end > VOID_AFTER;
  let minutes: Score | null | undefined, files: Score | null | undefined, cost: Score | null | undefined;
  if (bet.minutes !== undefined) {
    const actual = Math.round((end - run.start) / MIN * 10) / 10;
    minutes = run.known ? { guess: bet.minutes, actual, points: guessPoints(bet.minutes, actual) } : null;
    if (!run.known) notes.push("Pit crew didn't see the run start, so its length doesn't count.");
  }
  if (bet.files !== undefined) {
    if (read && read.at >= end && !read.problem) {
      const actual = workOf(run, read, now).files;
      files = { guess: bet.files, actual, points: guessPoints(bet.files, actual) };
    } else if (late) { files = null; notes.push("The folder wasn't read after the run, so files don't count."); }
  }
  if (bet.cost !== undefined) {
    if (spend && spend.asOf >= end && bet.costBase !== undefined) {
      if (spend.day !== bet.costDay) { cost = null; notes.push("The day changed before Spend meter read again, so cost doesn't count."); }
      else {
        const actual = Math.round(Math.max(0, spend.costUsd - bet.costBase) * 100) / 100;
        cost = { guess: bet.cost, actual, points: guessPoints(bet.cost, actual, 0.05) };
      }
    } else if (bet.costBase === undefined) { cost = null; notes.push("Spend meter had no reading when you bet, so cost doesn't count."); }
    else if (late) { cost = null; notes.push("Spend meter didn't read again in time, so cost doesn't count."); }
  }
  const parts = [bet.minutes !== undefined ? minutes : null, bet.files !== undefined ? files : null, bet.cost !== undefined ? cost : null];
  const open = (bet.minutes !== undefined && minutes === undefined) || (bet.files !== undefined && files === undefined) || (bet.cost !== undefined && cost === undefined);
  if (open) return bet;
  return { ...bet, settled: { at: now, minutes: minutes ?? null, files: files ?? null, cost: cost ?? null, points: parts.reduce((a, s) => a + (s?.points ?? 0), 0), notes } };
}

// "12 s", "1 min 05 s", "1 h 02 min"
export function stopwatch(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor(s / 60) % 60).padStart(2, "0")} min`;
}
// "0:12", "4:05", "1:02:09": the big stopwatch
export function clockFace(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const mm = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const folderName = (folder: string) => (/^[A-Za-z]:|^\\\\/.test(folder) ? folder.replace(/\\/g, "/") : folder).replace(/\/+$/, "").split("/").pop() || folder;
