import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./load.mjs";

const { Reader, Lines, parseLine, findQuote, inPlace, day, connect, removeFact, distrusted, report, describe, emptyBoard, MAX_FACTS } = await load("board.ts");
const { sampleBoard, sampleTexts } = await load("sample.ts");
const { byTime, byDocument, freeSpot, CARD_W } = await load("layout.ts");

const withDocs = (texts) => { const b = emptyBoard("New board"); b.docs = Object.keys(texts).map((id) => ({ id, name: `${id}.txt` })); return b; };

test("a quote is found through what a PDF or a spreadsheet does to it", () => {
  assert.ok(findQuote("The landlord re-\npairs  pipes\nwithin 7 days", "landlord repairs pipes within 7 days"));
  assert.ok(findQuote("It\u2019s \u201cfine\u201d \u2013 really", "it's \"fine\" - really"));
  assert.ok(findQuote("Total | 48200\n", "Total 48200"));
  assert.ok(findQuote("ends here\n\n[page 2]\nand goes on", "ends here and goes on"));
});
test("a changed word or number is not found, nor is a piece of one", () => {
  assert.equal(findQuote("Stock lost: $61,500", "Stock lost: $61,900"), null);
  assert.equal(findQuote("Stock lost: $61,500", "1,500"), null);
  assert.equal(findQuote("no fault found", "fault not found"), null);
  assert.equal(findQuote("anything", "  "), null);
  assert.ok(findQuote("148,200 and 48,200", "48,200"));
});
test("a quote is shown with the words around it, exactly as the document has them", () => {
  const p = inPlace("One. Two \u201cthree\u201d four. Five.", 'two "three" four');
  assert.deepEqual(p, { before: "One. ", quote: "Two \u201cthree\u201d four", after: ". Five." });
});
test("only real days count as dates", () => {
  assert.equal(day("2026-03-03"), "2026-03-03");
  for (const bad of ["2026-02-30", "3 March", "2026-3-3", null, 5]) assert.equal(day(bad), undefined);
});
test("lines are whole however the text is cut, and each message starts its own", () => {
  const got = [], l = new Lines((s) => got.push(s));
  l.push('{"a"', 0); l.push(':1}\n{"b":2', 0); l.push("Hello", 1); l.end();
  assert.deepEqual(got, ['{"a":1}', '{"b":2', "Hello"]);
  assert.deepEqual(parseLine(' {"a":1}, '), { a: 1 });
  for (const bad of ["```json", "[1]", '{"a":', "words"]) assert.equal(parseLine(bad), null);
});
test("what an agent writes becomes checked facts and strings", () => {
  const texts = { d1: "Water by bay 4.", d2: "No leak seen." }, b = withDocs(texts), r = new Reader(b, texts);
  for (const row of [
    { title: "Was there a leak?" }, { fact: "n1", doc: "d1", quote: "Water by bay 4", date: "2026-03-03" }, { fact: "n2", doc: "d2", quote: "No leak was seen" },
    { fact: "n3", doc: "nowhere", quote: "made up" }, { fact: "n1", doc: "d2", quote: "again" }, { link: ["n1", "n3"], why: "x" }, { clash: ["n1", "n2"], ask: "Was there a leak?" }, { clash: ["n1", "n1"], ask: "?" },
    { question: "Leak?", answer: "Maybe.", facts: ["n1", "n9"] }, { something: "else" },
  ]) r.take(row);
  assert.equal(b.title, "Was there a leak?");
  assert.deepEqual(b.facts.map((f) => [f.quote, f.check]), [["Water by bay 4", "found"], ["No leak was seen", "missing"]]);
  assert.deepEqual(b.links.map((l) => [l.kind, l.text]), [["clash", "Was there a leak?"]]);
  assert.deepEqual(b.questions[0].facts, [b.facts[0].id]);
});
test("a second run's names never touch the first run's facts", () => {
  const texts = { d1: "Alpha beta gamma." }, b = withDocs(texts);
  new Reader(b, texts).take({ fact: "n1", doc: "d1", quote: "Alpha" });
  const again = new Reader(b, texts, [b.facts[0].id]);
  again.take({ fact: "n1", doc: "d1", quote: "gamma" });
  again.take({ clash: ["n1", b.facts[0].id], ask: "Which?" });
  assert.equal(b.facts.length, 2);
  assert.equal(b.links.length, 1);
  again.take({ fact: "n2", doc: "d1", quote: "alpha" });
  assert.equal(b.facts.length, 2, "the same words are the card already there");
});
test("files an agent finds in a folder become documents, and unread ones say why", () => {
  const b = emptyBoard("x"), r = new Reader(b, {});
  b.folder = true;
  r.take({ doc: "sub/Lease.pdf", date: "2026-02-01" });
  r.take({ fact: "n1", doc: "Lease.pdf", quote: "7 days", around: "within 7 days of notice" });
  r.take({ unread: "Plan.docx", why: "binary file" });
  r.take({ unread: "Old.xyz", why: "binary file" });
  assert.deepEqual(b.docs.map((d) => [d.name, d.date, d.problem]), [["Lease.pdf", "2026-02-01", undefined], ["Plan.docx", undefined, "Your agent can't open this kind of file, but this app can: drop it on the board."], ["Old.xyz", undefined, "binary file"]]);
  assert.equal(b.facts[0].check, "unchecked");
});
test("a board holds only so many facts", () => {
  const texts = { d1: "x" }, b = withDocs(texts), r = new Reader(b, texts);
  for (let i = 0; i < MAX_FACTS + 20; i++) r.take({ fact: `n${i}`, doc: "d1", quote: `fact ${i}` });
  assert.equal(b.facts.length, MAX_FACTS);
});
test("a string is tied once, and a plain one can turn out to be a disagreement", () => {
  const b = sampleBoard(), n = b.links.length;
  assert.equal(connect(b, "f1", "f3", "link", ""), undefined);
  assert.equal(connect(b, "f3", "f1", "clash", "Late?").kind, "clash");
  assert.equal(b.links.length, n);
  removeFact(b, "f1");
  assert.ok(!b.links.some((l) => l.a === "f1" || l.b === "f1"));
  assert.ok(!b.questions.some((q) => q.facts.includes("f1")));
});
test("the sample's quotes are all in its documents", () => {
  assert.ok(sampleBoard().facts.every((f) => f.check === "found"));
  assert.equal(Object.keys(sampleTexts()).length, 7);
});
test("the report and the agent both hear what the person decided", () => {
  const b = sampleBoard();
  b.links.find((l) => l.id === "l8").trust = "f6";
  b.links.find((l) => l.id === "l6").trust = "both";
  assert.deepEqual([...distrusted(b)], ["f7"]);
  const r = report(b);
  assert.match(r, /STILL TO SETTLE\n- Was there a leak before the flood\?/);
  assert.match(r, /Trusted: "Total delivered to the storeroom: \$48,200" \(Supplier invoices\)\. Not trusted: "Value of stock lost/);
  assert.match(r, /Both can be true/);
  assert.match(describe(b), /"person":"does not trust this one"/);
});

const overlaps = (b, h) => b.facts.flatMap((f, i) => b.facts.slice(i + 1).filter((g) => Math.abs(f.x - g.x) < CARD_W && f.y < g.y + h(g.id) && g.y < f.y + h(f.id)));
for (const [name, how] of [["time", byTime], ["document", byDocument]]) test(`tidying by ${name} never leaves one card on another`, () => {
  for (const n of [1, 2, 9, 40, 120]) for (const dated of [0, 0.5, 1]) {
    const b = emptyBoard("x"), h = (id) => 90 + (Number(id.slice(1)) % 5) * 22;
    b.docs = [1, 2, 3, 4, 5].map((i) => ({ id: `d${i}`, name: `${i}` }));
    for (let i = 0; i < n; i++) b.facts.push({ id: `f${i}`, quote: "x", doc: `d${1 + (i % 5)}`, check: "found", x: 0, y: 0, ...(i / n < dated ? { date: `2026-0${1 + (i % 9)}-1${i % 7}` } : {}) });
    for (let i = 3; i < n; i += 2) b.links.push({ id: `l${i}`, a: `f${i}`, b: `f${(i * 7) % n}`, kind: i % 3 ? "link" : "clash", text: "" });
    how(b, h);
    assert.equal(overlaps(b, h).length, 0, `${n} cards, ${dated} dated`);
    assert.equal(Math.min(...b.facts.map((f) => f.x)), 0);
  }
});
test("by time, an older fact hangs to the left of a newer one", () => {
  const b = sampleBoard();
  byTime(b, () => 110);
  const x = (id) => b.facts.find((f) => f.id === id).x;
  assert.ok(x("f1") < x("f4") && x("f4") < x("f7"));
});
test("a new card finds a place of its own", () => {
  const b = sampleBoard(), h = () => 110;
  b.facts.push({ id: "n", quote: "new", check: "unchecked", x: 0, y: 0 });
  Object.assign(b.facts.at(-1), freeSpot(b, h, "n", b.facts[0].x, b.facts[0].y));
  assert.equal(overlaps(b, h).length, 0);
});
