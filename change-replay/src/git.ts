// What Change replay asks git, and how it reads the answers. Nothing here touches the page or Lobby: the commands
// are argv lists for window.lobby.commands.run, and the readers take the output as text.

// git by full path, so Lobby can offer "Always run this command". The log and status commands of a folder never
// change from one read to the next (the time window is cut on this side), so each folder is asked about once.
const GIT = "/usr/bin/git";

// Record and field separators in the log's own format: no commit subject holds them.
const RS = "\x1e", FS = "\x1f";
export const DAYS = 8;

export const logArgs = (folder: string) => [GIT, "-C", folder, "log", `--since=${DAYS}.days.ago`, "--max-count=300", "--numstat", "--format=%x1e%H%x1f%ct%x1f%s"];
export const statusArgs = (folder: string) => [GIT, "-C", folder, "status", "--porcelain=v1", "--branch", "-z", "--untracked-files=all"];
// The diff a summary reads: from base to `to`, or to the files as they are now when `to` is absent.
export const diffArgs = (folder: string, base: string, to?: string) => [GIT, "-C", folder, "diff", "--no-color", "--no-ext-diff", "--stat=120", "--patch", base, ...(to ? [to] : [])];

// Lobby shows a purpose of at most 120 characters; a long name gives the plain sentence.
const fits = (text: string, plain: string) => (text.length <= 120 ? text : plain);
export const logPurpose = (name: string) => fits(`Read the last ${DAYS} days of commits in ${name}, with the files each one changed`, `Read the last ${DAYS} days of commits in a project, with the files each one changed`);
export const statusPurpose = (name: string) => fits(`See which files in ${name} are changed but not committed yet`, "See which files in a project are changed but not committed yet");
export const diffPurpose = (name: string) => fits(`Read what changed in ${name} during this session, for your agent to summarize`, "Read what changed in a project during this session, for your agent to summarize");

export type FileChange = { path: string; add: number | null; del: number | null };   // null: a binary file
export type Commit = { hash: string; at: number; subject: string; files: FileChange[] };
export type Pending = { path: string; state: "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflict"; from?: string };
export type Status = { branch: string | null; files: Pending[] };

const num = (s: string) => (s === "-" ? null : Number.isFinite(Number(s)) ? Number(s) : null);

// `git log --numstat` in the format above: each record is the header line, then a numstat line per file.
export function readLog(text: string): Commit[] {
  const out: Commit[] = [];
  for (const rec of text.split(RS)) {
    const lines = rec.split("\n");
    const head = lines.shift() ?? "";
    const [hash, ct, ...rest] = head.split(FS);
    if (!/^[0-9a-f]{7,64}$/.test(hash ?? "") || !/^\d+$/.test(ct ?? "")) continue;
    const files: FileChange[] = [];
    for (const line of lines) {
      const m = /^(-|\d+)\t(-|\d+)\t(.+)$/.exec(line);
      if (m) files.push({ path: m[3].slice(0, 400), add: num(m[1]), del: num(m[2]) });
    }
    out.push({ hash, at: Number(ct) * 1000, subject: rest.join(FS).slice(0, 300), files: files.slice(0, 400) });
  }
  return out;
}

const STATE: Record<string, Pending["state"]> = { M: "modified", T: "modified", A: "added", D: "deleted", R: "renamed", C: "added", "?": "untracked", U: "conflict" };

// `git status --porcelain=v1 --branch -z`: "## branch...upstream", then "XY path" per file, a rename followed by
// the path it came from.
export function readStatus(text: string): Status {
  const parts = text.split("\0");
  let branch: string | null = null;
  const files: Pending[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith("## ")) {
      const b = p.slice(3).split("...")[0].trim();
      branch = /^(No commits yet on |Initial commit on )/.test(b) ? b.replace(/^(No commits yet on |Initial commit on )/, "") : /^HEAD \(no branch\)/.test(b) ? null : b || null;
      continue;
    }
    if (p.length < 4) continue;
    const x = p[0], y = p[1], path = p.slice(3);
    const both = `${x}${y}`;
    const code = both.includes("U") || both === "AA" || both === "DD" ? "U" : x !== " " && x !== "?" ? x : y === "?" ? "?" : y;
    const state = STATE[code] ?? "modified";
    const f: Pending = { path: path.slice(0, 400), state };
    if (x === "R" || x === "C") f.from = (parts[++i] ?? "").slice(0, 400);
    files.push(f);
  }
  return { branch, files: files.slice(0, 500) };
}

// A session in a folder that is no git repository (a parent of your projects, say) has no commits to read.
export const NOT_REPO = "This session ran in a folder that isn't in a git repository, so there are no commits to replay. Sessions started inside a project's own folder can be replayed.";

// git's own error, said for the person.
export function gitProblem(code: number, stderr: string): string {
  const line = stderr.trim().split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
  if (code === 127 || /command not found|xcrun: error/i.test(line)) return "git isn't installed. Install Apple's command line tools (xcode-select --install), then read again.";
  if (/not a git repository/i.test(stderr)) return NOT_REPO;
  if (/cannot change to|No such file or directory/i.test(stderr)) return "This folder isn't there any more.";
  if (/does not have any commits yet/i.test(stderr)) return "";
  if (/dubious ownership/i.test(stderr)) return "git won't read this folder: it belongs to another user (safe.directory).";
  return line ? `git stopped: ${line.slice(0, 200)}` : `git stopped with code ${code}.`;
}

// Lines added and removed over a list of file changes (a binary file counts as neither).
export function lines(files: FileChange[]) {
  return files.reduce((t, f) => ({ add: t.add + (f.add ?? 0), del: t.del + (f.del ?? 0) }), { add: 0, del: 0 });
}
