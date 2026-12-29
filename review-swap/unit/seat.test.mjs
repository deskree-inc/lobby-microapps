import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

let answer;
globalThis.window = { lobby: { tools: { call: async () => { if (answer instanceof Error) throw answer; return answer; } } } };
const { readRadar, behind } = await load("seat.ts"), { news } = await load("news.ts"), { pairs, apart } = await load("match.ts");
const pr = (number, lines = 50) => ({ repo: "o/r", number, title: `Change ${number}`, lines });

test("only the person's own open pull requests that still need a review can be put up", async () => {
  const raw = (number, more) => ({ repo: "o/r", number, title: "T", yours: true, draft: false, reviewDecision: null, linesAdded: 3, linesRemoved: 4, ...more });
  answer = { readAt: "2026-12-29T10:00:00Z", repos: [{ repo: "o/r" }], prs: [raw(1), raw(2, { yours: false }), raw(3, { draft: true }), raw(4, { reviewDecision: "approved" }), raw(5, { linesAdded: null })] };
  const got = await readRadar();
  assert.deepEqual(got.prs.map((p) => [p.number, p.lines]), [[1, 7], [5, null]]);
  assert.equal(got.unsized, true);
  answer = { readAt: null, repos: [], prs: [] };
  assert.equal((await readRadar()).state, "empty");
  answer = new Error("The calling microapp may not use that tool.");
  assert.equal((await readRadar()).state, "off");
  answer = new Error("The microapp's manifest does not list that tool.");
  assert.equal((await readRadar()).state, "missing");
});
test("the room is told only what it has wrong, and only about repositories put up there", () => {
  const radar = { state: "ok", prs: [pr(1), pr(2)], repos: ["O/r", "o/secret"], at: 1, unsized: false }, choice = { mode: "busy", up: ["o/r#1"] };
  const room = { t: "room", swaps: [], count: 0, people: [{ p: 0, name: "A", free: false, prs: [] }, { p: 1, name: "B", free: true, prs: [{ ...pr(9), repo: "O/R" }] }] };
  const first = behind(room, 0, choice, radar, true, "");
  assert.deepEqual(first.say, [{ t: "offer", prs: [pr(1)] }, { t: "can", repos: ["o/r"] }, { t: "free", on: true }]);
  room.people[0] = { p: 0, name: "A", free: true, prs: [pr(1)] };
  assert.deepEqual(behind(room, 0, choice, radar, true, first.can).say, []);
  assert.deepEqual(behind(room, 0, choice, radar, false, first.can).say, [{ t: "free", on: false }]);
  assert.deepEqual(behind(room, 0, { ...choice, up: [] }, radar, true, first.can).say, [{ t: "offer", prs: [] }]);
});
test("the fairest pairs first, and never two swaps for one person", () => {
  const seat = (p, ...prs) => ({ p, prs, can: new Set(["o/r"]) });
  assert.deepEqual(pairs([seat(0, pr(1, 100)), seat(1, pr(2, 300)), seat(2, pr(3, 110))], new Set()).map((x) => x.map((s) => s.p)), [[0, 2]]);
  assert.ok(apart(pr(1, 2), pr(2, 12)) < 2, "tiny ones are alike");
});
test("the person hears of a new question, a yes and a finished review, once", () => {
  const swap = (more) => ({ id: 1, sides: [{ p: 0, pr: pr(1) }, { p: 1, pr: pr(2, 1) }], state: "asked", yes: [], done: [], at: 0, ...more }), room = (...swaps) => ({ t: "room", people: [{ p: 0, name: "A" }, { p: 1, name: "Ben" }], swaps, count: 0 });
  assert.deepEqual(news(room(), room(swap()), 0), { title: "Swap reviews with Ben?", body: "Theirs: Change 2, 1 line. Yours: Change 1, 50 lines." });
  assert.equal(news(room(swap()), room(swap()), 0), undefined);
  assert.equal(news(undefined, room(swap()), 0), undefined);
  assert.equal(news(room(swap({ yes: [0] })), room(swap({ yes: [0, 1], state: "on" })), 0).title, "Ben said yes");
  assert.equal(news(room(swap({ state: "on" })), room(swap({ state: "on", done: [1] })), 0).title, "Ben reviewed yours");
  assert.equal(news(room(), room(swap()), 5), undefined);
});
