// What the call asks Lobby for, from src/allow.ts itself: once, for everything, and without the direct connections only
// where Lobby does not know them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { askForCall } from "../src/allow.ts";

// A Lobby whose answers take as long as given, on a clock of the test's own.
function lobby(answers) {
  const asked = [];
  let at = 0;
  return { asked, clock: () => at, request: async (names) => { asked.push(names); const { ok, ms } = answers[asked.length - 1]; at += ms; return ok; } };
}
const run = (l) => askForCall(l.request, ["microphone"], l.clock);

test("one dialog asks for the microphone and the direct connections together", async () => {
  const l = lobby([{ ok: true, ms: 3000 }]);
  assert.equal(await run(l), true);
  assert.deepEqual(l.asked, [["microphone", "peer-connections"]]);
});

test("a Lobby that does not know direct connections refuses at once, and is asked for the microphone alone", async () => {
  const l = lobby([{ ok: false, ms: 3 }, { ok: true, ms: 3000 }]);
  assert.equal(await run(l), true);
  assert.deepEqual(l.asked, [["microphone", "peer-connections"], ["microphone"]]);
});

test("a person who says no is not asked again", async () => {
  const l = lobby([{ ok: false, ms: 900 }]);
  assert.equal(await run(l), false);
  assert.equal(l.asked.length, 1);
});

test("a request that breaks counts as a no", async () => {
  assert.equal(await askForCall(async () => { throw new Error("gone"); }, ["microphone"], () => 0), false);
});
