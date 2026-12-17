// "Go to file": which kept city and which of its files an agent (or another microapp) means. Pure, so it is
// tested in node. A path may be the project's own (src/app.ts), start with ./, be absolute inside the project's
// folder, or be only the end of a path (app.ts, ui/app.ts) when only one file ends that way.
export interface CityRef { folder: string; name: string; files: string[] }
export type Found = { ok: true; city: CityRef; path: string } | { ok: false; reason: string; candidates?: string[] };

const tidy = (p: string) => p.trim().replace(/\\/g, '/').replace(/\/+$/, '');
const inside = (p: string, folder: string) => p === folder || p.startsWith(`${folder}/`);

// The city a request means: the project named (its folder, a folder inside it, or its name), else the one holding
// an absolute path, else the one drawn last (first in the list).
export function cityFor(cities: CityRef[], path: string, project?: string): CityRef | undefined {
  if (project?.trim()) {
    const p = tidy(project), lower = p.toLowerCase();
    return cities.find((c) => inside(p, c.folder)) ?? cities.find((c) => c.name.toLowerCase() === lower || c.folder.split('/').pop()!.toLowerCase() === lower);
  }
  const abs = tidy(path);
  if (abs.startsWith('/')) return cities.find((c) => inside(abs, c.folder));
  return cities[0];
}

export function findFile(city: CityRef, asked: string): Found {
  let p = tidy(asked);
  if (!p) return { ok: false, reason: 'Give the path of a file.' };
  if (p.startsWith('/')) {
    if (!inside(p, city.folder)) return { ok: false, reason: `That path is not inside ${city.name}.` };
    p = p.slice(city.folder.length + 1);
  }
  p = p.replace(/^(\.\/)+/, '');
  const files = city.files;
  if (files.includes(p)) return { ok: true, city, path: p };
  // the end of a path, at a folder boundary; then the same without regard to case
  const tail = (f: string, t: string) => f === t || f.endsWith(`/${t}`);
  let hits = files.filter((f) => tail(f, p));
  if (!hits.length) { const l = p.toLowerCase(); hits = files.filter((f) => tail(f.toLowerCase(), l)); }
  if (hits.length === 1) return { ok: true, city, path: hits[0]! };
  if (hits.length > 1) return { ok: false, reason: `${hits.length} files in ${city.name} end with ${p}. Give more of the path.`, candidates: hits.slice(0, 10) };
  // a folder: the biggest building is not known here, so name a few files in it
  const under = files.filter((f) => f.startsWith(`${p}/`));
  if (under.length) return { ok: false, reason: `${p} is a folder in ${city.name}. Give one of its files.`, candidates: under.slice(0, 10) };
  return { ok: false, reason: `No file ${p} in ${city.name}, as Code city last read it. Build the city again if it is new.` };
}
