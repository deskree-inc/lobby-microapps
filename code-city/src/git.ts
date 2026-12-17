// What Code city asks git, and how it reads the answers. Every command runs git by its full path, never through a
// shell, so Lobby can offer "Always run" for it. Nothing here reads a commit's message or who made it.
export const GIT = '/usr/bin/git';
export const DAYS = 30;

// Every file in the last commit, with its size: "<mode> blob <hash> <size>\t<path>", NUL after each.
export const treeArgs = (folder: string) => [GIT, '-C', folder, '-c', 'core.quotePath=false', 'ls-tree', '-r', '-l', '-z', '--full-tree', 'HEAD'];
// Each commit of the last 30 days: a NUL, its time, then the files it touched, one a line.
export const logArgs = (folder: string) => [GIT, '-C', folder, '-c', 'core.quotePath=false', 'log', `--since=${DAYS}.days.ago`, '-n', '2000', '--no-merges', '--name-only', '--format=%x00%ct'];
// Files changed since the last commit, with the lines added and removed: "<added>\t<removed>\t<path>", NUL after each.
export const diffArgs = (folder: string) => [GIT, '-C', folder, '-c', 'core.quotePath=false', 'diff', 'HEAD', '--numstat', '-z', '--no-renames'];
// New files git does not track yet and does not ignore.
export const untrackedArgs = (folder: string) => [GIT, '-C', folder, 'ls-files', '--others', '--exclude-standard', '-z'];

export interface FileEntry { path: string; size: number }
export interface Churn { commits: number; last: number }

export function parseTree(out: string): FileEntry[] {
  const files: FileEntry[] = [];
  for (const rec of out.split('\0')) {
    const tab = rec.indexOf('\t');
    if (tab < 0) continue;
    const meta = rec.slice(0, tab).trim().split(/\s+/), path = rec.slice(tab + 1);
    if (meta[1] !== 'blob' || !path) continue;
    const size = Number(meta[3]);
    files.push({ path, size: Number.isFinite(size) ? size : 0 });
  }
  return files;
}

export function parseLog(out: string): Map<string, Churn> {
  const churn = new Map<string, Churn>();
  for (const chunk of out.split('\0')) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    const at = Number(lines[0]) * 1000;
    if (!lines.length || !Number.isFinite(at)) continue;
    for (const f of new Set(lines.slice(1))) {
      const c = churn.get(f);
      if (c) { c.commits++; c.last = Math.max(c.last, at); } else churn.set(f, { commits: 1, last: at });
    }
  }
  return churn;
}

// What has changed since the last commit, as one number per file that moves when the file is edited again: the
// lines added and removed, or -1 for a binary file. Untracked files count 0.
export function parseNumstat(out: string): Map<string, number> {
  const got = new Map<string, number>();
  for (const rec of out.split('\0')) {
    const m = /^(-|\d+)\t(-|\d+)\t(.+)$/s.exec(rec.replace(/^\n/, ''));
    if (!m) continue;
    got.set(m[3]!, m[1] === '-' ? -1 : Number(m[1]) + Number(m[2]));
  }
  return got;
}

export const parseList = (out: string) => out.split('\0').map((s) => s.replace(/^\n/, '')).filter(Boolean);

// The files whose edits are new between two looks at the working tree: new to the list, or with other counts.
export function editedBetween(before: Map<string, number>, after: Map<string, number>): string[] {
  const out: string[] = [];
  for (const [f, n] of after) if (before.get(f) !== n) out.push(f);
  return out;
}

export const NOT_GIT = /not a git repository|does not have any commits|unknown revision|bad revision|ambiguous argument 'HEAD'/i;
