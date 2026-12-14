// src/icons.ts
var NS = "http://www.w3.org/2000/svg";
var SHAPES = {
  panel: [["rect", { x: "3", y: "3", width: "18", height: "18", rx: "2" }], ["path", { d: "M9 3v18" }]],
  close: [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]],
  rebuild: [["path", { d: "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" }], ["path", { d: "M21 3v5h-5" }]],
  chevron: [["path", { d: "m6 9 6 6 6-6" }]],
  folder: [["path", { d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" }]],
  search: [["path", { d: "m21 21-4.34-4.34" }], ["circle", { cx: "11", cy: "11", r: "8" }]],
  tick: [["path", { d: "M20 6 9 17l-5-5" }]]
};
function icon(name, size = 16, stroke = 1.75) {
  const svg2 = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ class: "ic", width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": stroke, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg2.setAttribute(k, String(v));
  for (const [tag, attrs2] of SHAPES[name]) {
    const el2 = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs2)) el2.setAttribute(k, v);
    svg2.append(el2);
  }
  return svg2;
}
function spinner() {
  const svg2 = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ class: "c-spin", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "aria-hidden": "true" })) svg2.setAttribute(k, v);
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", "M8 1.75a6.25 6.25 0 106.25 6.25");
  svg2.append(p);
  return svg2;
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== void 0) e.textContent = text;
  return e;
}

// src/map.ts
var ROLES = ["app", "api", "service", "library", "data", "infra", "tooling"];
var ROLE_NAME = {
  app: "App",
  api: "API",
  service: "Services",
  library: "Libraries",
  data: "Data",
  infra: "Infrastructure",
  tooling: "Tooling"
};
var SHAPE = `{"summary": "<one plain sentence on what the project is>", "parts": [{"id": "<short-kebab-id>", "name": "<2-3 words>", "role": "<one of ${ROLES.join(", ")}>", "where": "<1 or 2 words: where it runs or lives>", "about": "<one plain sentence on what it does>", "paths": ["<path relative to the project folder>"], "files": <code files>, "kb": <their total size in KB>, "deps": [{"name": "<package>", "files": <files importing it>, "v": "<version its manifest asks for>"}], "routes": ["<METHOD /path>"], "env": ["<VARIABLE>"], "tables": ["<table>"], "top": [{"path": "<file>", "kb": <size>}]}, {"id": "<id>", "name": "<service>", "role": "infra", "where": "<who runs it>", "about": "<what the project uses it for>", "paths": [], "outside": true}], "links": [{"from": "<part id>", "to": "<part id>", "what": "<a few words, or: imports its code>", "n": <how many imports, for imports>}]}`;
function promptFor(folder, again) {
  return [
    `You map a software project for its architecture diagram. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    "",
    "Work out:",
    `1. Its parts: the 4 to 14 pieces a newcomer must know, split by what they do (an app's screens, a backend API, a worker, a shared library, the data layer, tooling), not by how much code each is. No part may hold more than about a third of the code when the folders under it can split it. Each part is one or more folders or files of the project, as paths relative to the project folder ("." for the files at its top); a path covers everything under it. Leave out what is not the project's own code: dependencies, generated and built output, vendored copies (node_modules, dist, build, out, .git, vendor and the like).`,
    '2. For each part, from the code: how many code files it holds and their total size in KB (count them with Glob), the packages its files import most (up to 8, each with how many of its files import it, and the version its manifest asks for), the HTTP routes it serves (up to 12, as "GET /api/users"), the environment variables it reads (up to 12), the database tables it makes (up to 12), and its biggest files (up to 5, each with its size in KB).',
    '3. The outside services the code talks to (a hosted database, a payments API, an AI API, a cloud it deploys to): each one a part with role "infra", "outside": true and no paths.',
    '4. The links: which part uses which, one link for each pair. Imports between parts are "imports its code", with "n", how many imports. Add how parts talk that imports cannot show (an app calling an API over HTTP, a job reading a queue, a script deploying something), in a few words.',
    "",
    "Roles: app (what people open: an app, an extension, a website, a desktop window and its screens), api (the endpoints other parts call: an HTTP API, a worker's routes, an IPC bridge), service (logic the project runs: a backend's core, a worker, a job), library (code other parts import), data (schemas, migrations, stores), infra (outside services and what the project runs on), tooling (build scripts, tests, CI, developer tools).",
    "",
    ...again ? ["A map of this project was made before. It is in the data below. Keep each of its parts that still exists with the same id and name; bring its paths, numbers and links up to date with the code as it is now; add parts for code no part holds; drop a part whose folders are gone.", ""] : [],
    "Answer with one JSON object and nothing else, in this shape:",
    SHAPE,
    'Words are plain and short: a name 2 or 3 words, "about" one sentence, "where" 1 or 2 words (browser, server, desktop, CI, this Mac, or the company that runs it). Leave out a list that would be empty.'
  ].join("\n");
}
var str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
var num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : void 0;
var list = (v, max, each) => Array.isArray(v) ? v.map(each).filter((x) => x !== void 0).slice(0, max) : [];
var words = (v, max, len = 120) => [...new Set(list(v, max, (x) => str(x, len) || void 0))];
var slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
function partOf(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const o = raw;
  const name = str(o.name, 40);
  if (!name) return void 0;
  const role = ROLES.includes(o.role) ? o.role : "library";
  const outside = o.outside === true;
  const paths = outside ? [] : words(o.paths, 24, 200).map((p) => p.replace(/^\.\//, "").replace(/\/+$/, "") || ".");
  const part = { id: slug(str(o.id, 40)) || slug(name), name, role, about: str(o.about, 300), paths };
  const where = str(o.where, 30);
  if (where) part.where = where;
  if (outside) part.outside = true;
  const files = num(o.files), kb = num(o.kb);
  if (files !== void 0) part.files = Math.round(files);
  if (kb !== void 0) part.kb = kb;
  const deps = list(o.deps, 8, (d) => {
    if (!d || typeof d !== "object") return void 0;
    const x = d, n = str(x.name, 80), v = str(x.v, 30);
    return n ? { name: n, files: Math.round(num(x.files) ?? 0), ...v ? { v } : {} } : void 0;
  });
  if (deps.length) part.deps = deps;
  for (const key of ["routes", "env", "tables"]) {
    const got = words(o[key], 12);
    if (got.length) part[key] = got;
  }
  const top = list(o.top, 5, (t) => {
    if (!t || typeof t !== "object") return void 0;
    const x = t, path = str(x.path, 200);
    return path ? { path, kb: num(x.kb) ?? 0 } : void 0;
  });
  if (top.length) part.top = top;
  return part;
}
function mapOf(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const o = raw;
  const parts = [];
  for (const p of list(o.parts, 40, partOf)) {
    let id = p.id || "part", n = 2;
    while (parts.some((q) => q.id === id)) id = `${p.id}-${n++}`;
    parts.push({ ...p, id });
  }
  if (!parts.length) return void 0;
  const ids = new Set(parts.map((p) => p.id)), seen = /* @__PURE__ */ new Set();
  const links = list(o.links, 120, (l) => {
    if (!l || typeof l !== "object") return void 0;
    const x = l, from = slug(str(x.from, 40)), to = slug(str(x.to, 40));
    if (!ids.has(from) || !ids.has(to) || from === to || seen.has(`${from}>${to}`)) return void 0;
    seen.add(`${from}>${to}`);
    const n = num(x.n);
    return { from, to, what: str(x.what, 80) || "uses it", ...n ? { n: Math.round(n) } : {} };
  });
  return { summary: str(o.summary, 300), parts, links };
}
function readAnswer(text) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/g, tries = [];
  for (let m = fenced.exec(text); m; m = fenced.exec(text)) tries.push(m[1]);
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a >= 0 && b > a) tries.push(text.slice(a, b + 1));
  for (const t of tries.reverse()) {
    try {
      const map = mapOf(JSON.parse(t));
      if (map) return map;
    } catch {
    }
  }
  return void 0;
}
function savedOf(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const o = raw, map = mapOf(o.map);
  if (!map || typeof o.project !== "string" || typeof o.at !== "number") return void 0;
  return { project: o.project, name: str(o.name, 120), at: o.at, map };
}
var keptForRead = (m) => JSON.stringify({
  summary: m.summary,
  parts: m.parts.map(({ id, name, role, where, about, paths, outside }) => ({ id, name, role, where, about, paths, ...outside ? { outside } : {} })),
  links: m.links.filter((l) => l.what !== "imports its code")
});

// src/card.ts
var count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
var tail = (path) => path.split("/").slice(-2).join("/");
var said = (l) => l.what === "imports its code" ? `imports its code${(l.n ?? 0) > 1 ? ` in ${l.n} places` : ""}` : l.what;
function cardOf(part, map, go, close) {
  const byId = new Map(map.parts.map((p) => [p.id, p]));
  const out = [];
  const head2 = el("header");
  head2.append(el("h3", "", part.name));
  const x = el("button", "c-ibtn");
  x.type = "button";
  x.title = "Close";
  x.setAttribute("aria-label", "Close");
  x.append(icon("close", 14));
  x.addEventListener("click", close);
  head2.append(x);
  out.push(head2);
  const where = el("p", "where");
  where.dataset.role = part.role;
  where.append(el("i"), document.createTextNode(`${ROLE_NAME[part.role]}${part.where ? ` \xB7 ${part.where}` : ""}`));
  out.push(where);
  if (part.outside) out.push(el("p", "path is-note", "An outside service the code talks to."));
  else if (part.paths.length) {
    const path = el("code", "path", part.paths.filter((q, _, all) => !all.some((o) => o !== q && o !== "." && q.startsWith(`${o}/`))).slice(0, 12).join("   "));
    const size = [part.files ? count(part.files, "file") : "", part.kb ? `${Math.round(part.kb)} KB` : ""].filter(Boolean).join(" \xB7 ");
    if (size) path.append(el("em", "", size));
    out.push(path);
  }
  if (part.about) out.push(el("p", "about", part.about));
  const section = (title, items, cls = "") => {
    if (!items.length) return;
    const s = el("section");
    s.append(el("h4", "", title));
    const ul = el("ul", cls);
    for (const li of items) ul.append(li);
    s.append(ul);
    out.push(s);
  };
  const linkItems = (links, other) => links.flatMap((l) => {
    const p = byId.get(other(l));
    if (!p) return [];
    const li = el("li"), b = el("button", "", p.name);
    b.type = "button";
    b.addEventListener("click", () => go(p.id));
    li.append(b, el("span", "", said(l)));
    return [li];
  });
  section("Uses", linkItems(map.links.filter((l) => l.from === part.id), (l) => l.to));
  section("Used by", linkItems(map.links.filter((l) => l.to === part.id), (l) => l.from));
  const lines2 = (xs) => (xs ?? []).map((t) => {
    const li = el("li");
    li.append(el("code", "", t));
    return li;
  });
  section("Routes it serves", lines2(part.routes), "lines");
  section("Database tables", lines2(part.tables), "lines");
  section("Environment variables it reads", lines2(part.env), "lines");
  section("Biggest files", (part.top ?? []).map((f) => {
    const li = el("li"), c = el("code", "", tail(f.path));
    c.title = f.path;
    li.append(c, el("span", "", `${Math.round(f.kb)} KB`));
    return li;
  }), "files");
  section("Packages it uses", (part.deps ?? []).map((d) => {
    const li = el("li");
    li.append(el("code", "", d.name));
    if (d.v) li.append(el("em", "", d.v));
    if (d.files) li.append(el("span", "", `in ${count(d.files, "file")}`));
    return li;
  }), "files");
  return out;
}

// src/iso-kit.ts
var AZIMUTH = 45;
var ELEVATION = 30;
var SHADES = 4;
var RADIANS = Math.PI / 180;
var UNIT = Math.sqrt(1.6);
function cameraOf({ scale, azimuth = AZIMUTH, elevation = ELEVATION }) {
  const a = azimuth * RADIANS;
  const e = elevation * RADIANS;
  return { sinA: Math.sin(a), cosA: Math.cos(a), sinE: Math.sin(e), cosE: Math.cos(e), k: scale * UNIT };
}
function iso([x, y, z], projection) {
  const { origin } = projection;
  const { sinA, cosA, sinE, cosE, k } = cameraOf(projection);
  return [origin[0] + (x * sinA - y * cosA) * k, origin[1] + ((x * cosA + y * sinA) * sinE - z * cosE) * k];
}
function towardViewer(projection) {
  const { sinA, cosA } = cameraOf(projection);
  return [cosA, sinA];
}
function depthOf([x, y, z], projection) {
  const { sinA, cosA, sinE, cosE } = cameraOf(projection);
  return (x * cosA + y * sinA) * cosE + z * sinE;
}
var tenth = (value) => {
  const text = (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, "");
  return text === "-0" ? "0" : text;
};
function pathOf(points, closed = false) {
  if (!points.length) return "";
  return points.map(([x, y], at) => `${at ? "L" : "M"}${tenth(x)} ${tenth(y)}`).join("") + (closed ? "Z" : "");
}
function roundedPlan({ x, y, w, d, r }, steps = 8) {
  const radius = Math.max(0, Math.min(r, w / 2, d / 2));
  const corners = [
    [x + w - radius, y + radius, -90],
    [x + w - radius, y + d - radius, 0],
    [x + radius, y + d - radius, 90],
    [x + radius, y + radius, 180]
  ];
  const out = [];
  for (const [cx, cy, start] of corners) {
    const count2 = radius > 0 ? steps : 0;
    for (let step = 0; step <= count2; step++) {
      const angle = (start + (count2 ? 90 * step / count2 : 45)) * RADIANS;
      out.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
    }
  }
  return out;
}
function signedArea(points) {
  let area = 0;
  for (let index2 = 0; index2 < points.length; index2++) {
    const [ax, ay] = points[index2];
    const [bx, by] = points[(index2 + 1) % points.length];
    area += ax * by - bx * ay;
  }
  return area / 2;
}
var oriented = (points) => signedArea(points) < 0 ? [...points].reverse() : points;
function convexHull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper = [];
  for (let index2 = sorted.length - 1; index2 >= 0; index2--) {
    const point = sorted[index2];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
function runsOf(flags, want) {
  const count2 = flags.length;
  const runs = [];
  const start = flags.findIndex((flag, index2) => flag !== flags[(index2 + count2 - 1) % count2]);
  if (start < 0) return flags[0] === want ? [Array.from({ length: count2 + 1 }, (_, index2) => index2 % count2)] : [];
  let run = null;
  for (let step = 0; step < count2; step++) {
    const index2 = (start + step) % count2;
    if (flags[index2] === want) {
      if (!run) run = [index2];
      run.push((index2 + 1) % count2);
    } else if (run) {
      runs.push(run);
      run = null;
    }
  }
  if (run) runs.push(run);
  return runs;
}
function extrude(ring, z, height, projection, options = {}) {
  const convex = options.convex ?? true;
  const count2 = ring.length;
  const counter = signedArea(ring) > 0;
  const [vx, vy] = towardViewer(projection);
  const { sinA, cosA } = cameraOf(projection);
  const normals = ring.map(([ax, ay], index2) => {
    const [bx, by] = ring[(index2 + 1) % count2];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1;
    return counter ? [dy / length, -dx / length] : [-dy / length, dx / length];
  });
  const facing = normals.map(([nx, ny]) => nx * vx + ny * vy > 1e-9);
  const top = ring.map(([x, y]) => iso([x, y, z + height], projection));
  const bottom = ring.map(([x, y]) => iso([x, y, z], projection));
  const outline = [];
  const crease = [];
  for (const run of runsOf(facing, false)) outline.push(pathOf(run.map((index2) => top[index2])));
  for (const run of runsOf(facing, true)) {
    crease.push(pathOf(run.map((index2) => top[index2])));
    if (height > 0) outline.push(pathOf(run.map((index2) => bottom[index2])));
  }
  if (height > 0) {
    for (let index2 = 0; index2 < count2; index2++) {
      if (facing[(index2 + count2 - 1) % count2] !== facing[index2]) outline.push(pathOf([top[index2], bottom[index2]]));
    }
  }
  let fill;
  if (convex) {
    fill = pathOf(convexHull([...top, ...bottom]), true);
  } else {
    const parts = [pathOf(oriented(top), true), pathOf(oriented(bottom), true)];
    for (let index2 = 0; index2 < count2; index2++) {
      if (!facing[index2]) continue;
      const next = (index2 + 1) % count2;
      parts.push(pathOf(oriented([top[index2], top[next], bottom[next], bottom[index2]]), true));
    }
    fill = parts.join("");
  }
  const buckets = Array.from({ length: SHADES }, () => []);
  if (height > 0) {
    const [lx, ly] = [-sinA, cosA];
    for (let index2 = 0; index2 < count2; index2++) {
      if (!facing[index2]) continue;
      const [nx, ny] = normals[index2];
      const lit = (nx * lx + ny * ly + 1) / 2;
      const shade = Math.min(SHADES - 1, Math.max(0, Math.floor(lit * SHADES)));
      const next = (index2 + 1) % count2;
      buckets[shade].push(pathOf(oriented([top[index2], top[next], bottom[next], bottom[index2]]), true));
    }
  }
  let bevel;
  if (options.bevel && options.bevel > 0) {
    const by = options.bevel;
    const inset = ring.map(([x, y], index2) => {
      const [ax, ay] = normals[(index2 + count2 - 1) % count2];
      const [bx, by2] = normals[index2];
      const mx = ax + bx;
      const my = ay + by2;
      const length = Math.hypot(mx, my) || 1;
      return [x - mx / length * by, y - my / length * by];
    });
    const insetTop = inset.map(([x, y]) => iso([x, y, z + height], projection));
    bevel = runsOf(facing, true).map((run) => pathOf([top[run[0]], ...run.slice(1, -1).map((index2) => insetTop[index2]), top[run[run.length - 1]]])).join("");
  }
  return {
    fill,
    outline: outline.join(""),
    crease: crease.join(""),
    top: pathOf(oriented(top), true),
    shades: buckets.map((paths) => paths.join("")),
    bevel
  };
}
var ringOf = (plan, steps = 8) => roundedPlan(plan, steps);
function slabOf(plan, z, height, projection, steps = 8, bevel = 0) {
  return extrude(ringOf(plan, steps), z, height, projection, { convex: true, bevel });
}
function onTop(points, z, projection, closed = false) {
  return pathOf(
    points.map(([x, y]) => iso([x, y, z], projection)),
    closed
  );
}
var planOutline = (plan, z, projection, steps = 8) => onTop(ringOf(plan, steps), z, projection, true);
var lineOnTop = (from, to, z, projection) => onTop([from, to], z, projection);
function boxCorners({ x, y, w, d }, z0, z1) {
  const out = [];
  for (const px of [x, x + w]) for (const py of [y, y + d]) for (const z of [z0, z1]) out.push([px, py, z]);
  return out;
}
var thousandth = (value) => Math.round(value * 1e3) / 1e3;
function axesAt(at, z, projection) {
  const origin = iso([at[0], at[1], z], projection);
  const along = (point) => {
    const [px, py] = iso(point, projection);
    return [px - origin[0], py - origin[1]];
  };
  return { origin, x: along([at[0] + 1, at[1], z]), y: along([at[0], at[1] + 1, z]), z: along([at[0], at[1], z + 1]) };
}
var matrixOf = (u, v, origin) => `matrix(${thousandth(u[0])} ${thousandth(u[1])} ${thousandth(v[0])} ${thousandth(v[1])} ${thousandth(origin[0])} ${thousandth(origin[1])})`;
function topMatrix(at, z, projection, along = "x") {
  const { origin, x, y } = axesAt(at, z, projection);
  return along === "x" ? matrixOf(x, y, origin) : matrixOf([-y[0], -y[1]], x, origin);
}
function fitProjection(points, width, height, { pad = 24, headroom = 0, azimuth = AZIMUTH, elevation = ELEVATION } = {}) {
  const unit = { origin: [0, 0], scale: 1, azimuth, elevation };
  const flat = points.map((point) => iso(point, unit));
  const xs = flat.map(([x]) => x);
  const ys = flat.map(([, y]) => y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const up = Math.min(...ys);
  const down = Math.max(...ys);
  const scale = Math.min((width - pad * 2) / (right - left), (height - pad * 2 - headroom) / (down - up));
  return {
    origin: [width / 2 - (left + right) / 2 * scale, headroom + (height - headroom) / 2 - (up + down) / 2 * scale],
    scale,
    azimuth,
    elevation
  };
}
var escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
var attrs = (pairs) => Object.entries(pairs).filter(([, value]) => value !== void 0 && value !== false).map(([key, value]) => ` ${key}="${escape(String(value))}"`).join("");
function lineSvg(d, { tone = "lo", dotted = false, dashed = false, flow = false, className, free } = {}) {
  if (!d) return "";
  return `<path${attrs({
    class: className ? `iso-line ${className}` : "iso-line",
    "data-tone": tone,
    "data-free": free === true ? "" : free || void 0,
    "data-dotted": dotted ? "" : void 0,
    "data-dashed": dashed ? "" : void 0,
    "data-flow": flow ? "" : void 0,
    d
  })}/>`;
}

// src/draw.ts
var W = 560;
var H = 440;
var PAD = 12;
var STRIP = 18;
var SIDE = [0, 58, 70, 82];
var TALL = [0, 12, 20, 30];
var COL = 156;
var ROW = 132;
var HATCH = 3;
var HATCH_W = 0.6;
var ACTUAL = 1.6;
function sizesOf(parts) {
  const weight = (p) => p.outside ? 0 : p.kb ?? p.files ?? 0, most = Math.max(1, ...parts.map(weight));
  return new Map(parts.map((p) => {
    const h = weight(p);
    return [p.id, p.outside ? 1 : h >= most / 3 ? 3 : h >= most / 10 ? 2 : 1];
  }));
}
function boxesOf(parts) {
  const sizes = sizesOf(parts);
  const cols = ROLES.filter((r) => parts.some((p) => p.role === r)).flatMap((role) => {
    const all = parts.filter((p) => p.role === role), places = [...new Set(all.map((p) => p.where ?? ""))];
    const mine = places.flatMap((w) => all.filter((p) => (p.where ?? "") === w));
    const per = mine.length > 6 ? Math.ceil(mine.length / Math.ceil(mine.length / 5)) : mine.length;
    const out = [];
    for (let i = 0; i < mine.length; i += per) out.push({ parts: mine.slice(i, i + per) });
    return out;
  });
  return cols.flatMap((col, c) => col.parts.map((p, r) => {
    const size = sizes.get(p.id) ?? 1, s = SIDE[size], cx = (c - (cols.length - 1) / 2) * COL, cy = (r - (col.parts.length - 1) / 2) * ROW;
    return { ...p, size, plan: { x: cx - s / 2, y: cy - s / 2, w: s, d: s, r: 5 }, h: TALL[size], cx, cy };
  }));
}
function groupsOf(boxes) {
  const out = [];
  for (const b of boxes) {
    const g = out[out.length - 1];
    if (g && g.role === b.role && g.where === b.where && g.boxes[0].cx === b.cx) g.boxes.push(b);
    else out.push({ key: `${b.role}:${b.where ?? ""}:${b.cx}`, role: b.role, where: b.where, plan: b.plan, boxes: [b] });
  }
  return out.map(({ boxes: bs, ...g }) => {
    const x0 = Math.min(...bs.map((b) => b.plan.x)) - PAD, x1 = Math.max(...bs.map((b) => b.plan.x + b.plan.w)) + PAD + STRIP;
    const y0 = Math.min(...bs.map((b) => b.plan.y)) - PAD, y1 = Math.max(...bs.map((b) => b.plan.y + b.plan.d)) + PAD;
    return { ...g, plan: { x: x0, y: y0, w: x1 - x0, d: y1 - y0, r: 10 } };
  });
}
function wireOf(a, b, n) {
  const off = (n % 5 - 2) * 4, ya = a.cy + ROW / 2 + off, yb = b.cy + ROW / 2 + off, xl = a.cx + Math.sign(b.cx - a.cx || 1) * (COL / 2) + off;
  const ax = a.cx + off, bx = b.cx - off;
  return [[ax, a.cy + a.plan.d / 2, 0], [ax, ya, 0], [xl, ya, 0], [xl, yb, 0], [bx, yb, 0], [bx, b.cy + b.plan.d / 2, 0]];
}
function rounded(pts, r) {
  if (pts.length < 3) return pathOf(pts);
  const f = (n) => Math.round(n * 10) / 10;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(x - px, y - py) || 1, l2 = Math.hypot(nx - x, ny - y) || 1, c1 = Math.min(r, l1 / 2), c2 = Math.min(r, l2 / 2);
    d += `L${f(x - (x - px) / l1 * c1)} ${f(y - (y - py) / l1 * c1)}Q${f(x)} ${f(y)} ${f(x + (nx - x) / l2 * c2)} ${f(y + (ny - y) / l2 * c2)}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return `${d}L${f(lx)} ${f(ly)}`;
}
function gridOf(boxes, P, pad) {
  if (!boxes.length) return "";
  const xs = boxes.map((b) => b.cx), ys = boxes.map((b) => b.cy), step = 40;
  const x0 = Math.floor((Math.min(...xs) - pad) / step) * step, x1 = Math.max(...xs) + pad, y0 = Math.floor((Math.min(...ys) - pad) / step) * step, y1 = Math.max(...ys) + pad;
  let d = "";
  for (let x = x0; x <= x1; x += step) d += lineOnTop([x, y0], [x, y1], 0, P);
  for (let y = y0; y <= y1; y += step) d += lineOnTop([x0, y], [x1, y], 0, P);
  return d;
}
var esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function layoutOf(map) {
  const boxes = boxesOf(map.parts);
  const P = fitProjection(boxes.length ? boxes.flatMap((b2) => [...boxCorners(b2.plan, 0, b2.h), [b2.cx, b2.cy + ROW / 2 + 10, 0]]) : [[0, 0, 0]], W, H, { pad: 30, azimuth: 40 });
  const a = iso([0, 0, 0], P), b = iso([40, 0, 0], P);
  return { boxes, byId: new Map(boxes.map((x) => [x.id, x])), P, at: (p) => iso(p, P), unit: Math.hypot(b[0] - a[0], b[1] - a[1]) / 40 || 1 };
}
function floorSvg(L, reach) {
  const groups = groupsOf(L.boxes), out = [];
  out.push(lineSvg(gridOf(L.boxes, L.P, reach), { tone: "faint", className: "arch-grid" }));
  const step = HATCH / ACTUAL, wide = HATCH_W / ACTUAL;
  out.push(`<defs>${ROLES.map((r) => `<pattern id="arch-hatch-${r}" data-role="${r}" patternUnits="userSpaceOnUse" width="${step}" height="${step}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${step}" class="arch-hatch-line" stroke-width="${wide}"/></pattern>`).join("")}</defs>`);
  for (const g of groups) {
    const role = ROLE_NAME[g.role].toUpperCase(), where = g.where?.toUpperCase();
    const one = !where || (role.length + where.length + 5) * 5.4 * 0.66 <= g.plan.d - 14;
    const name = `${esc(role)}${where ? one ? `<tspan class="is-where">  \xB7  ${esc(where)}</tspan>` : `<tspan class="is-where" x="0" dy="6.2" font-size="4.6">${esc(where)}</tspan>` : ""}`;
    out.push(`<g data-role="${g.role}"><path class="arch-group" d="${planOutline(g.plan, 0, L.P, 6)}"/><text class="arch-group-name" transform="${topMatrix([g.plan.x + g.plan.w - (one ? 5 : 10), g.plan.y + g.plan.d - 7], 0, L.P, "y")}" font-size="5.4">${name}</text></g>`);
  }
  return out.join("");
}
function partsSvg(L, map) {
  const out = [];
  map.links.forEach((l, i) => {
    const a = L.byId.get(l.from), b = L.byId.get(l.to);
    if (!a || !b) return;
    const d = rounded(wireOf(a, b, i).map((p) => L.at(p)), 5);
    const lines2 = [
      lineSvg(d, { tone: "mid", className: "arch-rest" }),
      lineSvg(d, { tone: "mid", dotted: true, className: "arch-rest is-used" }),
      lineSvg(d, { tone: "lit", className: "arch-lit" }),
      lineSvg(d, { tone: "lit", dotted: true, className: "arch-lit is-used" })
    ].join("");
    out.push(`<g class="arch-link" data-link="${i}"><path class="arch-hit" data-link="${i}" d="${d}"/>${lines2}</g>`);
  });
  const order = [...L.boxes].sort((a, b) => depthOf([a.cx, a.cy, 0], L.P) - depthOf([b.cx, b.cy, 0], L.P));
  for (const b of order) {
    const paths = slabOf(b.plan, 0, b.h, L.P, 4);
    const hatch = paths.shades.map((d, i) => d && i < 2 ? `<path class="arch-hatch" d="${d}"/>` : "").join("");
    const crease = paths.crease ? `<path class="iso-line iso-crease" data-tone="mid" d="${paths.crease}"/>` : "";
    const lit = lineSvg(paths.outline, { tone: "lit", className: "arch-lit" });
    out.push(`<g data-role="${b.role}" data-part="${esc(b.id)}" class="arch-part"><g class="iso-solid"><path class="iso-fill" d="${paths.fill}"/>${hatch}${crease}<path class="iso-line iso-edge" data-tone="mid" d="${paths.outline}"/>${lit}</g></g>`);
  }
  return out.join("");
}

// src/view.ts
var LEAST = ACTUAL * 0.5;
var MOST = ACTUAL * 4;
var ROOMY = ACTUAL * 1.5;
var OMEGA = 13;
var BAND = 0.55;
var OVER = Math.log(1.2);
var GLIDE = 0.325;
var COAST_IN = 0.12;
var COAST_OUT = 0.06;
var clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
var band = (x, d) => Math.sign(x) * (1 - 1 / (Math.abs(x) * BAND / d + 1)) * d;
var unband = (s, d) => Math.sign(s) * (d / BAND) * (1 / (1 - Math.min(Math.abs(s), d * 0.999) / d) - 1);
var resist = (l, lo, hi) => l > hi ? hi + OVER * (1 - Math.exp(-(l - hi) / OVER)) : l < lo ? lo - OVER * (1 - Math.exp(-(lo - l) / OVER)) : l;
var unresist = (l, lo, hi) => {
  const cap = OVER * 0.999;
  if (l > hi) return hi - OVER * Math.log(1 - Math.min(l - hi, cap) / OVER);
  if (l < lo) return lo + OVER * Math.log(1 - Math.min(lo - l, cap) / OVER);
  return l;
};
var past = (x, [lo, hi]) => x < lo ? x - lo : x > hi ? x - hi : 0;
var stepAxis = (x, step, r, d) => {
  const over = past(x, r);
  if (over && Math.sign(step) !== Math.sign(over)) return x + step;
  const from = over ? (over > 0 ? r[1] : r[0]) + unband(over, d) : x, next = from + step, o = past(next, r);
  return o ? next - o + band(o, d) : next;
};
var stepZoom = (l, k, lo, hi) => {
  const over = l > hi ? l - hi : l < lo ? l - lo : 0;
  if (over && Math.sign(k) !== Math.sign(over)) return l + k;
  return resist(unresist(l, lo, hi) + k, lo, hi);
};
function createView(stage2, svg2, tags2, onMove, trackpad) {
  const v = { cx: W / 2, cy: H / 2, s: ACTUAL };
  let bounds = { x: 0, y: 0, w: W, h: H };
  const box = { w: 0, h: 0 };
  let auto = true, dragged = false;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const show = () => {
    const x = v.cx - box.w / 2 / v.s, y = v.cy - box.h / 2 / v.s;
    if (box.w && box.h) svg2.setAttribute("viewBox", `${x} ${y} ${box.w / v.s} ${box.h / v.s}`);
    svg2.setAttribute("width", String(box.w));
    svg2.setAttribute("height", String(box.h));
    tags2.style.setProperty("--vx", String(x));
    tags2.style.setProperty("--vy", String(y));
    tags2.style.setProperty("--s", String(v.s));
    onMove?.();
  };
  const span = (lo, whole, shown) => shown >= whole ? [lo + whole / 2, lo + whole / 2] : [lo + shown / 2, lo + whole - shown / 2];
  const lims = () => ({ x: span(bounds.x, bounds.w, box.w / v.s), y: span(bounds.y, bounds.h, box.h / v.s) });
  const page = () => ({ x: box.w / v.s, y: box.h / v.s });
  const fitOf = () => {
    const a = box.w / bounds.w, b = box.h / bounds.h, least = a > 0 && b > 0 ? (a ** -12 + b ** -12) ** (-1 / 12) : 1;
    return Math.max(LEAST, Math.min(ROOMY, least * 0.85));
  };
  const zl = () => [Math.log(fitOf()), Math.log(MOST)];
  const keep = (x, r, was) => {
    const o = past(x, r);
    if (!o) return x;
    return x - o + (Math.sign(o) === Math.sign(was) ? Math.sign(o) * Math.min(Math.abs(o), Math.abs(was)) : 0);
  };
  let anchor = { x: 0, y: 0 };
  const setZoom = (s) => {
    const r0 = lims(), wasX = past(v.cx, r0.x) * v.s, wasY = past(v.cy, r0.y) * v.s;
    const ox = anchor.x - box.w / 2, oy = anchor.y - box.h / 2;
    v.cx += ox / v.s - ox / s;
    v.cy += oy / v.s - oy / s;
    v.s = s;
    const r = lims();
    v.cx = keep(v.cx, r.x, wasX / s);
    v.cy = keep(v.cy, r.y, wasY / s);
  };
  let ax = null, ay = null, zm = null, frame = 0, fitFrame = 0;
  const run = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };
  const stopAll = () => {
    ax = ay = zm = null;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(fitFrame);
    frame = fitFrame = 0;
  };
  const springAxis = (to, p0, v0, d, t0 = performance.now()) => {
    if (reduce.matches) return null;
    const most = d * 0.25 * OMEGA * Math.E;
    return { kind: "spring", to, p0, v0: clamp(v0, -most, most), t0 };
  };
  const sprung = (a, now) => {
    const t = (now - a.t0) / 1e3, e = Math.exp(-OMEGA * t), k = a.v0 + OMEGA * a.p0;
    return [(a.p0 + k * t) * e, (a.v0 - OMEGA * k * t) * e];
  };
  const axisFrame = (a, key2, r, d, now) => {
    const t = (now - a.t0) / 1e3;
    if (a.kind === "glide") {
      const e = Math.exp(-t / GLIDE), pos = a.p0 + a.v0 * GLIDE * (1 - e), vel2 = a.v0 * e, o = past(pos, r);
      v[key2] = pos;
      if (o) return springAxis(o > 0 ? r[1] : r[0], o, vel2, d) ?? (v[key2] = pos - o, null);
      return Math.abs(vel2) * v.s < 8 ? null : a;
    }
    const [p, vel] = sprung(a, now);
    if (t > 0.05 && Math.abs(p) * v.s < 0.1 && Math.abs(vel) * v.s < 2) {
      v[key2] = a.to;
      return null;
    }
    v[key2] = a.to + p;
    return a;
  };
  const zoomFrame = (z, now) => {
    const t = (now - z.t0) / 1e3, [lo, hi] = zl();
    if (z.kind === "coast") {
      const e = Math.exp(-t / z.tau), raw = z.l0 + z.v0 * z.tau * (1 - e), vel2 = z.v0 * e, shown = resist(raw, lo, hi);
      setZoom(Math.exp(shown));
      if (z.v0 > 0 && raw >= hi || z.v0 < 0 && raw <= lo) return springZoom(vel2);
      return Math.abs(vel2) < 0.05 ? springZoom(0) : z;
    }
    const [p, vel] = sprung(z, now);
    if (t > 0.05 && Math.abs(p) < 5e-4 && Math.abs(vel) < 0.01) {
      setZoom(Math.exp(z.to));
      return null;
    }
    setZoom(Math.exp(z.to + p));
    return z;
  };
  const tick = (now) => {
    frame = 0;
    if (zm) {
      zm = zoomFrame(zm, now);
      if (!zm) rest();
    }
    const r = lims(), d = page();
    if (ax) ax = axisFrame(ax, "cx", r.x, d.x, now);
    if (ay) ay = axisFrame(ay, "cy", r.y, d.y, now);
    show();
    if (ax || ay || zm) run();
  };
  const rest = (vx = 0, vy = 0) => {
    const r = lims(), d = page(), ox = past(v.cx, r.x), oy = past(v.cy, r.y);
    if (ox && ax?.kind !== "spring") {
      ax = springAxis(ox > 0 ? r.x[1] : r.x[0], ox, vx, d.x);
      if (!ax) v.cx -= ox;
    }
    if (oy && ay?.kind !== "spring") {
      ay = springAxis(oy > 0 ? r.y[1] : r.y[0], oy, vy, d.y);
      if (!ay) v.cy -= oy;
    }
    if (ax || ay) run();
    else show();
  };
  const springZoom = (v0) => {
    const [lo, hi] = zl(), l = Math.log(v.s), to = clamp(l, lo, hi);
    const outward = l >= hi && v0 > 0 || l <= lo && v0 < 0;
    if (to === l && !outward) return null;
    if (reduce.matches) {
      setZoom(Math.exp(to));
      return null;
    }
    const most = OVER * OMEGA * Math.E;
    return { kind: "spring", to, p0: l - to, v0: clamp(v0, -most, most), t0: performance.now() };
  };
  const settleZoom = () => {
    zm = springZoom(0);
    if (zm) run();
    else rest();
  };
  const flung = (trail, now) => {
    const end = trail[trail.length - 1];
    if (!end || now - end.t >= 60) return { x: 0, y: 0 };
    const from = trail.find((p) => end.t - p.t <= 80) ?? end, dt = (end.t - from.t) / 1e3;
    return dt > 0 ? { x: (end.x - from.x) / dt, y: (end.y - from.y) / dt } : { x: 0, y: 0 };
  };
  let restTimer = 0, zoomTimer = 0, pinchTimer = 0;
  let fingers = null, liftedAt = 0;
  const wp = { t: 0, lifted: false, trail: [] };
  const wall = { x: false, y: false };
  const dir = { x: 0, y: 0 };
  const steady = (dx, dy) => {
    const m = Math.hypot(dx, dy);
    if (!m) return [0, 0];
    if (dir.x * dx + dir.y * dy <= 0) dir.x = dir.y = 0;
    dir.x = dir.x * 0.97 + dx * m;
    dir.y = dir.y * 0.97 + dy * m;
    if (m >= 7) return [dx, dy];
    const len = Math.hypot(dir.x, dir.y), along = Math.max(0, (dx * dir.x + dy * dir.y) / len);
    return [dir.x / len * along, dir.y / len * along];
  };
  const PACE_MS = 25;
  const pace = { x: 0, y: 0, rate: null, last: 0, lastFrame: 0, frame: 0 };
  const paceStop = () => {
    cancelAnimationFrame(pace.frame);
    Object.assign(pace, { x: 0, y: 0, rate: null, last: 0, lastFrame: 0, frame: 0 });
  };
  const paceFrame = (t) => {
    pace.frame = 0;
    const dt = pace.lastFrame ? Math.min(34, t - pace.lastFrame) : 8.3;
    pace.lastFrame = t;
    const left = Math.hypot(pace.x, pace.y);
    if (left < 1e-6 || pace.rate === null) {
      pace.x = pace.y = 0;
      pace.lastFrame = 0;
      if (wp.lifted) {
        wp.lifted = false;
        rest();
      }
      return;
    }
    const want = pace.rate * dt, move2 = Math.min(left, want + Math.max(0, left - want * 1.5) * 0.15);
    const mx = pace.x / left * move2, my = pace.y / left * move2;
    pace.x -= mx;
    pace.y -= my;
    applyPan(mx, my, t);
    pace.frame = requestAnimationFrame(paceFrame);
  };
  const paceStep = (dx, dy, now) => {
    if (!pace.last || now - pace.last > 150) pace.rate = null;
    const gap = pace.last && now - pace.last < 60 ? clamp(now - pace.last, 4, 34) : 8.3;
    pace.last = now;
    const speed = Math.hypot(dx, dy) / gap;
    pace.rate = pace.rate === null ? speed : pace.rate + (speed - pace.rate) * (1 - Math.exp(-gap / PACE_MS));
    pace.x += dx;
    pace.y += dy;
    if (!pace.frame) pace.frame = requestAnimationFrame(paceFrame);
  };
  const panAxis = (key2, k, step, r, d, speed, now) => {
    if (!step || wall[k]) return;
    const put = (to) => {
      if (k === "x") ax = to;
      else ay = to;
    };
    if (fingers !== "up" && fingers !== "glide") {
      put(null);
      v[key2] = stepAxis(v[key2], step, r, d);
      return;
    }
    const o = past(v[key2] + (past(v[key2], r) ? 0 : step), r);
    if (!o) {
      put(null);
      v[key2] += step;
      return;
    }
    const edge = o > 0 ? r[1] : r[0], from = past(v[key2], r);
    wall[k] = true;
    const spring = springAxis(edge, from, from || Math.sign(speed) !== Math.sign(o) ? 0 : speed * BAND, d, now);
    v[key2] = edge + (spring ? from : 0);
    put(spring);
  };
  const applyPan = (dx, dy, now) => {
    const r = lims(), d = page(), speed = flung(wp.trail, now);
    panAxis("cx", "x", dx, r.x, d.x, speed.x, now);
    panAxis("cy", "y", dy, r.y, d.y, speed.y, now);
    wp.trail.push({ t: now, x: v.cx, y: v.cy });
    while (wp.trail.length > 2 && now - wp.trail[0].t > 100) wp.trail.shift();
    show();
    if (ax || ay) run();
  };
  const letGo = () => {
    const now = performance.now(), r = lims(), d = page(), speed = flung(wp.trail, now);
    const go = (key2, k, rr, dd, vel) => {
      const o = past(v[key2], rr);
      if (!o || wall[k]) return k === "x" ? ax : ay;
      wall[k] = true;
      const spring = springAxis(o > 0 ? rr[1] : rr[0], o, vel, dd, now);
      if (!spring) v[key2] -= o;
      return spring;
    };
    ax = go("cx", "x", r.x, d.x, speed.x);
    ay = go("cy", "y", r.y, d.y, speed.y);
    if (ax || ay) run();
    else show();
  };
  const touch = () => {
    if (fingers === "glide") paceStop();
    fingers = "down";
    wall.x = wall.y = false;
    ax = ay = null;
    wp.trail = [];
  };
  const scrollPhase = (moment) => {
    clearTimeout(restTimer);
    if (moment === "touch") touch();
    else if (moment === "lift" || moment === "glide") {
      fingers = moment === "lift" ? "up" : "glide";
      liftedAt = performance.now();
      letGo();
    } else if (moment === "glide-end") {
      if (ax || ay) paceStop();
      fingers = "up";
      liftedAt = performance.now();
      wall.x = wall.y = false;
      rest();
    }
  };
  const panWheel = (dx, dy, now) => {
    if (now - wp.t > 150) dir.x = dir.y = 0;
    if (fingers === "up" && now - liftedAt > 60) touch();
    if (zm?.kind === "coast") settleZoom();
    clearTimeout(restTimer);
    wp.lifted = false;
    wp.t = now;
    paceStep(dx, dy, now);
    restTimer = window.setTimeout(() => {
      if (pace.frame) wp.lifted = true;
      else rest();
    }, fingers === null ? 150 : 4e3);
  };
  const zg = { on: false, endedAt: 0, samples: [] };
  const pinchSpeed = () => {
    const end = zg.samples[zg.samples.length - 1].t, pts = zg.samples.filter((p) => end - p.t <= 60);
    if (pts.length < 2) return 0;
    const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length, ml = pts.reduce((a, p) => a + p.l, 0) / pts.length;
    let num2 = 0, den = 0;
    for (const p of pts) {
      num2 += (p.t - mt) * (p.l - ml);
      den += (p.t - mt) ** 2;
    }
    return den ? num2 / den * 1e3 : 0;
  };
  const pinchEnd = () => {
    clearTimeout(pinchTimer);
    if (!zg.on) return;
    zg.on = false;
    const now = performance.now(), last = zg.samples[zg.samples.length - 1];
    zg.endedAt = now;
    const speed = last && now - last.t < 30 ? pinchSpeed() : 0;
    const [lo, hi] = zl(), l = Math.log(v.s), over = l > hi ? l - hi : l < lo ? lo - l : 0;
    if (last && !over && Math.abs(speed) >= 0.8 && !reduce.matches) {
      const tau = (speed > 0 ? COAST_IN : COAST_OUT) * Math.min(1, 4 / Math.abs(speed));
      zm = { kind: "coast", l0: last.l, v0: speed, tau, t0: Math.max(last.t, now - 10) };
    } else {
      zm = springZoom(speed * (1 - Math.min(1, over / OVER)));
    }
    if (zm) run();
    else rest();
  };
  const offTrackpad = trackpad?.((moment) => {
    if (moment === "pinch-end") pinchEnd();
    else scrollPhase(moment);
  });
  const zoomWheel = (k, x, y, pinch, now) => {
    auto = false;
    paceStop();
    zm = ax = ay = null;
    clearTimeout(restTimer);
    clearTimeout(zoomTimer);
    clearTimeout(pinchTimer);
    anchor = { x, y };
    const [lo, hi] = zl(), l = stepZoom(Math.log(v.s), k, lo, hi);
    setZoom(Math.exp(l));
    show();
    if (!pinch) {
      zg.on = false;
      zoomTimer = window.setTimeout(settleZoom, 150);
      return;
    }
    const last = zg.samples[zg.samples.length - 1], late = !zg.on && now - zg.endedAt < 30;
    if (!zg.on && !late || last && now - last.t > 200) zg.samples = [];
    zg.on = true;
    zg.samples.push({ t: now, l: unresist(l, lo, hi) });
    if (zg.samples.length > 16) zg.samples.shift();
    if (late) {
      pinchEnd();
      return;
    }
    pinchTimer = window.setTimeout(pinchEnd, offTrackpad ? 4e3 : 150);
  };
  const wheel = (e) => {
    if (e.target.closest("[data-still]") && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    cancelAnimationFrame(fitFrame);
    const now = performance.now(), unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.h : 1;
    if (e.ctrlKey || e.metaKey) {
      const r = stage2.getBoundingClientRect(), pinch = e.ctrlKey && !e.metaKey;
      zoomWheel(-e.deltaY * unit * (pinch ? 0.012 : 25e-4), e.clientX - r.left, e.clientY - r.top, pinch, now);
    } else {
      const [dx, dy] = steady(e.deltaX * unit, e.deltaY * unit);
      panWheel(dx / v.s, dy / v.s, now);
    }
  };
  const launch = (vx, vy) => {
    const most = 6e3 / v.s, r = lims(), d = page(), t0 = performance.now();
    const go = (x, vel, rr, dd) => {
      vel = clamp(vel, -most, most);
      const o = past(x, rr);
      if (o) return springAxis(o > 0 ? rr[1] : rr[0], o, vel, dd);
      return !reduce.matches && Math.abs(vel) * v.s > 60 ? { kind: "glide", p0: x, v0: vel, t0 } : null;
    };
    ax = go(v.cx, vx, r.x, d.x);
    ay = go(v.cy, vy, r.y, d.y);
    if (!ax && past(v.cx, r.x)) v.cx -= past(v.cx, r.x);
    if (!ay && past(v.cy, r.y)) v.cy -= past(v.cy, r.y);
    if (ax || ay) run();
    else show();
  };
  let drag = null;
  const down = (e) => {
    if (e.button !== 0 || e.target.closest("[data-still]")) return;
    stopAll();
    paceStop();
    clearTimeout(restTimer);
    clearTimeout(pinchTimer);
    zg.on = false;
    wall.x = wall.y = false;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, trail: [] };
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      stage2.setPointerCapture(e.pointerId);
      stage2.classList.add("is-dragging");
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    const r = lims(), d = page(), now = performance.now();
    v.cx = stepAxis(v.cx, -dx / v.s, r.x, d.x);
    v.cy = stepAxis(v.cy, -dy / v.s, r.y, d.y);
    drag.trail.push({ t: now, x: v.cx, y: v.cy });
    while (drag.trail.length > 2 && now - drag.trail[0].t > 100) drag.trail.shift();
    show();
  };
  const up = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { moved, trail } = drag;
    drag = null;
    if (!moved) return;
    dragged = true;
    stage2.classList.remove("is-dragging");
    const speed = flung(trail, performance.now());
    launch(speed.x, speed.y);
  };
  const fit = (animate) => {
    auto = true;
    stopAll();
    const goal = { s: fitOf(), cx: bounds.x + bounds.w / 2, cy: bounds.y + bounds.h / 2 };
    if (!animate || reduce.matches) {
      Object.assign(v, goal);
      show();
      return;
    }
    const from = { ...v }, t0 = performance.now();
    const step = (now) => {
      const u = Math.min(1, (now - t0) / 320), e = 1 - (1 - u) ** 3;
      Object.assign(v, {
        s: Math.exp(Math.log(from.s) + (Math.log(goal.s) - Math.log(from.s)) * e),
        cx: from.cx + (goal.cx - from.cx) * e,
        cy: from.cy + (goal.cy - from.cy) * e
      });
      show();
      fitFrame = u < 1 ? requestAnimationFrame(step) : 0;
    };
    fitFrame = requestAnimationFrame(step);
  };
  const zoomKey = (factor) => {
    auto = false;
    stopAll();
    anchor = { x: box.w / 2, y: box.h / 2 };
    const [lo, hi] = zl(), l = Math.log(v.s), to = clamp(l + Math.log(factor), lo, hi);
    if (to === l) return;
    if (reduce.matches) {
      setZoom(Math.exp(to));
      rest();
      return;
    }
    zm = { kind: "spring", to, p0: l - to, v0: 0, t0: performance.now() };
    run();
  };
  const dbl = (e) => {
    if (e.target.closest(".arch-part, .arch-hit, [data-still]")) return;
    fit(true);
  };
  const key = (e) => {
    if (e.target.closest("input, textarea, button, [contenteditable]")) return;
    if (e.key === "=" || e.key === "+") zoomKey(1.4);
    else if (e.key === "-") zoomKey(1 / 1.4);
    else if (e.key === "0") fit(true);
  };
  const ro = new ResizeObserver((entries) => {
    const size = entries?.[0]?.contentRect;
    box.w = size ? size.width : stage2.clientWidth;
    box.h = size ? size.height : stage2.clientHeight;
    if (auto) v.s = fitOf();
    else v.s = clamp(v.s, fitOf(), MOST);
    const r = lims();
    v.cx = clamp(v.cx, r.x[0], r.x[1]);
    v.cy = clamp(v.cy, r.y[0], r.y[1]);
    show();
  });
  ro.observe(stage2);
  stage2.addEventListener("wheel", wheel, { passive: false });
  stage2.addEventListener("pointerdown", down);
  stage2.addEventListener("pointermove", move);
  stage2.addEventListener("pointerup", up);
  stage2.addEventListener("pointercancel", up);
  stage2.addEventListener("dblclick", dbl);
  window.addEventListener("keydown", key);
  return {
    fit,
    bound(b) {
      if (b.w > 0 && b.h > 0) bounds = b;
    },
    wasDrag: () => {
      const d = dragged;
      dragged = false;
      return d;
    },
    destroy() {
      stopAll();
      paceStop();
      offTrackpad?.();
      clearTimeout(restTimer);
      clearTimeout(zoomTimer);
      clearTimeout(pinchTimer);
      ro.disconnect();
      stage2.removeEventListener("wheel", wheel);
      stage2.removeEventListener("pointerdown", down);
      stage2.removeEventListener("pointermove", move);
      stage2.removeEventListener("pointerup", up);
      stage2.removeEventListener("pointercancel", up);
      stage2.removeEventListener("dblclick", dbl);
      window.removeEventListener("keydown", key);
    }
  };
}

// src/page.ts
var HARNESS_NAME = { "claude-code": "Claude Code", codex: "Codex", cursor: "Cursor" };
var FILTER_NAME = (f) => f === "all" ? "All agents" : HARNESS_NAME[f];
var HARNESSES = ["claude-code", "codex", "cursor"];
var lobby = window.lobby;
var keyOf = (project) => {
  let h = 2166136261;
  for (let i = 0; i < project.length; i++) h = Math.imul(h ^ project.charCodeAt(i), 16777619);
  return `map:${(h >>> 0).toString(16)}`;
};
var uiOf = (raw) => {
  const o = raw && typeof raw === "object" ? raw : {};
  return {
    filter: o.filter === "all" || HARNESSES.includes(o.filter) ? o.filter : "all",
    selected: typeof o.selected === "string" ? o.selected : null,
    collapsed: o.collapsed === true,
    brief: o.brief === true
  };
};
var indexOf = (raw) => Array.isArray(raw) ? raw.filter((x) => !!x && typeof x === "object" && typeof x.project === "string" && typeof x.at === "number") : [];
var $ = (sel) => document.querySelector(sel);
var app = $(".app");
var list2 = $(".list");
var seg = $(".filter");
var find = $(".find");
var search = find.querySelector("input");
find.prepend(icon("search", 14));
search.addEventListener("input", () => drawList());
search.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && search.value) {
    e.stopPropagation();
    search.value = "";
    drawList();
  }
});
var stage = $(".stage");
var svg = $(".arch-svg");
var floor = $(".floor");
var partsG = $(".parts");
var tags = $(".tags");
var card = $(".card");
var empty = $(".empty");
var head = $(".head");
var acts = $(".acts");
var hint = $(".hint");
$(".fold").append(icon("panel"));
$(".unfold").append(icon("panel"));
var ui = { filter: "all", selected: null, collapsed: false, brief: false };
var projects = [];
var index = [];
var saved = /* @__PURE__ */ new Map();
var building = null;
var problem = /* @__PURE__ */ new Map();
var layout = null;
var shownFor = null;
var hover = null;
var hoverLink = null;
var picked = null;
var view = createView(stage, svg, tags, void 0, typeof lobby.onTrackpad === "function" ? (cb) => lobby.onTrackpad(cb) : void 0);
var saveUi = () => void lobby.state.set("ui", { ...ui }).catch(() => void 0);
var current = () => projects.find((p) => p.id === ui.selected) ?? null;
var folderOf = (p) => (p.places.find((x) => !x.worktree) ?? p.places[0])?.folder ?? p.id;
var shortPath = (f) => f.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");
var ago = (at) => {
  const m = Math.max(0, Math.round((Date.now() - at) / 6e4));
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
async function mapFor(p) {
  if (saved.has(p.id)) return saved.get(p.id) ?? null;
  const got = savedOf(await lobby.state.get(keyOf(p.id)).catch(() => void 0));
  const s = got && got.project === p.id ? got : null;
  saved.set(p.id, s);
  return s;
}
var filterOpen = false;
function drawFilter() {
  const present = HARNESSES.filter((h) => projects.some((p) => p.harnesses.includes(h)));
  seg.replaceChildren();
  seg.hidden = present.length === 0;
  const b = el("button", `c-selector outline full${filterOpen ? " on" : ""}`);
  b.type = "button";
  b.setAttribute("aria-haspopup", "menu");
  b.setAttribute("aria-expanded", String(filterOpen));
  b.setAttribute("aria-label", "Agent");
  const chev = icon("chevron", 14);
  chev.classList.add("chev");
  b.append(el("span", "", FILTER_NAME(ui.filter)), chev);
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    filterOpen = !filterOpen;
    drawFilter();
    if (filterOpen) seg.querySelector(".mi.on")?.focus();
  });
  seg.append(b);
  if (!filterOpen) return;
  const menu = el("div", "c-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Agent");
  for (const f of ["all", ...present]) {
    const on = f === ui.filter, mi = el("button", `mi${on ? " on" : ""}`);
    mi.type = "button";
    mi.setAttribute("role", "menuitemradio");
    mi.setAttribute("aria-checked", String(on));
    mi.append(on ? icon("tick", 14) : el("span", "tick-space"), el("span", "", FILTER_NAME(f)));
    mi.addEventListener("click", () => {
      ui.filter = f;
      saveUi();
      closeFilter();
      drawList();
    });
    menu.append(mi);
  }
  menu.addEventListener("click", (e) => e.stopPropagation());
  menu.addEventListener("keydown", (e) => {
    const all = [...menu.querySelectorAll(".mi")], at = all.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === void 0) return;
    e.preventDefault();
    all[(to + all.length) % all.length]?.focus();
  });
  seg.append(menu);
}
function closeFilter() {
  if (!filterOpen) return;
  filterOpen = false;
  drawFilter();
  seg.querySelector(".c-selector")?.focus();
}
document.addEventListener("click", () => closeFilter());
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeFilter();
});
function drawList() {
  const q = search.value.trim().toLowerCase();
  const byAgent = projects.filter((p) => ui.filter === "all" || p.harnesses.includes(ui.filter));
  const shown = q ? byAgent.filter((p) => p.name.toLowerCase().includes(q)) : byAgent;
  find.hidden = projects.length === 0;
  list2.replaceChildren();
  if (!shown.length) {
    list2.append(el("p", "none", q && byAgent.length ? `No projects match \u201C${search.value.trim()}\u201D.` : projects.length ? `No projects ${HARNESS_NAME[ui.filter]} worked in.` : "No projects yet."));
  }
  for (const p of shown) {
    const row = el("button", `c-row${p.id === ui.selected ? " on" : ""}`);
    row.type = "button";
    row.title = folderOf(p);
    row.append(el("span", "grow", p.name));
    if (building?.project === p.id) row.append(spinner());
    else {
      const kept = index.find((x) => x.project === p.id);
      if (kept) row.append(el("span", "trail", `${kept.parts} parts`));
    }
    row.addEventListener("click", () => select(p.id));
    list2.append(row);
  }
}
async function select(id) {
  if (ui.selected === id) return;
  ui.selected = id;
  picked = null;
  saveUi();
  drawList();
  await drawMain();
}
function fold(collapsed) {
  ui.collapsed = collapsed;
  app.classList.toggle("is-folded", collapsed);
  saveUi();
}
$(".fold").addEventListener("click", () => fold(true));
$(".unfold").addEventListener("click", () => fold(false));
function button(text, cls, onClick) {
  const b = el("button", `c-btn ${cls}`, text);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}
function showEmpty(parts) {
  empty.replaceChildren(...parts.map((x) => typeof x === "string" ? el("p", "", x) : x));
  empty.hidden = false;
}
async function drawMain() {
  const p = current();
  head.replaceChildren();
  acts.replaceChildren();
  empty.hidden = true;
  if (!p) {
    clearMap();
    showEmpty(projects.length ? [el("h2", "", "Pick a project"), "Its map shows here."] : await noProjects());
    return;
  }
  const title = el("div", "title"), about = el("div", "about");
  const chev = el("button", "c-ibtn chev");
  chev.type = "button";
  chev.setAttribute("aria-expanded", String(!ui.brief));
  chev.setAttribute("aria-label", ui.brief ? "Show details" : "Hide details");
  chev.append(icon("chevron", 14));
  chev.addEventListener("click", () => {
    ui.brief = !ui.brief;
    saveUi();
    head.classList.toggle("is-brief", ui.brief);
    chev.setAttribute("aria-expanded", String(!ui.brief));
    chev.setAttribute("aria-label", ui.brief ? "Show details" : "Hide details");
  });
  title.append(el("b", "", p.name), chev);
  const where = el("div", "where");
  where.title = folderOf(p);
  where.append(icon("folder", 14), el("span", "", shortPath(folderOf(p))));
  about.append(where);
  head.classList.toggle("is-brief", ui.brief);
  head.append(title, about);
  const s = await mapFor(p);
  if (current() !== p) return;
  const trouble = problem.get(p.id);
  if (building?.project === p.id) {
    clearMap(s);
    const row = el("div", "reading");
    row.append(spinner(), el("span", "tick", readingText(p)));
    showEmpty([row, "A big project takes a few minutes.", button("Cancel", "", cancel)]);
    return;
  }
  if (!s) {
    clearMap();
    const parts = [el("h2", "", "No map yet"), lines("Build it now? It uses your default agent and only reads the project.", "Works best with Claude Opus at medium effort.")];
    if (trouble) parts.push(el("p", "trouble", trouble.text));
    parts.push(trouble?.allow ? button("Allow", "primary", () => allow(p)) : button("Build map", "primary", () => build(p)));
    showEmpty(parts);
    return;
  }
  if (s.map.summary) about.append(el("p", "summary", s.map.summary));
  acts.append(el("span", "built", `Built ${ago(s.at)}`));
  const re = button("Rebuild", "", () => build(p));
  re.prepend(icon("rebuild", 14));
  re.title = "Read the project again";
  acts.append(re);
  if (trouble) acts.prepend(el("span", "trouble", trouble.text));
  drawMap(p, s);
}
var readingText = (_p) => `Building architecture map\u2026 ${building ? Math.round((Date.now() - building.at) / 1e3) : 0}s`;
setInterval(() => {
  const tick = document.querySelector(".reading .tick"), p = current();
  if (tick && p && building?.project === p.id) tick.textContent = readingText(p);
}, 1e3);
function lines(...text) {
  const p = el("p", "");
  text.forEach((t, i) => p.append(...i ? [document.createElement("br"), t] : [t]));
  return p;
}
async function noProjects() {
  return [
    el("h2", "", "See your projects"),
    "Allow access to list the projects your agents worked in.",
    button("Allow", "primary", () => void allow(null))
  ];
}
async function allow(p) {
  const ok = await lobby.permissions.request(["agent-read", "agent-projects"]);
  if (!ok) return;
  if (p) problem.delete(p.id);
  await loadProjects();
}
function clearMap(s) {
  layout = null;
  shownFor = null;
  floor.replaceChildren();
  partsG.replaceChildren();
  tags.replaceChildren();
  tagOf.clear();
  card.hidden = true;
  stage.classList.remove("has-card");
  hint.hidden = true;
  stage.classList.toggle("is-faded", !!s);
}
function drawMap(p, s) {
  stage.classList.remove("is-faded");
  hint.hidden = false;
  const fresh = shownFor !== `${p.id}@${s.at}`;
  if (fresh) {
    layout = layoutOf(s.map);
    shownFor = `${p.id}@${s.at}`;
    floor.innerHTML = floorSvg(layout, 1600);
    partsG.innerHTML = partsSvg(layout, s.map);
    tagOf.clear();
    tags.replaceChildren();
    for (const b of layout.boxes) {
      const t = el("span", "", b.name), [x, y] = layout.at([b.cx, b.cy, b.h]);
      t.style.setProperty("--x", String(x));
      t.style.setProperty("--y", String(y));
      tagOf.set(b.id, t);
      tags.append(t);
    }
    linkTag.className = "is-link";
    tags.append(linkTag);
    svg.setAttribute("aria-label", `${s.map.summary} ${s.map.parts.length} parts, ${s.map.links.length} links.`);
    hover = null;
    hoverLink = null;
    if (picked && !layout.byId.has(picked)) picked = null;
  }
  redraw(s);
  if (fresh) {
    const b = svg.querySelector("g.parts").getBBox(), pad = 16;
    view.bound({ x: b.x - pad, y: b.y - pad, w: b.width + pad * 2, h: b.height + pad * 2 });
    view.fit(false);
  }
}
var tagOf = /* @__PURE__ */ new Map();
var linkTag = el("span", "is-link");
function redraw(s = current() ? saved.get(current().id) ?? null : null) {
  if (!layout || !s) return;
  const L = layout, focus = picked ?? hover, links = s.map.links;
  const joined = picked ? /* @__PURE__ */ new Set([picked, ...links.filter((l2) => l2.from === picked || l2.to === picked).flatMap((l2) => [l2.from, l2.to])]) : null;
  const mine = (l2) => !picked || l2.from === picked || l2.to === picked;
  const anyFocus = hoverLink !== null || !!focus;
  for (const g of partsG.querySelectorAll(".arch-link")) {
    const i = Number(g.dataset.link), l2 = links[i];
    const near = hoverLink !== null ? hoverLink === i : !!focus && (l2.from === focus || l2.to === focus), on = near && mine(l2);
    g.classList.toggle("is-on", on);
    g.classList.toggle("is-dim", anyFocus && !on);
    g.classList.toggle("is-used", !!focus && l2.to === focus);
    g.classList.toggle("is-off", !mine(l2));
  }
  for (const g of partsG.querySelectorAll(".arch-part")) {
    const id = g.dataset.part;
    g.classList.toggle("is-hot", id === focus || id === picked);
    g.classList.toggle("is-dim", !!joined && !joined.has(id));
  }
  for (const [id, t] of tagOf) {
    t.classList.toggle("is-on", id === picked);
    t.classList.toggle("is-hot", id === focus && id !== picked);
    t.classList.toggle("is-dim", !!joined && !joined.has(id));
  }
  const l = hoverLink !== null ? links[hoverLink] : void 0, a = l && L.byId.get(l.from), b = l && L.byId.get(l.to);
  if (l && a && b) {
    const w = wireOf(a, b, hoverLink), [x, y] = L.at([(w[2][0] + w[3][0]) / 2, (w[2][1] + w[3][1]) / 2, 0]);
    const way = focus ? l.to === focus ? "Used by" : l.from === focus ? "Uses" : null : null;
    linkTag.replaceChildren(...way ? [el("i", "", way)] : [], el("b", "", l.what), el("em", "", `${a.name} \u2192 ${b.name}`));
    linkTag.style.setProperty("--x", String(x));
    linkTag.style.setProperty("--y", String(y));
  }
  linkTag.classList.toggle("is-shown", !!(l && a && b));
  const part = picked ? s.map.parts.find((x) => x.id === picked) : void 0;
  card.hidden = !part;
  stage.classList.toggle("has-card", !!part);
  if (part) card.replaceChildren(...cardOf(part, s.map, (id) => {
    picked = id;
    redraw();
  }, () => {
    picked = null;
    redraw();
  }));
}
svg.addEventListener("pointerover", (e) => {
  const t = e.target, part = t.closest(".arch-part"), hit = t.closest(".arch-hit");
  const h = part?.dataset.part ?? null, l = hit ? Number(hit.dataset.link) : null;
  if (h !== hover || l !== hoverLink) {
    hover = h;
    hoverLink = l;
    redraw();
  }
});
svg.addEventListener("pointerleave", () => {
  if (hover || hoverLink !== null) {
    hover = null;
    hoverLink = null;
    redraw();
  }
});
var pressed = null;
stage.addEventListener("pointerdown", (e) => {
  pressed = e.target.closest(".arch-part")?.dataset.part ?? null;
}, true);
stage.addEventListener("click", (e) => {
  if (view.wasDrag()) return;
  const t = e.target;
  if (t.closest("[data-still]")) return;
  picked = t.closest(".arch-part")?.dataset.part ?? pressed;
  pressed = null;
  redraw();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && picked) {
    picked = null;
    redraw();
  }
});
async function build(p) {
  if (building) {
    problem.set(p.id, { text: `Wait for ${projects.find((x) => x.id === building.project)?.name ?? "the other"} map to finish.`, allow: false });
    await drawMain();
    return;
  }
  const folder = folderOf(p), before = saved.get(p.id) ?? null;
  problem.delete(p.id);
  building = { project: p.id, at: Date.now(), text: "" };
  const run = building;
  const started = await lobby.agent.run(
    { prompt: promptFor(folder, !!before), ...before ? { data: keptForRead(before.map) } : {}, project: folder },
    (e) => {
      if (e.type === "text") {
        run.text += e.text;
        return;
      }
      if (building === run) building = null;
      void finish(p, run.text, e.outcome);
    }
  );
  if (!started.ok) {
    if (building === run) building = null;
    problem.set(p.id, { text: started.reason, allow: /switched off/i.test(started.reason) });
  } else run.taskId = started.taskId;
  drawList();
  await drawMain();
}
async function finish(p, text, outcome) {
  const map = outcome === "completed" ? readAnswer(text) : void 0;
  if (map) {
    const s = { project: p.id, name: p.name, at: Date.now(), map };
    saved.set(p.id, s);
    index = [{ project: p.id, name: p.name, at: s.at, parts: map.parts.length }, ...index.filter((x) => x.project !== p.id)];
    try {
      await lobby.state.set(keyOf(p.id), s);
      await lobby.state.set("index", index);
    } catch (err) {
      problem.set(p.id, { text: `The map is shown but could not be kept: ${err.message}`, allow: false });
    }
  } else if (outcome !== "cancelled") {
    problem.set(p.id, { text: outcome === "failed" ? "The agent stopped before it finished. Try again." : "The agent's answer could not be read as a map. Try again.", allow: false });
  }
  drawList();
  if (current()?.id === p.id) await drawMain();
}
async function cancel() {
  if (building?.taskId) await lobby.agent.cancel(building.taskId);
}
async function loadProjects() {
  projects = await lobby.sessions.projects().catch(() => []);
  drawFilter();
  drawList();
  await drawMain();
}
(async () => {
  ui = uiOf(await lobby.state.get("ui").catch(() => void 0));
  index = indexOf(await lobby.state.get("index").catch(() => void 0));
  app.classList.toggle("is-folded", ui.collapsed);
  await loadProjects();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !building) void loadProjects();
  });
})();
