// src/board.ts
var MAX_FACTS = 120;
var MAX_LINKS = 240;
var SAMPLE_ID = "sample";
var openClashes = (b) => b.links.filter((l) => l.kind === "clash" && !l.trust);
var factOf = (b, id) => b.facts.find((f) => f.id === id);
var docOf = (b, f) => b.docs.find((d) => d.id === f.doc);
function distrusted(b) {
  return new Set(b.links.filter((l) => l.kind === "clash" && l.trust && l.trust !== "both").map((l) => l.trust === l.a ? l.b : l.a));
}
function sourceLine(b, f) {
  const name = docOf(b, f)?.name ?? f.source ?? "Your note";
  return f.where ? `${name}, ${f.where}` : name;
}
function day(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return void 0;
  const d = /* @__PURE__ */ new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? void 0 : v;
}
function flatten(s) {
  let text2 = "";
  const at = [];
  const put = (c, i) => {
    for (const u of c) {
      text2 += u;
      for (let k = 0; k < u.length; k++) at.push(i);
    }
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "[") {
      const mark = /^\[(?:page|slide|sheet) [^\]\n]{1,80}\]/.exec(s.slice(i, i + 100));
      if (mark) {
        i += mark[0].length - 1;
        if (!text2.endsWith(" ")) put(" ", i);
        continue;
      }
    }
    if (c === "\xAD") continue;
    if (c === "-" && /[A-Za-z]/.test(s[i - 1] ?? "") && /^-[ \t]*\r?\n[ \t]*[a-z]/.test(s.slice(i, i + 40))) {
      while (/[\s-]/.test(s[i + 1] ?? "")) i++;
      continue;
    }
    if (/[\s|\u00a0]/.test(c)) {
      if (!text2.endsWith(" ")) put(" ", i);
      continue;
    }
    if (/[\u2018\u2019\u201b\u2032]/.test(c)) put("'", i);
    else if (/[\u201c\u201d\u201f\u2033]/.test(c)) put('"', i);
    else if (/[\u2010-\u2015\u2212]/.test(c)) put("-", i);
    else put(c.toLowerCase(), i);
  }
  return { text: text2, at };
}
function findQuote(doc, quote) {
  const q = flatten(quote).text.trim();
  if (q === "") return null;
  const d = flatten(doc);
  const edge = (c) => c === void 0 || !/[\p{L}\p{N}]/u.test(c);
  for (let i = d.text.indexOf(q); i >= 0; i = d.text.indexOf(q, i + 1)) {
    if ((edge(q[0]) || edge(d.text[i - 1])) && (edge(q[q.length - 1]) || edge(d.text[i + q.length]))) {
      return [d.at[i], d.at[i + q.length - 1] + 1];
    }
  }
  return null;
}
function connect(b, from, to, kind, text2) {
  if (from === to || !factOf(b, from) || !factOf(b, to) || b.links.length >= MAX_LINKS) return void 0;
  const old = b.links.find((l) => l.a === from && l.b === to || l.a === to && l.b === from);
  if (old) {
    if (kind !== "clash" || old.kind === "clash") return void 0;
    old.kind = "clash";
    old.text = text2 || "Can both be true?";
    return old;
  }
  const link = { id: `l${b.next++}`, a: from, b: to, kind, text: text2 || (kind === "clash" ? "Can both be true?" : "") };
  b.links.push(link);
  return link;
}
var state = () => window.lobby.state;
var boardKey = (id) => `board.${id}`;
var entry = (b) => ({ id: b.id, title: b.title, updatedAt: b.updatedAt, facts: b.facts.length, open: openClashes(b).length, ...b.sample ? { sample: true } : {} });
async function listBoards() {
  return await state().get("boards") ?? [];
}
async function loadBoard(id) {
  return await state().get(boardKey(id));
}
async function saveBoard(b, touch = true) {
  if (touch) b.updatedAt = Date.now();
  await state().set(boardKey(b.id), b);
  await state().set("boards", [entry(b), ...(await listBoards()).filter((e) => e.id !== b.id)].sort((x, y) => y.updatedAt - x.updatedAt));
}
async function currentId() {
  const id = await state().get("current"), all = await listBoards();
  return all.some((e) => e.id === id) ? id : all[0]?.id;
}

// src/layout.ts
var CARD_W = 200;
var GAP_X = 56;
var GAP_Y = 46;
function apart(boxes, rounds) {
  for (let r = 0; r < rounds; r++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const dx = b.x - a.x, dy = b.y + b.h / 2 - a.y - a.h / 2;
      const ox = CARD_W + GAP_X - Math.abs(dx), oy = (a.h + b.h) / 2 + GAP_Y - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      if (ox < oy) {
        const s = (dx < 0 ? -1 : 1) * (ox + 1) / 2;
        a.x -= s;
        b.x += s;
      } else {
        const s = (dy < 0 ? -1 : 1) * (oy + 1) / 2;
        a.y -= s;
        b.y += s;
      }
    }
    if (!moved) return;
  }
}
function settle(board, boxes) {
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const at = new Map(boxes.map((b) => [b.id, b]));
  for (const f of board.facts) {
    const b = at.get(f.id);
    if (b) {
      f.x = Math.round(b.x - x0);
      f.y = Math.round(b.y - y0);
    }
  }
}
function byTime(board, height, aspect = 1.7) {
  const n = board.facts.length;
  if (n === 0) return;
  const area = board.facts.reduce((s, f) => s + (CARD_W + GAP_X * 1.7) * (height(f.id) + GAP_Y * 1.7), 0);
  const W = Math.max(CARD_W * 2.5, Math.sqrt(area * aspect * 1.15)), H = W / aspect;
  const dates = [...new Set(board.facts.flatMap((f) => f.date ?? []))].sort();
  const time = new Map(board.facts.map((f) => [f.id, f.date ? dates.length < 2 ? NaN : dates.indexOf(f.date) / (dates.length - 1) : NaN]));
  for (const f of board.facts) {
    if (f.date) continue;
    const near = board.links.flatMap((l) => l.a === f.id ? [time.get(l.b)] : l.b === f.id ? [time.get(l.a)] : []).filter((v) => !Number.isNaN(v));
    time.set(f.id, near.length ? near.reduce((a, b) => a + b, 0) / near.length : NaN);
  }
  board.facts.forEach((f, i) => {
    if (Number.isNaN(time.get(f.id))) time.set(f.id, n === 1 ? 0 : i / (n - 1));
  });
  const home = /* @__PURE__ */ new Map(), order = [...board.facts].sort((a, b) => time.get(a.id) - time.get(b.id));
  const boxes = order.map((f, i) => {
    const x = time.get(f.id) * (W - CARD_W);
    home.set(f.id, x);
    return { id: f.id, x, y: i * 0.618034 % 1 * Math.max(1, H - height(f.id)), h: height(f.id) };
  });
  const at = new Map(boxes.map((b) => [b.id, b]));
  for (let step = 0; step < 240; step++) {
    const heat = 1 - step / 240;
    for (const l of board.links) {
      const a = at.get(l.a), b = at.get(l.b);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      const pull = (d - (l.kind === "clash" ? 390 : 300)) / d * 0.06 * heat;
      a.x += dx * pull;
      a.y += dy * pull;
      b.x -= dx * pull;
      b.y -= dy * pull;
    }
    for (const b of boxes) {
      b.x += (home.get(b.id) - b.x) * 0.08;
      b.x = Math.max(0, Math.min(W - CARD_W, b.x));
      b.y = Math.max(0, Math.min(Math.max(0, H - b.h), b.y));
    }
    apart(boxes, 1);
  }
  apart(boxes, 400);
  settle(board, boxes);
}
function freeSpot(board, height, id, x, y) {
  const h = height(id), others = board.facts.filter((f) => f.id !== id);
  for (let r = 0; r < 60; r++) for (let k = 0; k < Math.max(1, r * 6); k++) {
    const t = k / Math.max(1, r * 6) * Math.PI * 2, px = x + Math.cos(t) * r * 45, py = y + Math.sin(t) * r * 36;
    if (others.every((f) => Math.abs(f.x - px) > CARD_W + 24 || py + h + 24 < f.y || py > f.y + height(f.id) + 24)) return { x: Math.round(px), y: Math.round(py) };
  }
  return { x, y };
}

// src/sample.ts
var DOCS = [
  ["d1", "Lease", "2026-02-01", "Lease: storeroom, Harbor Street. Signed 1 February 2026.\n11. The tenant keeps the storeroom clean and dry.\n12. The landlord repairs pipes within 7 days of written notice.\n13. The tenant insures its own stock."],
  ["d2", "Email from Priya", "2026-03-03", "Date: 3 March 2026\nTo: Tom, the landlord\n\nHi Tom, there is water on the floor by bay 4 again. Can someone look at the pipe this week?\nPriya"],
  ["d3", "Maintenance log", "2026-03-05", "5 March 2026 | Harbor Street, bay 4\nPipe checked, no fault found. No further action. T."],
  ["d4", "Alarm company call", "2026-03-14", "Call log, 14 March 2026, 02:10\nWater sensor triggered at Harbor Street. Guard on site at 02:31 reports the storeroom flooded, 20 cm deep."],
  ["d5", "Plumber's report", "2026-03-16", "16 March 2026, Harbor Street storeroom.\nFailed joint above bay 4. The joint had been corroded for months, and rust was easy to see."],
  ["d6", "Claim form", "2026-03-20", "Claim form, 20 March 2026\n[page 2] When did you first notice the problem? No sign of a leak before 14 March. We acted at once.\n[page 4] Value of stock lost in the flood: $61,500. See attached list."],
  ["d7", "Supplier invoices", "2026-02-28", "Supplier invoices, February 2026\nShelving stock | $30,200\nBoxed stock | $18,000\nTotal delivered to the storeroom: $48,200. Paid in full."]
];
var FACTS = [
  ["there is water on the floor by bay 4 again", "d2", "", "2026-03-03", 40, 40],
  ["Pipe checked, no fault found", "d3", "", "2026-03-05", 270, 232],
  ["The landlord repairs pipes within 7 days of written notice", "d1", "clause 12", void 0, 30, 420],
  ["the storeroom flooded, 20 cm deep", "d4", "02:31", "2026-03-14", 415, 480],
  ["No sign of a leak before 14 March", "d6", "page 2", "2026-03-20", 960, 40],
  ["Total delivered to the storeroom: $48,200", "d7", "", void 0, 690, 470],
  ["Value of stock lost in the flood: $61,500", "d6", "page 4", "2026-03-20", 1010, 290],
  ["The joint had been corroded for months", "d5", "", "2026-03-16", 655, 190]
];
var sampleTexts = () => Object.fromEntries(DOCS.map(([id, , , text2]) => [id, text2]));
function sampleBoard() {
  const texts = sampleTexts();
  const facts = FACTS.map(([quote, doc, where, date, x, y], i) => ({
    id: `f${i + 1}`,
    quote,
    doc,
    ...where ? { where } : {},
    ...date ? { date } : {},
    check: findQuote(texts[doc], quote) ? "found" : "missing",
    x,
    y
  }));
  return {
    id: SAMPLE_ID,
    sample: true,
    title: "Who pays for the flooded storeroom?",
    updatedAt: 0,
    next: 100,
    docs: DOCS.map(([id, name, date]) => ({ id, name, date })),
    facts,
    links: [
      { id: "l1", a: "f1", b: "f3", kind: "link", text: "starts the 7 days" },
      { id: "l2", a: "f1", b: "f2", kind: "link", text: "answered by this visit" },
      { id: "l3", a: "f3", b: "f4", kind: "link", text: "the repair was late" },
      { id: "l4", a: "f8", b: "f4", kind: "link", text: "the cause" },
      { id: "l5", a: "f4", b: "f7", kind: "link", text: "what was lost" },
      { id: "l6", a: "f2", b: "f8", kind: "clash", text: "Was the pipe fine on 5 March?" },
      { id: "l7", a: "f1", b: "f5", kind: "clash", text: "Was there a leak before the flood?" },
      { id: "l8", a: "f6", b: "f7", kind: "clash", text: "How much stock was really there?" }
    ],
    questions: [
      { q: "Who knew first?", a: "Priya reported water on 3 March. The landlord knew by 5 March at the latest, because the maintenance log records a visit that day.", facts: ["f1", "f2"] },
      { q: "Was the landlord late?", a: "The email of 3 March started the 7 days, so the repair was due by 10 March. The storeroom flooded on 14 March.", facts: ["f1", "f3", "f4"] },
      { q: "What's the weakest part of the claim?", a: "The claim form is contradicted twice: by Priya's email about an earlier leak, and by invoices $13,300 below the amount claimed.", facts: ["f5", "f1", "f7", "f6"] }
    ]
  };
}

// src/tools.ts
var text = (v) => typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
async function find(name) {
  const all = await listBoards(), want = text(name).toLowerCase();
  if (all.length === 0) return { error: "There is no board yet. The person makes one in Evidence board." };
  let id = want ? void 0 : await currentId();
  if (want) {
    const hits = all.filter((e) => e.id === want || e.title.toLowerCase() === want);
    const some = hits.length ? hits : all.filter((e) => e.title.toLowerCase().includes(want));
    if (some.length !== 1) return { error: `${some.length ? "More than one board has" : "No board has"} that name. The boards: ${all.map((e) => e.title).join("; ")}` };
    id = some[0].id;
  }
  return id && await loadBoard(id) || { error: "That board could not be read." };
}
var roughHeight = (b) => (id) => 74 + Math.ceil((factOf(b, id)?.quote.length ?? 0) / 21) * 20;
function serveTools(hooks = {}) {
  const tool = (name, execute) => document.modelContext.registerTool({ name, execute: async (i) => {
    await hooks.before?.();
    return execute(i);
  } });
  tool("list_boards", async () => ({ boards: (await listBoards()).map((e) => ({ name: e.title, facts: e.facts, disagreements_to_settle: e.open, ...e.sample ? { made_up_sample: true } : {} })) }));
  tool("get_board", async (i) => {
    const b = await find(i["board"]);
    if ("error" in b) return b;
    const lost = distrusted(b);
    return {
      name: b.title,
      ...b.sample ? { made_up_sample: true } : {},
      facts: b.facts.map((f) => ({ id: f.id, quote: f.quote, source: sourceLine(b, f), ...f.date ? { date: f.date } : {}, quote_checked: f.check, ...lost.has(f.id) ? { person_does_not_trust: true } : {} })),
      connections: b.links.filter((l) => l.kind === "link").map((l) => ({ between: [l.a, l.b], why: l.text })),
      disagreements: b.links.filter((l) => l.kind === "clash").map((l) => ({ between: [l.a, l.b], question: l.text, settled: l.trust === void 0 ? "not yet" : l.trust === "both" ? "both can be true" : `the person trusts ${l.trust}` }))
    };
  });
  tool("add_fact", async (i) => {
    if (hooks.busy?.()) return { error: "The person's agent is working on that board right now. Try again in a minute." };
    const b = await find(i["board"]);
    if ("error" in b) return b;
    if (b.sample) return { error: "That is the made-up sample board. Ask the person to make a board of their own first." };
    if (b.facts.length >= MAX_FACTS) return { error: `The board is full: ${MAX_FACTS} facts.` };
    const quote = text(i["quote"]), source = text(i["source"]), date = day(i["date"]);
    if (!quote || !source) return { error: "A fact needs a quote and a source." };
    if (i["date"] !== void 0 && !date) return { error: "The date is not a day written as YYYY-MM-DD." };
    const tie = ["connects_to", "disagrees_with"].flatMap((k) => i[k] === void 0 ? [] : [[k, text(i[k])]]);
    const lost = tie.find(([, id2]) => !factOf(b, id2));
    if (lost) return { error: `There is no fact ${lost[1]} on that board. get_board lists them.` };
    const id = `f${b.next++}`, near = tie[0] && factOf(b, tie[0][1]);
    b.facts.push({ id, quote, source, check: "unchecked", x: 0, y: 0, ...date ? { date } : {} });
    const height = roughHeight(b);
    if (b.facts.length === 1) byTime(b, height);
    else Object.assign(factOf(b, id), freeSpot(b, height, id, near ? near.x + 260 : 0, near ? near.y + 60 : Math.max(...b.facts.map((f) => f.y)) + 200));
    for (const [k, to] of tie) connect(b, id, to, k === "connects_to" ? "link" : "clash", text(i["why"]));
    await saveBoard(b);
    await hooks.after?.(b.id);
    return { added: id, board: b.title };
  });
}

// src/widget.ts
serveTools({ after: () => refresh() });
var $ = (s) => document.querySelector(s);
var widget = $(".widget");
var mini = document.querySelector(".mini");
function shape(name, attrs, cls = "") {
  const e = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (cls) e.setAttribute("class", cls);
  return e;
}
function draw(b) {
  const h = roughHeight(b), open = openClashes(b), n = open.length;
  if (b.facts.length) {
    const x0 = Math.min(...b.facts.map((f) => f.x)), y0 = Math.min(...b.facts.map((f) => f.y));
    const x1 = Math.max(...b.facts.map((f) => f.x)) + CARD_W, y1 = Math.max(...b.facts.map((f) => f.y + h(f.id)));
    mini.setAttribute("viewBox", `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
  }
  const string = (red) => b.links.filter((l) => open.includes(l) === red).flatMap((l) => {
    const p = factOf(b, l.a), q = factOf(b, l.b);
    return p && q ? [shape("line", { x1: p.x + CARD_W / 2, y1: p.y + 12, x2: q.x + CARD_W / 2, y2: q.y + 12 }, red ? "red" : "")] : [];
  });
  mini.replaceChildren(...string(false), ...b.facts.map((f) => shape("rect", { x: f.x, y: f.y, width: CARD_W, height: h(f.id), rx: 6 })), ...string(true));
  $(".title").textContent = b.title;
  $(".open").textContent = n ? `${n} to settle` : `${b.facts.length} fact${b.facts.length === 1 ? "" : "s"}`;
  $(".open").classList.toggle("red", n > 0);
  widget.setAttribute("aria-label", `Evidence board: ${b.title}. ${n} disagreements to settle.`);
}
async function refresh() {
  try {
    const id = await currentId();
    draw(id && await loadBoard(id) || sampleBoard());
  } catch (e) {
    mini.replaceChildren();
    $(".title").textContent = "";
    $(".open").textContent = e instanceof Error ? e.message : "Your boards could not be read.";
  }
}
widget.addEventListener("click", () => void window.lobby.openPage());
widget.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") void window.lobby.openPage();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
setInterval(() => {
  if (document.visibilityState === "visible") void refresh();
}, 15e3);
void refresh();
