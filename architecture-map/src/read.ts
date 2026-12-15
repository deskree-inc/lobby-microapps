// A project's map, read by the agent from what the folders don't say: what starts work, what runs, what keeps
// state, what passes between them, the choices built into the code, where it is weak and what must stay true. Every
// claim carries the line of the project that shows it. Everything here checks what the agent wrote before anything
// is drawn or kept; two more answers come from the map itself, with no read: what a change to a part touches, and
// what moved since the last read.

export const KINDS = ['runs', 'store', 'outside', 'code'] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_NAME: Record<Kind, string> = { runs: 'Runs', store: 'Keeps state', outside: 'Outside', code: 'Shared code' };
const HOWS = ['calls', 'event', 'request', 'reads', 'writes', 'starts'] as const;
export type How = (typeof HOWS)[number];
const WEAK = ['untested', 'assumes', 'twice', 'big'] as const;
type WeakKind = (typeof WEAK)[number];
const HELD = ['code', 'test', 'words'] as const;
type Held = (typeof HELD)[number];

// The line of the project that shows a claim: its file, its number and its text as the agent copied it.
export interface At { file: string; line: number; text: string }
export interface Part {
  id: string;
  name: string;
  kind: Kind;
  where?: string;           // where it runs or lives
  about: string;
  starts?: string;          // what starts it: app launch, a timer, a route, a hotkey
  paths: string[];          // the code that makes it, as a label: two parts may share a folder
  at?: At;
  files?: number;
  inside?: number;          // how many more things run or keep state inside it than the map shows
  tooling?: true;           // the tests, CI, examples, docs and build tooling: around the project, not how it runs
}
export interface Link { from: string; to: string; how: How; what: string; at?: At }   // no line: a guess
export interface Step { from: string; to: string; what: string }
export interface Flow { id: string; name: string; starts: string; steps: Step[] }
interface Decision { id: string; part: string; what: string; cost: string; why?: string; told?: boolean; at: At }
export interface Weak { id: string; part: string; kind: WeakKind; what: string; at: At }
interface Rule { id: string; what: string; parts: string[]; held: Held; at: At }
export interface ArchMap {
  summary: string;
  files?: number;           // the project's own code files, all of them: what the parts' files are held against
  parts: Part[];
  links: Link[];
  flows: Flow[];
  decisions: Decision[];
  weak: Weak[];
  rules: Rule[];
}

const AT = '{"file": "<path relative to the project folder>", "line": <number>, "text": "<that line, as it is in the file>"}';
const SHAPE = `{"summary": "<one plain sentence on what the project is>", "files": <code files in the whole project>, "parts": [{"id": "<short-kebab-id>", "name": "<2-3 words>", "kind": "<${KINDS.join(' | ')}>", "where": "<1-3 words: the process, thread or machine it runs in or lives on>", "about": "<one plain sentence>", "starts": "<what starts it, a few words>", "paths": ["<path>"], "files": <code files>, "inside": <how many more things run inside it>, "tooling": true, "at": ${AT}}], "links": [{"from": "<part id>", "to": "<part id>", "how": "<${HOWS.join(' | ')}>", "what": "<what passes, a few words>", "at": ${AT}}], "flows": [{"id": "<id>", "name": "<2-4 words>", "starts": "<the trigger>", "steps": [{"from": "<part id>", "to": "<part id>", "what": "<what happens, a few words>"}]}], "decisions": [{"id": "<id>", "part": "<part id>", "what": "<what was chosen>", "cost": "<what it costs or rules out>", "why": "<the reason>", "told": <true when the project itself gives the reason>, "at": ${AT}}], "weak": [{"id": "<id>", "part": "<part id>", "kind": "<${WEAK.join(' | ')}>", "what": "<one plain sentence>", "at": ${AT}}], "rules": [{"id": "<id>", "what": "<what must stay true>", "parts": ["<part id>"], "held": "<${HELD.join(' | ')}>", "at": ${AT}}]}`;

export interface Ask { again?: boolean; refused?: string[] }

// The read.
export function promptFor(folder: string, ask: Ask): string {
  return [
    `You map a software project for a person who did not write its code and has to direct the work on it. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    '',
    'A list of folders is not a map: the person can already see the folders. Find what the folders do not say, in this order.',
    '',
    '1. What starts work. Every trigger: a main or a launch, an HTTP route or a group of routes, a page or screen a person opens, a schedule or a timer, a hotkey, a click, a message on a queue, a file changing, a CLI command, a developer\'s or CI\'s command (build, test, deploy), a library\'s public functions.',
    '2. The parts: as few as tell how it works. 5 to 12 for most projects; up to 16 only when more things than that really run apart (many services, many areas of a big app). A file or two is rarely a part of its own. Follow each trigger to what it reaches. A part is something that runs (a process, a window, a worker, a timer loop, a handler: kind "runs", with what starts it in "starts"), something that keeps state (a database, a file, a cache, saved settings: kind "store"), something the project depends on and does not own (a hosted service, an operating-system permission or API, another program: kind "outside", no paths), or code many parts build on that does not run on its own (a design system or UI kit, a generated API client, shared types and helpers: kind "code", 3 such parts at most). Folders are only a label: "paths" says which code makes the part, one part may span several folders and two parts may share one. Leave out what is not the project\'s own code (node_modules, dist, build, vendor, .git and the like). Together the parts hold all of the project\'s own code: every package and top folder of it is in some part\'s "paths", each part says in "files" how many code files it holds, counted with Glob, and "files" at the top says how many the whole project has (on a project of thousands of files, one Glob a top folder and round numbers will do: no more than about 8 tool calls go on counting). Tests, CI, examples, docs and build tooling together make one part at most, marked "tooling": true and no other part is: it runs, a developer\'s or CI\'s command starts it, and it links by "starts" to what it runs or builds. No part holds more than about a third of the code when it can be split: split a big one by what a person does there (an app\'s pages by area, such as billing, settings and search; an API\'s routes by resource), each its own part that runs, started by its pages or routes. Splitting never costs a store: what keeps state stays a part of its own. Parts that run in the same process, thread or machine give exactly the same words in "where", so they are drawn together. A part with more running or kept inside it than you show says how many in "inside".',
    '3. The links: what passes between two parts, and how. "how" is calls (a direct call inside one process), event (a notification, a callback, a message, a queue), request (HTTP, IPC or RPC across a process line), reads or writes (a store), or starts (launches, schedules or registers it). "what" names what passes ("the copied item", "a paste request"), never "uses it" or "imports its code": an import alone is not a link. Every part has at least one link.',
    '4. The flows, 3 to 6: one thing followed end to end, from a trigger to its last effect, as named steps in order. Every step goes along one of your links, in either direction.',
    '5. The decisions, 4 to 8: choices built into the code that the person should know because each costs something or rules something out (polling where it could listen, one file as the database, an old API, no retry, a secret kept in a file). Say what was chosen, what it costs, and why. "told" is true only when the project itself gives the reason (a comment, a decision record, a document); otherwise give your best reason and leave "told" out.',
    '6. The weak spots, 3 to 8. untested: code no test touches (find the tests first). assumes: something the code takes for granted without checking (one user, the network is up, a file is there). twice: one job done two ways, or copies that drifted apart. big: a file doing too much.',
    '7. The rules, 3 to 6: what must stay true and a change could break without anyone noticing (who may call what, what never leaves the machine, what is always checked before a write). "held" is code when a check in the code keeps it, test when only a test does, words when only a comment or a document says so.',
    '',
    'Proof. Every part, link, decision, weak spot and rule carries "at": the one line of the project that shows it, with its file, its line number and its text copied from the file as you read it, never from memory. For a part that runs, the line that starts it; for a store, the line that opens it; for an outside part, the line that reaches it. A link you believe and cannot show: leave its "at" out, and it is drawn as a guess. A decision, weak spot or rule without a line: leave it out. A line shows that something is there, never that something is missing: before you say nothing calls it, nothing checks it or no test touches it, Grep the whole project for it, and say only what that search showed.',
    '',
    'Size. Read first what declares the system (manifests, entry points, deploy and CI config, route tables), then follow each trigger with Grep only as far as naming what it reaches. Do not read every file. About 60 tool calls, however big the project is.',
    '',
    ...(ask.again
      ? ['A map of this was made before. It is in the data below. Keep the id of every part, flow, decision, weak spot and rule that is still true, change what the code changed, and drop what is gone.', '']
      : []),
    ...(ask.refused?.length
      ? [`Your last answer was refused for these reasons. Put them right: ${ask.refused.join(' ')}`, '']
      : []),
    'Progress. The person watches while you read. Each time you start one of the seven things above, first write its number on a line of its own, as "step 3", with nothing else on the line. Write no other words before your answer.',
    '',
    'Then answer with one JSON object and nothing after it, in this shape:',
    SHAPE,
    'Words are plain and short. Leave out a field or a list that would be empty.',
  ].join('\n');
}

// How far a read has got, from what the agent has written so far: the last "step n" line it wrote, and whether its
// answer has begun after it. A read that writes no such line is at no step, and is still told when it starts writing.
export const STEPS = ['Finding what starts work', 'Naming the parts', 'Tracing the links', 'Following the flows', 'Finding the decisions', 'Looking for weak spots', 'Working out the rules'] as const;
export function stepOf(text: string): { step: number; writing: boolean } {
  let step = 0, at = 0;
  for (const m of text.matchAll(/^[ \t]*step[ \t]+([1-7])[ \t]*$/gim)) { step = Number(m[1]); at = m.index + m[0].length; }
  return { step, writing: /^[ \t]*(?:```|\{)/m.test(text.slice(at)) };
}

// ---- checking what came back: only these fields, each of its type and cut to size; every link, step, decision,
// weak spot and rule on parts that are there. Text from the agent is data: it is only ever shown as text.

// (cut, never through the middle of a character that takes two)
export const cut = (s: string, max: number): string => { const t = s.slice(0, max); return /[\uD800-\uDBFF]$/.test(t) ? t.slice(0, -1) : t; };
export const str = (v: unknown, max: number): string => (typeof v === 'string' ? cut(v.replace(/\s+/g, ' ').trim(), max) : '');
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);
export const obj = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
export const list = <T>(v: unknown, max: number, each: (x: Record<string, unknown>) => T | undefined): T[] =>
  (Array.isArray(v) ? v.map((x) => { const o = obj(x); return o && each(o); }).filter((x): x is T => x !== undefined).slice(0, max) : []);
export const words = (v: unknown, max: number, len: number, each = (s: string) => s) => (Array.isArray(v) ? [...new Set(v.map((x) => str(x, len)).filter(Boolean).map(each))].slice(0, max) : []);
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');   // (cut at 40, it must not end on a dash: the id would not read back the same)
const one = <T extends string>(v: unknown, of: readonly T[]): T | undefined => { const w = typeof v === 'string' ? v.trim().toLowerCase() : v; return of.includes(w as T) ? (w as T) : undefined; };
// A part's paths with none inside another it names: the outermost.
export const outerPaths = (ps: string[]) => ps.filter((q) => !ps.some((o) => o !== q && o !== '.' && q.startsWith(`${o}/`)));
export const tidy = (p: string) => p.replace(/^\.\//, '').replace(/\/+$/, '') || '.';

export function atOf(raw: unknown): At | undefined {
  const o = obj(raw), file = o && tidy(str(o.file, 200)), line = o && num(o.line);
  // A path that climbs out of the project is no proof of anything in it.
  if (!o || !file || file === '.' || file.startsWith('/') || file.split('/').includes('..') || !line) return undefined;
  return { file, line, text: str(o.text, 200) };
}

// Ids are made unique in the order they came.
export function named<T extends { id: string }>(items: T[], fallback: string): T[] {
  const out: T[] = [];
  for (const it of items) {
    const base = it.id || fallback;
    let id = base, n = 2;
    while (out.some((q) => q.id === id)) id = `${base}-${n++}`;
    out.push({ ...it, id });
  }
  return out;
}

// Flows, each step along a link that is there, in either direction.
function flowsOf(raw: unknown, max: number, id: (v: unknown) => string | undefined, joined: Set<string>): Flow[] {
  return named(list(raw, max, (x): Flow | undefined => {
    const name = str(x.name, 40);
    const steps = list(x.steps, 16, (s): Step | undefined => {
      const from = id(s.from), to = id(s.to);
      return from && to && joined.has(`${from}>${to}`) ? { from, to, what: str(s.what, 100) } : undefined;
    });
    return name && steps.length >= 2 ? { id: slug(str(x.id, 40)) || slug(name), name, starts: str(x.starts, 80), steps } : undefined;
  }), 'flow');
}

function mapOf(raw: unknown): ArchMap | undefined {
  const o = obj(raw);
  if (!o) return undefined;
  // (more parts are read than a map may have, so that judge can say there are too many: cut here, the parts past
  // the limit and every link to them would go without a word)
  const parts = named(list(o.parts, 24, (x): Part | undefined => {
    const name = str(x.name, 40);
    if (!name) return undefined;
    const kind = one(x.kind, KINDS) ?? 'code';
    const part: Part = { id: slug(str(x.id, 40)) || slug(name), name, kind, about: str(x.about, 300), paths: kind === 'outside' ? [] : words(x.paths, 24, 200, tidy) };
    const where = str(x.where, 40), starts = str(x.starts, 80), at = atOf(x.at), files = num(x.files), inside = num(x.inside);
    if (where) part.where = where;
    if (starts && kind === 'runs') part.starts = starts;
    if (at) part.at = at;
    if (files) part.files = files;
    if (inside) part.inside = inside;
    if (x.tooling === true) part.tooling = true;
    return part;
  }), 'part');
  if (!parts.length) return undefined;
  const ids = new Set(parts.map((p) => p.id)), id = (v: unknown) => { const s = slug(str(v, 40)); return ids.has(s) ? s : undefined; };

  const seen = new Set<string>();
  const links = list(o.links, 120, (x): Link | undefined => {
    const from = id(x.from), to = id(x.to), how = one(x.how, HOWS) ?? 'calls', key = `${from}>${to}>${how}`;
    if (!from || !to || from === to || seen.has(key)) return undefined;
    seen.add(key);
    const at = atOf(x.at);
    return { from, to, how, what: str(x.what, 80), ...(at ? { at } : {}) };
  });
  const joined = new Set(links.flatMap((l) => [`${l.from}>${l.to}`, `${l.to}>${l.from}`]));

  // (24: a read again keeps the flows found since by "Find more flows")
  const flows = flowsOf(o.flows, 24, id, joined);

  const decisions = named(list(o.decisions, 8, (x): Decision | undefined => {
    const part = id(x.part), what = str(x.what, 160), at = atOf(x.at), why = str(x.why, 200);
    if (!part || !what || !at) return undefined;
    return { id: slug(str(x.id, 40)) || slug(what), part, what, cost: str(x.cost, 200), ...(why ? { why } : {}), ...(why && x.told === true ? { told: true } : {}), at };
  }), 'decision');

  const weak = named(list(o.weak, 8, (x): Weak | undefined => {
    const part = id(x.part), kind = one(x.kind, WEAK), what = str(x.what, 200), at = atOf(x.at);
    return part && kind && what && at ? { id: slug(str(x.id, 40)) || slug(what), part, kind, what, at } : undefined;
  }), 'weak');

  const rules = named(list(o.rules, 6, (x): Rule | undefined => {
    const what = str(x.what, 200), at = atOf(x.at), on = [...new Set(words(x.parts, 8, 40).map(id).filter((p): p is string => !!p))];
    return what && at ? { id: slug(str(x.id, 40)) || slug(what), what, parts: on, held: one(x.held, HELD) ?? 'words', at } : undefined;
  }), 'rule');

  const files = num(o.files);
  return { summary: str(o.summary, 300), ...(files ? { files } : {}), parts, links, flows, decisions, weak, rules };
}

// JSON read with a slip forgiven: a bracket too many, a comma missing or left over, an end cut off. An answer of
// 20,000 characters written by hand now and then has one, and the minutes it took are not thrown away for it.
function loose(text: string): unknown {
  let i = 0;
  const ws = () => { while (i < text.length && /[\s,]/.test(text[i]!)) i++; };
  const string = (): string => {
    const from = i++;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i++;
    try { return JSON.parse(text.slice(from, i)) as string; } catch { return text.slice(from + 1, i - 1); }
  };
  const value = (): unknown => {
    ws();
    const c = text[i];
    if (c === '{') {
      i++;
      const o: Record<string, unknown> = {};
      for (;;) {
        ws();
        if (i >= text.length) return o;
        if (text[i] === '}') { i++; return o; }
        if (text[i] !== '"') { i++; continue; }   // (a bracket that closes nothing, or stray text: passed over)
        const k = string();
        ws();
        if (text[i] === ':') i++;
        o[k] = value();
      }
    }
    if (c === '[') {
      i++;
      const a: unknown[] = [];
      for (;;) {
        ws();
        if (i >= text.length) return a;
        if (text[i] === ']') { i++; return a; }
        if (text[i] === '}' || text[i] === ':') { i++; continue; }
        a.push(value());
      }
    }
    if (c === '"') return string();
    const m = /^(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 40));
    if (!m) { i++; return null; }
    i += m[0].length;
    return JSON.parse(m[0]);
  };
  return value();
}

// The agent's answer as a map: the JSON object in it, checked. It may sit in a fence, be the whole answer, or come
// after a first try the agent gave up on, so every object that starts a line is tried, the last first; then a few of
// them again with a slip forgiven.
export const readAnswer = (text: string): ArchMap | undefined => answerOf(text, mapOf);
export function answerOf<T>(text: string, of: (raw: unknown) => T | undefined): T | undefined {
  const fenced = /```(?:json)?([\s\S]*?)```/g, tries: string[] = [];
  for (let m = fenced.exec(text); m; m = fenced.exec(text)) tries.push(m[1]!);
  const b = text.lastIndexOf('}'), starts = /^[ \t]*\{/gm;
  for (let m = starts.exec(text); m && tries.length < 400; m = starts.exec(text)) if (b > m.index) tries.push(text.slice(m.index, b + 1));
  tries.reverse();
  for (const t of tries) {
    try {
      const got = of(JSON.parse(t));
      if (got) return got;
    } catch { /* the next */ }
  }
  // (the last few and the first few: a whole answer is among them, and the rest are objects inside one)
  for (const t of tries.length > 12 ? [...tries.slice(0, 6), ...tries.slice(-6)] : tries) {
    try {
      const got = of(loose(t));
      if (got) return got;
    } catch { /* a number JSON does not have, or brackets nested thousands deep: the next */ }
  }
  return undefined;
}

// ---- judging a map, with no person looking and on any project: does it say what the folders don't?

interface Verdict {
  proof: number;        // the share of parts and links that carry a line
  problems: string[];   // why it is refused; none: it is kept
}

export function judge(m: ArchMap): Verdict {
  const own = m.parts.filter((p) => p.kind !== 'outside'), runs = m.parts.filter((p) => p.kind === 'runs');
  const claims = m.parts.length + m.links.length, shown = m.parts.filter((p) => p.at).length + m.links.filter((l) => l.at).length;
  const proof = claims ? shown / claims : 0;
  const names = (ps: Part[]) => ps.map((p) => p.name).join(', ');
  const problems: string[] = [];
  if (!runs.length) problems.push('Nothing in the map runs: name what starts work and what it starts.');
  const unstarted = runs.filter((p) => !p.starts);
  if (unstarted.length) problems.push(`These run and do not say what starts them: ${names(unstarted)}.`);
  const shared = m.parts.filter((p) => p.kind === 'code');
  if (shared.length > 3) problems.push(`${shared.length} parts are shared code that runs nowhere; 3 at most, and the rest belong to the parts that run them.`);
  // Held against the project's whole count, where the read gave one (a read from before it was asked did not):
  // code no part holds, and one part holding most of it.
  const held = own.reduce((n, p) => n + (p.files ?? 0), 0), whole = Math.max(m.files ?? 0, held);
  if (m.files && held < m.files * 0.7) problems.push(`The parts hold ${held} of the project's ${m.files} code files: say which part holds the rest (often a UI kit, a client package, tests or tooling).`);
  // (the tests and tooling are often most of a small library's files, and are not split)
  const most = own.filter((p) => !!m.files && !p.tooling && whole > 40 && (p.files ?? 0) > whole / 2);
  if (most.length) problems.push(`${names(most)} holds over half of the code: split it by what a person does there.`);
  if (m.parts.length > 16) problems.push(`${m.parts.length} parts; 16 at most. Put together what runs together and say how many are inside.`);
  if (proof < 0.8) problems.push(`${claims - shown} of ${claims} parts and links carry no line of the project.`);
  const vague = m.links.filter((l) => !l.what || /^(uses|imports)\b/i.test(l.what));
  if (vague.length) problems.push(`${vague.length} links do not say what passes.`);
  const linked = new Set(m.links.flatMap((l) => [l.from, l.to]));
  // Shared code is linked to nothing by design: everything uses it, and a line to each part would say nothing.
  const alone = m.parts.filter((p) => p.kind !== 'code' && !linked.has(p.id));
  if (m.parts.length > 1 && alone.length) problems.push(`Nothing links to these: ${names(alone)}.`);
  if (!m.flows.some((f) => f.steps.length >= 3)) problems.push('No flow follows one thing through three steps or more along the links.');
  // A read that ran short says little past the parts: the flows, decisions, weak spots and rules are what the map is for.
  const thin = [m.flows.length < 3 && 'flows', m.decisions.length < 3 && 'decisions', m.weak.length < 2 && 'weak spots', m.rules.length < 2 && 'rules'].filter((x): x is string => !!x);
  if (thin.length) problems.push(`Too few ${thin.join(', ')}: the read ran short.`);
  return { proof, problems };
}

// ---- two answers that need no read

// What a change to one part touches: the parts linked to it, and the parts that lean on it through those.
export function touches(m: ArchMap, part: string) {
  // A caller leans on what it calls, asks, reads or starts; a listener and a store's reader lean on who sends or writes.
  const leans = (l: Link): [string, string] => (l.how === 'event' || l.how === 'writes' ? [l.to, l.from] : [l.from, l.to]);
  const near = new Set(m.links.flatMap((l) => (l.from === part ? [l.to] : l.to === part ? [l.from] : [])));
  const far = new Set<string>(), queue = [part];
  for (let at = queue.shift(); at; at = queue.shift()) {
    for (const l of m.links) {
      const [who, on] = leans(l);
      if (on === at && who !== part && !far.has(who)) { far.add(who); queue.push(who); }
    }
  }
  return { near: [...near], far: [...far].filter((p) => !near.has(p)) };
}

// Where state lives, from the map's own links: what keeps it, and the parts that write it, read it or reach it
// some other way. What keeps state is a store, or something outside that a part reads from or writes to (a hosted
// database, the system's pasteboard). A link between a part and one of those is the part's use of it, whichever way
// it was written; between two of them, the first's use of the second.
export interface Holder { part: Part; writes: string[]; reads: string[]; uses: string[] }
export function holdersOf(m: ArchMap): { holders: Holder[]; links: Link[] } {
  const kind = new Map(m.parts.map((p) => [p.id, p.kind]));
  const kept = new Set(m.links.filter((l) => l.how === 'reads' || l.how === 'writes').flatMap((l) => [l.from, l.to]).filter((id) => kind.get(id) === 'outside'));
  const holders = new Map(m.parts.filter((p) => p.kind === 'store' || kept.has(p.id)).map((p): [string, Holder] => [p.id, { part: p, writes: [], reads: [], uses: [] }]));
  const links = m.links.filter((l) => holders.has(l.from) || holders.has(l.to));
  for (const l of links) {
    const h = holders.get(l.to) ?? holders.get(l.from)!, who = h.part.id === l.to ? l.from : l.to;
    const into = l.how === 'writes' ? h.writes : l.how === 'reads' ? h.reads : h.uses;
    if (!into.includes(who)) into.push(who);
  }
  return { holders: [...holders.values()], links };
}

// What moved between two reads of one project: what is new, what is gone, and each rule that is held by less than it was.
function changes(before: ArchMap, after: ArchMap) {
  const moved = <T>(a: T[], b: T[], key: (x: T) => string) => {
    const was = new Set(a.map(key)), is = new Set(b.map(key));
    return { added: b.filter((x) => !was.has(key(x))), gone: a.filter((x) => !is.has(key(x))) };
  };
  const byId = (x: { id: string }) => x.id, strength = (h: Held) => HELD.length - HELD.indexOf(h);
  return {
    parts: moved(before.parts, after.parts, byId),
    links: moved(before.links, after.links, (l) => `${l.from}>${l.to}>${l.how}`),
    flows: moved(before.flows, after.flows, byId),
    decisions: moved(before.decisions, after.decisions, byId),
    weak: moved(before.weak, after.weak, byId),
    rules: moved(before.rules, after.rules, byId),
    loosened: after.rules.filter((r) => { const was = before.rules.find((q) => q.id === r.id); return !!was && strength(r.held) < strength(was.held); }),
  };
}

// What moved since the read before, as it is kept and shown: the thing, which way it moved, and its words.
export interface Moved { what: 'part' | 'link' | 'flow' | 'decision' | 'weak' | 'rule'; way: 'new' | 'gone' | 'looser'; name: string }
export function movedOf(before: ArchMap, after: ArchMap): Moved[] {
  const c = changes(before, after), out: Moved[] = [];
  const name = (m: ArchMap, id: string) => m.parts.find((p) => p.id === id)?.name ?? id;
  const each = <T>(what: Moved['what'], d: { added: T[]; gone: T[] }, say: (x: T, m: ArchMap) => string) => {
    for (const x of d.added) out.push({ what, way: 'new', name: say(x, after) });
    for (const x of d.gone) out.push({ what, way: 'gone', name: say(x, before) });
  };
  each('part', c.parts, (p) => p.name);
  each('link', c.links, (l, m) => `${name(m, l.from)} → ${name(m, l.to)}: ${l.what || l.how}`);
  each('flow', c.flows, (f) => f.name);
  each('decision', c.decisions, (d) => d.what);
  each('weak', c.weak, (w) => w.what);
  each('rule', c.rules, (r) => r.what);
  for (const r of c.loosened) out.push({ what: 'rule', way: 'looser', name: r.what });
  return out.slice(0, 40);
}

// A map as it is kept, one per project: which project, its name then, when it was read, and what moved since the
// read before. v says how it was read: a map from the earlier read, of folders, is not one of these.
export interface Saved { v: 2; project: string; name: string; at: number; map: ArchMap; moved?: Moved[] }
export function savedOf(raw: unknown): Saved | undefined {
  const o = obj(raw), map = o?.v === 2 ? mapOf(o.map) : undefined;
  if (!o || !map || typeof o.project !== 'string' || typeof o.at !== 'number') return undefined;
  const moved = list(o.moved, 40, (x): Moved | undefined => {
    const what = one(x.what, ['part', 'link', 'flow', 'decision', 'weak', 'rule'] as const), way = one(x.way, ['new', 'gone', 'looser'] as const), name = str(x.name, 200);
    return what && way && name ? { what, way, name } : undefined;
  });
  return { v: 2, project: o.project, name: str(o.name, 120), at: o.at, map, ...(moved.length ? { moved } : {}) };
}

// The map as the next read is given it: what was said, without the lines, which are copied again from the code.
export const keptForRead = (m: ArchMap) => JSON.stringify({
  summary: m.summary,
  parts: m.parts.map(({ id, name, kind, about, paths }) => ({ id, name, kind, about, paths })),
  flows: m.flows.map(({ id, name }) => ({ id, name })),
  decisions: m.decisions.map(({ id, part, what }) => ({ id, part, what })),
  weak: m.weak.map(({ id, part, kind, what }) => ({ id, part, kind, what })),
  rules: m.rules.map(({ id, what, held }) => ({ id, what, held })),
});

// ---- more flows: a short read, asked for from the panel, for flows the map does not have yet. Given the map's
// parts, links and the flows it has; up to 6 more each time, each step along one of its links.
export const MORE_FLOWS = 6;
export function flowsPrompt(folder: string): string {
  return [
    `You find more flows in a software project, for a person who did not write its code and has to direct the work on it. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    '',
    'The data below is one JSON object: the project\'s map as an earlier read made it. "parts": each part, with its id, kind and the code that makes it. "links": what passes between two parts. "flows": the flows the map already has, by name and steps.',
    '',
    `Find up to ${MORE_FLOWS} more flows the map does not have: each one thing a person or the system does, followed end to end from its trigger to its last effect, as named steps in order. Look for the triggers first (routes, screens, schedules, commands, events) and pick the ones that matter most to how the project works. Not one already in "flows", not one only a few words apart from one there, and not a piece of one there. Every step goes along one of the links, in either direction, between part ids from the data. A flow the links cannot carry: leave it out. Fewer, or none, is a fine answer when that is all there is.`,
    '',
    'About 20 tool calls, however big the project is. Answer with one JSON object and nothing else, in this shape:',
    '{"flows": [{"id": "<id>", "name": "<2-4 words>", "starts": "<the trigger>", "steps": [{"from": "<part id>", "to": "<part id>", "what": "<what happens, a few words>"}]}]}',
    'Words are plain and short.',
  ].join('\n');
}
export const flowsData = (m: ArchMap): string => JSON.stringify({
  parts: m.parts.map(({ id, name, kind, paths }) => ({ id, name, kind, ...(paths.length ? { paths } : {}) })),
  links: m.links.map(({ from, to, how, what }) => ({ from, to, how, what })),
  flows: m.flows.map(({ name, steps }) => ({ name, steps: steps.map((s) => `${s.from} → ${s.to}: ${s.what}`) })),
});
// The new flows, checked against the map: on its parts and links, not one it has (by name, or by the same steps),
// their ids apart from its own. An empty list is an answer: there were none.
export function readFlows(text: string, m: ArchMap): Flow[] | undefined {
  const ids = new Set(m.parts.map((p) => p.id)), id = (v: unknown) => { const s = slug(str(v, 40)); return ids.has(s) ? s : undefined; };
  const joined = new Set(m.links.flatMap((l) => [`${l.from}>${l.to}`, `${l.to}>${l.from}`]));
  const route = (f: Flow) => f.steps.map((s) => `${s.from}>${s.to}`).join(',');
  const names = new Set(m.flows.map((f) => f.name.toLowerCase())), routes = new Set(m.flows.map(route));
  return answerOf(text, (raw) => {
    const o = obj(raw);
    if (!o || !Array.isArray(o.flows)) return undefined;
    const fresh = flowsOf(o.flows, MORE_FLOWS, id, joined).filter((f) => !names.has(f.name.toLowerCase()) && !routes.has(route(f)));
    return named([...m.flows, ...fresh], 'flow').slice(m.flows.length);
  });
}

// ---- what the project depends on: a second, shorter read, made the first time the person asks for that map. The
// packages the project's own manifests name and its code uses when it runs, each with the parts that import it and
// the manifest line that names it; and how many more are only for building and testing. (The services and system
// APIs it reaches are already parts, of kind "outside".)

export interface Pkg { name: string; v?: string; about: string; parts: string[]; at?: At }
export interface Deps { packages: Pkg[]; more?: number; dev?: number }
export const PKG = 'pkg:', DEV = `${PKG}~dev`;

export function depsPrompt(folder: string): string {
  return [
    `You list what a software project depends on, for a person who did not write its code and has to direct the work on it. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    '',
    'The data below is one JSON object. "parts" is the project\'s parts as an earlier read named them: each with its id, its name and the code that makes it.',
    '',
    'Find the packages the project names itself, in its manifests (package.json, Cargo.toml, pyproject.toml or requirements.txt, go.mod, Gemfile, pom.xml or build.gradle, Package.swift and the like; in a workspace, every package\'s manifest). Not what those packages bring with them, and not the project\'s own packages naming each other.',
    '',
    '1. "packages": the ones its code uses when it runs, 24 at most, those most of the code leans on first. For each: "name", as the manifest writes it; "v", the version the manifest asks for; "about", what this project uses it for, in a few plain words (not what the package says of itself); "parts", the ids of the parts whose code imports it, found with Grep for its import in each part\'s code; and "at", the manifest line that names it, with its file, its line number and its text copied from the file as you read it, never from memory. A package no part\'s code imports: leave it out.',
    '2. "more": how many such packages you left out past 24.',
    '3. "dev": how many packages are named only for building, testing, linting or types (devDependencies, dev-dependencies, test groups and the like).',
    '',
    'About 25 tool calls, however big the project is. Answer with one JSON object and nothing else, in this shape:',
    `{"packages": [{"name": "<package>", "v": "<version asked for>", "about": "<what the project uses it for>", "parts": ["<part id>"], "at": ${AT}}], "more": <number>, "dev": <number>}`,
    'Words are plain and short. Leave out a field that would be empty.',
  ].join('\n');
}
export const depsData = (m: ArchMap): string => JSON.stringify({ parts: m.parts.filter((p) => p.kind !== 'outside').map(({ id, name, paths }) => ({ id, name, paths })) });

// Checking what came back, as for a map: only these fields, each of its type and cut to size.
function depsOf(raw: unknown): Deps | undefined {
  const o = obj(raw);
  // (a project with no packages it runs on leaves them out, as the prompt allows; a package on its own, tried as
  // the answer, is no answer)
  if (!o || (!Array.isArray(o.packages) && Object.keys(o).some((k) => k !== 'more' && k !== 'dev'))) return undefined;
  const seen = new Set<string>();
  const packages = list(o.packages, 30, (x): Pkg | undefined => {
    const name = str(x.name, 80);
    if (!name || name.startsWith('~') || seen.has(name)) return undefined;
    seen.add(name);
    const v = str(x.v, 40), at = atOf(x.at);
    return { name, ...(v ? { v } : {}), about: str(x.about, 200), parts: words(x.parts, 24, 40, slug).filter(Boolean), ...(at ? { at } : {}) };
  });
  const more = num(o.more), dev = num(o.dev);
  return { packages, ...(more ? { more } : {}), ...(dev ? { dev } : {}) };
}
export const readDeps = (text: string): Deps | undefined => answerOf(text, depsOf);

// As it is kept, one per project, until the project is read again.
// (map: when the map it was read for was built, so it is never paired with another)
export interface KeptDeps extends Deps { v: 1; project: string; map: number; at: number }
export function keptDepsOf(raw: unknown): KeptDeps | undefined {
  const o = obj(raw), deps = o?.v === 1 ? depsOf(o) : undefined;
  return o && deps && typeof o.project === 'string' && typeof o.map === 'number' && typeof o.at === 'number' ? { v: 1, project: o.project, map: o.map, at: o.at, ...deps } : undefined;
}

// The packages as the map shows them: each with the parts of this map that use it, most used first; one no part of
// the map uses is left out. The ones only for building and testing stand as one, used by the part that is the
// tests and tooling, if the map has one.
export function packagesOf(d: Deps, m: ArchMap): (Pkg & { id: string })[] {
  const own = new Set(m.parts.filter((p) => p.kind !== 'outside').map((p) => p.id));
  const out = d.packages.map((p) => ({ ...p, id: `${PKG}${p.name}`, parts: p.parts.filter((id) => own.has(id)) })).filter((p) => p.parts.length).sort((a, b) => b.parts.length - a.parts.length);
  const tooling = m.parts.find((p) => p.tooling);
  if (d.dev) out.push({ id: DEV, name: 'Build and test tools', about: `${d.dev} ${d.dev === 1 ? 'package' : 'packages'} used only to build and test.`, parts: tooling ? [tooling.id] : [] });
  return out;
}
