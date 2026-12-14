// The part clicked, in a card at the map's right: what it is, where, what it does; what it uses and what uses it, each
// a click to go there; the routes it serves, the tables it makes, the settings it reads, its biggest files and the
// packages it uses. Everything in it is the agent's words, so it is set as text only.
import { el, icon } from './icons';
import { ROLE_NAME, type ArchMap, type Link, type Part } from './map';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const tail = (path: string) => path.split('/').slice(-2).join('/');
const said = (l: Link) => (l.what === 'imports its code' ? `imports its code${(l.n ?? 0) > 1 ? ` in ${l.n} places` : ''}` : l.what);

export function cardOf(part: Part, map: ArchMap, go: (id: string) => void, close: () => void): HTMLElement[] {
  const byId = new Map(map.parts.map((p) => [p.id, p]));
  const out: HTMLElement[] = [];
  const head = el('header');
  head.append(el('h3', '', part.name));
  const x = el('button', 'c-ibtn');
  x.type = 'button';
  x.title = 'Close';
  x.setAttribute('aria-label', 'Close');
  x.append(icon('close', 14));
  x.addEventListener('click', close);
  head.append(x);
  out.push(head);

  const where = el('p', 'where');
  where.dataset.role = part.role;
  where.append(el('i'), document.createTextNode(`${ROLE_NAME[part.role]}${part.where ? ` · ${part.where}` : ''}`));
  out.push(where);

  if (part.outside) out.push(el('p', 'path is-note', 'An outside service the code talks to.'));
  else if (part.paths.length) {
    const path = el('code', 'path', part.paths.filter((q, _, all) => !all.some((o) => o !== q && o !== '.' && q.startsWith(`${o}/`))).slice(0, 12).join('   '));
    const size = [part.files ? count(part.files, 'file') : '', part.kb ? `${Math.round(part.kb)} KB` : ''].filter(Boolean).join(' · ');
    if (size) path.append(el('em', '', size));
    out.push(path);
  }
  if (part.about) out.push(el('p', 'about', part.about));

  const section = (title: string, items: HTMLElement[], cls = '') => {
    if (!items.length) return;
    const s = el('section');
    s.append(el('h4', '', title));
    const ul = el('ul', cls);
    for (const li of items) ul.append(li);
    s.append(ul);
    out.push(s);
  };
  const linkItems = (links: Link[], other: (l: Link) => string) => links.flatMap((l) => {
    const p = byId.get(other(l));
    if (!p) return [];
    const li = el('li'), b = el('button', '', p.name);
    b.type = 'button';
    b.addEventListener('click', () => go(p.id));
    li.append(b, el('span', '', said(l)));
    return [li];
  });
  section('Uses', linkItems(map.links.filter((l) => l.from === part.id), (l) => l.to));
  section('Used by', linkItems(map.links.filter((l) => l.to === part.id), (l) => l.from));
  const lines = (xs?: string[]) => (xs ?? []).map((t) => { const li = el('li'); li.append(el('code', '', t)); return li; });
  section('Routes it serves', lines(part.routes), 'lines');
  section('Database tables', lines(part.tables), 'lines');
  section('Environment variables it reads', lines(part.env), 'lines');
  section('Biggest files', (part.top ?? []).map((f) => {
    const li = el('li'), c = el('code', '', tail(f.path));
    c.title = f.path;
    li.append(c, el('span', '', `${Math.round(f.kb)} KB`));
    return li;
  }), 'files');
  section('Packages it uses', (part.deps ?? []).map((d) => {
    const li = el('li');
    li.append(el('code', '', d.name));
    if (d.v) li.append(el('em', '', d.v));
    if (d.files) li.append(el('span', '', `in ${count(d.files, 'file')}`));
    return li;
  }), 'files');
  return out;
}
