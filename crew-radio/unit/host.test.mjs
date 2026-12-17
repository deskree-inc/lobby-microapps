// Runs the built dist/host.js against a stand-in for window.lobby.host, as Lobby would on the host's Mac. Shared
// sessions need a relay, which these tests don't run, so the roster is tested here.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../dist/host.js", import.meta.url), "utf8");
// host.js gathers changes for 50 ms before it tells everyone.
const tick = () => new Promise((r) => setTimeout(r, 70));

async function session(names = ["Ana", "Ben", "Cy"]) {
  const listeners = { join: [], leave: [], message: [] };
  const inbox = new Map();
  let people = names.map((name, participant) => ({ participant, name }));
  const deliver = (p, data) => { if (!inbox.has(p)) inbox.set(p, []); inbox.get(p).push(structuredClone(data)); };
  const host = {
    people: async () => people.map((x) => ({ ...x })),
    onJoin: (cb) => { listeners.join.push(cb); return () => undefined; },
    onLeave: (cb) => { listeners.leave.push(cb); return () => undefined; },
    onMessage: (cb) => { listeners.message.push(cb); return () => undefined; },
    send: async (to, data) => {
      assert.ok(JSON.stringify(data).length < 60_000, "a message fits the session's cap");
      if (to === "all") for (const x of people) deliver(x.participant, data);
      else if (people.some((x) => x.participant === to)) deliver(to, data);
      else return { ok: false, reason: "There is no such participant in this session." };
      return { ok: true };
    },
    remove: async () => undefined,
    end: async () => undefined,
  };
  const timers = [];
  let clock = Date.now();
  const FakeDate = class extends Date { static now() { return clock; } };
  const context = vm.createContext({ window: { lobby: { host } }, setInterval: (f, ms) => { const t = setInterval(f, ms); timers.push({ t, f }); return t; }, setTimeout, clearTimeout, Date: FakeDate, Math, Promise, JSON, Object, Array, Map, Set, Number, String, Boolean });
  vm.runInContext(code, context);
  await tick();
  return {
    sayNow: (from, data) => { for (const cb of listeners.message) cb(from, data); },
    tick,
    say: async (from, data) => { for (const cb of listeners.message) cb(from, data); await tick(); },
    join: async (participant, name) => { people.push({ participant, name }); for (const cb of listeners.join) cb({ participant, name }); await tick(); },
    leave: async (participant) => { people = people.filter((x) => x.participant !== participant); for (const cb of listeners.leave) cb(participant); await tick(); },
    roster: (p) => [...(inbox.get(p) ?? [])].reverse().find((m) => m.t === "roster")?.intents,
    got: (p) => inbox.get(p) ?? [],
    later: async (ms) => { clock += ms; for (const { f } of timers) f(); await tick(); },
    stop: () => timers.forEach(({ t }) => clearInterval(t)),
  };
}

const intent = (agent, paths, extra = {}) => ({ agent, paths, project: "lobby", summary: "", age: 0, left: 30 * 60_000, ...extra });

test("asks the host's own Lobby for what it announces as soon as it starts", async (t) => {
  const s = await session();
  t.after(s.stop);
  assert.deepEqual(s.got(0).at(-1), { t: "hello?" });
});

test("each Lobby's declarations reach everyone, with whose they are", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(1, { t: "declare", intent: intent("fix-login", ["src/auth/"]) });
  await s.say(2, { t: "declare", intent: intent("refactor", ["./src/auth/session.ts"], { summary: "split session" }) });
  const r = s.roster(0);
  assert.equal(r.length, 2);
  const ben = r.find((i) => i.participant === 1);
  assert.equal(ben.name, "Ben");
  assert.deepEqual(ben.paths, ["src/auth"]);
  const cy = r.find((i) => i.participant === 2);
  assert.deepEqual(cy.paths, ["src/auth/session.ts"]);
  assert.equal(cy.summary, "split session");
  assert.ok(cy.left > 29 * 60_000 && cy.left <= 30 * 60_000);
  assert.deepEqual(s.roster(1), r, "every Lobby hears the same roster");
});

test("declaring again replaces that agent's intent; clear takes it off; hello replaces a Lobby's whole set", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(1, { t: "declare", intent: intent("a", ["x"]) });
  await s.say(1, { t: "declare", intent: intent("A", ["y"]) });
  assert.deepEqual(s.roster(0).map((i) => i.paths[0]), ["y"], "agent names compare without case");
  await s.say(1, { t: "declare", intent: intent("b", ["z"]) });
  await s.say(1, { t: "clear", agent: "a" });
  assert.deepEqual(s.roster(0).map((i) => i.agent), ["b"]);
  await s.say(1, { t: "hello", intents: [intent("c", ["c1"]), intent("d", ["d1"])] });
  assert.deepEqual(s.roster(0).map((i) => i.agent).sort(), ["c", "d"]);
});

test("one Lobby cannot crowd the roster: at most 8 agents each, oldest give way", async (t) => {
  const s = await session();
  t.after(s.stop);
  for (let n = 0; n < 12; n++) { await s.say(1, { t: "declare", intent: intent(`agent-${n}`, ["p"], { age: 12 - n }) }); }
  const mine = s.roster(0).filter((i) => i.participant === 1);
  assert.equal(mine.length, 8);
  assert.ok(!mine.some((i) => i.agent === "agent-0"));
});

test("junk is ignored: no agent, no path, not an object", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(1, { t: "declare", intent: { agent: "", paths: ["x"] } });
  await s.say(1, { t: "declare", intent: { agent: "x", paths: "src" } });
  await s.say(1, "hello");
  await s.say(1, { t: "nonsense" });
  assert.equal(s.roster(0), undefined);
});

test("a newcomer gets the roster and is asked for its own; a Lobby that leaves takes its agents with it", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(1, { t: "declare", intent: intent("fix-login", ["src/auth/"]) });
  await s.join(5, "Dee");
  const got = s.got(5);
  assert.equal(got[0].t, "roster");
  assert.equal(got[0].intents.length, 1);
  assert.deepEqual(got[1], { t: "hello?" });
  await s.say(5, { t: "hello", intents: [intent("dee-bot", ["docs/"])] });
  assert.equal(s.roster(0).find((i) => i.participant === 5).name, "Dee");
  await s.leave(1);
  assert.deepEqual(s.roster(0).map((i) => i.agent), ["dee-bot"]);
});

test("intents run out", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(1, { t: "declare", intent: intent("short", ["a"], { left: 60_000 }) });
  await s.say(2, { t: "declare", intent: intent("long", ["b"], { left: 3_600_000 }) });
  await s.later(2 * 60_000);
  assert.deepEqual(s.roster(0).map((i) => i.agent), ["long"]);
});

test("a large roster still fits in one message", async (t) => {
  const s = await session(Array.from({ length: 40 }, (_, i) => `P${i}`));
  t.after(s.stop);
  const paths = Array.from({ length: 12 }, (_, i) => `${"deep/".repeat(30)}file-${i}.ts`);
  for (let p = 1; p < 40; p++) for (let a = 0; a < 8; a++) s.sayNow(p, { t: "declare", intent: intent(`agent-${a}`, paths, { summary: "s".repeat(200) }) });
  await s.tick();
  const r = s.roster(0);
  assert.ok(r.length > 0 && r.length < 160);
  assert.ok(JSON.stringify({ t: "roster", intents: r }).length < 60_000);
});

test("a burst of changes goes out as one roster", async (t) => {
  const s = await session();
  t.after(s.stop);
  for (let n = 0; n < 20; n++) s.sayNow(1, { t: "declare", intent: intent(`a${n % 5}`, [`p${n}`]) });
  await s.tick();
  assert.equal(s.got(2).filter((m) => m.t === "roster").length, 1);
  assert.equal(s.roster(2).length, 5);
});
