// Folders as Windows and git write them. A session's folder on Windows has "\" and git's has "/", the drive's letter
// comes in either case, and Windows takes both cases as one: folders are compared by flat() and named by lastOf(),
// never as they are written. Elsewhere a "\" is part of a name, so nothing changes.
const onWindows = (f: string) => /^[A-Za-z]:[\\/]|^\\\\/.test(f);
const slashes = (f: string) => (onWindows(f) ? f.replace(/\\/g, '/') : f).replace(/(?<=.)\/+$/, '');
export const flat = (f: string) => (onWindows(f) ? slashes(f).toLowerCase() : slashes(f));
export const inside = (path: string, folder: string) => flat(path) === flat(folder) || flat(path).startsWith(flat(folder) + '/');
export const lastOf = (f: string) => slashes(f).split('/').pop() || f;
export const parentOf = (f: string) => slashes(f).split('/').slice(0, -1).join('/');
export const isFull = (p: string) => p.startsWith('/') || onWindows(p);
