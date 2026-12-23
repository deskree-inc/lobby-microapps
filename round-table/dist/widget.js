// src/table.ts
var FACES = ["dana", "omar", "ines", "kai", "ivo"];
var SEATS = 5;
var MAX_QUESTION = 300;
var MAX_DETAILS = 4e3;
var MAX_FACT = 300;
var MAX_NAME = 24;
var MAX_CARES = 200;
var MAX_FACTS = 40;
var clamp = (v, a, b) => Math.max(a, Math.min(b, v));
var newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
var tidy = (s, max) => s.trim().replace(/\s+/g, " ").slice(0, max);
var onTable = (t) => t.facts.filter((f) => f.on).sort((a, b) => a.on - b.on);
function raw(t, s, without) {
  return (s.base ?? 0) + s.talk.reduce((n, x) => n + x.shift, 0) + t.facts.reduce((n, f) => n + (f.on && f.id !== without ? f.moves[s.id]?.shift ?? 0 : 0), 0);
}
var lean = (t, s, without) => clamp(raw(t, s, without), -100, 100);
var stands = (v) => v > 10 ? "for" : v < -10 ? "against" : "undecided";
function lastWords(t, s) {
  let best = { say: s.say, at: -1 };
  for (const f of t.facts) {
    const m = f.moves[s.id];
    if (f.on && m?.say && f.on > best.at) best = { say: m.say, about: f.text, at: f.on };
  }
  for (const x of s.talk) if (x.at >= best.at) best = { say: x.say, you: x.you, at: x.at };
  const { at: _, ...words } = best;
  return words;
}
function count(t) {
  const v = t.seats.filter((s) => s.in && s.base !== null).map((s) => stands(lean(t, s)));
  return { yes: v.filter((x) => x === "for").length, no: v.filter((x) => x === "against").length, open: v.filter((x) => x === "undecided").length, all: v.length };
}
function reach(t, f) {
  let total = 0, most, shift = 0;
  for (const s of t.seats) {
    if (!s.in) continue;
    const d = f.moves[s.id]?.shift ?? (f.forecast?.seat === s.id ? f.forecast.shift : 0);
    total += Math.abs(d);
    if (Math.abs(d) > Math.abs(shift)) {
      most = s;
      shift = d;
    }
  }
  return { total, most, shift };
}
var plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function addFact(t, f) {
  const text = tidy(f.text, MAX_FACT).replace(/\.$/, "");
  if (!text) throw new Error("Write the fact first.");
  const same = f.by === "round" ? void 0 : t.facts.find((x) => plain(x.text) === plain(text));
  if (same) return same;
  if (t.facts.length >= MAX_FACTS) throw new Error(`A table holds at most ${MAX_FACTS} facts. Remove one first.`);
  const added = { on: 0, moves: {}, ...f, id: newId(), text };
  t.facts.push(added);
  return added;
}
var ROLES = [
  { name: "Money", cares: "What it costs, what it brings in, and what happens if the numbers are wrong." },
  { name: "Law", cares: "Rules, contracts, permits and who is liable." },
  { name: "People", cares: "The people who will live with this every day, and how they will take it." },
  { name: "Practical", cares: "Whether it can really be done: time, hands, tools and the order of steps." },
  { name: "Skeptic", cares: "What everyone else is too hopeful about, and how this fails." },
  { name: "Customers", cares: "What the people who pay will notice, like or leave over." },
  { name: "Team", cares: "The workload, morale and skills of the people doing the work." },
  { name: "Family", cares: "Home life: time together, stress, and who picks up the slack." },
  { name: "Health", cares: "Safety, rest, and what this does to body and mind." },
  { name: "Future you", cares: "How this will look in ten years, and what you would regret." },
  { name: "Ethics", cares: "Whether it is fair, and to whom it is not." },
  { name: "Safety", cares: "What could hurt someone, how likely it is and how to prevent it." },
  { name: "Neighbors", cares: "Everyone nearby who has no vote but feels the effects." },
  { name: "Reputation", cares: "How this looks from outside, and whether trust grows or shrinks." }
];
function fiveRoles(given = []) {
  const named = given.map((r) => ({ name: tidy(r.name, MAX_NAME), cares: tidy(r.cares ?? "", MAX_CARES) })).filter((r) => r.name).slice(0, SEATS);
  const has = new Set(named.map((r) => plain(r.name)));
  return [...named, ...ROLES.filter((r) => !has.has(plain(r.name)))].slice(0, SEATS);
}
function verdict(t) {
  const c = count(t);
  if (!c.all) return "";
  return c.yes === c.all ? c.all === 1 ? "The only adviser left is for it." : `All ${c.all} are for it.` : c.no === c.all ? c.all === 1 ? "The only adviser left is against it." : `All ${c.all} are against it.` : `${c.yes} of ${c.all} ${c.yes === 1 ? "is" : "are"} for it.`;
}

// src/face.ts
var NS = "http://www.w3.org/2000/svg";
var LOOKS = {
  dana: { skin: "#c98d63", dark: "#a86f49", hair: "#2a1a16", cut: "bob", top: "#1f4fd8" },
  omar: { skin: "#e6b48c", dark: "#c98f66", hair: "#3a2a20", cut: "short", top: "#17643f", beard: true, lip: "#f3d9cf" },
  ines: { skin: "#8d5a3b", dark: "#6f4429", hair: "#17110f", cut: "bun", top: "#b8234a" },
  kai: { skin: "#f0c7a2", dark: "#d9a57b", hair: "#a4501f", cut: "curly", top: "#5a3fc0" },
  ivo: { skin: "#f1cdb0", dark: "#d9ab88", hair: "#8d8d92", brow: "#6e6e74", cut: "bald", top: "#2b2b30", glasses: true }
};
var BACK = {
  bob: "M46 92C42 34 74 22 100 22s58 12 54 70c-1 26 2 40 6 56-20 8-100 8-120 0 4-16 7-30 6-56z",
  bun: "M81 20a19 19 0 1 0 38 0a19 19 0 1 0-38 0z",
  curly: "M44 84c-8-10-5-24 4-30-3-13 8-24 20-22 5-11 21-15 31-7 10-8 26-4 31 7 12-2 23 9 20 22 9 6 12 20 4 30z"
};
var FRONT = {
  bob: "M48 90C46 46 70 32 100 32s53 14 53 62c-14-14-20-24-26-34-16 14-46 20-79 30z",
  bun: "M52 84C50 44 74 32 100 32s50 12 48 52c-8-20-26-30-48-30S60 64 52 84z",
  short: "M50 86C44 40 72 24 104 26c34 0 50 22 46 60-6-8-8-18-10-26-24 4-54 2-74-6-8 8-12 18-16 32z",
  curly: "M50 88C44 50 66 32 100 32s56 18 50 56c-5-5-7-12-8-19-9 3-15 0-19-7-7 7-17 7-23 0-6 7-16 7-23 0-4 7-10 10-19 7-1 7-3 14-8 19z",
  bald: "M50 96c-4-12-3-24 2-32 2 10 3 20 2 32zM150 96c4-12 3-24-2-32-2 10-3 20-2 32z"
};
function face(name) {
  const p = LOOKS[name], svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 200 200");
  svg.setAttribute("aria-hidden", "true");
  const add = (tag, attrs, to = svg) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    to.append(e);
    return e;
  };
  if (BACK[p.cut]) add("path", { d: BACK[p.cut], fill: p.hair });
  add("path", { d: "M10 200c4-34 40-40 90-40s86 6 90 40z", fill: p.top });
  add("path", { d: "M82 138h36v28c-8 12-28 12-36 0z", fill: p.dark });
  for (const cx of [51, 149]) add("circle", { cx, cy: 102, r: 9, fill: p.dark });
  add("path", { d: "M52 86c0-34 20-52 48-52s48 18 48 52c0 44-20 74-48 74S52 130 52 86z", fill: p.skin });
  if (p.beard) add("path", { d: "M53 104c4 40 22 58 47 58s43-18 47-58c-6 16-14 22-24 22-8-4-38-4-46 0-10 0-18-6-24-22z", fill: p.hair });
  add("path", { d: FRONT[p.cut], fill: p.hair });
  const eyes = add("g", { class: "eyes" });
  const whites = [79, 121].map((cx) => add("ellipse", { cx, cy: 103, rx: 9, ry: 7, fill: "#fff" }, eyes));
  const pupils = add("g", { class: "pupils", fill: "#17120f" }, eyes);
  for (const cx of [80, 120]) add("circle", { cx, cy: 104, r: 4.6 }, pupils);
  const brows = add("path", { fill: "none", "stroke-linecap": "round", stroke: p.brow ?? p.hair, "stroke-width": 5 });
  if (p.glasses) {
    const g = add("g", { fill: "none", stroke: "#17120f", "stroke-width": 3 });
    for (const cx of [79, 121]) add("circle", { cx, cy: 104, r: 15 }, g);
    add("path", { d: "M94 102q6-4 12 0" }, g);
  }
  add("path", { d: "M100 106q-6 14 2 16", fill: "none", stroke: p.dark, "stroke-width": 4, "stroke-linecap": "round" });
  const lips = p.lip ?? "#5b2320";
  const line2 = add("path", { fill: "none", stroke: lips, "stroke-width": 5, "stroke-linecap": "round" });
  const smile = add("path", { fill: "#fff", stroke: "#5b2320", "stroke-width": 3, "stroke-linejoin": "round" });
  const mood = (v) => {
    const m = clamp(v, -1, 1), by = 88, inner = by - m * 4, outer = by + m * 3, my = 143 - m * 3;
    for (const w of whites) w.setAttribute("ry", String(7 * clamp(1 + m * 0.15, 0.75, 1.15)));
    brows.setAttribute("d", `M66 ${outer}Q78 ${by - 6} 91 ${inner}M134 ${outer}Q122 ${by - 6} 109 ${inner}`);
    const open = m > 0.45;
    line2.setAttribute("d", open ? "M0 0" : `M83 ${my}Q100 ${my + m * 17} 117 ${my}`);
    line2.setAttribute("opacity", open ? "0" : "1");
    smile.setAttribute("d", open ? `M80 ${my - 3}Q100 ${my + 4} 120 ${my - 3}Q100 ${my + 22 * m} 80 ${my - 3}z` : "M0 0");
    smile.setAttribute("opacity", open ? "1" : "0");
  };
  mood(0);
  return { svg, mood };
}

// src/example.ts
var PEOPLE = [
  ["Money", "The school's budget, now and in three years.", -15, "I see small savings and one big unknown. I can't back this on hope.", "Heating and buses cost less with four days, but salaries stay the same. Until someone puts a number on it, the savings are a guess."],
  ["Law", "The hours and rules the school must keep.", -50, "Pupils must get a set number of hours a year. Five days into four doesn't fit yet.", "Drop a day and the hours have to go somewhere. Without a plan for them, the inspectors will stop this in the first term."],
  ["Teachers", "The people in front of the class.", 45, "A free day to plan lessons would keep good people here.", "Most of us plan at night and on Sundays. A quiet day would do more for us than a small raise."],
  ["Parents", "Families who work five days a week.", -75, "I work Fridays. Who looks after my kids?", "A day off for the school is a day of paid childcare for me. Not every family can carry that, and nobody has asked us yet."],
  ["Skeptic", "What everyone else is too hopeful about.", -60, "Everyone loves an idea until year two. Show me a school that kept it.", "Trials look good because everyone tries hard. I want to see what is left once the excitement has worn off."]
];
var FACTS = [
  ["Friday childcare is free", 3, {
    0: [-45, "Free childcare is lovely, and I have to pay for it. That eats the savings."],
    3: [105, "If Fridays are covered, I'm happy to try it."],
    4: [10, "That removes one complaint. Not the main one."]
  }],
  ["Test scores held steady at nearby schools", 4, {
    2: [15, "It matches what we expected. Rested classes learn better."],
    3: [30, "Good to know their results won't suffer."],
    4: [95, "Real results from schools like ours. I didn't expect to change my mind."]
  }],
  ["School days get 70 minutes longer", 1, {
    1: [85, "Longer days solve the hours problem. That was my main objection."],
    2: [-65, "Seventy more minutes a day? The youngest are done by two o'clock."],
    3: [-10, "Longer days help with pick-up, but my youngest will be tired."]
  }],
  ["Buses cost 18% less", 0, { 0: [70, "Now there is a real saving to point at. I'm in favor."] }],
  ["Two teachers leave if nothing changes", 2, {
    0: [35, "Replacing two teachers costs more than people think."],
    2: [30, "This is the part nobody wants to say out loud. People will go."],
    4: [15, "Fair. Doing nothing has a cost too."]
  }]
];
function example() {
  const seats = PEOPLE.map(([name, cares, base, say, why], i) => ({ id: `s${i}`, face: FACES[i], name, cares, in: true, base, say, why, talk: [] }));
  return {
    id: "example",
    example: true,
    created: 0,
    updated: 0,
    seats,
    question: "Should our school move to a four-day week?",
    details: "A primary school with 240 pupils and 14 teachers. The idea is to close on Fridays, starting next September.",
    facts: FACTS.map(([text, by, moves], k) => ({
      id: `e${k}`,
      text,
      by: `s${by}`,
      on: 0,
      moves: Object.fromEntries(seats.map((s, i) => [s.id, { shift: moves[i]?.[0] ?? 0, say: moves[i]?.[1] ?? "" }]))
    }))
  };
}

// src/store.ts
var KEY = "t.";
var CURRENT = "current";
var OFFER = "offer";
function isTable(v) {
  if (typeof v !== "object" || v === null) return false;
  const t = v;
  return typeof t.id === "string" && typeof t.question === "string" && Array.isArray(t.seats) && t.seats.length > 0 && Array.isArray(t.facts) && t.seats.every((s) => s && typeof s.id === "string" && Array.isArray(s.talk)) && t.facts.every((f) => f && typeof f.text === "string" && typeof f.moves === "object" && f.moves !== null);
}
async function readTable(id) {
  const v = await window.lobby.state.get(KEY + id);
  return isTable(v) ? v : id === "example" ? example() : void 0;
}
async function saveTable(t) {
  t.updated = Date.now();
  await window.lobby.state.set(KEY + t.id, t);
}
async function readCurrent() {
  const id = await window.lobby.state.get(CURRENT);
  return (typeof id === "string" ? await readTable(id) : void 0) ?? await readTable("example");
}
async function readOffer() {
  const v = await window.lobby.state.get(OFFER);
  return v && typeof v.question === "string" && Array.isArray(v.seats) ? v : void 0;
}
var saveOffer = (o) => window.lobby.state.set(OFFER, o);

// src/tools.ts
function serveTools(own) {
  const current = async () => own.table?.() ?? await readCurrent();
  document.modelContext.registerTool({
    name: "read_table",
    execute: async () => {
      const t = await current();
      return {
        question: t.question,
        details: t.details,
        example: !!t.example,
        verdict: verdict(t),
        advisers: t.seats.filter((s) => s.in).map((s) => ({ name: s.name, looksAfter: s.cares, lean: s.base === null ? null : Math.round(lean(t, s)), stands: s.base === null ? "not asked yet" : stands(lean(t, s)), says: lastWords(t, s).say })),
        onTheTable: onTable(t).map((f) => ({ fact: f.text, source: f.source ?? null })),
        stillUnknown: t.facts.filter((f) => !f.on && f.by !== "round").map((f) => ({ fact: f.text, wouldMoveMost: reach(t, f).most?.name ?? null })),
        decided: t.decided ? { choice: t.decided.choice, why: t.decided.why } : null
      };
    }
  });
  document.modelContext.registerTool({
    name: "offer_fact",
    execute: async (input) => {
      const { fact, source } = input;
      const t = await current();
      if (t.example) return { ok: false, reason: "Only the sample is on the table. Use offer_decision to draft the person's own decision first." };
      let f;
      try {
        f = addFact(t, { text: fact, by: "agent", ...source?.trim() ? { source: tidy(source, 200) } : {} });
      } catch (e) {
        return { ok: false, reason: e instanceof Error ? e.message : "The fact could not be added." };
      }
      await saveTable(t);
      own.changed({ table: t });
      return { ok: true, question: t.question, fact: f.text, onTheTable: f.on > 0, note: "The person sees it beside the table and decides whether to put it on." };
    }
  });
  document.modelContext.registerTool({
    name: "offer_decision",
    execute: async (input) => {
      const { question, details, seats } = input;
      const q = tidy(question, MAX_QUESTION);
      if (!q) return { ok: false, reason: "The question is empty." };
      const offer = { question: q, details: (details ?? "").trim().slice(0, MAX_DETAILS), seats: fiveRoles(seats), at: Date.now() };
      await saveOffer(offer);
      own.changed({ offer });
      return { ok: true, seats: offer.seats.map((s) => s.name), note: "The draft waits in Round table. The person starts it." };
    }
  });
}

// src/widget.ts
serveTools({ changed: () => void refresh() });
var $ = (s) => document.querySelector(s);
var widget = $(".widget");
var line = $(".line");
var faces = [];
async function refresh() {
  try {
    const [t, offer] = await Promise.all([readCurrent(), readOffer()]);
    $(".q").textContent = t.question;
    $(".sum").textContent = offer ? "New draft from your agent" : t.decided ? { yes: "Decided: go ahead", no: "Decided: don't", wait: "Decided: not yet" }[t.decided.choice] : verdict(t) || "Not asked yet";
    if (faces.length !== t.seats.length) {
      faces = t.seats.map((s) => face(s.face));
      line.replaceChildren(...faces.map((f) => f.svg));
    }
    const W = line.clientWidth, wide = W > 200, w = wide ? 58 : 40, gap = Math.min(w * 0.72, (W - w) / 4);
    line.style.setProperty("--w", `${w}px`);
    const order = t.seats.map((s, i) => ({ s, f: faces[i], v: s.base === null ? 0 : lean(t, s), x: 0 }));
    for (const o of order) o.x = w / 2 + (o.v + 100) / 200 * (W - w);
    order.sort((a, b) => a.x - b.x);
    for (let n = 0; n < 60; n++) {
      for (let j = 1; j < order.length; j++) {
        const d = gap - (order[j].x - order[j - 1].x);
        if (d > 0.01) {
          order[j].x += d / 2;
          order[j - 1].x -= d / 2;
        }
      }
      for (const o of order) o.x = clamp(o.x, w / 2, W - w / 2);
    }
    for (const o of order) {
      o.f.mood(o.v / 100);
      o.f.svg.style.left = `${o.x}px`;
      o.f.svg.style.opacity = o.s.in ? "1" : "0.3";
    }
  } catch (e) {
    $(".sum").textContent = e instanceof Error ? e.message : "The table could not be read.";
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
new ResizeObserver(() => void refresh()).observe(line);
void refresh();
