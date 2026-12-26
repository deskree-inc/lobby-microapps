"use strict";
(() => {
  // src/protocol.ts
  var MAX_ASKED = 20;
  var SECONDS = [10, 20, 40];
  var points = (left, all) => 700 + Math.round(300 * Math.max(0, Math.min(1, left / all)));

  // src/host.ts
  var host = window.lobby.host;
  var RETRY_MS = 250;
  var GRACE_MS = 400;
  var people = /* @__PURE__ */ new Map();
  var session = Date.now().toString(36);
  var quiz = { run: 0, phase: "lobby", title: "", seconds: 20, questions: [], n: 0, ends: 0 };
  var clock;
  var text = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  var nameOf = (p) => people.get(p)?.name || (p === 0 ? "Host" : `Guest ${p}`);
  function view() {
    const now = quiz.questions[quiz.n], shown = quiz.phase === "shown", asking = quiz.phase === "question" || shown;
    return {
      t: "quiz",
      id: `${session}-${quiz.run}`,
      phase: quiz.phase,
      title: quiz.title,
      n: quiz.n,
      total: quiz.questions.length,
      seconds: quiz.seconds,
      left: quiz.phase === "question" ? Math.max(0, quiz.ends - Date.now()) : 0,
      q: asking && now ? now.q : "",
      options: asking && now ? now.options : [],
      players: [...people].map(([p, x]) => ({ p, name: nameOf(p), score: x.score, answered: x.pick !== null, gained: shown ? x.gained : null })).sort((a, b) => b.score - a.score || a.p - b.p),
      answer: shown && now ? now.answer : null,
      counts: shown && now ? now.options.map((_, i) => [...people.values()].filter((x) => x.pick === i).length) : [],
      why: shown && now ? now.why : "",
      quote: shown && now ? now.quote : "",
      from: shown && now ? now.from : ""
    };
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
    const m = { t: "mine", id: `${session}-${quiz.run}`, n: quiz.n, pick: people.get(p)?.pick ?? null };
    void host.send(p, m).catch(() => void 0);
  }
  function join(p, name) {
    if (people.has(p)) return;
    people.set(p, { name: text(name, 32), score: 0, pick: null, left: 0, gained: null, told: 0 });
    tell();
  }
  function ask(n) {
    clearTimeout(clock);
    quiz.phase = "question";
    quiz.n = n;
    for (const x of people.values()) {
      x.pick = null;
      x.gained = null;
    }
    quiz.ends = Date.now() + quiz.seconds * 1e3;
    clock = setTimeout(show, quiz.seconds * 1e3 + GRACE_MS);
    tell();
    for (const p of people.keys()) mine(p);
  }
  function show() {
    if (quiz.phase !== "question") return;
    clearTimeout(clock);
    quiz.phase = "shown";
    const { answer } = quiz.questions[quiz.n];
    for (const x of people.values()) {
      if (x.pick === null) continue;
      x.gained = x.pick === answer ? points(x.left, quiz.seconds * 1e3) : 0;
      x.score += x.gained;
    }
    tell();
  }
  var allIn = () => people.size > 0 && [...people.values()].every((x) => x.pick !== null);
  function asked(v) {
    if (typeof v !== "object" || v === null) return void 0;
    const d = v, options = Array.isArray(d["options"]) ? d["options"].map((o) => text(o, 160)) : [];
    const q = text(d["q"], 300), answer = d["answer"];
    if (!q || options.length !== 4 || options.some((o) => !o) || !Number.isInteger(answer) || answer < 0 || answer > 3) return void 0;
    return { q, options, answer, why: text(d["why"], 300), quote: text(d["quote"], 400), from: text(d["from"], 160) };
  }
  host.onJoin((x) => join(x.participant, x.name));
  host.onLeave((p) => {
    if (!people.delete(p)) return;
    if (quiz.phase === "question" && allIn()) show();
    else tell();
  });
  var looking = /* @__PURE__ */ new Set();
  function lookUp(p) {
    if (looking.has(p)) return;
    looking.add(p);
    host.people().then((list) => {
      const x = list.find((y) => y.participant === p);
      if (x) {
        join(p, x.name);
        mine(p);
      }
    }, () => void 0).finally(() => looking.delete(p));
  }
  host.onMessage((from, data) => {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return;
    const x = people.get(from);
    if (!x) return lookUp(from);
    const d = data, runs = from === 0;
    switch (d["t"]) {
      case "ask":
        if (Date.now() - x.told < 200) return;
        x.told = Date.now();
        void host.send(from, view()).catch(() => {
          owed = true;
        });
        return mine(from);
      case "pick": {
        const pick = d["pick"];
        if (quiz.phase !== "question" || d["n"] !== quiz.n || x.pick !== null || !Number.isInteger(pick) || pick < 0 || pick > 3) return mine(from);
        x.pick = pick;
        x.left = Math.max(0, quiz.ends - Date.now());
        mine(from);
        return allIn() ? show() : tell();
      }
      case "set": {
        if (!runs || quiz.phase === "question" || quiz.phase === "shown" || !Array.isArray(d["questions"])) return;
        const questions = d["questions"].slice(0, MAX_ASKED).map(asked).filter((q) => q !== void 0);
        quiz.questions = questions;
        quiz.title = text(d["title"], 80);
        quiz.seconds = SECONDS.find((s) => s === d["seconds"]) ?? 20;
        quiz.phase = "lobby";
        return tell();
      }
      case "start":
        if (!runs || quiz.phase !== "lobby" || !quiz.questions.length) return;
        quiz.run++;
        for (const y of people.values()) y.score = 0;
        return ask(0);
      case "show":
        if (runs) show();
        return;
      case "next":
        if (!runs || quiz.phase !== "shown") return;
        if (quiz.n + 1 < quiz.questions.length) return ask(quiz.n + 1);
        quiz.phase = "end";
        return tell();
      case "clear":
        if (!runs) return;
        clearTimeout(clock);
        quiz.phase = "lobby";
        quiz.questions = [];
        quiz.title = "";
        return tell();
    }
  });
  void host.people().then((list) => {
    for (const x of list) join(x.participant, x.name);
  }, () => void 0);
})();
