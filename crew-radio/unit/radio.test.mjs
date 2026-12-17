// Paths, projects and where two intents collide.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const r = await load("radio.ts");
const at = 1_000_000;
const it = (participant, agent, paths, project = "lobby") => ({ participant, name: `P${participant}`, agent, project, paths: paths.map(r.normPath), summary: "", at, until: at + 60_000 });

test("paths are compared relative to the project, with globs cut back to their folder", () => {
  assert.equal(r.normPath("./src/auth/"), "src/auth");
  assert.equal(r.normPath("/src//auth"), "src/auth");
  assert.equal(r.normPath("src\\auth\\login.ts"), "src/auth/login.ts");
  assert.equal(r.normPath("src/**/*.ts"), "src");
  assert.equal(r.normPath("*.md"), "");
  assert.equal(r.normPath("."), "");
});

test("a folder overlaps what is inside it, never a sibling that only shares a prefix", () => {
  assert.ok(r.overlaps("src/auth", "src/auth/login.ts"));
  assert.ok(r.overlaps("src/Auth/login.ts", "src/auth"));
  assert.ok(r.overlaps("", "anything"));
  assert.ok(!r.overlaps("src/auth", "src/author"));
  assert.ok(!r.overlaps("src/a.ts", "src/b.ts"));
});

test("projects match by their own name, so owner/name and a folder name agree", () => {
  assert.ok(r.sameProject("deskree-inc/Lobby", "lobby"));
  assert.ok(r.sameProject("lobby.git", "lobby"));
  assert.ok(r.sameProject("", "anything"));
  assert.ok(!r.sameProject("lobby", "lobby-microapps"));
});

test("collisions: different agents, same project, overlapping paths; never an agent with itself", () => {
  const a = it(0, "fix-login", ["src/auth/"]);
  const b = it(1, "refactor", ["src/auth/session.ts", "README.md"]);
  const c = it(1, "docs", ["docs/"]);
  const d = it(2, "other-repo", ["src/auth/"], "elsewhere");
  const e = it(0, "fix-login", ["src/auth/session.ts"]);
  const hits = r.collisions([a, b, c, d], at);
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].where, ["src/auth/session.ts"]);
  assert.equal(r.collide(a, e), undefined, "the same agent on the same Lobby");
  // Two agents on one Mac collide too.
  assert.ok(r.collide(a, it(0, "other", ["src"])));
  // Expired intents are left out.
  assert.equal(r.collisions([a, { ...b, until: at - 1 }], at).length, 0);
});

test("an intent from another Lobby is cleaned: bounded, normalised, and dropped without an agent or a path", () => {
  assert.equal(r.cleanIntent({ agent: "", paths: ["a"] }), undefined);
  assert.equal(r.cleanIntent({ agent: "x", paths: [] }), undefined);
  assert.equal(r.cleanIntent({ agent: "x", paths: [1, null] }), undefined);
  const c = r.cleanIntent({ agent: "x\u0007y", paths: Array.from({ length: 30 }, (_, i) => `./f${i}/`), summary: "s".repeat(500), left: 1e12, age: -5 });
  assert.equal(c.agent, "x y");
  assert.equal(c.paths.length, 12);
  assert.equal(c.paths[0], "f0");
  assert.equal(c.summary.length, 200);
  assert.equal(c.left, 480 * 60_000);
  assert.equal(c.age, 0);
});

test("this Lobby's own intents replace its entries in the roster heard", () => {
  const roster = [it(0, "old", ["x"]), it(1, "theirs", ["y"])];
  const mine = [{ agent: "new", project: "lobby", paths: ["z"], summary: "", at, until: at + 1 }];
  const all = r.merged(roster, mine, { participant: 0, name: "Me" });
  assert.deepEqual(all.map((i) => i.agent).sort(), ["new", "theirs"]);
});
