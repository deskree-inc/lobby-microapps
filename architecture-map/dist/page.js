// src/icons.ts
var NS = "http://www.w3.org/2000/svg";
var SHAPES = {
  panel: [["rect", { x: "3", y: "3", width: "18", height: "18", rx: "2" }], ["path", { d: "M9 3v18" }]],
  close: [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]],
  rebuild: [["path", { d: "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" }], ["path", { d: "M21 3v5h-5" }]],
  chevron: [["path", { d: "m6 9 6 6 6-6" }]],
  folder: [["path", { d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" }]],
  search: [["path", { d: "m21 21-4.34-4.34" }], ["circle", { cx: "11", cy: "11", r: "8" }]],
  layers: [["path", { d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" }], ["path", { d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" }], ["path", { d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" }]],
  eye: [["path", { d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" }], ["circle", { cx: "12", cy: "12", r: "3" }]],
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

// src/read.ts
var KINDS = ["runs", "store", "outside", "code"];
var KIND_NAME = { runs: "Runs", store: "Keeps state", outside: "Outside", code: "Shared code" };
var HOWS = ["calls", "event", "request", "reads", "writes", "starts"];
var WEAK = ["untested", "assumes", "twice", "big"];
var HELD = ["code", "test", "words"];
var AT = '{"file": "<path relative to the project folder>", "line": <number>, "text": "<that line, as it is in the file>"}';
var SHAPE = `{"summary": "<one plain sentence on what the project is>", "files": <code files in the whole project>, "parts": [{"id": "<short-kebab-id>", "name": "<2-3 words>", "kind": "<${KINDS.join(" | ")}>", "where": "<1-3 words: the process, thread or machine it runs in or lives on>", "about": "<one plain sentence>", "starts": "<what starts it, a few words>", "paths": ["<path>"], "files": <code files>, "inside": <how many more things run inside it>, "tooling": true, "at": ${AT}}], "links": [{"from": "<part id>", "to": "<part id>", "how": "<${HOWS.join(" | ")}>", "what": "<what passes, a few words>", "at": ${AT}}], "flows": [{"id": "<id>", "name": "<2-4 words>", "starts": "<the trigger>", "steps": [{"from": "<part id>", "to": "<part id>", "what": "<what happens, a few words>"}]}], "decisions": [{"id": "<id>", "part": "<part id>", "what": "<what was chosen>", "cost": "<what it costs or rules out>", "why": "<the reason>", "told": <true when the project itself gives the reason>, "at": ${AT}}], "weak": [{"id": "<id>", "part": "<part id>", "kind": "<${WEAK.join(" | ")}>", "what": "<one plain sentence>", "at": ${AT}}], "rules": [{"id": "<id>", "what": "<what must stay true>", "parts": ["<part id>"], "held": "<${HELD.join(" | ")}>", "at": ${AT}}]}`;
function promptFor(folder, ask = {}) {
  const o = ask.open;
  return [
    `You map a software project for a person who did not write its code and has to direct the work on it. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    "",
    ...o ? [`This time map only the inside of one part of it: "${o.part.name}" (${o.part.about}), which is this code: ${o.part.paths.join(", ") || "."}. The parts around it are: ${o.around.map((p) => `${p.id} (${p.name}: ${p.about})`).join("; ") || "none"}. Show each of those it touches as a part of kind "outside" with that same id and no paths, and never look inside them.`, ""] : [],
    "A list of folders is not a map: the person can already see the folders. Find what the folders do not say, in this order.",
    "",
    "1. What starts work. Every trigger: a main or a launch, an HTTP route or a group of routes, a page or screen a person opens, a schedule or a timer, a hotkey, a click, a message on a queue, a file changing, a CLI command, a developer's or CI's command (build, test, deploy), a library's public functions.",
    `2. The parts: as few as tell how it works. 5 to 12 for most projects; up to 16 only when more things than that really run apart (many services, many areas of a big app). A file or two is rarely a part of its own. Follow each trigger to what it reaches. A part is something that runs (a process, a window, a worker, a timer loop, a handler: kind "runs", with what starts it in "starts"), something that keeps state (a database, a file, a cache, saved settings: kind "store"), something the project depends on and does not own (a hosted service, an operating-system permission or API, another program: kind "outside", no paths), or code many parts build on that does not run on its own (a design system or UI kit, a generated API client, shared types and helpers: kind "code", 3 such parts at most). Folders are only a label: "paths" says which code makes the part, one part may span several folders and two parts may share one. Leave out what is not the project's own code (node_modules, dist, build, vendor, .git and the like). Together the parts hold all of the project's own code: every package and top folder of it is in some part's "paths", each part says in "files" how many code files it holds, counted with Glob, and "files" at the top says how many the whole project has (on a project of thousands of files, one Glob a top folder and round numbers will do: no more than about 8 tool calls go on counting). Tests, CI, examples, docs and build tooling together make one part at most, marked "tooling": true and no other part is: it runs, a developer's or CI's command starts it, and it links by "starts" to what it runs or builds. No part holds more than about a third of the code when it can be split: split a big one by what a person does there (an app's pages by area, such as billing, settings and search; an API's routes by resource), each its own part that runs, started by its pages or routes. Splitting never costs a store: what keeps state stays a part of its own. Parts that run in the same process, thread or machine give exactly the same words in "where", so they are drawn together. A part with more running or kept inside it than you show says how many in "inside".`,
    '3. The links: what passes between two parts, and how. "how" is calls (a direct call inside one process), event (a notification, a callback, a message, a queue), request (HTTP, IPC or RPC across a process line), reads or writes (a store), or starts (launches, schedules or registers it). "what" names what passes ("the copied item", "a paste request"), never "uses it" or "imports its code": an import alone is not a link. Every part has at least one link.',
    "4. The flows, 3 to 6: one thing followed end to end, from a trigger to its last effect, as named steps in order. Every step goes along one of your links, in either direction.",
    '5. The decisions, 4 to 8: choices built into the code that the person should know because each costs something or rules something out (polling where it could listen, one file as the database, an old API, no retry, a secret kept in a file). Say what was chosen, what it costs, and why. "told" is true only when the project itself gives the reason (a comment, a decision record, a document); otherwise give your best reason and leave "told" out.',
    "6. The weak spots, 3 to 8. untested: code no test touches (find the tests first). assumes: something the code takes for granted without checking (one user, the network is up, a file is there). twice: one job done two ways, or copies that drifted apart. big: a file doing too much.",
    '7. The rules, 3 to 6: what must stay true and a change could break without anyone noticing (who may call what, what never leaves the machine, what is always checked before a write). "held" is code when a check in the code keeps it, test when only a test does, words when only a comment or a document says so.',
    "",
    'Proof. Every part, link, decision, weak spot and rule carries "at": the one line of the project that shows it, with its file, its line number and its text copied from the file as you read it, never from memory. For a part that runs, the line that starts it; for a store, the line that opens it; for an outside part, the line that reaches it. A link you believe and cannot show: leave its "at" out, and it is drawn as a guess. A decision, weak spot or rule without a line: leave it out. A line shows that something is there, never that something is missing: before you say nothing calls it, nothing checks it or no test touches it, Grep the whole project for it, and say only what that search showed.',
    "",
    "Size. Read first what declares the system (manifests, entry points, deploy and CI config, route tables), then follow each trigger with Grep only as far as naming what it reaches. Do not read every file. About 60 tool calls, however big the project is.",
    "",
    ...ask.again ? ["A map of this was made before. It is in the data below. Keep the id of every part, flow, decision, weak spot and rule that is still true, change what the code changed, and drop what is gone.", ""] : [],
    ...ask.refused?.length ? [`Your last answer was refused for these reasons. Put them right: ${ask.refused.join(" ")}`, ""] : [],
    'Progress. The person watches while you read. Each time you start one of the seven things above, first write its number on a line of its own, as "step 3", with nothing else on the line. Write no other words before your answer.',
    "",
    "Then answer with one JSON object and nothing after it, in this shape:",
    SHAPE,
    "Words are plain and short. Leave out a field or a list that would be empty."
  ].join("\n");
}
var STEPS = ["Finding what starts work", "Naming the parts", "Tracing the links", "Following the flows", "Finding the decisions", "Looking for weak spots", "Working out the rules"];
function stepOf(text) {
  let step = 0, at = 0;
  for (const m of text.matchAll(/^[ \t]*step[ \t]+([1-7])[ \t]*$/gim)) {
    step = Number(m[1]);
    at = m.index + m[0].length;
  }
  return { step, writing: /^[ \t]*(?:```|\{)/m.test(text.slice(at)) };
}
var str = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
var num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : void 0;
var obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : void 0;
var list = (v, max, each) => Array.isArray(v) ? v.map((x) => {
  const o = obj(x);
  return o && each(o);
}).filter((x) => x !== void 0).slice(0, max) : [];
var words = (v, max, len, each = (s) => s) => Array.isArray(v) ? [...new Set(v.map((x) => str(x, len)).filter(Boolean).map(each))].slice(0, max) : [];
var slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
var one = (v, of) => of.includes(v) ? v : void 0;
var tidy = (p) => p.replace(/^\.\//, "").replace(/\/+$/, "") || ".";
function atOf(raw) {
  const o = obj(raw), file = o && tidy(str(o.file, 200)), line = o && num(o.line);
  if (!o || !file || file === "." || file.startsWith("/") || file.split("/").includes("..") || !line) return void 0;
  return { file, line, text: str(o.text, 200) };
}
function named(items, fallback) {
  const out = [];
  for (const it of items) {
    const base = it.id || fallback;
    let id = base, n = 2;
    while (out.some((q) => q.id === id)) id = `${base}-${n++}`;
    out.push({ ...it, id });
  }
  return out;
}
function mapOf(raw) {
  const o = obj(raw);
  if (!o) return void 0;
  const parts = named(list(o.parts, 24, (x) => {
    const name = str(x.name, 40);
    if (!name) return void 0;
    const kind = one(x.kind, KINDS) ?? "code";
    const part = { id: slug(str(x.id, 40)) || slug(name), name, kind, about: str(x.about, 300), paths: kind === "outside" ? [] : words(x.paths, 24, 200, tidy) };
    const where = str(x.where, 40), starts = str(x.starts, 80), at = atOf(x.at), files2 = num(x.files), inside = num(x.inside);
    if (where) part.where = where;
    if (starts && kind === "runs") part.starts = starts;
    if (at) part.at = at;
    if (files2) part.files = files2;
    if (inside) part.inside = inside;
    if (x.tooling === true) part.tooling = true;
    return part;
  }), "part");
  if (!parts.length) return void 0;
  const ids = new Set(parts.map((p) => p.id)), id = (v) => {
    const s = slug(str(v, 40));
    return ids.has(s) ? s : void 0;
  };
  const seen = /* @__PURE__ */ new Set();
  const links = list(o.links, 120, (x) => {
    const from = id(x.from), to = id(x.to), how = one(x.how, HOWS) ?? "calls", key = `${from}>${to}>${how}`;
    if (!from || !to || from === to || seen.has(key)) return void 0;
    seen.add(key);
    const at = atOf(x.at);
    return { from, to, how, what: str(x.what, 80), ...at ? { at } : {} };
  });
  const joined = new Set(links.flatMap((l) => [`${l.from}>${l.to}`, `${l.to}>${l.from}`]));
  const flows = named(list(o.flows, 8, (x) => {
    const name = str(x.name, 40);
    const steps = list(x.steps, 16, (s) => {
      const from = id(s.from), to = id(s.to);
      return from && to && joined.has(`${from}>${to}`) ? { from, to, what: str(s.what, 100) } : void 0;
    });
    return name && steps.length >= 2 ? { id: slug(str(x.id, 40)) || slug(name), name, starts: str(x.starts, 80), steps } : void 0;
  }), "flow");
  const decisions = named(list(o.decisions, 8, (x) => {
    const part = id(x.part), what = str(x.what, 160), at = atOf(x.at), why = str(x.why, 200);
    if (!part || !what || !at) return void 0;
    return { id: slug(str(x.id, 40)) || slug(what), part, what, cost: str(x.cost, 200), ...why ? { why } : {}, ...why && x.told === true ? { told: true } : {}, at };
  }), "decision");
  const weak = named(list(o.weak, 8, (x) => {
    const part = id(x.part), kind = one(x.kind, WEAK), what = str(x.what, 200), at = atOf(x.at);
    return part && kind && what && at ? { id: slug(str(x.id, 40)) || slug(what), part, kind, what, at } : void 0;
  }), "weak");
  const rules = named(list(o.rules, 6, (x) => {
    const what = str(x.what, 200), at = atOf(x.at), on = words(x.parts, 8, 40).map(id).filter((p) => !!p);
    return what && at ? { id: slug(str(x.id, 40)) || slug(what), what, parts: on, held: one(x.held, HELD) ?? "words", at } : void 0;
  }), "rule");
  const files = num(o.files);
  return { summary: str(o.summary, 300), ...files ? { files } : {}, parts, links, flows, decisions, weak, rules };
}
function loose(text) {
  let i = 0;
  const ws = () => {
    while (i < text.length && /[\s,]/.test(text[i])) i++;
  };
  const string = () => {
    const from = i++;
    while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    i++;
    try {
      return JSON.parse(text.slice(from, i));
    } catch {
      return text.slice(from + 1, i - 1);
    }
  };
  const value = () => {
    ws();
    const c = text[i];
    if (c === "{") {
      i++;
      const o = {};
      for (; ; ) {
        ws();
        if (i >= text.length) return o;
        if (text[i] === "}") {
          i++;
          return o;
        }
        if (text[i] !== '"') {
          i++;
          continue;
        }
        const k = string();
        ws();
        if (text[i] === ":") i++;
        o[k] = value();
      }
    }
    if (c === "[") {
      i++;
      const a = [];
      for (; ; ) {
        ws();
        if (i >= text.length) return a;
        if (text[i] === "]") {
          i++;
          return a;
        }
        if (text[i] === "}" || text[i] === ":") {
          i++;
          continue;
        }
        a.push(value());
      }
    }
    if (c === '"') return string();
    const m = /^(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 40));
    if (!m) {
      i++;
      return null;
    }
    i += m[0].length;
    return JSON.parse(m[0]);
  };
  return value();
}
var readAnswer = (text) => answerOf(text, mapOf);
function answerOf(text, of) {
  const fenced = /```(?:json)?([\s\S]*?)```/g, tries = [];
  for (let m = fenced.exec(text); m; m = fenced.exec(text)) tries.push(m[1]);
  const b = text.lastIndexOf("}"), starts = /^[ \t]*\{/gm;
  for (let m = starts.exec(text); m && tries.length < 400; m = starts.exec(text)) if (b > m.index) tries.push(text.slice(m.index, b + 1));
  tries.reverse();
  for (const t of tries) {
    try {
      const got = of(JSON.parse(t));
      if (got) return got;
    } catch {
    }
  }
  for (const t of tries.length > 12 ? [...tries.slice(0, 6), ...tries.slice(-6)] : tries) {
    try {
      const got = of(loose(t));
      if (got) return got;
    } catch {
    }
  }
  return void 0;
}
function judge(m) {
  const own = m.parts.filter((p) => p.kind !== "outside"), runs = m.parts.filter((p) => p.kind === "runs");
  const claims = m.parts.length + m.links.length, shown = m.parts.filter((p) => p.at).length + m.links.filter((l) => l.at).length;
  const proof2 = claims ? shown / claims : 0;
  const folders = own.length ? own.filter((p) => p.paths.length === 1 && !/\.[a-z0-9]+$/i.test(p.paths[0])).length / own.length : 0;
  const names = (ps) => ps.map((p) => p.name).join(", ");
  const problems = [];
  if (!runs.length) problems.push("Nothing in the map runs: name what starts work and what it starts.");
  const unstarted = runs.filter((p) => !p.starts);
  if (unstarted.length) problems.push(`These run and do not say what starts them: ${names(unstarted)}.`);
  const shared = m.parts.filter((p) => p.kind === "code");
  if (shared.length > 3) problems.push(`${shared.length} parts are shared code that runs nowhere; 3 at most, and the rest belong to the parts that run them.`);
  const held = own.reduce((n, p) => n + (p.files ?? 0), 0), whole = Math.max(m.files ?? 0, held);
  if (m.files && held < m.files * 0.7) problems.push(`The parts hold ${held} of the project's ${m.files} code files: say which part holds the rest (often a UI kit, a client package, tests or tooling).`);
  const most = own.filter((p) => !!m.files && !p.tooling && whole > 40 && (p.files ?? 0) > whole / 2);
  if (most.length) problems.push(`${names(most)} holds over half of the code: split it by what a person does there.`);
  if (m.parts.length > 16) problems.push(`${m.parts.length} parts; 16 at most. Put together what runs together and say how many are inside.`);
  if (proof2 < 0.8) problems.push(`${claims - shown} of ${claims} parts and links carry no line of the project.`);
  const vague = m.links.filter((l) => !l.what || /^(uses|imports)\b/i.test(l.what));
  if (vague.length) problems.push(`${vague.length} links do not say what passes.`);
  const linked = new Set(m.links.flatMap((l) => [l.from, l.to]));
  const alone = m.parts.filter((p) => p.kind !== "code" && !linked.has(p.id));
  if (m.parts.length > 1 && alone.length) problems.push(`Nothing links to these: ${names(alone)}.`);
  if (!m.flows.some((f) => f.steps.length >= 3)) problems.push("No flow follows one thing through three steps or more along the links.");
  const thin = [m.flows.length < 3 && "flows", m.decisions.length < 3 && "decisions", m.weak.length < 2 && "weak spots", m.rules.length < 2 && "rules"].filter((x) => !!x);
  if (thin.length) problems.push(`Too few ${thin.join(", ")}: the read ran short.`);
  return { proof: proof2, folders, problems };
}
function touches(m, part) {
  const leans = (l) => l.how === "event" || l.how === "writes" ? [l.to, l.from] : [l.from, l.to];
  const near = new Set(m.links.flatMap((l) => l.from === part ? [l.to] : l.to === part ? [l.from] : []));
  const far = /* @__PURE__ */ new Set(), queue = [part];
  for (let at = queue.shift(); at; at = queue.shift()) {
    for (const l of m.links) {
      const [who, on] = leans(l);
      if (on === at && who !== part && !far.has(who)) {
        far.add(who);
        queue.push(who);
      }
    }
  }
  return { near: [...near], far: [...far].filter((p) => !near.has(p)) };
}
function changes(before, after) {
  const moved = (a, b, key) => {
    const was = new Set(a.map(key)), is = new Set(b.map(key));
    return { added: b.filter((x) => !was.has(key(x))), gone: a.filter((x) => !is.has(key(x))) };
  };
  const byId = (x) => x.id, strength = (h) => HELD.length - HELD.indexOf(h);
  return {
    parts: moved(before.parts, after.parts, byId),
    links: moved(before.links, after.links, (l) => `${l.from}>${l.to}>${l.how}`),
    flows: moved(before.flows, after.flows, byId),
    decisions: moved(before.decisions, after.decisions, byId),
    weak: moved(before.weak, after.weak, byId),
    rules: moved(before.rules, after.rules, byId),
    loosened: after.rules.filter((r) => {
      const was = before.rules.find((q) => q.id === r.id);
      return !!was && strength(r.held) < strength(was.held);
    })
  };
}
function movedOf(before, after) {
  const c = changes(before, after), out = [];
  const name = (m, id) => m.parts.find((p) => p.id === id)?.name ?? id;
  const each = (what, d, say) => {
    for (const x of d.added) out.push({ what, way: "new", name: say(x, after) });
    for (const x of d.gone) out.push({ what, way: "gone", name: say(x, before) });
  };
  each("part", c.parts, (p) => p.name);
  each("link", c.links, (l, m) => `${name(m, l.from)} \u2192 ${name(m, l.to)}: ${l.what || l.how}`);
  each("flow", c.flows, (f) => f.name);
  each("decision", c.decisions, (d) => d.what);
  each("weak", c.weak, (w) => w.what);
  each("rule", c.rules, (r) => r.what);
  for (const r of c.loosened) out.push({ what: "rule", way: "looser", name: r.what });
  return out.slice(0, 40);
}
function savedOf(raw) {
  const o = obj(raw), map = o?.v === 2 ? mapOf(o.map) : void 0;
  if (!o || !map || typeof o.project !== "string" || typeof o.at !== "number") return void 0;
  const moved = list(o.moved, 40, (x) => {
    const what = one(x.what, ["part", "link", "flow", "decision", "weak", "rule"]), way = one(x.way, ["new", "gone", "looser"]), name = str(x.name, 200);
    return what && way && name ? { what, way, name } : void 0;
  });
  return { v: 2, project: o.project, name: str(o.name, 120), at: o.at, map, ...moved.length ? { moved } : {} };
}
var keptForRead = (m) => JSON.stringify({
  summary: m.summary,
  parts: m.parts.map(({ id, name, kind, about, paths }) => ({ id, name, kind, about, paths })),
  flows: m.flows.map(({ id, name }) => ({ id, name })),
  decisions: m.decisions.map(({ id, part, what }) => ({ id, part, what })),
  weak: m.weak.map(({ id, part, kind, what }) => ({ id, part, kind, what })),
  rules: m.rules.map(({ id, what, held }) => ({ id, what, held }))
});
var PKG = "pkg:";
var DEV = `${PKG}~dev`;
function depsPrompt(folder) {
  return [
    `You list what a software project depends on, for a person who did not write its code and has to direct the work on it. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    "",
    `The data below is one JSON object. "parts" is the project's parts as an earlier read named them: each with its id, its name and the code that makes it.`,
    "",
    "Find the packages the project names itself, in its manifests (package.json, Cargo.toml, pyproject.toml or requirements.txt, go.mod, Gemfile, pom.xml or build.gradle, Package.swift and the like; in a workspace, every package's manifest). Not what those packages bring with them, and not the project's own packages naming each other.",
    "",
    `1. "packages": the ones its code uses when it runs, 24 at most, those most of the code leans on first. For each: "name", as the manifest writes it; "v", the version the manifest asks for; "about", what this project uses it for, in a few plain words (not what the package says of itself); "parts", the ids of the parts whose code imports it, found with Grep for its import in each part's code; and "at", the manifest line that names it, with its file, its line number and its text copied from the file as you read it, never from memory. A package no part's code imports: leave it out.`,
    '2. "more": how many such packages you left out past 24.',
    '3. "dev": how many packages are named only for building, testing, linting or types (devDependencies, dev-dependencies, test groups and the like).',
    "",
    "About 25 tool calls, however big the project is. Answer with one JSON object and nothing else, in this shape:",
    `{"packages": [{"name": "<package>", "v": "<version asked for>", "about": "<what the project uses it for>", "parts": ["<part id>"], "at": ${AT}}], "more": <number>, "dev": <number>}`,
    "Words are plain and short. Leave out a field that would be empty."
  ].join("\n");
}
var depsData = (m) => JSON.stringify({ parts: m.parts.filter((p) => p.kind !== "outside").map(({ id, name, paths }) => ({ id, name, paths })) });
function depsOf(raw) {
  const o = obj(raw);
  if (!o || !Array.isArray(o.packages)) return void 0;
  const seen = /* @__PURE__ */ new Set();
  const packages = list(o.packages, 30, (x) => {
    const name = str(x.name, 80);
    if (!name || name.startsWith("~") || seen.has(name)) return void 0;
    seen.add(name);
    const v = str(x.v, 40), at = atOf(x.at);
    return { name, ...v ? { v } : {}, about: str(x.about, 200), parts: words(x.parts, 24, 40), ...at ? { at } : {} };
  });
  const more = num(o.more), dev = num(o.dev);
  return { packages, ...more ? { more } : {}, ...dev ? { dev } : {} };
}
var readDeps = (text) => answerOf(text, depsOf);
function keptDepsOf(raw) {
  const o = obj(raw), deps2 = o?.v === 1 ? depsOf(o) : void 0;
  return o && deps2 && typeof o.project === "string" && typeof o.at === "number" ? { v: 1, project: o.project, at: o.at, ...deps2 } : void 0;
}
function packagesOf(d, m) {
  const own = new Set(m.parts.filter((p) => p.kind !== "outside").map((p) => p.id));
  const out = d.packages.map((p) => ({ ...p, id: `${PKG}${p.name}`, parts: p.parts.filter((id) => own.has(id)) })).filter((p) => p.parts.length).sort((a, b) => b.parts.length - a.parts.length);
  const tooling = m.parts.find((p) => p.tooling);
  if (d.dev) out.push({ id: DEV, name: "Build and test tools", about: `${d.dev} ${d.dev === 1 ? "package" : "packages"} used only to build and test.`, parts: tooling ? [tooling.id] : [] });
  return out;
}

// src/card.ts
var count = (n, one2) => `${n} ${n === 1 ? one2 : `${one2}s`}`;
var WEAK_NAME = { untested: "No test", assumes: "Taken for granted", twice: "Done twice", big: "Too big" };
var HELD_NAME = { code: "A check in the code keeps it", test: "Only a test keeps it", words: "Only words keep it" };
var WAY_NAME = { new: "New", gone: "Gone", looser: "Kept by less" };
var MOVED_NAME = { part: "part", link: "link", flow: "flow", decision: "decision", weak: "weak spot", rule: "rule" };
function proof(at) {
  const d = el("div", "at");
  d.append(el("code", "", `${at.file}:${at.line}`));
  if (at.text) d.append(el("pre", "", at.text));
  return d;
}
var fact = (label, text) => {
  const p = el("p", "fact");
  p.append(el("i", "", label), document.createTextNode(text));
  return p;
};
function section(out, a, key, title, items, cls = "") {
  if (!items.length) return;
  const shut = !a.lists.has(key), s = el("section", shut ? "is-shut" : ""), h = el("h4"), b = el("button");
  b.type = "button";
  b.setAttribute("aria-expanded", String(!shut));
  b.append(el("span", "", title), el("em", "", String(items.length)), icon("chevron", 14));
  b.dataset.k = `list:${key}`;
  b.addEventListener("click", () => a.fold(key));
  h.append(b);
  s.append(h);
  if (!shut) {
    const ul = el("ul", cls);
    for (const li of items) ul.append(li);
    s.append(ul);
  }
  out.push(s);
}
function row(a, key, words2, under, inside) {
  const on = a.open === key, li = el("li", `item${on ? " is-open" : ""}`), b = el("button");
  b.type = "button";
  b.setAttribute("aria-expanded", String(on));
  b.append(el("b", "", words2));
  if (under) b.append(el("span", "", under));
  b.dataset.k = key;
  b.addEventListener("click", () => a.toggle(key));
  li.append(b);
  if (on) {
    const d = el("div", "more");
    d.append(...inside());
    li.append(d);
  }
  return li;
}
function rows(out, map, a, only) {
  const name = (id) => map.parts.find((p) => p.id === id)?.name ?? id;
  const flows = map.flows.filter((f) => !only || f.steps.some((s) => s.from === only || s.to === only));
  section(out, a, "flows", only ? "Flows through it" : "Flows", flows.map((f) => row(a, `flow:${f.id}`, f.name, f.starts, () => {
    const ol = el("ol", "steps");
    for (const s of f.steps) {
      const li = el("li");
      li.append(el("b", "", `${name(s.from)} \u2192 ${name(s.to)}`), el("span", "", s.what));
      ol.append(li);
    }
    return [ol];
  })));
  section(out, a, "decisions", only ? "Decided here" : "Decisions", map.decisions.filter((d) => !only || d.part === only).map((d) => row(a, `decision:${d.id}`, d.what, only ? "" : name(d.part), () => [
    ...d.cost ? [fact("Costs", d.cost)] : [],
    ...d.why ? [fact(d.told ? "Why, as the project says" : "Why, as a guess", d.why)] : [],
    proof(d.at)
  ])));
  section(out, a, "weak", "Weak spots", map.weak.filter((w) => !only || w.part === only).map((w) => row(a, `weak:${w.id}`, w.what, only ? WEAK_NAME[w.kind] : `${WEAK_NAME[w.kind]} \xB7 ${name(w.part)}`, () => [proof(w.at)])));
  section(out, a, "rules", only ? "Rules it keeps" : "Rules", map.rules.filter((r) => !only || r.parts.includes(only)).map((r) => row(a, `rule:${r.id}`, r.what, HELD_NAME[r.held], () => [
    ...r.parts.length && !only ? [fact("On", r.parts.map(name).join(", "))] : [],
    proof(r.at)
  ])));
}
function projectCard(of, map, a, gaps, moved) {
  const out = [];
  const head2 = el("header");
  const folder = el("p", "folder");
  folder.title = of.folder;
  folder.append(icon("folder", 14), el("span", "", of.short));
  head2.append(folder);
  const x = el("button", "c-ibtn hide");
  x.type = "button";
  x.title = "Hide panel";
  x.setAttribute("aria-label", "Hide panel");
  x.append(icon("panel", 16));
  x.addEventListener("click", a.hide);
  head2.append(x);
  out.push(head2);
  if (map.summary) out.push(el("p", "summary", map.summary));
  const guesses = map.links.filter((l) => !l.at).length;
  out.push(el("p", "where", `${count(map.parts.length, "part")} \xB7 ${count(map.links.length, "link")}${guesses ? `, ${guesses} a guess` : ""}`));
  const legend = el("div", "legend");
  for (const k of KINDS) {
    if (!map.parts.some((p) => p.kind === k)) continue;
    const item = el("span");
    item.dataset.kind = k;
    item.append(el("i"), document.createTextNode(KIND_NAME[k]));
    legend.append(item);
  }
  out.push(legend);
  if (a.rebuild) {
    const row2 = el("div", "rebuild"), b = el("button", "c-btn", "Rebuild");
    b.type = "button";
    b.title = "Read the project again";
    b.prepend(icon("rebuild", 14));
    b.addEventListener("click", a.rebuild);
    row2.append(b, el("span", "built", of.built));
    out.push(row2);
  }
  if (of.trouble) {
    const t = el("p", "trouble", of.trouble);
    t.setAttribute("role", "alert");
    out.push(t);
  }
  if (gaps.length) {
    const s = el("section", "gaps");
    s.append(el("h4", "", "Gaps in this map"));
    const ul = el("ul");
    for (const g of gaps) {
      const li = el("li");
      li.append(el("span", "", g));
      ul.append(li);
    }
    s.append(ul);
    if (a.again) {
      const b = el("button", "c-btn", "Read again");
      b.type = "button";
      b.addEventListener("click", a.again);
      s.append(b);
    }
    out.push(s);
  }
  section(out, a, "moved", "Changed since the last read", (moved ?? []).map((m) => {
    const li = el("li");
    li.append(el("b", "", `${WAY_NAME[m.way]} ${MOVED_NAME[m.what]}`), el("span", "", m.name));
    return li;
  }), "moved");
  rows(out, map, a);
  return out;
}
function partCard(part, map, a) {
  const byId = new Map(map.parts.map((p) => [p.id, p]));
  const out = [];
  const head2 = el("header");
  head2.append(el("h3", "", part.name));
  const x = el("button", "c-ibtn");
  x.type = "button";
  x.title = "Close";
  x.setAttribute("aria-label", "Close");
  x.append(icon("close", 14));
  x.addEventListener("click", () => a.go(null));
  head2.append(x);
  out.push(head2);
  const where = el("p", "where");
  where.dataset.kind = part.kind;
  where.append(el("i"), document.createTextNode(`${KIND_NAME[part.kind]}${part.where ? ` \xB7 ${part.where}` : ""}`));
  out.push(where);
  if (part.about) out.push(el("p", "about", part.about));
  if (part.starts) out.push(fact("Started by", part.starts));
  if (part.inside) out.push(fact("Inside", `${part.inside} more ${part.inside === 1 ? "thing runs" : "things run"} in it than the map shows.`));
  if (part.paths.length) {
    const path = el("code", "path", part.paths.filter((q, _, all) => !all.some((o) => o !== q && o !== "." && q.startsWith(`${o}/`))).slice(0, 12).join("   "));
    if (part.files) path.append(el("em", "", count(part.files, "file")));
    out.push(path);
  }
  if (part.at) out.push(proof(part.at));
  const linkItems = (links, other) => links.flatMap((l) => {
    const p = byId.get(other(l));
    if (!p) return [];
    const li = el("li"), b = el("button", "", p.name);
    b.type = "button";
    b.addEventListener("click", () => a.go(p.id));
    li.append(b, el("span", "", `${l.how}${l.what ? ` \xB7 ${l.what}` : ""}${l.at ? "" : " \xB7 a guess"}`));
    return [li];
  });
  section(out, a, "reaches", "Reaches", linkItems(map.links.filter((l) => l.from === part.id), (l) => l.to));
  section(out, a, "reached", "Reached by", linkItems(map.links.filter((l) => l.to === part.id), (l) => l.from));
  rows(out, map, a, part.id);
  const t = touches(map, part.id), names = (ids) => ids.map((id) => byId.get(id)?.name ?? id).join(", ");
  const reach = [];
  const add = (label, text) => {
    if (text) {
      const li = el("li");
      li.append(el("b", "", label), el("span", "", text));
      reach.push(li);
    }
  };
  add("Linked to it", names(t.near));
  add("Lean on it through those", names(t.far));
  section(out, a, "touches", "A change here touches", reach, "moved");
  return out;
}
function packageCard(pkg, map, a) {
  const out = [];
  const head2 = el("header");
  head2.append(el("h3", "", pkg.name));
  const x = el("button", "c-ibtn");
  x.type = "button";
  x.title = "Close";
  x.setAttribute("aria-label", "Close");
  x.append(icon("close", 14));
  x.addEventListener("click", () => a.go(null));
  head2.append(x);
  out.push(head2);
  const where = el("p", "where");
  where.dataset.kind = "code";
  where.append(el("i"), document.createTextNode(`Package${pkg.v ? ` \xB7 ${pkg.v}` : ""}`));
  out.push(where);
  if (pkg.about) out.push(el("p", "about", pkg.about));
  if (pkg.at) out.push(proof(pkg.at));
  section(out, a, "used", "Used by", pkg.parts.flatMap((id) => {
    const p = map.parts.find((q) => q.id === id);
    if (!p) return [];
    const li = el("li"), b = el("button", "", p.name);
    b.type = "button";
    b.addEventListener("click", () => a.go(p.id));
    li.append(b, el("span", "", p.about));
    return [li];
  }));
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
  for (const point2 of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point2) <= 0) lower.pop();
    lower.push(point2);
  }
  const upper = [];
  for (let index2 = sorted.length - 1; index2 >= 0; index2--) {
    const point2 = sorted[index2];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point2) <= 0) upper.pop();
    upper.push(point2);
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
function extrude(ring2, z, height, projection, options = {}) {
  const convex = options.convex ?? true;
  const count2 = ring2.length;
  const counter = signedArea(ring2) > 0;
  const [vx, vy] = towardViewer(projection);
  const { sinA, cosA } = cameraOf(projection);
  const normals = ring2.map(([ax, ay], index2) => {
    const [bx, by] = ring2[(index2 + 1) % count2];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1;
    return counter ? [dy / length, -dx / length] : [-dy / length, dx / length];
  });
  const facing = normals.map(([nx, ny]) => nx * vx + ny * vy > 1e-9);
  const top = ring2.map(([x, y]) => iso([x, y, z + height], projection));
  const bottom = ring2.map(([x, y]) => iso([x, y, z], projection));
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
    const inset = ring2.map(([x, y], index2) => {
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
function circleRing(cx, cy, radius, steps = 40) {
  return Array.from({ length: steps }, (_, step) => {
    const angle = step / steps * Math.PI * 2;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  });
}
function onTop(points, z, projection, closed = false) {
  return pathOf(
    points.map(([x, y]) => iso([x, y, z], projection)),
    closed
  );
}
var planOutline = (plan, z, projection, steps = 8) => onTop(ringOf(plan, steps), z, projection, true);
var lineOnTop = (from, to, z, projection) => onTop([from, to], z, projection);
var ring = (cx, cy, radius, z, projection, steps = 40) => onTop(circleRing(cx, cy, radius, steps), z, projection, true);
function boxCorners({ x, y, w, d }, z0, z1) {
  const out = [];
  for (const px of [x, x + w]) for (const py of [y, y + d]) for (const z of [z0, z1]) out.push([px, py, z]);
  return out;
}
var thousandth = (value) => Math.round(value * 1e3) / 1e3;
function axesAt(at, z, projection) {
  const origin = iso([at[0], at[1], z], projection);
  const along = (point2) => {
    const [px, py] = iso(point2, projection);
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
  const flat = points.map((point2) => iso(point2, unit));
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
var GAP = 44;
var HATCH = 3;
var HATCH_W = 0.6;
var ACTUAL = 1.6;
var SHAPES2 = ["system", "folders", "deps", "flow"];
function sizesOf(parts) {
  const small = (p) => p.kind === "outside" || p.kind === "code";
  const weight = (p) => small(p) ? 0 : p.files ?? 0, most = Math.max(1, ...parts.map(weight));
  return new Map(parts.map((p) => {
    const h = weight(p);
    return [p.id, small(p) ? 1 : h >= most / 3 ? 3 : h >= most / 10 ? 2 : 1];
  }));
}
function colsOf(set, items) {
  const per = items.length > 6 ? Math.ceil(items.length / Math.ceil(items.length / 5)) : items.length, out = [];
  for (let i = 0; i < items.length; i += per) out.push({ set, items: items.slice(i, i + per) });
  return out;
}
function systemCols(map) {
  const sizes = sizesOf(map.parts), reached = /* @__PURE__ */ new Map();
  for (const f of map.flows) for (const s of f.steps) for (const id of [s.from, s.to]) if (!reached.has(id)) reached.set(id, reached.size);
  const rank = (p) => reached.get(p.id) ?? Infinity;
  return KINDS.filter((kind) => map.parts.some((p) => p.kind === kind)).flatMap((kind) => {
    const all = map.parts.filter((p) => p.kind === kind).sort((a, b) => rank(a) === rank(b) ? 0 : rank(a) - rank(b));
    const places = [...new Set(all.map((p) => p.where ?? ""))];
    const mine = places.flatMap((w) => all.filter((p) => (p.where ?? "") === w));
    return colsOf(kind, mine.map((p) => ({ part: p, key: p.id, label: p.name, size: sizes.get(p.id) ?? 1, ring: { key: `${kind}|${p.where ?? ""}`, name: KIND_NAME[kind], kind, ...p.where ? { where: p.where } : {} } })));
  });
}
var TOP = "Top level";
var LONG = 26;
function folderCols(map) {
  const all = map.parts.flatMap((part) => {
    const outer = part.paths.filter((q, _, ps) => !ps.some((o) => o !== q && o !== "." && q.startsWith(`${o}/`)));
    return outer.map((path) => ({ part, path, top: path === "." || !path.includes("/") && /\.[a-z0-9]+$/i.test(path) ? "" : path.split("/")[0], files: (part.files ?? 0) / outer.length }));
  });
  const most = Math.max(1, ...all.map((e) => e.files)), sum = (es) => es.reduce((n, e) => n + e.files, 0);
  const tops = [...new Set(all.map((e) => e.top))].filter((t) => t && all.filter((e) => e.top === t).length > 1).sort((a, b) => sum(all.filter((e) => e.top === b)) - sum(all.filter((e) => e.top === a)));
  const short = (s) => s.length > LONG ? `\u2026/${s.split("/").pop().slice(-LONG)}` : s;
  return [...tops, ""].flatMap((top) => {
    const mine = all.filter((e) => (tops.includes(e.top) ? e.top : "") === top).sort((a, b) => b.files - a.files);
    const ring2 = { key: `dir|${top}`, name: top || TOP };
    return colsOf(ring2.key, mine.map((e) => ({
      part: e.part,
      key: `${e.part.id}|${e.path}`,
      under: e.part.name,
      dir: e.path,
      ring: ring2,
      label: e.path === "." ? "Files at the top" : short(e.path),
      size: e.files >= most / 3 ? 3 : e.files >= most / 10 ? 2 : 1
    })));
  });
}
function boxesOf(cols) {
  const run = (items, step, apart) => {
    const at = items.map(() => 0);
    for (let i = 1; i < items.length; i++) at[i] = at[i - 1] + step + (apart(items[i - 1], items[i]) ? GAP : 0);
    const mid = (at[0] + at[at.length - 1]) / 2;
    return at.map((v) => v - mid);
  };
  const xs = run(cols, COL, (a, b) => a.set !== b.set);
  return cols.flatMap((col, c) => {
    const ys = run(col.items, ROW, (a, b) => a.ring.key !== b.ring.key);
    return col.items.map(({ part, size, ...it }, r) => {
      const s = SIDE[size], cx = xs[c], cy = ys[r];
      return { ...part, ...it, plan: { x: cx - s / 2, y: cy - s / 2, w: s, d: s, r: 5 }, h: TALL[size], cx, cy };
    });
  });
}
function groupsOf(boxes) {
  const out = [];
  for (const b of boxes) {
    const g = out[out.length - 1];
    if (g && g.ring.key === b.ring.key && g.boxes[0].cx === b.cx) g.boxes.push(b);
    else out.push({ ring: b.ring, boxes: [b] });
  }
  return out.map(({ ring: ring2, boxes: bs }) => {
    const x0 = Math.min(...bs.map((b) => b.plan.x)) - PAD, x1 = Math.max(...bs.map((b) => b.plan.x + b.plan.w)) + PAD + STRIP;
    const y0 = Math.min(...bs.map((b) => b.plan.y)) - PAD, y1 = Math.max(...bs.map((b) => b.plan.y + b.plan.d)) + PAD;
    return { ...ring2, plan: { x: x0, y: y0, w: x1 - x0, d: y1 - y0, r: 10 } };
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
var LANE = 128;
var STEP = 38;
var LEAD = 30;
function flowLayout(map, flow) {
  const sizes = sizesOf(map.parts), ids = [...new Set(flow.steps.flatMap((s) => [s.from, s.to]))];
  const parts = ids.flatMap((id) => map.parts.find((p) => p.id === id) ?? []);
  const boxes = parts.map((p, i) => {
    const size = sizes.get(p.id) ?? 1, s = SIDE[size], cx = (i - (parts.length - 1) / 2) * LANE;
    return { ...p, key: p.id, label: p.name, ring: { key: p.id, name: p.name }, plan: { x: cx - s / 2, y: -s / 2, w: s, d: s, r: 5 }, h: TALL[size], cx, cy: 0 };
  });
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const steps = flow.steps.flatMap((s) => {
    const a = byId.get(s.from), b = byId.get(s.to);
    return a && b ? [{ a, b, what: s.what }] : [];
  });
  const row2 = (n) => SIDE[3] / 2 + LEAD + n * STEP, end = row2(steps.length) + STEP / 2;
  const first = steps[0]?.a, lead = first && first.cx - LANE / 2;
  const P = fitProjection([...boxes.flatMap((b) => [...boxCorners(b.plan, 0, b.h), [b.cx, end, 0]]), [lead ?? 0, row2(0), 0]], W, H, { pad: 30, azimuth: 40 });
  const at = (p) => iso(p, P);
  const svg2 = [], notes = [];
  const arrow = (x0, x1, y) => {
    const s = Math.sign(x1 - x0) || 1;
    svg2.push(lineSvg(lineOnTop([x0, y], [x1, y], 0, P) + onTop([[x1 - s * 7, y - 3.5], [x1, y], [x1 - s * 7, y + 3.5]], 0, P), { tone: "lit", className: "arch-step" }));
  };
  for (const b of boxes) svg2.push(lineSvg(lineOnTop([b.cx, b.plan.y + b.plan.d], [b.cx, end], 0, P), { tone: "mid", className: "arch-lane" }));
  if (first && lead !== void 0) {
    arrow(lead, first.cx, row2(0));
    if (flow.starts) notes.push({ at: at([(lead + first.cx) / 2, row2(0), 0]), text: flow.starts });
  }
  steps.forEach(({ a, b, what }, i) => {
    const y = row2(i + 1);
    if (a !== b) arrow(a.cx, b.cx, y);
    svg2.push(lineSvg(ring(a.cx, y, 2.2, 0, P, 12), { tone: "lit", className: "arch-step" }));
    notes.push({ at: at([(a.cx + b.cx) / 2, y, 0]), n: i + 1, text: what });
  });
  return { wired: false, links: [], flow: { svg: svg2.join(""), notes }, boxes, byId, P, at };
}
function depsCols(map, deps2) {
  const outside = new Set(map.parts.filter((p) => p.kind === "outside").map((p) => p.id)), pkgs = packagesOf(deps2, map);
  const links = [
    ...map.links.filter((l) => outside.has(l.from) !== outside.has(l.to)),
    ...pkgs.flatMap((p) => p.parts.map((part) => ({ from: part, to: p.id, how: "imports", what: p.about || p.name, ...p.at ? { at: p.at } : {} })))
  ];
  const used = new Set(links.flatMap((l) => [l.from, l.to])), cols = systemCols({ ...map, parts: map.parts.filter((p) => used.has(p.id)) });
  const ring2 = { key: "pkg", name: "Packages", ...deps2.more ? { where: `${deps2.more} more` } : {} };
  const packages = colsOf("pkg", pkgs.map((p) => ({
    part: { id: p.id, name: p.name, kind: "code", about: p.about, paths: [] },
    key: p.id,
    label: p.name,
    ...p.v ? { under: p.v } : {},
    ring: ring2,
    size: p.parts.length >= 4 ? 3 : p.parts.length >= 2 ? 2 : 1
  })));
  return { cols: [...cols.filter((c) => c.set !== "outside"), ...cols.filter((c) => c.set === "outside"), ...packages], links };
}
function layoutOf(map, shape2 = "system", flowId2, deps2) {
  const flow = shape2 === "flow" ? map.flows.find((f) => f.id === flowId2) : void 0;
  if (flow) return flowLayout(map, flow);
  const leans = shape2 === "deps" && deps2 ? depsCols(map, deps2) : void 0;
  const boxes = boxesOf(leans ? leans.cols : shape2 === "folders" ? folderCols(map) : systemCols(map));
  const P = fitProjection(boxes.length ? boxes.flatMap((b) => [...boxCorners(b.plan, 0, b.h), [b.cx, b.cy + ROW / 2 + 10, 0]]) : [[0, 0, 0]], W, H, { pad: 30, azimuth: 40 });
  return { wired: shape2 === "system", links: leans ? leans.links : shape2 === "system" ? map.links : [], boxes, byId: new Map(boxes.map((x) => [x.id, x])), P, at: (p) => iso(p, P) };
}
function floorSvg(L, reach) {
  const groups = L.flow ? [] : groupsOf(L.boxes), out = [];
  out.push(lineSvg(gridOf(L.boxes, L.P, reach), { tone: "faint", className: "arch-grid" }));
  const step = HATCH / ACTUAL, wide = HATCH_W / ACTUAL;
  out.push(`<defs>${KINDS.map((r) => `<pattern id="arch-hatch-${r}" data-kind="${r}" patternUnits="userSpaceOnUse" width="${step}" height="${step}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${step}" class="arch-hatch-line" stroke-width="${wide}"/></pattern>`).join("")}</defs>`);
  for (const g of groups) {
    const fits = Math.max(4, Math.floor((g.plan.d - 14) / (6 * 0.56)));
    const role = g.name.length > fits ? `${g.name.slice(0, fits - 1)}\u2026` : g.name, place = g.where && g.where[0].toUpperCase() + g.where.slice(1);
    const where = place?.toLowerCase() === role.toLowerCase() ? void 0 : place;
    const one2 = !where || (role.length + where.length + 5) * 6 * 0.56 <= g.plan.d - 14;
    const name = `${esc(role)}${where ? one2 ? `<tspan class="is-where">  \xB7  ${esc(where)}</tspan>` : `<tspan class="is-where" x="0" dy="6.8" font-size="5.2">${esc(where)}</tspan>` : ""}`;
    out.push(`<g${g.kind ? ` data-kind="${g.kind}"` : ""}><path class="arch-group" d="${planOutline(g.plan, 0, L.P, 6)}"/><text class="arch-group-name" transform="${topMatrix([g.plan.x + g.plan.w - (one2 ? 5 : 10), g.plan.y + g.plan.d - 7], 0, L.P, "y")}" font-size="6">${name}</text></g>`);
  }
  return out.join("");
}
function partsSvg(L) {
  const out = [];
  L.links.forEach((l, i) => {
    const a = L.byId.get(l.from), b = L.byId.get(l.to);
    if (!a || !b) return;
    const d = rounded(wireOf(a, b, i).map((p) => L.at(p)), 5);
    const lines = [
      lineSvg(d, { tone: "mid", className: "arch-rest" }),
      lineSvg(d, { tone: "mid", dotted: true, className: "arch-rest is-used" }),
      lineSvg(d, { tone: "lit", className: "arch-lit" }),
      lineSvg(d, { tone: "lit", dotted: true, className: "arch-lit is-used" })
    ].join("");
    out.push(`<g class="arch-link${l.at ? "" : " is-guess"}" data-link="${i}"><path class="arch-hit" data-link="${i}" d="${d}"/>${lines}</g>`);
  });
  if (L.flow) out.push(L.flow.svg);
  const order = [...L.boxes].sort((a, b) => depthOf([a.cx, a.cy, 0], L.P) - depthOf([b.cx, b.cy, 0], L.P));
  for (const b of order) {
    const paths = slabOf(b.plan, 0, b.h, L.P, 4);
    const hatch = paths.shades.map((d, i) => d && i < 2 ? `<path class="arch-hatch" d="${d}"/>` : "").join("");
    const crease = paths.crease ? `<path class="iso-line iso-crease" data-tone="mid" d="${paths.crease}"/>` : "";
    const lit = lineSvg(paths.outline, { tone: "lit", className: "arch-lit" });
    out.push(`<g data-kind="${b.kind}" data-part="${esc(b.id)}" data-key="${esc(b.key)}" class="arch-part"><g class="iso-solid"><path class="iso-fill" d="${paths.fill}"/>${hatch}${crease}<path class="iso-line iso-edge" data-tone="mid" d="${paths.outline}"/>${lit}</g></g>`);
  }
  return out.join("");
}
var MARKS = ["decisions", "weak", "rules"];
function marksOf(map, what, boxes) {
  const found = what === "decisions" ? map.decisions.map((d) => ({ part: d.part, file: d.at.file })) : what === "weak" ? map.weak.map((w) => ({ part: w.part, file: w.at.file })) : map.rules.flatMap((r) => r.parts.map((part) => ({ part, file: r.at.file })));
  const out = /* @__PURE__ */ new Map();
  for (const f of found) {
    const mine = boxes.filter((b) => b.id === f.part);
    const holds = (b) => b.dir !== void 0 && (b.dir === "." ? !f.file.includes("/") : f.file === b.dir || f.file.startsWith(`${b.dir}/`));
    const hit = mine.filter(holds).sort((a, b) => b.dir.length - a.dir.length)[0] ?? mine[0];
    if (hit) out.set(hit.key, (out.get(hit.key) ?? 0) + 1);
  }
  return out;
}
function midOf(L, a, b, n) {
  const w = wireOf(a, b, n);
  return L.at([(w[2][0] + w[3][0]) / 2, (w[2][1] + w[3][1]) / 2, 0]);
}
function halfwayOf(L, a, b, n) {
  const w = wireOf(a, b, n), len = (i) => Math.hypot(w[i + 1][0] - w[i][0], w[i + 1][1] - w[i][1]);
  let left = w.slice(1).reduce((sum, _, i) => sum + len(i), 0) / 2;
  for (let i = 0; i < w.length - 1; i++) {
    const l = len(i);
    if (left <= l && l > 0) {
      const u = left / l;
      return L.at([w[i][0] + (w[i + 1][0] - w[i][0]) * u, w[i][1] + (w[i + 1][1] - w[i][1]) * u, 0]);
    }
    left -= l;
  }
  return midOf(L, a, b, n);
}

// src/view.ts
var LEAST = ACTUAL * 0.5;
var MOST = ACTUAL * 4;
var ROOMY = ACTUAL * 1.5;
var CLOSE = ACTUAL * 2;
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
function createView(stage2, svg2, tags2, onMove2, trackpad) {
  const v = { cx: W / 2, cy: H / 2, s: ACTUAL };
  let bounds = { x: 0, y: 0, w: W, h: H };
  const box = { w: 0, h: 0 };
  let auto = true, dragged = false, framed = false;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let shown = "";
  const show2 = () => {
    const x = v.cx - box.w / 2 / v.s, y = v.cy - box.h / 2 / v.s;
    const now = `${x} ${y} ${v.s} ${box.w} ${box.h}`;
    if (now === shown) return;
    shown = now;
    if (box.w && box.h) svg2.setAttribute("viewBox", `${x} ${y} ${box.w / v.s} ${box.h / v.s}`);
    svg2.setAttribute("width", String(box.w));
    svg2.setAttribute("height", String(box.h));
    tags2.style.setProperty("--vx", String(x));
    tags2.style.setProperty("--vy", String(y));
    tags2.style.setProperty("--s", String(v.s));
    onMove2?.();
  };
  const span = (lo, whole, shown2) => shown2 >= whole ? [lo + whole / 2, lo + whole / 2] : [lo + shown2 / 2, lo + whole - shown2 / 2];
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
  let ax = null, ay = null, zm = null, frame2 = 0, fitFrame = 0;
  const run = () => {
    if (!frame2) frame2 = requestAnimationFrame(tick);
  };
  const stopAll = () => {
    ax = ay = zm = null;
    cancelAnimationFrame(frame2);
    cancelAnimationFrame(fitFrame);
    frame2 = fitFrame = 0;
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
      const e = Math.exp(-t / z.tau), raw = z.l0 + z.v0 * z.tau * (1 - e), vel2 = z.v0 * e, shown2 = resist(raw, lo, hi);
      setZoom(Math.exp(shown2));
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
    frame2 = 0;
    if (zm) {
      zm = zoomFrame(zm, now);
      if (!zm) rest();
    }
    const r = lims(), d = page();
    if (ax) ax = axisFrame(ax, "cx", r.x, d.x, now);
    if (ay) ay = axisFrame(ay, "cy", r.y, d.y, now);
    show2();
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
    else show2();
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
    show2();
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
    else show2();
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
    framed = false;
    paceStop();
    zm = ax = ay = null;
    clearTimeout(restTimer);
    clearTimeout(zoomTimer);
    clearTimeout(pinchTimer);
    anchor = { x, y };
    const [lo, hi] = zl(), l = stepZoom(Math.log(v.s), k, lo, hi);
    setZoom(Math.exp(l));
    show2();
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
    if (fitFrame) {
      cancelAnimationFrame(fitFrame);
      fitFrame = 0;
      auto = false;
    }
    framed = false;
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
    else show2();
  };
  let drag = null;
  const down = (e) => {
    if (e.button !== 0 || e.target.closest("[data-still]")) return;
    if (fitFrame) auto = false;
    dragged = false;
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
    if (!(e.buttons & 1)) {
      drag = null;
      stage2.classList.remove("is-dragging");
      return;
    }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      framed = false;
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
    show2();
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
  const easeTo = (goal, animate, ms) => {
    stopAll();
    if (!animate || reduce.matches) {
      Object.assign(v, goal);
      show2();
      return;
    }
    const from = { ...v }, t0 = performance.now();
    const step = (now) => {
      const u = Math.min(1, (now - t0) / ms), e = 1 - (1 - u) ** 3;
      Object.assign(v, {
        s: Math.exp(Math.log(from.s) + (Math.log(goal.s) - Math.log(from.s)) * e),
        cx: from.cx + (goal.cx - from.cx) * e,
        cy: from.cy + (goal.cy - from.cy) * e
      });
      show2();
      fitFrame = u < 1 ? requestAnimationFrame(step) : 0;
    };
    fitFrame = requestAnimationFrame(step);
  };
  const fit = (animate) => {
    auto = true;
    framed = false;
    easeTo({ s: fitOf(), cx: bounds.x + bounds.w / 2, cy: bounds.y + bounds.h / 2 }, animate, 320);
  };
  const frameOn = (b) => {
    if (!box.w || !box.h || b.w <= 0 || b.h <= 0) return;
    const s = clamp(Math.min(box.w / b.w, box.h / b.h) * 0.72, fitOf(), CLOSE);
    const rx = span(bounds.x, bounds.w, box.w / s), ry = span(bounds.y, bounds.h, box.h / s);
    auto = false;
    framed = true;
    easeTo({ s, cx: clamp(b.x + b.w / 2, rx[0], rx[1]), cy: clamp(b.y + b.h / 2, ry[0], ry[1]) }, true, 420);
  };
  const zoomKey = (factor) => {
    auto = false;
    framed = false;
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
    show2();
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
    frame: frameOn,
    unframe() {
      if (framed) fit(true);
    },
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
var WIDE = { least: 260, most: 560, first: 320 };
var hashOf = (project) => {
  let h = 2166136261;
  for (let i = 0; i < project.length; i++) h = Math.imul(h ^ project.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
};
var keyOf = (project) => `map:${hashOf(project)}`;
var depsKeyOf = (project) => `deps:${hashOf(project)}`;
var uiOf = (raw) => {
  const o = raw && typeof raw === "object" ? raw : {};
  return {
    filter: o.filter === "all" || HARNESSES.includes(o.filter) ? o.filter : "all",
    selected: typeof o.selected === "string" ? o.selected : null,
    collapsed: o.collapsed === true,
    brief: o.brief === true,
    hidden: o.hidden === true,
    wide: typeof o.wide === "number" && o.wide >= WIDE.least && o.wide <= WIDE.most ? Math.round(o.wide) : WIDE.first
  };
};
var indexOf = (raw) => Array.isArray(raw) ? raw.filter((x) => !!x && typeof x === "object" && x.v === 2 && typeof x.project === "string" && typeof x.at === "number") : [];
var $ = (sel) => document.querySelector(sel);
var app = $(".app");
var side = $(".side");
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
var ui = { filter: "all", selected: null, collapsed: false, brief: false, hidden: false, wide: WIDE.first };
var projects = [];
var index = [];
var saved = /* @__PURE__ */ new Map();
var deps = /* @__PURE__ */ new Map();
var building = null;
var problem = /* @__PURE__ */ new Map();
var shape = "system";
var flowId = null;
var show = null;
var MARK_NAME = { decisions: "Decisions", weak: "Weak spots", rules: "Rules" };
var menuOpen = null;
var SHAPE_NAME = { system: ["System", "How it runs"], folders: ["Folders", "Where the code is"], deps: ["Dependencies", "What it leans on"], flow: ["Flow", "Step by step"] };
var depsOn = () => deps.get(ui.selected ?? "") ?? null;
var shapeKey = () => shape === "flow" ? `flow:${flowId}` : shape === "deps" ? `deps:${depsOn()?.at}` : shape;
var layout = null;
var readFor = null;
var shownFor = null;
var hover = null;
var hoverLink = null;
var picked = null;
var open = null;
var lists = /* @__PURE__ */ new Set();
var listsFor = "";
var moving = 0;
var pointer = null;
function onMove() {
  if (!moving) stage.classList.add("is-moving");
  clearTimeout(moving);
  moving = window.setTimeout(() => {
    moving = 0;
    stage.classList.remove("is-moving");
    if (pointer) point(document.elementFromPoint(pointer.x, pointer.y));
  }, 140);
}
var view = createView(stage, svg, tags, onMove, typeof lobby.onTrackpad === "function" ? (cb) => lobby.onTrackpad(cb) : void 0);
var saveUi = () => void lobby.state.set("ui", { ...ui }).catch(() => void 0);
var current = () => projects.find((p) => p.id === ui.selected) ?? null;
var folderOf = (p) => (p.places.find((x) => !x.worktree) ?? p.places[0])?.folder ?? p.id;
var shortPath = (f) => f.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");
var ago = (at) => {
  const m = Math.max(0, Math.round((Date.now() - at) / 6e4));
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
async function mapFor(p) {
  if (!deps.has(p.id)) {
    const got2 = keptDepsOf(await lobby.state.get(depsKeyOf(p.id)).catch(() => void 0));
    if (!deps.has(p.id)) deps.set(p.id, got2 && got2.project === p.id ? got2 : null);
  }
  if (saved.has(p.id)) return saved.get(p.id) ?? null;
  const got = savedOf(await lobby.state.get(keyOf(p.id)).catch(() => void 0));
  const s = got && got.project === p.id ? got : null;
  saved.set(p.id, s);
  return s;
}
var onStage = () => {
  const p = current();
  return p && saved.get(p.id) || null;
};
var filterOpen = false;
function drawFilter() {
  const present = HARNESSES.filter((h) => projects.some((p) => p.harnesses.includes(h)));
  seg.replaceChildren();
  seg.hidden = present.length === 0;
  const b = el("button", `c-selector outline full${filterOpen ? " on" : ""}`);
  b.type = "button";
  b.setAttribute("aria-haspopup", "menu");
  b.setAttribute("aria-expanded", String(filterOpen));
  b.setAttribute("aria-label", `Agent: ${FILTER_NAME(ui.filter)}`);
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
    mi.append(el("span", "name", FILTER_NAME(f)), on ? icon("tick", 14) : el("span", "tick-space"));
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
  const within = seg.contains(document.activeElement);
  drawFilter();
  if (within) seg.querySelector(".c-selector")?.focus();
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
    const row2 = el("button", `c-row${p.id === ui.selected ? " on" : ""}`);
    row2.type = "button";
    if (p.id === ui.selected) row2.setAttribute("aria-current", "true");
    row2.title = folderOf(p);
    row2.append(el("span", "grow", p.name));
    if (building?.project === p.id) row2.append(spinner());
    else {
      const kept = index.find((x) => x.project === p.id);
      if (kept) row2.append(el("span", "trail", count(kept.parts, "part")));
    }
    row2.addEventListener("click", () => select(p.id));
    list2.append(row2);
  }
}
async function select(id) {
  if (ui.selected === id) return;
  ui.selected = id;
  picked = null;
  open = null;
  menuOpen = null;
  if (shape === "flow" || shape === "deps") shape = "system";
  saveUi();
  drawList();
  await drawMain();
}
function fold(collapsed) {
  ui.collapsed = collapsed;
  app.classList.toggle("is-folded", collapsed);
  side.inert = collapsed;
  saveUi();
}
$(".fold").addEventListener("click", () => fold(true));
$(".unfold").addEventListener("click", () => fold(false));
var grip = $(".grip");
function hidePanel(hidden) {
  ui.hidden = hidden;
  if (!hidden && lists.size) {
    lists = /* @__PURE__ */ new Set();
    redraw();
  }
  app.classList.toggle("is-bare", hidden);
  card.inert = hidden;
  saveUi();
}
function widen(px) {
  ui.wide = Math.round(Math.max(WIDE.least, Math.min(WIDE.most, app.clientWidth - 360, px)));
  app.style.setProperty("--card-w", `${ui.wide}px`);
}
grip.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  grip.setPointerCapture(e.pointerId);
  app.classList.add("is-sizing");
  const move = (m) => widen(app.getBoundingClientRect().right - m.clientX);
  const up = () => {
    grip.removeEventListener("pointermove", move);
    app.classList.remove("is-sizing");
    saveUi();
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("lostpointercapture", up, { once: true });
});
grip.addEventListener("dblclick", () => {
  widen(WIDE.first);
  saveUi();
});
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
    showEmpty(projects.length ? [el("h2", "", "Pick a project"), "Its map shows here."] : noProjects());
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
  const layer = el("span", "layer");
  layer.hidden = true;
  title.append(layer);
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
    const row2 = el("div", "reading");
    const [doing, under] = readingText();
    row2.append(spinner(), el("span", "tick", doing));
    showEmpty([row2, el("p", "step", under), button("Cancel", "", cancel)]);
    return;
  }
  if (!s) {
    clearMap();
    const parts = [el("h2", "", "No map yet"), "Build it now? It uses your default agent and only reads the project."];
    if (trouble) {
      const t = el("p", "trouble", trouble.text);
      t.setAttribute("role", "alert");
      parts.push(t);
    }
    parts.push(trouble?.allow ? button("Allow", "primary", () => allow(p)) : button("Build map", "primary", () => build(p)));
    showEmpty(parts);
    return;
  }
  drawActs();
  drawMap(p, s);
}
function menuOf(key, glyph, title, label, lit, items) {
  const isOpen = menuOpen === key, wrap = el("div", "layers"), b = el("button", `c-ibtn${isOpen || lit ? " is-hover" : ""}`);
  b.type = "button";
  b.title = title;
  b.dataset.menu = key;
  b.setAttribute("aria-label", label);
  b.setAttribute("aria-haspopup", "menu");
  b.setAttribute("aria-expanded", String(isOpen));
  b.append(icon(glyph, 16));
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    menuOpen = isOpen ? null : key;
    drawActs();
    if (menuOpen) acts.querySelector(".mi.on")?.focus();
  });
  wrap.append(b);
  if (!isOpen) return wrap;
  const menu = el("div", "c-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", title);
  for (const it of items) {
    if (it === "line") {
      menu.append(el("hr"));
      continue;
    }
    const mi = el("button", `mi${it.on ? " on" : ""}`);
    mi.type = "button";
    mi.setAttribute("role", "menuitemradio");
    mi.setAttribute("aria-checked", String(it.on));
    mi.append(el("span", "name", it.name), el("span", "k", it.says), it.on ? icon("tick", 14) : el("span", "tick-space"));
    mi.addEventListener("click", it.go);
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
  wrap.append(menu);
  return wrap;
}
function drawActs() {
  const p = current(), s = p ? saved.get(p.id) : null, there = !!p && !!s && building?.project !== p.id;
  const flow = s && shape === "flow" ? s.map.flows.find((f) => f.id === flowId) : void 0;
  if (shape === "flow" && s && !flow) shape = "system";
  const leans = p ? deps.get(p.id) : null;
  if (shape === "deps" && !leans && building?.project !== p?.id) shape = "system";
  const layer = head.querySelector(".layer");
  if (layer) {
    layer.textContent = [shape === "system" ? "" : flow ? `Flow \xB7 ${flow.name}` : SHAPE_NAME[shape][0], show ? MARK_NAME[show] : ""].filter(Boolean).join(" \xB7 ");
    layer.hidden = !there || !layer.textContent;
  }
  if (!there || !s) {
    acts.replaceChildren();
    return;
  }
  const maps = menuOf("maps", "layers", "Maps", `Map: ${flow ? flow.name : SHAPE_NAME[shape][0]}`, false, [
    // (what it depends on is read the first time it is picked: the menu says so until it has been)
    ...SHAPES2.filter((sh) => sh !== "flow").map((sh) => ({ name: SHAPE_NAME[sh][0], says: sh === "deps" && !leans ? "Reads the project" : SHAPE_NAME[sh][1], on: sh === shape, go: () => showShape(sh) })),
    ...s.map.flows.length ? ["line"] : [],
    ...s.map.flows.map((f) => ({ name: f.name, says: SHAPE_NAME.flow[0], on: f === flow, go: () => showShape("flow", f.id) }))
  ]);
  const counts = menuOf("show", "eye", "Show on the map", `Show on the map: ${show ? MARK_NAME[show] : "nothing"}`, !!show, [
    { name: "Nothing", says: "", on: !show, go: () => showMarks(null) },
    "line",
    ...MARKS.map((m) => ({ name: MARK_NAME[m], says: String(s.map[m].length), on: m === show, go: () => showMarks(m) }))
  ]);
  const panel = el("button", "c-ibtn show");
  panel.type = "button";
  panel.title = "Show panel";
  panel.setAttribute("aria-label", "Show panel");
  panel.append(icon("panel", 16));
  panel.addEventListener("click", () => hidePanel(false));
  acts.replaceChildren(counts, maps, panel);
}
function closeMenu(focus = false) {
  const was = menuOpen;
  if (!was) return;
  menuOpen = null;
  drawActs();
  if (focus) acts.querySelector(`[data-menu="${was}"]`)?.focus();
}
document.addEventListener("click", () => closeMenu());
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenu(acts.contains(document.activeElement));
});
function showMarks(to) {
  menuOpen = null;
  show = to;
  if (to) lists = /* @__PURE__ */ new Set([...lists, to]);
  drawActs();
  acts.querySelector('[data-menu="show"]')?.focus();
  redraw();
}
function showShape(to, flow) {
  const p = current(), s = onStage();
  menuOpen = null;
  shape = to;
  if (to === "flow" && flow) {
    flowId = flow;
    picked = null;
    open = `flow:${flow}`;
    listsFor = `${readFor}|`;
    lists = /* @__PURE__ */ new Set([...lists, "flows"]);
  }
  if (to !== "deps" && picked?.startsWith(PKG)) picked = null;
  if (to === "deps" && p && s && !deps.get(p.id)) {
    void readLeans(p, s);
    return;
  }
  drawActs();
  acts.querySelector('[data-menu="maps"]')?.focus();
  if (p && s) drawMap(p, s);
}
var readingText = () => {
  const secs = building ? Math.round((Date.now() - building.at) / 1e3) : 0;
  if (building?.what === "deps") return [`Reading what it depends on\u2026 ${secs}s`, "One short read: its manifests, and who imports what."];
  const { step, writing } = stepOf(building?.text ?? "");
  const doing = writing ? "Writing the map" : step ? STEPS[step - 1] : "Reading the project";
  return [`${doing}\u2026 ${secs}s`, writing ? "Almost done." : step ? `Step ${step} of ${STEPS.length} \xB7 this usually takes a few minutes.` : "This usually takes a few minutes."];
};
setInterval(() => {
  const tick = document.querySelector(".reading .tick"), under = document.querySelector(".empty .step"), p = current();
  if (!tick || !p || building?.project !== p.id) return;
  const [doing, says] = readingText();
  tick.textContent = doing;
  if (under && under.textContent !== says) under.textContent = says;
}, 1e3);
function noProjects() {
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
  readFor = null;
  shownFor = null;
  marksFor = "";
  svg.removeAttribute("aria-label");
  floor.replaceChildren();
  partsG.replaceChildren();
  tags.replaceChildren();
  tagOf.length = 0;
  card.hidden = true;
  app.classList.remove("has-card");
  cardFor = null;
  framedFor = null;
  hint.hidden = true;
  stage.classList.toggle("is-faded", !!s);
}
function drawMap(p, s) {
  stage.classList.remove("is-faded");
  hint.hidden = false;
  readFor = `${p.id}@${s.at}`;
  const fresh = shownFor !== `${readFor}@${shapeKey()}`;
  if (fresh) {
    layout = layoutOf(s.map, shape, flowId, depsOn());
    shownFor = `${readFor}@${shapeKey()}`;
    floor.innerHTML = floorSvg(layout, 1600);
    partsG.innerHTML = partsSvg(layout);
    tagOf.length = 0;
    tags.replaceChildren();
    for (const b of layout.boxes) {
      const t = el("span", b.under ? "is-two" : "", b.label), [x, y] = layout.at([b.cx, b.cy, b.h]);
      if (b.under) t.append(el("em", "", b.under));
      t.style.setProperty("--x", String(x));
      t.style.setProperty("--y", String(y));
      tagOf.push([b.id, b.key, t]);
      tags.append(t);
    }
    for (const n of layout.flow?.notes ?? []) {
      const t = el("span", "is-note");
      if (n.n) t.append(el("i", "", String(n.n)));
      t.append(document.createTextNode(n.text));
      t.style.setProperty("--x", String(n.at[0]));
      t.style.setProperty("--y", String(n.at[1]));
      tags.append(t);
    }
    linkTag.className = "is-link";
    tags.append(linkTag);
    stepsFor = null;
    svg.setAttribute("aria-label", shape === "deps" ? `What ${p.name} depends on: ${count(layout.boxes.filter((b) => b.id.startsWith(PKG) && b.id !== DEV).length, "package")} and ${count(layout.boxes.filter((b) => b.kind === "outside").length, "outside service")}, with the parts that use them.` : layout.flow ? `${s.map.flows.find((f) => f.id === flowId)?.name ?? "A flow"}: ${count(layout.flow.notes.filter((n) => n.n).length, "step")} through ${count(layout.boxes.length, "part")}.` : layout.wired ? `${s.map.summary} ${count(s.map.parts.length, "part")}, ${count(s.map.links.length, "link")}.` : `${s.map.summary} ${count(layout.boxes.length, "folder")} of ${count(new Set(layout.boxes.map((b) => b.id)).size, "part")}.`);
    hover = null;
    hoverLink = null;
    if (picked && !layout.byId.has(picked) && !s.map.parts.some((x) => x.id === picked)) picked = null;
    if (open && !lightOf(s.map, open)) open = null;
  }
  if (fresh) {
    const b = partsG.getBBox(), pad = 16;
    view.bound({ x: b.x - pad, y: b.y - pad, w: b.width + pad * 2, h: b.height + pad * 2 });
    view.fit(false);
    framedFor = `${shownFor}||`;
  }
  redraw(s);
}
var framedFor = null;
function frame(parts) {
  const want = parts ? new Set(parts) : null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const g of partsG.querySelectorAll(".arch-part")) {
    if (!want?.has(g.dataset.part)) continue;
    const b = g.getBBox();
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  }
  if (x1 > x0) view.frame({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  else view.unframe();
}
function lightOf(map, key) {
  const at = key.indexOf(":"), what = key.slice(0, at), id = key.slice(at + 1);
  if (what === "flow") {
    const f = map.flows.find((x) => x.id === id);
    if (!f) return null;
    const links = /* @__PURE__ */ new Map(), parts2 = /* @__PURE__ */ new Set();
    f.steps.forEach((s, n) => {
      const along = (a, b) => map.links.findIndex((l) => l.from === a && l.to === b);
      const i = along(s.from, s.to) >= 0 ? along(s.from, s.to) : along(s.to, s.from);
      if (i >= 0) links.set(i, [...links.get(i) ?? [], n + 1]);
      parts2.add(s.from).add(s.to);
    });
    return { links, parts: parts2, hot: false };
  }
  const on = what === "decision" ? map.decisions.find((x) => x.id === id)?.part : what === "weak" ? map.weak.find((x) => x.id === id)?.part : void 0;
  const parts = what === "rule" ? map.rules.find((x) => x.id === id)?.parts : on ? [on] : void 0;
  return parts ? { links: /* @__PURE__ */ new Map(), parts: new Set(parts), hot: true } : null;
}
var tagOf = [];
var marks = null;
var marksFor = "";
var linkTag = el("span", "is-link");
var stepsFor = null;
var cardFor = null;
function redraw(s = onStage()) {
  if (!layout || !s) return;
  const L = layout, focus = picked ?? hover, links = L.links;
  const joined = picked ? /* @__PURE__ */ new Set([picked, ...links.filter((l2) => l2.from === picked || l2.to === picked).flatMap((l2) => [l2.from, l2.to])]) : null;
  const mine = (l2) => !picked || l2.from === picked || l2.to === picked;
  const lit = !picked && open ? lightOf(s.map, open) : null;
  const anyFocus = hoverLink !== null || !!focus || !!lit;
  for (const g of partsG.querySelectorAll(".arch-link")) {
    const i = Number(g.dataset.link), l2 = links[i];
    const near = lit ? L.wired && lit.links.has(i) || hoverLink === i : hoverLink !== null ? hoverLink === i : !!focus && (l2.from === focus || l2.to === focus), on = near && mine(l2);
    g.classList.toggle("is-on", on);
    g.classList.toggle("is-dim", anyFocus && !on);
    g.classList.toggle("is-used", !lit && !!focus && l2.to === focus);
    g.classList.toggle("is-off", !mine(l2));
  }
  const kept = joined ?? lit?.parts ?? null;
  if (marksFor !== `${shownFor}|${show}`) {
    marksFor = `${shownFor}|${show}`;
    marks = show ? marksOf(s.map, show, L.boxes) : null;
    for (const [, key2, t] of tagOf) {
      t.querySelector("i.n")?.remove();
      const n = marks?.get(key2);
      if (n) t.insertBefore(el("i", "n", String(n)), t.querySelector("em"));
    }
  }
  const back = (id, key2) => kept ? !kept.has(id) : !!marks && !marks.has(key2);
  for (const g of partsG.querySelectorAll(".arch-part")) {
    const id = g.dataset.part;
    g.classList.toggle("is-hot", id === focus || id === picked || !!lit?.hot && lit.parts.has(id));
    g.classList.toggle("is-dim", back(id, g.dataset.key));
  }
  for (const [id, key2, t] of tagOf) {
    t.classList.toggle("is-on", id === picked);
    t.classList.toggle("is-hot", id === focus && id !== picked || !!lit?.hot && lit.parts.has(id));
    t.classList.toggle("is-dim", back(id, key2));
  }
  const stepKey = L.wired && lit?.links.size ? open : null;
  if (stepKey !== stepsFor) {
    stepsFor = stepKey;
    for (const t of tags.querySelectorAll(".is-step")) t.remove();
    for (const [i, ns] of lit?.links ?? []) {
      const l2 = links[i], a2 = L.byId.get(l2.from), b2 = L.byId.get(l2.to);
      if (!a2 || !b2) continue;
      const t = el("span", "is-step", ns.join(" \xB7 ")), [x, y] = halfwayOf(L, a2, b2, i);
      t.style.setProperty("--x", String(x));
      t.style.setProperty("--y", String(y));
      tags.append(t);
    }
  }
  const l = hoverLink !== null ? links[hoverLink] : void 0, a = l && L.byId.get(l.from), b = l && L.byId.get(l.to);
  if (l && a && b) {
    const [x, y] = midOf(L, a, b, hoverLink);
    linkTag.replaceChildren(el("i", "", `${l.how}${l.at ? "" : " \xB7 a guess"}`), el("b", "", l.what || l.how), el("em", "", `${a.name} \u2192 ${b.name}`));
    linkTag.style.setProperty("--x", String(x));
    linkTag.style.setProperty("--y", String(y));
  }
  linkTag.classList.toggle("is-shown", !!(l && a && b));
  const part = picked ? s.map.parts.find((x) => x.id === picked) : void 0, leans = depsOn();
  const pkg = picked?.startsWith(PKG) && leans ? packagesOf(leans, s.map).find((x) => x.id === picked) : void 0, lighted = `${shownFor}|${picked ?? ""}|${open ?? ""}`;
  if (lighted !== framedFor) {
    framedFor = lighted;
    frame(shape === "flow" && !picked && open === `flow:${flowId}` ? null : joined ?? lit?.parts ?? null);
  }
  const subject = `${readFor}|${picked ?? ""}`;
  if (subject !== listsFor) {
    listsFor = subject;
    lists = /* @__PURE__ */ new Set([...show ? [show] : [], ...pkg ? ["used"] : []]);
  }
  const p = current(), built = `Built ${ago(s.at)}`, trouble = p ? problem.get(p.id)?.text : void 0;
  const key = `${lighted}|${[...lists].join(",")}|${built}|${trouble ?? ""}`;
  card.hidden = false;
  app.classList.add("has-card");
  if (key === cardFor) return;
  const turned = cardFor?.split("|")[1] !== (picked ?? "");
  cardFor = key;
  const gaps = judge(s.map).problems;
  const acts2 = {
    open,
    go: (id) => {
      picked = id;
      redraw();
    },
    // (while a flow is drawn, opening another flow's row draws that one)
    toggle: (k) => {
      open = open === k ? null : k;
      if (shape !== "flow" || !open?.startsWith("flow:") || open === `flow:${flowId}` || !p) {
        redraw();
        return;
      }
      flowId = open.slice(5);
      drawActs();
      drawMap(p, s);
    },
    lists,
    fold: (k) => {
      lists = new Set(lists);
      if (!lists.delete(k)) lists.add(k);
      redraw();
    },
    hide: () => hidePanel(true),
    ...p ? { again: () => void build(p, gaps), rebuild: () => void build(p) } : {}
  };
  const of = { folder: p ? folderOf(p) : "", short: p ? shortPath(folderOf(p)) : "", built, ...trouble ? { trouble } : {} };
  const held = card.contains(document.activeElement) ? document.activeElement.dataset.k : void 0;
  card.replaceChildren(...part ? partCard(part, s.map, acts2) : pkg ? packageCard(pkg, s.map, acts2) : projectCard(of, s.map, acts2, gaps, s.moved));
  if (held) card.querySelector(`[data-k="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  if (turned) card.scrollTop = 0;
}
function point(t) {
  const part = svg.contains(t) ? t.closest(".arch-part") : null, hit = svg.contains(t) ? t.closest(".arch-hit") : null;
  const h = part?.dataset.part ?? null, l = hit ? Number(hit.dataset.link) : null;
  if (h !== hover || l !== hoverLink) {
    hover = h;
    hoverLink = l;
    redraw();
  }
}
svg.addEventListener("pointerover", (e) => {
  if (!moving) point(e.target);
});
stage.addEventListener("pointermove", (e) => {
  pointer = { x: e.clientX, y: e.clientY };
}, { passive: true });
stage.addEventListener("pointerleave", () => {
  pointer = null;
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
  if (!t.isConnected || t.closest("[data-still]")) return;
  const to = t.closest(".arch-part")?.dataset.part ?? pressed;
  if (!to && !picked) open = null;
  picked = to;
  pressed = null;
  redraw();
});
window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !picked && !open) return;
  if (picked) picked = null;
  else open = null;
  redraw();
});
async function build(p, refused) {
  if (building?.project === p.id) return;
  if (building) {
    problem.set(p.id, { text: `Wait for ${projects.find((x) => x.id === building.project)?.name ?? "the other"} map to finish.`, allow: false });
    await drawMain();
    return;
  }
  const folder = folderOf(p), before = saved.get(p.id) ?? null;
  problem.delete(p.id);
  building = { project: p.id, what: "map", at: Date.now(), text: "" };
  const run = building;
  const started = await lobby.agent.run(
    { prompt: promptFor(folder, { again: !!before, ...refused?.length ? { refused } : {} }), ...before ? { data: keptForRead(before.map) } : {}, project: folder },
    (e) => {
      if (e.type === "text") {
        run.text += e.text;
        return;
      }
      if (building === run) building = null;
      void finish(p, run.text, e.outcome, before).catch(() => {
        problem.set(p.id, { text: "The agent's answer could not be read as a map. Try again.", allow: false });
        drawList();
        void drawMain();
      });
    }
  ).catch((err) => ({ ok: false, reason: `The build could not start: ${err.message}` }));
  if (!started.ok) {
    if (building === run) building = null;
    problem.set(p.id, { text: started.reason, allow: /switched off/i.test(started.reason) });
  } else run.taskId = started.taskId;
  drawList();
  await drawMain();
}
async function finish(p, text, outcome, before) {
  const map = outcome === "completed" ? readAnswer(text) : void 0;
  if (map) {
    problem.delete(p.id);
    const moved = before ? movedOf(before.map, map) : [];
    const s = { v: 2, project: p.id, name: p.name, at: Date.now(), map, ...moved.length ? { moved } : {} };
    saved.set(p.id, s);
    if (deps.get(p.id)) {
      deps.set(p.id, null);
      void lobby.state.remove(depsKeyOf(p.id)).catch(() => void 0);
    }
    index = [{ v: 2, project: p.id, name: p.name, at: s.at, parts: map.parts.length }, ...index.filter((x) => x.project !== p.id)];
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
async function readLeans(p, s) {
  if (building) {
    shape = "system";
    problem.set(p.id, { text: `Wait for ${building.project === p.id ? "this" : projects.find((x) => x.id === building.project)?.name ?? "the other"} read to finish.`, allow: false });
    await drawMain();
    return;
  }
  const folder = folderOf(p);
  problem.delete(p.id);
  building = { project: p.id, what: "deps", at: Date.now(), text: "" };
  const run = building;
  const ended = async (outcome) => {
    if (building === run) building = null;
    const got = outcome === "completed" ? readDeps(run.text) : void 0;
    if (got) {
      const kept = { v: 1, project: p.id, at: Date.now(), ...got };
      deps.set(p.id, kept);
      await lobby.state.set(depsKeyOf(p.id), kept).catch((err) => {
        problem.set(p.id, { text: `What it depends on is shown but could not be kept: ${err.message}`, allow: false });
      });
    } else if (outcome !== "cancelled") {
      problem.set(p.id, { text: outcome === "failed" ? "The agent stopped before it finished. Pick Dependencies to try again." : "The agent's answer could not be read. Pick Dependencies to try again.", allow: false });
    }
    drawList();
    if (current()?.id === p.id) await drawMain();
  };
  const started = await lobby.agent.run({ prompt: depsPrompt(folder), data: depsData(s.map), project: folder }, (e) => {
    if (e.type === "text") {
      run.text += e.text;
      return;
    }
    void ended(e.outcome);
  }).catch((err) => ({ ok: false, reason: `The read could not start: ${err.message}` }));
  if (!started.ok) {
    if (building === run) building = null;
    problem.set(p.id, { text: started.reason, allow: /switched off/i.test(started.reason) });
  } else run.taskId = started.taskId;
  drawList();
  await drawMain();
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
  app.classList.toggle("is-bare", ui.hidden);
  side.inert = ui.collapsed;
  card.inert = ui.hidden;
  app.style.setProperty("--card-w", `${ui.wide}px`);
  await loadProjects();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !building) void loadProjects();
  });
})();
