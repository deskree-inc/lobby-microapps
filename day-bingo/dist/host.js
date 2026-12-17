"use strict";
(() => {
  // src/squares.ts
  var SQUARES = [
    { id: "quick-draw", short: "Quick draw", text: "Answer an agent waiting on a permission within 1 minute.", source: "sessions" },
    { id: "hot-streak", short: "Hot streak", text: "Get three agents going again in a row, each within 2 minutes of it needing you.", source: "sessions" },
    { id: "next-please", short: "Next please", text: "Send an agent its next prompt within 2 minutes of it finishing a turn.", source: "sessions" },
    { id: "ten-turns", short: "Ten turns", text: "Agents finish ten turns today.", source: "sessions" },
    { id: "full-house", short: "Full house", text: "Three agents running at once.", source: "sessions" },
    { id: "crowded", short: "Crowded", text: "Four agents running at once.", source: "sessions" },
    { id: "globetrotter", short: "Globetrotter", text: "Agents work in three different projects today.", source: "sessions" },
    { id: "hands-free", short: "Hands free", text: "An agent works 20 minutes straight without needing you.", source: "sessions" },
    { id: "calm-hour", short: "Calm hour", text: "A whole hour with agents running and none waiting on you.", source: "sessions" },
    { id: "early-bird", short: "Early bird", text: "An agent is at work before 9 AM.", source: "sessions" },
    { id: "note-left", short: "Note left", text: "An agent leaves a handoff note.", source: "handoff-notes" },
    { id: "blocker-busted", short: "Unblocked", text: "Close a blocker note.", source: "handoff-notes" },
    { id: "tidy-up", short: "Tidy up", text: "Close three handoff notes today.", source: "handoff-notes" },
    { id: "fast-answer", short: "Fast answer", text: "Answer an agent\u2019s question on Ask-me desk within 5 minutes of it asking.", source: "ask-me-desk" },
    { id: "desk-clear", short: "Desk clear", text: "Answer every question asked today, with at least two asked.", source: "ask-me-desk" },
    { id: "your-call", short: "Your call", text: "Leave a question to your agent\u2019s own judgment.", source: "ask-me-desk" },
    { id: "all-green", short: "All green", text: "Every pull request of yours passes its checks.", source: "pr-radar" },
    { id: "reviewed", short: "Reviewed", text: "A review someone asked of you is done.", source: "pr-radar" },
    { id: "shipped", short: "Shipped", text: "One of your pull requests leaves the radar: merged or closed.", source: "pr-radar" },
    { id: "under-budget", short: "Under budget", text: "Still under your daily budget after 5 PM.", source: "spend-meter" },
    { id: "lean-morning", short: "Lean start", text: "Less than a quarter of your daily budget spent by noon.", source: "spend-meter" },
    { id: "heads-up", short: "Heads up", text: "Crew radio catches two agents about to edit the same files.", source: "crew-radio" },
    { id: "city-tour", short: "City tour", text: "An agent flies Code city to the file it means.", source: "code-city" },
    { id: "sightseer", short: "Sightseer", text: "Fly Code city to a file yourself.", source: "code-city" },
    { id: "estimated", short: "Estimated", text: "Settle an estimate in Planning poker.", source: "planning-poker" },
    { id: "stood-up", short: "Stood up", text: "Hold a standup in Standup room.", source: "standup-room" }
  ];
  var FREE = "free";
  var BY_ID = new Map(SQUARES.map((s) => [s.id, s]));
  var squareOf = (id) => BY_ID.get(id);
  function lines(size) {
    const out = [];
    for (let r = 0; r < size; r++) out.push([...Array(size)].map((_, c) => r * size + c));
    for (let c = 0; c < size; c++) out.push([...Array(size)].map((_, r) => r * size + c));
    out.push([...Array(size)].map((_, i) => i * size + i));
    out.push([...Array(size)].map((_, i) => i * size + (size - 1 - i)));
    return out;
  }
  function score(card2, done) {
    const on = (i) => card2.cells[i] === FREE || done.has(card2.cells[i]);
    const all = lines(card2.size);
    const bingos = [];
    let toGo = card2.size;
    let wanted = /* @__PURE__ */ new Set();
    all.forEach((line, n) => {
      const missing = line.filter((i) => !on(i));
      if (missing.length === 0) bingos.push(n);
      if (missing.length < toGo) {
        toGo = missing.length;
        wanted = new Set(missing);
      } else if (missing.length === toGo) missing.forEach((i) => wanted.add(i));
    });
    const real = card2.cells.filter((c) => c !== FREE);
    const ticked = real.filter((c) => done.has(c)).length;
    return { ticked, total: real.length, bingos, toGo, wanted: [...wanted].sort((a, b) => a - b), blackout: ticked === real.length };
  }

  // src/race.ts
  var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  function cleanCard(v) {
    if (!isObj(v) || typeof v.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v.day)) return void 0;
    const size = v.size;
    if (size !== 3 && size !== 4 && size !== 5) return void 0;
    if (!Array.isArray(v.cells) || v.cells.length !== size * size) return void 0;
    const cells = v.cells.map(String);
    const seen = /* @__PURE__ */ new Set();
    for (const [i, c] of cells.entries()) {
      const free = size % 2 === 1 && i === Math.floor(size * size / 2);
      if (free ? c !== FREE : !squareOf(c) || seen.has(c)) return void 0;
      seen.add(c);
    }
    return { day: v.day, size, cells, seed: typeof v.seed === "string" ? v.seed.slice(0, 40) : "" };
  }
  function onCard(card2, done) {
    if (!Array.isArray(done)) return [];
    const cells = new Set(card2.cells.filter((c) => c !== FREE));
    return [...new Set(done.map(String))].filter((c) => cells.has(c));
  }

  // src/host.ts
  var host = window.lobby.host;
  var card = null;
  var winner = null;
  var players = /* @__PURE__ */ new Map();
  var tell = (to, m) => host.send(to, m).catch(() => void 0);
  var list = () => [...players.values()].sort((a, b) => a.participant - b.participant);
  var queued = false;
  function broadcast() {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      void tell("all", { t: "race", card, players: list(), winner });
    }, 50);
  }
  function seat(participant, name) {
    const p = players.get(participant);
    if (p) p.name = name;
    else players.set(participant, { participant, name, done: [], bingoAt: null });
  }
  host.onMessage((from, data) => {
    const m = data;
    if (!m || typeof m !== "object" || typeof from !== "number") return;
    if (m.t === "card" && from === 0) {
      const c = cleanCard(m.card);
      if (!c || card && card.day === c.day && card.cells.join() === c.cells.join()) return;
      card = c;
      winner = null;
      for (const p of players.values()) {
        p.done = [];
        p.bingoAt = null;
      }
      void tell("all", { t: "ticks?" });
    } else if (m.t === "ticks") {
      if (!card || m.day !== card.day) return;
      if (!players.has(from)) seat(from, `Guest ${from}`);
      const p = players.get(from);
      p.done = [.../* @__PURE__ */ new Set([...p.done, ...onCard(card, m.done)])];
      if (p.bingoAt === null && score(card, new Set(p.done)).bingos.length > 0) {
        p.bingoAt = Date.now();
        if (!winner) winner = { participant: p.participant, name: p.name, at: p.bingoAt };
      }
    } else return;
    broadcast();
  });
  host.onJoin(({ participant, name }) => {
    seat(participant, name);
    void tell(participant, { t: "ticks?" });
    broadcast();
  });
  host.onLeave((participant) => {
    if (players.delete(participant)) broadcast();
  });
  void host.people().then((people) => {
    for (const p of people) seat(p.participant, p.name);
    broadcast();
    void tell(0, { t: "ticks?" });
  }).catch(() => void 0);
})();
