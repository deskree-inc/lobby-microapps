// What Lost in the city asks git, and how it reads the answers. Every command runs git by its full path, never
// through a shell, so Lobby can offer "Always run" for it. Nothing here reads a commit's message or who made it.
export const GIT = '/usr/bin/git';
export const DAYS = 14;

// Every file in the last commit, with its size: "<mode> blob <hash> <size>\t<path>", NUL after each.
export const treeArgs = (folder: string) => [GIT, '-C', folder, '-c', 'core.quotePath=false', 'ls-tree', '-r', '-l', '-z', '--full-tree', 'HEAD'];
// Each commit of the last two weeks: a NUL, its time, then the files it touched, one a line.
export const logArgs = (folder: string) => [GIT, '-C', folder, '-c', 'core.quotePath=false', 'log', `--since=${DAYS}.days.ago`, '-n', '1000', '--no-merges', '--name-only', '--format=%x00%ct'];
// The files changed since the last commit, which is where an agent at work leaves its edits.
export const diffArgs = (folder: string) => [GIT, '-C', folder, '-c', 'core.quotePath=false', 'diff', 'HEAD', '--name-only', '-z', '--no-renames'];

export const treePurpose = (name: string) => `List the files of ${name} to draw its city`;
export const logPurpose = (name: string) => `See which files of ${name} changed in the last ${DAYS} days`;
export const diffPurpose = (name: string) => `See which files of ${name} have edits not committed yet`;

export interface FileEntry { path: string; size: number }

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

// The last time each file changed in the window, in ms.
export function parseLog(out: string): Map<string, number> {
  const last = new Map<string, number>();
  for (const chunk of out.split('\0')) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    const at = Number(lines[0]) * 1000;
    if (!lines.length || !Number.isFinite(at)) continue;
    for (const f of lines.slice(1)) last.set(f, Math.max(last.get(f) ?? 0, at));
  }
  return last;
}

export const parseList = (out: string) => out.split('\0').map((s) => s.replace(/^\n/, '')).filter(Boolean);

export const NOT_GIT = /not a git repository|does not have any commits|unknown revision|bad revision|ambiguous argument 'HEAD'/i;
