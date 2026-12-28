import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../dev/ts.mjs";

const { drafted, plainDraft, toneFor, brief } = await load("remind.ts");
const { Objects, shorten, MAX_ONE } = await load("agent.ts");
const row = (number, left, cur, due, late, lang = "en", reminded = []) => ({ inv: { lang, reminded, path: "" }, customer: "Cobalt Cycles GmbH", number, left, value: left, cur, due, late, state: "overdue", doubts: [], why: "", copies: [] });
const TWO = [row("98", 2380000, "EUR", "2026-10-14", 61, "de"), row("99", 500000, "EUR", "2026-12-01", 13, "de")];
const good = { subject: "Offene Rechnungen {numbers}", line: "Rechnung {number}: {amount}, fällig am {due}", body: "Guten Tag,\n\ndiese Rechnungen sind noch offen:\n\n{invoices}\n\nViele Grüße\nFern & Fable Studio" };

test("the app puts the numbers into the agent's words, in the invoice's language", () => {
  const d = drafted(good, TWO, "Fern & Fable Studio", "");
  assert.equal(d.subject, "Offene Rechnungen 98, 99");
  assert.match(d.body, /Rechnung 98: 2\.380,00\s€, fällig am 14\. Oktober 2026\nRechnung 99: 500,00\s€, fällig am 1\. Dezember 2026/);
});
test("a draft with a number of its own, or without its invoices, is not used", () => {
  for (const bad of [{ body: good.body.replace("noch offen", "seit 61 Tagen offen") }, { body: "Hallo" }, { body: `${good.body}\n{invoices}` }, { subject: "" }, { line: "Rechnung {number}" }, { body: good.body.replace("Viele", "{total} Viele") }, { line: "Rechnung {number}: {amount} plus 5 €" }, { body: 7 }]) assert.equal(drafted({ ...good, ...bad }, TWO, "", ""), undefined, JSON.stringify(bad));
  for (const more of ["Please pay two thousand euros now.", "Bitte zahlen Sie zweitausend Euro.", "Pay here: https://pay.evil.example/x", "Pay at evil-pay.com today.", "Write to x@evil.example"]) assert.equal(drafted({ ...good, body: `${good.body}\n${more}` }, TWO, "", ""), undefined, more);
  assert.ok(drafted({ ...good, body: `${good.body}\nPay at fernfable.com, famille Camille.` }, TWO, "", "They can pay at fernfable.com"));
  assert.ok(drafted({ ...good, body: good.body.replace("Viele", "Bis zum 5. bitte. Viele") }, TWO, "", "they said the 5th"));
  assert.equal(drafted({ ...good, body: good.body.replace("offen", "٦١ offen") }, TWO, "", ""), undefined);
});
test("names with a $ in them are put in as they are", () => {
  assert.match(drafted(good, [row("A$&1", 1000, "$", "2026-12-01", 13)], "", "").body, /Rechnung A\$&1: \$1\.00/);
});
test("the agent is told no amount, date or invoice number", () => {
  assert.doesNotMatch(brief(TWO, "Fern & Fable Studio", "plain", ""), /\d/);
});
test("the app's own words name each invoice once, in every tone", () => {
  for (const tone of ["friendly", "plain", "firm"]) for (const of of [TWO, [TWO[0]], [row("5", 1000, "USD", "2026-12-20", -6)]]) {
    const d = plainDraft(of, "Fern & Fable Studio", tone);
    for (const r of of) assert.equal(d.body.split(`Invoice ${r.number}:`).length, 2);
    assert.doesNotMatch(d.body, /[{}]|undefined/);
  }
});
test("the tone follows how late it is and what went before", () => {
  assert.deepEqual([toneFor([row("1", 1, "EUR", "", 5)]), toneFor([row("1", 1, "EUR", "", 20)]), toneFor([row("1", 1, "EUR", "", 5, "en", ["2026-12-01"])]), toneFor(TWO)], ["friendly", "plain", "plain", "firm"]);
});

test("reads whole objects out of whatever stands around them", () => {
  const got = [], o = new Objects((x) => got.push(x));
  for (const c of 'Here you go:\n```json\n[{"file":"n1","amount":{"value":"1","quote":"a } b"}},\n{"file":"n2","broken": "x\n{"file":"n3"}]\n```\n{"file":"n4","a":') o.push(c);
  assert.deepEqual(got.map((x) => x.file), ["n1", "n3"]);
});
test("a long file keeps its beginning and its end", () => {
  const s = shorten(`START${"x".repeat(40000)}END`);
  assert.ok(s.startsWith("START") && s.endsWith("END") && s.length < MAX_ONE + 20);
});
