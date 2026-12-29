"use strict";
(() => {
  // src/protocol.ts
  var MOST_PRS = 5;
  var TITLE = 120;
  var keyOf = (pr) => `${pr.repo.toLowerCase()}#${pr.number}`;
  var isRepo = (s) => typeof s === "string" && /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(s);
  var whole = (v, most) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : void 0;
  function readPr(v) {
    const x = v;
    if (!x || typeof x !== "object" || !isRepo(x.repo)) return void 0;
    const number = whole(x.number, 1e9);
    if (!number) return void 0;
    const title = typeof x.title === "string" ? x.title.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, TITLE) : "";
    const files = whole(x.files, 1e6);
    return { repo: x.repo, number, title: title || `#${number}`, lines: whole(x.lines, 1e8) ?? null, ...files === void 0 ? {} : { files } };
  }

  // src/match.ts
  var MOST_APART = 4;
  var apart = (a, b) => a.lines === null || b.lines === null ? 1.5 : (Math.max(a.lines, b.lines) + 20) / (Math.min(a.lines, b.lines) + 20);
  var pairKey = (a, b) => [`${a.p}:${keyOf(a.pr)}`, `${b.p}:${keyOf(b.pr)}`].sort().join("|");
  function pairs(seats, refused2) {
    const all = [];
    for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) {
      const a = seats[i], b = seats[j];
      a.prs.forEach((x, m) => b.prs.forEach((y, n) => {
        if (!b.can.has(x.repo.toLowerCase()) || !a.can.has(y.repo.toLowerCase()) || keyOf(x) === keyOf(y)) return;
        const pair = [{ p: a.p, pr: x }, { p: b.p, pr: y }], far = apart(x, y);
        if (far <= MOST_APART && !refused2.has(pairKey(...pair))) all.push({ pair, cost: far + (m + n) * 0.05 });
      }));
    }
    all.sort((a, b) => a.cost - b.cost);
    const taken = /* @__PURE__ */ new Set();
    return all.flatMap(({ pair }) => {
      if (pair.some((s) => taken.has(s.p))) return [];
      pair.forEach((s) => taken.add(s.p));
      return [pair];
    });
  }

  // src/host.ts
  var host = window.lobby.host;
  var RETRY = 250;
  var WAIT = 10 * 6e4;
  var KEEP = 40;
  var people = /* @__PURE__ */ new Map();
  var swaps = [];
  var refused = /* @__PURE__ */ new Set();
  var last = 0;
  var count = 0;
  var owed = false;
  var open = (s) => s.state === "asked" || s.state === "on";
  var mine = (p) => swaps.find((s) => open(s) && s.sides.some((x) => x.p === p));
  var used = (p, pr) => swaps.some((s) => (s.state === "on" || s.state === "done") && s.sides.some((x) => x.p === p && keyOf(x.pr) === keyOf(pr)));
  function view() {
    const each = people.size > 60 ? 1 : people.size > 25 ? 2 : MOST_PRS;
    return { t: "room", people: [...people.values()].map(({ p, name, free, prs }) => ({ p, name, free, prs: prs.slice(0, each) })), swaps: swaps.filter((s) => open(s) || Date.now() - s.at < 36e5).slice(-KEEP), count };
  }
  function tell() {
    owed = false;
    host.send("all", view()).then((r) => {
      if (!r?.ok) owed = true;
    }, () => {
      owed = true;
    });
  }
  function begin(sides, yes = []) {
    swaps.push({ id: ++last, sides, state: "asked", yes, done: [], at: Date.now() });
    if (swaps.length > 400) swaps.splice(0, swaps.length - 400);
  }
  function end(s, why) {
    s.state = "off";
    s.why = why;
    s.at = Date.now();
  }
  function settle() {
    const seats = [...people.values()].filter((x) => x.free && !mine(x.p)).map((x) => ({ p: x.p, can: x.can, prs: x.prs.filter((pr) => !used(x.p, pr)) })).filter((x) => x.prs.length > 0);
    for (const pair of pairs(seats, refused)) begin(pair);
    tell();
  }
  setInterval(() => {
    const late = swaps.filter((s) => s.state === "asked" && Date.now() - s.at > WAIT);
    for (const s of late) {
      refused.add(pairKey(...s.sides));
      end(s, "nobody answered");
    }
    if (late.length) settle();
    else if (owed) tell();
  }, RETRY);
  function join(p, name) {
    if (people.has(p)) return;
    people.set(p, { p, name: typeof name === "string" ? name.replace(/\s+/g, " ").slice(0, 32) : `Guest ${p}`, free: false, prs: [], can: /* @__PURE__ */ new Set() });
    tell();
  }
  host.onJoin((x) => join(x.participant, x.name));
  host.onLeave((p) => {
    const who = people.get(p), s = mine(p);
    if (!who) return;
    people.delete(p);
    if (s) end(s, `${who.name} left`);
    settle();
  });
  var looking = /* @__PURE__ */ new Set();
  function lookUp(p) {
    if (looking.has(p)) return;
    looking.add(p);
    host.people().then((list) => {
      const x = list.find((y) => y.participant === p);
      if (x) join(p, x.name);
    }, () => void 0).finally(() => looking.delete(p));
  }
  host.onMessage((from, data) => {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return;
    const me = people.get(from), d = data;
    if (!me) return lookUp(from);
    const s = Number.isInteger(d.id) ? swaps.find((x) => x.id === d.id && x.sides.some((y) => y.p === from)) : void 0;
    const has = (list) => list.includes(from);
    switch (d.t) {
      case "ask":
        void host.send(from, view()).catch(() => {
          owed = true;
        });
        return;
      case "offer": {
        if (!Array.isArray(d.prs)) return;
        const seen = /* @__PURE__ */ new Set(), prs = d.prs.flatMap((x) => {
          const pr = readPr(x);
          return pr && !seen.has(keyOf(pr)) ? (seen.add(keyOf(pr)), [pr]) : [];
        }).slice(0, MOST_PRS);
        if (JSON.stringify(prs) === JSON.stringify(me.prs)) return;
        me.prs = prs;
        const now = mine(from);
        if (now?.state === "asked" && now.sides.some((x) => x.p === from && !seen.has(keyOf(x.pr)))) end(now, `${me.name} took it back`);
        return settle();
      }
      case "can": {
        if (!Array.isArray(d.repos)) return;
        const can = new Set(d.repos.filter(isRepo).slice(0, 500).map((r) => r.toLowerCase()));
        if (can.size === me.can.size && [...can].every((r) => me.can.has(r))) return;
        me.can = can;
        return settle();
      }
      case "free": {
        const asked = d.drop === true && d.on === false ? mine(from) : void 0, drop = asked?.state === "asked" && !has(asked.yes);
        if (typeof d.on !== "boolean" || d.on === me.free && !drop) return;
        me.free = d.on;
        if (drop) end(asked, `${me.name} can't right now`);
        return settle();
      }
      case "want": {
        const other = people.get(d.p), a = me.prs.find((x) => keyOf(x) === d.mine), b = other?.prs.find((x) => keyOf(x) === d.theirs);
        if (!other || other === me || !a || !b || mine(from) || mine(other.p) || used(from, a) || used(other.p, b)) return tell();
        begin([{ p: from, pr: a }, { p: other.p, pr: b }], [from]);
        return tell();
      }
      case "yes":
        if (s?.state !== "asked" || has(s.yes)) return;
        s.yes.push(from);
        if (s.yes.length === 2) {
          s.state = "on";
          s.at = Date.now();
        }
        return tell();
      case "no":
        if (!s || !open(s) || s.done.length) return;
        refused.add(pairKey(...s.sides));
        end(s, s.state === "on" ? `${me.name} called it off` : `${me.name} said no`);
        return settle();
      case "done":
        if (s?.state !== "on" || has(s.done)) return;
        s.done.push(from);
        if (s.done.length === 2) {
          s.state = "done";
          s.at = Date.now();
          count++;
          return settle();
        }
        return tell();
    }
  });
  void host.people().then((list) => {
    for (const x of list) join(x.participant, x.name);
  }, () => void 0);
})();
