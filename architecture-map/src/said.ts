// What the agent said, set from its Markdown: paragraphs, headings, lists (nested, numbered), **bold**, *italic*,
// `code`, code blocks, tables and rules. Built as elements, never as HTML: markup in an answer shows as the text it
// is, and a link shows as its words, since nothing here opens an address. Each word is its own span, so a word
// coming in can fade in. While an answer streams it is set again on every piece: a block whose text did not change
// keeps its element, and in the block being written only the words that are new fade. The classes are those of
// Lobby's own Prose component (x-prose, tok, pre-wrap), which sets the type and the spacing.
import { el } from './icons';

// While words come in, the marks they have not closed yet (**bold**, *italic*, `code`, a [link](…)) show as they
// will once closed, never as typed so far: on the line being written, and never inside a code block.
export function closed(text: string): string {
  if ((text.match(/^ {0,3}(?:```|~~~)/gm) ?? []).length % 2) return text;
  const start = text.lastIndexOf('\n') + 1;
  let line = text.slice(start).trimEnd().replace(/\[([^\]]*)(?:\]\([^)]*)?$/, '$1');
  const prose = line.replace(/`[^`]*`/g, ''), tick = prose.indexOf('`');
  if (tick >= 0) line = line.endsWith('`') ? line.slice(0, -1).trimEnd() : `${line}\``;
  const marks = tick >= 0 ? prose.slice(0, tick) : prose, open: string[] = [];
  for (const m of marks.matchAll(/\*{1,3}|_{1,3}|~~/g)) {
    const run = m[0], i = m.index, before = marks[i - 1] ?? ' ', after = marks[i + run.length] ?? ' ';
    if (run[0] === '_' && /\w/.test(before) && /\w/.test(after)) continue;
    if (open.at(-1) === run && /\S/.test(before)) open.pop();
    else if (/\S/.test(after)) open.push(run);
  }
  return text.slice(0, start) + line + open.reverse().join('');
}

// ---- the blocks of an answer, each with the text it was read from
type Block =
  | { kind: 'p' | 'code' | 'hr'; src: string; text: string }
  | { kind: 'h'; src: string; text: string; depth: number }
  | { kind: 'list'; src: string; items: Item[]; ordered: boolean; start: number }
  | { kind: 'table'; src: string; head: string[]; rows: string[][] };
interface Item { text: string; kids: Block[] }

const FENCE = /^ {0,3}(```|~~~)/, ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/, HEAD = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/, ROW = /^\s*\|.*\|\s*$/, SPLIT = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;
// A row's cells: split at each pipe that is not escaped and not inside `code`.
const cells = (line: string) => {
  const out: string[] = [];
  let cell = '', code = '';
  const s = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === '\\' && s[i + 1] === '|') { cell += '|'; i++; continue; }
    if (c === '`') { const run = /^`+/.exec(s.slice(i))![0]; code = code === run ? '' : code || run; cell += run; i += run.length - 1; continue; }
    if (c === '|' && !code) { out.push(cell.trim()); cell = ''; continue; }
    cell += c;
  }
  return [...out, cell.trim()];
};

function blocksOf(lines: string[]): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const from = i;
    const src = () => lines.slice(from, i).join('\n');
    if (FENCE.test(line)) {
      const mark = FENCE.exec(line)![1]!;
      i++;
      const body: string[] = [];
      while (i < lines.length && !lines[i]!.trimStart().startsWith(mark)) body.push(lines[i++]!);
      i++;   // (the closing fence; past the end while the block is still being written)
      out.push({ kind: 'code', src: src(), text: body.join('\n') });
      continue;
    }
    const h = HEAD.exec(line);
    if (h) { i++; out.push({ kind: 'h', src: src(), text: h[2]!, depth: h[1]!.length }); continue; }
    if (RULE.test(line)) { i++; out.push({ kind: 'hr', src: src(), text: '' }); continue; }
    if (ROW.test(line) && SPLIT.test(lines[i + 1] ?? '')) {
      const head = cells(line), rows: string[][] = [];
      i += 2;
      // (a row may leave off its closing pipe, as one still being written does)
      while (i < lines.length && /^\s*\|/.test(lines[i]!)) rows.push(cells(lines[i++]!));
      out.push({ kind: 'table', src: src(), head, rows });
      continue;
    }
    const first = ITEM.exec(line);
    if (first) {
      // A list runs to the first line that is neither an item nor set in under one; an item's own lines are those
      // set in deeper than its mark, read again as blocks.
      const base = first[1]!.length, ordered = /\d/.test(first[2]!), items: Item[] = [];
      while (i < lines.length) {
        const m = ITEM.exec(lines[i]!);
        if (!m || m[1]!.length !== base) break;
        const inner: string[] = [];
        i++;
        while (i < lines.length) {
          const next = lines[i]!, indent = next.length - next.trimStart().length;
          if (!next.trim()) { if (/^\s+\S/.test(lines[i + 1] ?? '') && (lines[i + 1]!.length - lines[i + 1]!.trimStart().length) > base) { inner.push(''); i++; continue; } break; }
          if (indent <= base) break;
          inner.push(next);
          i++;
        }
        // (lines that only carry the item's sentence on are part of it; the rest are blocks under it)
        let text = m[3]!;
        while (inner.length && inner[0]!.trim() && !ITEM.test(inner[0]!) && !FENCE.test(inner[0]!)) text += ` ${inner.shift()!.trim()}`;
        // (set in under the item, its lines are read as if they began at the edge, so a code block in it is one)
        const cut = Math.min(...inner.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
        items.push({ text, kids: blocksOf(Number.isFinite(cut) ? inner.map((l) => l.slice(cut)) : inner) });
        while (i < lines.length && !lines[i]!.trim() && ITEM.test(lines[i + 1] ?? '') && ITEM.exec(lines[i + 1]!)![1]!.length === base) i++;
      }
      out.push({ kind: 'list', src: src(), items, ordered, start: ordered ? parseInt(first[2]!, 10) || 1 : 1 });
      continue;
    }
    const body: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !FENCE.test(lines[i]!) && !HEAD.test(lines[i]!) && !RULE.test(lines[i]!) && !(body.length && ITEM.test(lines[i]!)) && !(ROW.test(lines[i]!) && SPLIT.test(lines[i + 1] ?? ''))) {
      body.push(lines[i++]!.trim().replace(/^>\s?/, ''));   // (a quote reads as the words round it)
    }
    out.push({ kind: 'p', src: src(), text: body.join('\n') });
  }
  return out;
}

// ---- the words in a block. born holds when each of the block's words was first shown, in order; a word shown
// less than FADE ago, while the answer streams, goes on fading from where it was when its block is drawn again.
const FADE = 240;
interface Seen { at: number; born: number[]; now: number; streaming: boolean }
const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*([^\s*][\s\S]*?)\*\*|__([^\s_][\s\S]*?)__|\*([^\s*](?:[\s\S]*?[^\s*])?)\*|(?<![A-Za-z0-9])_([^\s_](?:[\s\S]*?[^\s_])?)_(?![A-Za-z0-9])|~~([\s\S]+?)~~|\[([^\]]+)\]\(([^)\s]*)\)|\\([\\`*_{}[\]()#+\-.!|~])/g;
function words(into: Node, text: string, seen: Seen) {
  for (const w of text.split(/(\s+)/)) {
    if (!w) continue;
    if (/^\s+$/.test(w)) { into.appendChild(w.includes('\n') ? el('br') : document.createTextNode(' ')); continue; }
    const k = seen.at++, age = seen.now - (seen.born[k] ??= seen.streaming ? seen.now : -Infinity), word = el('span', 'w', w);
    if (age < FADE) { word.classList.add('is-new'); if (age > 0) word.style.animationDelay = `-${Math.round(age)}ms`; }
    into.appendChild(word);
  }
}
function inline(into: Node, text: string, seen: Seen) {
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) words(into, text.slice(at, m.index), seen);
    at = m.index + m[0].length;
    // (code is one piece of text, spaces and all, as a code block is)
    if (m[2] !== undefined) into.appendChild(el('code', 'tok', m[2].trim()));
    else if (m[3] ?? m[4]) { const b = el('strong'); inline(b, (m[3] ?? m[4])!, seen); into.appendChild(b); }
    else if (m[5] ?? m[6]) { const i = el('em'); inline(i, (m[5] ?? m[6])!, seen); into.appendChild(i); }
    else if (m[7]) { const d = el('del'); inline(d, m[7], seen); into.appendChild(d); }
    else if (m[8]) inline(into, m[8], seen);
    else if (m[10]) words(into, m[10], seen);
  }
  if (at < text.length) words(into, text.slice(at), seen);
}

function draw(b: Block, seen: Seen): HTMLElement {
  if (b.kind === 'code') { const wrap = el('div', 'pre-wrap'); wrap.append(el('pre', '', b.text)); return wrap; }
  if (b.kind === 'hr') return el('hr');
  if (b.kind === 'h') { const h = el(b.depth <= 2 ? 'h3' : 'h4'); inline(h, b.text, seen); return h; }
  if (b.kind === 'list') {
    const list = el(b.ordered ? 'ol' : 'ul');
    if (b.ordered && b.start !== 1) (list as HTMLOListElement).start = b.start;
    for (const it of b.items) {
      const li = el('li');
      inline(li, it.text, seen);
      for (const k of it.kids) li.append(draw(k, seen));
      list.append(li);
    }
    return list;
  }
  if (b.kind === 'table') {
    const wrap = el('div', 'table'), table = el('table'), head = el('tr');
    for (const c of b.head) { const th = el('th'); inline(th, c, seen); head.append(th); }
    const thead = el('thead'), tbody = el('tbody');
    thead.append(head);
    for (const r of b.rows) { const tr = el('tr'); for (const c of r) { const td = el('td'); inline(td, c, seen); tr.append(td); } tbody.append(tr); }
    table.append(thead, tbody);
    wrap.append(table);
    return wrap;
  }
  const p = el('p');
  inline(p, b.text, seen);
  return p;
}

// An answer in its element. set() puts the text in; with streaming on, it may be called again and again as the
// text grows.
export interface Said { node: HTMLElement; set(text: string, streaming?: boolean): void }
const LIMIT = 48 * 1024;
export function said(): Said {
  const node = el('div', 'x-prose');
  let kept: { src: string; node: HTMLElement; born: number[] }[] = [];
  return {
    node,
    set(text, streaming = false) {
      node.classList.toggle('is-streaming', streaming);
      if (text.length > LIMIT) { node.replaceChildren(el('p', '', text)); kept = []; return; }
      const next = blocksOf((streaming ? closed(text) : text).replace(/\r\n?/g, '\n').split('\n')).map((b, i) => {
        const was = kept[i];
        if (was && was.src === b.src) return was;
        // (the block being written: the words it already showed keep the time they first showed)
        const born = streaming && was ? was.born : [];
        return { src: b.src, born, node: draw(b, { at: 0, born, now: performance.now(), streaming }) };
      });
      next.forEach((b, i) => { if (node.children[i] !== b.node) node.insertBefore(b.node, node.children[i] ?? null); });
      while (node.children.length > next.length) node.lastElementChild!.remove();
      kept = next;
    },
  };
}

// An answer's first words as one line of plain text: a conversation's name in the list.
export const plain = (text: string, max: number) => text.replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/[*_`#>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
