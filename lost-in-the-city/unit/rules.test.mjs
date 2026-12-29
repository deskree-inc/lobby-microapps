// The pure parts, in node: git's answers, which files make targets and decoys, how clues are read, the scores, the
// city's plan, and what is left to learn.
import { build } from "esbuild";
import assert from "node:assert/strict";
import { test } from "node:test";

const out = await build({ stdin: { contents: 'export * from "./src/git.ts"; export * from "./src/game.ts"; export * from "./src/layout.ts"; export { toLearn, queuedFor, keep, unkeep, matches } from "./src/store.ts";', resolveDir: new URL("..", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, platform: "node" });
const m = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

const DAY = 86_400_000, NOW = 1_800_000_000_000;
const f = (path, size = 2000) => ({ path, size });

test("git's answers are read as files, last changes and a list", () => {
  assert.deepEqual(m.parseTree("100644 blob aaa     120\tsrc/a.ts\x00100644 blob bbb    4096\tsrc/deep/b c.ts\x00160000 commit ccc       -\tvendor/sub\0"), [f("src/a.ts", 120), f("src/deep/b c.ts", 4096)]);
  const last = m.parseLog("\x00200\n\nsrc/a.ts\nsrc/b.ts\n\x00100\n\nsrc/a.ts\n");
  assert.equal(last.get("src/a.ts"), 200_000);
  assert.equal(last.get("src/b.ts"), 200_000);
  assert.deepEqual(m.parseList("x.ts\0dir/y.ts\0"), ["x.ts", "dir/y.ts"]);
  assert.ok(m.treeArgs("/p").every((a) => typeof a === "string") && m.treeArgs("/p")[0] === "/usr/bin/git");
});

test("only files a person could recognise are fair targets", () => {
  for (const p of ["src/app.ts", "lib/x.py", "README.md", "styles/a.css", "config.yaml"]) assert.ok(m.playable(f(p)), p);
  for (const p of ["pnpm-lock.yaml", "dist/app.js", "node_modules/x/index.js", "logo.png", "app.min.js", "types/x.d.ts", "src/__snapshots__/a.snap", "tests/fixtures/data.json"]) assert.ok(!m.playable(f(p)), p);
  assert.ok(!m.playable(f("src/empty.ts", 10)));
  assert.ok(!m.playable(f("src/huge.ts", 300_000)));
});

test("targets come first from what agents asked, then uncommitted edits, then recent changes", () => {
  const files = [];
  for (let i = 0; i < 200; i++) files.push(f(`src/m${i % 9}/f${i}.ts`));
  const recent = new Map([["src/m1/f10.ts", NOW - DAY], ["src/m2/f11.ts", NOW - 10 * DAY], ["src/m3/f12.ts", NOW - 2 * DAY]]);
  const pending = new Set(["src/m4/f13.ts"]);
  const queued = [{ path: "src/m5/f14.ts", at: NOW, why: "New today" }, { path: "gone.ts", at: NOW }];
  const counts = new Map();
  for (let seed = 1; seed <= 200; seed++) {
    const t = m.pickTargets(files, recent, pending, queued, new Set(), NOW, m.seeded(seed));
    assert.equal(t.length, 5);
    assert.deepEqual(t[0], { path: "src/m5/f14.ts", why: "asked", note: "New today" });
    assert.equal(new Set(t.map((x) => x.path)).size, 5);
    for (const x of t) counts.set(x.why, (counts.get(x.why) ?? 0) + 1);
  }
  // across many draws, the four files agents touched fill most of the other four rounds
  assert.ok(counts.get("uncommitted") > 170, JSON.stringify([...counts]));
  assert.ok(counts.get("recent") > 450, JSON.stringify([...counts]));
  assert.ok(counts.get("any") < 250, JSON.stringify([...counts]));
});

test("a file asked lately waits, unless nothing else is left", () => {
  const files = [f("a.ts"), f("b.ts"), f("c.ts")];
  const t = m.pickTargets(files, new Map(), new Set(), [], new Set(["a.ts", "b.ts"]), NOW, m.seeded(4), 3);
  assert.equal(t[0].path, "c.ts");
  assert.deepEqual(t.map((x) => x.path).sort(), ["a.ts", "b.ts", "c.ts"]);
});

test("decoys: one from the same folder, one from the same part of the city, no shared names", () => {
  const files = [f("src/api/auth.ts"), f("src/api/users.ts"), f("src/ui/auth.ts"), f("src/ui/app.tsx"), f("lib/money.ts"), f("lib/dates.ts"), f("docs/setup.md")];
  for (let seed = 1; seed < 50; seed++) {
    const d = m.decoys(files, "src/api/auth.ts", m.seeded(seed));
    assert.equal(d.length, 3);
    assert.ok(!d.includes("src/api/auth.ts"));
    assert.ok(!d.includes("src/ui/auth.ts"), "a file with the same name as the answer is never offered");
    assert.equal(d[0], "src/api/users.ts");
    assert.ok(d[1].startsWith("src/"));
    assert.equal(new Set(d.map((p) => p.split("/").pop())).size, 3);
  }
  assert.equal(m.decoys([f("a.ts"), f("b.ts")], "a.ts", m.seeded(1)).length, 1);
});

test("clues are read from complete lines only, in any of the usual shapes", () => {
  const text = "1 | Sends a text. | The SMS client.\n2) Ranks parties | Orders the waitlist\n**3**. Draws tables | The seat map.\n4 | half a li";
  const c = m.parseClues(text, 5);
  assert.deepEqual([...c.keys()], [1, 2, 3]);
  assert.deepEqual(c.get(2), { clue: "Ranks parties", about: "Orders the waitlist" });
  assert.equal(m.parseClues(text, 5, true).has(4), false);            // a line with no about is not a clue
  assert.equal(m.parseClues("1 | a | b", 5).size, 0);                     // the last line may still be written
  assert.equal(m.parseClues("1 | a | b", 5, true).size, 1);               // unless the task has ended
  assert.equal(m.parseClues("9 | x | y\n", 5).size, 0);
  assert.equal(m.parseClues("Here you go:\n1 | a | b\n", 5).get(1).clue, "a");
});

test("a clue that names the file has the name blotted out", () => {
  assert.equal(m.mask("The remind module sends remind.ts texts", "src/waitlist/remind.ts"), "The ▒▒▒ module sends ▒▒▒ texts");
  assert.equal(m.mask("Draws the map", "src/ui/a.ts"), "Draws the map");
});

test("scores: 100, half with the hint, plus the streak; ranks by score", () => {
  assert.equal(m.points(true, false, 0), 100);
  assert.equal(m.points(true, true, 2), 70);
  assert.equal(m.points(false, false, 5), 0);
  assert.equal(m.points(true, false, 30), 200);
  assert.equal(m.MAX_GAME, 600);
  assert.equal(m.rank(600), "Mayor");
  assert.equal(m.rank(0), "Tourist");
});

test("the plan puts every file inside the city with no two plots overlapping", () => {
  const files = [];
  for (let i = 0; i < 400; i++) files.push(f(`pkg${i % 5}/src/mod${i % 7}/f${i}.ts`, (i * 997) % 50000));
  const p = m.plan(files, 1600, 1000);
  assert.equal(p.plots.length, 400);
  for (const a of p.plots) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= 1600.01 && a.y + a.h <= 1000.01, a.path);
    assert.ok(a.w > 0 && a.h > 0, a.path);
  }
  const sorted = [...p.plots].sort((a, b) => a.x - b.x);
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length && sorted[j].x < sorted[i].x + sorted[i].w; j++) {
    const a = sorted[i], b = sorted[j];
    assert.ok(!(a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01 && b.x < a.x + a.w - 0.01), `${a.path} overlaps ${b.path}`);
  }
  assert.ok(p.districts.some((d) => d.path === "pkg0/src/mod0"));
  // a huge repository is cut to its largest files, keeping the ones asked for
  const many = Array.from({ length: m.MAX_FILES + 50 }, (_, i) => f(`d${i % 30}/f${i}.ts`, i + 1));
  const cut = m.plan(many, 1600, 1000, new Set(["d0/f0.ts"]));
  assert.equal(cut.plots.length, m.MAX_FILES);
  assert.ok(cut.plots.some((x) => x.path === "d0/f0.ts"));
});

test("what is left to learn: files missed and not named right since", () => {
  const r = (path, correct, at) => ({ at, project: "p", folder: "/p", path, correct, hint: false, points: 0 });
  const left = m.toLearn([r("a.ts", false, 1), r("b.ts", false, 2), r("a.ts", true, 3), r("c.ts", false, 4)]);
  assert.deepEqual(left.map((x) => x.path), ["c.ts", "b.ts"]);
});

test("files agents asked about are matched to the city by path, absolute path or a unique end", () => {
  const files = [f("src/a.ts"), f("src/ui/b.ts"), f("lib/b.ts")];
  const q = [{ path: "/w/proj/src/a.ts", at: 1 }, { path: "ui/b.ts", at: 2, project: "proj" }, { path: "b.ts", at: 3 }, { path: "src/a.ts", at: 4, project: "other" }];
  assert.deepEqual(m.queuedFor(q, "/w/proj", "proj", files).map((x) => x.path), ["src/a.ts", "src/ui/b.ts"]);
  assert.ok(m.matches("/w/proj/", "/w/proj", "x"));
});

test("a kept city reads back the same, without files it no longer has", () => {
  const k = m.keep("/p", "p", [f("a.ts", 5)], new Map([["a.ts", 9], ["gone.ts", 3]]), ["a.ts", "gone.ts"], 7);
  const back = m.unkeep(JSON.parse(JSON.stringify(k)));
  assert.deepEqual(back.files, [f("a.ts", 5)]);
  assert.deepEqual([...back.recent], [["a.ts", 9]]);
  assert.deepEqual([...back.pending], ["a.ts"]);
  assert.equal(m.unkeep({ v: 2 }), undefined);
});

test("a Windows project is known by its folder or its name, and a full path in it is one of its files", () => {
  const folder = "C:\\Users\\someone\\orbit";
  for (const asked of [folder, "c:/users/someone/orbit/", "orbit", "Orbit app"]) assert.ok(m.matches(asked, folder, "Orbit app"), asked);
  assert.ok(!m.matches("C:\\Users\\someone", folder, "Orbit app"));
  assert.deepEqual(m.queuedFor([{ path: `${folder}\\src\\a.ts`, at: 1 }], folder, "Orbit app", [f("src/a.ts"), f("lib/a.ts")]).map((q) => q.path), ["src/a.ts"]);
});
