// The rules: when a question comes back, what waits today, and whether a quote is in the notes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const S = await load("sets.ts"), W = await load("write.ts");
const TODAY = "2026-12-26";
const made = (over = {}) => ({ ...S.question({ q: `Q${Math.random()}?`, right: "a", wrong: ["b", "c", "d"] }), ...over });
const set = (id, qs) => ({ id, name: id, color: 0, made: 1, files: [], doubts: [], qs });

test("days follow the person's own calendar, across a month, a year and a clock change", () => {
  assert.equal(S.dayOf(new Date(2026, 11, 26, 23, 59)), TODAY);
  assert.equal(S.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(S.addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(S.addDays("2026-03-28", 2), "2026-03-30");
});

test("a right answer on its day waits longer each time, and stops at two months", () => {
  let q = S.graded(made(), "right", TODAY), day = TODAY;
  const gaps = [];
  for (let i = 0; i < 6; i++) { gaps.push((Date.parse(q.due) - Date.parse(day)) / 86400000); day = q.due; q = S.graded(q, "right", day); }
  assert.deepEqual(gaps, [3, 7, 14, 30, 60, 60]);
});

test("a miss starts again tomorrow, whenever it happens", () => {
  for (const due of [TODAY, "2027-02-01", "2026-11-01"]) {
    const q = S.graded(made({ step: 4, due, misses: 1 }), "wrong", TODAY);
    assert.deepEqual([q.step, q.due, q.misses], [0, "2026-12-27", 2]);
  }
});

test("a guess comes back tomorrow but is not a miss", () => {
  const q = S.graded(made({ step: 2, due: TODAY, misses: 0 }), "guess", TODAY);
  assert.deepEqual([q.step, q.due, q.misses], [0, "2026-12-27", 0]);
});

test("answering ahead of its day moves a question no further", () => {
  const q = made({ step: 2, due: "2026-12-30" });
  for (const how of ["right", "guess"]) { const a = S.graded(q, how, TODAY); assert.deepEqual([a.step, a.due, a.seen], [2, "2026-12-30", 1]); }
});

test("today holds everything due, then new ones from each set in turn, up to the day's allowance", () => {
  const a = set("a", [made({ id: "late", step: 1, due: "2026-12-20" }), made({ id: "now", step: 1, due: TODAY }), made({ id: "later", step: 1, due: "2026-12-27" }), ...Array.from({ length: 12 }, (_, i) => made({ id: `a${i}` }))]);
  const b = set("b", [made({ id: "b0" })]);
  const ids = (day) => S.waiting([a, b], TODAY, day).map((c) => c.q.id);
  assert.deepEqual(ids(undefined).slice(0, 5), ["late", "now", "a0", "b0", "a1"]);
  assert.equal(ids(undefined).length, 2 + S.NEW_PER_DAY);
  assert.equal(ids({ date: TODAY, fresh: 8 }).length, 4);
  assert.equal(ids({ date: TODAY, fresh: 30 }).length, 2);
  assert.equal(ids({ date: "2026-12-25", fresh: 30 }).length, 12);
});

test("a question needs one right answer and three others that differ", () => {
  assert.equal(S.question({ q: "Q?", right: "a", wrong: ["b", "c"] }), undefined);
  assert.equal(S.question({ q: "Q?", right: "a", wrong: ["b", "a", "c"] }), undefined);
  assert.equal(S.question({ q: "Q?", right: "Yes", wrong: ["b", "yes", "c"] }), undefined);
  assert.equal(S.question({ q: "", right: "a", wrong: ["b", "c", "d"] }), undefined);
  assert.equal(S.question({ q: "Q?", right: 4, wrong: "bcd" }), undefined);
  assert.equal(S.question({ q: " Q\n? ", right: "a", wrong: ["b", "c", "d", "e"] }).wrong.length, 3);
});

const DOCS = [
  { name: "Bio/Cells.md", text: "# Cells\n\n- The **Krebs cycle** happens in the matrix. It releases CO₂.\n- If x = -1 the rate falls.\n" },
  { name: "Law.pdf", text: "[page 1]\nIntro to the course.\n\n[page 2]\nAn offer lapses after a reason-\nable time. “Goods on a shelf” are a well-\nknown example (Fisher v Bell, 1961)." },
];
test("a quote is found whatever its case, line breaks, marks and quotation marks, and given back as the notes have it", () => {
  const krebs = S.findQuote(DOCS, "the krebs cycle happens in the matrix");
  assert.equal(krebs.quote, "The Krebs cycle happens in the matrix.");
  assert.equal(krebs.from, "Bio/Cells.md");
  const offer = S.findQuote(DOCS, "An offer lapses after a reasonable time.");
  assert.equal(offer.quote, "An offer lapses after a reasonable time.");
  assert.equal(offer.from, "Law.pdf, page 2");
  assert.equal(S.findQuote(DOCS, "a reason-\nable time")?.quote, "a reasonable time.");
  assert.equal(S.findQuote(DOCS, '"Goods on a shelf" are a well-known example (Fisher v Bell, 1961')?.quote.endsWith("1961)."), true);
});
test("a quote with a word, a number or a sign changed is not found", () => {
  for (const q of ["The Krebs cycle happens in the membrane", "Fisher v Bell, 1962", "If x = 1 the rate falls", "matrix", ""]) assert.equal(S.findQuote(DOCS, q), undefined, q);
});
test("a quote is found in notes that hold accents, Korean or Japanese as separate signs", () => {
  for (const t of ["L’été, la fièvre jaune gagne tout le Québec.", "세포는 생명의 기본 단위이다.", "デンプンはグルコースからできている。", "Tiếng Việt có sáu thanh điệu."]) {
    assert.ok(S.findQuote([{ name: "n", text: `x\n${t.normalize("NFD")}\ny` }], t.normalize("NFC")), t);
    assert.ok(S.findQuote([{ name: "n", text: `x\n${t.normalize("NFC")}\ny` }], t.normalize("NFD")), t);
  }
});
test("a quote is found across a word cut at a line's end, a link, and in scripts with no spaces", () => {
  const one = (text, q) => S.findQuote([{ name: "n", text }], q)?.quote;
  assert.equal(one("After the Franco-\nPrussian War came the Third Republic.", "the Franco-Prussian War came"), "the Franco-Prussian War came");
  assert.equal(one("See [the Calvin cycle](https://example.org/a_b) for how sugar is made.", "the Calvin cycle for how sugar is made"), "the Calvin cycle for how sugar is made.");
  assert.equal(one("光合作用在叶绿体中进行。线粒体产生能量。", "线粒体产生能量"), "线粒体产生能量");
  assert.ok(one("- Water boils at 100 °C\n- Ice melts at 0 °C", "Water boils at 100 °C\nIce melts at 0 °C"));
});
test("a quote that starts or stops inside a word or a number is not found", () => {
  const no = (text, q) => assert.equal(S.findQuote([{ name: "n", text }], q), undefined, q);
  no("The enzyme is inactive below pH 5.", "active below pH 5");
  no("Give 15 mg per day at most.", "5 mg per day at most");
  no("Give 1.5 mg per day at most.", "Give 15 mg per day");
  no("Give 1.5 mg per day at most.", "5 mg per day at most");
  no("So x ∈ A ∪ B holds here.", "So x ∈ A ∩ B holds here");
  no("It is non-toxic to humans at this dose.", "toxic to humans at this dose");
  no("Keep it at −5 °C for a week.", "5 °C for a week");
  no("The rate constant is 10⁻³ per second.", "The rate constant is 10");
  no("Then y = - x for all of them.", "Then y = x for all of them");
  no("Take the sum a + b of both.", "Take the sum a - b of both");
});
test("a faithful quote is found beside footnotes, signs typed another way, dashes and Korean endings", () => {
  for (const [text, q] of [
    ["The Krebs cycle happens in the matrix¹ and gives CO₂.", "The Krebs cycle happens in the matrix"],
    ["The Krebs cycle happens in the matrix2. It gives CO₂.", "The Krebs cycle happens in the matrix"],
    ["Bayes: P(A∣B) = P(B∣A) P(A) / P(B)", "P(A|B) = P(B|A) P(A) / P(B)"],
    ["A cell is ∼10 µm wide on average.", "A cell is ~10 µm wide on average"],
    ["Work is W = F ⋅ d for a constant force.", "Work is W = F · d for a constant force"],
    ["Area is a ∗ b for a rectangle.", "Area is a * b for a rectangle"],
    ["∙ Water boils at 100 °C\n∙ Ice melts at 0 °C", "Water boils at 100 °C\nIce melts at 0 °C"],
    ["세포는 생명의 기본 단위이다.", "세포는 생명의 기본 단위"],
    ["Genes hold the infor-\nmation for proteins.", "Genes hold the infor- mation for proteins"],
    ["This B12-\ndependent enzyme needs help.", "This B12-dependent enzyme needs help"],
    ["It took a 20-\nyear study to show it.", "It took a 20-year study to show it"],
    ["The Michaelis–Menten equation gives the rate.", "The Michaelis-Menten equation gives the rate"],
    ["The sulfate ion is SO₄²⁻ in water.", "The sulfate ion is SO42- in water"],
    ["Chloride (Cl⁻) leaves the cell first.", "Chloride (Cl-) leaves the cell first"],
    ["Use E = a\n+ b for the energy.", "Use E = a + b for the energy"],
    ["Memory fades — unless you recall it often.", "Memory fades - unless you recall it often"],
    ["Pre- and post-war Europe were very different.", "Pre- and post-war Europe were very different"],
    ["Stages of mitosis:\n- Prophase: chromosomes condense", "Stages of mitosis: - Prophase: chromosomes condense"],
    ["- Osmosis moves water.\n- Diffusion moves solutes.", "- Osmosis moves water. - Diffusion moves solutes."],
    ["– Osmosis moves water.\n– Diffusion moves solutes.", "Osmosis moves water. – Diffusion moves solutes."],
    ["> Osmosis moves water.\n> Diffusion moves solutes.", "Osmosis moves water. > Diffusion moves solutes."],
    ["The well-known example is Fisher v Bell.", "known example is Fisher v Bell"],
    ["COVID-\n19 spread in early 2020.", "COVID-19 spread in early 2020"],
  ]) assert.ok(S.findQuote([{ name: "n", text }], q), q);
});
test("signs that shape a line are left out, and ones that mean something stay", () => {
  const one = (text, q) => { const f = S.findQuote([{ name: "n", text }], q); return `${f.around[0]}[${f.quote}]${f.around[1]}`; };
  assert.equal(one("The best pH is > 7 here.", "The best pH is"), "[The best pH is] > 7 here.");
  assert.equal(one("> The __Krebs cycle__ runs\n> in the matrix.", "The Krebs cycle runs in the matrix"), "[The Krebs cycle runs in the matrix.]");
  assert.equal(one("It rains. The Krebs cycle runs here.", "Krebs cycle runs"), "It rains. The [Krebs cycle runs] here.");
});
test("a long file, or one full of broken links, is still searched quickly", () => {
  const at = Date.now();
  for (const text of ["](:".repeat(66000), "a-\n".repeat(66000), "- ".repeat(100000), `[x](${"a".repeat(199000)}`]) S.findQuote([{ name: "n", text }], "nothing like this is in there");
  assert.ok(Date.now() - at < 3000);
});
test("code in a quote is shown as it is", () => {
  const one = (text, q) => S.findQuote([{ name: "n", text }], q)?.quote;
  assert.equal(one("In Python 2**10 is 1024.", "In Python 2**10 is 1024"), "In Python 2**10 is 1024.");
  assert.equal(one("A class runs __init__ when it is made.", "A class runs __init__ when it is made"), "A class runs __init__ when it is made.");
});
test("what stands around a quote is kept, back to the start of its sentence", () => {
  const text = `${"Filler words here. ".repeat(20)}Before it. The heart of the matter is this, and then more. ${"After words there. ".repeat(20)}`;
  const f = S.findQuote([{ name: "n", text }], "heart of the matter is this");
  assert.equal(f.around[0], "The ");
  assert.equal(`${f.around[0]}${f.quote}${f.around[1]}`.startsWith("The heart of the matter is this,"), true);
  assert.equal(f.around[1].length < 170, true);
});

test("objects are found in pieces, over several lines, among other words", () => {
  const got = [], o = new W.Objects((x) => got.push(x));
  for (const c of 'Here:\n```json\n[{"q":"a } \\" {","n":{"m":1}},\n{\n "q": "two"\n}]\n``` {broken}{"q":"three"}') o.push(c);
  assert.deepEqual(got, [{ q: 'a } " {', n: { m: 1 } }, { q: "two" }, { q: "three" }]);
});
test("a line that is not valid is counted, and takes none of the next with it", () => {
  const got = [], o = new W.Objects((x) => got.push(x.q));
  o.push('{"q":"one"}\n{"q":"what does "x mean?"}\n{"q":"two"}\n{"q":"a "b" c"}\n{"q":"three"}');
  assert.deepEqual([got, o.lost], [["one", "two", "three"], 2]);
});
test("a line with a brace too many or too few takes none of the next with it", () => {
  const got = [], o = new W.Objects((x) => got.push(x.q));
  o.push('{"q":"what does "{" open?","n":1}\n{"q":"one"}\n{"q":"cut", "n":{"m":1}\n  {"q":"two","n":{\n"m":1}}\n{"q":"three"}\n{"q":"half');
  o.end();
  assert.deepEqual([got, o.lost], [["one", "two", "three"], 3]);
});
test("questions that differ by one sign, and answers by letter case, are different", () => {
  const c = new W.Checker(DOCS, []), base = { right: "CO", wrong: ["Co", "C", "O"], why: "", file: "n1", quote: "The Krebs cycle happens in the matrix" };
  for (const q of ["7 + 3?", "7 - 3?", "Is x > 0?", "Is x < 0?", "What is C?", "What is C++?"]) assert.ok(c.take({ ...base, q })?.q, q);
});
test("practising early only holds questions asked before", () => {
  assert.deepEqual(S.weakest(set("a", [made({ id: "new" }), made({ id: "old", step: 1, due: "2027-01-01", seen: 1 })])).map((c) => c.q.id), ["old"]);
});
test("half an object is dropped when a new message starts", () => {
  const got = [], o = new W.Objects((x) => got.push(x));
  o.push('{"q":"lost'); o.cut(); o.push('{"q":"kept"}');
  assert.deepEqual(got, [{ q: "kept" }]);
});

test("only questions whose line is in the notes are kept, once each", () => {
  const c = new W.Checker(DOCS, []), base = { right: "a", wrong: ["b", "c", "d"], why: "", file: "n1" };
  assert.ok(c.take({ ...base, q: "One?", quote: "The Krebs cycle happens in the matrix" }).q);
  assert.equal(c.take({ ...base, q: "one", quote: "The Krebs cycle happens in the matrix" }), undefined);
  assert.equal(c.take({ ...base, q: "Two?", quote: "The Krebs cycle happens on the moon" }), undefined);
  assert.equal(c.take({ ...base, q: "Three?" }), undefined);
  assert.equal(c.unproven, 2);
  assert.deepEqual(c.take({ doubt: "Not so.", quote: "It releases CO₂", file: "n1" }), { doubt: { why: "Not so.", quote: "It releases CO₂.", from: "Bio/Cells.md" } });
  assert.equal(c.take({ doubt: "Not so.", quote: "It releases oxygen" }), undefined);
});
