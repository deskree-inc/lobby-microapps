// Runs the built dist/host.js against a stand-in for window.lobby.host, as Lobby would on the host's Mac. Shared
// sessions need a relay, which these tests don't run, so the race is tested here.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { load } from "./load.mjs";

const { deal, FREE } = await load("squares.ts");
const code = fs.readFileSync(new URL("../dist/host.js", import.meta.url), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 70));
const card = deal("2026-12-17", ["sessions", "handoff-notes", "ask-me-desk", "pr-radar", "spend-meter", "crew-radio", "code-city", "planning-poker"]);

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
      else deliver(to, data);
      return { ok: true };
    },
    remove: async () => undefined, end: async () => undefined,
  };
  vm.runInContext(code, vm.createContext({ window: { lobby: { host } }, setTimeout, clearTimeout, setInterval, Date, Math, Promise, JSON, Object, Array, Map, Set, Number, String, Boolean }));
  await tick();
  return {
    say: async (from, data) => { for (const cb of listeners.message) cb(from, data); await tick(); },
    join: async (participant, name) => { people.push({ participant, name }); for (const cb of listeners.join) cb({ participant, name }); await tick(); },
    leave: async (participant) => { people = people.filter((x) => x.participant !== participant); for (const cb of listeners.leave) cb(participant); await tick(); },
    race: (p) => [...(inbox.get(p) ?? [])].reverse().find((m) => m.t === "race"),
    got: (p) => inbox.get(p) ?? [],
  };
}
const row = (n) => card.cells.slice(n * 5, n * 5 + 5).filter((c) => c !== FREE);

test("asks the host's page for its card and squares as soon as it starts, and seats everyone", async () => {
  const s = await session();
  assert.ok(s.got(0).some((m) => m.t === "ticks?"));
  assert.deepEqual(s.race(1).players.map((p) => p.name), ["Ana", "Ben", "Cy"]);
  assert.equal(s.race(1).card, null);
});

test("only the host's page sets the card, and a card that does not check out is ignored", async () => {
  const s = await session();
  await s.say(1, { t: "card", card });
  assert.equal(s.race(1).card, null);
  await s.say(0, { t: "card", card: { ...card, cells: ["made-up", ...card.cells.slice(1)] } });
  assert.equal(s.race(1).card, null);
  await s.say(0, { t: "card", card });
  assert.deepEqual(s.race(2).card, card);
  assert.ok(s.got(2).some((m) => m.t === "ticks?"), "a new card asks everyone for their squares");
});

test("squares off the card are dropped, squares stay, and the first line wins", async () => {
  const s = await session();
  await s.say(0, { t: "card", card });
  await s.say(1, { t: "ticks", day: card.day, done: [...row(0).slice(0, 3), "made-up"] });
  assert.deepEqual(s.race(0).players.find((p) => p.name === "Ben").done, row(0).slice(0, 3));
  await s.say(1, { t: "ticks", day: card.day, done: [] });
  assert.equal(s.race(0).players.find((p) => p.name === "Ben").done.length, 3, "squares are never taken back");
  await s.say(2, { t: "ticks", day: card.day, done: row(1) });
  await s.say(1, { t: "ticks", day: card.day, done: row(0) });
  const r = s.race(0);
  assert.equal(r.winner.name, "Cy");
  assert.ok(r.players.find((p) => p.name === "Ben").bingoAt >= r.winner.at);
});

test("ticks for another day are ignored, and a new card starts the race again", async () => {
  const s = await session();
  await s.say(0, { t: "card", card });
  await s.say(1, { t: "ticks", day: "2026-12-16", done: row(0) });
  assert.equal(s.race(0).players.find((p) => p.name === "Ben").done.length, 0);
  await s.say(1, { t: "ticks", day: card.day, done: row(0) });
  assert.equal(s.race(0).winner.name, "Ben");
  const next = deal("2026-12-18", ["sessions", "handoff-notes", "ask-me-desk", "pr-radar", "spend-meter", "crew-radio", "code-city", "planning-poker"]);
  await s.say(0, { t: "card", card: next });
  assert.equal(s.race(0).winner, null);
  assert.ok(s.race(0).players.every((p) => p.done.length === 0 && p.bingoAt === null));
});

test("people who join are seated and asked; people who leave go", async () => {
  const s = await session(["Ana"]);
  await s.say(0, { t: "card", card });
  await s.join(4, "Dee");
  assert.ok(s.got(4).some((m) => m.t === "ticks?"));
  assert.ok(s.race(4).players.some((p) => p.name === "Dee"));
  await s.leave(4);
  assert.ok(!s.race(0).players.some((p) => p.name === "Dee"));
});
