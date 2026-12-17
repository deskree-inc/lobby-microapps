// The deck: what Review roulette asks git, how it cuts the answers into hunks, and which hunks it deals. Nothing here
// touches the page or Lobby: the commands are argv lists for window.lobby.commands.run, and the readers take the
// output as text.

// git by full path, so Lobby can offer "Always run this command". A folder's two commands never change from one read
// to the next, so the person is asked about each once.
const GIT = "/usr/bin/git";
export const DAYS = 3;
const RS = "\x1e", FS = "\x1f";

export const logArgs = (folder: string) => [GIT, "-C", folder, "log", `--since=${DAYS}.days.ago`, "--max-count=60", "--no-merges", "--no-color", "--no-ext-diff", "--patch", "--unified=3", "--format=%x1e%H%x1f%ct%x1f%s"];
export const workArgs = (folder: string) => [GIT, "-C", folder, "diff", "HEAD", "--no-color", "--no-ext-diff", "--unified=3"];

const fits = (text: string, plain: string) => (text.length <= 120 ? text : plain);
export const logPurpose = (name: string) => fits(`Read the changes committed in ${name} in the last ${DAYS} days, to deal them as hunks`, `Read a project's changes of the last ${DAYS} days, to deal them as hunks`);
export const workPurpose = (name: string) => fits(`Read the changes in ${name} that are not committed yet, to deal them as hunks`, "Read a project's changes that are not committed yet, to deal them as hunks");

export type Line = { k: "+" | "-" | " "; t: string };
export type Hunk = {
  id: string;
  folder: string;           // the session's folder git ran in
  path: string;             // the file, relative to the repository
  header: string;           // the @@ line's own words after the ranges, often the function
  start: number;            // the first line in the new file
  lines: Line[];
  add: number;
  del: number;
  commit: string | null;    // the full hash, or null for a change not committed yet
  subject: string;
  at: number;               // when it was committed, or when it was read for one not committed yet
  by: string;               // the session it came from, as the person knows it
};

const MAX_LINES = 60, MAX_WIDTH = 240;

// Files no person reviews by reading the hunk: lockfiles, built and minified output, maps, snapshots.
export function boring(path: string): boolean {
  const p = path.toLowerCase(), name = p.split("/").pop() ?? p;
  return /(^|\/)(dist|build|out|vendor|node_modules)\//.test(p)
    || /\.(min\.(js|css)|map|lock|snap|svg|png|jpe?g|gif|ico|webp|woff2?|pdf)$/.test(p)
    || ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "cargo.lock", "go.sum", "gemfile.lock", "poetry.lock", "composer.lock"].includes(name);
}

// A short stable id for text, so a hunk not committed yet keeps its id until its lines change.
export function digest(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

// (git puts a tab after a path with a space in it, and quotes one with odd characters)
const unquote = (raw: string) => {
  const p = raw.replace(/\t$/, "");
  return p.startsWith('"') && p.endsWith('"') ? p.slice(1, -1).replace(/\\(["\\])/g, "$1") : p;
};

// The hunks of one patch (the output of `git diff`, or one commit's part of `git log --patch`).
export function readPatch(text: string, base: Omit<Hunk, "id" | "path" | "header" | "start" | "lines" | "add" | "del">): Hunk[] {
  const out: Hunk[] = [];
  let path = "", from = "", cur: Hunk | null = null, skip = false;
  const close = () => {
    if (cur && !skip && (cur.add || cur.del) && cur.lines.length <= MAX_LINES && !boring(cur.path)) {
      cur.id = `${cur.commit ? cur.commit.slice(0, 12) : "work"}:${digest(cur.folder + "\n" + cur.path + "\n" + cur.lines.map((l) => l.k + l.t).join("\n"))}`;
      out.push(cur);
    }
    cur = null;
    skip = false;
  };
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git ")) { close(); path = ""; from = ""; continue; }
    if (line.startsWith("--- ") && !cur) { from = unquote(line.slice(4)).replace(/^a\//, ""); continue; }
    if (line.startsWith("+++ ") && !cur) { const to = unquote(line.slice(4)); path = to === "/dev/null" ? from : to.replace(/^b\//, ""); continue; }
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(line);
    if (m) {
      close();
      if (!path) continue;
      cur = { ...base, id: "", path: path.slice(0, 400), header: m[2].slice(0, 160), start: Number(m[1]), lines: [], add: 0, del: 0 };
      continue;
    }
    if (!cur) continue;
    const k = line[0];
    if (k === "+" || k === "-" || k === " ") {
      if (cur.lines.length > MAX_LINES) { skip = true; continue; }
      cur.lines.push({ k, t: line.slice(1, MAX_WIDTH + 1) });
      if (k === "+") cur.add++;
      if (k === "-") cur.del++;
    } else if (line === "") {
      // (the blank line between commits, or a context line git wrote without its space)
    } else if (!line.startsWith("\\")) close();
  }
  close();
  return out;
}

export type Commit = { hash: string; at: number; subject: string; patch: string };

// `git log --patch` in the format above: each record is the header line, then that commit's patch. A read cut short
// at 1 MB loses only its last commit.
export function readLog(text: string, truncated = false): Commit[] {
  const recs = text.split(RS).slice(1);
  if (truncated) recs.pop();
  const out: Commit[] = [];
  for (const rec of recs) {
    const nl = rec.indexOf("\n");
    const head = nl < 0 ? rec : rec.slice(0, nl);
    const [hash, ct, ...rest] = head.split(FS);
    if (!/^[0-9a-f]{7,64}$/.test(hash ?? "") || !/^\d+$/.test(ct ?? "")) continue;
    out.push({ hash, at: Number(ct) * 1000, subject: rest.join(FS).slice(0, 300), patch: nl < 0 ? "" : rec.slice(nl + 1) });
  }
  return out;
}

// What counts as an agent's commit in a folder: the hashes Change replay tied to a session there, when it read that
// folder, else any commit made while a session there ran (from 12 hours before its last event to 5 minutes after).
export type Session = { cwd: string; title: string; lastEventAt: number };
export type Known = Map<string, { hash: string; by: string }[]>;
const HOUR = 3_600_000;

export function agentOf(folder: string, c: { hash: string; at: number }, sessions: Session[], known: Known): string | null {
  const k = known.get(folder);
  if (k) return k.find((x) => c.hash.startsWith(x.hash))?.by ?? null;
  const s = sessions.filter((x) => x.cwd === folder && c.at >= x.lastEventAt - 12 * HOUR && c.at <= x.lastEventAt + 5 * 60_000);
  return s.length ? s.sort((a, b) => a.lastEventAt - b.lastEventAt)[0].title : null;
}

// The deck of one folder: the hunks of its agents' commits, then those not committed yet.
export function folderDeck(folder: string, log: { stdout: string; truncated: boolean } | null, work: { stdout: string } | null, sessions: Session[], known: Known, now = Date.now()): Hunk[] {
  const out: Hunk[] = [];
  for (const c of log ? readLog(log.stdout, log.truncated) : []) {
    const by = agentOf(folder, c, sessions, known);
    if (by !== null) out.push(...readPatch(c.patch, { folder, commit: c.hash, subject: c.subject, at: c.at, by }));
  }
  if (work?.stdout) {
    const by = sessions.filter((s) => s.cwd === folder).sort((a, b) => b.lastEventAt - a.lastEventAt)[0]?.title ?? "";
    out.push(...readPatch(work.stdout, { folder, commit: null, subject: "Not committed yet", at: now, by }));
  }
  return out;
}

// The decks of every folder, one hunk per id (two folders in one repository read the same commits), newest first and
// at most `max`, so the saved deck stays far below the state limit.
export function mergeDecks(decks: Hunk[][], max = 400): Hunk[] {
  const seen = new Set<string>(), out: Hunk[] = [];
  for (const h of decks.flat().sort((a, b) => b.at - a.at)) {
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    out.push(h);
  }
  return out.slice(0, max);
}

// The next hunk: one not called yet, at random, from a project other than the last one's when there is a choice.
export function pickNext(deck: Hunk[], called: Set<string>, last?: Hunk, rand = Math.random): Hunk | undefined {
  const fresh = deck.filter((h) => !called.has(h.id) && h.id !== last?.id);
  if (!fresh.length) return undefined;
  const other = fresh.filter((h) => h.folder !== last?.folder);
  const pool = other.length && last ? (rand() < 0.7 ? other : fresh) : fresh;
  return pool[Math.floor(rand() * pool.length)];
}

// git's own error, said for the person.
export function gitProblem(code: number, stderr: string): string {
  const line = stderr.trim().split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
  if (code === 127 || /command not found|xcrun: error/i.test(line)) return "git isn't installed. Install Apple's command line tools (xcode-select --install), then shuffle again.";
  if (/not a git repository/i.test(stderr)) return "not in a git repository";
  if (/cannot change to|No such file or directory/i.test(stderr)) return "the folder isn't there any more";
  if (/does not have any commits yet|bad revision 'HEAD'|unknown revision/i.test(stderr)) return "";
  if (/dubious ownership/i.test(stderr)) return "git won't read it: it belongs to another user";
  return line ? `git stopped: ${line.slice(0, 160)}` : `git stopped with code ${code}`;
}
