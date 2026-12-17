// The verdict, the score, the stats, the note and the list_calls tool, with a stand-in for window.lobby.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { load } from "./load.mjs";

const fake = { kept: new Map(), calls: [], events: [], fail: undefined };
globalThis.window = {
  lobby: {
    state: { get: async (k) => structuredClone(fake.kept.get(k)), set: async (k, v) => { fake.kept.set(k, structuredClone(v)); } },
    tools: { call: async (app, tool, input) => { if (fake.fail) throw new Error(fake.fail); fake.calls.push([app, tool, input]); return { added: { id: "n1" } }; } },
    events: { publish: async (name, data) => { fake.events.push([name, data]); return { ok: true }; } },
  },
};
const tools = new Map();
globalThis.document = { modelContext: { registerTool: ({ name, execute }) => tools.set(name, execute) } };
const g = await load("game.ts");
g.serveTools();
beforeEach(() => { fake.kept.clear(); fake.calls = []; fake.events = []; fake.fail = undefined; });

const played = (o = {}) => ({ id: "h1", folder: "/Users/you/Projects/shop", path: "src/cart.ts", header: "function total()", commit: "abcdef1234567890", subject: "Round totals", by: "Fix cart", you: "work", agent: { call: "ship", why: "Rounding matches the spec." }, secs: 7, points: 50, at: Date.now(), ...o });

test("the verdict is read from the agent's line, whatever its markdown", () => {
  assert.deepEqual(g.readVerdict("SHIP: small and safe."), { call: "ship", why: "small and safe." });
  assert.deepEqual(g.readVerdict("Looking at it.\n**NEEDS WORK:** the loop never ends"), { call: "work", why: "the loop never ends" });
  assert.deepEqual(g.readVerdict("Needs-work - missing null check"), { call: "work", why: "missing null check" });
  assert.equal(g.readVerdict("I think it is fine."), null);
  assert.equal(g.readVerdict("Shipping this is risky"), null);
});

test("agreeing scores for speed and streak, disagreeing scores 50, running out scores nothing", () => {
  const ship = { call: "ship", why: "" };
  assert.deepEqual(g.score("ship", ship, 10, 0), { points: 140, streak: 1, agreed: true });
  assert.deepEqual(g.score("ship", ship, 30, 3), { points: 175, streak: 4, agreed: true });
  assert.equal(g.score("ship", ship, 0, 9).points, 320);
  assert.deepEqual(g.score("work", ship, 5, 4), { points: 50, streak: 0, agreed: false });
  assert.deepEqual(g.score(null, ship, 30, 4), { points: 0, streak: 0, agreed: false });
  assert.equal(g.score("ship", null, 20, 2).points, 45);
});

test("stats count today's score, the streak now, the best streak and how often you agree", () => {
  const now = Date.now();
  const agree = (o) => played({ you: "ship", ...o });
  const s = g.stats([agree({ points: 100, at: now }), agree({ points: 120, at: now - 1 }), played({ at: now - 2 }), agree({ at: now - 3 }), agree({ at: now - 4 }), agree({ at: now - 5 }), agree({ points: 999, at: now - 3 * 86400e3 })], now);
  assert.equal(s.streak, 2);
  assert.equal(s.best, 4);
  assert.equal(s.agree, 86);
  assert.equal(s.disputes, 1);
  assert.equal(s.rounds, 6);
});

test("a disagreement leaves a next-step note in Handoff notes and a dispute event", async () => {
  const p = played();
  assert.equal(await g.leaveNote(p), "handoff");
  const [[app, tool, input]] = fake.calls;
  assert.equal(app, "handoff-notes");
  assert.equal(tool, "add_note");
  assert.equal(input.project, p.folder);
  assert.equal(input.kind, "next");
  assert.match(input.text, /called a hunk in src\/cart\.ts \(function total\(\)\), commit abcdef1234 "Round totals" "needs work"/);
  assert.match(input.text, /Rounding matches the spec\./);
  assert.deepEqual(fake.events[0], ["dispute", { project: p.folder, path: "src/cart.ts", commit: p.commit, you: "work", agent: "ship", why: "Rounding matches the spec." }]);
  assert.match(g.noteText(played({ you: "ship", agent: { call: "work", why: "No test." } })), /agent reviewer said a hunk .* needs work: No test\. The person would ship it/);
});

test("without Handoff notes the call says how to keep notes", async () => {
  fake.fail = 'The microapp "handoff-notes" is not installed.';
  assert.match(await g.leaveNote(played()), /Add Handoff notes/);
});

test("list_calls gives recent calls, disagreements only when asked, by project", async () => {
  await g.saveCall(played({ id: "a", you: "ship", at: Date.now() - 2 }));
  await g.saveCall(played({ id: "b", at: Date.now() - 1 }));
  await g.saveCall(played({ id: "c", folder: "/Users/you/Projects/blog", you: "ship", at: Date.now() }));
  const all = await tools.get("list_calls")({});
  assert.deepEqual(all.calls.map((c) => c.file + c.project.slice(-4)), ["src/cart.tsblog", "src/cart.tsshop", "src/cart.tsshop"]);
  assert.equal(all.calls[1].person, "needs work");
  assert.equal(all.calls[1].disagreed, true);
  const disputes = await tools.get("list_calls")({ disputes_only: true });
  assert.equal(disputes.calls.length, 1);
  assert.equal((await tools.get("list_calls")({ project: "blog" })).calls.length, 1);
  assert.equal((await tools.get("list_calls")({ limit: 1 })).calls.length, 1);
  assert.equal(all.today.rounds, 3);
});
