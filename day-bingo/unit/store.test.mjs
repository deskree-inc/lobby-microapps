// The store with a stand-in for window.lobby: which frame keeps score, and the streak of days.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const kept = new Map();
let surface = "widget";
globalThis.window = { lobby: {
  surface: async () => surface,
  state: { get: async (k) => structuredClone(kept.get(k)), set: async (k, v) => { kept.set(k, structuredClone(v)); } },
} };
globalThis.addEventListener = () => undefined;

test("the open page keeps score over the widget, and the widget takes over once the page has gone quiet", async () => {
  // Each load is its own frame, as the widget and the page are.
  const widget = await load("store.ts");
  assert.equal(await widget.claim(), true, "alone, the widget scores");
  surface = "page";
  const page = await load("store.ts", "page");
  assert.equal(await page.claim(), true);
  assert.equal(await widget.claim(), false, "with the page open, the widget does not");
  const alive = kept.get("alive");
  kept.set("alive", { ...alive, page: Date.now() - 60_000 });
  assert.equal(await widget.claim(), true, "a page silent for a minute has closed");
});

test("the streak counts days in a row with a bingo, ending today or yesterday", async () => {
  const { streak } = await load("store.ts");
  const now = new Date("2026-12-17T15:00:00").getTime();
  const past = [{ day: "2026-12-16", bingo: true }, { day: "2026-12-15", bingo: true }, { day: "2026-12-14", bingo: false }, { day: "2026-12-13", bingo: true }];
  assert.equal(streak(past, false, now), 2);
  assert.equal(streak(past, true, now), 3);
  assert.equal(streak([{ day: "2026-12-15", bingo: true }], true, now), 1);
});
