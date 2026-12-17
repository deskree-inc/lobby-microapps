// Cutting git's real output into hunks: a throwaway repository is made with the git on this machine, and read with
// the same arguments the page asks Lobby to run.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { load } from "./load.mjs";

const h = await load("hunks.ts");
const repo = fs.mkdtempSync(path.join(os.tmpdir(), "roulette-"));
const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "nobody", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "nobody" } });
const run = (argv) => git(...argv.slice(3));   // drop /usr/bin/git -C <folder>
const write = (f, text) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), text); };

git("init", "-q", "-b", "main");
write("src/app.ts", Array.from({ length: 40 }, (_, i) => `export const v${i} = ${i};`).join("\n") + "\n");
write("package-lock.json", "{}\n");
git("add", "."); git("commit", "-q", "-m", "First");
write("src/app.ts", Array.from({ length: 40 }, (_, i) => i === 5 ? "export const v5 = 50; // changed" : i === 30 ? "export const v30 = 'thirty';" : `export const v${i} = ${i};`).join("\n") + "\n");
write("src/new file.ts", "export function hello() {\n  return \"hi\";\n}\n");
write("package-lock.json", "{\"x\":1}\n");
git("add", "."); git("commit", "-q", "-m", "Change v5 and v30, add hello");
write("src/app.ts", fs.readFileSync(path.join(repo, "src/app.ts"), "utf8").replace("v0 = 0", "v0 = -1"));

test("a commit's patch gives one hunk per change, with its file, line and lines; lockfiles are left out", () => {
  const commits = h.readLog(run(h.logArgs(repo)));
  assert.deepEqual(commits.map((c) => c.subject), ["Change v5 and v30, add hello", "First"]);
  const hunks = h.readPatch(commits[0].patch, { folder: repo, commit: commits[0].hash, subject: commits[0].subject, at: commits[0].at, by: "s" });
  assert.deepEqual(hunks.map((x) => [x.path, x.start, x.add, x.del]), [["src/app.ts", 3, 1, 1], ["src/app.ts", 28, 1, 1], ["src/new file.ts", 1, 3, 0]]);
  assert.ok(hunks[0].lines.some((l) => l.k === "+" && l.t === "export const v5 = 50; // changed"));
  assert.ok(hunks[0].id.startsWith(commits[0].hash.slice(0, 12) + ":"));
  assert.equal(new Set(hunks.map((x) => x.id)).size, 3);
});

test("changes not committed yet come from git diff HEAD, under no commit", () => {
  const deck = h.folderDeck(repo, null, { stdout: run(h.workArgs(repo)) }, [{ cwd: repo, title: "Fix it", lastEventAt: Date.now() }], new Map());
  assert.equal(deck.length, 1);
  assert.equal(deck[0].commit, null);
  assert.equal(deck[0].by, "Fix it");
  assert.match(deck[0].id, /^work:/);
});

test("only agents' commits are dealt: Change replay's hashes when it read the folder, else a session's time", () => {
  const out = run(h.logArgs(repo));
  const [last] = h.readLog(out);
  const now = Date.now();
  const byTime = h.folderDeck(repo, { stdout: out, truncated: false }, null, [{ cwd: repo, title: "Session", lastEventAt: now }], new Map());
  assert.ok(byTime.length >= 3, "both commits fall in a session that just ran");
  assert.deepEqual(h.folderDeck(repo, { stdout: out, truncated: false }, null, [{ cwd: repo, title: "Old", lastEventAt: now - 48 * 3600e3 }], new Map()), []);
  const known = new Map([[repo, [{ hash: last.hash.slice(0, 10), by: "Replayed" }]]]);
  const exact = h.folderDeck(repo, { stdout: out, truncated: false }, null, [], known);
  assert.deepEqual([...new Set(exact.map((x) => x.commit))], [last.hash]);
  assert.equal(exact[0].by, "Replayed");
});

test("a read cut short drops its last, partial commit", () => {
  const out = run(h.logArgs(repo));
  assert.equal(h.readLog(out, true).length, 1);
});

test("big hunks and built files are left out; long lines are cut", () => {
  const big = ["diff --git a/x.ts b/x.ts", "--- a/x.ts", "+++ b/x.ts", "@@ -1,0 +1,80 @@", ...Array.from({ length: 80 }, () => "+a")].join("\n");
  assert.deepEqual(h.readPatch(big, { folder: "/f", commit: "a".repeat(40), subject: "", at: 0, by: "" }), []);
  const wide = ["diff --git a/x.ts b/x.ts", "--- a/x.ts", "+++ b/x.ts", "@@ -1 +1 @@ fn()", "-old", "+" + "y".repeat(500), "\\ No newline at end of file"].join("\n");
  const [one] = h.readPatch(wide, { folder: "/f", commit: "a".repeat(40), subject: "", at: 0, by: "" });
  assert.equal(one.header, "fn()");
  assert.equal(one.lines[1].t.length, 240);
  assert.ok(h.boring("dist/page.js") && h.boring("a/b/yarn.lock") && h.boring("x.min.js") && !h.boring("src/distance.ts"));
});

test("a deleted file's hunk keeps its old path, and a removed line that looks like a header stays a line", () => {
  const del = ["diff --git a/old.ts b/old.ts", "deleted file mode 100644", "--- a/old.ts", "+++ /dev/null", "@@ -1,2 +0,0 @@", "--- not a header", "-x"].join("\n");
  const [one] = h.readPatch(del, { folder: "/f", commit: "b".repeat(40), subject: "", at: 0, by: "" });
  assert.equal(one.path, "old.ts");
  assert.deepEqual(one.lines.map((l) => l.k + l.t), ["--- not a header", "-x"]);
});

test("decks merge one hunk per id, newest first, and the next deal avoids called hunks and the last project", () => {
  const mk = (id, folder, at) => ({ id, folder, at });
  const merged = h.mergeDecks([[mk("a", "/p", 1), mk("b", "/p", 3)], [mk("a", "/q", 1), mk("c", "/q", 2)]]);
  assert.deepEqual(merged.map((x) => x.id), ["b", "c", "a"]);
  assert.equal(h.pickNext(merged, new Set(["a", "b", "c"])), undefined);
  assert.equal(h.pickNext(merged, new Set(["a"]), merged[0], () => 0).id, "c");
  assert.equal(h.pickNext([mk("a", "/p", 1)], new Set(), mk("a", "/p", 1)), undefined);
});

test("git's errors read as plain words", () => {
  assert.match(h.gitProblem(128, "fatal: not a git repository (or any of the parent directories): .git"), /not in a git repository/);
  assert.equal(h.gitProblem(128, "fatal: bad revision 'HEAD'"), "");
  assert.match(h.gitProblem(127, ""), /isn't installed/);
});

test("the commands fit Lobby's dialog: full-path git, and a purpose of at most 120 characters", () => {
  const long = "x".repeat(200);
  assert.equal(h.logArgs("/a")[0], "/usr/bin/git");
  assert.ok(h.logPurpose(long).length <= 120 && h.workPurpose(long).length <= 120);
});
