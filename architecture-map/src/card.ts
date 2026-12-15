// The panel at the map's right. With no part picked it is the project's: its folder and what it is, what each colour
// on the map stands for and the button that reads the project again, then its
// flows, the choices built into the code, where it is weak and what must stay true, each a row that opens and lights
// its place on the map. With a part picked it is that part's: what starts it, what it reaches and what reaches it,
// and the same rows for it alone, then what a change to it touches. On the map of what the project depends on, a
// package picked has one of its own. Each list folds away under its title, and all are folded when the panel turns
// to a project or a part (but a package's users). Everything in it is the agent's words, so it is set as text only.
import { ROLE_KIND, ROLE_NAME, type CodeMap, type CodePart } from './code';
import { el, icon } from './icons';
import { KINDS, KIND_NAME, outerPaths, touches, type ArchMap, type At, type Link, type Moved, type Part, type Pkg } from './read';

export const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const WEAK_NAME = { untested: 'No test', assumes: 'Taken for granted', twice: 'Done twice', big: 'Too big' } as const;
const HELD_NAME = { code: 'A check in the code keeps it', test: 'Only a test keeps it', words: 'Only words keep it' } as const;
const WAY_NAME = { new: 'New', gone: 'Gone', looser: 'Kept by less' } as const;
const MOVED_NAME = { part: 'part', link: 'link', flow: 'flow', decision: 'decision', weak: 'weak spot', rule: 'rule' } as const;

// What the panel can do to the page: go to a part, open or shut a row (its key is "flow:id" and the like), fold a
// list away or open it, put the panel itself away, read again, and set what went wrong as an alert. lists holds the
// keys of the lists that are open.
export interface Acts {
  go(id: string | null): void;
  open: string | null;
  toggle(key: string): void;
  lists: ReadonlySet<string>;
  fold(key: string): void;
  hide(): void;
  again(): void;     // read again, saying what the last read left out
  rebuild(): void;   // read again
  code(): void;      // read the Code map again
  flows(): void;     // find more flows
  trouble(text: string): HTMLElement;
}
// The project the panel is of: its folder in full and as shown, when its map was built ("Built 3m ago"), and what
// went wrong with its last read, if anything did. (Its name is over the map.)
interface Of { folder: string; short: string; built: string; trouble?: string }

// A panel's title, with the button that puts the part or package away. (Each button the page may draw again has a
// data-k, by which the one in its place takes the focus.)
function closeHead(title: string, a: Acts): HTMLElement {
  const head = el('header'), x = el('button', 'c-ibtn');
  head.append(el('h3', '', title));
  head.querySelector('h3')!.tabIndex = -1;   // (it takes the focus when the panel turns to it)
  x.type = 'button';
  x.title = 'Close';
  x.setAttribute('aria-label', 'Close');
  x.dataset.k = 'close';
  x.append(icon('close', 14));
  x.addEventListener('click', () => a.go(null));
  head.append(x);
  return head;
}
// A part to go to, with a line beside it.
function partItem(p: { id: string; name: string }, text: string, a: Acts): HTMLElement {
  const li = el('li'), b = el('button', '', p.name);
  b.type = 'button';
  b.dataset.k = `part:${p.id}`;
  b.addEventListener('click', () => a.go(p.id));
  li.append(b, el('span', '', text));
  return li;
}

// The line of the project a claim stands on: its file and number, and the line as it was read.
function proof(at: At): HTMLElement {
  const d = el('div', 'at');
  d.append(el('code', '', `${at.file}:${at.line}`));
  if (at.text) d.append(el('pre', '', at.text));
  return d;
}
const fact = (label: string, text: string) => { const p = el('p', 'fact'); p.append(el('i', '', label), document.createTextNode(text)); return p; };

// A list under its title, which folds it away and says how many it holds.
// (after: shown under the list when it is open, as the button that finds more flows)
function section(out: HTMLElement[], a: Acts, key: string, title: string, items: HTMLElement[], cls = '', after?: HTMLElement) {
  if (!items.length && !after) return;
  const shut = !a.lists.has(key), s = el('section', shut ? 'is-shut' : ''), h = el('h4'), b = el('button');
  b.type = 'button';
  b.setAttribute('aria-expanded', String(!shut));
  b.append(el('span', '', title), el('em', '', String(items.length)), icon('chevron', 14));
  b.dataset.k = `list:${key}`;   // (the page finds the button again by this after it draws the panel anew)
  b.addEventListener('click', () => a.fold(key));
  h.append(b);
  s.append(h);
  if (!shut) {
    const ul = el('ul', cls);
    for (const li of items) ul.append(li);
    s.append(ul);
    if (after) s.append(after);
  }
  out.push(s);
}

// A row that opens: its words, a line under them, and what shows once it is open.
function row(a: Acts, key: string, words: string, under: string, inside: () => HTMLElement[]): HTMLElement {
  const on = a.open === key, li = el('li', `item${on ? ' is-open' : ''}`), b = el('button');
  b.type = 'button';
  b.setAttribute('aria-expanded', String(on));
  b.append(el('b', '', words));
  if (under) b.append(el('span', '', under));
  b.dataset.k = key;
  b.addEventListener('click', () => a.toggle(key));
  li.append(b);
  if (on) { const d = el('div', 'more'); d.append(...inside()); li.append(d); }
  return li;
}

// The rows for the flows, decisions, weak spots and rules given: the whole project's, or one part's.
function rows(out: HTMLElement[], map: ArchMap, a: Acts, only?: string) {
  const name = (id: string) => map.parts.find((p) => p.id === id)?.name ?? id;
  const flows = map.flows.filter((f) => !only || f.steps.some((s) => s.from === only || s.to === only));
  // (the project's flows end with the button that finds more: a read gives a few, and a big project has many)
  let more: HTMLElement | undefined;
  if (!only) {
    const b = more = el('button', 'c-btn more-flows', 'Find more flows');
    b.type = 'button';
    b.title = 'Your agent looks for flows this map doesn\'t have yet';
    b.dataset.k = 'flows';
    b.prepend(icon('search', 14));
    b.addEventListener('click', a.flows);
  }
  section(out, a, 'flows', only ? 'Flows through it' : 'Flows', flows.map((f) => row(a, `flow:${f.id}`, f.name, f.starts, () => {
    const ol = el('ol', 'steps');
    for (const s of f.steps) { const li = el('li'); li.append(el('b', '', `${name(s.from)} → ${name(s.to)}`), el('span', '', s.what)); ol.append(li); }
    return [ol];
  })), '', more);
  section(out, a, 'decisions', only ? 'Decided here' : 'Decisions', map.decisions.filter((d) => !only || d.part === only).map((d) => row(a, `decision:${d.id}`, d.what, only ? '' : name(d.part), () => [
    ...(d.cost ? [fact('Costs', d.cost)] : []),
    ...(d.why ? [fact(d.told ? 'Why, as the project says' : 'Why, as a guess', d.why)] : []),
    proof(d.at),
  ])));
  section(out, a, 'weak', 'Weak spots', map.weak.filter((w) => !only || w.part === only).map((w) => row(a, `weak:${w.id}`, w.what, only ? WEAK_NAME[w.kind] : `${WEAK_NAME[w.kind]} · ${name(w.part)}`, () => [proof(w.at)])));
  section(out, a, 'rules', only ? 'Rules it keeps' : 'Rules', map.rules.filter((r) => !only || r.parts.includes(only)).map((r) => row(a, `rule:${r.id}`, r.what, HELD_NAME[r.held], () => [
    ...(r.parts.length && !only ? [fact('On', r.parts.map(name).join(', '))] : []),
    proof(r.at),
  ])));
}

// The project's panel.
export function projectCard(of: Of, map: ArchMap, a: Acts, gaps: string[], moved: Moved[] | undefined): HTMLElement[] {
  const out: HTMLElement[] = [];
  const head = el('header');
  const folder = el('p', 'folder');
  folder.title = of.folder;
  folder.append(icon('folder', 14), el('span', '', of.short));
  head.append(folder);
  const x = el('button', 'c-ibtn hide');
  x.type = 'button';
  x.title = 'Hide panel';
  x.setAttribute('aria-label', 'Hide panel');
  x.dataset.k = 'hide';
  x.append(icon('panel', 16));
  x.addEventListener('click', a.hide);
  head.append(x);
  out.push(head);
  if (map.summary) out.push(el('p', 'summary', map.summary));
  const guesses = map.links.filter((l) => !l.at).length;
  out.push(el('p', 'where', `${count(map.parts.length, 'part')} · ${count(map.links.length, 'link')}${guesses ? `, ${guesses} a guess` : ''}`));
  // What each colour on the map stands for, in the words on its rings; only the kinds this map has.
  const legend = el('div', 'legend');
  for (const k of KINDS) {
    if (!map.parts.some((p) => p.kind === k)) continue;
    const item = el('span');
    item.dataset.kind = k;
    item.append(el('i'), document.createTextNode(KIND_NAME[k]));
    legend.append(item);
  }
  out.push(legend);
  const again = el('div', 'rebuild'), b = el('button', 'c-btn', 'Rebuild');
  b.type = 'button';
  b.title = 'Read the project again';
  b.dataset.k = 'rebuild';
  b.prepend(icon('rebuild', 14));
  b.addEventListener('click', a.rebuild);
  again.append(b, el('span', 'built', of.built));
  out.push(again);
  if (of.trouble) out.push(a.trouble(of.trouble));
  if (gaps.length) {
    const s = el('section', 'gaps');
    s.append(el('h4', '', 'Gaps in this map'));
    const ul = el('ul');
    for (const g of gaps) { const li = el('li'); li.append(el('span', '', g)); ul.append(li); }
    s.append(ul);
    const b = el('button', 'c-btn', 'Read again');
    b.type = 'button';
    b.dataset.k = 'again';
    b.addEventListener('click', a.again);
    s.append(b);
    out.push(s);
  }
  section(out, a, 'moved', 'Changed since the last read', (moved ?? []).map((m) => { const li = el('li'); li.append(el('b', '', `${WAY_NAME[m.way]} ${MOVED_NAME[m.what]}`), el('span', '', m.name)); return li; }), 'moved');
  rows(out, map, a);
  return out;
}

// One part's panel.
export function partCard(part: Part, map: ArchMap, a: Acts): HTMLElement[] {
  const byId = new Map(map.parts.map((p) => [p.id, p]));
  const out: HTMLElement[] = [closeHead(part.name, a)];

  const where = el('p', 'where');
  where.dataset.kind = part.kind;
  where.append(el('i'), document.createTextNode(`${KIND_NAME[part.kind]}${part.where ? ` · ${part.where}` : ''}`));
  out.push(where);
  if (part.about) out.push(el('p', 'about', part.about));
  if (part.starts) out.push(fact('Started by', part.starts));
  if (part.inside) out.push(fact('Inside', `${part.inside} more ${part.inside === 1 ? 'thing runs' : 'things run'} in it than the map shows.`));
  if (part.paths.length) {
    const path = el('code', 'path', outerPaths(part.paths).slice(0, 12).join('   '));
    if (part.files) path.append(el('em', '', count(part.files, 'file')));
    out.push(path);
  }
  if (part.at) out.push(proof(part.at));

  const linkItems = (links: Link[], other: (l: Link) => string) => links.flatMap((l) => {
    const p = byId.get(other(l));
    return p ? [partItem(p, `${l.how}${l.what ? ` · ${l.what}` : ''}${l.at ? '' : ' · a guess'}`, a)] : [];
  });
  section(out, a, 'reaches', 'Reaches', linkItems(map.links.filter((l) => l.from === part.id), (l) => l.to));
  section(out, a, 'reached', 'Reached by', linkItems(map.links.filter((l) => l.to === part.id), (l) => l.from));
  rows(out, map, a, part.id);

  // What a change here touches, from the links alone.
  const t = touches(map, part.id), names = (ids: string[]) => ids.map((id) => byId.get(id)?.name ?? id).join(', ');
  const reach: HTMLElement[] = [];
  const add = (label: string, text: string) => { if (text) { const li = el('li'); li.append(el('b', '', label), el('span', '', text)); reach.push(li); } };
  add('Linked to it', names(t.near));
  add('Lean on it through those', names(t.far));
  section(out, a, 'touches', 'A change here touches', reach, 'moved');
  return out;
}

// A package's panel, on the map of what the project depends on: the version asked for, what the project uses it
// for, the manifest line that names it, and the parts that import it.
export function packageCard(pkg: Pkg, map: ArchMap, a: Acts): HTMLElement[] {
  const out: HTMLElement[] = [closeHead(pkg.name, a)];
  const where = el('p', 'where');
  where.dataset.kind = 'code';
  where.append(el('i'), document.createTextNode(`Package${pkg.v ? ` · ${pkg.v}` : ''}`));
  out.push(where);
  if (pkg.about) out.push(el('p', 'about', pkg.about));
  if (pkg.at) out.push(proof(pkg.at));
  section(out, a, 'used', 'Used by', pkg.parts.flatMap((id) => {
    const p = map.parts.find((q) => q.id === id);
    return p ? [partItem(p, p.about, a)] : [];
  }));
  return out;
}

// ---- the Code map's panels

// The project's, on its Code map: what it is, how much of the code the parts hold (from the code's own count), what
// no part holds and what was set aside, and the button that reads it again.
export function codeCard(of: Of, cm: CodeMap, a: Acts): HTMLElement[] {
  const out: HTMLElement[] = [];
  const head = el('header'), folder = el('p', 'folder'), x = el('button', 'c-ibtn hide');
  folder.title = of.folder;
  folder.append(icon('folder', 14), el('span', '', of.short));
  x.type = 'button';
  x.title = 'Hide panel';
  x.setAttribute('aria-label', 'Hide panel');
  x.dataset.k = 'hide';
  x.append(icon('panel', 16));
  x.addEventListener('click', a.hide);
  head.append(folder, x);
  out.push(head);
  if (cm.summary) out.push(el('p', 'summary', cm.summary));
  const own = cm.parts.filter((p) => !p.outside), outside = cm.parts.length - own.length, imports = cm.links.filter((l) => l.n).length;
  out.push(el('p', 'where', `${count(own.length, 'part')}${outside ? ` · ${count(outside, 'outside service')}` : ''} · ${count(imports, 'line')} of imports`));
  const c = cm.coverage, left = c.files - c.mapped, pct = c.files ? Math.floor((c.mapped / c.files) * 100) : 100;
  const cover = el('p', `cover${left ? ' is-short' : ''}`);
  cover.append(el('b', '', left ? `${count(left, 'file')} in no part` : 'All of the code mapped'), el('span', '', `${pct}% of ${c.files}${c.cut ? ', of what git could list' : ''}`));
  out.push(cover);
  const again = el('div', 'rebuild'), b = el('button', 'c-btn', 'Read again');
  b.type = 'button';
  b.title = 'Read the code again: two git commands, then your agent names the parts';
  b.dataset.k = 'code';
  b.prepend(icon('rebuild', 14));
  b.addEventListener('click', a.code);
  again.append(b, el('span', 'built', of.built));
  out.push(again);
  if (of.trouble) out.push(a.trouble(of.trouble));
  section(out, a, 'loose', 'In no part', c.loose.map((x) => { const li = el('li'); li.append(el('b', '', x.path), el('span', '', count(x.files, 'file'))); return li; }), 'moved');
  section(out, a, 'skipped', 'Left out as not its own', c.skipped.map((x) => { const li = el('li'); li.append(el('b', '', x)); return li; }), 'moved');
  out.push(el('p', 'note', 'Folders, imports and outside services come from the code; your agent only groups the folders and names them.'));
  return out;
}

// One part's, on the Code map: what it is, its folders and files, what it imports and what imports it.
export function codePartCard(part: CodePart, cm: CodeMap, a: Acts): HTMLElement[] {
  const byId = new Map(cm.parts.map((p) => [p.id, p]));
  const out: HTMLElement[] = [closeHead(part.name, a)];
  const where = el('p', 'where');
  where.dataset.kind = ROLE_KIND[part.role];
  where.append(el('i'), document.createTextNode(`${ROLE_NAME[part.role]}${part.where ? ` · ${part.where}` : ''}`));
  out.push(where);
  if (part.about) out.push(el('p', 'about', part.about));
  if (part.paths.length) {
    const path = el('code', 'path', outerPaths(part.paths).join('   '));
    path.append(el('em', '', count(part.files, 'file')));
    out.push(path);
  }
  const items = (links: CodeMap['links'], other: (l: CodeMap['links'][number]) => string) => links.flatMap((l) => {
    const p = byId.get(other(l));
    return p ? [partItem(p, l.n ? l.what : `${l.what} · a guess`, a)] : [];
  });
  section(out, a, 'imports', part.outside ? 'Used by' : 'Imports', part.outside ? items(cm.links.filter((l) => l.to === part.id), (l) => l.from) : items(cm.links.filter((l) => l.from === part.id).sort((x, y) => (y.n ?? 0) - (x.n ?? 0)), (l) => l.to));
  if (!part.outside) section(out, a, 'imported', 'Imported by', items(cm.links.filter((l) => l.to === part.id).sort((x, y) => (y.n ?? 0) - (x.n ?? 0)), (l) => l.from));
  return out;
}
