// src/dom.ts
var $ = (id) => document.getElementById(id);

// src/shapes.ts
var MOST = 80;
var quote = (s) => s.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
var table = (test) => Array.from({ length: 128 }, (_, i) => test(String.fromCharCode(i)));
function readSet(s, at) {
  if (s[at + 1] === "^") return void 0;
  const has = table(() => false);
  let i = at + 1;
  const one2 = () => {
    let c = s[i++];
    if (c === "\\") {
      c = s[i++];
      if (c === "d") {
        for (let k = 48; k < 58; k++) has[k] = true;
        return -1;
      }
      if (c === "w") {
        for (let k = 0; k < 128; k++) if (/\w/.test(String.fromCharCode(k))) has[k] = true;
        return -1;
      }
    }
    const code = c?.charCodeAt(0);
    return code !== void 0 && code > 31 && code < 127 ? code : void 0;
  };
  while (i < s.length && s[i] !== "]") {
    const from = one2();
    if (from === void 0) return void 0;
    if (from === -1) continue;
    if (s[i] === "-" && s[i + 1] !== "]" && i + 1 < s.length) {
      i++;
      const to = one2();
      if (to === void 0 || to === -1 || to < from) return void 0;
      for (let k = from; k <= to; k++) has[k] = true;
    } else has[from] = true;
  }
  return s[i] === "]" && has.some(Boolean) ? { has, end: i + 1 } : void 0;
}
function setSource(has) {
  let out2 = "";
  for (let i = 0; i < 128; i++) {
    if (!has[i]) continue;
    let j = i;
    while (j < 127 && has[j + 1]) j++;
    out2 += j - i > 1 ? `${quote(String.fromCharCode(i))}-${quote(String.fromCharCode(j))}` : quote(String.fromCharCode(i)) + (j > i ? quote(String.fromCharCode(j)) : "");
    i = j;
  }
  return `[${out2}]`;
}
function count(s, at) {
  if (s[at] === "+") return { min: 1, max: MOST, end: at + 1 };
  if (s[at] === "*") return { min: 0, max: MOST, end: at + 1 };
  if (s[at] === "?") return { min: 0, max: 1, end: at + 1 };
  const m = /^\{(\d{1,3})(,(\d{0,3}))?\}/.exec(s.slice(at));
  if (!m) return { min: 1, max: 1, end: at };
  const min = Number(m[1]), max = m[2] === void 0 ? min : m[3] ? Number(m[3]) : Math.max(min, MOST);
  return max < min || max > 400 ? void 0 : { min, max, end: at + m[0].length };
}
function readShape(pattern) {
  const s = pattern.trim().replace(/^\^/, "").replace(/(?<!\\)\$$/, "");
  if (!s || s.length > 300) return void 0;
  const parts = [];
  const text = (c) => {
    const last = parts[parts.length - 1];
    if (last && "text" in last) last.text += c;
    else parts.push({ text: c });
  };
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === "[") {
      const set = readSet(s, i);
      const n = set && count(s, set.end);
      if (!set || !n) return void 0;
      parts.push({ set: setSource(set.has), has: set.has, min: n.min, max: n.max });
      i = n.end;
    } else if (c === "\\" && (s[i + 1] === "d" || s[i + 1] === "w")) {
      const has = table((x) => (s[i + 1] === "d" ? /\d/ : /\w/).test(x));
      const n = count(s, i + 2);
      if (!n) return void 0;
      parts.push({ set: setSource(has), has, min: n.min, max: n.max });
      i = n.end;
    } else if (c === "(") {
      const m = /^\((?:\?:)?([A-Za-z0-9_.:\-|/ ]{1,200})\)(\?)?/.exec(s.slice(i));
      if (!m || /[+*{]/.test(s[i + m[0].length] ?? "")) return void 0;
      parts.push({ words: m[1].split("|").filter(Boolean), may: m[2] === "?" });
      i += m[0].length;
    } else if (c === "\\") {
      if (!s[i + 1] || /[A-Za-z0-9]/.test(s[i + 1])) return void 0;
      text(s[i + 1]);
      i += 2;
    } else {
      if (/[)^$|*+?{}\]]/.test(c) || c.charCodeAt(0) > 126 || c.charCodeAt(0) < 32) return void 0;
      if (/[*+?{]/.test(s[i + 1] ?? "")) return void 0;
      text(c);
      i++;
    }
  }
  let slow = 0;
  parts.forEach((p, i) => {
    if (!("set" in p) || p.min === p.max) return;
    const next = parts[i + 1];
    if (!next) return;
    const first = "text" in next ? table((x) => x === next.text[0]) : "set" in next ? next.has : table((x) => next.words.some((w) => w[0] === x));
    if (p.has.some((has, k) => has && first[k])) slow++;
  });
  if (slow > 1 || parts.length > 40) return void 0;
  const least = parts.reduce((n, p) => n + ("text" in p ? p.text.length : "set" in p ? p.min : p.may ? 0 : Math.min(...p.words.map((w) => w.length))), 0);
  if (least < 1) return void 0;
  const solid = (t) => t.replace(/[^A-Za-z0-9]/g, "").length;
  const fixed = parts.reduce((n, p) => n + ("text" in p ? solid(p.text) : "words" in p && !p.may ? Math.min(...p.words.map(solid)) : 0), 0);
  const hex = fixed === 0 && parts.every((p) => "text" in p || "set" in p && p.has.every((has, k) => !has || /[0-9a-f-]/.test(String.fromCharCode(k))));
  const source = parts.map((p) => "text" in p ? quote(p.text) : "set" in p ? p.set + (p.min === 1 && p.max === 1 ? "" : `{${p.min},${p.max}}`) : `(?:${p.words.map(quote).join("|")})${p.may ? "?" : ""}`).join("");
  return { source, fixed, least, flags: hex ? "i" : "", plain: parts.length === 1 && "text" in parts[0] };
}

// src/guide.ts
var INDEX = "guides";
var keyOf = (folder) => {
  let a = 5381, b = 52711;
  for (const c of folder) {
    const n = c.codePointAt(0);
    a = (Math.imul(a, 33) ^ n) >>> 0;
    b = Math.imul(b, 31) + n >>> 0;
  }
  return `guide:${a.toString(36)}${b.toString(36)}`;
};
var isKind = (k) => {
  const x = k;
  return !!x && typeof x.key === "string" && typeof x.name === "string" && typeof x.means === "string" && Array.isArray(x.shapes) && Array.isArray(x.labels) && (x.kind === "id" || x.kind === "code");
};
async function readGuides() {
  const folders = await window.lobby.state.get(INDEX).catch(() => void 0);
  if (!Array.isArray(folders)) return [];
  const found = await Promise.all(folders.filter((f) => typeof f === "string").map((f) => window.lobby.state.get(keyOf(f)).catch(() => void 0)));
  return found.flatMap((g) => {
    const x = g;
    return x && typeof x.folder === "string" && Array.isArray(x.kinds) ? [{ ...x, kinds: x.kinds.filter(isKind) }] : [];
  });
}

// src/match.ts
var MOST_TEXT = 2e4;
var EDGE = "A-Za-z0-9_\\-";
var words = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
var ends = (all, tail) => tail.length > 0 && tail.length <= all.length && tail.every((w, i) => all[all.length - tail.length + i] === w);
var holds = (all, some) => some.length > 0 && all.some((_, i) => some.every((w, k) => all[i + k] === w));
var COMMON = /^[a-z]+$/;
var weak = (k, s) => s.plain ? COMMON.test(k.shapes[0]) && s.least < 14 : s.fixed < 2 && s.least < 16;
function labelsOf(kind) {
  const all = [...kind.labels, ...kind.kind === "id" ? [kind.name] : []].map((label) => ({ label, words: plainly(label) }));
  return all.filter((l) => l.words.length > 0 && !(kind.kind === "id" && l.words.length === 1 && BARE.has(l.words[0])));
}
var prepared = /* @__PURE__ */ new WeakMap();
function ready(guide) {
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
var one = (w) => w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
var plainly = (s) => words(s).map(one);
var BARE = /* @__PURE__ */ new Set(["id", "ids", "uuid", "key", "value", "gid", "pk", "name"]);
function named(text, from) {
  const start = text.lastIndexOf("\n", from - 1) + 1, row = text.slice(start, from);
  for (const bar of ["|", "	"]) {
    const column = row.split(bar).length - 1;
    if (bar === "|" ? !/^\s*\|?\s*[^|]*\|/.test(row) && column === 0 && !/^[^|\n]*\|/.test(text.slice(from, from + 300)) : column === 0 && !/^\S*\t/.test(text.slice(from, from + 300))) continue;
    const end = text.indexOf("\n", from), bars = (t) => t.split(bar).length;
    const width = bars(text.slice(start, end < 0 ? void 0 : end));
    let head;
    for (const l of text.slice(0, Math.max(0, start - 1)).split("\n").reverse()) {
      if (bars(l) === width && width > 1) head = l;
      else if (!/^[\s+\-|=:]*$/.test(l)) break;
    }
    const cell = head?.split(bar)[column]?.trim();
    if (!cell || !/^[A-Za-z_][\w. ]{0,60}$/.test(cell)) continue;
    const table2 = /\bfrom\s+["'`]?(?:\w+\.)?(\w+)/i.exec(text.slice(0, start))?.[1];
    return BARE.has(cell.toLowerCase()) && table2 ? { before: `${table2} ${cell}`, field: `${table2} ${cell}` } : { before: cell, field: cell };
  }
  const same = text.slice(Math.max(start, from - 80), from);
  const field = (t) => /[A-Za-z0-9_.\-]*$/.exec(t.replace(/[^A-Za-z0-9]+$/, ""))?.[0] ?? "";
  if (/[A-Za-z0-9]/.test(same) && !BARE.has(field(same).toLowerCase())) return { before: same, field: field(same) };
  const above = text.slice(Math.max(0, from - 160), from);
  return { before: above, field: BARE.has(field(above).toLowerCase()) ? "" : field(above) };
}
function near(text, from, to, r, name2) {
  const start = text.lastIndexOf("\n", from - 1) + 1, stop = text.indexOf("\n", to);
  const said = plainly(name2.before), tight = plainly(name2.field);
  const rest = plainly(text.slice(Math.max(start, from - 400), stop < 0 ? to + 200 : Math.min(stop, to + 200)));
  let best = { score: 0 };
  for (const l of r.labels) {
    const score = tight.length === l.words.length && ends(tight, l.words) ? 11 + 2 * l.words.length : ends(said, l.words) ? 8 + 2 * l.words.length : l.words.join("").length > 3 && holds(rest, l.words) ? 2 : 0;
    if (score > best.score) best = { score, by: l.label };
  }
  return best;
}
function look(input, guides2) {
  const cut = input.length > MOST_TEXT, text = input.slice(0, MOST_TEXT);
  const whole = text.trim().replace(/^["'`(<[]+|["'`)>\],;]+$/g, "");
  const spans = /* @__PURE__ */ new Map(), names = /* @__PURE__ */ new Map();
  for (const guide of guides2) for (const r of ready(guide)) {
    const all = new RegExp(`(?<![${EDGE}])(?:${r.shape.source})(?![${EDGE}])`, `g${r.shape.flags}`);
    let n = 0;
    for (const m of text.matchAll(all)) {
      if (++n > 200) break;
      const from = m.index, to = from + m[0].length, alone = m[0] === whole;
      if (r.shape.fixed < 2 && !r.shape.plain && !alone && !/\d/.test(m[0]) && m[0].length < 24) continue;
      const { score, by } = near(text, from, to, r, names.get(from) ?? names.set(from, named(text, from)).get(from));
      if (r.needsLabel && score < 8 && !alone) continue;
      if (r.needsLabel && !alone && /^\d+$/.test(m[0]) && (/[\d][.:]$/.test(text.slice(0, from).slice(-2)) || /^[.:]\d/.test(text.slice(to, to + 2)))) continue;
      const at = `${from}:${to}`, found = spans.get(at) ?? { value: m[0], from, to, could: [], sure: false };
      const same = found.could.find((c) => c.kind === r.kind);
      const total = score + (r.shape.plain ? 6 : Math.min(r.shape.fixed, 6)) + (r.kind.guess ? -2 : 0);
      if (same) same.score = Math.max(same.score, total);
      else found.could.push({ kind: r.kind, guide, score: total, ...by && score >= 8 ? { by } : {}, ...r.shape.fixed < 2 && !r.shape.plain && score < 8 ? { loose: true } : {} });
      spans.set(at, found);
    }
  }
  const finds = [];
  for (const f of [...spans.values()].sort((a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from)) {
    if (finds.some((x) => f.from < x.to && x.from < f.to)) continue;
    f.could.sort((a, b) => b.score - a.score);
    f.sure = !f.could[0].loose && (f.could.length === 1 || f.could[0].score >= f.could[1].score + 3);
    if (f.sure) f.could = f.could.slice(0, 1);
    finds.push(f);
  }
  finds.sort((a, b) => a.from - b.from);
  return { finds, unknown: strangers(text, whole, finds), cut };
}
function strangers(text, whole, finds) {
  const out2 = [], seen = /* @__PURE__ */ new Set();
  for (const m of text.matchAll(/(?<![A-Za-z0-9_\-])[A-Za-z0-9][A-Za-z0-9_\-]{5,199}(?![A-Za-z0-9_\-])/g)) {
    const value = m[0], from = m.index, to = from + value.length;
    if (seen.has(value) || finds.some((f) => from < f.to && f.from < to)) continue;
    if (value !== whole && !machineMade(value)) continue;
    seen.add(value);
    out2.push({ value, from, to });
    if (out2.length >= 12) break;
  }
  if (!finds.length && !out2.length && whole && !/\s/.test(whole) && whole.length <= 200) {
    const from = text.indexOf(whole);
    out2.push({ value: whole, from, to: from + whole.length });
  }
  return out2;
}
var DATE = /^\d{4}-\d{2}-\d{2}(T\d+)?$/;
function machineMade(v) {
  if (DATE.test(v)) return false;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) return true;
  if (/^[A-Z]{1,10}[-_]?\d{2,6}$/.test(v) || /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(v) && /ERR|FAIL|INVALID|DENIED|EXPIRED|MISSING|NOT_|TIMEOUT|REQUIRED|UNAVAILABLE/.test(v)) return true;
  const digits = (v.match(/\d/g) ?? []).length, letters = (v.match(/[A-Za-z]/g) ?? []).length;
  if (letters === 0) return /^\d{9,}$/.test(v);
  return v.length >= 10 && digits >= 2 && !/^[a-z]+(-[a-z]+)*-?\d{1,4}$/i.test(v) && !/^v?\d+(-\d+)+/.test(v);
}

// src/widget.ts
var box = $("paste");
var out = $("answer");
var name = $("name");
var means = $("means");
var guides = [];
var idle = 0;
function draw() {
  const text = box.value.trim();
  box.hidden = !guides.length;
  if (!guides.length) {
    name.textContent = "What does this id mean?";
    means.textContent = "Open to read a project.";
    return;
  }
  if (!text) {
    name.textContent = "";
    means.textContent = "Paste an id or a code";
    return;
  }
  const { finds, unknown } = look(text, guides), first = finds.find((f) => f.sure && f.could[0].kind.kind === "id") ?? finds.find((f) => f.sure) ?? finds[0];
  name.textContent = !first ? unknown.length ? "Not in the guide" : "No id in that" : first.sure ? first.could[0].kind.name : `One of ${first.could.length} kinds`;
  means.textContent = !first ? unknown.length ? "Open to ask your agent" : "" : finds.length > 1 ? `and ${finds.length - 1} more. Open for all` : first.sure ? first.could[0].kind.means : first.could.map((c) => c.kind.name).join(", ");
}
box.addEventListener("input", () => {
  draw();
  clearTimeout(idle);
  idle = window.setTimeout(() => {
    box.value = "";
    draw();
  }, 5 * 6e4);
});
var open = () => {
  if (box.value.trim()) void window.lobby.state.set("hand", { text: box.value, at: Date.now() }).catch(() => void 0);
  void window.lobby.openPage();
};
out.addEventListener("click", open);
box.addEventListener("keydown", (e) => {
  if (e.key === "Enter") open();
});
var load = async () => {
  guides = await readGuides();
  draw();
};
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void load();
});
void load();
