// The rules the page and the widget share: which sessions take a desk, in what order, and the words for each one.
// A session record never holds what a tool was asked to do, only its name, so nothing here can show a prompt.

export type Status = SessionStatus;

/** The statuses that take a desk unless the person also asks for finished ones. */
export const LIVE: readonly Status[] = ["waiting", "running", "idle"];
/** At most this many desks: the rest are in the list only. */
export const MAX_DESKS = 30;

export const STATUS_WORD: Record<Status, string> = {
  running: "Working",
  waiting: "Needs you",
  idle: "Idle",
  finished: "Finished",
  stale: "Gone quiet",
};

export const HARNESS_NAME: Record<HarnessId, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  cursor: "Grok Build",
  opencode: "OpenCode",
  antigravity: "Antigravity",
};

/** An agent's name. One that a newer Lobby knows and this version doesn't goes by its id. */
export function agentName(id: string): string {
  return Object.hasOwn(HARNESS_NAME, id) ? HARNESS_NAME[id as HarnessId] : id;
}

const ENDS_FINISHED: readonly string[] = ["codex", "opencode"];
const OPEN_FOR = 60 * 60_000;

/**
 * Codex and OpenCode only say that a turn ended, never that the session now waits for its next prompt, so Lobby has
 * them as finished between two turns. For an hour after its last word such a session keeps its desk, idle.
 */
export function atDesks(records: readonly SessionRecord[], now = Date.now()): SessionRecord[] {
  return records.map((s) => (s.status === "finished" && ENDS_FINISHED.includes(s.harness) && now - s.lastEventAt < OPEN_FOR ? { ...s, status: "idle" } : s));
}

const RANK: Record<Status, number> = { waiting: 0, running: 1, idle: 2, finished: 3, stale: 4 };

/** The last part of a folder, which names the project. On Windows its parts are split by backslashes. */
export function projectName(cwd: string): string {
  const parts = cwd.split(/^[A-Za-z]:|^\\\\/.test(cwd) ? /[\\/]/ : "/").filter(Boolean);
  return parts[parts.length - 1] ?? cwd;
}

/** The name a session goes by: its title when it has one, or else its project. */
export function sessionName(s: SessionRecord): string {
  const title = s.title?.trim();
  return title ? title : projectName(s.cwd);
}

/** The sessions on show, those that need the person first, then the busiest, then the newest. */
export function shown(records: readonly SessionRecord[], withFinished: boolean): SessionRecord[] {
  return records
    .filter((s) => withFinished || LIVE.includes(s.status))
    .sort((a, b) => RANK[a.status] - RANK[b.status] || b.lastEventAt - a.lastEventAt);
}

export interface Counts { waiting: number; running: number; idle: number; finished: number; stale: number }

export function counts(records: readonly SessionRecord[]): Counts {
  const c: Counts = { waiting: 0, running: 0, idle: 0, finished: 0, stale: 0 };
  for (const s of records) c[s.status] += 1;
  return c;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "just now", "4 min ago", "2 h ago", "3 days ago". */
export function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  return plural(Math.round(h / 24), "day ago", "days ago");
}

/**
 * Keeps each session at the desk it first took, so robots never swap places as statuses change. A new session takes
 * the lowest free desk; a desk whose session left is free again.
 */
export class Seating {
  private desks = new Map<string, number>();

  seat(keys: readonly string[]): Map<string, number> {
    const want = new Set(keys);
    for (const key of [...this.desks.keys()]) if (!want.has(key)) this.desks.delete(key);
    const taken = new Set(this.desks.values());
    let next = 0;
    for (const key of keys) {
      if (this.desks.has(key)) continue;
      while (taken.has(next)) next += 1;
      this.desks.set(key, next);
      taken.add(next);
    }
    return new Map(this.desks);
  }

  clear(): void {
    this.desks.clear();
  }
}
