// The Code map: a project's code grouped into parts the way its folders already group it, and which part imports
// which. It comes from the code first and the agent second, as the IDE's architecture map does, so the same code
// and the same grouping always give the same map:
//   1. the code surveys itself, with no agent: two git commands, each asked for in Lobby's own dialog. git ls-files
//      lists its files; git grep finds each file's imports, its own packages' names and tsconfig's path aliases.
//      From those: its folders with how many code files each holds, where it is set up to run (deploy files), the
//      outside services its code imports (from a fixed list of packages), and, file by file, what it imports in the
//      project (relative paths, tsconfig's aliases, its own packages, Python's own modules)
//   2. the agent, given that survey, only groups the folders into parts and names them. It is not given the project
//      to read: Lobby lets a read open the project only right after a click, and the commands' dialogs come between
//   3. the rest from the code again: each part's files, the links between parts from their imports (counted), the
//      outside services most imported, and how much of the code the parts hold
import { answerOf, list, obj, slug, str, tidy, words, type Kind } from './read';

export const ROLES = ['app', 'api', 'service', 'library', 'data', 'tooling', 'infra'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_NAME: Record<Role, string> = { app: 'App', api: 'API', service: 'Service', library: 'Library', data: 'Data', tooling: 'Tooling', infra: 'Outside' };
// (each role drawn in the colour of a kind on the system map)
export const ROLE_KIND: Record<Role, Kind> = { app: 'runs', api: 'runs', service: 'runs', library: 'code', data: 'store', tooling: 'runs', infra: 'outside' };
const ROLES_SAID = 'app (what people open: an app, an extension, a website, a desktop window and its screens), api (the endpoints other parts call: an HTTP API, a worker\'s routes, an IPC bridge), service (logic this project wrote that runs behind the scenes: sync, jobs, a classifier, a backend), library (shared code the rest imports), data (the project\'s own stored data: a local database, its schema, files it keeps), tooling (tests, scripts, docs)';

// A part: a group of folders, named. outside: an outside service its code imports, with no folder.
export interface CodePart { id: string; name: string; role: Role; where?: string; about: string; paths: string[]; files: number; outside?: true }
// A link: n imports from one part's code into another's, or, with no n, one the agent named that imports can't
// show (a call over HTTP, IPC): a guess.
export interface CodeLink { from: string; to: string; what: string; n?: number }
// How much of the code the parts hold: the files in no part, by folder, and what was set aside as not the
// project's own. cut: git's answer was cut short, so a very big project is only partly counted.
export interface Coverage { files: number; mapped: number; loose: { path: string; files: number }[]; skipped: string[]; cut?: true }
export interface CodeMap { summary: string; parts: CodePart[]; links: CodeLink[]; coverage: Coverage }
export interface KeptCode extends CodeMap { v: 1; project: string; at: number }

// ---- 1. the survey

export const GIT = '/usr/bin/git';   // (by its full path: Lobby offers "always run" only then)
export const listArgs = (folder: string) => [GIT, '-C', folder, 'ls-files', '-co', '--exclude-standard', '-z'];
// Each match on a line of its own, after its file's name and a NUL: an import of JS and its kin ("from 'x'",
// "import 'x'", "import('x')", "require('x')"), one of Python ("from .x import", "import a.b"), a package's name, and
// tsconfig's baseUrl and path aliases ("@/*": ["src/*"]).
// The whole command is kept short: Lobby refuses one its dialog could not show in 40 rows of 40 characters, the
// project's folder and each argument on rows of their own (run-command.ts there). So the flags are one argument, the
// files to search are nine patterns that match at any depth ("*[jt]s" is .ts, .js, .mts, .cjs and so on; "*css"
// is .css and .scss), and nothing is left out by name: git leaves out what .gitignore names, and surveyOf what is
// not the project's own.
const PATTERN = [
  `(from|import\\(?|require\\() *['"][^'"]+['"]`,
  `^[ \t]*(from +[.A-Za-z0-9_]+ +import|import +[A-Za-z0-9_.]+)`,
  `"(name|baseUrl)" *: *"[^"]*"`,
  `"[^"]+" *: *\\[ *"[^"]*"`,
].join('|');
const SPECS = ['*[jt]s', '*[jt]sx', '*.vue', '*.svelte', '*.astro', '*.py', '*css', '*package.json', '*[jt]sconfig*.json'];
export const grepArgs = (folder: string) => [GIT, '-C', folder, 'grep', '-IoEz', '--untracked', PATTERN, '--', ...SPECS];

// A project that is not a git repository has no files for git to list: find lists them (nothing under node_modules
// or a hidden folder), and git grep reads the folder as it is. find gives each file's full path; filesOf makes them
// the project's own, as git ls-files gives them.
export const NOT_GIT = /not a git repository/i;
export const findArgs = (folder: string) => ['/usr/bin/find', folder, '-mindepth', '1', '(', '-name', 'node_modules', '-o', '-name', '.?*', ')', '-prune', '-o', '-type', 'f', '-print0'];
export const filesOf = (found: string, folder: string) => { const at = `${folder.replace(/\/+$/, '')}/`; return found.split('\0').filter((f) => f.startsWith(at)).map((f) => f.slice(at.length)).join('\0'); };
export const bareGrepArgs = (folder: string) => [GIT, '-C', folder, 'grep', '--no-index', '--exclude-standard', '-IoEz', PATTERN, '--', ...SPECS, ':!*node_modules/*', ':!.?*'];

const CODE_EXT = new Set(['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'swift', 'kt', 'kts', 'java', 'rb', 'php', 'cs', 'vue', 'svelte', 'astro', 'css', 'scss', 'sass', 'less', 'html', 'sql', 'sh', 'm', 'mm', 'c', 'cc', 'cpp', 'h', 'hpp', 'dart', 'ex', 'exs', 'scala', 'lua', 'tf', 'graphql', 'prisma', 'proto']);
export const NOT_OURS = /(^|\/)(node_modules|dist|build|out|\.next|vendor|coverage|__pycache__)\//;
const SERVICES: [RegExp, string, string][] = [
  [/^@supabase\//, 'Supabase', 'Supabase'], [/^(firebase|firebase-admin|firebase_admin)$/, 'Firebase', 'Google'], [/^(stripe|@stripe\/)/, 'Stripe', 'Stripe'],
  [/^openai$/, 'OpenAI API', 'OpenAI'], [/^(@anthropic-ai\/sdk|anthropic)$/, 'Anthropic API', 'Anthropic'], [/^@anthropic-ai\/claude-agent-sdk$/, 'Claude Agent SDK', 'this machine'],
  [/^(aws-sdk|@aws-sdk\/|boto3|botocore)/, 'AWS', 'AWS'], [/^@vercel\/(blob|kv|postgres|edge-config)/, 'Vercel storage', 'Vercel'],
  [/^(pg|postgres|psycopg2?|asyncpg|@neondatabase\/|@vercel\/postgres)$/, 'Postgres', 'database'], [/^(mysql2?|pymysql)$/, 'MySQL', 'database'], [/^(mongodb|mongoose|pymongo)$/, 'MongoDB', 'database'],
  [/^(redis|ioredis|@upstash\/redis)$/, 'Redis', 'database'], [/^(@prisma\/client)$/, 'Database (Prisma)', 'database'], [/^(drizzle-orm)$/, 'Database (Drizzle)', 'database'], [/^(sqlalchemy)$/, 'Database (SQLAlchemy)', 'database'],
  [/^(better-sqlite3|sqlite3)$/, 'SQLite', 'this machine'], [/^@sentry\//, 'Sentry', 'Sentry'], [/^sentry_sdk$/, 'Sentry', 'Sentry'], [/^(posthog-js|posthog-node|posthog)$/, 'PostHog', 'PostHog'],
  [/^resend$/, 'Resend', 'Resend'], [/^@sendgrid\//, 'SendGrid', 'SendGrid'], [/^twilio$/, 'Twilio', 'Twilio'], [/^(@octokit\/|octokit$)/, 'GitHub API', 'GitHub'], [/^@slack\//, 'Slack API', 'Slack'],
  [/^(googleapis|@google-cloud\/|google\.cloud)/, 'Google Cloud', 'Google'], [/^@clerk\//, 'Clerk', 'Clerk'], [/^(next-auth|@auth\/)/, 'Auth.js', 'this app'], [/^@auth0\//, 'Auth0', 'Auth0'],
  [/^(keycloak-js|@keycloak\/|keycloak)/, 'Keycloak', 'Keycloak'], [/^algoliasearch$/, 'Algolia', 'Algolia'], [/^@pinecone-database\//, 'Pinecone', 'Pinecone'], [/^@upstash\//, 'Upstash', 'Upstash'],
  [/^(@kubernetes\/client-node|kubernetes)$/, 'Kubernetes API', 'Kubernetes'], [/^(@temporalio\/|temporalio)/, 'Temporal', 'Temporal'], [/^(kafkajs|confluent_kafka)$/, 'Kafka', 'Kafka'],
];
const DEPLOYS: [RegExp, string][] = [
  [/(^|\/)vercel\.json$/, 'Vercel'], [/(^|\/)netlify\.toml$/, 'Netlify'], [/(^|\/)fly\.toml$/, 'Fly.io'], [/(^|\/)wrangler\.(toml|json|jsonc)$/, 'Cloudflare Workers'],
  [/(^|\/)Dockerfile[^/]*$/, 'Docker'], [/(^|\/)(docker-)?compose\.ya?ml$/, 'Docker Compose'], [/(^|\/)Chart\.yaml$/, 'Kubernetes (Helm)'], [/(^|\/)serverless\.ya?ml$/, 'AWS Lambda'],
  [/(^|\/)(app\.json|eas\.json)$/, 'Expo (phones)'], [/\.xcodeproj\//, 'Xcode (Apple devices)'], [/(^|\/)(electron-builder\.ya?ml|forge\.config\.[jt]s)$/, 'Electron (desktop app)'],
  [/(^|\/)\.github\/workflows\//, 'GitHub Actions'], [/(^|\/)render\.ya?ml$/, 'Render'], [/(^|\/)railway\.(json|toml)$/, 'Railway'], [/(^|\/)app\.ya?ml$/, 'Google App Engine'],
];

const NOT_ALIAS = new Set(['baseUrl', 'name', 'lib', 'types', 'typeRoots', 'include', 'exclude', 'files', 'references', 'extends', 'rootDirs', 'plugins', 'customConditions', 'moduleSuffixes']);

export interface Survey {
  code: string[];
  dirs: { path: string; files: number; sample: string[] }[];   // (sample: a few of the names of the files in it)
  deploy: { file: string; means: string }[];
  packages: { name: string; path: string }[];                   // the project's own packages
  services: Map<string, { name: string; where: string; files: Set<string> }>;
  uses: [string, string][];                                     // a file, and a path in the project it imports
  cut: boolean;
}

const dirOf = (f: string) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '');
const extOf = (f: string) => { const b = f.slice(f.lastIndexOf('/') + 1), i = b.lastIndexOf('.'); return i > 0 ? b.slice(i + 1).toLowerCase() : ''; };
// a path with its "." and ".." walked; null when it climbs out of the project
function walk(path: string): string | null {
  const out: string[] = [];
  for (const s of path.split('/')) {
    if (!s || s === '.') continue;
    if (s === '..') { if (!out.length) return null; out.pop(); } else out.push(s);
  }
  return out.join('/');
}
const join = (...ps: string[]) => walk(ps.filter(Boolean).join('/'));
// (a JSON file's text, as tsconfig is: comments and trailing commas forgiven)
const jsonish = (t: string): Record<string, unknown> | undefined => { try { return obj(JSON.parse(t.replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1'))); } catch { return undefined; } };

export function surveyOf(listed: string, grepped: string, cut: boolean): Survey {
  const files = listed.split('\0').filter(Boolean).slice(0, 60000);
  const code = files.filter((f) => CODE_EXT.has(extOf(f)) && !NOT_OURS.test(f) && !/\.min\.(js|css)$/.test(f));
  // The folders that hold 1% of the code files (at least 2 in a big project, 1 in a small one). Three deep; deeper,
  // down to six, only under a folder holding a fifth of the code, so a project that keeps everything under
  // src/renderer/src still shows what is in it. The 160 biggest, if there are more; and "." for the files at the top.
  const counts = new Map<string, number>(), least = Math.max(code.length < 300 ? 1 : 2, Math.ceil(code.length * 0.01));
  for (const f of code) { const s = f.split('/').slice(0, -1); for (let d = 1; d <= Math.min(6, s.length); d++) { const k = s.slice(0, d).join('/'); counts.set(k, (counts.get(k) ?? 0) + 1); } }
  const heavy = (k: string) => (counts.get(k) ?? 0) >= code.length * 0.2;
  const shown = (k: string) => { const s = k.split('/'); for (let d = 3; d < s.length; d++) if (!heavy(s.slice(0, d).join('/'))) return false; return true; };
  const sample = (d: string) => code.filter((f) => dirOf(f) === d).slice(0, 4).map((f) => f.slice(f.lastIndexOf('/') + 1));
  const dirs = [...counts].filter(([k, n]) => n >= least && shown(k)).sort((a, b) => b[1] - a[1]).slice(0, 160).sort((a, b) => a[0].localeCompare(b[0])).map(([path, n]) => ({ path, files: n, sample: sample(path) }));
  const top = code.filter((f) => !f.includes('/'));
  if (top.length) dirs.unshift({ path: '.', files: top.length, sample: top.slice(0, 4) });
  const deploy: Survey['deploy'] = [];
  for (const f of files) for (const [re, means] of DEPLOYS) if (re.test(f) && !deploy.some((d) => d.means === means && dirOf(d.file) === dirOf(f))) { deploy.push({ file: f, means }); break; }

  // git grep's lines, by file: what each matched
  const hits = new Map<string, string[]>();
  for (const line of grepped.split('\n')) {
    const at = line.indexOf('\0');
    if (at <= 0) continue;
    const f = line.slice(0, at);
    if (NOT_OURS.test(f)) continue;   // (a vendored package.json is not one of its own packages)
    if (!hits.has(f)) hits.set(f, []);
    hits.get(f)!.push(line.slice(at + 1));
  }
  // its own packages, by the name each package.json gives (the first "name" in it); tsconfig's aliases, each a prefix
  // and the folder it stands for
  const packages: Survey['packages'] = [], aliases: { from: string; to: string }[] = [];
  for (const [f, ms] of hits) {
    const base = f.slice(f.lastIndexOf('/') + 1);
    if (base === 'package.json') {
      const name = ms.map((m) => /^"name"\s*:\s*"([^"]+)"$/.exec(m)?.[1]).find(Boolean);
      if (name) packages.push({ name, path: dirOf(f) || '.' });
    } else if (/^[tj]sconfig.*\.json$/.test(base)) {
      const j = jsonish(`{${ms.map((m) => (m.trimEnd().endsWith('"') && !/^"[^"]+"\s*:\s*\[/.test(m) ? m : `${m}]`)).join(',')}}`), at = dirOf(f);
      const baseUrl = typeof j?.baseUrl === 'string' ? j.baseUrl : '.';
      for (const [key, v] of Object.entries(j ?? {})) {
        // (tsconfig's other lists, which the same pattern finds: not aliases)
        if (NOT_ALIAS.has(key) || !Array.isArray(v) || typeof v[0] !== 'string') continue;
        const to = join(at, baseUrl, v[0].replace(/\*.*$/, ''));
        if (to !== null) aliases.push({ from: key.replace(/\*.*$/, ''), to });
      }
    }
  }
  aliases.sort((a, b) => b.from.length - a.from.length);
  packages.sort((a, b) => b.name.length - a.name.length);

  // Python's own modules, by each tail of their paths ("pkg/mod" and "mod" for src/pkg/mod.py), so an import finds
  // its file whichever folder the project runs from
  const py = new Map<string, string>();
  for (const f of code) {
    if (extOf(f) !== 'py') continue;
    const s = f.replace(/\.py$/, '').replace(/\/__init__$/, '').split('/');
    for (let i = 0; i < s.length; i++) { const k = s.slice(i).join('/'); if (!py.has(k)) py.set(k, s.join('/')); }
  }
  const isCode = new Set(code);
  const services: Survey['services'] = new Map(), uses: Survey['uses'] = [];
  const outside = (f: string, spec: string) => {
    const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]!;
    for (const [re, label, where] of SERVICES) {
      if (!re.test(name) && !re.test(spec)) continue;
      if (!services.has(label)) services.set(label, { name: label, where, files: new Set() });
      services.get(label)!.files.add(f);
      return;
    }
  };
  for (const [f, ms] of hits) {
    if (!isCode.has(f)) continue;
    const isPy = extOf(f) === 'py';
    for (const m of ms) {
      if (isPy) {
        const p = /^\s*(?:from\s+([.\w]+)\s+import|import\s+([\w.]+))/.exec(m);
        const mod = p?.[1] ?? p?.[2];
        if (!mod) continue;
        const dots = /^\.*/.exec(mod)![0].length, rest = mod.slice(dots).replace(/\./g, '/');
        if (dots) { let d = dirOf(f); for (let i = 1; i < dots; i++) d = dirOf(d); const to = join(d, rest); if (to !== null) uses.push([f, to || '.']); continue; }
        const s = rest.split('/');
        let to: string | undefined;
        for (let n = s.length; n > 0 && !to; n--) to = py.get(s.slice(0, n).join('/'));
        if (to) uses.push([f, to]); else outside(f, s[0]!);
        continue;
      }
      const spec = /['"]([^'"]+)['"]/.exec(m)?.[1];
      if (!spec || /^(https?:|data:|#)/.test(spec)) continue;
      if (spec.startsWith('.')) { const to = join(dirOf(f), spec); if (to !== null) uses.push([f, to || '.']); continue; }
      const alias = aliases.find((a) => a.from && (spec === a.from.replace(/\/$/, '') || spec.startsWith(a.from)));
      if (alias) { const to = join(alias.to, spec.slice(alias.from.length)); if (to !== null) { uses.push([f, to || '.']); continue; } }
      const own = packages.find((p) => spec === p.name || spec.startsWith(`${p.name}/`));
      if (own) { uses.push([f, join(own.path === '.' ? '' : own.path, spec.slice(own.name.length)) || '.']); continue; }
      outside(f, spec.replace(/^node:/, ''));
    }
  }
  return { code, dirs, deploy, packages, services, uses, cut };
}

// ---- 2. the agent groups the folders and names them

const SHAPE = `{"summary": "<one plain sentence on what the project is>", "parts": [{"id": "<short-kebab-id>", "name": "<2-3 words>", "paths": ["<path>"], "about": "<one plain sentence on what it does>", "role": "<one of ${ROLES.filter((r) => r !== 'infra').join(', ')}>", "where": "<1 or 2 words: where it runs or lives>"}], "skip": ["<path>"], "links": [{"from": "<part id>", "to": "<part id, or an outside service's name>", "what": "<a few words>"}]}`;
export function codePrompt(): string {
  return [
    'You name the parts of a software project for its architecture diagram. The data below is one JSON object: a survey the code made of itself. "folders": each folder with how many code files it holds, everything under it counted, and a few of its files\' names ("." is the files at the top). "deploy": files that say where it is set up to run. "packages": its own packages, by name and folder. "services": the outside services its code imports, with how many files import each. "imports": which folder\'s code imports which, with how many imports. You cannot open the project: work from the survey alone.',
    '',
    'Group the folders into the project\'s parts: the 4 to 14 pieces a newcomer must know, split by what they do (a backend, an app\'s screens, a shared library, a worker), not by how much code each is. No part may hold more than about a third of the code when the folders under it can split it: a big app is then its screens, its state, its API client, each a part.',
    '',
    'Rules. A part\'s paths are paths from the survey\'s folder list, written exactly as there. A path covers everything under it, so give the highest folder that is all one part, and a folder under it only when that is a part of its own. Every folder in the list falls under exactly one part, or under "skip" when it is not this project\'s own code (generated, vendored, copied-in examples, fixtures). Make no parts for outside services: they are added from the survey.',
    '',
    `"role" says what a part is to the project: ${ROLES_SAID}. "where": from the deploy files and what the code is (Vercel, Kubernetes, Mac, iPhone, browser, dev only); parts with the same role and place are drawn together, so name the same place the same way. "links": only how parts talk that imports cannot show (an app calling an API over HTTP, a window asking the main process over IPC, a job reading a queue); imports are drawn from the survey. Plain words, as the project itself names things.`,
    '',
    `Answer with one JSON object and nothing else, in this shape: ${SHAPE}`,
  ].join('\n');
}

// The survey as the agent is given it: the folders, and which folder's code imports which, by the deepest listed
// folder each file is in.
export function codeData(sv: Survey): string {
  const listed = sv.dirs.map((d) => d.path).filter((p) => p !== '.').sort((a, b) => b.length - a.length);
  const home = (f: string) => listed.find((d) => f === d || f.startsWith(`${d}/`)) ?? '.';
  const pairs = new Map<string, number>();
  for (const [f, to] of sv.uses) { const a = home(f), b = home(to); if (a !== b) pairs.set(`${a}>${b}`, (pairs.get(`${a}>${b}`) ?? 0) + 1); }
  return JSON.stringify({
    files: sv.code.length,
    folders: sv.dirs,
    deploy: sv.deploy,
    packages: sv.packages.slice(0, 40),
    services: [...sv.services.values()].map((s) => ({ name: s.name, files: s.files.size })),
    imports: [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 300).map(([k, n]) => { const [from, to] = k.split('>'); return { from, to, n }; }),
  });
}

// ---- 3. the map, from the agent's grouping and the code

// The agent's answer, checked: only paths the code has, parts with at least one.
interface Grouping { summary: string; parts: Omit<CodePart, 'files'>[]; skip: string[]; links: { from: string; to: string; what: string }[] }
function groupingOf(raw: unknown, sv: Survey): Grouping | undefined {
  const o = obj(raw);
  if (!o || !Array.isArray(o.parts)) return undefined;
  const real = (p: string) => p === '.' ? sv.code.some((f) => !f.includes('/')) : sv.code.some((f) => f === p || f.startsWith(`${p}/`));
  const seen = new Set<string>();
  const parts = list(o.parts, 16, (x): Omit<CodePart, 'files'> | undefined => {
    const name = str(x.name, 40), paths = words(x.paths, 24, 200, tidy).filter(real);
    let id = slug(str(x.id, 40)) || slug(name);
    if (!name || !paths.length || !id) return undefined;
    while (seen.has(id)) id = `${id}-2`;
    seen.add(id);
    const role = typeof x.role === 'string' ? x.role.trim().toLowerCase() : '', where = str(x.where, 30);
    return { id, name, role: (ROLES as readonly string[]).includes(role) && role !== 'infra' ? role as Role : 'library', about: str(x.about, 200), paths, ...(where ? { where } : {}) };
  });
  if (!parts.length) return undefined;
  const links = list(o.links, 30, (x) => { const from = str(x.from, 60), to = str(x.to, 60), what = str(x.what, 80); return from && to ? { from, to, what } : undefined; });
  return { summary: str(o.summary, 300), parts, skip: words(o.skip, 60, 200, tidy).filter(real), links };
}

// The Code map when the agent gave no grouping to use: the project's folders as its parts, each named as its folder
// is. A folder that holds over half the code is opened into the folders in it, four deep at most; the 16 biggest are
// parts, and the rest count as in no part. Imports link them as on any Code map.
const ROLE_BY_NAME: [RegExp, Role][] = [
  [/^(tests?|__tests__|e2e|spec|scripts?|tools?|docs?|dev|examples?|fixtures?|bin)$/, 'tooling'],
  [/^(apps?|web|site|website|pages|ui|client|frontend|renderer|components|screens|views|public|styles)$/, 'app'],
  [/^(api|server|routes|functions|backend|workers?|handlers)$/, 'api'],
  [/^(db|database|migrations|prisma|schema|supabase|data|models)$/, 'data'],
];
export const PLAIN_SUMMARY = 'Its folders as they are: your agent did not name the parts. Read again to have them grouped and named.';
export function plainCodeMap(sv: Survey): CodeMap {
  const top = (f: string, under: string) => { const rest = under ? f.slice(under.length + 1) : f; return rest.includes('/') ? `${under ? `${under}/` : ''}${rest.split('/')[0]}` : under || '.'; };
  const held = (p: string) => sv.code.filter((f) => (p === '.' ? !f.includes('/') : f.startsWith(`${p}/`)));
  let paths = [...new Set(sv.code.map((f) => top(f, '')))];
  for (let depth = 1; depth < 4; depth++) {
    const big = paths.find((p) => p !== '.' && p.split('/').length === depth && held(p).length > sv.code.length / 2);
    if (!big) break;
    paths = [...new Set([...paths.filter((p) => p !== big), ...held(big).map((f) => top(f, big))])];
  }
  // (a folder opened into the folders in it keeps the files right in it)
  const own = (p: string) => held(p).filter((f) => !paths.some((q) => q !== p && q.length > p.length && p !== '.' && f.startsWith(`${q}/`))).length;
  const seen = new Set<string>();
  const parts = paths.map((p) => ({ p, n: own(p) })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 16).map(({ p }): Omit<CodePart, 'files'> => {
    const last = p === '.' ? 'Top-level files' : p.split('/').pop()!;
    let id = slug(p === '.' ? 'top' : p) || 'part';
    while (seen.has(id)) id = `${id}-2`;
    seen.add(id);
    const role = ROLE_BY_NAME.find(([re]) => re.test(last.toLowerCase()))?.[1] ?? 'library';
    // (named by its whole path, so two folders called src tell apart; a long one by its last two folders)
    const name = p === '.' ? last : p.length <= 32 ? p : p.split('/').slice(-2).join('/').slice(-32);
    return { id, name, role, about: p === '.' ? 'The files at the top of the project.' : `The code in ${p}.`, paths: [p] };
  });
  return buildCode(sv, { summary: PLAIN_SUMMARY, parts, skip: [], links: [] });
}

export function codeMapOf(text: string, sv: Survey): CodeMap | undefined {
  const g = answerOf(text, (raw) => groupingOf(raw, sv));
  return g && buildCode(sv, g);
}

function buildCode(sv: Survey, g: Grouping): CodeMap {
  // each file's home: the part (or skip) whose path holds it, the longest first
  const homes = [...g.parts.flatMap((p) => p.paths.map((path) => ({ path, id: p.id as string | null }))), ...g.skip.map((path) => ({ path, id: null }))].sort((a, b) => b.path.length - a.path.length);
  const homeOf = (f: string) => homes.find((h) => (h.path === '.' ? !f.includes('/') : f === h.path || f.startsWith(`${h.path}/`)));
  const files = new Map<string, number>(), owner = new Map<string, string>(), loose = new Map<string, number>();
  const listed = sv.dirs.map((d) => d.path).filter((p) => p !== '.').sort((a, b) => b.length - a.length);
  let skipped = 0;
  for (const f of sv.code) {
    const h = homeOf(f);
    if (h?.id) { owner.set(f, h.id); files.set(h.id, (files.get(h.id) ?? 0) + 1); }
    else if (h) skipped++;
    else { const d = listed.find((x) => f.startsWith(`${x}/`)) ?? (dirOf(f) || '.'); loose.set(d, (loose.get(d) ?? 0) + 1); }
  }
  const parts: CodePart[] = g.parts.map((p) => ({ ...p, files: files.get(p.id) ?? 0 }));

  // the links, from imports: how many imports go from each part's code into each other part's
  const count = new Map<string, number>();
  for (const [f, to] of sv.uses) {
    const a = owner.get(f), b = homeOf(to)?.id;
    if (a && b && a !== b) count.set(`${a}>${b}`, (count.get(`${a}>${b}`) ?? 0) + 1);
  }
  // the outside services most imported, 6 at most, each linked from the parts whose code imports it
  const svc = [...sv.services.values()].filter((s) => [...s.files].some((f) => owner.has(f))).sort((a, b) => b.files.size - a.files.size).slice(0, 6);
  for (const s of svc) {
    const id = `svc:${slug(s.name)}`;
    parts.push({ id, name: s.name, role: 'infra', where: s.where, about: `An outside service its code imports, in ${s.files.size} ${s.files.size === 1 ? 'file' : 'files'}.`, paths: [], files: 0, outside: true });
    for (const f of s.files) { const a = owner.get(f); if (a) count.set(`${a}>${id}`, (count.get(`${a}>${id}`) ?? 0) + 1); }
  }
  const links: CodeLink[] = [...count].map(([k, n]) => { const [from, to] = k.split('>') as [string, string]; return { from, to, n, what: `${n} ${n === 1 ? 'import' : 'imports'}` }; });
  // the agent's own links, where imports show none: to a part by its id, or to a service by its name
  const ids = new Set(parts.map((p) => p.id)), byName = (n: string) => parts.find((p) => p.outside && p.name.toLowerCase() === n.toLowerCase())?.id;
  for (const l of g.links) {
    const from = ids.has(l.from) ? l.from : undefined, to = ids.has(l.to) ? l.to : byName(l.to);
    if (from && to && from !== to && !links.some((x) => (x.from === from && x.to === to) || (x.from === to && x.to === from))) links.push({ from, to, what: l.what || 'talks to it' });
  }
  const coverage: Coverage = {
    files: sv.code.length - skipped, mapped: owner.size,
    loose: [...loose].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([path, n]) => ({ path, files: n })),
    skipped: g.skip, ...(sv.cut ? { cut: true as const } : {}),
  };
  return { summary: g.summary, parts, links, coverage };
}

// As it is kept, one per project, until it is read again.
export function keptCodeOf(raw: unknown): KeptCode | undefined {
  const o = obj(raw), c = o && obj(o.coverage);
  if (!o || o.v !== 1 || typeof o.project !== 'string' || typeof o.at !== 'number' || !Array.isArray(o.parts) || !Array.isArray(o.links) || !c) return undefined;
  return raw as KeptCode;
}
