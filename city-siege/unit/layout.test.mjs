// Where districts, buildings and monsters stand.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const { plan } = await load("layout.ts");
const now = Date.now();
const m = (id, project, extra = {}) => ({ id, source: "blocker", project, title: id, detail: id, born: now, seen: now, ...extra });
const skyline = { project: "shop", folder: "/Users/you/shop", files: [
  { path: "src/auth/login.ts", size: 9000, commits: 4 }, { path: "src/page.ts", size: 40000, commits: 0 }, { path: "README.md", size: 0, commits: 9 },
] };

test("Code city's project comes first with its real files, then the projects under attack", () => {
  const p = plan(skyline, [m("a", "other"), m("b", "/Users/you/third"), m("c", "/Users/you/third")], 1000, 600);
  assert.deepEqual(p.districts.map((d) => d.key), ["shop", "third", "other"]);
  assert.deepEqual(p.districts[0].towers.map((t) => t.path).sort(), ["README.md", "src/auth/login.ts", "src/page.ts"]);
  assert.ok(p.districts.every((d, i) => i === 0 || d.x > p.districts[i - 1].x + p.districts[i - 1].w));
  for (const d of p.districts) for (const t of d.towers) {
    assert.ok(t.x >= 0 && t.x + t.w <= 1000, "inside the canvas");
    assert.ok(t.h > 0 && t.h < p.ground, "below the sky");
  }
});

test("a monster lands on its file's building, and a file with no building gets one", () => {
  const p = plan(skyline, [m("a", "acme/shop", { file: "login.ts" }), m("b", "shop", { file: "src/new.ts" }), m("c", "shop", { place: "src/auth/" })], 1000, 600);
  const d = p.districts[0];
  const on = (id) => d.towers[p.spots.find((s) => s.m.id === id).tower];
  assert.equal(on("a").path, "src/auth/login.ts");
  assert.equal(on("b").path, "src/new.ts");
  assert.equal(on("c").path, "src/auth/login.ts");
  assert.equal(d.towers.length, 4);
});

test("monsters with no file spread over their district, and an empty city still has a district", () => {
  const p = plan(undefined, [m("a", "x"), m("b", "x"), m("c", "x")], 800, 400);
  assert.equal(new Set(p.spots.map((s) => s.tower)).size, 3);
  assert.equal(plan(undefined, [], 800, 400).districts.length, 1);
  const crowd = plan(undefined, Array.from({ length: 60 }, (_, i) => m(`m${i}`, `p${i % 12}`)), 900, 500);
  assert.equal(crowd.spots.length, 60);
  assert.ok(crowd.spots.every((s) => s.x > 0 && s.x < 900));
});
