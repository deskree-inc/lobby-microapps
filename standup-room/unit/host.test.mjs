// Runs the built dist/host.js against a stand-in for window.lobby.host, as Lobby would on the host's Mac, and plays
// standups through it. Shared sessions need a relay, which the browser tests don't run, so the room is tested here.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../dist/host.js", import.meta.url), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 0));

async function session(names = ["Ana", "Ben", "Cy"]) {
  const listeners = { join: [], leave: [], message: [] };
  const inbox = new Map();
  let people = names.map((name, participant) => ({ participant, name }));
  let clock = 1_000_000;
  const deliver = (p, data) => { if (!inbox.has(p)) inbox.set(p, []); inbox.get(p).push(structuredClone(data)); };
  const host = {
    people: async () => people.map((x) => ({ ...x })),
    onJoin: (cb) => { listeners.join.push(cb); return () => undefined; },
    onLeave: (cb) => { listeners.leave.push(cb); return () => undefined; },
    onMessage: (cb) => { listeners.message.push(cb); return () => undefined; },
    send: async (to, data) => {
      JSON.stringify(data);
      if (to === "all") for (const x of people) deliver(x.participant, data);
      else if (people.some((x) => x.participant === to)) deliver(to, data);
      else return { ok: false, reason: "There is no such participant in this session." };
      return { ok: true };
    },
  };
  const timers = [];
  const FakeDate = { now: () => clock };
  const context = vm.createContext({ window: { lobby: { host } }, setInterval: (f, ms) => { const t = setInterval(f, ms); timers.push(t); return t; }, setTimeout, clearTimeout, Date: FakeDate, Math, Promise, JSON, Object, Array, Map, Set, Number, String, Boolean });
  vm.runInContext(code, context);
  await tick();
  return {
    say: async (from, data) => { for (const cb of listeners.message) cb(from, data); await tick(); },
    join: async (participant, name) => { people.push({ participant, name }); for (const cb of listeners.join) cb({ participant, name }); await tick(); },
    leave: async (participant) => { people = people.filter((x) => x.participant !== participant); for (const cb of listeners.leave) cb(participant); await tick(); },
    pass: (ms) => { clock += ms; },
    room: (p = 0) => [...(inbox.get(p) ?? [])].reverse().find((m) => m.t === "room"),
    got: (p) => inbox.get(p) ?? [],
    stop: () => timers.forEach(clearInterval),
  };
}

const speaking = (r) => r.seats.find((s) => s.p === r.order[r.turn])?.name;

test("everyone shares an update, the host starts, and each person takes a turn that is timed", async () => {
  const s = await session();
  await s.say(1, { t: "update", text: "  Fixed the export.\r\nNext: tests.  " });
  assert.equal(s.room().seats[1].update, "Fixed the export.\nNext: tests.");
  assert.equal(s.room().phase, "gathering");
  await s.say(1, { t: "start", seconds: 60, shuffle: false });
  assert.equal(s.room().phase, "gathering", "a guest cannot start");
  await s.say(0, { t: "start", seconds: 60, shuffle: false });
  let r = s.room();
  assert.deepEqual([r.phase, r.seconds, r.order, speaking(r)], ["running", 60, [0, 1, 2], "Ana"]);
  s.pass(42_000);
  await s.say(1, { t: "done" });
  assert.equal(speaking(s.room()), "Ana", "only the speaker hands over");
  await s.say(0, { t: "done" });
  r = s.room();
  assert.deepEqual([speaking(r), r.seats[0].spoke, r.seats[0].took], ["Ben", true, 42_000]);
  s.pass(10_000);
  await s.say(2, { t: "next" });
  assert.equal(speaking(s.room()), "Ben", "a guest cannot move the standup on");
  await s.say(0, { t: "next" });
  assert.equal(speaking(s.room()), "Cy");
  s.pass(5_000);
  await s.say(2, { t: "done" });
  r = s.room();
  assert.deepEqual([r.phase, r.ended - r.began, r.seats.map((x) => x.took)], ["done", 57_000, [42_000, 10_000, 5_000]]);
  s.stop();
});

test("an unknown time is refused, a shuffle keeps everyone, and someone who arrives mid-standup speaks last", async () => {
  const s = await session(["Ana", "Ben", "Cy", "Di"]);
  await s.say(0, { t: "start", seconds: 7, shuffle: true });
  let r = s.room();
  assert.equal(r.seconds, 90);
  assert.deepEqual([...r.order].sort(), [0, 1, 2, 3]);
  await s.join(7, "Eve");
  assert.equal(s.room().order.at(-1), 7);
  s.stop();
});

test("when the speaker leaves, the next person is up; when the last one leaves, the standup is done", async () => {
  const s = await session();
  await s.say(0, { t: "start", seconds: 90, shuffle: false });
  await s.say(0, { t: "done" });
  await s.leave(1);
  assert.equal(speaking(s.room()), "Cy");
  await s.leave(2);
  assert.equal(s.room().phase, "done");
  s.stop();
});

test("blockers, questions and heads-ups: checked, capped, and removed only by who raised them or the host", async () => {
  const s = await session();
  await s.say(1, { t: "item", kind: "blocker", text: "Staging is down", to: 2 });
  await s.say(1, { t: "item", kind: "blocker", text: "Staging is down", to: null });
  await s.say(2, { t: "item", kind: "question", text: "Reuse the code screen?", to: 1 });
  await s.say(2, { t: "item", kind: "question", text: "x".repeat(900), to: 99 });
  await s.say(2, { t: "item", kind: "command", text: "nope", to: null });
  await s.say(2, { t: "item", kind: "blocker", text: "   ", to: null });
  let items = s.room().items;
  assert.deepEqual(items.map((i) => [i.kind, i.fromName, i.to, i.toName, i.text.length]), [["blocker", "Ben", null, "", 15], ["question", "Cy", 1, "Ben", 22], ["question", "Cy", null, "", 500]]);
  await s.say(1, { t: "heads", lines: ["a", "b", "c", "d", "e", "f", "a"] });
  await s.say(1, { t: "heads", lines: ["g"] });
  assert.equal(s.room().items.filter((i) => i.kind === "heads-up").length, 5, "at most five heads-ups a person");
  await s.say(2, { t: "drop", id: items[0].id });
  assert.equal(s.room().items.length, 8, "not theirs to remove");
  await s.say(1, { t: "drop", id: items[0].id });
  await s.say(0, { t: "drop", id: items[1].id });
  assert.equal(s.room().items.length, 6);
  s.stop();
});

test("voice set-up messages go only between two people in the call, only to the one they are for, only when small", async () => {
  const s = await session();
  await s.say(1, { t: "rtc", to: 2, d: { sdp: { type: "offer", sdp: "v=0" } } });
  assert.equal(s.got(2).filter((m) => m.t === "rtc").length, 0, "neither is in the call");
  await s.say(1, { t: "voice", on: true, quiet: false });
  await s.say(1, { t: "rtc", to: 2, d: { sdp: { type: "offer", sdp: "v=0" } } });
  assert.equal(s.got(2).filter((m) => m.t === "rtc").length, 0, "the other is not in the call");
  await s.say(2, { t: "voice", on: true, quiet: true });
  assert.deepEqual(s.room().seats.map((x) => [x.voice, x.quiet]), [[false, false], [true, false], [true, true]]);
  await s.say(1, { t: "rtc", to: 2, d: { sdp: { type: "offer", sdp: "v=0" } } });
  await s.say(1, { t: "rtc", to: 2, d: { ice: { candidate: "x".repeat(30_000) } } });
  await s.say(1, { t: "rtc", to: 2, d: "text" });
  await s.say(1, { t: "rtc", to: 1, d: {} });
  assert.deepEqual(s.got(2).filter((m) => m.t === "rtc"), [{ t: "rtc", from: 1, d: { sdp: { type: "offer", sdp: "v=0" } } }]);
  assert.equal(s.got(0).filter((m) => m.t === "rtc").length, 0);
  await s.say(2, { t: "voice", on: false, quiet: true });
  assert.deepEqual(s.room().seats[2].quiet, false);
  s.stop();
});

test("a new standup clears turns and what was raised, and keeps the written updates", async () => {
  const s = await session(["Ana", "Ben"]);
  await s.say(1, { t: "update", text: "Did things" });
  await s.say(1, { t: "item", kind: "blocker", text: "Stuck", to: null });
  await s.say(0, { t: "start", seconds: 120, shuffle: false });
  const first = s.room().id;
  await s.say(0, { t: "end" });
  assert.deepEqual([s.room().phase, s.room().seats[0].spoke], ["done", true]);
  await s.say(1, { t: "again" });
  assert.equal(s.room().phase, "done");
  await s.say(0, { t: "again" });
  const r = s.room();
  assert.deepEqual([r.phase, r.items.length, r.seats[1].update, r.seats[0].spoke, r.id !== first], ["gathering", 0, "Did things", false, true]);
  s.stop();
});

test("a message from someone Lobby has not reported yet adds them only if Lobby lists them", async () => {
  const s = await session(["Ana"]);
  await s.say(5, { t: "update", text: "ghost" });
  await tick();
  assert.equal(s.room().seats.length, 1);
  s.stop();
});
