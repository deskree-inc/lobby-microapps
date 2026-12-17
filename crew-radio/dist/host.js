"use strict";
(() => {
  // src/radio.ts
  var LIMITS = { agent: 40, project: 100, path: 200, paths: 12, summary: 200, perPerson: 8, roster: 160 };
  var MINUTES = { min: 5, max: 480, default: 90 };
  var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
  var str = (v, max) => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
  var num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
  function normPath(raw) {
    let p = raw.trim().replace(/\\/g, "/");
    const star = p.search(/[*?[{]/);
    if (star >= 0) p = p.slice(0, p.lastIndexOf("/", star) + 1);
    p = p.replace(/\/{2,}/g, "/").replace(/^(\.\/)+/, "").replace(/^\/+/, "").replace(/\/+$/, "");
    return p === "." ? "" : p.slice(0, LIMITS.path);
  }
  function cleanIntent(v) {
    if (!isObj(v)) return void 0;
    const agent = str(v.agent, LIMITS.agent);
    if (!agent || !Array.isArray(v.paths)) return void 0;
    const paths = [...new Set(v.paths.filter((p) => typeof p === "string").map(normPath))].slice(0, LIMITS.paths);
    if (paths.length === 0) return void 0;
    return {
      agent,
      paths,
      project: str(v.project, LIMITS.project),
      summary: str(v.summary, LIMITS.summary),
      age: num(v.age, 0, 7 * 864e5),
      left: num(v.left, 0, MINUTES.max * 6e4)
    };
  }
  var ownerKey = (participant, agent) => `${participant}:${agent.toLowerCase()}`;

  // src/host.ts
  var host = window.lobby.host;
  var roster = /* @__PURE__ */ new Map();
  var names = /* @__PURE__ */ new Map();
  var BYTES = 55e3;
  var tell = (to, m) => host.send(to, m).catch(() => void 0);
  function wire(now = Date.now()) {
    const list = [...roster.values()].filter((h) => h.until > now).sort((a, b) => b.at - a.at).slice(0, LIMITS.roster).map((h) => ({ participant: h.participant, name: names.get(h.participant) ?? `Guest ${h.participant}`, agent: h.agent, project: h.project, paths: h.paths, summary: h.summary, age: now - h.at, left: h.until - now }));
    while (list.length && JSON.stringify(list).length > BYTES) list.pop();
    return list;
  }
  var queued = false;
  function broadcast() {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      void tell("all", { t: "roster", intents: wire() });
    }, 50);
  }
  function put(from, w, now = Date.now()) {
    roster.set(ownerKey(from, w.agent), { participant: from, agent: w.agent, project: w.project, paths: w.paths, summary: w.summary, at: now - w.age, until: now + w.left });
    const theirs = [...roster.entries()].filter(([, h]) => h.participant === from).sort((a, b) => b[1].at - a[1].at);
    for (const [key] of theirs.slice(LIMITS.perPerson)) roster.delete(key);
  }
  function dropAll(participant) {
    let changed = false;
    for (const [key, h] of roster) if (h.participant === participant) {
      roster.delete(key);
      changed = true;
    }
    return changed;
  }
  host.onMessage((from, data) => {
    const m = data;
    if (typeof m !== "object" || m === null || typeof from !== "number") return;
    if (m.t === "hello" && Array.isArray(m.intents)) {
      dropAll(from);
      for (const w of m.intents.slice(0, LIMITS.perPerson)) {
        const c = cleanIntent(w);
        if (c && c.left > 0) put(from, c);
      }
    } else if (m.t === "declare") {
      const c = cleanIntent(m.intent);
      if (!c) return;
      if (c.left > 0) put(from, c);
      else roster.delete(ownerKey(from, c.agent));
    } else if (m.t === "clear" && typeof m.agent === "string") {
      if (!roster.delete(ownerKey(from, m.agent.trim()))) return;
    } else return;
    broadcast();
  });
  host.onJoin(({ participant, name }) => {
    names.set(participant, name);
    void tell(participant, { t: "roster", intents: wire() });
    void tell(participant, { t: "hello?" });
  });
  host.onLeave((participant) => {
    if (dropAll(participant)) broadcast();
  });
  setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [key, h] of roster) if (h.until <= now) {
      roster.delete(key);
      changed = true;
    }
    if (changed) broadcast();
  }, 15e3);
  void host.people().then((people) => {
    for (const p of people) names.set(p.participant, p.name);
    void tell(0, { t: "hello?" });
  }).catch(() => void 0);
})();
