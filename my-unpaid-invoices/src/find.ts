// Looking a line up in a file, word for word: letter case, line breaks, wide gaps and the shape of quotes and dashes
// aside. A number is only found whole, so 200.00 is never found inside 1,200.00.
type Plain = { s: string; at: number[] };
const kept = new Map<string, Plain>();

function plain(text: string): Plain {
  let s = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let c = text[i]!;
    if (/[\s|\u00a0\u202f\u200b]/.test(c)) { if (s === "" || s.endsWith(" ")) continue; c = " "; }
    else if (/[\u2010-\u2015\u2212]/.test(c)) c = "-";
    else if (/[\u2018\u2019\u201a\u02bc`]/.test(c)) c = "'";
    else if (/[\u201c\u201d\u201e\u00ab\u00bb]/.test(c)) c = '"';
    else { const low = c.toLowerCase(); if (low.length === 1) c = low; }
    s += c;
    at.push(i);
  }
  return { s, at };
}
/** Where a line stands in a text, or undefined when it is not there. */
export function find(text: string, wanted: string): { from: number; to: number } | undefined {
  const w = plain(wanted.trim()).s.trim();
  if (!w) return undefined;
  let p = kept.get(text);
  if (!p) { if (kept.size > 60) kept.clear(); p = plain(text); kept.set(text, p); }
  for (let i = p.s.indexOf(w); i >= 0; i = p.s.indexOf(w, i + 1)) {
    const end = i + w.length;
    if (cuts(p.s, i, w[0]!, -1) || cuts(p.s, end - 1, w.at(-1)!, 1)) continue;
    return { from: p.at[i]!, to: p.at[end - 1]! + 1 };
  }
  return undefined;
}
/** Whether a cut at this end would go through a word or a number. */
function cuts(s: string, edge: number, c: string, way: 1 | -1): boolean {
  const next = s[edge + way], after = s[edge + 2 * way];
  if (next === undefined) return false;
  if (/\d/.test(c)) return /\d/.test(next) || (/[.,']/.test(next) && after !== undefined && /\d/.test(after));
  return /\p{L}/u.test(c) && /\p{L}/u.test(next);
}
/** Two names that differ only in case, spaces and punctuation are one. */
export const same = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

const FORMS = new Set("ltd limited llc llp inc incorporated corp corporation co company plc gmbh mbh ag kg ug ohg gbr ek sl slu sa sas sarl srl spa bv nv ab as aps oy pty pte sp zoo lda ltda and und et y e i the".split(" "));
/** A business's name without what its legal form and an "&" or an "and" make of it. */
export function plainName(s: string): string {
  const words = s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}\s&+\-/,]/gu, "").split(/[\s&+\-/,]+/).filter(Boolean), own = words.filter((w) => !FORMS.has(w));
  return (own.length ? own : words).join("");
}
/** Two names that may well be one: the same, or one the start of the other. */
export const akin = (a: string, b: string): boolean => { const x = plainName(a), y = plainName(b); return x === y || (Math.min(x.length, y.length) > 3 && (x.startsWith(y) || y.startsWith(x))); };
