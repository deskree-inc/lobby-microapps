// The three tools and the cross-checks, run from the same source the page bundles, with a stand-in for window.lobby:
// state in memory, a shared session that can be switched on, and PR radar and Code city answering tools.call.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { load } from "./load.mjs";

const fake = { kept: new Map(), now: undefined, sent: [], calls: [], answers: {} };
globalThis.window = {
  lobby: {
    state: { get: async (k) => structuredClone(fake.kept.get(k)), set: async (k, v) => { fake.kept.set(k, structuredClone(v)); } },
    shared: { current: async () => fake.now, send: async (d) => { fake.sent.push(structuredClone(d)); return { ok: true }; } },
    tools: { call: async (app, tool, input) => { fake.calls.push([app, tool, input]); const a = fake.answers[app]; if (a instanceof Error) throw a; if (!a) throw new Error("not installed"); return a; } },
  },
};
const tools = new Map();
globalThis.document = { modelContext: { registerTool: ({ name, execute }) => tools.set(name, execute) } };
const store = await load("store.ts");
store.serveTools();

const PRS = { readAt: new Date().toISOString(), prs: [
  { repo: "deskree-inc/lobby", number: 12, title: "Rework auth session refresh", url: "https://github.com/deskree-inc/lobby/pull/12", author: "ben" },
  { repo: "deskree-inc/lobby", number: 13, title: "Docs: typo", url: "https://github.com/deskree-inc/lobby/pull/13", author: "cy" },
  { repo: "deskree-inc/other", number: 1, title: "auth everywhere", url: "https://github.com/deskree-inc/other/pull/1", author: "cy" },
] };
const HOT = { project: "lobby", readAt: new Date().toISOString(), mostChanged: [{ path: "src/auth/session.ts", commits: 14 }, { path: "src/ui/board.ts", commits: 9 }] };
const live = (you = 1) => ({ role: "guest", you, state: "live", path: "relay", people: [{ participant: 0, name: "Ana" }, { participant: 1, name: "Ben" }] });

beforeEach(() => { fake.kept.clear(); fake.now = undefined; fake.sent = []; fake.calls = []; fake.answers = { "pr-radar": PRS, "code-city": HOT }; });

test("all three tools are served", () => {
  assert.deepEqual([...tools.keys()].sort(), ["clear_intent", "declare_intent", "who_is_touching"]);
});

test("alone on this Mac: two agents hear each other, with the busy files and a related pull request", async () => {
  const first = await tools.get("declare_intent")({ agent: "fix-login", paths: ["src/auth/"], project: "deskree-inc/lobby", summary: "fix the login loop" });
  assert.equal(first.collisions.length, 0);
  assert.equal(first.sharedSession, false);
  assert.equal(fake.sent.length, 0, "nothing is sent outside a session");
  const second = await tools.get("declare_intent")({ agent: "refactor", paths: ["src/auth/session.ts"], project: "lobby" });
  assert.equal(second.collisions.length, 1);
  const c = second.collisions[0];
  assert.equal(c.with.agent, "fix-login");
  assert.equal(c.with.summary, "fix the login loop");
  assert.deepEqual(c.where, ["src/auth/session.ts"]);
  assert.deepEqual(c.hotFiles, [{ path: "src/auth/session.ts", commitsIn30Days: 14 }]);
  assert.deepEqual(c.openPullRequestsThatMayTouchIt.map((p) => p.number), [12], "same repository, a title naming the place");
});

test("in a session the declaration goes to host.js, and the roster heard counts", async () => {
  fake.now = live(1);
  // What the widget last heard from host.js: Ana's agent works in src/ui.
  await window.lobby.state.set("crew", { at: Date.now(), live: true, role: "guest", you: 1, name: "Ben", people: ["Ana", "Ben"], intents: [
    { participant: 0, name: "Ana", agent: "board", project: "lobby", paths: ["src/ui"], summary: "new board", at: Date.now(), until: Date.now() + 600_000 },
  ] });
  const r = await tools.get("declare_intent")({ agent: "tidy", paths: ["src/ui/board.ts", "README.md"], project: "lobby", minutes: 30 });
  assert.equal(fake.sent.at(-1).t, "declare");
  assert.equal(fake.sent.at(-1).intent.agent, "tidy");
  assert.ok(Math.abs(fake.sent.at(-1).intent.left - 30 * 60_000) < 1000);
  assert.deepEqual(r.people, ["Ana", "Ben"]);
  assert.equal(r.collisions.length, 1);
  assert.equal(r.collisions[0].with.person, "Ana");
  assert.deepEqual(r.collisions[0].hotFiles, [{ path: "src/ui/board.ts", commitsIn30Days: 9 }]);

  const who = await tools.get("who_is_touching")({ paths: ["src/ui/"], project: "lobby", agent: "tidy" });
  assert.equal(who.touching.length, 1, "the asking agent is left out");
  assert.equal(who.touching[0].with.agent, "board");
  const all = await tools.get("who_is_touching")({ project: "lobby" });
  assert.equal(all.intents.length, 2);
  assert.equal(all.collisions.length, 1);
  assert.equal(all.collisions[0].between.length, 2);
});

test("clear_intent takes paths off, then the whole intent, and tells host.js", async () => {
  fake.now = live(1);
  await tools.get("declare_intent")({ agent: "x", paths: ["a/", "b/"] });
  const part = await tools.get("clear_intent")({ agent: "X", paths: ["./a"] });
  assert.deepEqual(part.stillDeclared, ["b"]);
  assert.equal(fake.sent.at(-1).t, "declare");
  const all = await tools.get("clear_intent")({ agent: "x" });
  assert.deepEqual(all, { cleared: true, stillDeclared: [] });
  assert.deepEqual(fake.sent.at(-1), { t: "clear", agent: "x" });
  const none = await tools.get("clear_intent")({ agent: "x" });
  assert.equal(none.cleared, false);
});

test("a missing PR radar or Code city is said, and the tools still answer", async () => {
  fake.answers = {};
  await tools.get("declare_intent")({ agent: "a", paths: ["src/"] });
  const r = await tools.get("who_is_touching")({});
  assert.equal(r.crossChecks.length, 2);
  assert.match(r.crossChecks[0], /PR radar could not be asked/);
});

test("the cross-checks are kept and not asked again within two minutes", async () => {
  await tools.get("who_is_touching")({});
  const asked = fake.calls.length;
  await tools.get("who_is_touching")({});
  assert.equal(fake.calls.length, asked);
});

test("an agent with no paths that survive cleaning is refused", async () => {
  await assert.rejects(tools.get("declare_intent")({ agent: "  ", paths: ["x"] }));
});
