"use strict";
(() => {
  // src/protocol.ts
  var UPDATE_MAX = 4e3;
  var ITEM_MAX = 500;
  var ITEMS_MAX = 100;
  var HEADS_MAX = 5;
  var SIGNAL_MAX = 2e4;
  var SECONDS = [60, 90, 120, 180, 300];
  var cut = (v, max) => (typeof v === "string" ? v : "").replace(/\r/g, "").trim().slice(0, max);

  // src/host.ts
  var host = window.lobby.host;
  var born = Date.now().toString(36);
  var RETRY_MS = 250;
  var people = /* @__PURE__ */ new Map();
  var room = {
    n: 1,
    phase: "gathering",
    seconds: 90,
    order: [],
    turn: -1,
    startedAt: null,
    began: null,
    ended: null,
    items: [],
    nextItem: 1
  };
  var nameOf = (p) => people.get(p)?.name || (p === 0 ? "Host" : `Guest ${p}`);
  function view() {
    return {
      t: "room",
      id: `${born}-${room.n}`,
      phase: room.phase,
      seconds: room.seconds,
      seats: [...people].map(([p, x]) => ({ p, name: nameOf(p), update: x.update, voice: x.voice, quiet: x.quiet, spoke: x.spoke, took: x.took })),
      order: room.order,
      turn: room.turn,
      startedAt: room.startedAt,
      began: room.began,
      ended: room.ended,
      now: Date.now(),
      items: room.items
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
  function join(p, name) {
    if (people.has(p)) return;
    people.set(p, { name: cut(name, 32), update: "", voice: false, quiet: false, spoke: false, took: null, heads: 0 });
    if (room.phase === "running") room.order.push(p);
    tell();
  }
  var speaker = () => room.phase === "running" ? room.order[room.turn] : void 0;
  function advance() {
    const now = Date.now();
    const was = speaker();
    const x = was === void 0 ? void 0 : people.get(was);
    if (x && room.startedAt !== null) {
      x.spoke = true;
      x.took = now - room.startedAt;
    }
    let i = room.turn + 1;
    while (i < room.order.length && !people.has(room.order[i])) i++;
    if (i >= room.order.length) {
      room.phase = "done";
      room.turn = room.order.length;
      room.startedAt = null;
      room.ended = now;
    } else {
      room.turn = i;
      room.startedAt = now;
    }
  }
  function start(seconds, shuffle) {
    if (SECONDS.includes(seconds)) room.seconds = seconds;
    const order = [...people.keys()];
    if (shuffle === true) for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const x of people.values()) {
      x.spoke = false;
      x.took = null;
    }
    room.order = order;
    room.phase = "running";
    room.turn = -1;
    room.began = Date.now();
    room.ended = null;
    advance();
  }
  function add(kind, from, to, text) {
    if (!text || room.items.length >= ITEMS_MAX) return false;
    if (room.items.some((i) => i.kind === kind && i.text === text && i.to === to)) return false;
    room.items.push({ id: `${room.n}-${room.nextItem++}`, kind, from, fromName: nameOf(from), to, toName: to === null ? "" : nameOf(to), text, at: Date.now() });
    return true;
  }
  host.onJoin((person) => join(person.participant, person.name));
  host.onLeave((p) => {
    if (!people.has(p)) return;
    const theirs = speaker() === p;
    people.delete(p);
    if (theirs) {
      room.startedAt = null;
      advance();
    }
    tell();
  });
  var looking = /* @__PURE__ */ new Set();
  function lookUp(p) {
    if (looking.has(p)) return;
    looking.add(p);
    host.people().then((list) => {
      const person = list.find((y) => y.participant === p);
      if (person) join(p, person.name);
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
        return;
      case "update": {
        const text = cut(d.text, UPDATE_MAX);
        if (text === x.update) return;
        x.update = text;
        return tell();
      }
      case "voice": {
        const on = d.on === true;
        const quiet = on && d.quiet === true;
        if (x.voice === on && x.quiet === quiet) return;
        x.voice = on;
        x.quiet = quiet;
        return tell();
      }
      case "rtc": {
        const to = d.to;
        if (typeof to !== "number" || to === from || !x.voice || !people.get(to)?.voice) return;
        if (typeof d.d !== "object" || d.d === null || Array.isArray(d.d)) return;
        let size = SIGNAL_MAX + 1;
        try {
          size = JSON.stringify(d.d).length;
        } catch {
        }
        if (size > SIGNAL_MAX) return;
        void host.send(to, { t: "rtc", from, d: d.d }).catch(() => void 0);
        return;
      }
      case "item": {
        if (d.kind !== "blocker" && d.kind !== "question") return;
        const to = d.kind === "question" && typeof d.to === "number" && people.has(d.to) && d.to !== from ? d.to : null;
        if (add(d.kind, from, to, cut(d.text, ITEM_MAX))) tell();
        return;
      }
      case "heads": {
        if (!Array.isArray(d.lines)) return;
        let any = false;
        for (const line of d.lines.slice(0, HEADS_MAX)) {
          if (x.heads >= HEADS_MAX) break;
          if (add("heads-up", from, null, cut(line, ITEM_MAX))) {
            x.heads++;
            any = true;
          }
        }
        if (any) tell();
        return;
      }
      case "drop": {
        const i = room.items.findIndex((y) => y.id === d.id && (runs || y.from === from));
        if (i < 0) return;
        room.items.splice(i, 1);
        return tell();
      }
      case "done":
        if (speaker() !== from) return;
        advance();
        return tell();
      case "next":
        if (!runs || room.phase !== "running") return;
        advance();
        return tell();
      case "start":
        if (!runs || room.phase !== "gathering") return;
        start(d.seconds, d.shuffle);
        return tell();
      case "end":
        if (!runs || room.phase !== "running") return;
        {
          const was = speaker();
          const y = was === void 0 ? void 0 : people.get(was);
          if (y && room.startedAt !== null) {
            y.spoke = true;
            y.took = Date.now() - room.startedAt;
          }
        }
        room.phase = "done";
        room.startedAt = null;
        room.ended = Date.now();
        return tell();
      case "again":
        if (!runs || room.phase !== "done") return;
        room.n += 1;
        room.phase = "gathering";
        room.order = [];
        room.turn = -1;
        room.startedAt = room.began = room.ended = null;
        room.items = [];
        for (const y of people.values()) {
          y.spoke = false;
          y.took = null;
          y.heads = 0;
        }
        return tell();
    }
  });
  void host.people().then((list) => {
    for (const person of list) join(person.participant, person.name);
  }, () => void 0);
})();
