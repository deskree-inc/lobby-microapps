"use strict";
(() => {
  // src/deck.ts
  var UNSURE = "?";
  var BREAK = "\u2615";
  var DECKS = {
    fibonacci: { name: "Fibonacci", cards: ["0", "1", "2", "3", "5", "8", "13", "21", UNSURE, BREAK] },
    tshirt: { name: "T-shirt", cards: ["XS", "S", "M", "L", "XL", UNSURE, BREAK] },
    powers: { name: "Powers of 2", cards: ["0", "1", "2", "4", "8", "16", "32", UNSURE, BREAK] }
  };
  var isDeck = (v) => typeof v === "string" && Object.hasOwn(DECKS, v);
  var isCard = (deck, v) => typeof v === "string" && DECKS[deck].cards.includes(v);
  var sized = (deck) => DECKS[deck].cards.filter((c) => c !== UNSURE && c !== BREAK);
  function summarise(deck, votes) {
    const order = DECKS[deck].cards;
    const tally = order.map((c) => [c, votes.filter((v) => v === c).length]).filter(([, n]) => n > 0);
    const scale = sized(deck);
    const ranks = votes.map((v) => scale.indexOf(v)).filter((i) => i >= 0).sort((a, b) => a - b);
    if (ranks.length === 0) return { counted: 0, low: null, high: null, average: null, suggest: null, consensus: false, tally };
    const numeric = scale.every((c) => /^\d+$/.test(c));
    let average = null;
    let suggest;
    if (numeric) {
      const values = ranks.map((i) => Number(scale[i]));
      average = values.reduce((a, b) => a + b, 0) / values.length;
      let best = 0;
      scale.forEach((c, i) => {
        if (Math.abs(Number(c) - average) <= Math.abs(Number(scale[best]) - average)) best = i;
      });
      suggest = scale[best];
    } else {
      suggest = scale[ranks[Math.floor(ranks.length / 2)]];
    }
    return {
      counted: ranks.length,
      low: scale[ranks[0]],
      high: scale[ranks[ranks.length - 1]],
      average: average === null ? null : Math.round(average * 10) / 10,
      suggest,
      consensus: ranks.length >= 2 && ranks[0] === ranks[ranks.length - 1],
      tally
    };
  }
  function cut(v, max) {
    if (typeof v !== "string") return "";
    return [...v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").trim()].slice(0, max).join("").trim();
  }
  var STORY_MAX = 140;
  var HISTORY_MAX = 50;

  // src/host.ts
  var host = window.lobby.host;
  var started = Date.now().toString(36);
  var RETRY_MS = 250;
  var people = /* @__PURE__ */ new Map();
  var table = {
    deck: "fibonacci",
    story: "",
    phase: "voting",
    round: 1,
    estimate: null,
    history: []
  };
  var nameOf = (p) => people.get(p)?.name || (p === 0 ? "Host" : `Guest ${p}`);
  function view() {
    const shown = table.phase === "revealed";
    const seats = [...people].map(([p, x]) => ({ p, name: nameOf(p), watching: x.watching, voted: x.card !== null, card: shown ? x.card : null }));
    const votes = [...people.values()].flatMap((x) => x.card === null ? [] : [x.card]);
    return { t: "table", deck: table.deck, story: table.story, phase: table.phase, round: table.round, seats, summary: shown ? summarise(table.deck, votes) : null, estimate: table.estimate, history: table.history };
  }
  var owed = false;
  function tell() {
    owed = false;
    host.send("all", view()).then((r) => {
      if (!r?.ok) owed = true;
    }, () => {
      owed = true;
    });
  }
  setInterval(() => {
    if (owed) tell();
  }, RETRY_MS);
  function mine(p) {
    const m = { t: "mine", round: table.round, card: people.get(p)?.card ?? null };
    void host.send(p, m).catch(() => void 0);
  }
  function join(p, name) {
    if (people.has(p)) return;
    people.set(p, { name: cut(name, 32), watching: false, card: null });
    tell();
  }
  function fresh() {
    table.round += 1;
    table.phase = "voting";
    table.estimate = null;
    for (const x of people.values()) x.card = null;
  }
  function record() {
    const votes = [...people.values()].flatMap((x) => x.card === null ? [] : [x.card]);
    if (votes.length === 0) return;
    const sum = summarise(table.deck, votes);
    table.history.unshift({ id: `${started}-${table.round}`, story: table.story, estimate: table.estimate ?? sum.suggest, votes: sum.tally, at: Date.now() });
    table.history.length = Math.min(table.history.length, HISTORY_MAX);
  }
  host.onJoin((person) => join(person.participant, person.name));
  host.onLeave((p) => {
    if (people.delete(p)) tell();
  });
  var looking = /* @__PURE__ */ new Set();
  function lookUp(p) {
    if (looking.has(p)) return;
    looking.add(p);
    host.people().then((list) => {
      const person = list.find((y) => y.participant === p);
      if (person) {
        join(p, person.name);
        mine(p);
      }
    }, () => void 0).finally(() => looking.delete(p));
  }
  host.onMessage((from, data) => {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return;
    const x = people.get(from);
    if (!x) return lookUp(from);
    const d = data;
    const runs = from === 0;
    switch (d.t) {
      case "ask":
        void host.send(from, view()).catch(() => {
          owed = true;
        });
        return mine(from);
      case "vote":
        if (table.phase !== "voting" || d.round !== table.round || x.watching) return mine(from);
        if (d.card !== null && !isCard(table.deck, d.card)) return mine(from);
        if (x.card === d.card) return mine(from);
        x.card = d.card;
        mine(from);
        return tell();
      case "watch":
        if (typeof d.on !== "boolean" || x.watching === d.on) return;
        x.watching = d.on;
        if (d.on && table.phase === "voting") {
          x.card = null;
          mine(from);
        }
        return tell();
      case "story":
        if (!runs) return;
        table.story = cut(d.text, STORY_MAX);
        return tell();
      case "deck":
        if (!runs || !isDeck(d.deck) || d.deck === table.deck) return;
        table.deck = d.deck;
        fresh();
        tell();
        for (const p of people.keys()) mine(p);
        return;
      case "reveal":
        if (!runs || table.phase !== "voting") return;
        table.phase = "revealed";
        table.estimate = null;
        return tell();
      case "pick":
        if (!runs || table.phase !== "revealed") return;
        if (d.card !== null && !isCard(table.deck, d.card)) return;
        table.estimate = d.card;
        return tell();
      case "again":
        if (!runs) return;
        fresh();
        tell();
        for (const p of people.keys()) mine(p);
        return;
      case "next":
        if (!runs) return;
        if (table.phase === "revealed") record();
        table.story = "";
        fresh();
        tell();
        for (const p of people.keys()) mine(p);
        return;
    }
  });
  void host.people().then((list) => {
    for (const person of list) join(person.participant, person.name);
  }, () => void 0);
})();
