// Runs the built dist/host.js against a stand-in for window.lobby.host, as Lobby would on the host's computer.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../dist/host.js", import.meta.url), "utf8"), tick = () => new Promise((r) => setTimeout(r, 0));
async function session(t, names = ["Ana", "Ben", "Cy"]) {
  const on = { join: [], leave: [], message: [] }, timers = [];
  let people = names.map((name, participant) => ({ participant, name })), last, clock = 1_800_000_000_000, down = false;
  const host = {
    people: async () => people, onJoin: (f) => on.join.push(f), onLeave: (f) => on.leave.push(f), onMessage: (f) => on.message.push(f),
    send: async (to, d) => { if (down) return { ok: false, reason: "busy" }; last = JSON.parse(JSON.stringify(d)); assert.ok(Buffer.byteLength(JSON.stringify(d)) <= 60_000, "fits Lobby's limit"); return { ok: true }; },
  };
  class Clock extends Date { static now() { return clock; } }
  vm.runInContext(code, vm.createContext({ window: { lobby: { host } }, setInterval: (f) => timers.push(f), Date: Clock }));
  await tick();
  const s = {
    say: async (from, d) => { on.message.forEach((f) => f(from, d)); await tick(); }, room: () => last, pass: async (ms) => { clock += ms; timers.forEach((f) => f()); await tick(); }, down: (v) => { down = v; },
    join: async (participant, name) => { people = [...people, { participant, name }]; on.join.forEach((f) => f({ participant, name })); await tick(); },
    leave: async (p) => { people = people.filter((x) => x.participant !== p); on.leave.forEach((f) => f(p)); await tick(); },
    seat: async (p, prs, can = ["o/r"], free = true) => { await s.say(p, { t: "offer", prs }); await s.say(p, { t: "can", repos: can }); await s.say(p, { t: "free", on: free }); },
  };
  return s;
}
const pr = (number, lines, more = {}) => ({ repo: "o/r", number, title: `Change ${number}`, lines, ...more }), states = (s) => s.room().swaps.map((x) => x.state);

test("two people whose changes are about as big are asked, and both have to say yes", async (t) => {
  const s = await session(t);
  await s.seat(0, [pr(1, 80)]);
  await s.seat(2, [pr(3, 2000)]);
  assert.deepEqual(s.room().swaps, [], "one is 20 times the other");
  await s.seat(1, [pr(2, 95)]);
  const [swap] = s.room().swaps;
  assert.deepEqual(swap.sides.map((x) => [x.p, x.pr.number]).sort(), [[0, 1], [1, 2]]);
  await s.say(2, { t: "yes", id: swap.id });
  assert.deepEqual(s.room().swaps[0].yes, [], "someone else can't answer it");
  await s.say(0, { t: "yes", id: swap.id });
  await s.say(0, { t: "yes", id: swap.id });
  assert.deepEqual(states(s), ["asked"]);
  await s.say(1, { t: "yes", id: swap.id });
  assert.deepEqual(states(s), ["on"]);
  await s.say(0, { t: "done", id: swap.id });
  await s.say(0, { t: "no", id: swap.id });
  await s.say(1, { t: "no", id: swap.id });
  assert.deepEqual(states(s), ["on"], "it can't be called off once one of them has reviewed");
  await s.say(1, { t: "done", id: swap.id });
  assert.deepEqual(states(s), ["done"]);
  assert.equal(s.room().count, 1);
  assert.equal(s.room().swaps.length, 1, "the same two changes aren't offered again");
});
test("nobody is asked who can't review the other's repository, isn't free, or has nothing up", async (t) => {
  const s = await session(t);
  await s.seat(0, [pr(1, 80)], []);
  await s.seat(1, [pr(2, 80)]);
  assert.deepEqual(s.room().swaps, []);
  await s.say(0, { t: "free", on: false });
  await s.say(0, { t: "can", repos: ["O/R"] });
  assert.deepEqual(s.room().swaps, []);
  await s.say(0, { t: "free", on: true });
  assert.deepEqual(states(s), ["asked"], "GitHub's names ignore case");
});
test("a no is not asked again, and the next fairest is", async (t) => {
  const s = await session(t);
  await s.seat(0, [pr(1, 80), pr(4, 300)]);
  await s.seat(1, [pr(2, 80)]);
  await s.say(1, { t: "no", id: 1 });
  const [a, b] = s.room().swaps;
  assert.equal(a.why, "Ben said no");
  assert.equal(b.sides.find((x) => x.p === 0).pr.number, 4);
  await s.say(1, { t: "no", id: b.id });
  assert.deepEqual(states(s), ["off", "off"]);
});
test("someone can ask for a swap themselves, whatever the sizes", async (t) => {
  const s = await session(t);
  await s.seat(0, [pr(1, 10)]);
  await s.seat(1, [pr(2, 5000)], ["o/r"], false);
  await s.say(0, { t: "want", mine: "o/r#1", theirs: "o/r#99", p: 1 });
  assert.deepEqual(s.room().swaps, []);
  await s.say(0, { t: "want", mine: "o/r#1", theirs: "o/r#2", p: 1 });
  assert.deepEqual(s.room().swaps[0].yes, [0]);
  await s.say(1, { t: "yes", id: 1 });
  assert.deepEqual(states(s), ["on"]);
});
test("a swap ends when someone leaves, takes their change back, or nobody answers for ten minutes", async (t) => {
  const s = await session(t);
  await s.seat(0, [pr(1, 80)]);
  await s.seat(1, [pr(2, 80)]);
  await s.say(1, { t: "offer", prs: [] });
  assert.equal(s.room().swaps[0].why, "Ben took it back");
  await s.say(1, { t: "offer", prs: [pr(2, 80)] });
  await s.pass(9 * 60_000);
  assert.deepEqual(states(s), ["off", "asked"]);
  await s.pass(2 * 60_000);
  assert.equal(s.room().swaps[1].why, "nobody answered");
  await s.seat(2, [pr(3, 80)]);
  await s.leave(2);
  assert.equal(s.room().swaps[2].why, "Cy left");
});
test("Not now takes back a question that isn't answered yet, and it can be asked again later", async (t) => {
  const s = await session(t);
  await s.seat(0, [pr(1, 80)]);
  await s.seat(1, [pr(2, 80)]);
  await s.say(1, { t: "free", on: false });
  assert.deepEqual(states(s), ["asked"], "an agent that stops doesn't take the question away");
  await s.say(1, { t: "free", on: false, drop: true });
  assert.equal(s.room().swaps[0].why, "Ben can't right now");
  await s.say(1, { t: "free", on: true });
  assert.deepEqual(states(s), ["off", "asked"]);
  await s.say(1, { t: "yes", id: 2 });
  await s.say(1, { t: "free", on: false, drop: true });
  assert.deepEqual(states(s), ["off", "asked"], "a yes stands");
});
test("what people send is checked, and a room that didn't go out is sent again", async (t) => {
  const s = await session(t);
  for (const bad of [null, 5, [], { t: "offer" }, { t: "offer", prs: "x" }, { t: "can", repos: 1 }, { t: "free", on: "yes" }, { t: "yes", id: "1" }, { t: "want", p: {} }, { t: "nope" }]) await s.say(1, bad);
  await s.say(1, { t: "offer", prs: [pr(1, 5, { repo: "../../evil" }), pr(-2, 5), pr(3, 5, { title: "a\u202eb\n" + "x".repeat(300) }), pr(3, 9), pr(4, "many"), { repo: "o/r", number: 5, title: 7, lines: 1, url: "https://evil.example" }] });
  const me = s.room().people.find((x) => x.p === 1);
  assert.deepEqual(me.prs.map((x) => [x.number, x.lines]), [[3, 5], [4, null], [5, 1]]);
  assert.equal(me.prs[0].title.length, 120);
  assert.ok(!/[\u202e\n]/.test(me.prs[0].title));
  assert.equal(JSON.stringify(me).includes("evil"), false);
  s.down(true);
  await s.say(1, { t: "free", on: true });
  s.down(false);
  await s.pass(300);
  assert.equal(s.room().people.find((x) => x.p === 1).free, true);
});
test("a room of eighty people fits in one message", async (t) => {
  const s = await session(t, Array.from({ length: 80 }, (_, i) => `Person with a longer name ${i}`));
  for (let p = 0; p < 80; p++) await s.say(p, { t: "offer", prs: [1, 2, 3, 4, 5].map((n) => pr(p * 10 + n, 100, { repo: `${"o".repeat(39)}/${"r".repeat(60)}`, title: "é".repeat(120) })) });
  for (let p = 0; p < 80; p++) { await s.say(p, { t: "can", repos: [`${"o".repeat(39)}/${"r".repeat(60)}`] }); await s.say(p, { t: "free", on: true }); }
  assert.equal(s.room().swaps.length, 40);
});
