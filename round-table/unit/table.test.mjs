import assert from "node:assert/strict";
import { test } from "node:test";
import { school } from "../dev/school.mjs";
import { load } from "./load.mjs";

const T = await load("table.ts"), P = await load("prompts.ts"), L = await load("language.ts");
const fresh = () => {
  const t = T.newTable("Should we?", "", T.fiveRoles());
  t.seats.forEach((s, i) => { s.base = [-50, 0, 40, 90, -90][i]; s.say = `opening ${i}`; });
  return t;
};

test("a lean is the opening plus everything that moved them, held to the ends of the line", () => {
  const t = fresh(), [a, , , d] = t.seats, f = T.addFact(t, { text: "It is free", by: "you" });
  T.putOn(t, f);
  T.took(t, a, f, 20, "better");
  assert.equal(T.lean(t, a), 20);
  T.took(t, d, f, 100, "yes");
  T.answered(t, d, "really?", 100, "really");
  assert.equal(T.lean(t, d), 100);
  f.on = 0;
  assert.equal(T.lean(t, a), -50);
  assert.equal(T.lean(t, d), 90);
});

test("an answer lands where the adviser says, even when the sum had run past the end", () => {
  const t = fresh(), d = t.seats[3], f = T.addFact(t, { text: "A", by: "you" }), g = T.addFact(t, { text: "B", by: "you" });
  f.moves[d.id] = { shift: 80, say: "x" };
  T.putOn(t, f);
  T.putOn(t, g);
  T.took(t, d, g, 30, "less");
  assert.equal(T.lean(t, d), 30);
});

test("who asked for a fact moves at once, and is not asked again", () => {
  const t = fresh(), f = T.addFact(t, { text: "A pilot worked", by: "s4" });
  f.forecast = { seat: "s4", shift: 130, say: "All right" };
  assert.deepEqual(T.nextToCheck(t).most.id, "s4");
  T.putOn(t, f);
  assert.equal(T.lean(t, t.seats[4]), 40);
  assert.deepEqual(T.missing(t, f).map((s) => s.id), ["s0", "s1", "s2", "s3"]);
  assert.equal(T.lastWords(t, t.seats[4]).say, "All right");
});

test("someone who left is neither counted nor asked", () => {
  const t = fresh();
  t.seats[4].in = false;
  assert.deepEqual(T.count(t), { yes: 2, no: 1, open: 1, all: 4 });
  assert.equal(T.missing(t, T.addFact(t, { text: "x", by: "you" })).length, 4);
  assert.equal(T.verdict(t), "2 of 4 are for it.");
});

test("the same fact in other words is one card; an empty one is refused", () => {
  const t = fresh(), f = T.addFact(t, { text: "Buses cost less.", by: "you" });
  assert.equal(T.addFact(t, { text: "buses  cost less", by: "agent" }), f);
  assert.throws(() => T.addFact(t, { text: "  ", by: "you" }));
});

test("a short list of roles is filled up to five, with no role twice", () => {
  const r = T.fiveRoles([{ name: "Skeptic" }, { name: "Nurses", cares: "The night shift" }]);
  assert.equal(r.length, 5);
  assert.equal(new Set(r.map((x) => x.name)).size, 5);
});

test("the write-up says what was decided, who stands where and what is still unknown", () => {
  const t = school();
  T.putOn(t, t.facts[1]);
  t.decided = { choice: "wait", why: "After the summer", at: 1 };
  const w = T.writeUp(t);
  assert.match(w, /Decision: Not yet\. After the summer/);
  assert.match(w, /Test scores held steady at nearby schools\. Moved Skeptic towards yes/);
  assert.match(w, /Still to find out\n- Friday childcare is free\?/);
});

test("labelled answers are read, with markdown and wrapped lines, and never a half-written line", () => {
  const f = P.readFields('**LEAN:** −45\nSAY: "I am not\nsure."\nTHEN: +60%\nTHENSAY: Fine.', true);
  assert.equal(P.readLean(f.LEAN), -45);
  assert.equal(f.SAY, "I am not sure.");
  assert.equal(P.readLean(f.THEN), 60);
  assert.equal(f.THENSAY, "Fine.");
  assert.equal(P.readFields("LEAN: -4", false).LEAN, undefined);
  assert.equal(P.readLean("undecided"), undefined);
  assert.equal(P.readLean("250"), 100);
});

test("five seats are read", () => {
  assert.deepEqual(P.readSeats("Sure:\nSEAT: Nurses | The night shift\n- **SEAT:** Budget | Costs"), [{ name: "Nurses", cares: "The night shift" }, { name: "Budget", cares: "Costs" }]);
});

test("an agent that corrects its list is taken at its last word", () => {
  const six = ["Dueño", "Owner", "Assistant", "Patient", "Analyst", "Skeptic"].map((n) => `SEAT: ${n} | x`).join("\n");
  assert.deepEqual(P.readSeats(six).map((s) => s.name), ["Owner", "Assistant", "Patient", "Analyst", "Skeptic"]);
});

test("the person's words go in the data, never in the prompt, and nobody hears the others before they are meant to", () => {
  const t = fresh(), f = T.addFact(t, { text: "ZEBRA", by: "you" });
  t.question = "ZEBRA?";
  t.seats[1].say = "OTHERSAID";
  for (const a of [P.openAsk(t, t.seats[0]), P.factAsk(t, t.seats[0], f), P.talkAsk(t, t.seats[0], "ZEBRA"), P.reachAsk(t, t.seats[0], 50)]) {
    assert.doesNotMatch(a.prompt, /ZEBRA/);
    assert.match(a.data, /ZEBRA/);
    assert.doesNotMatch(a.data, /OTHERSAID/);
  }
  assert.match(P.roundAsk(t, t.seats[0], f).data, /OTHERSAID/);
});

test("the language is named when it is clear, and an answer that strays is noticed", () => {
  assert.equal(L.languageFor("Should our dental clinic open on Saturdays?", ""), "English");
  assert.equal(L.languageFor("¿Deberíamos abrir la clínica los sábados?", ""), "Spanish");
  assert.equal(L.languageFor("Devemos abrir a clínica aos sábados para os clientes?", ""), "Portuguese");
  assert.equal(L.languageFor("Devrions-nous ouvrir la clinique le samedi ?", ""), "French");
  assert.equal(L.languageFor("Sollten wir die Klinik am Samstag öffnen?", ""), "German");
  assert.equal(L.languageFor("Saturdays?", "We are six people and the rent is due."), "English");
  assert.equal(L.languageFor("Tokyo?", ""), undefined);
  const es = "Con 25 pacientes contra $900 de sueldos, la cuenta parece favorable. Abriría los sábados.";
  assert.ok(L.strays(es, "English"));
  assert.ok(!L.strays(es, "Spanish"));
  assert.ok(!L.strays("Yes.", "English"));
  assert.ok(!L.strays(es, undefined));
  const t = { ...fresh(), question: "Tokyo?" }, a = P.openAsk(t, t.seats[0]);
  assert.match(a.prompt, /in the language of the line/);
  assert.match(P.seatsAsk("Should we open on the weekend?", "").prompt, /Write everything after them in English\.$/);
});
