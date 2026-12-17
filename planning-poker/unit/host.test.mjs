// Runs the built dist/host.js against a stand-in for window.lobby.host, as Lobby would on the host's Mac, and plays
// rounds through it. Shared sessions need a relay, which the end-to-end tests don't run, so the table is tested here.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../dist/host.js", import.meta.url), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 0));

// A session with these people (participant 0 is the host). Returns helpers to send as someone and read what each got.
async function session(names = ["Ana", "Ben", "Cy"]) {
  const listeners = { join: [], leave: [], message: [] };
  const inbox = new Map();   // participant -> messages, in order
  let people = names.map((name, participant) => ({ participant, name }));
  const deliver = (p, data) => { if (!inbox.has(p)) inbox.set(p, []); inbox.get(p).push(structuredClone(data)); };
  const host = {
    people: async () => people.map((x) => ({ ...x })),
    onJoin: (cb) => { listeners.join.push(cb); return () => undefined; },
    onLeave: (cb) => { listeners.leave.push(cb); return () => undefined; },
    onMessage: (cb) => { listeners.message.push(cb); return () => undefined; },
    send: async (to, data) => {
      JSON.stringify(data);   // must be JSON
      if (to === "all") for (const x of people) deliver(x.participant, data);
      else if (people.some((x) => x.participant === to)) deliver(to, data);
      else return { ok: false, reason: "There is no such participant in this session." };
      return { ok: true };
    },
    remove: async () => undefined,
    end: async () => undefined,
  };
  const timers = [];
  const context = vm.createContext({ window: { lobby: { host } }, setInterval: (f, ms) => { const t = setInterval(f, ms); timers.push(t); return t; }, setTimeout, clearTimeout, Date, Math, Promise, JSON, Object, Array, Map, Set, Number, String, Boolean });
  vm.runInContext(code, context);
  await tick();
  return {
    say: async (from, data) => { for (const cb of listeners.message) cb(from, data); await tick(); },
    join: async (participant, name) => { people.push({ participant, name }); for (const cb of listeners.join) cb({ participant, name }); await tick(); },
    leave: async (participant) => { people = people.filter((x) => x.participant !== participant); for (const cb of listeners.leave) cb(participant); await tick(); },
    table: (p) => [...(inbox.get(p) ?? [])].reverse().find((m) => m.t === "table"),
    mine: (p) => [...(inbox.get(p) ?? [])].reverse().find((m) => m.t === "mine"),
    stop: () => timers.forEach(clearInterval),
  };
}

test("everyone sees who voted, never what, until the host reveals", async (t) => {
  const s = await session();
  t.after(s.stop);
  const round = s.table(1).round;
  await s.say(1, { t: "vote", round, card: "5" });
  await s.say(2, { t: "vote", round, card: "8" });
  const before = s.table(2);
  assert.equal(before.phase, "voting");
  assert.deepEqual(before.seats.map((x) => [x.name, x.voted, x.card]), [["Ana", false, null], ["Ben", true, null], ["Cy", true, null]]);
  assert.equal(before.summary, null);
  assert.equal(JSON.stringify(before).includes('"8"'), false, "no vote leaks before the reveal");
  // Each voter is told their own card.
  assert.deepEqual(s.mine(1), { t: "mine", round, card: "5" });

  await s.say(0, { t: "reveal" });
  const after = s.table(1);
  assert.equal(after.phase, "revealed");
  assert.deepEqual(after.seats.map((x) => x.card), [null, "5", "8"]);
  assert.equal(after.summary.average, 6.5);
  assert.equal(after.summary.suggest, "8");   // 6.5 is nearer 8 than 5 (1.5 against 1.5: the larger wins the tie)
  assert.equal(after.summary.low, "5");
  assert.equal(after.summary.high, "8");
  assert.equal(after.summary.consensus, false);
});

test("only the host runs the table", async (t) => {
  const s = await session();
  t.after(s.stop);
  const round = s.table(1).round;
  await s.say(1, { t: "vote", round, card: "3" });
  for (const m of [{ t: "reveal" }, { t: "story", text: "Hijack" }, { t: "deck", deck: "tshirt" }, { t: "next" }, { t: "again" }]) await s.say(2, m);
  const now = s.table(0);
  assert.equal(now.phase, "voting");
  assert.equal(now.story, "");
  assert.equal(now.deck, "fibonacci");
  assert.equal(now.round, round);
  await s.say(0, { t: "story", text: "  Login page\nwith SSO " });
  assert.equal(s.table(2).story, "Login page with SSO");
});

test("bad votes are refused: wrong card, old round, after the reveal, while sitting out", async (t) => {
  const s = await session();
  t.after(s.stop);
  const round = s.table(1).round;
  await s.say(1, { t: "vote", round, card: "4" });           // not in the Fibonacci deck
  await s.say(1, { t: "vote", round: round - 1, card: "3" }); // an old round
  await s.say(1, { t: "vote", round, card: { x: 1 } });
  await s.say(1, "vote");
  await s.say(1, null);
  assert.equal(s.table(0).seats[1].voted, false);
  await s.say(2, { t: "watch", on: true });
  await s.say(2, { t: "vote", round, card: "3" });
  assert.deepEqual(s.table(0).seats[2], { p: 2, name: "Cy", watching: true, voted: false, card: null });
  await s.say(1, { t: "vote", round, card: "2" });
  await s.say(0, { t: "reveal" });
  await s.say(1, { t: "vote", round, card: "13" });
  assert.equal(s.table(0).seats[1].card, "2");
});

test("a vote can be taken back", async (t) => {
  const s = await session();
  t.after(s.stop);
  const round = s.table(1).round;
  await s.say(1, { t: "vote", round, card: "2" });
  await s.say(1, { t: "vote", round, card: null });
  assert.equal(s.table(0).seats[1].voted, false);
  assert.equal(s.mine(1).card, null);
});

test("next keeps the round's estimate in the history and clears the table", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(0, { t: "story", text: "Search" });
  let round = s.table(0).round;
  await s.say(0, { t: "vote", round, card: "3" });
  await s.say(1, { t: "vote", round, card: "3" });
  await s.say(2, { t: "vote", round, card: "?" });
  await s.say(0, { t: "reveal" });
  assert.equal(s.table(1).summary.consensus, true);
  assert.equal(s.table(1).estimate, null);
  await s.say(0, { t: "pick", card: "5" });
  assert.equal(s.table(1).estimate, "5");
  await s.say(0, { t: "next" });
  const now = s.table(2);
  assert.equal(now.phase, "voting");
  assert.equal(now.story, "");
  assert.ok(now.seats.every((x) => !x.voted));
  assert.equal(now.history.length, 1);
  assert.equal(now.history[0].story, "Search");
  assert.equal(now.history[0].estimate, "5");
  assert.deepEqual(now.history[0].votes, [["3", 2], ["?", 1]]);
  // A revealed round with no pick keeps the suggestion.
  round = now.round;
  await s.say(0, { t: "story", text: "Export" });
  await s.say(1, { t: "vote", round, card: "8" });
  await s.say(2, { t: "vote", round, card: "13" });
  await s.say(0, { t: "reveal" });
  await s.say(0, { t: "next" });
  assert.deepEqual(s.table(1).history.map((x) => [x.story, x.estimate]), [["Export", "13"], ["Search", "5"]]);
  // Next before a reveal keeps nothing.
  await s.say(0, { t: "next" });
  assert.equal(s.table(1).history.length, 2);
});

test("vote again clears the votes but keeps the story", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(0, { t: "story", text: "Billing" });
  const round = s.table(0).round;
  await s.say(1, { t: "vote", round, card: "1" });
  await s.say(0, { t: "reveal" });
  await s.say(0, { t: "again" });
  const now = s.table(1);
  assert.equal(now.story, "Billing");
  assert.equal(now.phase, "voting");
  assert.equal(now.round, round + 1);
  assert.equal(s.mine(1).card, null);
  assert.equal(now.history.length, 0);
});

test("changing the deck clears the votes; t-shirt sizes suggest the middle vote", async (t) => {
  const s = await session(["Ana", "Ben", "Cy", "Di"]);
  t.after(s.stop);
  await s.say(1, { t: "vote", round: s.table(0).round, card: "5" });
  await s.say(0, { t: "deck", deck: "tshirt" });
  const round = s.table(0).round;
  assert.equal(s.table(0).seats[1].voted, false);
  await s.say(1, { t: "vote", round, card: "S" });
  await s.say(2, { t: "vote", round, card: "XL" });
  await s.say(3, { t: "vote", round, card: "M" });
  await s.say(0, { t: "reveal" });
  const sum = s.table(0).summary;
  assert.equal(sum.average, null);
  assert.equal(sum.suggest, "M");
  assert.equal(sum.low, "S");
  assert.equal(sum.high, "XL");
  await s.say(0, { t: "deck", deck: "nope" });
  assert.equal(s.table(0).deck, "tshirt");
});

test("people come and go; names are cut and kept as text", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.join(5, "A".repeat(40));
  assert.equal(s.table(5).seats.find((x) => x.p === 5).name, "A".repeat(32));
  await s.say(5, { t: "vote", round: s.table(5).round, card: "8" });
  await s.leave(5);
  assert.equal(s.table(0).seats.some((x) => x.p === 5), false);
  // A late message from someone who left doesn't bring them back.
  await s.say(5, { t: "vote", round: s.table(0).round, card: "8" });
  await tick();
  assert.equal(s.table(0).seats.some((x) => x.p === 5), false);
});

test("ask gets the table and this person's own vote", async (t) => {
  const s = await session();
  t.after(s.stop);
  const round = s.table(1).round;
  await s.say(1, { t: "vote", round, card: "21" });
  await s.say(1, { t: "ask" });
  assert.equal(s.table(1).t, "table");
  assert.deepEqual(s.mine(1), { t: "mine", round, card: "21" });
});
