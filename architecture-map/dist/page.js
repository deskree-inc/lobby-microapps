// src/read.ts
var KINDS = ["runs", "store", "outside", "code"];
var KIND_NAME = { runs: "Runs", store: "Keeps state", outside: "Outside", code: "Shared code" };
var HOWS = ["calls", "event", "request", "reads", "writes", "starts"];
var WEAK = ["untested", "assumes", "twice", "big"];
var HELD = ["code", "test", "words"];
var AT = '{"file": "<path relative to the project folder>", "line": <number>, "text": "<that line, as it is in the file>"}';
var SHAPE = `{"summary": "<one plain sentence on what the project is>", "files": <code files in the whole project>, "parts": [{"id": "<short-kebab-id>", "name": "<2-3 words>", "kind": "<${KINDS.join(" | ")}>", "where": "<1-3 words: the process, thread or machine it runs in or lives on>", "about": "<one plain sentence>", "starts": "<what starts it, a few words>", "paths": ["<path>"], "files": <code files>, "inside": <how many more things run inside it>, "tooling": true, "at": ${AT}}], "links": [{"from": "<part id>", "to": "<part id>", "how": "<${HOWS.join(" | ")}>", "what": "<what passes, a few words>", "at": ${AT}}], "flows": [{"id": "<id>", "name": "<2-4 words>", "starts": "<the trigger>", "steps": [{"from": "<part id>", "to": "<part id>", "what": "<what happens, a few words>"}]}], "decisions": [{"id": "<id>", "part": "<part id>", "what": "<what was chosen>", "cost": "<what it costs or rules out>", "why": "<the reason>", "told": <true when the project itself gives the reason>, "at": ${AT}}], "weak": [{"id": "<id>", "part": "<part id>", "kind": "<${WEAK.join(" | ")}>", "what": "<one plain sentence>", "at": ${AT}}], "rules": [{"id": "<id>", "what": "<what must stay true>", "parts": ["<part id>"], "held": "<${HELD.join(" | ")}>", "at": ${AT}}]}`;
function promptFor(folder, ask2) {
  return [
    `You map a software project for a person who did not write its code and has to direct the work on it. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    "",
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
    ...ask2.again ? ["A map of this was made before. It is in the data below. Keep the id of every part, flow, decision, weak spot and rule that is still true, change what the code changed, and drop what is gone.", ""] : [],
    ...ask2.refused?.length ? [`Your last answer was refused for these reasons. Put them right: ${ask2.refused.join(" ")}`, ""] : [],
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
var cut = (s, max) => {
  const t = s.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(t) ? t.slice(0, -1) : t;
};
var str = (v, max) => typeof v === "string" ? cut(v.replace(/\s+/g, " ").trim(), max) : "";
var num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : void 0;
var obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : void 0;
var list = (v, max, each) => Array.isArray(v) ? v.map((x) => {
  const o = obj(x);
  return o && each(o);
}).filter((x) => x !== void 0).slice(0, max) : [];
var words = (v, max, len, each = (s) => s) => Array.isArray(v) ? [...new Set(v.map((x) => str(x, len)).filter(Boolean).map(each))].slice(0, max) : [];
var slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
var one = (v, of) => {
  const w = typeof v === "string" ? v.trim().toLowerCase() : v;
  return of.includes(w) ? w : void 0;
};
var outerPaths = (ps) => ps.filter((q) => !ps.some((o) => o !== q && o !== "." && q.startsWith(`${o}/`)));
var tidy = (p) => p.replace(/^\.\//, "").replace(/\/+$/, "") || ".";
function atOf(raw) {
  const o = obj(raw), file = o && tidy(str(o.file, 200)), line2 = o && num(o.line);
  if (!o || !file || file === "." || file.startsWith("/") || file.split("/").includes("..") || !line2) return void 0;
  return { file, line: line2, text: str(o.text, 200) };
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
function flowsOf(raw, max, id, joined) {
  return named(list(raw, max, (x) => {
    const name = str(x.name, 40);
    const steps = list(x.steps, 16, (s) => {
      const from = id(s.from), to = id(s.to);
      return from && to && joined.has(`${from}>${to}`) ? { from, to, what: str(s.what, 100) } : void 0;
    });
    return name && steps.length >= 2 ? { id: slug(str(x.id, 40)) || slug(name), name, starts: str(x.starts, 80), steps } : void 0;
  }), "flow");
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
  const flows = flowsOf(o.flows, 24, id, joined);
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
    const what = str(x.what, 200), at = atOf(x.at), on = [...new Set(words(x.parts, 8, 40).map(id).filter((p) => !!p))];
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
  return { proof: proof2, problems };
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
function holdersOf(m) {
  const kind = new Map(m.parts.map((p) => [p.id, p.kind]));
  const kept = new Set(m.links.filter((l) => l.how === "reads" || l.how === "writes").flatMap((l) => [l.from, l.to]).filter((id) => kind.get(id) === "outside"));
  const holders = new Map(m.parts.filter((p) => p.kind === "store" || kept.has(p.id)).map((p) => [p.id, { part: p, writes: [], reads: [], uses: [] }]));
  const links = m.links.filter((l) => holders.has(l.from) || holders.has(l.to));
  for (const l of links) {
    const h = holders.get(l.to) ?? holders.get(l.from), who = h.part.id === l.to ? l.from : l.to;
    const into = l.how === "writes" ? h.writes : l.how === "reads" ? h.reads : h.uses;
    if (!into.includes(who)) into.push(who);
  }
  return { holders: [...holders.values()], links };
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
var MORE_FLOWS = 6;
function flowsPrompt(folder) {
  return [
    `You find more flows in a software project, for a person who did not write its code and has to direct the work on it. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    "",
    `The data below is one JSON object: the project's map as an earlier read made it. "parts": each part, with its id, kind and the code that makes it. "links": what passes between two parts. "flows": the flows the map already has, by name and steps.`,
    "",
    `Find up to ${MORE_FLOWS} more flows the map does not have: each one thing a person or the system does, followed end to end from its trigger to its last effect, as named steps in order. Look for the triggers first (routes, screens, schedules, commands, events) and pick the ones that matter most to how the project works. Not one already in "flows", not one only a few words apart from one there, and not a piece of one there. Every step goes along one of the links, in either direction, between part ids from the data. A flow the links cannot carry: leave it out. Fewer, or none, is a fine answer when that is all there is.`,
    "",
    "About 20 tool calls, however big the project is. Answer with one JSON object and nothing else, in this shape:",
    '{"flows": [{"id": "<id>", "name": "<2-4 words>", "starts": "<the trigger>", "steps": [{"from": "<part id>", "to": "<part id>", "what": "<what happens, a few words>"}]}]}',
    "Words are plain and short."
  ].join("\n");
}
var flowsData = (m) => JSON.stringify({
  parts: m.parts.map(({ id, name, kind, paths }) => ({ id, name, kind, ...paths.length ? { paths } : {} })),
  links: m.links.map(({ from, to, how, what }) => ({ from, to, how, what })),
  flows: m.flows.map(({ name, steps }) => ({ name, steps: steps.map((s) => `${s.from} \u2192 ${s.to}: ${s.what}`) }))
});
function readFlows(text, m) {
  const ids = new Set(m.parts.map((p) => p.id)), id = (v) => {
    const s = slug(str(v, 40));
    return ids.has(s) ? s : void 0;
  };
  const joined = new Set(m.links.flatMap((l) => [`${l.from}>${l.to}`, `${l.to}>${l.from}`]));
  const route = (f) => f.steps.map((s) => `${s.from}>${s.to}`).join(",");
  const names = new Set(m.flows.map((f) => f.name.toLowerCase())), routes = new Set(m.flows.map(route));
  return answerOf(text, (raw) => {
    const o = obj(raw);
    if (!o || !Array.isArray(o.flows)) return void 0;
    const fresh = flowsOf(o.flows, MORE_FLOWS, id, joined).filter((f) => !names.has(f.name.toLowerCase()) && !routes.has(route(f)));
    return named([...m.flows, ...fresh], "flow").slice(m.flows.length);
  });
}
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
  if (!o || !Array.isArray(o.packages) && Object.keys(o).some((k) => k !== "more" && k !== "dev")) return void 0;
  const seen = /* @__PURE__ */ new Set();
  const packages = list(o.packages, 30, (x) => {
    const name = str(x.name, 80);
    if (!name || name.startsWith("~") || seen.has(name)) return void 0;
    seen.add(name);
    const v = str(x.v, 40), at = atOf(x.at);
    return { name, ...v ? { v } : {}, about: str(x.about, 200), parts: words(x.parts, 24, 40, slug).filter(Boolean), ...at ? { at } : {} };
  });
  const more = num(o.more), dev = num(o.dev);
  return { packages, ...more ? { more } : {}, ...dev ? { dev } : {} };
}
var readDeps = (text) => answerOf(text, depsOf);
function keptDepsOf(raw) {
  const o = obj(raw), deps2 = o?.v === 1 ? depsOf(o) : void 0;
  return o && deps2 && typeof o.project === "string" && typeof o.map === "number" && typeof o.at === "number" ? { v: 1, project: o.project, map: o.map, at: o.at, ...deps2 } : void 0;
}
function packagesOf(d, m) {
  const own = new Set(m.parts.filter((p) => p.kind !== "outside").map((p) => p.id));
  const out = d.packages.map((p) => ({ ...p, id: `${PKG}${p.name}`, parts: p.parts.filter((id) => own.has(id)) })).filter((p) => p.parts.length).sort((a, b) => b.parts.length - a.parts.length);
  const tooling = m.parts.find((p) => p.tooling);
  if (d.dev) out.push({ id: DEV, name: "Build and test tools", about: `${d.dev} ${d.dev === 1 ? "package" : "packages"} used only to build and test.`, parts: tooling ? [tooling.id] : [] });
  return out;
}

// src/code.ts
var ROLES = ["app", "api", "service", "library", "data", "tooling", "infra"];
var ROLE_NAME = { app: "App", api: "API", service: "Service", library: "Library", data: "Data", tooling: "Tooling", infra: "Outside" };
var ROLE_KIND = { app: "runs", api: "runs", service: "runs", library: "code", data: "store", tooling: "runs", infra: "outside" };
var ROLES_SAID = "app (what people open: an app, an extension, a website, a desktop window and its screens), api (the endpoints other parts call: an HTTP API, a worker's routes, an IPC bridge), service (logic this project wrote that runs behind the scenes: sync, jobs, a classifier, a backend), library (shared code the rest imports), data (the project's own stored data: a local database, its schema, files it keeps), tooling (tests, scripts, docs)";
var GIT = "/usr/bin/git";
var listArgs = (folder) => [GIT, "-C", folder, "ls-files", "-co", "--exclude-standard", "-z"];
var PATTERN = [
  `(from|import\\(?|require\\() *['"][^'"]+['"]`,
  `^[ 	]*(from +[.A-Za-z0-9_]+ +import|import +[A-Za-z0-9_.]+)`,
  `"(name|baseUrl)" *: *"[^"]*"`,
  `"[^"]+" *: *\\[ *"[^"]*"`
].join("|");
var SPECS = ["*[jt]s", "*[jt]sx", "*.vue", "*.svelte", "*.astro", "*.py", "*css", "*package.json", "*[jt]sconfig*.json"];
var grepArgs = (folder) => [GIT, "-C", folder, "grep", "-IoEz", "--untracked", PATTERN, "--", ...SPECS];
var NOT_GIT = /not a git repository/i;
var findArgs = (folder) => ["/usr/bin/find", folder, "-mindepth", "1", "(", "-name", "node_modules", "-o", "-name", ".?*", ")", "-prune", "-o", "-type", "f", "-print0"];
var filesOf = (found, folder) => {
  const at = `${folder.replace(/\/+$/, "")}/`;
  return found.split("\0").filter((f) => f.startsWith(at)).map((f) => f.slice(at.length)).join("\0");
};
var bareGrepArgs = (folder) => [GIT, "-C", folder, "grep", "--no-index", "--exclude-standard", "-IoEz", PATTERN, "--", ...SPECS, ":!*node_modules/*", ":!.?*"];
var CODE_EXT = /* @__PURE__ */ new Set(["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "py", "go", "rs", "swift", "kt", "kts", "java", "rb", "php", "cs", "vue", "svelte", "astro", "css", "scss", "sass", "less", "html", "sql", "sh", "m", "mm", "c", "cc", "cpp", "h", "hpp", "dart", "ex", "exs", "scala", "lua", "tf", "graphql", "prisma", "proto"]);
var NOT_OURS = /(^|\/)(node_modules|dist|build|out|\.next|vendor|coverage|__pycache__)\//;
var SERVICES = [
  [/^@supabase\//, "Supabase", "Supabase"],
  [/^(firebase|firebase-admin|firebase_admin)$/, "Firebase", "Google"],
  [/^(stripe|@stripe\/)/, "Stripe", "Stripe"],
  [/^openai$/, "OpenAI API", "OpenAI"],
  [/^(@anthropic-ai\/sdk|anthropic)$/, "Anthropic API", "Anthropic"],
  [/^@anthropic-ai\/claude-agent-sdk$/, "Claude Agent SDK", "this machine"],
  [/^(aws-sdk|@aws-sdk\/|boto3|botocore)/, "AWS", "AWS"],
  [/^@vercel\/(blob|kv|postgres|edge-config)/, "Vercel storage", "Vercel"],
  [/^(pg|postgres|psycopg2?|asyncpg|@neondatabase\/|@vercel\/postgres)$/, "Postgres", "database"],
  [/^(mysql2?|pymysql)$/, "MySQL", "database"],
  [/^(mongodb|mongoose|pymongo)$/, "MongoDB", "database"],
  [/^(redis|ioredis|@upstash\/redis)$/, "Redis", "database"],
  [/^(@prisma\/client)$/, "Database (Prisma)", "database"],
  [/^(drizzle-orm)$/, "Database (Drizzle)", "database"],
  [/^(sqlalchemy)$/, "Database (SQLAlchemy)", "database"],
  [/^(better-sqlite3|sqlite3)$/, "SQLite", "this machine"],
  [/^@sentry\//, "Sentry", "Sentry"],
  [/^sentry_sdk$/, "Sentry", "Sentry"],
  [/^(posthog-js|posthog-node|posthog)$/, "PostHog", "PostHog"],
  [/^resend$/, "Resend", "Resend"],
  [/^@sendgrid\//, "SendGrid", "SendGrid"],
  [/^twilio$/, "Twilio", "Twilio"],
  [/^(@octokit\/|octokit$)/, "GitHub API", "GitHub"],
  [/^@slack\//, "Slack API", "Slack"],
  [/^(googleapis|@google-cloud\/|google\.cloud)/, "Google Cloud", "Google"],
  [/^@clerk\//, "Clerk", "Clerk"],
  [/^(next-auth|@auth\/)/, "Auth.js", "this app"],
  [/^@auth0\//, "Auth0", "Auth0"],
  [/^(keycloak-js|@keycloak\/|keycloak)/, "Keycloak", "Keycloak"],
  [/^algoliasearch$/, "Algolia", "Algolia"],
  [/^@pinecone-database\//, "Pinecone", "Pinecone"],
  [/^@upstash\//, "Upstash", "Upstash"],
  [/^(@kubernetes\/client-node|kubernetes)$/, "Kubernetes API", "Kubernetes"],
  [/^(@temporalio\/|temporalio)/, "Temporal", "Temporal"],
  [/^(kafkajs|confluent_kafka)$/, "Kafka", "Kafka"]
];
var DEPLOYS = [
  [/(^|\/)vercel\.json$/, "Vercel"],
  [/(^|\/)netlify\.toml$/, "Netlify"],
  [/(^|\/)fly\.toml$/, "Fly.io"],
  [/(^|\/)wrangler\.(toml|json|jsonc)$/, "Cloudflare Workers"],
  [/(^|\/)Dockerfile[^/]*$/, "Docker"],
  [/(^|\/)(docker-)?compose\.ya?ml$/, "Docker Compose"],
  [/(^|\/)Chart\.yaml$/, "Kubernetes (Helm)"],
  [/(^|\/)serverless\.ya?ml$/, "AWS Lambda"],
  [/(^|\/)(app\.json|eas\.json)$/, "Expo (phones)"],
  [/\.xcodeproj\//, "Xcode (Apple devices)"],
  [/(^|\/)(electron-builder\.ya?ml|forge\.config\.[jt]s)$/, "Electron (desktop app)"],
  [/(^|\/)\.github\/workflows\//, "GitHub Actions"],
  [/(^|\/)render\.ya?ml$/, "Render"],
  [/(^|\/)railway\.(json|toml)$/, "Railway"],
  [/(^|\/)app\.ya?ml$/, "Google App Engine"]
];
var NOT_ALIAS = /* @__PURE__ */ new Set(["baseUrl", "name", "lib", "types", "typeRoots", "include", "exclude", "files", "references", "extends", "rootDirs", "plugins", "customConditions", "moduleSuffixes"]);
var dirOf = (f) => f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "";
var extOf = (f) => {
  const b = f.slice(f.lastIndexOf("/") + 1), i = b.lastIndexOf(".");
  return i > 0 ? b.slice(i + 1).toLowerCase() : "";
};
function walk(path) {
  const out = [];
  for (const s of path.split("/")) {
    if (!s || s === ".") continue;
    if (s === "..") {
      if (!out.length) return null;
      out.pop();
    } else out.push(s);
  }
  return out.join("/");
}
var join = (...ps) => walk(ps.filter(Boolean).join("/"));
var jsonish = (t) => {
  try {
    return obj(JSON.parse(t.replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1")));
  } catch {
    return void 0;
  }
};
function surveyOf(listed, grepped, cut2) {
  const files = listed.split("\0").filter(Boolean).slice(0, 6e4);
  const code = files.filter((f) => CODE_EXT.has(extOf(f)) && !NOT_OURS.test(f) && !/\.min\.(js|css)$/.test(f));
  const counts = /* @__PURE__ */ new Map(), least = Math.max(code.length < 300 ? 1 : 2, Math.ceil(code.length * 0.01));
  for (const f of code) {
    const s = f.split("/").slice(0, -1);
    for (let d = 1; d <= Math.min(6, s.length); d++) {
      const k = s.slice(0, d).join("/");
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const heavy = (k) => (counts.get(k) ?? 0) >= code.length * 0.2;
  const shown = (k) => {
    const s = k.split("/");
    for (let d = 3; d < s.length; d++) if (!heavy(s.slice(0, d).join("/"))) return false;
    return true;
  };
  const sample = (d) => code.filter((f) => dirOf(f) === d).slice(0, 4).map((f) => f.slice(f.lastIndexOf("/") + 1));
  const dirs = [...counts].filter(([k, n]) => n >= least && shown(k)).sort((a, b) => b[1] - a[1]).slice(0, 160).sort((a, b) => a[0].localeCompare(b[0])).map(([path, n]) => ({ path, files: n, sample: sample(path) }));
  const top = code.filter((f) => !f.includes("/"));
  if (top.length) dirs.unshift({ path: ".", files: top.length, sample: top.slice(0, 4) });
  const deploy = [];
  for (const f of files) for (const [re, means] of DEPLOYS) if (re.test(f) && !deploy.some((d) => d.means === means && dirOf(d.file) === dirOf(f))) {
    deploy.push({ file: f, means });
    break;
  }
  const hits = /* @__PURE__ */ new Map();
  for (const line2 of grepped.split("\n")) {
    const at = line2.indexOf("\0");
    if (at <= 0) continue;
    const f = line2.slice(0, at);
    if (NOT_OURS.test(f)) continue;
    if (!hits.has(f)) hits.set(f, []);
    hits.get(f).push(line2.slice(at + 1));
  }
  const packages = [], aliases = [];
  for (const [f, ms] of hits) {
    const base = f.slice(f.lastIndexOf("/") + 1);
    if (base === "package.json") {
      const name = ms.map((m) => /^"name"\s*:\s*"([^"]+)"$/.exec(m)?.[1]).find(Boolean);
      if (name) packages.push({ name, path: dirOf(f) || "." });
    } else if (/^[tj]sconfig.*\.json$/.test(base)) {
      const j = jsonish(`{${ms.map((m) => m.trimEnd().endsWith('"') && !/^"[^"]+"\s*:\s*\[/.test(m) ? m : `${m}]`).join(",")}}`), at = dirOf(f);
      const baseUrl = typeof j?.baseUrl === "string" ? j.baseUrl : ".";
      for (const [key, v] of Object.entries(j ?? {})) {
        if (NOT_ALIAS.has(key) || !Array.isArray(v) || typeof v[0] !== "string") continue;
        const to = join(at, baseUrl, v[0].replace(/\*.*$/, ""));
        if (to !== null) aliases.push({ from: key.replace(/\*.*$/, ""), to });
      }
    }
  }
  aliases.sort((a, b) => b.from.length - a.from.length);
  packages.sort((a, b) => b.name.length - a.name.length);
  const py = /* @__PURE__ */ new Map();
  for (const f of code) {
    if (extOf(f) !== "py") continue;
    const s = f.replace(/\.py$/, "").replace(/\/__init__$/, "").split("/");
    for (let i = 0; i < s.length; i++) {
      const k = s.slice(i).join("/");
      if (!py.has(k)) py.set(k, s.join("/"));
    }
  }
  const isCode = new Set(code);
  const services = /* @__PURE__ */ new Map(), uses = [];
  const outside = (f, spec) => {
    const name = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
    for (const [re, label, where] of SERVICES) {
      if (!re.test(name) && !re.test(spec)) continue;
      if (!services.has(label)) services.set(label, { name: label, where, files: /* @__PURE__ */ new Set() });
      services.get(label).files.add(f);
      return;
    }
  };
  for (const [f, ms] of hits) {
    if (!isCode.has(f)) continue;
    const isPy = extOf(f) === "py";
    for (const m of ms) {
      if (isPy) {
        const p = /^\s*(?:from\s+([.\w]+)\s+import|import\s+([\w.]+))/.exec(m);
        const mod = p?.[1] ?? p?.[2];
        if (!mod) continue;
        const dots = /^\.*/.exec(mod)[0].length, rest = mod.slice(dots).replace(/\./g, "/");
        if (dots) {
          let d = dirOf(f);
          for (let i = 1; i < dots; i++) d = dirOf(d);
          const to2 = join(d, rest);
          if (to2 !== null) uses.push([f, to2 || "."]);
          continue;
        }
        const s = rest.split("/");
        let to;
        for (let n = s.length; n > 0 && !to; n--) to = py.get(s.slice(0, n).join("/"));
        if (to) uses.push([f, to]);
        else outside(f, s[0]);
        continue;
      }
      const spec = /['"]([^'"]+)['"]/.exec(m)?.[1];
      if (!spec || /^(https?:|data:|#)/.test(spec)) continue;
      if (spec.startsWith(".")) {
        const to = join(dirOf(f), spec);
        if (to !== null) uses.push([f, to || "."]);
        continue;
      }
      const alias = aliases.find((a) => a.from && (spec === a.from.replace(/\/$/, "") || spec.startsWith(a.from)));
      if (alias) {
        const to = join(alias.to, spec.slice(alias.from.length));
        if (to !== null) {
          uses.push([f, to || "."]);
          continue;
        }
      }
      const own = packages.find((p) => spec === p.name || spec.startsWith(`${p.name}/`));
      if (own) {
        uses.push([f, join(own.path === "." ? "" : own.path, spec.slice(own.name.length)) || "."]);
        continue;
      }
      outside(f, spec.replace(/^node:/, ""));
    }
  }
  return { code, dirs, deploy, packages, services, uses, cut: cut2 };
}
var SHAPE2 = `{"summary": "<one plain sentence on what the project is>", "parts": [{"id": "<short-kebab-id>", "name": "<2-3 words>", "paths": ["<path>"], "about": "<one plain sentence on what it does>", "role": "<one of ${ROLES.filter((r) => r !== "infra").join(", ")}>", "where": "<1 or 2 words: where it runs or lives>"}], "skip": ["<path>"], "links": [{"from": "<part id>", "to": "<part id, or an outside service's name>", "what": "<a few words>"}]}`;
function codePrompt() {
  return [
    `You name the parts of a software project for its architecture diagram. The data below is one JSON object: a survey the code made of itself. "folders": each folder with how many code files it holds, everything under it counted, and a few of its files' names ("." is the files at the top). "deploy": files that say where it is set up to run. "packages": its own packages, by name and folder. "services": the outside services its code imports, with how many files import each. "imports": which folder's code imports which, with how many imports. You cannot open the project: work from the survey alone.`,
    "",
    "Group the folders into the project's parts: the 4 to 14 pieces a newcomer must know, split by what they do (a backend, an app's screens, a shared library, a worker), not by how much code each is. No part may hold more than about a third of the code when the folders under it can split it: a big app is then its screens, its state, its API client, each a part.",
    "",
    `Rules. A part's paths are paths from the survey's folder list, written exactly as there. A path covers everything under it, so give the highest folder that is all one part, and a folder under it only when that is a part of its own. Every folder in the list falls under exactly one part, or under "skip" when it is not this project's own code (generated, vendored, copied-in examples, fixtures). Make no parts for outside services: they are added from the survey.`,
    "",
    `"role" says what a part is to the project: ${ROLES_SAID}. "where": from the deploy files and what the code is (Vercel, Kubernetes, Mac, iPhone, browser, dev only); parts with the same role and place are drawn together, so name the same place the same way. "links": only how parts talk that imports cannot show (an app calling an API over HTTP, a window asking the main process over IPC, a job reading a queue); imports are drawn from the survey. Plain words, as the project itself names things.`,
    "",
    `Answer with one JSON object and nothing else, in this shape: ${SHAPE2}`
  ].join("\n");
}
function codeData(sv) {
  const listed = sv.dirs.map((d) => d.path).filter((p) => p !== ".").sort((a, b) => b.length - a.length);
  const home = (f) => listed.find((d) => f === d || f.startsWith(`${d}/`)) ?? ".";
  const pairs = /* @__PURE__ */ new Map();
  for (const [f, to] of sv.uses) {
    const a = home(f), b = home(to);
    if (a !== b) pairs.set(`${a}>${b}`, (pairs.get(`${a}>${b}`) ?? 0) + 1);
  }
  return JSON.stringify({
    files: sv.code.length,
    folders: sv.dirs,
    deploy: sv.deploy,
    packages: sv.packages.slice(0, 40),
    services: [...sv.services.values()].map((s) => ({ name: s.name, files: s.files.size })),
    imports: [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 300).map(([k, n]) => {
      const [from, to] = k.split(">");
      return { from, to, n };
    })
  });
}
function groupingOf(raw, sv) {
  const o = obj(raw);
  if (!o || !Array.isArray(o.parts)) return void 0;
  const real = (p) => p === "." ? sv.code.some((f) => !f.includes("/")) : sv.code.some((f) => f === p || f.startsWith(`${p}/`));
  const seen = /* @__PURE__ */ new Set();
  const parts = list(o.parts, 16, (x) => {
    const name = str(x.name, 40), paths = words(x.paths, 24, 200, tidy).filter(real);
    let id = slug(str(x.id, 40)) || slug(name);
    if (!name || !paths.length || !id) return void 0;
    while (seen.has(id)) id = `${id}-2`;
    seen.add(id);
    const role = typeof x.role === "string" ? x.role.trim().toLowerCase() : "", where = str(x.where, 30);
    return { id, name, role: ROLES.includes(role) && role !== "infra" ? role : "library", about: str(x.about, 200), paths, ...where ? { where } : {} };
  });
  if (!parts.length) return void 0;
  const links = list(o.links, 30, (x) => {
    const from = str(x.from, 60), to = str(x.to, 60), what = str(x.what, 80);
    return from && to ? { from, to, what } : void 0;
  });
  return { summary: str(o.summary, 300), parts, skip: words(o.skip, 60, 200, tidy).filter(real), links };
}
var ROLE_BY_NAME = [
  [/^(tests?|__tests__|e2e|spec|scripts?|tools?|docs?|dev|examples?|fixtures?|bin)$/, "tooling"],
  [/^(apps?|web|site|website|pages|ui|client|frontend|renderer|components|screens|views|public|styles)$/, "app"],
  [/^(api|server|routes|functions|backend|workers?|handlers)$/, "api"],
  [/^(db|database|migrations|prisma|schema|supabase|data|models)$/, "data"]
];
var PLAIN_SUMMARY = "Its folders as they are: your agent did not name the parts. Read again to have them grouped and named.";
function plainCodeMap(sv) {
  const top = (f, under) => {
    const rest = under ? f.slice(under.length + 1) : f;
    return rest.includes("/") ? `${under ? `${under}/` : ""}${rest.split("/")[0]}` : under || ".";
  };
  const held = (p) => sv.code.filter((f) => p === "." ? !f.includes("/") : f.startsWith(`${p}/`));
  let paths = [...new Set(sv.code.map((f) => top(f, "")))];
  for (let depth = 1; depth < 4; depth++) {
    const big = paths.find((p) => p !== "." && p.split("/").length === depth && held(p).length > sv.code.length / 2);
    if (!big) break;
    paths = [.../* @__PURE__ */ new Set([...paths.filter((p) => p !== big), ...held(big).map((f) => top(f, big))])];
  }
  const own = (p) => held(p).filter((f) => !paths.some((q) => q !== p && q.length > p.length && p !== "." && f.startsWith(`${q}/`))).length;
  const seen = /* @__PURE__ */ new Set();
  const parts = paths.map((p) => ({ p, n: own(p) })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 16).map(({ p }) => {
    const last = p === "." ? "Top-level files" : p.split("/").pop();
    let id = slug(p === "." ? "top" : p) || "part";
    while (seen.has(id)) id = `${id}-2`;
    seen.add(id);
    const role = ROLE_BY_NAME.find(([re]) => re.test(last.toLowerCase()))?.[1] ?? "library";
    const name = p === "." ? last : p.length <= 32 ? p : p.split("/").slice(-2).join("/").slice(-32);
    return { id, name, role, about: p === "." ? "The files at the top of the project." : `The code in ${p}.`, paths: [p] };
  });
  return buildCode(sv, { summary: PLAIN_SUMMARY, parts, skip: [], links: [] });
}
function codeMapOf(text, sv) {
  const g = answerOf(text, (raw) => groupingOf(raw, sv));
  return g && buildCode(sv, g);
}
function buildCode(sv, g) {
  const homes = [...g.parts.flatMap((p) => p.paths.map((path) => ({ path, id: p.id }))), ...g.skip.map((path) => ({ path, id: null }))].sort((a, b) => b.path.length - a.path.length);
  const homeOf = (f) => homes.find((h) => h.path === "." ? !f.includes("/") : f === h.path || f.startsWith(`${h.path}/`));
  const files = /* @__PURE__ */ new Map(), owner = /* @__PURE__ */ new Map(), loose2 = /* @__PURE__ */ new Map();
  const listed = sv.dirs.map((d) => d.path).filter((p) => p !== ".").sort((a, b) => b.length - a.length);
  let skipped = 0;
  for (const f of sv.code) {
    const h = homeOf(f);
    if (h?.id) {
      owner.set(f, h.id);
      files.set(h.id, (files.get(h.id) ?? 0) + 1);
    } else if (h) skipped++;
    else {
      const d = listed.find((x) => f.startsWith(`${x}/`)) ?? (dirOf(f) || ".");
      loose2.set(d, (loose2.get(d) ?? 0) + 1);
    }
  }
  const parts = g.parts.map((p) => ({ ...p, files: files.get(p.id) ?? 0 }));
  const count2 = /* @__PURE__ */ new Map();
  for (const [f, to] of sv.uses) {
    const a = owner.get(f), b = homeOf(to)?.id;
    if (a && b && a !== b) count2.set(`${a}>${b}`, (count2.get(`${a}>${b}`) ?? 0) + 1);
  }
  const svc = [...sv.services.values()].filter((s) => [...s.files].some((f) => owner.has(f))).sort((a, b) => b.files.size - a.files.size).slice(0, 6);
  for (const s of svc) {
    const id = `svc:${slug(s.name)}`;
    parts.push({ id, name: s.name, role: "infra", where: s.where, about: `An outside service its code imports, in ${s.files.size} ${s.files.size === 1 ? "file" : "files"}.`, paths: [], files: 0, outside: true });
    for (const f of s.files) {
      const a = owner.get(f);
      if (a) count2.set(`${a}>${id}`, (count2.get(`${a}>${id}`) ?? 0) + 1);
    }
  }
  const links = [...count2].map(([k, n]) => {
    const [from, to] = k.split(">");
    return { from, to, n, what: `${n} ${n === 1 ? "import" : "imports"}` };
  });
  const ids = new Set(parts.map((p) => p.id)), byName = (n) => parts.find((p) => p.outside && p.name.toLowerCase() === n.toLowerCase())?.id;
  for (const l of g.links) {
    const from = ids.has(l.from) ? l.from : void 0, to = ids.has(l.to) ? l.to : byName(l.to);
    if (from && to && from !== to && !links.some((x) => x.from === from && x.to === to || x.from === to && x.to === from)) links.push({ from, to, what: l.what || "talks to it" });
  }
  const coverage = {
    files: sv.code.length - skipped,
    mapped: owner.size,
    loose: [...loose2].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([path, n]) => ({ path, files: n })),
    skipped: g.skip,
    ...sv.cut ? { cut: true } : {}
  };
  return { summary: g.summary, parts, links, coverage };
}
function keptCodeOf(raw) {
  const o = obj(raw), c = o && obj(o.coverage);
  if (!o || o.v !== 1 || typeof o.project !== "string" || typeof o.at !== "number" || !Array.isArray(o.parts) || !Array.isArray(o.links) || !c) return void 0;
  return raw;
}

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
  tick: [["path", { d: "M20 6 9 17l-5-5" }]]
};
function icon(name, size = 16) {
  const svg2 = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ class: "ic", width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.75, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg2.setAttribute(k, String(v));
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

// src/screens.ts
var SCR = "scr:";
var MOST = 24;
var AT2 = '{"file": "<path relative to the project folder>", "line": <number>, "text": "<that line, as it is in the file>"}';
function screensPrompt(folder) {
  return [
    `You map the screens of a software project, for a person who did not write its code and has to direct the work on it. The project is the folder ${folder}. Read only inside that folder, with your Glob, Grep and Read tools; never your own working folder.`,
    "",
    `The data below is one JSON object. "parts" is the project's parts as an earlier read named them: each with its id, its name and the code that makes it.`,
    "",
    `1. "screens": what a person opens and sees. A page or route of a website or web app, a window, a screen of a phone app, a tab or a step that fills the view, and a dialog, sheet, popover or menu that has work of its own (sign in, checkout, a picker, settings). Not a button, a toast, a confirmation, or a component used inside screens; not a CLI's commands or an API's endpoints. Find them where the project declares them: a router's routes or its pages folder (app/, pages/, routes/), where windows and view controllers are made, navigation stacks, storyboards. ${MOST} at most, the ones most of the use goes through first; pages made from one template (every blog post, every product) are one screen. For each: "id"; "name", 1 to 3 words, as the person would call it; "route", the path or the name the code opens it by ("/settings/billing", "PreferencesWindow"); "area", 1 or 2 words for the area of the product it belongs to (Sign in, Settings, Checkout), the same words for the same area; "about", one plain sentence on what the person does there; "part", the id of the part in the data whose code makes it; "first": true where the product opens, on one screen or two; and "at", the line that declares it (the route's line, the page's or window's definition), with its file, its line number and its text copied from the file as you read it, never from memory.`,
    '2. "moves": how a person gets from one screen to another: a link, a button, a menu item, a redirect, a hotkey, the step after a form. "from" and "to" are screen ids; "how" is what the person does or what sends them, in a few words ("clicks Save", "after signing in", "the hotkey"); "at" is the line that makes the move (the link, the navigate or push call, the redirect). A move you believe and cannot show: leave its "at" out, and it is drawn as a guess. 60 at most, one for each pair of screens and direction. Every screen but the first is reached by a move when the code shows one.',
    `3. "more": how many screens you left out past ${MOST}.`,
    '4. "summary": one plain sentence on what a person can do in it.',
    "",
    'A project with nothing a person sees (a library, an API, a command-line tool): answer {"screens": []}.',
    "",
    "About 30 tool calls, however big the project is. Answer with one JSON object and nothing else, in this shape:",
    `{"summary": "<one plain sentence>", "screens": [{"id": "<short-kebab-id>", "name": "<1-3 words>", "route": "<path or name>", "area": "<1-2 words>", "about": "<one plain sentence>", "part": "<part id>", "first": true, "at": ${AT2}}], "moves": [{"from": "<screen id>", "to": "<screen id>", "how": "<a few words>", "at": ${AT2}}], "more": <number>}`,
    "Words are plain and short. Leave out a field that would be empty."
  ].join("\n");
}
var screensData = (m) => JSON.stringify({ parts: m.parts.filter((p) => p.kind !== "outside").map(({ id, name, paths }) => ({ id, name, paths })) });
function checked(raw, parts) {
  const o = obj(raw);
  if (!o || !Array.isArray(o.screens)) return void 0;
  const screens2 = named(list(o.screens, MOST, (x) => {
    const name = str(x.name, 40);
    if (!name) return void 0;
    const route = str(x.route, 80), area = str(x.area, 30), part = slug(str(x.part, 40)), at = atOf(x.at);
    return { id: slug(str(x.id, 40)) || slug(name), name, about: str(x.about, 300), ...route ? { route } : {}, ...area ? { area } : {}, ...part && (!parts || parts.has(part)) ? { part } : {}, ...x.first === true ? { first: true } : {}, ...at ? { at } : {} };
  }), "screen");
  const ids = new Set(screens2.map((s) => s.id)), id = (v) => {
    const s = slug(str(v, 40));
    return ids.has(s) ? s : void 0;
  };
  const seen = /* @__PURE__ */ new Set();
  const moves = list(o.moves, 60, (x) => {
    const from = id(x.from), to = id(x.to), key = `${from}>${to}`;
    if (!from || !to || from === to || seen.has(key)) return void 0;
    seen.add(key);
    const at = atOf(x.at);
    return { from, to, how: str(x.how, 80), ...at ? { at } : {} };
  });
  const more = typeof o.more === "number" && Number.isFinite(o.more) && o.more > 0 ? Math.round(o.more) : 0;
  return { summary: str(o.summary, 300), screens: screens2, moves, ...more ? { more } : {} };
}
var screensOf = (text, m) => answerOf(text, (raw) => checked(raw, new Set(m.parts.map((p) => p.id))));
function keptScreensOf(raw) {
  const o = obj(raw), got = o?.v === 1 ? checked(o) : void 0;
  return o && got && typeof o.project === "string" && typeof o.map === "number" && typeof o.at === "number" ? { v: 1, project: o.project, map: o.map, at: o.at, ...got } : void 0;
}
function depthsOf(sc) {
  const into = new Set(sc.moves.map((m) => m.to)), out = new Set(sc.moves.map((m) => m.from));
  let starts = sc.screens.filter((s) => s.first || out.has(s.id) && !into.has(s.id));
  if (!starts.length) starts = sc.screens.slice(0, 1);
  const depth = new Map(starts.map((s) => [s.id, 0])), queue = starts.map((s) => s.id);
  for (let at = queue.shift(); at !== void 0; at = queue.shift()) {
    for (const m of sc.moves) if (m.from === at && !depth.has(m.to)) {
      depth.set(m.to, depth.get(at) + 1);
      queue.push(m.to);
    }
  }
  const far = Math.max(0, ...depth.values()) + 1;
  for (const s of sc.screens) if (!depth.has(s.id)) depth.set(s.id, far);
  return depth;
}

// src/card.ts
var count = (n, one2) => `${n} ${n === 1 ? one2 : `${one2}s`}`;
var WEAK_NAME = { untested: "No test", assumes: "Taken for granted", twice: "Done twice", big: "Too big" };
var HELD_NAME = { code: "A check in the code keeps it", test: "Only a test keeps it", words: "Only words keep it" };
var WAY_NAME = { new: "New", gone: "Gone", looser: "Kept by less" };
var MOVED_NAME = { part: "part", link: "link", flow: "flow", decision: "decision", weak: "weak spot", rule: "rule" };
function closeHead(title, a) {
  const head2 = el("header"), x = el("button", "c-ibtn");
  head2.append(el("h3", "", title));
  head2.querySelector("h3").tabIndex = -1;
  x.type = "button";
  x.title = "Close";
  x.setAttribute("aria-label", "Close");
  x.dataset.k = "close";
  x.append(icon("close", 14));
  x.addEventListener("click", () => a.go(null));
  head2.append(x);
  return head2;
}
function partItem(p, text, a) {
  const li = el("li"), b = el("button", "", p.name);
  b.type = "button";
  b.dataset.k = `part:${p.id}`;
  b.addEventListener("click", () => a.go(p.id));
  li.append(b, el("span", "", text));
  return li;
}
function proof(at) {
  const d = el("div", "at");
  d.append(el("code", "", `${at.file}:${at.line}`));
  if (at.text) d.append(el("pre", "", at.text));
  return d;
}
var whereLine = (kind, text) => {
  const p = el("p", "where");
  p.dataset.kind = kind;
  p.append(el("i"), document.createTextNode(text));
  return p;
};
var fact = (label, text) => {
  const p = el("p", "fact");
  p.append(el("i", "", label), document.createTextNode(text));
  return p;
};
function section(out, a, key, title, items, cls = "", after) {
  if (!items.length && !after) return;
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
    if (after) s.append(after);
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
  let more;
  if (!only) {
    const b = more = el("button", "c-btn more-flows", "Find more flows");
    b.type = "button";
    b.title = "Your agent looks for flows this map doesn't have yet";
    b.dataset.k = "flows";
    b.prepend(icon("search", 14));
    b.addEventListener("click", a.flows);
  }
  section(out, a, "flows", only ? "Flows through it" : "Flows", flows.map((f) => row(a, `flow:${f.id}`, f.name, f.starts, () => {
    const ol = el("ol", "steps");
    for (const s of f.steps) {
      const li = el("li");
      li.append(el("b", "", `${name(s.from)} \u2192 ${name(s.to)}`), el("span", "", s.what));
      ol.append(li);
    }
    const on = a.drawn?.id === f.id, b = el("button", "c-btn draw-flow", on ? `Back to ${a.drawn.back}` : "Draw step by step");
    b.type = "button";
    b.dataset.k = `draw:${f.id}`;
    b.addEventListener("click", () => a.draw(on ? null : f.id));
    return [ol, b];
  })), "", more);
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
  x.dataset.k = "hide";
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
  const again = el("div", "rebuild"), b = el("button", "c-btn", "Rebuild");
  b.type = "button";
  b.title = "Read the project again";
  b.dataset.k = "rebuild";
  b.prepend(icon("rebuild", 14));
  b.addEventListener("click", a.rebuild);
  again.append(b, el("span", "built", of.built));
  out.push(again);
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
    const b2 = el("button", "c-btn", "Read again");
    b2.type = "button";
    b2.dataset.k = "again";
    b2.addEventListener("click", a.again);
    s.append(b2);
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
  const out = [closeHead(part.name, a)];
  out.push(whereLine(part.kind, `${KIND_NAME[part.kind]}${part.where ? ` \xB7 ${part.where}` : ""}`));
  if (part.about) out.push(el("p", "about", part.about));
  if (part.starts) out.push(fact("Started by", part.starts));
  if (part.inside) out.push(fact("Inside", `${part.inside} more ${part.inside === 1 ? "thing runs" : "things run"} in it than the map shows.`));
  if (part.paths.length) {
    const path = el("code", "path", outerPaths(part.paths).slice(0, 12).join("   "));
    if (part.files) path.append(el("em", "", count(part.files, "file")));
    out.push(path);
  }
  if (part.at) out.push(proof(part.at));
  const linkItems = (links, other) => links.flatMap((l) => {
    const p = byId.get(other(l));
    return p ? [partItem(p, `${l.how}${l.what ? ` \xB7 ${l.what}` : ""}${l.at ? "" : " \xB7 a guess"}`, a)] : [];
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
  const out = [closeHead(pkg.name, a)];
  out.push(whereLine("code", `Package${pkg.v ? ` \xB7 ${pkg.v}` : ""}`));
  if (pkg.about) out.push(el("p", "about", pkg.about));
  if (pkg.at) out.push(proof(pkg.at));
  section(out, a, "used", "Used by", pkg.parts.flatMap((id) => {
    const p = map.parts.find((q) => q.id === id);
    return p ? [partItem(p, p.about, a)] : [];
  }));
  return out;
}
function topHead(of, a) {
  const head2 = el("header"), folder = el("p", "folder"), x = el("button", "c-ibtn hide");
  folder.title = of.folder;
  folder.append(icon("folder", 14), el("span", "", of.short));
  x.type = "button";
  x.title = "Hide panel";
  x.setAttribute("aria-label", "Hide panel");
  x.dataset.k = "hide";
  x.append(icon("panel", 16));
  x.addEventListener("click", a.hide);
  head2.append(folder, x);
  return head2;
}
function againRow(of, a, what, title) {
  const again = el("div", "rebuild"), b = el("button", "c-btn", "Read again");
  b.type = "button";
  b.title = title;
  b.dataset.k = what;
  b.prepend(icon("rebuild", 14));
  b.addEventListener("click", () => a.reread(what));
  again.append(b, el("span", "built", of.built));
  return again;
}
var line = (strong, text) => {
  const li = el("li");
  li.append(el("b", "", strong), el("span", "", text));
  return li;
};
function dataCard(of, map, a) {
  const out = [topHead(of, a)];
  const { holders } = holdersOf(map), name = (id) => map.parts.find((p) => p.id === id)?.name ?? id, names = (ids) => ids.map(name).join(", ");
  const touch = new Set(holders.flatMap((h) => [...h.writes, ...h.reads, ...h.uses]));
  out.push(el("p", "summary", `${holders.length === 1 ? "1 place keeps" : `${holders.length} places keep`} state, and ${touch.size === 1 ? "1 part touches it" : `${touch.size} parts touch them`}.`));
  section(out, a, "holders", "Where state lives", holders.map((h) => partItem(
    h.part,
    [h.writes.length && `Written by ${names(h.writes)}`, h.reads.length && `Read by ${names(h.reads)}`, h.uses.length && `Reached by ${names(h.uses)}`].filter(Boolean).join(" \xB7 ") || "Nothing on the map touches it",
    a
  )));
  section(out, a, "many", "Written from more than one part", holders.filter((h) => h.writes.length > 1).map((h) => line(h.part.name, names(h.writes))), "moved");
  section(out, a, "unread", "Written, and read by nothing here", holders.filter((h) => h.writes.length && !h.reads.length && !h.uses.length).map((h) => line(h.part.name, `Written by ${names(h.writes)}`)), "moved");
  out.push(el("p", "note", "From the links of the System map: nothing more is read."));
  return out;
}
var since = (at) => {
  const d = Math.floor((Date.now() - at) / 864e5);
  return d < 1 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
function changesCard(of, ch, map, a) {
  const out = [topHead(of, a)];
  const part = (id) => map.parts.find((p) => p.id === id), name = (id) => part(id)?.name ?? id;
  const moved = ch.parts.filter((c) => c.commits && part(c.id)).sort((x, y) => y.commits - x.commits), still = ch.parts.filter((c) => !c.commits && part(c.id));
  out.push(el("p", "summary", `${count(ch.commits, "commit")} in the last ${ch.days} days${ch.cut ? ", of what git could list" : ""}.`));
  out.push(el("p", "where", `${moved.length} of ${count(moved.length + still.length, "part")} changed \xB7 ${count(ch.pairs.length, "pair")} change together`));
  out.push(againRow(of, a, "changes", "Read git's log again: one git command, no agent"));
  section(out, a, "most", "Changes most", moved.map((c) => partItem(part(c.id), `${count(c.commits, "commit")} \xB7 ${count(c.files, "file")} \xB7 last ${since(c.last)}`, a)));
  section(out, a, "together", "Change together", ch.pairs.map((x) => line(`${name(x.a)} + ${name(x.b)}`, `${count(x.n, "commit")} touched both`)), "pairs");
  section(out, a, "still", "No changes", still.map((c) => partItem(part(c.id), "", a)));
  section(out, a, "loose", "Changed in no part", ch.loose.map((x) => line(x.path, count(x.n, "commit"))), "moved");
  out.push(el("p", "note", "From git's log: each commit's time and the files it touched, never its message or who made it. No agent reads anything."));
  return out;
}
function changePartCard(part, ch, map, a) {
  const c = ch.parts.find((x) => x.id === part.id);
  if (!c) return partCard(part, map, a);
  const out = [closeHead(part.name, a)];
  out.push(whereLine(part.kind, `${KIND_NAME[part.kind]}${part.where ? ` \xB7 ${part.where}` : ""}`));
  if (part.about) out.push(el("p", "about", part.about));
  out.push(fact("Changed", c.commits ? `${count(c.commits, "commit")} in the last ${ch.days} days touched ${count(c.files, "file")} of it; the last one ${since(c.last)}.` : `No commit touched it in the last ${ch.days} days.`));
  if (part.paths.length) out.push(el("code", "path", outerPaths(part.paths).slice(0, 12).join("   ")));
  section(out, a, "top", "Files changed most", c.top.map((f) => {
    const li = el("li");
    li.append(el("code", "", f.file), el("span", "", count(f.n, "commit")));
    return li;
  }));
  section(out, a, "with", "Changes together with", ch.pairs.filter((x) => x.a === part.id || x.b === part.id).flatMap((x) => {
    const p = map.parts.find((q) => q.id === (x.a === part.id ? x.b : x.a));
    return p ? [partItem(p, `${count(x.n, "commit")} touched both`, a)] : [];
  }));
  rows(out, map, a, part.id);
  return out;
}
function screensCard(of, sc, a) {
  const out = [topHead(of, a)];
  if (sc.summary) out.push(el("p", "summary", sc.summary));
  const guesses = sc.moves.filter((m) => !m.at).length;
  out.push(el("p", "where", `${count(sc.screens.length, "screen")} \xB7 ${count(sc.moves.length, "move")}${guesses ? `, ${guesses} a guess` : ""}${sc.more ? ` \xB7 ${sc.more} more not shown` : ""}`));
  out.push(againRow(of, a, "screens", "Have your agent read the screens again"));
  const depth = depthsOf(sc);
  section(out, a, "screens", "Screens", [...sc.screens].sort((x, y) => depth.get(x.id) - depth.get(y.id)).map((s) => partItem({ id: `${SCR}${s.id}`, name: s.name }, [s.route, s.area, s.first && "entry"].filter(Boolean).join(" \xB7 "), a)));
  out.push(el("p", "note", "Your agent read these from the routes, pages and windows the code declares."));
  return out;
}
function screenCard(screen, sc, map, a) {
  const out = [closeHead(screen.name, a)];
  out.push(whereLine("runs", [screen.route, screen.area, screen.first && "entry"].filter(Boolean).join(" \xB7 ") || "Screen"));
  if (screen.about) out.push(el("p", "about", screen.about));
  const made = screen.part && map.parts.find((p) => p.id === screen.part);
  if (made) {
    const f = fact("Made by", ""), b = el("button", "", made.name);
    b.type = "button";
    b.title = `Show ${made.name} on the System map`;
    b.dataset.k = `made:${made.id}`;
    b.addEventListener("click", () => a.part(made.id));
    f.append(b);
    out.push(f);
  }
  if (screen.at) out.push(el("code", "path", `${screen.at.file}:${screen.at.line}`));
  const items = (moves, other) => moves.flatMap((m) => {
    const s = sc.screens.find((x) => x.id === other(m));
    return s ? [partItem({ id: `${SCR}${s.id}`, name: s.name }, `${m.how}${m.at ? "" : `${m.how ? " \xB7 " : ""}a guess`}`, a)] : [];
  });
  section(out, a, "to", "Goes to", items(sc.moves.filter((m) => m.from === screen.id), (m) => m.to));
  section(out, a, "from", "Reached from", items(sc.moves.filter((m) => m.to === screen.id), (m) => m.from));
  return out;
}
function codeCard(of, cm, a) {
  const out = [topHead(of, a)];
  if (cm.summary) out.push(el("p", "summary", cm.summary));
  const own = cm.parts.filter((p) => !p.outside), outside = cm.parts.length - own.length, imports = cm.links.filter((l) => l.n).length;
  out.push(el("p", "where", `${count(own.length, "part")}${outside ? ` \xB7 ${count(outside, "outside service")}` : ""} \xB7 ${count(imports, "line")} of imports`));
  const c = cm.coverage, left = c.files - c.mapped, pct = c.files ? Math.floor(c.mapped / c.files * 100) : 100;
  const cover = el("p", `cover${left ? " is-short" : ""}`);
  cover.append(el("b", "", left ? `${count(left, "file")} in no part` : "All of the code mapped"), el("span", "", `${pct}% of ${c.files}${c.cut ? ", of what git could list" : ""}`));
  out.push(cover);
  out.push(againRow(of, a, "code", "Read the code again: two git commands, then your agent names the parts"));
  section(out, a, "loose", "In no part", c.loose.map((x) => {
    const li = el("li");
    li.append(el("b", "", x.path), el("span", "", count(x.files, "file")));
    return li;
  }), "moved");
  section(out, a, "skipped", "Left out as not its own", c.skipped.map((x) => {
    const li = el("li");
    li.append(el("b", "", x));
    return li;
  }), "moved");
  if (cm.summary !== PLAIN_SUMMARY) out.push(el("p", "note", "Folders, imports and outside services come from the code; your agent only groups the folders and names them."));
  return out;
}
function codePartCard(part, cm, a) {
  const byId = new Map(cm.parts.map((p) => [p.id, p]));
  const out = [closeHead(part.name, a)];
  out.push(whereLine(ROLE_KIND[part.role], `${ROLE_NAME[part.role]}${part.where ? ` \xB7 ${part.where}` : ""}`));
  if (part.about) out.push(el("p", "about", part.about));
  if (part.paths.length) {
    const path = el("code", "path", outerPaths(part.paths).join("   "));
    path.append(el("em", "", count(part.files, "file")));
    out.push(path);
  }
  const items = (links, other) => links.flatMap((l) => {
    const p = byId.get(other(l));
    return p ? [partItem(p, l.n ? l.what : `${l.what} \xB7 a guess`, a)] : [];
  });
  section(out, a, "imports", part.outside ? "Used by" : "Imports", part.outside ? items(cm.links.filter((l) => l.to === part.id), (l) => l.from) : items(cm.links.filter((l) => l.from === part.id).sort((x, y) => (y.n ?? 0) - (x.n ?? 0)), (l) => l.to));
  if (!part.outside) section(out, a, "imported", "Imported by", items(cm.links.filter((l) => l.to === part.id).sort((x, y) => (y.n ?? 0) - (x.n ?? 0)), (l) => l.from));
  return out;
}

// src/changes.ts
var DAYS = 90;
var MOST2 = 3e3;
var WIDE = 50;
var logArgs = (folder) => [GIT, "-c", "core.quotePath=false", "-C", folder, "log", `--since=${DAYS}.days.ago`, "-n", String(MOST2), "--no-merges", "--name-only", "--format=%x00%ct"];
var LOCK = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|Gemfile\.lock|poetry\.lock|uv\.lock|composer\.lock|Podfile\.lock|go\.sum)$/;
var plain = (p) => {
  const t = tidy(p), star = t.indexOf("*");
  return star < 0 ? t : tidy(t.slice(0, star).replace(/[^/]*$/, ""));
};
function changesOf(log, m, cut2) {
  const homes = m.parts.filter((p) => p.kind !== "outside").flatMap((p) => [...new Set(p.paths.map(plain))].map((path) => ({ path, id: p.id }))).sort((a, b) => b.path.length - a.path.length);
  const holds = (path, f) => path === "." || f === path || f.startsWith(`${path}/`);
  const cache = /* @__PURE__ */ new Map();
  const partsOf = (f) => {
    let got = cache.get(f);
    if (!got) {
      const first = homes.find((h) => holds(h.path, f));
      got = first ? [...new Set(homes.filter((h) => h.path.length === first.path.length && holds(h.path, f)).map((h) => h.id))] : [];
      cache.set(f, got);
    }
    return got;
  };
  const by = new Map(homes.map((h) => [h.id, { commits: 0, last: 0, files: /* @__PURE__ */ new Map() }]));
  const pairs = /* @__PURE__ */ new Map(), loose2 = /* @__PURE__ */ new Map();
  let commits = 0, read = 0;
  for (const chunk of log.split("\0")) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean), at = Number(lines[0]);
    if (!lines.length || !Number.isFinite(at)) continue;
    read++;
    const files = [...new Set(lines.slice(1))].filter((f) => !NOT_OURS.test(f) && !LOCK.test(f));
    if (!files.length) continue;
    commits++;
    const touched = /* @__PURE__ */ new Set(), stray = /* @__PURE__ */ new Set();
    for (const f of files) {
      const ids2 = partsOf(f);
      if (!ids2.length) stray.add(f.split("/").slice(0, -1).slice(0, 2).join("/") || ".");
      for (const id of ids2) {
        touched.add(id);
        const c = by.get(id);
        c.files.set(f, (c.files.get(f) ?? 0) + 1);
      }
    }
    for (const d of stray) loose2.set(d, (loose2.get(d) ?? 0) + 1);
    for (const id of touched) {
      const c = by.get(id);
      c.commits++;
      c.last = Math.max(c.last, at * 1e3);
    }
    if (files.length > WIDE) continue;
    const ids = [...touched].sort();
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.set(`${ids[i]}>${ids[j]}`, (pairs.get(`${ids[i]}>${ids[j]}`) ?? 0) + 1);
  }
  const parts = [...by].map(([id, c]) => ({ id, commits: c.commits, files: c.files.size, last: c.last, top: [...c.files].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([file, n2]) => ({ file, n: n2 })) }));
  const n = (id) => by.get(id)?.commits ?? 0;
  const together = [...pairs].map(([k, v]) => {
    const [a, b] = k.split(">");
    return { a, b, n: v };
  }).filter((p) => p.n >= 2 && p.n >= Math.min(n(p.a), n(p.b)) / 4).sort((x, y) => y.n - x.n).slice(0, 12);
  return {
    days: DAYS,
    commits,
    parts,
    pairs: together,
    loose: [...loose2].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([path, v]) => ({ path, n: v })),
    ...cut2 || read >= MOST2 ? { cut: true } : {}
  };
}
function keptChangesOf(raw) {
  const o = obj(raw);
  if (!o || o.v !== 1 || typeof o.project !== "string" || typeof o.map !== "number" || typeof o.at !== "number" || typeof o.commits !== "number" || !Array.isArray(o.parts) || !Array.isArray(o.pairs) || !Array.isArray(o.loose)) return void 0;
  return raw;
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
var SHAPES2 = ["system", "code", "data", "deps", "changes", "screens", "flow"];
var sizeOf = (n, most) => n >= most / 3 ? 3 : n >= most / 10 ? 2 : 1;
function sizesOf(parts) {
  const small = (p) => p.kind === "outside" || p.kind === "code";
  const weight = (p) => small(p) ? 0 : p.files ?? 0, most = Math.max(1, ...parts.map(weight));
  return new Map(parts.map((p) => {
    const h = weight(p);
    return [p.id, small(p) ? 1 : sizeOf(h, most)];
  }));
}
function colsOf(set, items) {
  const per = items.length > 6 ? Math.ceil(items.length / Math.ceil(items.length / 5)) : items.length, out = [];
  for (let i = 0; i < items.length; i += per) out.push({ set, items: items.slice(i, i + per) });
  return out;
}
function systemCols(map, tune) {
  const sizes = sizesOf(map.parts), reached = /* @__PURE__ */ new Map();
  for (const f of map.flows) for (const s of f.steps) for (const id of [s.from, s.to]) if (!reached.has(id)) reached.set(id, reached.size);
  const rank = (p) => reached.get(p.id) ?? Infinity;
  return KINDS.filter((kind) => map.parts.some((p) => p.kind === kind)).flatMap((kind) => {
    const all = map.parts.filter((p) => p.kind === kind).sort((a, b) => rank(a) === rank(b) ? 0 : rank(a) - rank(b));
    const places = [...new Set(all.map((p) => p.where ?? ""))];
    const mine = places.flatMap((w) => all.filter((p) => (p.where ?? "") === w));
    return colsOf(kind, mine.map((p) => ({ part: p, key: p.id, label: p.name, size: sizes.get(p.id) ?? 1, ring: { key: `${kind}|${p.where ?? ""}`, name: KIND_NAME[kind], kind, ...p.where ? { where: p.where } : {} }, ...tune?.(p) })));
  });
}
function codeCols(cm) {
  const most = Math.max(1, ...cm.parts.map((p) => p.files));
  const cols = ROLES.filter((role) => cm.parts.some((p) => p.role === role)).flatMap((role) => {
    const all = cm.parts.filter((p) => p.role === role).sort((a, b) => b.files - a.files);
    const mine = [...new Set(all.map((p) => p.where ?? ""))].flatMap((w) => all.filter((p) => (p.where ?? "") === w));
    return colsOf(role, mine.map((p) => {
      const kind = ROLE_KIND[p.role];
      return {
        part: { id: p.id, name: p.name, kind, about: p.about, paths: p.paths, files: p.files, ...p.where ? { where: p.where } : {}, ...p.role === "tooling" ? { tooling: true } : {} },
        key: p.id,
        label: p.name,
        size: p.outside ? 1 : sizeOf(p.files, most),
        ring: { key: `${role}|${p.where ?? ""}`, name: ROLE_NAME[role], kind, ...p.where ? { where: p.where } : {} }
      };
    }));
  });
  const links = cm.links.map((l) => ({ from: l.from, to: l.to, how: l.n ? "imports" : "talks to", what: l.what, ...l.n ? { sure: true } : {} }));
  return { cols, links };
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
  for (const b of boxes) svg2.push(`<g data-kind="${b.kind}">${lineSvg(lineOnTop([b.cx, b.plan.y + b.plan.d], [b.cx, end], 0, P), { tone: "mid", className: "arch-lane" })}</g>`);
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
function dataCols(map) {
  const { holders, links } = holdersOf(map), held = new Map(holders.map((h) => [h.part.id, h]));
  const used = /* @__PURE__ */ new Set([...held.keys(), ...links.flatMap((l) => [l.from, l.to])]);
  const cols = systemCols({ ...map, parts: map.parts.filter((p) => used.has(p.id)) }, (p) => {
    const h = held.get(p.id);
    if (!h) return void 0;
    const says = [h.writes.length && `${h.writes.length} write`, h.reads.length && `${h.reads.length} read`, h.uses.length && `${h.uses.length} use`].filter(Boolean).join(" \xB7 ");
    return says ? { under: says } : void 0;
  });
  const holds = (c) => c.items.some((i) => held.has(i.part.id));
  return { cols: [...cols.filter((c) => !holds(c)), ...cols.filter(holds)], links };
}
function changesCols(map, ch) {
  const by = new Map(ch.parts.map((c) => [c.id, c])), most = Math.max(1, ...ch.parts.map((c) => c.commits));
  const cols = systemCols({ ...map, parts: map.parts.filter((p) => by.has(p.id)) }, (p) => {
    const n = by.get(p.id).commits;
    return { size: n ? sizeOf(n, most) : 1, under: n ? `${n} ${n === 1 ? "commit" : "commits"}` : "no changes" };
  });
  const links = ch.pairs.map((x) => ({ from: x.a, to: x.b, how: "change together", what: `${x.n} commits touched both`, sure: true, both: true }));
  return { cols, links };
}
function screensCols(sc) {
  const depth = depthsOf(sc), degree = /* @__PURE__ */ new Map();
  for (const m of sc.moves) for (const id of [m.from, m.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
  const cols = [...new Set(depth.values())].sort((a, b) => a - b).flatMap((d) => {
    const all = sc.screens.filter((s) => depth.get(s.id) === d);
    const mine = [...new Set(all.map((s) => s.area ?? ""))].flatMap((a) => all.filter((s) => (s.area ?? "") === a));
    return colsOf(`d${d}`, mine.map((s) => {
      const n = degree.get(s.id) ?? 0;
      return {
        part: { id: `${SCR}${s.id}`, name: s.name, kind: "runs", about: s.about, paths: [], ...s.at ? { at: s.at } : {} },
        key: `${SCR}${s.id}`,
        label: s.name,
        ...s.route ? { under: cut(s.route, 28) } : {},
        size: n >= 6 ? 3 : n >= 3 ? 2 : 1,
        ring: { key: `${d}|${s.area ?? ""}`, name: s.area ?? (d ? "Screens" : "Entry"), kind: "runs" }
      };
    }));
  });
  const links = sc.moves.map((m) => ({ from: `${SCR}${m.from}`, to: `${SCR}${m.to}`, how: "goes to", what: m.how, ...m.at ? { at: m.at } : {} }));
  return { cols, links };
}
function layoutOf(map, shape2, flowId2, more) {
  const flow = shape2 === "flow" ? map.flows.find((f) => f.id === flowId2) : void 0;
  if (flow) return flowLayout(map, flow);
  const leans = shape2 === "deps" && more.deps ? depsCols(map, more.deps) : shape2 === "code" && more.code ? codeCols(more.code) : shape2 === "data" ? dataCols(map) : shape2 === "changes" && more.changes ? changesCols(map, more.changes) : shape2 === "screens" && more.screens ? screensCols(more.screens) : void 0;
  const boxes = boxesOf(leans ? leans.cols : systemCols(map));
  const P = fitProjection(boxes.length ? boxes.flatMap((b) => [...boxCorners(b.plan, 0, b.h), [b.cx, b.cy + ROW / 2 + 10, 0]]) : [[0, 0, 0]], W, H, { pad: 30, azimuth: 40 });
  return { wired: shape2 === "system", links: leans ? leans.links : map.links, boxes, byId: new Map(boxes.map((x) => [x.id, x])), P, at: (p) => iso(p, P) };
}
function floorSvg(L, reach) {
  const groups = L.flow ? [] : groupsOf(L.boxes), out = [];
  out.push(lineSvg(gridOf(L.boxes, L.P, reach), { tone: "faint", className: "arch-grid" }));
  const step = HATCH / ACTUAL, wide = HATCH_W / ACTUAL;
  out.push(`<defs>${KINDS.map((r) => `<pattern id="arch-hatch-${r}" data-kind="${r}" patternUnits="userSpaceOnUse" width="${step}" height="${step}" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${step}" class="arch-hatch-line" stroke-width="${wide}"/></pattern>`).join("")}</defs>`);
  for (const g of groups) {
    const fits = Math.max(4, Math.floor((g.plan.d - 14) / (6 * 0.56)));
    const role = g.name.length > fits ? `${cut(g.name, fits - 1)}\u2026` : g.name, place = g.where && g.where[0].toUpperCase() + g.where.slice(1);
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
    out.push(`<g class="arch-link${l.at || l.sure ? "" : " is-guess"}" data-link="${i}"><path class="arch-hit" data-link="${i}" d="${d}"/>${lines}</g>`);
  });
  if (L.flow) out.push(L.flow.svg);
  const order = [...L.boxes].sort((a, b) => depthOf([a.cx, a.cy, 0], L.P) - depthOf([b.cx, b.cy, 0], L.P));
  for (const b of order) {
    const paths = slabOf(b.plan, 0, b.h, L.P, 4);
    const hatch = paths.shades.map((d, i) => d && i < 2 ? `<path class="arch-hatch" d="${d}"/>` : "").join("");
    const crease = paths.crease ? `<path class="iso-line iso-crease" data-tone="mid" d="${paths.crease}"/>` : "";
    const lit = lineSvg(paths.outline, { tone: "lit", className: "arch-lit" });
    out.push(`<g data-kind="${b.kind}" data-part="${esc(b.id)}" class="arch-part"><g class="iso-solid"><path class="iso-fill" d="${paths.fill}"/>${hatch}${crease}<path class="iso-line iso-edge" data-tone="mid" d="${paths.outline}"/>${lit}</g></g>`);
  }
  return out.join("");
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
var MOST3 = ACTUAL * 4;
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
  const show = () => {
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
  const zl = () => [Math.log(fitOf()), Math.log(MOST3)];
  const keep2 = (x, r, was) => {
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
    v.cx = keep2(v.cx, r.x, wasX / s);
    v.cy = keep2(v.cy, r.y, wasY / s);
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
    framed = false;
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
    else show();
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
  const easeTo = (goal, animate, ms) => {
    stopAll();
    if (!animate || reduce.matches) {
      Object.assign(v, goal);
      show();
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
      show();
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
    else v.s = clamp(v.s, fitOf(), MOST3);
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
    }
  };
}

// src/page.ts
var HARNESS_NAME = { "claude-code": "Claude Code", codex: "Codex", cursor: "Grok Build", opencode: "OpenCode", antigravity: "Antigravity" };
var FILTER_NAME = (f) => f === "all" ? "All agents" : HARNESS_NAME[f];
var HARNESSES = Object.keys(HARNESS_NAME);
var lobby = window.lobby;
var WIDE2 = { least: 260, most: 560, first: 320 };
var hashOf = (project) => {
  let h = 2166136261;
  for (let i = 0; i < project.length; i++) h = Math.imul(h ^ project.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
};
var keyOf = (project) => `map:${hashOf(project)}`;
var depsKeyOf = (project) => `deps:${hashOf(project)}`;
var codeKeyOf = (project) => `code:${hashOf(project)}`;
var changesKeyOf = (project) => `changes:${hashOf(project)}`;
var screensKeyOf = (project) => `screens:${hashOf(project)}`;
var uiOf = (raw) => {
  const o = raw && typeof raw === "object" ? raw : {};
  return {
    filter: o.filter === "all" || HARNESSES.includes(o.filter) ? o.filter : "all",
    selected: typeof o.selected === "string" ? o.selected : null,
    collapsed: o.collapsed === true,
    brief: o.brief === true,
    hidden: o.hidden === true,
    wide: typeof o.wide === "number" && o.wide >= WIDE2.least && o.wide <= WIDE2.most ? Math.round(o.wide) : WIDE2.first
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
var ui = uiOf(null);
var projects = [];
var index = [];
var saved = /* @__PURE__ */ new Map();
var deps = /* @__PURE__ */ new Map();
var codes = /* @__PURE__ */ new Map();
var changes2 = /* @__PURE__ */ new Map();
var screens = /* @__PURE__ */ new Map();
var building = null;
var problem = /* @__PURE__ */ new Map();
var shape = "system";
var flowId = null;
var backTo = "system";
var menuOpen = false;
var SHAPE_NAME = { system: ["System", "How it runs"], code: ["Code", "How it's split up"], data: ["Data", "Where state lives"], deps: ["Dependencies", "What it leans on"], changes: ["Changes", "What changes most"], screens: ["Screens", "What people see"], flow: ["Flow", "Step by step"] };
var depsOn = () => deps.get(ui.selected ?? "") ?? null;
var codeOn = () => codes.get(ui.selected ?? "") ?? null;
var changesOn = () => changes2.get(ui.selected ?? "") ?? null;
var screensOn = () => screens.get(ui.selected ?? "") ?? null;
var READS = { code: ["Reads the project", codeOn], deps: ["Reads the project", depsOn], changes: ["Reads git's log", changesOn], screens: ["Reads the project", screensOn] };
var readOf = (sh) => sh in READS ? READS[sh][1]() : null;
var shapeKey = () => shape === "flow" ? `flow:${flowId}` : shape in READS ? `${shape}:${readOf(shape)?.at}` : shape;
var ownBlocks = () => shape === "code" || shape === "screens";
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
var FAILED = Symbol("failed");
var stored = (key) => lobby.state.get(key).catch(() => FAILED);
async function mapFor(p) {
  if (!saved.has(p.id)) {
    const raw = await stored(keyOf(p.id));
    if (raw === FAILED) return null;
    const got = savedOf(raw);
    if (!saved.has(p.id)) saved.set(p.id, got && got.project === p.id ? got : null);
  }
  const s = saved.get(p.id) ?? null;
  if (s && !deps.has(p.id)) {
    const raw = await stored(depsKeyOf(p.id));
    const got = raw === FAILED ? void 0 : keptDepsOf(raw);
    if (raw !== FAILED && !deps.has(p.id)) deps.set(p.id, got && got.project === p.id && got.map === s.at ? got : null);
  }
  if (s && !codes.has(p.id)) {
    const raw = await stored(codeKeyOf(p.id));
    const got = raw === FAILED ? void 0 : keptCodeOf(raw);
    if (raw !== FAILED && !codes.has(p.id)) codes.set(p.id, got && got.project === p.id ? got : null);
  }
  if (s && !changes2.has(p.id)) {
    const raw = await stored(changesKeyOf(p.id));
    const got = raw === FAILED ? void 0 : keptChangesOf(raw);
    if (raw !== FAILED && !changes2.has(p.id)) changes2.set(p.id, got && got.project === p.id && got.map === s.at ? got : null);
  }
  if (s && !screens.has(p.id)) {
    const raw = await stored(screensKeyOf(p.id));
    const got = raw === FAILED ? void 0 : keptScreensOf(raw);
    if (raw !== FAILED && !screens.has(p.id)) screens.set(p.id, got && got.project === p.id && got.map === s.at ? got : null);
  }
  return s;
}
var onStage = () => {
  const p = current();
  return p && saved.get(p.id) || null;
};
function menuEl(label, items, close) {
  const menu = el("div", "c-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", label);
  for (const it of items) {
    if (it === "line") {
      menu.append(el("hr"));
      continue;
    }
    const mi = el("button", `mi${it.on ? " on" : ""}`), name = el("span", "name", it.name);
    mi.type = "button";
    mi.tabIndex = -1;
    mi.setAttribute("role", "menuitemradio");
    mi.setAttribute("aria-checked", String(it.on));
    name.title = it.name;
    mi.append(name, ...it.says !== void 0 ? [el("span", "k", it.says)] : [], it.on ? icon("tick", 14) : el("span", "tick-space"));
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
  menu.addEventListener("focusout", (e) => {
    if (!menu.parentElement?.contains(e.relatedTarget)) close();
  });
  return menu;
}
var modal = $(".ask");
modal.addEventListener("keydown", (e) => {
  if (e.key === "Escape") e.stopPropagation();
});
modal.addEventListener("click", (e) => {
  if (e.target === modal) modal.close();
});
function ask(title, text, buttons) {
  const words2 = el("div"), row2 = el("div", "actions"), h = el("h3", "", title);
  h.id = "ask-title";
  words2.append(h, el("p", "", text));
  for (const b of buttons) row2.append(button(b.text, b.cls, () => {
    modal.close();
    b.go?.();
  }));
  modal.replaceChildren(words2, row2);
  if (!modal.open) modal.showModal();
  row2.querySelector(".primary")?.focus();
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
  seg.append(menuEl("Agent", ["all", ...present].map((f) => ({ name: FILTER_NAME(f), on: f === ui.filter, go: () => {
    ui.filter = f;
    saveUi();
    closeFilter();
    drawList();
  } })), () => closeFilter()));
}
function closeFilter() {
  if (!filterOpen) return false;
  filterOpen = false;
  const within = seg.contains(document.activeElement);
  drawFilter();
  if (within) seg.querySelector(".c-selector")?.focus();
  return true;
}
document.addEventListener("click", () => closeFilter());
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && closeFilter()) e.preventDefault();
});
function drawList() {
  const q = search.value.trim().toLowerCase();
  const byAgent = projects.filter((p) => ui.filter === "all" || p.harnesses.includes(ui.filter));
  const shown = q ? byAgent.filter((p) => p.name.toLowerCase().includes(q)) : byAgent;
  find.hidden = projects.length === 0;
  const held = list2.contains(document.activeElement) ? document.activeElement.dataset.id : void 0;
  list2.replaceChildren();
  if (!shown.length) {
    list2.append(el("p", "none", q && byAgent.length ? `No projects match \u201C${search.value.trim()}\u201D.` : projects.length ? `No projects ${HARNESS_NAME[ui.filter]} worked in.` : "No projects yet."));
  }
  for (const p of shown) {
    const row2 = el("button", `c-row${p.id === ui.selected ? " on" : ""}`);
    row2.type = "button";
    row2.dataset.id = p.id;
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
  if (held) list2.querySelector(`[data-id="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
}
async function select(id) {
  if (ui.selected === id) return;
  ui.selected = id;
  picked = null;
  open = null;
  menuOpen = false;
  if (shape === "flow" || shape === "deps") shape = "system";
  saveUi();
  drawList();
  await drawMain();
}
function applyUi() {
  app.classList.toggle("is-folded", ui.collapsed);
  app.classList.toggle("is-bare", ui.hidden);
  side.inert = ui.collapsed;
  card.inert = ui.hidden;
  app.style.setProperty("--card-w", `${ui.wide}px`);
}
function fold(collapsed) {
  ui.collapsed = collapsed;
  applyUi();
  saveUi();
  $(collapsed ? ".unfold" : ".fold").focus({ preventScroll: true });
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
  applyUi();
  saveUi();
  (hidden ? acts.querySelector(".show") : card.querySelector(".hide"))?.focus({ preventScroll: true });
}
function widen(px) {
  ui.wide = Math.round(Math.max(WIDE2.least, Math.min(WIDE2.most, app.clientWidth - 360, px)));
  app.style.setProperty("--card-w", `${ui.wide}px`);
  grip.setAttribute("aria-valuenow", String(ui.wide));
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
  widen(WIDE2.first);
  saveUi();
});
grip.addEventListener("keydown", (e) => {
  const to = { ArrowLeft: ui.wide + 20, ArrowRight: ui.wide - 20, Home: WIDE2.first }[e.key];
  if (to === void 0) return;
  e.preventDefault();
  widen(to);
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
  const says = () => {
    chev.setAttribute("aria-expanded", String(!ui.brief));
    chev.setAttribute("aria-label", ui.brief ? "Show details" : "Hide details");
  };
  says();
  chev.append(icon("chevron", 14));
  chev.addEventListener("click", () => {
    ui.brief = !ui.brief;
    saveUi();
    head.classList.toggle("is-brief", ui.brief);
    says();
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
    clearMap();
    const row2 = el("div", "reading"), step = el("p", "step"), stop = button("Cancel", "", cancel);
    const [doing, under] = readingText();
    row2.append(spinner(), el("span", "tick", doing));
    step.textContent = under;
    step.setAttribute("role", "status");
    showEmpty([row2, step, stop]);
    if (document.activeElement === document.body) stop.focus({ preventScroll: true });
    return;
  }
  if (!s) {
    clearMap();
    const parts = [el("h2", "", "No map yet"), "Build it now? It uses your default agent and only reads the project."];
    if (trouble) parts.push(troubleEl(trouble.text));
    parts.push(trouble?.allow ? button("Allow", "primary", () => allow(p)) : button("Build map", "primary", () => build(p)));
    showEmpty(parts);
    return;
  }
  if (trouble) {
    problem.delete(p.id);
    tell(p, trouble);
  }
  drawActs();
  drawMap(p, s);
}
var FAILED_TITLE = { map: "The map wasn't rebuilt", deps: "Dependencies weren't read", code: "The Code map wasn't read", changes: "Changes weren't read", screens: "Screens weren't read", flows: "No flows were added" };
function tell(p, t) {
  const what = t.what, again = what && (() => {
    const s = saved.get(p.id) ?? null;
    if (what === "map") {
      void build(p);
      return;
    }
    if (!s) return;
    if (what === "flows") {
      void moreFlows(p, s);
      return;
    }
    shape = what;
    readMap(p, s, what);
  });
  ask(t.title ?? (what ? FAILED_TITLE[what] : "Something went wrong"), t.text, t.allow ? [{ text: "Cancel", cls: "ghost" }, { text: "Open settings", cls: "", go: () => void lobby.openSettings().catch(() => void 0) }, { text: "Allow", cls: "primary", go: () => void allow(p) }] : again ? [{ text: "Close", cls: "ghost" }, { text: "Try again", cls: "primary", go: again }] : [{ text: "OK", cls: "primary" }]);
}
var endedText = (outcome, reason) => outcome === "failed" ? reason ?? "Your agent stopped before it finished." : "Your agent's answer could not be read.";
function mapsMenu(now, items) {
  const wrap = el("div", "layers"), b = el("button", `c-selector${menuOpen ? " on" : ""}`), name = el("span", "", now);
  b.type = "button";
  b.title = "Maps";
  b.dataset.menu = "maps";
  b.setAttribute("aria-label", `Map: ${now}`);
  b.setAttribute("aria-haspopup", "menu");
  b.setAttribute("aria-expanded", String(menuOpen));
  name.title = now;
  b.append(name, icon("layers", 16));
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    menuOpen = !menuOpen;
    drawActs();
    if (menuOpen) acts.querySelector(".mi.on, .mi")?.focus();
  });
  wrap.append(b);
  if (menuOpen) wrap.append(menuEl("Maps", items, () => closeMenu()));
  return wrap;
}
function shapeNow(p, s) {
  if (shape === "flow" && s && !s.map.flows.some((f) => f.id === flowId)) shape = "system";
  if (shape in READS && !(p && readOf(shape)) && building?.project !== p?.id) shape = "system";
  if (shape === "data" && s && !holdersOf(s.map).holders.length) shape = "system";
}
function drawActs() {
  const p = current(), s = onStage(), there = !!p && !!s && building?.project !== p.id;
  shapeNow(p, s);
  const flow = s && shape === "flow" ? s.map.flows.find((f) => f.id === flowId) : void 0;
  if (!there || !s) {
    acts.replaceChildren();
    return;
  }
  const keeps = holdersOf(s.map).holders.length > 0;
  const maps = mapsMenu(flow ? `Flow \xB7 ${flow.name}` : SHAPE_NAME[shape][0], [
    ...SHAPES2.filter((sh) => sh !== "flow" && (sh !== "data" || keeps)).map((sh) => ({ name: SHAPE_NAME[sh][0], says: sh in READS && !readOf(sh) ? READS[sh][0] : SHAPE_NAME[sh][1], on: sh === shape, go: () => showShape(sh, void 0, true) }))
  ]);
  const panel = el("button", "c-ibtn show");
  panel.type = "button";
  panel.title = "Show panel";
  panel.setAttribute("aria-label", "Show panel");
  panel.append(icon("panel", 16));
  panel.addEventListener("click", () => hidePanel(false));
  acts.replaceChildren(maps, panel);
}
function closeMenu(focus = false) {
  if (!menuOpen) return false;
  menuOpen = false;
  drawActs();
  if (focus) acts.querySelector('[data-menu="maps"]')?.focus();
  return true;
}
document.addEventListener("click", () => closeMenu());
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && closeMenu(acts.contains(document.activeElement))) e.preventDefault();
});
function showShape(to, flow, menu = false) {
  const p = current(), s = onStage();
  menuOpen = false;
  if (to === "flow" && shape !== "flow") backTo = shape;
  shape = to;
  if (to === "flow" && flow) {
    flowId = flow;
    picked = null;
    open = `flow:${flow}`;
    listsFor = `${readFor}||`;
    lists = /* @__PURE__ */ new Set([...lists, "flows"]);
  }
  if (to !== "deps" && picked?.startsWith(PKG)) picked = null;
  if (p && s && to in READS && !readOf(to)) {
    readMap(p, s, to);
    return;
  }
  drawActs();
  if (menu) acts.querySelector('[data-menu="maps"]')?.focus();
  if (p && s) drawMap(p, s);
}
var readingText = () => {
  const secs = building ? Math.round((Date.now() - building.at) / 1e3) : 0;
  if (building?.what === "deps") return [`Reading what it depends on\u2026 ${secs}s`, "One short read: its manifests, and who imports what."];
  if (building?.what === "flows") return [`Finding more flows\u2026 ${secs}s`, "One short read: what starts work that the map's flows don't follow yet."];
  if (building?.what === "screens") return [`Reading its screens\u2026 ${secs}s`, "One short read: its routes, pages and windows, and how a person moves between them."];
  if (building?.what === "changes") return [`Reading git's log\u2026 ${secs}s`, `One git command, asked for by Lobby: the files each commit touched in the last ${DAYS} days.`];
  if (building?.what === "code") {
    return building.phase === "naming" ? [`Naming the parts\u2026 ${secs}s`, "Your agent groups the folders into parts and names them."] : [`${building.phase === "imports" ? "Finding what imports what" : "Listing its files"}\u2026 ${secs}s`, "Lobby asks before each of the two git commands that read the code."];
  }
  const { step, writing } = stepOf(building?.text ?? "");
  const doing = writing ? "Writing the map" : step ? STEPS[step - 1] : "Reading the project";
  return [`${doing}\u2026 ${secs}s`, writing ? "Almost done." : step ? `Step ${step} of ${STEPS.length} \xB7 this usually takes a few minutes.` : "This usually takes a few minutes."];
};
var ticking = 0;
function tickReading() {
  if (ticking) return;
  ticking = window.setInterval(() => {
    if (!building) {
      clearInterval(ticking);
      ticking = 0;
      return;
    }
    const tick = document.querySelector(".reading .tick"), under = document.querySelector(".empty .step"), p = current();
    if (!tick || !p || building.project !== p.id) return;
    const [doing, says] = readingText();
    tick.textContent = doing;
    if (under && under.textContent !== says) under.textContent = says;
  }, 1e3);
}
var alerted = "";
function troubleEl(text) {
  const t = el("p", "trouble", text);
  if (text !== alerted) {
    alerted = text;
    t.setAttribute("role", "alert");
  }
  return t;
}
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
function clearMap() {
  layout = null;
  readFor = null;
  shownFor = null;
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
}
function drawMap(p, s) {
  hint.hidden = false;
  readFor = `${p.id}@${s.at}`;
  const fresh = shownFor !== `${readFor}@${shapeKey()}`;
  if (fresh) {
    layout = layoutOf(s.map, shape, flowId, { deps: depsOn(), code: codeOn(), changes: changesOn(), screens: screensOn() });
    shownFor = `${readFor}@${shapeKey()}`;
    floor.innerHTML = floorSvg(layout, 1600);
    partsG.innerHTML = partsSvg(layout);
    tagOf.length = 0;
    tags.replaceChildren();
    for (const b2 of layout.boxes) {
      const t = el("span", b2.under ? "is-two" : "", b2.label), [x, y] = layout.at([b2.cx, b2.cy, b2.h]);
      if (b2.under) t.append(el("em", "", b2.under));
      t.style.setProperty("--x", String(x));
      t.style.setProperty("--y", String(y));
      tagOf.push([b2.id, t]);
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
    svg.setAttribute("aria-label", shape === "deps" ? `What ${p.name} depends on: ${count(layout.boxes.filter((b2) => b2.id.startsWith(PKG) && b2.id !== DEV).length, "package")} and ${count(layout.boxes.filter((b2) => b2.kind === "outside").length, "outside service")}, with the parts that use them.` : layout.flow ? `${s.map.flows.find((f) => f.id === flowId)?.name ?? "A flow"}: ${count(layout.flow.notes.filter((n) => n.n).length, "step")} through ${count(layout.boxes.length, "part")}.` : shape === "data" ? `Where ${p.name} keeps state: ${count(holdersOf(s.map).holders.length, "place")}, with the parts that read and write them.` : shape === "changes" ? `What changed in ${p.name} in the last ${changesOn()?.days ?? DAYS} days: ${count(changesOn()?.commits ?? 0, "commit")} across ${count(layout.boxes.length, "part")}, with ${count(layout.links.length, "pair")} that change together.` : shape === "screens" ? `${screensOn()?.summary ?? ""} ${count(layout.boxes.length, "screen")}, with ${count(layout.links.length, "move")} between them.` : layout.wired ? `${s.map.summary} ${count(s.map.parts.length, "part")}, ${count(s.map.links.length, "link")}.` : `${codeOn()?.summary ?? ""} Its code in ${count(layout.boxes.filter((b2) => b2.kind !== "outside").length, "part")}, with ${count(layout.links.filter((l) => l.sure).length, "line")} of imports between them.`);
    hover = null;
    hoverLink = null;
    if (picked && !layout.byId.has(picked)) picked = null;
    if (open && !lightOf(s.map, open)) open = null;
    const b = partsG.getBBox(), pad = 16;
    view.bound({ x: b.x - pad, y: b.y - pad, w: b.width + pad * 2, h: b.height + pad * 2 });
    view.fit(false);
    framedFor = framedKey(null, null);
  }
  redraw(s);
}
var framedFor = null;
var framedKey = (pick, row2) => `${shownFor}|${pick ?? ""}|${row2 ?? ""}`;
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
      const ahead = along(s.from, s.to), i = ahead >= 0 ? ahead : along(s.to, s.from);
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
var linkTag = el("span", "is-link");
var stepsFor = null;
var cardFor = null;
function redraw(s = onStage()) {
  if (!layout || !s) return;
  const L = layout, focus = picked ?? hover, links = L.links;
  const joined = picked ? /* @__PURE__ */ new Set([picked, ...links.filter((l2) => l2.from === picked || l2.to === picked).flatMap((l2) => [l2.from, l2.to])]) : null;
  const mine = (l2) => !picked || l2.from === picked || l2.to === picked;
  const lit = !picked && open && !ownBlocks() ? lightOf(s.map, open) : null;
  const anyFocus = hoverLink !== null || !!focus || !!lit;
  for (const g of partsG.querySelectorAll(".arch-link")) {
    const i = Number(g.dataset.link), l2 = links[i];
    const near = lit ? L.wired && lit.links.has(i) || hoverLink === i : hoverLink !== null ? hoverLink === i : !!focus && (l2.from === focus || l2.to === focus), on = near && mine(l2);
    g.classList.toggle("is-on", on);
    g.classList.toggle("is-dim", anyFocus && !on);
    g.classList.toggle("is-used", !lit && !!focus && l2.to === focus && !l2.both);
    g.classList.toggle("is-off", !mine(l2));
  }
  const kept = joined ?? lit?.parts ?? null;
  const back = (id) => !!kept && !kept.has(id);
  for (const g of partsG.querySelectorAll(".arch-part")) {
    const id = g.dataset.part;
    g.classList.toggle("is-hot", id === focus || id === picked || !!lit?.hot && lit.parts.has(id));
    g.classList.toggle("is-dim", back(id));
  }
  for (const [id, t] of tagOf) {
    t.classList.toggle("is-on", id === picked);
    t.classList.toggle("is-hot", id === focus && id !== picked || !!lit?.hot && lit.parts.has(id));
    t.classList.toggle("is-dim", back(id));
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
    linkTag.replaceChildren(el("i", "", `${l.how}${l.at || l.sure ? "" : " \xB7 a guess"}`), el("b", "", l.what || l.how), el("em", "", `${a.name} ${l.both ? "+" : "\u2192"} ${b.name}`));
    linkTag.style.setProperty("--x", String(x));
    linkTag.style.setProperty("--y", String(y));
  }
  linkTag.classList.toggle("is-shown", !!(l && a && b));
  const cm = shape === "code" ? codeOn() : null, sc = shape === "screens" ? screensOn() : null, ch = shape === "changes" ? changesOn() : null;
  const part = picked && !cm && !sc ? s.map.parts.find((x) => x.id === picked) : void 0, leans = depsOn();
  const piece = cm && picked ? cm.parts.find((x) => x.id === picked) : void 0, screen = sc && picked ? sc.screens.find((x) => `${SCR}${x.id}` === picked) : void 0;
  const pkg = picked?.startsWith(PKG) && leans ? packagesOf(leans, s.map).find((x) => x.id === picked) : void 0, lighted = framedKey(picked, open);
  if (lighted !== framedFor) {
    framedFor = lighted;
    frame(shape === "flow" && !picked && open === `flow:${flowId}` ? null : joined ?? lit?.parts ?? null);
  }
  const kind = cm ? "code" : sc ? "screens" : ch ? "changes" : shape === "data" ? "data" : "";
  const subject = `${readFor}|${kind}|${picked ?? ""}`;
  if (subject !== listsFor) {
    listsFor = subject;
    lists = new Set(pkg ? ["used"] : sc ? screen ? ["to", "from"] : ["screens"] : ch ? part ? ["top", "with"] : ["most", "together"] : kind === "data" && !part ? ["holders", "many", "unread"] : []);
  }
  const p = current(), read = cm ?? sc ?? ch, built = read ? `Read ${ago(read.at)}` : `Built ${ago(s.at)}`;
  const key = `${lighted}|${[...lists].join(",")}|${built}`;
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
    part: (id) => {
      picked = id;
      showShape("system");
    },
    // (while a flow is drawn, opening another flow's row draws that one, and shutting its own goes back to the map
    // it was drawn over)
    toggle: (k) => {
      const shut = open === k;
      open = shut ? null : k;
      if (shape === "flow" && shut && k === `flow:${flowId}`) {
        showShape(backTo);
        return;
      }
      if (shape !== "flow" || !open?.startsWith("flow:") || open === `flow:${flowId}`) {
        redraw();
        return;
      }
      flowId = open.slice(5);
      drawActs();
      drawMap(p, s);
    },
    drawn: shape === "flow" && flowId ? { id: flowId, back: SHAPE_NAME[backTo][0] } : null,
    draw: (id) => showShape(id ? "flow" : backTo, id ?? void 0),
    lists,
    fold: (k) => {
      lists = new Set(lists);
      if (!lists.delete(k)) lists.add(k);
      redraw();
    },
    hide: () => hidePanel(true),
    again: () => void build(p, gaps),
    rebuild: () => void build(p),
    reread: (what) => readMap(p, s, what),
    flows: () => void moreFlows(p, s)
  };
  const of = { folder: folderOf(p), short: shortPath(folderOf(p)), built };
  const held = card.contains(document.activeElement) ? document.activeElement.dataset.k : void 0;
  card.replaceChildren(...cm ? piece ? codePartCard(piece, cm, acts2) : codeCard(of, cm, acts2) : sc ? screen ? screenCard(screen, sc, s.map, acts2) : screensCard(of, sc, acts2) : part ? ch ? changePartCard(part, ch, s.map, acts2) : partCard(part, s.map, acts2) : pkg ? packageCard(pkg, s.map, acts2) : ch ? changesCard(of, ch, s.map, acts2) : kind === "data" ? dataCard(of, s.map, acts2) : projectCard(of, s.map, acts2, gaps, s.moved));
  const same = held ? card.querySelector(`[data-k="${CSS.escape(held)}"]`) : null;
  if (same) same.focus({ preventScroll: true });
  else if (document.activeElement === document.body && turned) card.querySelector("h3, button")?.focus({ preventScroll: true });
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
  if (e.key !== "Escape" || e.defaultPrevented || !picked && !open) return;
  if (picked) picked = null;
  else open = null;
  redraw();
});
function busy(p) {
  if (!building) return false;
  problem.set(p.id, { text: `Wait for ${building.project === p.id ? "this" : projects.find((x) => x.id === building.project)?.name ?? "the other"} read to finish.`, allow: false, wait: true, title: "A read is running" });
  return true;
}
async function startRead(p, what, req, ended, instead) {
  problem.delete(p.id);
  const run = { project: p.id, what, at: Date.now(), text: "" };
  building = run;
  tickReading();
  let task;
  if (typeof req === "function") {
    drawList();
    await drawMain();
    task = await req(run).catch((err) => {
      if (err instanceof Nothing) problem.set(p.id, { text: err.message, allow: false, title: err.title });
      else if (!(err instanceof Declined)) problem.set(p.id, { text: err.message, allow: false, what });
      return null;
    });
    if (!task) {
      if (building === run) building = null;
      drawList();
      if (current()?.id === p.id) await drawMain();
      return;
    }
  } else task = req;
  const started = await lobby.agent.run(task, (e) => {
    if (e.type === "text") {
      if (run.said !== void 0 && e.message !== run.said) run.text += "\n";
      run.said = e.message;
      run.text += e.text;
      return;
    }
    if (building === run) building = null;
    for (const [id, t] of problem) if (t.wait) problem.delete(id);
    void ended(run.text, e.outcome, e.reason).catch(() => {
      problem.set(p.id, { text: endedText("completed"), allow: false, what });
      drawList();
      void drawMain();
    });
  }).catch((err) => ({ ok: false, reason: `The read could not start: ${err.message}` }));
  if (!started.ok) {
    if (building === run) building = null;
    const allow2 = /switched off/i.test(started.reason);
    if (allow2 || !await instead?.()) problem.set(p.id, { text: started.reason, allow: allow2, what });
  } else {
    run.taskId = started.taskId;
    if (run.stop) void lobby.agent.cancel(started.taskId).catch(() => void 0);
  }
  drawList();
  await drawMain();
}
async function cancel() {
  if (!building) return;
  if (building.taskId) await lobby.agent.cancel(building.taskId).catch(() => void 0);
  else building.stop = true;
}
async function build(p, refused) {
  if (building?.project === p.id && building.what === "map") return;
  if (busy(p)) {
    await drawMain();
    return;
  }
  const folder = folderOf(p), before = saved.get(p.id) ?? null;
  await startRead(
    p,
    "map",
    { prompt: promptFor(folder, { again: !!before, ...refused?.length ? { refused } : {} }), ...before ? { data: keptForRead(before.map) } : {}, project: folder },
    (text, outcome, reason) => finish(p, text, outcome, before, reason)
  );
}
async function finish(p, text, outcome, before, reason) {
  const map = outcome === "completed" ? readAnswer(text) : void 0;
  if (map) {
    problem.delete(p.id);
    const moved = before ? movedOf(before.map, map) : [];
    const s = { v: 2, project: p.id, name: p.name, at: Date.now(), map, ...moved.length ? { moved } : {} };
    saved.set(p.id, s);
    for (const [kept, key] of [[deps, depsKeyOf], [changes2, changesKeyOf], [screens, screensKeyOf]]) {
      if (kept.get(p.id)) {
        kept.set(p.id, null);
        void lobby.state.remove(key(p.id)).catch(() => void 0);
      }
    }
    index = [{ v: 2, project: p.id, name: p.name, at: s.at, parts: map.parts.length }, ...index.filter((x) => x.project !== p.id)];
    try {
      await lobby.state.set(keyOf(p.id), s);
      await lobby.state.set("index", index);
    } catch (err) {
      problem.set(p.id, { text: `The map is shown but could not be kept: ${err.message}`, allow: false, title: "Not saved" });
    }
  } else if (outcome !== "cancelled") {
    problem.set(p.id, { text: endedText(outcome, reason), allow: false, what: "map" });
  }
  drawList();
  if (current()?.id === p.id) await drawMain();
}
async function readLeans(p, s) {
  if (busy(p)) {
    shape = "system";
    await drawMain();
    return;
  }
  const folder = folderOf(p);
  await startRead(p, "deps", { prompt: depsPrompt(folder), data: depsData(s.map), project: folder }, async (text, outcome, reason) => {
    const got = outcome === "completed" ? readDeps(text) : void 0;
    if (got) {
      const kept = { v: 1, project: p.id, map: s.at, at: Date.now(), ...got };
      deps.set(p.id, kept);
      await keep(p, depsKeyOf(p.id), kept, "What it depends on is");
    } else if (outcome !== "cancelled") {
      problem.set(p.id, { text: endedText(outcome, reason), allow: false, what: "deps" });
    }
    drawList();
    if (current()?.id === p.id) await drawMain();
  });
}
async function moreFlows(p, s) {
  if (busy(p)) {
    await drawMain();
    return;
  }
  const folder = folderOf(p);
  await startRead(p, "flows", { prompt: flowsPrompt(folder), data: flowsData(s.map), project: folder }, async (text, outcome, reason) => {
    const got = outcome === "completed" ? readFlows(text, s.map) : void 0;
    const now = saved.get(p.id);
    if (got?.length && now === s) {
      const next = { ...s, map: { ...s.map, flows: [...s.map.flows, ...got] } };
      saved.set(p.id, next);
      lists = /* @__PURE__ */ new Set([...lists, "flows"]);
      await keep(p, keyOf(p.id), next, "The new flows are");
    } else if (got) {
      problem.set(p.id, { text: now === s ? "Your agent found no flows this map doesn't have." : "The map was built again while it read: find more flows on this one.", allow: false, title: "No new flows" });
    } else if (outcome !== "cancelled") {
      problem.set(p.id, { text: endedText(outcome, reason), allow: false, what: "flows" });
    }
    drawList();
    if (current()?.id === p.id) await drawMain();
  });
}
async function keep(p, key, value, what) {
  await lobby.state.set(key, value).catch((err) => {
    problem.set(p.id, { text: `${what} shown but could not be kept: ${err.message}`, allow: false, title: "Not saved" });
  });
}
var Declined = class extends Error {
};
var Nothing = class extends Error {
  constructor(title, text) {
    super(text);
    this.title = title;
  }
};
async function git(argv, purpose, none = false) {
  const r = await lobby.commands.run(argv, { purpose, timeoutMs: 12e4 }).catch((err) => ({ ok: false, reason: err.message }));
  if (!r.ok) throw /chose not to run/i.test(r.reason) ? new Declined() : new Error(r.reason);
  if (r.code !== 0 && !(none && r.code === 1)) throw new Error(`git stopped: ${r.stderr.trim().split("\n")[0] || `code ${r.code}`}`);
  return { out: r.stdout, cut: r.truncated };
}
async function commandsOn(why, again) {
  if (await lobby.permissions.request(["commands"]).catch(() => false)) return true;
  shape = "system";
  await drawMain();
  ask("Commands are off", `${why} Lobby still asks before each one runs.`, [
    { text: "Cancel", cls: "ghost" },
    { text: "Open settings", cls: "", go: () => void lobby.openSettings().catch(() => void 0) },
    { text: "Allow", cls: "primary", go: again }
  ]);
  return false;
}
async function readChanges(p, s) {
  if (busy(p)) {
    shape = "system";
    await drawMain();
    return;
  }
  if (!await commandsOn(`The Changes map needs one git command: it lists the files each commit touched in the last ${DAYS} days.`, () => void readChanges(p, s))) return;
  problem.delete(p.id);
  const run = { project: p.id, what: "changes", at: Date.now(), text: "" };
  building = run;
  tickReading();
  drawList();
  await drawMain();
  try {
    const log = await git(logArgs(folderOf(p)), `List the files each commit touched in the last ${DAYS} days, for its Changes map`);
    if (!run.stop) {
      const got = changesOf(log.out, s.map, log.cut);
      if (!got.commits) throw new Nothing("No changes to show", `It has no commits in the last ${DAYS} days.`);
      const kept = { v: 1, project: p.id, map: s.at, at: Date.now(), ...got };
      changes2.set(p.id, kept);
      await keep(p, changesKeyOf(p.id), kept, "What changed is");
    }
  } catch (err) {
    const none = err instanceof Nothing ? err : NOT_GIT.test(err.message) ? new Nothing("No git history", "This project is not a git repository, so it has no commits to read.") : null;
    if (none) problem.set(p.id, { text: none.message, allow: false, title: none.title });
    else if (!(err instanceof Declined)) problem.set(p.id, { text: err.message, allow: false, what: "changes" });
  }
  if (building === run) building = null;
  for (const [id, t] of problem) if (t.wait) problem.delete(id);
  drawList();
  if (current()?.id === p.id) await drawMain();
}
async function readScreens(p, s) {
  if (busy(p)) {
    shape = "system";
    await drawMain();
    return;
  }
  const folder = folderOf(p);
  await startRead(p, "screens", { prompt: screensPrompt(folder), data: screensData(s.map), project: folder }, async (text, outcome, reason) => {
    const got = outcome === "completed" ? screensOf(text, s.map) : void 0;
    if (got?.screens.length) {
      const kept = { v: 1, project: p.id, map: s.at, at: Date.now(), ...got };
      screens.set(p.id, kept);
      await keep(p, screensKeyOf(p.id), kept, "Its screens are");
    } else if (outcome !== "cancelled") {
      problem.set(p.id, got ? { text: "Your agent found no screens a person opens in this project.", allow: false, title: "No screens" } : { text: endedText(outcome, reason), allow: false, what: "screens" });
    }
    drawList();
    if (current()?.id === p.id) await drawMain();
  });
}
async function readCode(p) {
  if (busy(p)) {
    shape = "system";
    await drawMain();
    return;
  }
  if (!await commandsOn("The Code map needs two git commands: one lists the project's files, one finds what each imports.", () => void readCode(p))) return;
  const folder = folderOf(p);
  let survey = null;
  const keepCode = async (got) => {
    const kept = { v: 1, project: p.id, at: Date.now(), ...got };
    codes.set(p.id, kept);
    await keep(p, codeKeyOf(p.id), kept, "The Code map is");
  };
  const plain2 = async () => {
    const old = codes.get(p.id);
    if (!survey || old && old.summary !== PLAIN_SUMMARY) return false;
    await keepCode(plainCodeMap(survey));
    return true;
  };
  await startRead(p, "code", async (run) => {
    run.phase = "files";
    let bare = false;
    const listed = await git(listArgs(folder), "List the project's files").catch((err) => {
      if (!NOT_GIT.test(err.message)) throw err;
      bare = true;
      return git(findArgs(folder), "List the project's files").then((r) => ({ out: filesOf(r.out, folder), cut: r.cut }));
    });
    if (run.stop) return null;
    run.phase = "imports";
    const grepped = await git(bare ? bareGrepArgs(folder) : grepArgs(folder), "Find what each file imports", true).catch((err) => {
      if (err instanceof Declined) throw err;
      return { out: "", cut: false };
    });
    if (run.stop) return null;
    const sv = surveyOf(listed.out, grepped.out, listed.cut || grepped.cut);
    if (!sv.code.length) throw new Nothing("No code to map", "No code files were found in this project.");
    survey = sv;
    run.phase = "naming";
    return { prompt: codePrompt(), data: codeData(sv) };
  }, async (text, outcome, reason) => {
    const got = outcome === "completed" && survey ? codeMapOf(text, survey) : void 0;
    if (got) await keepCode(got);
    else if (outcome !== "cancelled" && !await plain2()) problem.set(p.id, { text: endedText(outcome, reason), allow: false, what: "code" });
    drawList();
    if (current()?.id === p.id) await drawMain();
  }, plain2);
}
function readMap(p, s, what) {
  void (what === "deps" ? readLeans(p, s) : what === "code" ? readCode(p) : what === "changes" ? readChanges(p, s) : readScreens(p, s));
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
  applyUi();
  grip.setAttribute("aria-valuenow", String(ui.wide));
  await loadProjects();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !building) void loadProjects();
  });
})();
