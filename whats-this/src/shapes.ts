// The shape of an id, as the agent wrote it, turned into something safe to search with. An agent's pattern is never
// run as it is: this reads a small part of the usual pattern language, refuses the rest, and builds its own.

type Part = { text: string } | { set: string; has: boolean[]; min: number; max: number } | { words: string[]; may: boolean };
export type Shape = {
  source: string;       // as a RegExp source, anchored to nothing
  fixed: number;        // how many characters are plain text, letters and digits only
  least: number;        // the shortest value it fits
  flags: string;
  plain: boolean;       // no choice at all: one exact word
};

const MOST = 80;        // the longest run a "+" or an open count stands for
const quote = (s: string) => s.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
const table = (test: (c: string) => boolean) => Array.from({ length: 128 }, (_, i) => test(String.fromCharCode(i)));

function readSet(s: string, at: number): { has: boolean[]; end: number } | undefined {
  if (s[at + 1] === "^") return undefined;
  const has = table(() => false);
  let i = at + 1;
  const one = (): number | undefined => {
    let c = s[i++];
    if (c === "\\") { c = s[i++]; if (c === "d") { for (let k = 48; k < 58; k++) has[k] = true; return -1; } if (c === "w") { for (let k = 0; k < 128; k++) if (/\w/.test(String.fromCharCode(k))) has[k] = true; return -1; } }
    const code = c?.charCodeAt(0);
    return code !== undefined && code > 31 && code < 127 ? code : undefined;
  };
  while (i < s.length && s[i] !== "]") {
    const from = one();
    if (from === undefined) return undefined;
    if (from === -1) continue;
    if (s[i] === "-" && s[i + 1] !== "]" && i + 1 < s.length) {
      i++;
      const to = one();
      if (to === undefined || to === -1 || to < from) return undefined;
      for (let k = from; k <= to; k++) has[k] = true;
    } else has[from] = true;
  }
  return s[i] === "]" && has.some(Boolean) ? { has, end: i + 1 } : undefined;
}
function setSource(has: boolean[]): string {
  let out = "";
  for (let i = 0; i < 128; i++) {
    if (!has[i]) continue;
    let j = i;
    while (j < 127 && has[j + 1]) j++;
    out += j - i > 1 ? `${quote(String.fromCharCode(i))}-${quote(String.fromCharCode(j))}` : quote(String.fromCharCode(i)) + (j > i ? quote(String.fromCharCode(j)) : "");
    i = j;
  }
  return `[${out}]`;
}
function count(s: string, at: number): { min: number; max: number; end: number } | undefined {
  if (s[at] === "+") return { min: 1, max: MOST, end: at + 1 };
  if (s[at] === "*") return { min: 0, max: MOST, end: at + 1 };
  if (s[at] === "?") return { min: 0, max: 1, end: at + 1 };
  const m = /^\{(\d{1,3})(,(\d{0,3}))?\}/.exec(s.slice(at));
  if (!m) return { min: 1, max: 1, end: at };
  const min = Number(m[1]), max = m[2] === undefined ? min : m[3] ? Number(m[3]) : Math.max(min, MOST);
  return max < min || max > 400 ? undefined : { min, max, end: at + m[0].length };
}

/** Reads one pattern. Undefined when it uses anything this does not know, or could take long to search with. */
export function readShape(pattern: string): Shape | undefined {
  const s = pattern.trim().replace(/^\^/, "").replace(/(?<!\\)\$$/, "");
  if (!s || s.length > 300) return undefined;
  const parts: Part[] = [];
  const text = (c: string) => { const last = parts[parts.length - 1]; if (last && "text" in last) last.text += c; else parts.push({ text: c }); };
  for (let i = 0; i < s.length;) {
    const c = s[i]!;
    if (c === "[") {
      const set = readSet(s, i);
      const n = set && count(s, set.end);
      if (!set || !n) return undefined;
      parts.push({ set: setSource(set.has), has: set.has, min: n.min, max: n.max });
      i = n.end;
    } else if (c === "\\" && (s[i + 1] === "d" || s[i + 1] === "w")) {
      const has = table((x) => (s[i + 1] === "d" ? /\d/ : /\w/).test(x));
      const n = count(s, i + 2);
      if (!n) return undefined;
      parts.push({ set: setSource(has), has, min: n.min, max: n.max });
      i = n.end;
    } else if (c === "(") {
      const m = /^\((?:\?:)?([A-Za-z0-9_.:\-|/ ]{1,200})\)(\?)?/.exec(s.slice(i));
      if (!m || /[+*{]/.test(s[i + m[0].length] ?? "")) return undefined;
      parts.push({ words: m[1]!.split("|").filter(Boolean), may: m[2] === "?" });
      i += m[0].length;
    } else if (c === "\\") {
      if (!s[i + 1] || /[A-Za-z0-9]/.test(s[i + 1]!)) return undefined;
      text(s[i + 1]!);
      i += 2;
    } else {
      // A count after a plain character, or a sign only a whole pattern language has. (A lone "." is a dot: that is
      // how agents write "link.created".)
      if (/[)^$|*+?{}\]]/.test(c) || c.charCodeAt(0) > 126 || c.charCodeAt(0) < 32) return undefined;
      if (/[*+?{]/.test(s[i + 1] ?? "")) return undefined;
      text(c);
      i++;
    }
  }
  // Two runs of open length that can take the same characters make a search slow, so one such pair is the most.
  let slow = 0;
  parts.forEach((p, i) => {
    if (!("set" in p) || p.min === p.max) return;
    const next = parts[i + 1];
    if (!next) return;
    const first = "text" in next ? table((x) => x === next.text[0]) : "set" in next ? next.has : table((x) => next.words.some((w) => w[0] === x));
    if (p.has.some((has, k) => has && first[k])) slow++;
  });
  if (slow > 1 || parts.length > 40) return undefined;
  const least = parts.reduce((n, p) => n + ("text" in p ? p.text.length : "set" in p ? p.min : p.may ? 0 : Math.min(...p.words.map((w) => w.length))), 0);
  if (least < 1) return undefined;
  const solid = (t: string) => t.replace(/[^A-Za-z0-9]/g, "").length;
  const fixed = parts.reduce((n, p) => n + ("text" in p ? solid(p.text) : "words" in p && !p.may ? Math.min(...p.words.map(solid)) : 0), 0);
  // A UUID or a hash is the same in capitals.
  const hex = fixed === 0 && parts.every((p) => "text" in p || ("set" in p && p.has.every((has, k) => !has || /[0-9a-f-]/.test(String.fromCharCode(k)))));
  const source = parts.map((p) => ("text" in p ? quote(p.text) : "set" in p ? p.set + (p.min === 1 && p.max === 1 ? "" : `{${p.min},${p.max}}`) : `(?:${p.words.map(quote).join("|")})${p.may ? "?" : ""}`)).join("");
  return { source, fixed, least, flags: hex ? "i" : "", plain: parts.length === 1 && "text" in parts[0]! };
}
export const fits = (shape: Shape, value: string) => new RegExp(`^(?:${shape.source})$`, shape.flags).test(value);
