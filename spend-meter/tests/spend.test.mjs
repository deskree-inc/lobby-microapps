// Unit tests of the scan and the sums: the perl command run on a made-up ~/.claude, its output read back, and the
// prices. They need perl on the PATH, as macOS has at /usr/bin/perl. Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "esbuild";

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "spend-")), "spend.mjs");
await build({ entryPoints: [path.join(here, "../src/spend.ts")], outfile: out, bundle: true, format: "esm", platform: "node", logLevel: "warning" });
const spend = await import(out);

const line = (id, cwd, model, ts, [input, output, write, read, write1h]) => JSON.stringify({
  parentUuid: "p", isSidechain: false, cwd, sessionId: "s", version: "2.0.0",
  message: {
    id, type: "message", role: "assistant", model,
    // A tool input holds keys of its own, and text holds escaped look-alikes: neither may count.
    content: [{ type: "tool_use", id: "toolu_1", name: "Agent", input: { model: "haiku", timestamp: "1999-01-01T00:00:00.000Z" } }, { type: "text", text: 'say "input_tokens":999 "cwd":"/nope"' }],
    usage: { input_tokens: input, cache_creation_input_tokens: write, cache_read_input_tokens: read, cache_creation: { ephemeral_5m_input_tokens: write - write1h, ephemeral_1h_input_tokens: write1h }, output_tokens: output, service_tier: "standard" },
  },
  requestId: "req_1", type: "assistant", uuid: "u", timestamp: ts,
});

function fakeHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "spend-home-"));
  const now = Date.now(), iso = (ms) => new Date(ms).toISOString();
  const a = path.join(home, ".claude/projects/-work-shop"), b = path.join(home, ".config/claude/projects/-work-relay");
  fs.mkdirSync(path.join(a, "s1/subagents"), { recursive: true });
  fs.mkdirSync(b, { recursive: true });
  const first = line("msg_01A", "/work/shop", "claude-opus-4-5-20251101", iso(now), [10, 100, 1000, 5000, 200]);
  fs.writeFileSync(path.join(a, "s1.jsonl"), [
    first, first, // one message written once per content block
    line("msg_01B", "/work/shop", "claude-sonnet-4-5-20250929", iso(now - 86400e3), [1, 2, 3, 4, 0]),
    line("msg_01O", "/work/shop", "claude-sonnet-4-5-20250929", iso(now - 90 * 86400e3), [7, 7, 7, 7, 0]), // too old
    line("msg_01S", "/work/shop", "<synthetic>", iso(now), [0, 0, 0, 0, 0]),
    JSON.stringify({ type: "user", message: { role: "user", content: "hi" }, timestamp: iso(now) }),
    "not json at all",
  ].join("\n") + "\n");
  fs.writeFileSync(path.join(a, "s2.jsonl"), first + "\n"); // a resumed session copies the message again
  fs.writeFileSync(path.join(a, "s1/subagents/agent-1.jsonl"), line("msg_01C", "/work/shop", "claude-haiku-4-5-20251001", iso(now), [2, 2, 0, 0, 0]) + "\n");
  fs.writeFileSync(path.join(b, "s3.jsonl"), line("msg_01D", "/work/relay", "claude-opus-5-5", iso(now), [5, 5, 5, 5, 0]) + "\n");
  return home;
}

test("the scan adds up each message once, per day, folder and model, and leaves out old and synthetic ones", () => {
  const stdout = execFileSync("perl", ["-e", spend.SCAN_SCRIPT], { env: { HOME: fakeHome(), PATH: process.env.PATH }, encoding: "utf8" });
  const rows = spend.parseScan(stdout).sort((x, y) => (x.day + x.folder + x.model).localeCompare(y.day + y.folder + y.model));
  const today = spend.dayOf(new Date()), yesterday = spend.daysBack(new Date(), 1);
  assert.deepEqual(rows, [
    { day: yesterday, folder: "/work/shop", model: "claude-sonnet-4-5-20250929", input: 1, output: 2, cacheWrite: 3, cacheRead: 4, cacheWrite1h: 0, messages: 1 },
    { day: today, folder: "/work/relay", model: "claude-opus-5-5", input: 5, output: 5, cacheWrite: 5, cacheRead: 5, cacheWrite1h: 0, messages: 1 },
    { day: today, folder: "/work/shop", model: "claude-haiku-4-5-20251001", input: 2, output: 2, cacheWrite: 0, cacheRead: 0, cacheWrite1h: 0, messages: 1 },
    { day: today, folder: "/work/shop", model: "claude-opus-4-5-20251101", input: 10, output: 100, cacheWrite: 1000, cacheRead: 5000, cacheWrite1h: 200, messages: 1 },
  ]);
});

test("the command fits Lobby's dialog and its limits", () => {
  assert.equal(spend.SCAN_ARGV[0], "/usr/bin/perl");
  assert.ok(spend.SCAN_SCRIPT.length <= 1000, "an argument is at most 1,000 characters");
  assert.ok(spend.SCAN_PURPOSE.length <= 120);
  // The dialog wraps at 40 columns and holds 40 rows: the script, escaped, must leave room for the rest.
  const rows = Math.ceil(`Argument: ${JSON.stringify(spend.SCAN_SCRIPT)}`.length / 40);
  assert.ok(rows <= 22, `the script takes ${rows} rows`);
});

test("parseScan skips lines cut off or malformed, and reads escaped folders", () => {
  const rows = spend.parseScan("2026-12-01\t/a\\\\b\tclaude-opus-5-5\t1 2 3 4 0 1\n2026-12-01\t/x\tm\t1 2\nbad\n2026-12-0");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].folder, "/a\\b");
});

test("costs use the model's price, cache writes at 1.25x or 2x input and reads at the cache price", () => {
  const r = { day: "2026-12-01", folder: "/a", model: "claude-opus-4-5-20251101", input: 1e6, output: 1e6, cacheWrite: 2e6, cacheRead: 1e6, cacheWrite1h: 1e6, messages: 1 };
  assert.equal(spend.costOf(r), 5 + 25 + 5 * 1.25 + 5 * 2 + 0.5);
  assert.equal(spend.costOf({ ...r, model: "claude-opus-4-1-20250805", cacheWrite: 0, cacheWrite1h: 0, cacheRead: 0 }), 15 + 75);
  assert.equal(spend.priceOf("claude-sonnet-5-5").input, 2);
  assert.equal(spend.priceOf("claude-haiku-4-5-20251001").output, 5);
  assert.equal(spend.priceOf("claude-3-5-haiku-20241022").input, 0.8);
  assert.equal(spend.priceOf("gpt-5"), undefined);
  assert.equal(spend.costOf({ ...r, model: "gpt-5" }), 0);
});

test("projects: worktrees count as their repository, names match folders inside, and shared names get a parent", () => {
  assert.equal(spend.projectOf("/w/shop/.claude/worktrees/fix-cart"), "/w/shop");
  assert.ok(spend.matchesProject("/w/shop", "/w/shop/src"));
  assert.ok(spend.matchesProject("/w/shop/.claude/worktrees/x", "shop"));
  assert.ok(!spend.matchesProject("/w/shop", "/w/shopping"));
  const names = spend.projectNames(["/a/app", "/b/app", "/c/site"]);
  assert.deepEqual([...names.values()], ["a/app", "b/app", "site"]);
});

test("days are counted by the calendar in local time", () => {
  const d = new Date(2026, 2, 30, 1, 0); // past a daylight saving change in many places
  assert.deepEqual(spend.lastDays(d, 3), ["2026-03-28", "2026-03-29", "2026-03-30"]);
});

test("budget levels and their notification", () => {
  assert.equal(spend.budgetLevel(5, null), 0);
  assert.equal(spend.budgetLevel(7.99, 10), 0);
  assert.equal(spend.budgetLevel(8, 10), 1);
  assert.equal(spend.budgetLevel(10, 10), 1);
  assert.equal(spend.budgetLevel(10.01, 10), 2);
  assert.equal(spend.budgetMessage(0, 1, 10), null);
  assert.deepEqual(spend.budgetMessage(1, 8.5, 10), { title: "85% of today's $10.00 budget", body: "$8.50 of Claude Code use today, estimated at API list prices." });
  assert.equal(spend.budgetMessage(2, 12345.67, 9999.99).title.length <= 80, true);
});
