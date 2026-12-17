// What Pit crew asks git and gh, and how it reads the answers. Nothing here touches the page or Lobby: the commands
// are argv lists for window.lobby.commands.run, and the readers take the output as text.

// Programs by full path, so Lobby can offer "Always run this command". The two git commands of a folder never
// change from one read to the next (the race's window is cut on this side), so a folder is asked about once.
const GIT = "/usr/bin/git";
const ENV = "/usr/bin/env";

// Record and field separators in the log's own format: no commit subject holds them.
const RS = "\x1e", FS = "\x1f";

// The last 200 commits with their files, newest first; %D names the branch HEAD is on, on the newest commit.
export const logArgs = (folder: string) => [GIT, "-C", folder, "log", "--max-count=200", "--numstat", "--format=%x1e%H%x1f%ct%x1f%D%x1f%s"];
// What is changed but not committed yet, against the last commit (new files git does not track are not counted).
export const diffArgs = (folder: string) => [GIT, "-C", folder, "diff", "--numstat", "HEAD"];
export const remoteArgs = (folder: string) => [GIT, "-C", folder, "remote", "get-url", "origin"];
// The pull requests opened from a branch, merged or not.
export const prArgs = (repo: string, branch: string) => [ENV, "gh", "pr", "list", "--repo", repo, "--head", branch, "--state", "all", "--limit", "5", "--json", "number,title,url,state,mergedAt"];

// Lobby shows a purpose of at most 120 characters; a long name gives the plain sentence.
const fits = (text: string, plain: string) => (text.length <= 120 ? text : plain);
export const logPurpose = (name: string) => fits(`Count the commits and changed lines in ${name}, to move its car on the track`, "Count a project's commits and changed lines, to move its car on the track");
export const diffPurpose = (name: string) => fits(`Count the lines changed but not committed yet in ${name}`, "Count the lines changed but not committed yet in a project");
export const remotePurpose = (name: string) => fits(`See which GitHub repository ${name} pushes to, to find its pull request`, "See which GitHub repository a project pushes to, to find its pull request");
export const prPurpose = (repo: string) => fits(`Look for a merged pull request from this branch in ${repo}, with gh`, "Look for a merged pull request from this branch, with gh");

export type FileChange = { path: string; add: number; del: number };   // a binary file counts 0 lines
export type Commit = { hash: string; at: number; subject: string; files: FileChange[] };
export type Log = { branch: string | null; commits: Commit[] };

const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : 0);

// `git log --numstat` in the format above: each record is the header line, then a numstat line per file.
export function readLog(text: string): Log {
  const commits: Commit[] = [];
  let branch: string | null = null;
  for (const rec of text.split(RS)) {
    const lines = rec.split("\n");
    const [hash, ct, refs, ...rest] = (lines.shift() ?? "").split(FS);
    if (!/^[0-9a-f]{7,64}$/.test(hash ?? "") || !/^\d+$/.test(ct ?? "")) continue;
    if (!commits.length) branch = branchOf(refs ?? "");
    const files: FileChange[] = [];
    for (const line of lines) {
      const m = /^(-|\d+)\t(-|\d+)\t(.+)$/.exec(line);
      if (m) files.push({ path: m[3].slice(0, 400), add: num(m[1]), del: num(m[2]) });
    }
    commits.push({ hash, at: Number(ct) * 1000, subject: rest.join(FS).slice(0, 300), files: files.slice(0, 200) });
  }
  return { branch, commits };
}
// "HEAD -> main, origin/main, tag: v1" gives main; a detached HEAD gives null.
export function branchOf(refs: string): string | null {
  const m = /(?:^|,\s*)HEAD -> ([^,]+)/.exec(refs);
  return m ? m[1].trim().slice(0, 200) : null;
}

// `git diff --numstat HEAD`: a line per changed file.
export function readDiff(text: string): FileChange[] {
  const out: FileChange[] = [];
  for (const line of text.split("\n")) {
    const m = /^(-|\d+)\t(-|\d+)\t(.+)$/.exec(line);
    if (m) out.push({ path: m[3].slice(0, 400), add: num(m[1]), del: num(m[2]) });
  }
  return out.slice(0, 500);
}

// A GitHub remote's owner/name, from either URL form; undefined when it is not on GitHub.
export function repoOf(url: string): string | undefined {
  const m = /^(?:[a-z+]+:\/\/)?(?:[^@/\s]+@)?(?:www\.)?github\.com[:/]+([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/i.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : undefined;
}

export type PrState = { number: number; title: string; url: string; state: string; mergedAt: string | null };
// `gh pr list --json number,title,url,state,mergedAt`: the merged one first, else the newest.
export function readPrs(text: string): PrState[] {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(v)) return [];
  const prs = v.filter((p): p is PrState => !!p && typeof p.number === "number" && typeof p.url === "string" && /^https:\/\/github\.com\//.test(p.url))
    .map((p) => ({ number: p.number, title: String(p.title ?? "").slice(0, 300), url: p.url, state: String(p.state ?? ""), mergedAt: typeof p.mergedAt === "string" && p.mergedAt ? p.mergedAt : null }));
  return prs.sort((a, b) => Number(!!b.mergedAt) - Number(!!a.mergedAt));
}

// git's or gh's own error, said for the person.
export function problemOf(code: number, stderr: string, program = "git"): string {
  const line = stderr.trim().split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
  if (code === 127 || /command not found|No such file or directory: .?gh|env: .?gh/i.test(line)) return program === "gh" ? "GitHub's gh isn't installed, so Pit crew can't look for the pull request." : "git isn't installed. Install Apple's command line tools (xcode-select --install).";
  if (/xcrun: error/i.test(line)) return "git isn't installed. Install Apple's command line tools (xcode-select --install).";
  if (/not a git repository/i.test(stderr)) return "This folder isn't in a git repository, so its car stays on the grid.";
  if (/does not have any commits yet|unknown revision|ambiguous argument 'HEAD'/i.test(stderr)) return "";
  if (/gh auth login|not logged/i.test(stderr)) return "gh isn't signed in. Run gh auth login in a terminal, then look again.";
  if (/No such remote/i.test(stderr)) return "This project has no origin remote, so it has no pull request on GitHub.";
  if (/cannot change to|No such file or directory/i.test(stderr)) return "This folder isn't there any more.";
  return line ? `${program} stopped: ${line.slice(0, 200)}` : `${program} stopped with code ${code}.`;
}
