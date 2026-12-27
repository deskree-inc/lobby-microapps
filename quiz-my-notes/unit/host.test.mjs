// The live quiz's rules, run on dist/host.js with a stand-in for Lobby's host calls and a clock the test moves.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../dist/host.js", import.meta.url), "utf8");
const Q = (n) => ({ q: `Question ${n}?`, options: ["a", "b", "c", "d"], answer: 1, why: "because", quote: "a line", from: "Notes.md" });

async function start(people = [[0, "Alex"], [1, "Theo"], [2, "Priya"]]) {
  let now = 1_000_000, id = 0;
  const timers = new Map(), on = {}, sent = [];
  const list = people.map(([participant, name]) => ({ participant, name }));
  const host = {
    people: async () => list, onJoin: (cb) => { on.join = cb; }, onLeave: (cb) => { on.leave = cb; }, onMessage: (cb) => { on.message = cb; },
    send: async (to, data) => { sent.push([to, JSON.parse(JSON.stringify(data))]); return { ok: true }; },
  };
  class Clock extends Date { static now() { return now; } }
  vm.runInNewContext(code, { window: { lobby: { host } }, Date: Clock, setTimeout: (f, ms) => { timers.set(++id, { f, at: now + ms }); return id; }, clearTimeout: (t) => timers.delete(t), setInterval: () => 0 });
  await new Promise((r) => setImmediate(r));
  return {
    sent, on, say: (from, d) => on.message(from, d),
    view: () => sent.filter(([, d]) => d.t === "quiz").at(-1)[1],
    wait: (ms) => { now += ms; for (const [k, t] of [...timers]) if (t.at <= now) { timers.delete(k); t.f(); } },
  };
}
const begin = (g, n = 2) => { g.say(0, { t: "set", title: "Law", seconds: 20, questions: Array.from({ length: n }, (_, i) => Q(i)) }); g.say(0, { t: "start" }); };

test("nobody is told the answer, its reason or its line before it is shown", async () => {
  const g = await start();
  begin(g);
  g.say(1, { t: "pick", n: 0, pick: 1 });
  for (const [, d] of g.sent.filter(([, d]) => d.t === "quiz")) assert.deepEqual([d.answer, d.why, d.quote, d.from, d.counts.length], [null, "", "", "", 0]);
  assert.equal(g.view().players.find((p) => p.p === 1).answered, true);
  assert.equal(JSON.stringify(g.sent.filter(([to]) => to === "all")).includes('"pick"'), false);
});

test("the answer shows once everyone answered, and being right counts for more than being fast", async () => {
  const g = await start();
  begin(g);
  g.say(1, { t: "pick", n: 0, pick: 1 });
  g.say(2, { t: "pick", n: 0, pick: 0 });
  g.wait(10_000);
  assert.equal(g.view().phase, "question");
  g.say(0, { t: "pick", n: 0, pick: 1 });
  const v = g.view();
  assert.deepEqual([v.phase, v.answer, v.counts], ["shown", 1, [1, 2, 0, 0]]);
  assert.deepEqual(v.players.map((p) => [p.name, p.score]), [["Theo", 1000], ["Alex", 850], ["Priya", 0]]);
});

test("the clock ends a question, and a late or second answer changes nothing", async () => {
  const g = await start();
  begin(g);
  g.say(1, { t: "pick", n: 0, pick: 0 });
  g.say(1, { t: "pick", n: 0, pick: 1 });
  g.wait(20_500);
  assert.equal(g.view().phase, "shown");
  g.say(2, { t: "pick", n: 0, pick: 1 });
  assert.deepEqual(g.view().players.map((p) => [p.p, p.score, p.gained]), [[0, 0, null], [1, 0, 0], [2, 0, null]]);
});

test("an answer meant for the last question is not taken for this one", async () => {
  const g = await start();
  begin(g);
  g.say(0, { t: "show" });
  g.say(0, { t: "next" });
  g.say(1, { t: "pick", n: 0, pick: 1 });
  assert.equal(g.view().players.find((p) => p.p === 1).answered, false);
});

test("only the host runs the quiz, and what it sends is checked", async () => {
  const g = await start();
  g.say(1, { t: "set", title: "x", seconds: 20, questions: [Q(0)] });
  g.say(1, { t: "start" });
  assert.equal(g.view().phase, "lobby");
  g.say(0, { t: "set", title: "x", seconds: 3, questions: [{ q: "no options" }, { ...Q(0), answer: 7 }, null, Q(1)] });
  assert.deepEqual([g.view().total, g.view().seconds], [1, 20]);
  g.say(0, { t: "start" });
  for (const bad of [null, [], "x", { t: "pick", n: 0, pick: 9 }, { t: "pick", n: 0, pick: "1" }, { t: "next" }, { t: "show" }]) g.say(1, bad);
  assert.equal(g.view().phase, "question");
});

test("the last one to wait for may leave, someone may come late, and the end keeps the order", async () => {
  const g = await start();
  begin(g, 1);
  g.say(0, { t: "pick", n: 0, pick: 1 });
  g.say(1, { t: "pick", n: 0, pick: 2 });
  g.on.leave(2);
  assert.equal(g.view().phase, "shown");
  g.on.join({ participant: 3, name: "Jun" });
  assert.equal(g.view().players.length, 3);
  g.say(0, { t: "next" });
  assert.deepEqual([g.view().phase, g.view().players[0].name], ["end", "Alex"]);
  g.say(0, { t: "clear" });
  begin(g, 1);
  assert.deepEqual(g.view().players.map((p) => p.score), [0, 0, 0]);
});

test("a page that asks without end is answered five times a second at most", async () => {
  const g = await start();
  begin(g);
  const before = g.sent.length;
  for (let i = 0; i < 500; i++) g.say(1, { t: "ask" });
  assert.ok(g.sent.length - before <= 2);
  g.wait(250);
  g.say(1, { t: "ask" });
  assert.ok(g.sent.length - before <= 4 && g.sent.length > before);
});

test("no quiz has the id of one before it, in this session or another", async () => {
  const g = await start();
  begin(g);
  const first = g.view().id;
  g.say(0, { t: "clear" }); begin(g);
  assert.notEqual(g.view().id, first);
});
