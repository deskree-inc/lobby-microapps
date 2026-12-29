// The pure parts, in node: what git's answers are read as, and the city's plan.
import { build } from "esbuild";
import assert from "node:assert/strict";
import { test } from "node:test";

const out = await build({ stdin: { contents: 'export * from "./src/git.ts"; export * from "./src/layout.ts"; export * from "./src/folders.ts"; export * from "./src/goto.ts";', resolveDir: new URL("..", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, platform: "node" });
const m = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

test("ls-tree output is read as files and sizes, and nothing else", () => {
  const out = "100644 blob aaa     120\tsrc/a.ts\x00100644 blob bbb    4096\tsrc/deep/b c.ts\x00160000 commit ccc       -\tvendor/sub\0";
  assert.deepEqual(m.parseTree(out), [{ path: "src/a.ts", size: 120 }, { path: "src/deep/b c.ts", size: 4096 }]);
});

test("git log is read as commits and the last time per file", () => {
  const out = "\x00200\n\nsrc/a.ts\nsrc/b.ts\n\x00100\n\nsrc/a.ts\n";
  const c = m.parseLog(out);
  assert.deepEqual(c.get("src/a.ts"), { commits: 2, last: 200000 });
  assert.deepEqual(c.get("src/b.ts"), { commits: 1, last: 200000 });
});

test("an edit is new when a file is new to the diff or its counts moved", () => {
  const before = m.parseNumstat("1\t0\tsrc/a.ts\0-\t-\tlogo.png\0");
  const after = m.parseNumstat("3\t1\tsrc/a.ts\0-\t-\tlogo.png\x002\t0\tsrc/b.ts\0");
  assert.deepEqual(m.editedBetween(before, after).sort(), ["src/a.ts", "src/b.ts"]);
  assert.deepEqual(m.parseList("x.ts\0dir/y.ts\0"), ["x.ts", "dir/y.ts"]);
});

test("the plan puts every file in its district, inside the city, with no two plots overlapping", () => {
  const files = [];
  for (let i = 0; i < 300; i++) files.push({ path: `pkg${i % 5}/src/mod${i % 7}/f${i}.ts`, size: (i * 997) % 50000 });
  files.push({ path: "README.md", size: 2000 });
  const p = m.plan(files);
  assert.equal(p.buildings.length, files.length);
  const half = p.side / 2 + 1e-6;
  for (const b of p.buildings) {
    assert.ok(b.x >= -half && b.z >= -half && b.x + b.w <= half && b.z + b.d <= half, `${b.path} is inside`);
    assert.ok(b.height > 0);
    const home = p.districts.filter((d) => b.path.startsWith(`${d.path}/`)).sort((a, c) => c.depth - a.depth)[0];
    if (home) assert.ok(b.x >= home.x - 1e-6 && b.x + b.w <= home.x + home.w + 1e-6 && b.z >= home.z - 1e-6 && b.z + b.d <= home.z + home.d + 1e-6, `${b.path} is in ${home.path}`);
  }
  const bs = p.buildings;
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], c = bs[j];
    const apart = a.x + a.w <= c.x + 1e-6 || c.x + c.w <= a.x + 1e-6 || a.z + a.d <= c.z + 1e-6 || c.z + c.d <= a.z + 1e-6;
    assert.ok(apart, `${a.path} and ${c.path} overlap`);
  }
  // a folder holding only a folder is one district
  assert.ok(p.districts.some((d) => d.path === "pkg0/src" && d.name === "pkg0/src"));
});

test("kinds, glow and words", () => {
  assert.equal(m.kindOf("src/app.tsx"), "ts");
  assert.equal(m.kindOf("src/app.test.ts"), "test");
  assert.equal(m.kindOf("Cargo.toml"), "config");
  const now = Date.now();
  assert.ok(m.recency({ commits: 10, last: now }, now) > m.recency({ commits: 1, last: now }, now));
  assert.equal(m.recency({ commits: 3, last: now - 40 * 86400000 }, now), 0);
  assert.equal(m.bytes(2048), "2.0 KB");
  assert.equal(m.ago(now - 3 * 3600000, now), "3 hours ago");
});

const g = await build({ stdin: { contents: 'export * from "./src/goto.ts";', resolveDir: new URL("..", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, platform: "node" });
const goto = await import(`data:text/javascript;base64,${Buffer.from(g.outputFiles[0].text).toString("base64")}`);

test("go to file finds the city and the file an agent means", () => {
  const shop = { folder: "/w/shop", name: "shop", files: ["src/app.ts", "src/ui/page.ts", "src/api/page.ts", "README.md"] };
  const blog = { folder: "/w/blog", name: "blog", files: ["posts/a.md"] };
  const cities = [shop, blog];
  assert.equal(goto.cityFor(cities, "src/app.ts"), shop);                       // the last drawn
  assert.equal(goto.cityFor(cities, "/w/blog/posts/a.md"), blog);               // by an absolute path
  assert.equal(goto.cityFor(cities, "x", "Blog"), blog);                        // by name
  assert.equal(goto.cityFor(cities, "x", "/w/shop/src"), shop);                 // by a folder inside it
  assert.equal(goto.cityFor(cities, "x", "nope"), undefined);
  assert.deepEqual(goto.findFile(shop, "./src/app.ts"), { ok: true, city: shop, path: "src/app.ts" });
  assert.equal(goto.findFile(shop, "/w/shop/src/ui/page.ts").path, "src/ui/page.ts");
  assert.equal(goto.findFile(shop, "app.ts").path, "src/app.ts");
  assert.equal(goto.findFile(shop, "readme.md").path, "README.md");
  const two = goto.findFile(shop, "page.ts");
  assert.equal(two.ok, false);
  assert.deepEqual(two.candidates, ["src/ui/page.ts", "src/api/page.ts"]);
  assert.equal(goto.findFile(shop, "ui/page.ts").path, "src/ui/page.ts");
  assert.match(goto.findFile(shop, "src/ui").reason, /is a folder/);
  assert.match(goto.findFile(shop, "/w/blog/posts/a.md").reason, /not inside shop/);
  assert.match(goto.findFile(shop, "gone.ts").reason, /No file gone.ts/);
  assert.equal(goto.findFile(shop, "pp.ts").ok, false);                         // only whole names match
});

test("a Windows folder is the same one with either slash and in either case, and is named by its last part", () => {
  const folder = "C:\\Users\\someone\\orbit";
  for (const p of [folder, "c:\\users\\someone\\orbit\\src", "C:/Users/someone/orbit/", "C:/Users/someone/orbit/src"]) assert.ok(m.inside(p, folder), p);
  assert.ok(!m.inside("C:\\Users\\someone\\orbit-2", folder));
  assert.ok(m.inside("/w/orbit/src", "/w/orbit") && !m.inside("/w/Orbit", "/w/orbit") && !m.inside("/w/orbit\\x", "/w/orbit"));
  assert.equal(m.lastOf(folder), "orbit");
  assert.equal(m.lastOf(m.parentOf(folder)), "someone");
  assert.equal(m.lastOf("/w/orbit/"), "orbit");
});

test("go to file finds a Windows project by its folder, its name and a full path in it", () => {
  const city = { folder: "C:\\Users\\someone\\orbit", name: "Orbit app", files: ["src/app.ts", "src/ui/list.ts"] };
  for (const project of ["C:\\Users\\someone\\orbit", "c:/users/someone/orbit/src", "ORBIT", "orbit app"]) assert.equal(m.cityFor([city], "app.ts", project), city, project);
  assert.equal(m.cityFor([city], "D:\\other\\app.ts"), undefined);
  for (const path of ["C:\\Users\\someone\\orbit\\src\\app.ts", "src\\app.ts", "app.ts"]) assert.equal(m.findFile(m.cityFor([city], path), path).path, "src/app.ts", path);
});
