// The parts that read what an agent wrote, run in Node: `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { outputFiles } = await build({ stdin: { contents: 'export * from "./src/actor"; export * from "./src/scenes"; export * from "./src/samples";', resolveDir: new URL("..", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false });
const { quotes, readObject, readPartial, readTurn, sceneFrom, sampleScene, addMoment, pathTo, tries, SAMPLES, MAX_MOMENTS } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

test("a reply can be read at every point while it is written", () => {
  const whole = JSON.stringify({ feeling: "sad", mood: -35, reply: 'She said "no" \\ twice.\nThen: olá', thought: "x" }).replace("á", "\\u00e1");
  let before = "";
  for (let i = 0; i <= whole.length; i++) {
    const p = readPartial(whole.slice(0, i));
    assert.ok('She said "no" \\ twice.\nThen: olá'.startsWith(p.reply), p.reply);
    assert.ok(p.reply.length >= before.length);
    if (p.mood !== undefined) assert.equal(p.mood, -0.35);
    before = p.reply;
  }
  assert.deepEqual(readPartial(whole), { feeling: "sad", mood: -0.35, reply: 'She said "no" \\ twice.\nThen: olá', said: true });
});
test("an answer is found inside a fence or chatter, and nonsense is refused", () => {
  assert.deepEqual(readObject('Sure!\n```json\n{"a": 1}\n```', "a"), { a: 1 });
  for (const bad of ["", "no", "{", '{"a":', "[1]", "} {", '{"a" 1}']) assert.equal(readObject(bad, "a"), null);
});
test("straight quotes open and close the right way", () => {
  assert.equal(quotes(`"Yes," they said ("really").`), "“Yes,” they said (“really”).");
  assert.equal(quotes("Blaming 'every project' isn't Sam's way"), "Blaming ‘every project’ isn't Sam's way");
  assert.equal(quotes("I can't say 'it's late' twice."), "I can't say ‘it's late’ twice.");
  assert.equal(quotes("Sam's and Ana's"), "Sam's and Ana's");
});
test("the slips agents make are mended", () => {
  // Both seen from a real agent: a stray quote after each line, and an object written again after a correction.
  assert.deepEqual(readObject('{"reply":"Three weeks?","options":[{"label":"Own it","line":"It is ours.","},{"label":"Ask","line":"Why?","}]}', "reply").options, [{ label: "Own it", line: "It is ours." }, { label: "Ask", line: "Why?" }]);
  assert.deepEqual(readObject('{"reply":"a {b"}\n\nWait, that has issues; here is the corrected object:\n{"reply":"b }"}', "reply"), { reply: "b }" });
  assert.deepEqual(readObject('{"a":[1,2,],}', "a"), { a: [1, 2] });
});
test("a good reply survives an answer that breaks after it", () => {
  const t = readTurn('{"heard":"x","feeling":"sad","mood":-40,"reply":"Oh. \\"Late\\"?","thought":"No.","coach":"Go on.","over":false,"options":[{"label":"A","line":"One"},{"label" "B"');
  assert.deepEqual(t, { feeling: "sad", mood: -40, reply: 'Oh. "Late"?', thought: "No.", coach: "Go on.", over: false, options: [{ label: "A", line: "One" }] });
  // One bracket too many after the first line, as a real agent wrote it: the last line alone is not the answer.
  const u = readTurn('{"heard":"x","feeling":"doubtful","mood":-30,"reply":"Not yet.","thought":"No.","coach":"Go on.","over":false,"options":[{"label":"A","line":"One [the cause]."}},{"label":"B","line":"Two"},{"label":"C","line":"Three"}]}');
  assert.equal(u.reply, "Not yet.");
  assert.deepEqual(u.options.map((o) => o.line), ["One [the cause].", "Two", "Three"]);
  assert.equal(readTurn('{"feeling":"sad","mood":-40,"reply":"Half a rep'), null);
});
test("a scene with odd values still makes a whole character", () => {
  const base = { id: "r1", situation: "s", toughness: "tough" };
  assert.equal(sceneFrom({ name: "Sam" }, base), null);
  const s = sceneFrom({ name: "Sam", opener: "Hi", mood: 900, feeling: "hungry", look: { skin: 99, cut: "mohawk" }, options: [{ line: "" }, 3, { line: "Yes" }], lang: "<b>" }, base);
  assert.equal(s.moments[0].mood, 1);
  assert.equal(s.moments[0].feeling, "warm");
  assert.equal(s.lang, "en");
  assert.ok(s.look.skin >= 0 && s.look.skin < 6);
  assert.deepEqual(s.moments[0].options, [{ label: "", line: "Yes" }]);
});
test("every sample opens with three moments tried, and each prepared line fits", () => {
  for (const p of SAMPLES) {
    const s = sampleScene(p);
    assert.equal(s.moments.length, 4);
    assert.equal(tries(s).length, 2);
    for (const l of p.turns.flat()) assert.ok(l.thought && l.reply && l.coach && Math.abs(l.shift) <= 0.5);
  }
});
test("a full rehearsal forgets an old try, never the one the person is on", () => {
  const s = sampleScene(SAMPLES[0]);
  for (let i = 0; i < MAX_MOMENTS + 20; i++) {
    if (i % 3 === 0 && i < 120) s.at = 0;
    addMoment(s, { label: "", line: `l${i}`, reply: "r", thought: "", coach: "", mood: 0, feeling: "calm", options: [], over: false });
    assert.equal(pathTo(s, s.at)[0].id, 0);
  }
  assert.ok(s.moments.length <= MAX_MOMENTS);
  for (const m of s.moments) assert.ok(m.parent < 0 || s.moments.some((x) => x.id === m.parent));
});
