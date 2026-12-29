// Finds the ids and codes in what the person pasted, and says what each one is, going by the guide. The words next to
// a value ("order_id": …, /orders/…) decide between ids that look the same.
import type { Guide, Kind } from "./guide";
import { readShape, type Shape } from "./shapes";

export type Could = { kind: Kind; guide: Guide; score: number; by?: string; loose?: true };
/** One value in the text. `sure`: the first of `could` is what it is; otherwise it may be any of them. */
export type Find = { value: string; from: number; to: number; could: Could[]; sure: boolean };
export type Result = { finds: Find[]; unknown: { value: string; from: number; to: number }[]; cut: boolean };

export const MOST_TEXT = 20_000;
const EDGE = "A-Za-z0-9_\\-";

/** "customerOrderId", "customer_order_id" and "Customer order ID" are the same words. */
export const words = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const ends = (all: string[], tail: string[]) => tail.length > 0 && tail.length <= all.length && tail.every((w, i) => all[all.length - tail.length + i] === w);
const holds = (all: string[], some: string[]) => some.length > 0 && all.some((_, i) => some.every((w, k) => all[i + k] === w));

type Ready = { kind: Kind; guide: Guide; shape: Shape; labels: { label: string; words: string[] }[]; needsLabel: boolean };
const COMMON = /^[a-z]+$/;
/** Whether a match says nothing by itself: a plain number, a short run of letters, or an everyday word. */
const weak = (k: Kind, s: Shape) => (s.plain ? COMMON.test(k.shapes[0]!) && s.least < 14 : s.fixed < 2 && s.least < 16);

function labelsOf(kind: Kind): Ready["labels"] {
  const all = [...kind.labels, ...(kind.kind === "id" ? [kind.name] : [])].map((label) => ({ label, words: plainly(label) }));
  return all.filter((l) => l.words.length > 0 && !(kind.kind === "id" && l.words.length === 1 && BARE.has(l.words[0]!)));
}
const prepared = new WeakMap<Guide, Ready[]>();
function ready(guide: Guide): Ready[] {
  let r = prepared.get(guide);
  if (!r) {
    r = guide.kinds.flatMap((kind) => kind.shapes.flatMap((s) => {
      const shape = readShape(s);
      return shape ? [{ kind, guide, shape, labels: labelsOf(kind), needsLabel: weak(kind, shape) }] : [];
    }));
    prepared.set(guide, r);
  }
  return r;
}

const one = (w: string) => (w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
/** The same words, one or many: "chats.id" is a chat's id. */
const plainly = (s: string) => words(s).map(one);
// A field with such a name says nothing by itself: what it is in does ("customer": { "id": … ).
const BARE = new Set(["id", "ids", "uuid", "key", "value", "gid", "pk", "name"]);

/** The words that name a value: what stands before it, or the head of its column in a table of a database's output. */
function named(text: string, from: number): { before: string; field: string } {
  const start = text.lastIndexOf("\n", from - 1) + 1, row = text.slice(start, from);
  for (const bar of ["|", "\t"]) {
    const column = row.split(bar).length - 1;
    if (bar === "|" ? !/^\s*\|?\s*[^|]*\|/.test(row) && column === 0 && !/^[^|\n]*\|/.test(text.slice(from, from + 300)) : column === 0 && !/^\S*\t/.test(text.slice(from, from + 300))) continue;
    const end = text.indexOf("\n", from), bars = (t: string) => t.split(bar).length;
    const width = bars(text.slice(start, end < 0 ? undefined : end));
    let head: string | undefined;
    for (const l of text.slice(0, Math.max(0, start - 1)).split("\n").reverse()) {
      if (bars(l) === width && width > 1) head = l;
      else if (!/^[\s+\-|=:]*$/.test(l)) break;
    }
    const cell = head?.split(bar)[column]?.trim();
    if (!cell || !/^[A-Za-z_][\w. ]{0,60}$/.test(cell)) continue;
    const table = /\bfrom\s+["'`]?(?:\w+\.)?(\w+)/i.exec(text.slice(0, start))?.[1];
    return BARE.has(cell.toLowerCase()) && table ? { before: `${table} ${cell}`, field: `${table} ${cell}` } : { before: cell, field: cell };
  }
  const same = text.slice(Math.max(start, from - 80), from);
  const field = (t: string) => /[A-Za-z0-9_.\-]*$/.exec(t.replace(/[^A-Za-z0-9]+$/, ""))?.[0] ?? "";
  // (nothing before it on its line, or a bare "id": then the lines above count too)
  if (/[A-Za-z0-9]/.test(same) && !BARE.has(field(same).toLowerCase())) return { before: same, field: field(same) };
  const above = text.slice(Math.max(0, from - 160), from);
  return { before: above, field: BARE.has(field(above).toLowerCase()) ? "" : field(above) };
}
/** How well the words around a value fit a kind's labels, and the label that did. */
function near(text: string, from: number, to: number, r: Ready, name: { before: string; field: string }): { score: number; by?: string } {
  const start = text.lastIndexOf("\n", from - 1) + 1, stop = text.indexOf("\n", to);
  const said = plainly(name.before), tight = plainly(name.field);
  const rest = plainly(text.slice(Math.max(start, from - 400), stop < 0 ? to + 200 : Math.min(stop, to + 200)));
  let best: { score: number; by?: string } = { score: 0 };
  for (const l of r.labels) {
    // (the name of the field right before the value; that name's last words; the same words elsewhere on the line)
    const score = tight.length === l.words.length && ends(tight, l.words) ? 11 + 2 * l.words.length : ends(said, l.words) ? 8 + 2 * l.words.length : l.words.join("").length > 3 && holds(rest, l.words) ? 2 : 0;
    if (score > best.score) best = { score, by: l.label };
  }
  return best;
}

export function look(input: string, guides: readonly Guide[]): Result {
  const cut = input.length > MOST_TEXT, text = input.slice(0, MOST_TEXT);
  const whole = text.trim().replace(/^["'`(<[]+|["'`)>\],;]+$/g, "");
  const spans = new Map<string, Find>(), names = new Map<number, { before: string; field: string }>();
  for (const guide of guides) for (const r of ready(guide)) {
    const all = new RegExp(`(?<![${EDGE}])(?:${r.shape.source})(?![${EDGE}])`, `g${r.shape.flags}`);
    let n = 0;
    for (const m of text.matchAll(all)) {
      if (++n > 200) break;
      const from = m.index, to = from + m[0].length, alone = m[0] === whole;
      // Letters alone, such as "stripeCustomerId", are a word and not one of a kind that is random letters and digits.
      if (r.shape.fixed < 2 && !r.shape.plain && !alone && !/\d/.test(m[0]) && m[0].length < 24) continue;
      const { score, by } = near(text, from, to, r, names.get(from) ?? names.set(from, named(text, from)).get(from)!);
      if (r.needsLabel && score < 8 && !alone) continue;
      // Numbers inside dates, times, versions and addresses are not ids.
      if (r.needsLabel && !alone && /^\d+$/.test(m[0]) && (/[\d][.:]$/.test(text.slice(0, from).slice(-2)) || /^[.:]\d/.test(text.slice(to, to + 2)))) continue;
      const at = `${from}:${to}`, found = spans.get(at) ?? { value: m[0], from, to, could: [], sure: false };
      const same = found.could.find((c) => c.kind === r.kind);
      const total = score + (r.shape.plain ? 6 : Math.min(r.shape.fixed, 6)) + (r.kind.guess ? -2 : 0);
      if (same) same.score = Math.max(same.score, total);
      else found.could.push({ kind: r.kind, guide, score: total, ...(by && score >= 8 ? { by } : {}), ...(r.shape.fixed < 2 && !r.shape.plain && score < 8 ? { loose: true as const } : {}) });
      spans.set(at, found);
    }
  }
  // The longest value wins where two overlap; a plain word inside a longer id is not one of its own.
  const finds: Find[] = [];
  for (const f of [...spans.values()].sort((a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from)) {
    if (finds.some((x) => f.from < x.to && x.from < f.to)) continue;
    f.could.sort((a, b) => b.score - a.score);
    // A shape that anything random can have, with no word next to it, is never more than a guess.
    f.sure = !f.could[0]!.loose && (f.could.length === 1 || f.could[0]!.score >= f.could[1]!.score + 3);
    // With a clear answer, the ones that only look alike go.
    if (f.sure) f.could = f.could.slice(0, 1);
    finds.push(f);
  }
  finds.sort((a, b) => a.from - b.from);
  return { finds, unknown: strangers(text, whole, finds), cut };
}

/** Values that look made up by a machine and that the guide doesn't know. */
function strangers(text: string, whole: string, finds: Find[]) {
  const out: { value: string; from: number; to: number }[] = [], seen = new Set<string>();
  for (const m of text.matchAll(/(?<![A-Za-z0-9_\-])[A-Za-z0-9][A-Za-z0-9_\-]{5,199}(?![A-Za-z0-9_\-])/g)) {
    const value = m[0], from = m.index, to = from + value.length;
    if (seen.has(value) || finds.some((f) => from < f.to && f.from < to)) continue;
    if (value !== whole && !machineMade(value)) continue;
    seen.add(value);
    out.push({ value, from, to });
    if (out.length >= 12) break;
  }
  // Something short pasted by itself is a question too, unless it is a sentence.
  if (!finds.length && !out.length && whole && !/\s/.test(whole) && whole.length <= 200) { const from = text.indexOf(whole); out.push({ value: whole, from, to: from + whole.length }); }
  return out;
}
const DATE = /^\d{4}-\d{2}-\d{2}(T\d+)?$/;
export function machineMade(v: string): boolean {
  if (DATE.test(v)) return false;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return true;
  // An error code such as E1042, PAY-042 or ERR_BAD_CARD.
  if (/^[A-Z]{1,10}[-_]?\d{2,6}$/.test(v) || (/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(v) && /ERR|FAIL|INVALID|DENIED|EXPIRED|MISSING|NOT_|TIMEOUT|REQUIRED|UNAVAILABLE/.test(v))) return true;
  const digits = (v.match(/\d/g) ?? []).length, letters = (v.match(/[A-Za-z]/g) ?? []).length;
  if (letters === 0) return /^\d{9,}$/.test(v);
  return v.length >= 10 && digits >= 2 && !/^[a-z]+(-[a-z]+)*-?\d{1,4}$/i.test(v) && !/^v?\d+(-\d+)+/.test(v);
}

/** When a value was made, for the two common kinds that carry it: UUID version 7 and ULID, a prefix before it or not. */
export function madeAt(value: string, now = Date.now()): number | undefined {
  const uuid = /([0-9a-f]{8})-([0-9a-f]{4})-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.exec(value);
  let t: number | undefined;
  if (uuid) t = parseInt(uuid[1]! + uuid[2]!, 16);
  else {
    const ulid = /(?:^|_)([0-7][0-9A-HJKMNP-TV-Z]{25})$/.exec(value) ?? /(?:^|_)([0-7][0-9a-hjkmnp-tv-z]{25})$/.exec(value);
    if (ulid) { t = 0; for (const c of ulid[1]!.toUpperCase().slice(0, 10)) t = t * 32 + "0123456789ABCDEFGHJKMNPQRSTVWXYZ".indexOf(c); }
  }
  return t !== undefined && t > Date.UTC(2015, 0) && t < now + 86_400_000 ? t : undefined;
}

/** A query or an address with the value in it. The value goes in only when it can't end the text around it. */
export const filled = (find: string, value: string) => (/^[\w\-.:|/@+=#~]+$/.test(value) ? find.replaceAll("{id}", value) : find);
export const address = (open: string, value: string) => open.replaceAll("{id}", encodeURIComponent(value));
