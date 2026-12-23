import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const M = await load("model.ts"), F = await load("formula.ts"), { EXAMPLES } = await load("examples.ts");
const cafe = EXAMPLES[0].model;
const value = (source, names = {}, frame = {}) => {
  const keys = Object.keys(names), fn = F.compile(source, new Map(keys.map((k, i) => [k, i])), () => 0);
  return fn({ v: Float64Array.from(Object.values(names)), t: 3, steps: 12, luck: 0, draw: () => 0.5, ...frame });
};
/** A small model whose numbers can be worked out by hand: 10 a step, from 0. */
const plain = (more = {}) => ({
  title: "T", question: "Q?", time: { unit: "month", steps: 10 },
  outcome: { label: "Total", better: "more", start: "0", formula: "outcome + rate" }, goal: { value: 100, name: "G", words: "get there" },
  doubts: [{ id: "rate", label: "Rate", min: 0, max: 20, low: 10, high: 10 }], surprises: [], ...more,
});
const last = (m, now) => M.end(M.futures(m, now)[0]);

test("a formula does arithmetic in the usual order", () => {
  assert.equal(value("1 + 2 * 3 - 4 / 2"), 5);
  assert.equal(value("-2 ^ 2 + 2 ^ 3 ^ 0"), -2);
  assert.equal(value("(a + 1) * b", { a: 2, b: 5 }), 15);
  assert.equal(value("a > 1 && b < 3 ? 10 : 20", { a: 2, b: 5 }), 20);
  assert.equal(value("t >= 3 ? min(4, 2, 9) : 0"), 2);
  assert.equal(value("ramp(6)"), 0.5);
  assert.equal(value("ramp(0)"), 1);
  assert.deepEqual([value("ramp(2, 2)"), value("ramp(2, 3)"), value("ramp(2, 0)")], [0.5, 0, 1]);
  assert.equal(value("a / 0", { a: 5 }), 0);
  assert.equal(value("chance(0.6) + chance(0.4)"), 1);
});

test("a formula can reach nothing but its names", () => {
  for (const bad of ["constructor", "constructor(1)", "a.b", "a[0]", "'x'", "alert(1)", "toString()", "1 +", "(1", "1 2", "", "min(1)", "a = 2", "x"]) assert.throws(() => value(bad, { a: 1 }), undefined, bad);
  assert.throws(() => value("(".repeat(60) + "1" + ")".repeat(60)));
});

test("a build-up beside a change in time has to say when it starts", () => {
  for (const s of ["pay * ramp(fill) * (t <= keep ? 0.3 : 1)", "(keep < t ? 1 : 0) * ramp(max(1, fill))"]) assert.equal(F.rampUnsaid([s]), true, s);
  for (const s of ["pay * ramp(fill)", "ramp(fill, keep) * (t <= keep ? 0.3 : 1)", "ramp(max(1, 2), 0) + (t > 3 ? 1 : 0)", "t > 3 ? 1 : 0"]) assert.equal(F.rampUnsaid([s]), false, s);
  assert.equal(F.rampUnsaid(["t <= keep ? salary : 0", "share * ramp(fill)"]), true, "across the sums of a model");
});

test("a formula reads as words", () => {
  assert.equal(F.readable("max(0, a - 2) * b", (n) => ({ a: "Customers", b: "They spend" })[n] ?? n), "max(0, Customers − 2) × They spend");
  const say = (s) => F.readable(s, (n) => ({ t: "month", stay: "Months I stay", pay: "Pay" })[n] ?? n);
  assert.equal(say("t <= stay ? pay : 0"), "if month ≤ Months I stay, then Pay, otherwise 0");
  assert.equal(say("2 * (t <= stay ? pay : t > 9 ? 1 : 0)"), "2 × (if month ≤ Months I stay, then Pay, otherwise if month > 9, then 1, otherwise 0)");
});

test("a model adds up step by step", () => {
  const m = M.readModel(plain()), now = M.startOf(m);
  assert.equal(last(m, now), 100);
  assert.equal(M.odds(m, 100, M.futures(m, now)), 100);
  assert.equal(M.odds(m, 101, M.futures(m, now)), 0);
  assert.equal(M.odds({ ...m, outcome: { ...m.outcome, better: "less" } }, 99, M.futures(m, now)), 0);
});

test("a surprise acts on what it names, while it lasts, and moves when the person drags it", () => {
  const m = M.readModel(plain({ surprises: [
    { label: "Half", effects: [{ on: "rate", times: 0.5, from: 7 }] },
    { label: "Pause", effects: [{ on: "rate", times: 0, from: 3, to: 4 }] },
    { label: "Windfall", effects: [{ on: "outcome", plus: 30, from: 5 }] },
  ] }));
  const at = (...on) => last(m, { ...M.startOf(m), on });
  assert.equal(at({ i: 0, shift: 0 }), 80);
  assert.equal(at({ i: 0, shift: 2 }), 90);
  assert.equal(at({ i: 0, shift: -99 }), 50);
  assert.equal(at({ i: 1, shift: 0 }), 80);
  assert.equal(at({ i: 1, shift: 99 }), 90, "cut off by the end");
  assert.equal(at({ i: 2, shift: 0 }), 130, "a change to the outcome is one jump");
  assert.equal(at({ i: 0, shift: 0 }, { i: 2, shift: 0 }), 110);
});

test("parts carry on from the step before, and settle in order", () => {
  const m = M.readModel(plain({ parts: [{ id: "members", label: "Members", start: "100", formula: "members * 1.1" }], outcome: { label: "Income", start: "0", formula: "members + rate" } }));
  assert.ok(Math.abs(last(m, M.startOf(m)) - 100 * 1.1 ** 10 - 10) < 1e-9);
});

test("the same settings always give the same futures, and one doubt never moves another", () => {
  const a = M.futures(cafe, M.startOf(cafe)), b = M.futures(cafe, M.startOf(cafe));
  assert.deepEqual(a.map(M.end), b.map(M.end));
  const c = M.futures(cafe, { ...M.startOf(cafe), ranges: { ...M.startOf(cafe).ranges, spend: [3, 3] } });
  assert.deepEqual(a.map((f) => f.x[0]), c.map((f) => f.x[0]));
});

test("a doubt's futures fill its range, more of them in the middle", () => {
  const x = M.futures(cafe, M.startOf(cafe)).map((f) => f.x[1]).sort((a, b) => a - b);
  assert.ok(x[0] < 6.2 && x.at(-1) > 8.8);
  assert.ok(Math.abs(x[200] - 7.5) < 0.05);
  assert.ok(x.filter((v) => v > 7 && v < 8).length > 200);
});

test("better numbers never lower the odds", () => {
  const now = M.startOf(cafe), at = (r) => M.odds(cafe, 0, M.futures(cafe, { ...now, ranges: { ...now.ranges, customers: r } }));
  const o = [[60, 90], [90, 120], [120, 150], [150, 200]].map(at);
  assert.deepEqual(o, [...o].sort((a, b) => a - b));
});

test("what matters most is the doubt that moves the end furthest, and a sure one moves nothing", () => {
  const now = M.startOf(cafe), sure = { ...now, ranges: { ...now.ranges, customers: [120, 120] } };
  assert.equal(M.mattersMost(M.swings(cafe, 0, M.held(cafe, now))), 0);
  const s = M.swings(cafe, 0, M.held(cafe, sure));
  assert.equal(s[0].moves, 0);
  assert.notEqual(M.mattersMost(s), 0);
  // By the odds while any doubt sways them; by the end only when none does.
  assert.equal(M.mattersMost([{ low: 40, high: 60, moves: 9 }, { low: 50, high: 51, moves: 99 }]), 0);
  assert.equal(M.mattersMost([{ low: 100, high: 100, moves: 9 }, { low: 100, high: 100, moves: 99 }]), 1);
});

test("a doubt nothing uses has no effect at all, and one that is used has its own", () => {
  const m = M.readModel(plain({ goal: { value: 100, name: "G", words: "get there" }, doubts: [
    { id: "rate", label: "Rate", min: 0, max: 20, low: 5, high: 15 }, { id: "other", label: "Other", min: 0, max: 20, low: 5, high: 15 }, { id: "spare", label: "Spare", min: 0, max: 9, low: 1, high: 8 }],
    outcome: { label: "x", start: "0", formula: "outcome + rate + (other - 10) * 0.3" } }));
  const s = M.swings(m, 100, M.held(m, M.startOf(m)));
  assert.equal(s[2].moves, 0);
  assert.equal(s[2].low, s[2].high);
  assert.ok(Math.abs(s[0].moves - 100) < 1e-6 && Math.abs(s[1].moves - 30) < 1e-6);
  assert.deepEqual([s[0].low, s[0].high], [0, 100]);
  assert.equal(M.mattersMost(s), 0);
});

test("every example is worth opening: neither hopeless nor certain, and each surprise and choice moves it", () => {
  for (const { id, model } of EXAMPLES) {
    const now = M.startOf(model), base = M.odds(model, model.goal.value, M.futures(model, now));
    assert.ok(base >= 15 && base <= 85, `${id}: ${base}`);
    model.surprises.forEach((s, i) => {
      const o = M.odds(model, model.goal.value, M.futures(model, { ...now, on: [{ i, shift: 0 }] }));
      assert.ok(Math.abs(o - base) >= 1, `${id}, ${s.label}: ${base} to ${o}`);
    });
    if (process.env.SHOW) console.log(id, base, model.choices?.map((c, i) => M.odds(model, model.goal.value, M.futures(model, now, i))), model.surprises.map((_, i) => M.odds(model, model.goal.value, M.futures(model, { ...now, on: [{ i, shift: 0 }] }))));
  }
});

test("a model that is wrong is refused in words its author can act on", () => {
  const bad = (more, words) => assert.throws(() => M.readModel(plain(more)), words);
  bad({ outcome: { label: "x", start: "0", formula: "outcome + speed" } }, /"speed" is not one of the model's names/);
  bad({ outcome: { label: "x", start: "0", formula: "5" } }, /same in every future/);
  bad({ outcome: { label: "x", start: "1", formula: "outcome * 1000000 + rate" } }, /grows without end/);
  bad({ doubts: [] }, /at least 1/);
  bad({ doubts: [{ id: "luck", label: "Luck", min: 0, max: 1, low: 0, high: 1 }] }, /already use/);
  bad({ surprises: [{ label: "S", effects: [{ on: "nope", times: 2 }] }] }, /"nope"/);
  bad({ surprises: [{ label: "S", effects: [{ on: "rate" }] }] }, /"times" or "plus"/);
  bad({ choices: [{ label: "A", set: [{ id: "a", value: 1 }] }, { label: "B", set: [{ id: "b", value: 1 }] }] }, /same ids: a/);
  bad({ time: { unit: "month", steps: 900 } }, /from 4 to 120/);
  assert.throws(() => M.readModel("hello"), /must be an object/);
});

test("saved settings are fitted to a model that changed under them", () => {
  const now = M.fitNow(cafe, { ranges: { customers: [150, 100], gone: [1, 2] }, goal: 5000, choice: 9, on: [{ i: 1, shift: 2 }, { i: 1, shift: 0 }, { i: 40, shift: 0 }] });
  assert.deepEqual(now.ranges.customers, [100, 150]);
  assert.deepEqual(now.ranges.spend, [6, 9]);
  assert.equal(now.ranges.gone, undefined);
  assert.equal(now.goal, 5000);
  assert.equal(now.choice, 1);
  assert.deepEqual(now.on, [{ i: 1, shift: 2 }]);
});

test("numbers and lengths read well", () => {
  assert.equal(M.show(-18500, { before: "$" }), "−$18.5k");
  assert.equal(M.show(240.4, { after: "pages" }), "240 pages");
  assert.equal(M.show(25, { after: "%" }), "25%");
  assert.equal(M.show(999_900, { before: "$" }), "$1M");
  assert.equal(M.show(-0.0001), "0");
  assert.equal(M.length(cafe), "two years");
  assert.equal(M.goalWords(cafe, 0), " have earned it all back after two years");
  assert.equal(M.goalWords({ ...cafe, question: "¿Debería abrir una segunda cafetería en el centro?", goal: { ...cafe.goal, words: "recuperan el dinero" } }, 0), ", after two years: “recuperan el dinero”");
  assert.equal(M.length(EXAMPLES[1].model), "26 weeks");
});
