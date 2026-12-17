// The rules: what each app's answer becomes, how monsters land, grow and fall, and the score.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const s = await load("siege.ts");
const HOUR = 3_600_000, now = 1_800_000_000_000;

test("PR radar's failing pull requests become Redcaps, with the failing checks and a safe link", () => {
  const got = s.fromPrs({ prs: [
    { repo: "acme/shop", number: 12, title: "Faster checkout", url: "https://github.com/acme/shop/pull/12", checks: "failing", failingChecks: ["test", "lint"] },
    { repo: "acme/shop", number: 13, title: "Green", url: "https://github.com/acme/shop/pull/13", checks: "passing", failingChecks: [] },
    { repo: "acme/shop", number: 14, title: "Bad link", url: "javascript:alert(1)", checks: "failing", failingChecks: [] },
    "junk",
  ] });
  assert.equal(got.length, 2);
  assert.deepEqual(got[0], { id: "check:acme/shop#12", source: "check", project: "acme/shop", title: "#12 Faster checkout", detail: "Failing: test, lint", url: "https://github.com/acme/shop/pull/12" });
  assert.equal(got[1].url, undefined);
  assert.deepEqual(s.fromPrs(null), []);
});

test("open blocker notes become Wallbugs on the file they name", () => {
  const got = s.fromNotes({ notes: [
    { id: "a1", project: "/Users/you/shop", kind: "blocker", text: "Login breaks in src/auth/login.ts after the token change.", by: "Claude Code", written: new Date(now - 2 * HOUR).toISOString() },
    { id: "a2", project: "/Users/you/shop", kind: "next", text: "Not a blocker." },
    { id: "a3", project: "/Users/you/shop", kind: "blocker", text: "Closed one.", closed: new Date(now).toISOString() },
  ] });
  assert.equal(got.length, 1);
  assert.equal(got[0].id, "note:a1");
  assert.equal(got[0].file, "src/auth/login.ts");
  assert.equal(got[0].since, now - 2 * HOUR);
  assert.match(got[0].detail, /— Claude Code$/);
});

test("open questions become Asklings, urgent ones marked", () => {
  const got = s.fromQuestions({ questions: [
    { id: "q1", project: "shop", status: "open", question: "Keep the old API in api.py?", urgent: true, asked: new Date(now - HOUR).toISOString() },
    { id: "q2", project: "shop", status: "answered", question: "Done?" },
  ] });
  assert.equal(got.length, 1);
  assert.equal(got[0].urgent, true);
  assert.equal(got[0].file, "api.py");
});

test("Crew radio collisions become Twinhorns with one id however the two are ordered", () => {
  const a = { person: "Ana", agent: "fix-auth", project: "shop", since: new Date(now - HOUR).toISOString() };
  const b = { person: "Ben", agent: "refactor", project: "shop", since: new Date(now - 2 * HOUR).toISOString() };
  const one = s.fromCrew({ collisions: [{ between: [a, b], where: ["src/auth/"] }] });
  const two = s.fromCrew({ collisions: [{ between: [b, a], where: ["src/auth/"] }] });
  assert.equal(one.length, 1);
  assert.equal(one[0].id, two[0].id);
  assert.equal(one[0].place, "src/auth/");
  assert.equal(one[0].file, undefined);
  assert.equal(one[0].since, now - HOUR);
  const file = s.fromCrew({ collisions: [{ between: [a, b], where: ["package.json"] }] });
  assert.equal(file[0].file, "package.json");
  assert.deepEqual(s.fromCrew({ collisions: [{ between: [a], where: ["x"] }] }), []);
});

test("fileIn finds files and skips words that only have a dot", () => {
  assert.equal(s.fileIn("see src/page.ts, then"), "src/page.ts");
  assert.equal(s.fileIn("Bump to v1.2.3 e.g. now."), undefined);
  assert.equal(s.fileIn("the config in `vite.config.ts`."), "vite.config.ts");
  assert.equal(s.fileIn("https://example.com/a.html"), undefined);
  assert.equal(s.fileIn("Nothing here."), undefined);
});

const sight = (id, source = "blocker", extra = {}) => ({ id, source, project: "shop", title: id, detail: id, ...extra });
const all = new Set(s.SOURCES);

test("monsters land, keep their age, and fall only when their source was read", () => {
  let t = s.advance(s.EMPTY, [sight("a"), sight("b", "check")], all, now);
  assert.deepEqual(t.landed.map((m) => m.id), ["a", "b"]);
  t = s.advance(t.siege, [sight("a", "blocker", { title: "new words" })], new Set(["blocker"]), now + HOUR);
  // b's source (check) was not read, so b stands; a keeps its birth and takes the new words
  assert.deepEqual(t.siege.alive.map((m) => m.id).sort(), ["a", "b"]);
  assert.equal(t.siege.alive.find((m) => m.id === "a").born, now);
  assert.equal(t.siege.alive.find((m) => m.id === "a").title, "new words");
  assert.equal(t.slain.length, 0);
  t = s.advance(t.siege, [], all, now + 2 * HOUR);
  assert.deepEqual(t.slain.map((f) => f.id).sort(), ["a", "b"]);
  assert.equal(t.siege.alive.length, 0);
  assert.equal(t.siege.fallen.length, 2);
  // the same kill is never counted twice
  const again = s.advance({ ...t.siege, alive: [{ ...t.siege.fallen[0], ...sight("a"), born: now, seen: now }] }, [], all, now + 3 * HOUR);
  assert.equal(again.siege.fallen.length, 2);
});

test("a monster's birth is when its problem began, never in the future", () => {
  const t = s.advance(s.EMPTY, [sight("old", "blocker", { since: now - 5 * HOUR }), sight("later", "blocker", { since: now + HOUR })], all, now);
  assert.equal(t.siege.alive.find((m) => m.id === "old").born, now - 5 * HOUR);
  assert.equal(t.siege.alive.find((m) => m.id === "later").born, now);
});

test("levels grow as age doubles, the boss rises after a day, and kills score", () => {
  assert.equal(s.levelOf({ born: now }, now), 1);
  assert.equal(s.levelOf({ born: now - HOUR }, now), 2);
  assert.equal(s.levelOf({ born: now - 3 * HOUR }, now), 3);
  assert.equal(s.levelOf({ born: now - 3 * HOUR, urgent: true }, now), 4);
  assert.equal(s.levelOf({ born: now - 10000 * HOUR }, now), 9);
  const young = { ...sight("y"), born: now - HOUR, seen: now }, old = { ...sight("o"), born: now - 25 * HOUR, seen: now };
  assert.equal(s.bossOf([young], now), undefined);
  assert.equal(s.bossOf([young, old], now).id, "o");
  assert.equal(s.pointsFor(2, false, 30 * 60_000), 30);
  assert.equal(s.pointsFor(5, true, 30 * HOUR), 150);
  const t = s.advance({ v: 1, alive: [old, young], fallen: [], at: now }, [], all, now);
  assert.equal(t.slain.find((f) => f.id === "o").boss, true);
  assert.equal(t.slain.find((f) => f.id === "o").points, s.levelOf(old, now) * 30);
});

test("health falls with each monster and the boss, and the score adds up", () => {
  assert.equal(s.healthOf([], now), 100);
  const m = (id, h) => ({ ...sight(id), born: now - h * HOUR, seen: now });
  assert.equal(s.healthOf([m("a", 0)], now), 97);
  assert.equal(s.healthOf([m("a", 30)], now), 100 - 5 * 3 - 20);
  assert.equal(s.healthOf(Array.from({ length: 40 }, (_, i) => m(`x${i}`, 0)), now), 0);
  const fallen = [
    { id: "a", source: "check", project: "", title: "", born: now - 10 * 60_000, slain: now - 60_000, level: 1, boss: false, points: 20 },
    { id: "b", source: "blocker", project: "", title: "", born: now - 50 * HOUR, slain: now - 40 * HOUR, level: 5, boss: true, points: 150 },
  ];
  const sc = s.scoreOf(fallen, now);
  assert.equal(sc.points, 170);
  assert.equal(sc.bosses, 1);
  assert.equal(sc.quickest.id, "a");
  assert.equal(sc.bySpecies.check, 1);
});

test("projectKey names a project the same from a folder or owner/name", () => {
  assert.equal(s.projectKey("/Users/you/Projects/Shop/"), "shop");
  assert.equal(s.projectKey("acme/shop"), "shop");
  assert.equal(s.projectKey("acme/shop.git"), "shop");
  assert.equal(s.projectKey(""), "");
});
