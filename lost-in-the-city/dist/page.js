// src/folders.ts
var onWindows = (f) => /^[A-Za-z]:[\\/]|^\\\\/.test(f);
var slashes = (f) => (onWindows(f) ? f.replace(/\\/g, "/") : f).replace(/(?<=.)\/+$/, "");
var flat = (f) => onWindows(f) ? slashes(f).toLowerCase() : slashes(f);
var inside = (path, folder) => flat(path) === flat(folder) || flat(path).startsWith(flat(folder) + "/");
var lastOf = (f) => slashes(f).split("/").pop() || f;

// src/git.ts
var GIT = "/usr/bin/git";
var DAYS = 14;
var treeArgs = (folder) => [GIT, "-C", folder, "-c", "core.quotePath=false", "ls-tree", "-r", "-l", "-z", "--full-tree", "HEAD"];
var logArgs = (folder) => [GIT, "-C", folder, "-c", "core.quotePath=false", "log", `--since=${DAYS}.days.ago`, "-n", "1000", "--no-merges", "--name-only", "--format=%x00%ct"];
var diffArgs = (folder) => [GIT, "-C", folder, "-c", "core.quotePath=false", "diff", "HEAD", "--name-only", "-z", "--no-renames"];
var treePurpose = (name) => `List the files of ${name} to draw its city`;
var logPurpose = (name) => `See which files of ${name} changed in the last ${DAYS} days`;
var diffPurpose = (name) => `See which files of ${name} have edits not committed yet`;
function parseTree(out) {
  const files = [];
  for (const rec of out.split("\0")) {
    const tab = rec.indexOf("	");
    if (tab < 0) continue;
    const meta2 = rec.slice(0, tab).trim().split(/\s+/), path = rec.slice(tab + 1);
    if (meta2[1] !== "blob" || !path) continue;
    const size = Number(meta2[3]);
    files.push({ path, size: Number.isFinite(size) ? size : 0 });
  }
  return files;
}
function parseLog(out) {
  const last = /* @__PURE__ */ new Map();
  for (const chunk of out.split("\0")) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    const at = Number(lines[0]) * 1e3;
    if (!lines.length || !Number.isFinite(at)) continue;
    for (const f of lines.slice(1)) last.set(f, Math.max(last.get(f) ?? 0, at));
  }
  return last;
}
var parseList = (out) => out.split("\0").map((s) => s.replace(/^\n/, "")).filter(Boolean);
var NOT_GIT = /not a git repository|does not have any commits|unknown revision|bad revision|ambiguous argument 'HEAD'/i;

// src/game.ts
var ROUNDS = 5;
var CHOICES = 4;
var MAX_BYTES = 2e5;
var HOT = 0.8;
var TEXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|kts|swift|m|mm|c|h|cc|cpp|hpp|cs|php|scala|ex|exs|erl|clj|lua|dart|sh|zsh|bash|sql|graphql|gql|proto|css|scss|sass|less|html|vue|svelte|astro|md|mdx|json|ya?ml|toml)$/i;
var SKIP_DIR = /(^|\/)(node_modules|vendor|dist|build|out|coverage|\.next|\.nuxt|target|__snapshots__|fixtures?|third_party|\.git)\//i;
var SKIP_FILE = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|npm-shrinkwrap\.json|composer\.lock|Gemfile\.lock|Cargo\.lock|poetry\.lock|go\.sum|CHANGELOG\.md)$|\.min\.(js|css)$|\.d\.ts$|\.snap$|\.generated\./i;
function playable(f) {
  return f.size > 40 && f.size <= MAX_BYTES && TEXT.test(f.path) && !SKIP_DIR.test(f.path) && !SKIP_FILE.test(f.path);
}
var baseName = (p) => p.slice(p.lastIndexOf("/") + 1);
var folderOf = (p) => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
var extOf = (p) => {
  const b = baseName(p), i = b.lastIndexOf(".");
  return i > 0 ? b.slice(i + 1).toLowerCase() : "";
};
var topOf = (p) => p.includes("/") ? p.slice(0, p.indexOf("/")) : "";
function weighted(items, rand2) {
  const total = items.reduce((a, x) => a + x.w, 0);
  if (total <= 0) return void 0;
  let r = rand2() * total;
  for (const x of items) {
    r -= x.w;
    if (r < 0) return x.item;
  }
  return items[items.length - 1]?.item;
}
function pickTargets(files, recent, pending, queued, asked, now, rand2, n = ROUNDS) {
  const fair = files.filter(playable);
  const known = new Set(fair.map((f) => f.path));
  const out = [];
  const taken = /* @__PURE__ */ new Set();
  const take = (path, why, note) => {
    taken.add(path);
    out.push({ path, why, ...note ? { note } : {} });
  };
  for (const q of queued) if (out.length < n && known.has(q.path) && !taken.has(q.path)) take(q.path, "asked", q.why);
  for (const fresh of [true, false]) {
    while (out.length < n) {
      const hot = [], cold = [];
      for (const f of fair) {
        if (taken.has(f.path) || fresh && asked.has(f.path)) continue;
        const last = recent.get(f.path);
        if (pending.has(f.path)) hot.push({ item: { path: f.path, why: "uncommitted" }, w: 4 });
        else if (last !== void 0) {
          const days = Math.max(0, (now - last) / 864e5);
          hot.push({ item: { path: f.path, why: "recent" }, w: 1 + 3 / (1 + days) });
        } else cold.push({ item: { path: f.path, why: "any" }, w: 1 });
      }
      const got = weighted(hot.length && (!cold.length || rand2() < HOT) ? hot : cold, rand2);
      if (!got) break;
      take(got.path, got.why);
    }
  }
  return out;
}
function decoys(files, target, rand2, n = CHOICES - 1) {
  const fair = files.filter((f) => playable(f) && f.path !== target);
  const names = /* @__PURE__ */ new Set([baseName(target)]);
  const out = [];
  const ext = extOf(target), dir = folderOf(target), top = topOf(target);
  const pick = (test) => {
    if (out.length >= n) return;
    const pool = fair.filter((f) => !out.includes(f.path) && !names.has(baseName(f.path)) && test(f.path)).map((f) => ({ item: f.path, w: extOf(f.path) === ext ? 3 : 1 }));
    const got = weighted(pool, rand2);
    if (got) {
      out.push(got);
      names.add(baseName(got));
    }
  };
  pick((p) => folderOf(p) === dir);
  pick((p) => topOf(p) === top && folderOf(p) !== dir);
  while (out.length < n) {
    const before = out.length;
    pick(() => true);
    if (out.length === before) break;
  }
  return out;
}
function shuffle(list, rand2) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand2() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
var CLUE_PROMPT = [
  "You write clues for a guessing game about the code of the project you can read.",
  "The data lists numbered files of that project, by their path in it. Read each file, then write exactly one line for it, in this form:",
  "<number> | <clue> | <about>",
  "<clue> is one sentence of at most 20 words on what the file does or holds, so that someone who knows the code could recognise it. Never use the file's name, its folders' names, or any word taken from its path.",
  "<about> is one plain sentence on what the file is for, which may name things.",
  "Write nothing else: no heading, no code, no blank lines, no markdown. Start with 1 and keep the order."
].join("\n");
var clueData = (folder, targets) => [`Project folder: ${folder}`, ...targets.map((t, i) => `${i + 1}. ${t.path}`)].join("\n");
function parseClues(text, n, complete = false) {
  const out = /* @__PURE__ */ new Map();
  const lines = text.split("\n");
  if (!complete) lines.pop();
  for (const raw of lines) {
    const m = /^\s*(?:[-*]\s*)?\**(\d{1,2})\**\s*[|.):]\s*(.+?)\s*\|\s*(.+?)\s*$/.exec(raw.replace(/`/g, ""));
    if (!m) continue;
    const i = Number(m[1]);
    if (i < 1 || i > n || out.has(i)) continue;
    out.set(i, { clue: tidy(m[2]), about: tidy(m[3]) });
  }
  return out;
}
var tidy = (s) => s.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
function mask(clue, path) {
  const base = baseName(path), stem = base.includes(".") ? base.slice(0, base.indexOf(".")) : base;
  let out = clue;
  for (const word of [path, base, stem].filter((w) => w.length >= 3)) {
    out = out.replace(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "\u2592\u2592\u2592");
  }
  return out;
}
function points(correct, hint, streak) {
  return correct ? (hint ? 50 : 100) + 10 * Math.min(10, streak) : 0;
}
var MAX_GAME = ROUNDS * 100 + 10 * ((ROUNDS - 1) * ROUNDS) / 2;
function rank(score) {
  return score >= 550 ? "Mayor" : score >= 420 ? "Cab driver" : score >= 280 ? "Local" : score >= 140 ? "Commuter" : "Tourist";
}

// src/layout.ts
var weight = (size) => Math.sqrt(Math.max(size, 1)) + 8;
var MAX_FILES = 6e3;
function tree(files) {
  const root = { name: "", path: "", value: 0, size: 0, kids: /* @__PURE__ */ new Map(), file: false };
  for (const f of files) {
    const parts = f.path.split("/");
    let at = root;
    parts.forEach((part, i) => {
      const file = i === parts.length - 1;
      let next2 = at.kids.get(part);
      if (!next2) {
        next2 = { name: part, path: parts.slice(0, i + 1).join("/"), value: 0, size: 0, kids: /* @__PURE__ */ new Map(), file };
        at.kids.set(part, next2);
      }
      at = next2;
    });
    at.size = f.size;
  }
  const sum = (n) => n.value = n.file ? weight(n.size) : [...n.kids.values()].reduce((a, k) => a + sum(k), 0);
  sum(root);
  return root;
}
function worst(row, side, scale) {
  const s = row.reduce((a, v) => a + v, 0) * scale;
  let max = 0, min = Infinity;
  for (const v of row) {
    max = Math.max(max, v);
    min = Math.min(min, v);
  }
  const s2 = s * s, w2 = side * side;
  return Math.max(w2 * max * scale / s2, s2 / (w2 * min * scale));
}
function squarify(nodes, box, out) {
  const items = nodes.filter((n) => n.value > 0).sort((a, b) => b.value - a.value);
  let rect = { ...box };
  let total = items.reduce((a, n) => a + n.value, 0);
  let i = 0;
  while (i < items.length) {
    const scale = rect.w * rect.h / total;
    const side = Math.min(rect.w, rect.h);
    const row = [items[i]];
    let j = i + 1;
    while (j < items.length && worst([...row, items[j]].map((n) => n.value), side, scale) <= worst(row.map((n) => n.value), side, scale)) row.push(items[j++]);
    const rowSum = row.reduce((a, n) => a + n.value, 0);
    const thick = rowSum * scale / side;
    let off = 0;
    for (const n of row) {
      const len = n.value * scale / thick;
      out(n, rect.w >= rect.h ? { x: rect.x, y: rect.y + off, w: thick, h: len } : { x: rect.x + off, y: rect.y, w: len, h: thick });
      off += len;
    }
    rect = rect.w >= rect.h ? { x: rect.x + thick, y: rect.y, w: rect.w - thick, h: rect.h } : { x: rect.x, y: rect.y + thick, w: rect.w, h: rect.h - thick };
    total -= rowSum;
    i = j;
  }
}
function plan(files, width = 1600, height = 1e3, keep2 = /* @__PURE__ */ new Set()) {
  let use = files;
  if (files.length > MAX_FILES) {
    const must = files.filter((f) => keep2.has(f.path));
    const rest = files.filter((f) => !keep2.has(f.path)).sort((a, b) => b.size - a.size).slice(0, MAX_FILES - must.length);
    use = [...must, ...rest];
  }
  const plots = [], districts = [];
  const place2 = (n, r, depth) => {
    if (n.file) {
      plots.push({ path: n.path, size: n.size, ...inset(r, 0.6) });
      return;
    }
    if (depth > 0) districts.push({ path: n.path, depth, ...r });
    const pad = depth === 0 ? 0 : Math.min(4, Math.max(1, Math.min(r.w, r.h) * 0.03));
    const inner = { x: r.x + pad, y: r.y + pad, w: Math.max(0, r.w - 2 * pad), h: Math.max(0, r.h - 2 * pad) };
    squarify([...n.kids.values()], inner, (k, kr) => place2(k, kr, depth + 1));
  };
  place2(tree(use), { x: 0, y: 0, w: width, h: height }, 0);
  return { width, height, plots, districts };
}
function inset(r, by) {
  const b = Math.min(by, r.w / 4, r.h / 4);
  return { x: r.x + b, y: r.y + b, w: r.w - 2 * b, h: r.h - 2 * b };
}

// src/map.ts
var ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
var DAY = 864e5;
var CityMap = class {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }
  ctx;
  plan;
  byPath = /* @__PURE__ */ new Map();
  districtOf = /* @__PURE__ */ new Map();
  recent = /* @__PURE__ */ new Map();
  pending = /* @__PURE__ */ new Set();
  tall = 1;
  view = { cx: 0, cy: 0, scale: 1 };
  flight;
  target;
  hintAt;
  revealed;
  frame = 0;
  w = 0;
  h = 0;
  setCity(plan2, recent, pending) {
    this.plan = plan2;
    this.byPath = new Map(plan2.plots.map((p) => [p.path, p]));
    this.districtOf = new Map(plan2.districts.map((d) => [d.path, d]));
    this.recent = recent;
    this.pending = pending;
    this.tall = Math.max(1, ...plan2.plots.map((p) => Math.sqrt(p.size)));
    this.target = this.hintAt = this.revealed = void 0;
    this.flight = void 0;
    this.view = this.fit();
    this.kick();
  }
  has(path) {
    return this.byPath.has(path);
  }
  // Flies to a building and marks it, with no name.
  flyTo(path) {
    this.target = path;
    this.hintAt = this.revealed = void 0;
    const p = this.byPath.get(path);
    if (!p) return;
    const d = this.districtOf.get(folderOf(path));
    const fit = this.fit().scale;
    const span = d ? Math.max(d.w, d.h * (this.w / Math.max(1, this.h))) : Math.max(p.w, p.h) * 8;
    const scale = Math.min(fit * 10, Math.max(fit * 1.3, Math.min(fit * 6, this.w * 0.45 / span), 24 / Math.max(1e-3, Math.min(p.w, p.h))));
    this.fly(this.clamp({ cx: p.x + p.w / 2, cy: p.y + p.h / 2, scale }));
  }
  // Keeps the city filling the view: near its edge the camera stops short instead of showing the dark beyond it.
  clamp(v) {
    if (!this.plan) return v;
    const side = (c, half, size) => half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, c));
    return { scale: v.scale, cx: side(v.cx, this.w / 2 / v.scale, this.plan.width), cy: side(v.cy, this.h / 2 / v.scale, this.plan.height) };
  }
  // The hint: the building's own district, outlined and named.
  hint(path) {
    this.hintAt = folderOf(path);
    this.kick();
  }
  // The answer named, and a wrong guess beside it: the camera pulls back until both are in view.
  reveal(right, wrong) {
    this.revealed = { right, ...wrong ? { wrong } : {} };
    const a = this.byPath.get(right), b = wrong ? this.byPath.get(wrong) : void 0;
    if (a && b) {
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x + a.w, b.x + b.w), y1 = Math.max(a.y + a.h, b.y + b.h);
      const scale = Math.min(this.view.scale, this.w * 0.8 / Math.max(1, x1 - x0), this.h * 0.75 / Math.max(1, y1 - y0));
      this.fly(this.clamp({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale: Math.max(scale, this.fit().scale) }));
    }
    this.kick();
  }
  overview() {
    this.target = this.hintAt = this.revealed = void 0;
    this.fly(this.fit());
  }
  fly(to) {
    this.flight = { from: { ...this.view }, to, start: performance.now(), ms: 1300 };
    this.kick();
  }
  fit() {
    if (!this.plan || !this.w || !this.h) return { cx: 0, cy: 0, scale: 1 };
    const scale = Math.min(this.w / this.plan.width, this.h / this.plan.height) * 0.94;
    return { cx: this.plan.width / 2, cy: this.plan.height / 2, scale };
  }
  resize() {
    const r = this.canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const was = this.fit().scale;
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.flight && was > 0) this.view.scale *= this.fit().scale / was;
    this.kick();
  }
  // Draws while something moves (a flight, the pulse of the marked building), and once otherwise.
  kick() {
    if (this.frame) return;
    this.frame = requestAnimationFrame((t) => {
      this.frame = 0;
      this.draw(t);
      if (this.flight || this.target) this.kick();
    });
  }
  draw(now) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.fillStyle = "#0d1117";
    ctx.fillRect(0, 0, this.w, this.h);
    if (!this.plan) return;
    if (this.flight) {
      const f = this.flight, t = Math.min(1, (now - f.start) / f.ms), k = ease(t);
      const climb = 1 - 0.35 * Math.sin(Math.PI * t) * Math.min(1, Math.abs(Math.log(f.to.scale / f.from.scale)) + Math.hypot(f.to.cx - f.from.cx, f.to.cy - f.from.cy) / (this.plan.width / 3));
      this.view = { cx: f.from.cx + (f.to.cx - f.from.cx) * k, cy: f.from.cy + (f.to.cy - f.from.cy) * k, scale: Math.exp(Math.log(f.from.scale) + (Math.log(f.to.scale) - Math.log(f.from.scale)) * k) * climb };
      if (t >= 1) {
        this.view = f.to;
        this.flight = void 0;
      }
    }
    const { cx, cy, scale } = this.view;
    const sx = (x) => (x - cx) * scale + this.w / 2, sy = (y) => (y - cy) * scale + this.h / 2;
    const visible = (r) => sx(r.x + r.w) > -20 && sx(r.x) < this.w + 20 && sy(r.y + r.h) > -20 && sy(r.y) < this.h + 20;
    for (const d of this.plan.districts) {
      if (!visible(d)) continue;
      ctx.fillStyle = d.depth % 2 ? "#151b24" : "#1a212c";
      ctx.fillRect(sx(d.x), sy(d.y), d.w * scale, d.h * scale);
    }
    const nowMs = Date.now();
    const lift = Math.min(10, 2 + scale * 0.6);
    for (const p of this.plan.plots) {
      if (!visible(p)) continue;
      const x = sx(p.x), y = sy(p.y), w = p.w * scale, h = p.h * scale;
      if (w < 0.6 || h < 0.6) continue;
      const tall = Math.sqrt(p.size) / this.tall;
      const off = tall * lift;
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(x + off, y + off, w, h);
      const last = this.recent.get(p.path);
      const warm = this.pending.has(p.path) ? 1 : last ? Math.max(0, 1 - (nowMs - last) / (14 * DAY)) : 0;
      const base = 70 + Math.round(tall * 80);
      ctx.fillStyle = warm > 0 ? `rgb(${Math.round(base + warm * 150)},${Math.round(base + warm * 90)},${Math.round(base + 20 - warm * 30)})` : `rgb(${base - 10},${base + 2},${base + 22})`;
      ctx.fillRect(x, y, w, h);
    }
    if (this.hintAt !== void 0) {
      const d = this.districtOf.get(this.hintAt);
      if (d) {
        ctx.strokeStyle = "#6f9dff";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(sx(d.x), sy(d.y), d.w * scale, d.h * scale);
        ctx.setLineDash([]);
        this.tag(`${d.path}/`, sx(d.x) + 4, sy(d.y) - 6, "#6f9dff", "#0d1117");
      }
    }
    const ring = (path, color, pulse) => {
      const p = this.byPath.get(path);
      if (!p) return void 0;
      const x = sx(p.x), y = sy(p.y), w = Math.max(4, p.w * scale), h = Math.max(4, p.h * scale);
      const grow = pulse ? 4 + 6 * (0.5 + 0.5 * Math.sin(now / 260)) : 3;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x - grow, y - grow, w + 2 * grow, h + 2 * grow);
      ctx.fillStyle = color;
      ctx.globalAlpha = pulse ? 0.35 + 0.25 * Math.sin(now / 260) : 0.5;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      return { x, y, w, h, grow };
    };
    if (this.revealed) {
      if (this.revealed.wrong) {
        const r2 = ring(this.revealed.wrong, "#ff6b6b", false);
        if (r2) this.tag(baseName(this.revealed.wrong), r2.x, r2.y + r2.h + r2.grow + 16, "#ff6b6b", "#0d1117");
      }
      const r = ring(this.revealed.right, "#5ee38f", false);
      if (r) this.tag(baseName(this.revealed.right), r.x, r.y - r.grow - 6, "#5ee38f", "#0d1117");
    } else if (this.target) ring(this.target, "#ffd36b", true);
  }
  tag(text, x, y, bg, fg) {
    const ctx = this.ctx;
    ctx.font = '600 12px "Space Grotesk", system-ui, sans-serif';
    const w = ctx.measureText(text).width + 12;
    const lx = Math.min(Math.max(4, x), this.w - w - 4), ly = Math.min(Math.max(18, y), this.h - 4);
    ctx.fillStyle = bg;
    ctx.fillRect(lx, ly - 15, w, 19);
    ctx.fillStyle = fg;
    ctx.fillText(text, lx + 6, ly - 1);
  }
};

// src/store.ts
var KEEP = 4;
var HISTORY = 200;
var QUEUE = 20;
var EMPTY = { v: 1, games: 0, rounds: 0, correct: 0, best: 0, dayRounds: 0, dayCorrect: 0, dayPoints: 0 };
var today = (t = Date.now()) => new Date(t).toDateString();
var lobby = () => window.lobby;
function keyOf(folder) {
  let h = 2166136261;
  for (let i = 0; i < folder.length; i++) {
    h ^= folder.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `city:${(h >>> 0).toString(16)}`;
}
function keep(folder, name, files, recent, pending, at = Date.now()) {
  const known = new Set(files.map((f) => f.path));
  return { v: 1, folder, name, at, files: files.map((f) => [f.path, f.size]), recent: [...recent].filter(([p]) => known.has(p)), pending: pending.filter((p) => known.has(p)) };
}
function unkeep(raw) {
  const o = raw;
  if (!o || typeof o !== "object" || o.v !== 1 || typeof o.folder !== "string" || !Array.isArray(o.files) || !Array.isArray(o.recent)) return void 0;
  return {
    kept: o,
    files: o.files.filter((f) => Array.isArray(f) && typeof f[0] === "string").map(([path, size]) => ({ path, size: Number(size) || 0 })),
    recent: new Map(o.recent.filter((r) => Array.isArray(r) && typeof r[0] === "string").map(([p, t]) => [p, Number(t) || 0])),
    pending: new Set((o.pending ?? []).filter((p) => typeof p === "string"))
  };
}
async function saveCity(kept) {
  const list = await lobby().state.get("cities") ?? [];
  const key = keyOf(kept.folder);
  const next2 = [key, ...list.filter((k) => k !== key)];
  for (const old of next2.slice(KEEP)) await lobby().state.remove(old);
  await lobby().state.set(key, kept);
  await lobby().state.set("cities", next2.slice(0, KEEP));
  await lobby().state.set("last", kept.folder);
}
async function readCity(folder) {
  return unkeep(await lobby().state.get(keyOf(folder)));
}
async function readHistory() {
  const h = await lobby().state.get("history");
  return Array.isArray(h) ? h.filter((r) => r && typeof r.path === "string") : [];
}
async function readStats() {
  const s = await lobby().state.get("stats");
  if (!s || s.v !== 1) return { ...EMPTY };
  return s.day === today() ? s : { ...s, day: today(), dayRounds: 0, dayCorrect: 0, dayPoints: 0 };
}
async function saveRound(r) {
  const history = [...await readHistory(), r].slice(-HISTORY);
  const s = await readStats();
  const next2 = { ...s, day: today(r.at), rounds: s.rounds + 1, correct: s.correct + (r.correct ? 1 : 0), dayRounds: s.dayRounds + 1, dayCorrect: s.dayCorrect + (r.correct ? 1 : 0), dayPoints: s.dayPoints + r.points };
  await lobby().state.set("history", history);
  await lobby().state.set("stats", next2);
  if (r.correct) await setQueue((await readQueue()).filter((q) => !(q.path === r.path && (!q.project || matches(q.project, r.folder, r.project)))));
  return next2;
}
async function saveGame(score, at = Date.now()) {
  const s = await readStats();
  const best2 = score > s.best;
  const next2 = { ...s, games: s.games + 1, ...best2 ? { best: score, bestAt: at } : {} };
  await lobby().state.set("stats", next2);
  return { stats: next2, best: best2 };
}
function toLearn(history) {
  const out = /* @__PURE__ */ new Map();
  for (const r of history) {
    const k = `${r.folder}\0${r.path}`;
    if (r.correct) out.delete(k);
    else out.set(k, r);
  }
  return [...out.values()].reverse();
}
async function readQueue() {
  const q = await lobby().state.get("queue");
  return Array.isArray(q) ? q.filter((x) => x && typeof x.path === "string") : [];
}
var setQueue = (q) => lobby().state.set("queue", q.slice(-QUEUE));
var matches = (asked, folder, name) => {
  const a = flat(asked.trim()).toLowerCase();
  return a === flat(folder).toLowerCase() || a === name.toLowerCase() || a === lastOf(folder).toLowerCase();
};
function queuedFor(queue, folder, name, files) {
  const paths = files.map((f) => f.path);
  const out = [];
  for (const q of queue) {
    if (q.project && !matches(q.project, folder, name)) continue;
    let p = q.path.trim().replace(/\\/g, "/");
    if (inside(p, folder)) p = p.slice(folder.length + 1);
    p = p.replace(/^(\.\/)+/, "");
    const hits = paths.includes(p) ? [p] : paths.filter((f) => f.endsWith(`/${p}`));
    if (hits.length === 1) out.push({ ...q, path: hits[0] });
  }
  return out;
}
async function announce(event, data) {
  const ev = lobby().events;
  if (typeof ev?.publish !== "function") return;
  await ev.publish(event, data).catch(() => void 0);
}
function serveTools() {
  document.modelContext.registerTool({
    name: "quiz_me_on",
    execute: async (input) => {
      const { path, project, why } = input ?? {};
      if (typeof path !== "string" || !path.trim()) return { ok: false, reason: "Give the path of a file." };
      const q = { path: path.trim().slice(0, 1e3), at: Date.now(), ...typeof project === "string" && project.trim() ? { project: project.trim().slice(0, 400) } : {}, ...typeof why === "string" && why.trim() ? { why: why.trim().slice(0, 140) } : {} };
      const rest = (await readQueue()).filter((x) => !(x.path === q.path && x.project === q.project));
      await setQueue([...rest, q]);
      return { ok: true, queued: rest.length + 1, note: `${baseName(q.path)} comes up in the person's next game of Lost in the city on that project, until they get it right.` };
    }
  });
  document.modelContext.registerTool({
    name: "get_city_scores",
    execute: async () => {
      const [s, history] = await Promise.all([readStats(), readHistory()]);
      return {
        games: s.games,
        rounds: s.rounds,
        correct: s.correct,
        best: s.best,
        today: { rounds: s.dayRounds, correct: s.dayCorrect, points: s.dayPoints },
        lastRounds: history.slice(-10).reverse().map((r) => ({ project: r.project, path: r.path, correct: r.correct, at: new Date(r.at).toISOString() })),
        stillToLearn: toLearn(history).slice(0, 15).map((r) => ({ project: r.project, path: r.path, about: r.about ?? null }))
      };
    }
  });
}

// src/page.ts
serveTools();
var lobby2 = window.lobby;
var $ = (s) => document.querySelector(s);
var select = $(".project");
var readBtn = $(".read");
var playBtn = $(".play");
var meta = $(".city-meta");
var best = $(".best");
var notice = $(".notice");
var mapEmpty = $(".map-empty");
var legend = $(".map-legend");
var intro = $(".intro");
var roundBox = $(".round");
var clueEl = $(".clue");
var whyNote = $(".why-note");
var choicesEl = $(".choices");
var hintBtn = $(".hint");
var quitBtn = $(".quit");
var reveal = $(".reveal");
var verdict = $(".verdict");
var about = $(".about");
var hintText = $(".hint-text");
var flew = $(".flew");
var nextBtn = $(".next");
var over = $(".over");
var learn = $(".learn");
var learnList = $(".learn-list");
var map = new CityMap($(".map"));
var places = [];
var city;
var game;
var reading = false;
var saving = Promise.resolve();
var queueSave = (job) => {
  const p = saving.then(job, job);
  saving = p.catch(() => void 0);
  return p;
};
var rand = Math.random;
var el = (tag, cls = "", text = "") => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
var plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function ago(t) {
  const m = Math.round((Date.now() - t) / 6e4);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}
function say(text, kind = "info", buttons = []) {
  notice.hidden = false;
  notice.className = `notice c-callout ${kind === "info" ? "" : kind}`;
  notice.replaceChildren(el("span", "grow", text), ...buttons.map((b) => {
    const x = el("button", `c-btn${b.primary ? " primary" : ""}`, b.text);
    x.type = "button";
    x.addEventListener("click", b.go);
    return x;
  }));
}
var unsay = () => {
  notice.hidden = true;
  notice.replaceChildren();
};
function allow(text, perms, again) {
  say(text, "warning", [
    { text: "Open settings", go: () => void lobby2.openSettings() },
    { text: "Allow", primary: true, go: async () => {
      if (await lobby2.permissions.request(perms).catch(() => false)) {
        unsay();
        again();
      }
    } }
  ]);
}
async function loadProjects() {
  let projects = [];
  try {
    projects = await lobby2.sessions.projects();
  } catch {
    projects = [];
  }
  places = projects.flatMap((p) => p.places.map((pl) => ({ folder: pl.folder, name: p.name, label: p.places.length > 1 ? `${p.name} \xB7 ${pl.branch ?? lastOf(pl.folder)}` : p.name })));
  select.replaceChildren(...places.map((p) => {
    const o = el("option", "", p.label);
    o.value = p.folder;
    return o;
  }));
  const last = await lobby2.state.get("last").catch(() => void 0);
  if (last && places.some((p) => p.folder === last)) select.value = last;
  if (!places.length) {
    mapEmpty.hidden = false;
    mapEmpty.textContent = "No projects yet. Once an agent has worked in a git repository with Lobby watching, it shows up here.";
    allow("Lost in the city lists the projects your agents work in, and has your agent read the file of each round. Allow it to read your projects with your agent.", ["agent-projects"], () => void start());
  }
}
var place = () => places.find((p) => p.folder === select.value);
async function showCity(folder) {
  const got = await readCity(folder).catch(() => void 0);
  const p = places.find((x) => x.folder === folder);
  city = got ? { folder, name: p?.name ?? got.kept.name, files: got.files, recent: got.recent, pending: got.pending, at: got.kept.at } : void 0;
  draw();
  if (!city) return;
  map.setCity(plan(city.files, 1600, 1e3), city.recent, city.pending);
}
async function read(folder, name) {
  if (reading) return false;
  reading = true;
  unsay();
  draw();
  try {
    const run = async (argv, purpose) => {
      const r = await lobby2.commands.run(argv, { purpose, timeoutMs: 6e4 }).catch((e) => ({ ok: false, reason: e.message }));
      if (!r.ok) {
        if (/switched off/i.test(r.reason)) allow("Lost in the city runs git to read your project, and Lobby has commands switched off for it.", ["commands"], () => void read(folder, name));
        else if (!/chose not to run/i.test(r.reason)) say(r.reason, "danger");
        return void 0;
      }
      return r;
    };
    const tree2 = await run(treeArgs(folder), treePurpose(name));
    if (!tree2) return false;
    if (tree2.code !== 0) {
      say(NOT_GIT.test(tree2.stderr) ? `${name} isn't a git repository with a commit yet, so there is no city to read.` : `git couldn't list the files of ${name}.`, "danger");
      return false;
    }
    const files = parseTree(tree2.stdout);
    if (tree2.truncated) say(`${name} has more files than Lobby passes back at once, so only part of the city was read.`, "warning");
    const log = await run(logArgs(folder), logPurpose(name));
    if (!log) return false;
    const diff = await run(diffArgs(folder), diffPurpose(name));
    if (!diff) return false;
    const kept = keep(folder, name, files, log.code === 0 ? parseLog(log.stdout) : /* @__PURE__ */ new Map(), diff.code === 0 ? parseList(diff.stdout) : []);
    try {
      await saveCity(kept);
    } catch {
      say("Lost in the city couldn't keep this city: its saved state is full.", "warning");
    }
    reading = false;
    await showCity(folder);
    return true;
  } finally {
    reading = false;
    draw();
  }
}
async function play() {
  const p = place();
  if (!p || reading) return;
  if (game?.taskId && !game.done) void lobby2.agent.cancel(game.taskId).catch(() => void 0);
  game = void 0;
  if (!city || city.folder !== p.folder) {
    if (await read(p.folder, p.name)) say("The city is read. Press Play to start.");
    return;
  }
  const history = await readHistory();
  const asked = new Set(history.filter((r) => r.folder === p.folder).slice(-30).map((r) => r.path));
  const queued = queuedFor(await readQueue(), p.folder, p.name, city.files);
  const targets = pickTargets(city.files, city.recent, city.pending, queued, asked, Date.now(), rand).filter((t) => map.has(t.path));
  if (targets.length < 2) {
    say(`${p.name} has too few code files to play on.`, "warning");
    return;
  }
  const g = { folder: p.folder, name: p.name, targets, choices: targets.map((t) => shuffle([t.path, ...decoys(city.files, t.path, rand)], rand)), clues: /* @__PURE__ */ new Map(), i: 0, score: 0, streak: 0, right: 0, hint: false, text: "", message: 0, done: false };
  game = g;
  unsay();
  const started = await lobby2.agent.run({ prompt: CLUE_PROMPT, data: clueData(p.folder, targets), project: p.folder }, (e) => {
    if (game !== g) return;
    if (e.type === "text") {
      const n = e.message ?? 0;
      if (n > g.message) {
        g.message = n;
        g.text = "";
      }
      if (n === g.message) g.text += e.text;
      for (const [i, c] of parseClues(g.text, targets.length)) if (!g.clues.has(i)) g.clues.set(i, c);
    } else {
      g.done = true;
      for (const [i, c] of parseClues(g.text, targets.length, true)) if (!g.clues.has(i)) g.clues.set(i, c);
      if (e.outcome === "failed") g.failed = e.reason ?? "Your agent couldn't write the clues. Try again.";
      else if (e.outcome === "cancelled") g.failed = "The clues were stopped before they were written.";
      else if (g.clues.size < targets.length) g.failed = "Your agent didn't write a clue for every building.";
    }
    drawRound();
  });
  if (game !== g) return;
  if (!started.ok) {
    game = void 0;
    if (/right after a click/i.test(started.reason)) say("Press Play again to start.", "info");
    else if (/switched off|not allowed|permission/i.test(started.reason)) allow("Lost in the city has your agent read each building's file to write its clue, and that is switched off.", ["agent-read", "agent-projects"], () => void play());
    else say(started.reason, "danger");
    draw();
    return;
  }
  g.taskId = started.taskId;
  map.flyTo(targets[0].path);
  draw();
}
var canGuess = (g) => g.clues.has(g.i + 1) || g.done && g.clues.size > 0;
function guess(path) {
  const g = game;
  if (!g || g.answered !== void 0 || !canGuess(g)) return;
  const t = g.targets[g.i];
  const correct = path === t.path;
  const won = points(correct, g.hint, g.streak);
  g.answered = path;
  g.score += won;
  g.streak = correct ? g.streak + 1 : 0;
  if (correct) g.right++;
  map.reveal(t.path, correct ? void 0 : path);
  const c = g.clues.get(g.i + 1);
  const round = { at: Date.now(), project: g.name, folder: g.folder, path: t.path, correct, hint: g.hint, points: won, ...c ? { about: c.about } : {}, guess: path };
  void queueSave(() => saveRound(round)).then(() => drawLearn(), () => void 0);
  void announce("round-scored", { project: g.name, path: t.path, correct, points: won, streak: g.streak, hint: g.hint });
  if (typeof lobby2.tools?.call === "function") {
    lobby2.tools.call("code-city", "go_to_file", { path: t.path, project: g.folder, why: correct ? "You named it in Lost in the city" : "The one you missed in Lost in the city" }).then((r) => {
      if (game === g && r?.ok) flew.hidden = false;
    }, () => void 0);
  }
  drawRound();
}
async function next() {
  const g = game;
  if (!g || g.answered === void 0) return;
  if (g.i + 1 >= g.targets.length) return finish();
  g.i++;
  g.answered = void 0;
  g.hint = false;
  flew.hidden = true;
  map.flyTo(g.targets[g.i].path);
  drawRound();
}
async function finish() {
  const g = game;
  if (!g) return;
  const { stats, best: isBest } = await queueSave(() => saveGame(g.score)).catch(() => ({ stats: void 0, best: false }));
  void announce("game-over", { project: g.name, score: g.score, rounds: g.targets.length, correct: g.right, best: isBest });
  if (g.taskId && !g.done) void lobby2.agent.cancel(g.taskId).catch(() => void 0);
  game = void 0;
  void drawBest();
  map.overview();
  over.hidden = false;
  $(".over-score").textContent = `${g.score} points \xB7 ${g.right} of ${g.targets.length} right`;
  $(".over-rank").textContent = isBest ? `${rank(g.score)}. A new best!` : `${rank(g.score)}${stats ? `. Your best is ${stats.best}.` : "."}`;
  draw();
}
function drawRound() {
  const g = game;
  roundBox.hidden = !g;
  hintText.hidden = !!g;
  intro.hidden = !!g || !over.hidden;
  $(".s-round .n").textContent = g ? `${g.i + 1}/${g.targets.length}` : "\u2013";
  $(".s-score .n").textContent = String(g?.score ?? 0);
  $(".s-streak .n").textContent = String(g?.streak ?? 0);
  if (!g) return;
  const t = g.targets[g.i], c = g.clues.get(g.i + 1);
  const open = canGuess(g);
  clueEl.classList.toggle("waiting", !c && !open);
  clueEl.textContent = c ? mask(c.clue, t.path) : open ? "Your agent wrote no clue for this one. Guess from where it stands in the city." : g.failed ?? "Your agent is reading the file and writing a clue\u2026";
  clueEl.classList.toggle("failed", !open && !!g.failed);
  whyNote.textContent = t.why === "asked" ? `An agent asked you to learn this one${t.note ? `: ${t.note}` : "."}` : t.why === "uncommitted" ? "An agent is editing it now." : t.why === "recent" ? "Changed in the last two weeks." : "";
  const choices = g.choices[g.i];
  choicesEl.replaceChildren(...choices.map((path, k) => {
    const b = el("button", "choice");
    b.type = "button";
    b.dataset.path = path;
    b.disabled = !open || g.answered !== void 0;
    b.append(el("span", "choice-key", String(k + 1)), el("span", "choice-name", baseName(path)), el("span", "choice-dir", folderOf(path) || "(top)"));
    if (g.answered !== void 0) b.classList.add(path === t.path ? "right" : path === g.answered ? "wrong" : "dim");
    b.addEventListener("click", () => guess(path));
    return b;
  }));
  hintBtn.disabled = !open || g.hint || g.answered !== void 0;
  hintBtn.textContent = g.hint ? `Folder: ${folderOf(t.path) || "(top of the project)"}` : "Hint: show its folder";
  reveal.hidden = g.answered === void 0;
  if (g.answered !== void 0) {
    const right = g.answered === t.path;
    verdict.className = `verdict ${right ? "yes" : "no"}`;
    verdict.textContent = right ? `Right: ${t.path}  +${points(true, g.hint, g.streak - 1)}` : `It was ${t.path}`;
    about.textContent = c?.about ?? "";
    nextBtn.textContent = g.i + 1 >= g.targets.length ? "See the score" : "Next building";
  }
  if (g.failed && !open) {
    say(g.failed, "danger", [{ text: "Try again", primary: true, go: () => void play() }]);
  }
}
var changedCount = (c) => (/* @__PURE__ */ new Set([...c.recent.keys(), ...c.pending])).size;
function draw() {
  const p = place();
  readBtn.disabled = !p || reading;
  readBtn.textContent = reading ? "Reading\u2026" : city && city.folder === p?.folder ? "Read again" : "Read the city";
  playBtn.disabled = !p || reading;
  playBtn.textContent = game ? "New game" : "Play";
  select.disabled = reading || !places.length;
  const shown = city && city.folder === p?.folder;
  meta.textContent = shown ? `${plural(city.files.length, "file")} \xB7 ${changedCount(city)} changed lately \xB7 read ${ago(city.at)}` : "";
  mapEmpty.hidden = !!shown || !places.length;
  if (!shown && places.length) mapEmpty.textContent = reading ? "Reading the city\u2026" : "Press Play, or Read the city, to see this project from the air. Lobby asks before git runs.";
  legend.hidden = !shown;
  drawRound();
}
async function drawBest() {
  const s = await readStats().catch(() => void 0);
  best.textContent = s && s.games ? `Best ${s.best}` : "";
}
async function drawLearn() {
  const list = toLearn(await readHistory().catch(() => [])).slice(0, 8);
  learn.hidden = !list.length;
  learnList.replaceChildren(...list.map((r) => {
    const li = el("li", "learn-item");
    li.append(el("span", "learn-path", r.path), el("span", "learn-about", r.about ? `${r.about}` : r.project));
    li.title = r.project;
    return li;
  }));
}
select.addEventListener("change", () => {
  if (game?.taskId && !game.done) void lobby2.agent.cancel(game.taskId).catch(() => void 0);
  game = void 0;
  over.hidden = true;
  void lobby2.state.set("last", select.value).catch(() => void 0);
  void showCity(select.value);
});
readBtn.addEventListener("click", () => {
  const p = place();
  if (p) void read(p.folder, p.name);
});
playBtn.addEventListener("click", () => {
  over.hidden = true;
  void play();
});
$(".again").addEventListener("click", () => {
  over.hidden = true;
  void play();
});
hintBtn.addEventListener("click", () => {
  if (!game || game.answered !== void 0) return;
  game.hint = true;
  map.hint(game.targets[game.i].path);
  drawRound();
});
nextBtn.addEventListener("click", () => void next());
quitBtn.addEventListener("click", () => void finish());
document.addEventListener("keydown", (e) => {
  const tag = e.target.tagName;
  if (!game || e.metaKey || e.ctrlKey || e.altKey || tag === "SELECT") return;
  const k = Number(e.key);
  if (k >= 1 && k <= 4 && game.answered === void 0) {
    const path = game.choices[game.i]?.[k - 1];
    if (path) guess(path);
  } else if ((e.key === "Enter" || e.key === " ") && e.target !== nextBtn && game.answered !== void 0) {
    e.preventDefault();
    void next();
  } else if (e.key.toLowerCase() === "h" && !hintBtn.disabled) hintBtn.click();
});
window.addEventListener("pagehide", () => {
  if (game?.taskId && !game.done) void lobby2.agent.cancel(game.taskId).catch(() => void 0);
});
async function start() {
  await loadProjects();
  if (place()) await showCity(select.value);
  draw();
  void drawBest();
  void drawLearn();
}
void start();
