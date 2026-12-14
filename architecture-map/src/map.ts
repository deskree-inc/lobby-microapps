// A project's architecture map: its parts (an app, an API, a service, a library, the data, an outside service,
// tooling), each with where it lives and a line on what it does, and the links between them. The agent reads the
// project and writes it; everything here checks what it wrote before anything is drawn or kept.

export const ROLES = ['app', 'api', 'service', 'library', 'data', 'infra', 'tooling'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_NAME: Record<Role, string> = {
  app: 'App', api: 'API', service: 'Services', library: 'Libraries', data: 'Data', infra: 'Infrastructure', tooling: 'Tooling',
};

export interface Dep { name: string; files: number; v?: string }
export interface Part {
  id: string;
  name: string;
  role: Role;
  where?: string;
  about: string;
  paths: string[];          // folders and files of the project, relative to its folder; none for an outside service
  outside?: boolean;        // an outside service, not a folder of the project
  files?: number;
  kb?: number;
  deps?: Dep[];
  routes?: string[];
  env?: string[];
  tables?: string[];
  top?: { path: string; kb: number }[];
}
export interface Link { from: string; to: string; what: string; n?: number }
export interface ArchMap { summary: string; parts: Part[]; links: Link[] }
// A map as it is kept, one per project: which project, its name then, and when it was built.
export interface Saved { project: string; name: string; at: number; map: ArchMap }

// What the agent is asked for: one JSON object in this shape.
const SHAPE = `{"summary": "<one plain sentence on what the project is>", "parts": [{"id": "<short-kebab-id>", "name": "<2-3 words>", "role": "<one of ${ROLES.join(', ')}>", "where": "<1 or 2 words: where it runs or lives>", "about": "<one plain sentence on what it does>", "paths": ["<path relative to the project folder>"], "files": <code files>, "kb": <their total size in KB>, "deps": [{"name": "<package>", "files": <files importing it>, "v": "<version its manifest asks for>"}], "routes": ["<METHOD /path>"], "env": ["<VARIABLE>"], "tables": ["<table>"], "top": [{"path": "<file>", "kb": <size>}]}, {"id": "<id>", "name": "<service>", "role": "infra", "where": "<who runs it>", "about": "<what the project uses it for>", "paths": [], "outside": true}], "links": [{"from": "<part id>", "to": "<part id>", "what": "<a few words, or: imports its code>", "n": <how many imports, for imports>}]}`;

// The read: the project's folder is named, and the agent may read only inside it.
export function promptFor(folder: string, again: boolean): string {
  return [
    `You map a software project for its architecture diagram. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    '',
    'Work out:',
    '1. Its parts: the 4 to 14 pieces a newcomer must know, split by what they do (an app\'s screens, a backend API, a worker, a shared library, the data layer, tooling), not by how much code each is. No part may hold more than about a third of the code when the folders under it can split it. Each part is one or more folders or files of the project, as paths relative to the project folder ("." for the files at its top); a path covers everything under it. Leave out what is not the project\'s own code: dependencies, generated and built output, vendored copies (node_modules, dist, build, out, .git, vendor and the like).',
    '2. For each part, from the code: how many code files it holds and their total size in KB (count them with Glob), the packages its files import most (up to 8, each with how many of its files import it, and the version its manifest asks for), the HTTP routes it serves (up to 12, as "GET /api/users"), the environment variables it reads (up to 12), the database tables it makes (up to 12), and its biggest files (up to 5, each with its size in KB).',
    '3. The outside services the code talks to (a hosted database, a payments API, an AI API, a cloud it deploys to): each one a part with role "infra", "outside": true and no paths.',
    '4. The links: which part uses which, one link for each pair. Imports between parts are "imports its code", with "n", how many imports. Add how parts talk that imports cannot show (an app calling an API over HTTP, a job reading a queue, a script deploying something), in a few words.',
    '',
    'Roles: app (what people open: an app, an extension, a website, a desktop window and its screens), api (the endpoints other parts call: an HTTP API, a worker\'s routes, an IPC bridge), service (logic the project runs: a backend\'s core, a worker, a job), library (code other parts import), data (schemas, migrations, stores), infra (outside services and what the project runs on), tooling (build scripts, tests, CI, developer tools).',
    '',
    ...(again
      ? ['A map of this project was made before. It is in the data below. Keep each of its parts that still exists with the same id and name; bring its paths, numbers and links up to date with the code as it is now; add parts for code no part holds; drop a part whose folders are gone.', '']
      : []),
    'Answer with one JSON object and nothing else, in this shape:',
    SHAPE,
    'Words are plain and short: a name 2 or 3 words, "about" one sentence, "where" 1 or 2 words (browser, server, desktop, CI, this Mac, or the company that runs it). Leave out a list that would be empty.',
  ].join('\n');
}

// ---- checking what came back: only these fields, each of its type and cut to size; every link between parts that
// are there. Text from the agent is data: it is only ever shown as text.

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : undefined);
const list = <T>(v: unknown, max: number, each: (x: unknown) => T | undefined): T[] => (Array.isArray(v) ? v.map(each).filter((x): x is T => x !== undefined).slice(0, max) : []);
const words = (v: unknown, max: number, len = 120) => [...new Set(list(v, max, (x) => str(x, len) || undefined))];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

function partOf(raw: unknown): Part | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const name = str(o.name, 40);
  if (!name) return undefined;
  const role = (ROLES as readonly string[]).includes(o.role as string) ? (o.role as Role) : 'library';
  const outside = o.outside === true;
  const paths = outside ? [] : words(o.paths, 24, 200).map((p) => p.replace(/^\.\//, '').replace(/\/+$/, '') || '.');
  const part: Part = { id: slug(str(o.id, 40)) || slug(name), name, role, about: str(o.about, 300), paths };
  const where = str(o.where, 30);
  if (where) part.where = where;
  if (outside) part.outside = true;
  const files = num(o.files), kb = num(o.kb);
  if (files !== undefined) part.files = Math.round(files);
  if (kb !== undefined) part.kb = kb;
  const deps = list(o.deps, 8, (d): Dep | undefined => {
    if (!d || typeof d !== 'object') return undefined;
    const x = d as Record<string, unknown>, n = str(x.name, 80), v = str(x.v, 30);
    return n ? { name: n, files: Math.round(num(x.files) ?? 0), ...(v ? { v } : {}) } : undefined;
  });
  if (deps.length) part.deps = deps;
  for (const key of ['routes', 'env', 'tables'] as const) {
    const got = words(o[key], 12);
    if (got.length) part[key] = got;
  }
  const top = list(o.top, 5, (t): { path: string; kb: number } | undefined => {
    if (!t || typeof t !== 'object') return undefined;
    const x = t as Record<string, unknown>, path = str(x.path, 200);
    return path ? { path, kb: num(x.kb) ?? 0 } : undefined;
  });
  if (top.length) part.top = top;
  return part;
}

export function mapOf(raw: unknown): ArchMap | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const parts: Part[] = [];
  for (const p of list(o.parts, 40, partOf)) {
    let id = p.id || 'part', n = 2;
    while (parts.some((q) => q.id === id)) id = `${p.id}-${n++}`;
    parts.push({ ...p, id });
  }
  if (!parts.length) return undefined;
  const ids = new Set(parts.map((p) => p.id)), seen = new Set<string>();
  const links = list(o.links, 120, (l): Link | undefined => {
    if (!l || typeof l !== 'object') return undefined;
    const x = l as Record<string, unknown>, from = slug(str(x.from, 40)), to = slug(str(x.to, 40));
    if (!ids.has(from) || !ids.has(to) || from === to || seen.has(`${from}>${to}`)) return undefined;
    seen.add(`${from}>${to}`);
    const n = num(x.n);
    return { from, to, what: str(x.what, 80) || 'uses it', ...(n ? { n: Math.round(n) } : {}) };
  });
  return { summary: str(o.summary, 300), parts, links };
}

// The agent's answer as a map: the JSON object in it (in a fence, or the outermost braces), checked.
export function readAnswer(text: string): ArchMap | undefined {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/g, tries: string[] = [];
  for (let m = fenced.exec(text); m; m = fenced.exec(text)) tries.push(m[1]!);
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a >= 0 && b > a) tries.push(text.slice(a, b + 1));
  for (const t of tries.reverse()) {
    try {
      const map = mapOf(JSON.parse(t));
      if (map) return map;
    } catch { /* the next */ }
  }
  return undefined;
}

// A kept map, read back from the state store: checked again, since a stored value is only JSON.
export function savedOf(raw: unknown): Saved | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>, map = mapOf(o.map);
  if (!map || typeof o.project !== 'string' || typeof o.at !== 'number') return undefined;
  return { project: o.project, name: str(o.name, 120), at: o.at, map };
}

// The map as the next read is given it: what Claude chose, without the numbers it will count again.
export const keptForRead = (m: ArchMap) => JSON.stringify({
  summary: m.summary,
  parts: m.parts.map(({ id, name, role, where, about, paths, outside }) => ({ id, name, role, where, about, paths, ...(outside ? { outside } : {}) })),
  links: m.links.filter((l) => l.what !== 'imports its code'),
});
