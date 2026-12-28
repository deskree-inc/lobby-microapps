import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../dev/ts.mjs";

const { moneyIn, parseNumber, typed, show, currenciesIn } = await load("money.ts");
const { settle, totals } = await load("lines.ts");
const { datesIn, orderIn, addDays, daysBetween } = await load("dates.ts");
const { find } = await load("find.ts");
const read = (s) => moneyIn(s).filter((m) => m.exact).map((m) => [m.value / 1000, m.cur]);

test("reads an amount the way each country prints it", () => {
  for (const [s, value, cur] of [
    ["Total due | €1,200.00", 1200, "EUR"], ["1.234,50 €", 1234.5, "EUR"], ["CHF 1'234.50", 1234.5, "CHF"], ["1 234,50 zł", 1234.5, "PLN"], ["2\u00a0100 €", 2100, "EUR"], ["$ 950", 950, "$"],
    ["US$1,200.00", 1200, "USD"], ["$1,200.00 USD", 1200, "USD"], ["USD 1,200.00", 1200, "USD"], ["12,34,567.00 INR", 1234567, "INR"], ["1.200,-- €", 1200, "EUR"], ["A$300", 300, "AUD"], ["R$ 1.500,00", 1500, "BRL"],
    ["kr 1 200,50", 1200.5, "kr"], ["¥120,000", 120000, "¥"], ["-€200.00", -200, "EUR"], ["(€200.00)", -200, "EUR"], ["Rs. 500", 500, "Rs"], ["Total: 1,200.00 EUR.", 1200, "EUR"], ["REF12 €5.00", 5, "EUR"],
  ]) assert.deepEqual(read(s), [[value, cur]], s);
});
test("what isn't an amount is not read as one", () => {
  for (const s of ["VAT 20%", "03/11/2026", "Invoice 104", "INV-2026-104", "Invoice #104", "Tel 555 0100 200", "10.12.2026", "3 November 2026", "Total €"]) assert.deepEqual(read(s), [], s);
  assert.deepEqual(read("VAT 20% £40.00"), [[40, "GBP"]]);
  assert.deepEqual(read("2 x 50.00 = 100.00"), [[50, ""], [100, ""]]);
});
test("a number that could be read two ways keeps both, and one typed that way is asked again", () => {
  assert.deepEqual(parseNumber("85.500", "KWD"), { value: 85500, other: 85500000 });
  assert.deepEqual(parseNumber("1.250", "EUR"), { value: 1250000, other: 1250 });
  assert.deepEqual(parseNumber("1.250,00", "EUR"), { value: 1250000 });
  assert.deepEqual([typed("12.345", "KWD"), typed("12.345", "EUR"), typed("1,250", "KWD"), typed("1250", "EUR"), typed("1.250,50", "EUR"), typed("0", "EUR"), typed("-5.00", "EUR")], [12345, undefined, undefined, 1250000, 1250500, undefined, undefined]);
  for (const s of ["1,23,4", "1.2.3", "1,2345", "12.34.56", ""]) assert.equal(parseNumber(s), undefined, s);
  assert.equal(parseNumber("0.10").value + parseNumber("0.20").value, parseNumber("0.30").value);
});
test("a $ stays a $ until a code on the same invoice says which", () => {
  const dollars = (text) => settle("$", 950000, `Total | $950.00\n${text}`);
  for (const [text, cur] of [["", "$"], ["All amounts in CAD.", "CAD"], ["Currency: CAD", "CAD"], ["Amount (AUD)", "AUD"], ["Please pay CAD 950.00", "CAD"], ["Currency: EUR", "$"], ["All prices in USD\nCurrency: CAD", "$"],
    ["Drawings in CAD | $950.00", "$"], ["3 CAD files | $950.00", "$"], ["GST included, CAD 60.00", "$"], ["about MXN 17,000.00", "$"], ["about CAD 1,300.00", "$"]]) assert.equal(dollars(text), cur, text);
  const none = (text) => settle("", 950000, `${text}\nTotal | 950.00`);
  for (const [text, cur] of [["Rate EUR 80.00", ""], ["Studio hire, Room R 12", ""], ["Wire fees of US$25.00 are yours", ""], ["Paid by card: €950.00", "EUR"], ["All amounts in GBP", "GBP"], ["All prices in euros", "EUR"], ["Amounts are in Canadian dollars", "CAD"]]) assert.equal(none(text), cur, text);
  assert.deepEqual(currenciesIn("TOTAL ALL TOP PRICE 100.00"), []);
});
test("finds the totals an invoice prints, and not the parts of them", () => {
  const t = totals("Subtotal | €1,000.00\nVAT 20% | €200.00\nTotal excl. VAT | €1,000.00\nTotal | €1,200.00\nDeposit received | €200.00\nBalance due | €1,000.00\nTotal hours | 12.50\nPayment due by 14 Dec 2026");
  assert.deepEqual(t.map((x) => [x.value / 1000, x.kind]), [[1200, "plain"], [1000, "left"]]);
  assert.deepEqual(totals("Total due\n€80.00").map((x) => x.line), ["Total due €80.00"]);
  assert.deepEqual(totals("Zwischensumme | 2.000,00 €\nMwSt. 19 % | 380,00 €\nGesamtbetrag | 2.380,00 €").map((x) => x.value), [2380000]);
  assert.deepEqual(totals("Total HT | 1 000,00 € | Total TTC | 1 200,00 €").map((x) => [x.value, x.kind]), [[1200000, "with"]]);
  assert.deepEqual(totals("Subtotal | VAT | Total\n€1,000.00 | €200.00 | €1,200.00").map((x) => x.value), [1200000]);
});
test("shows an amount with its own currency", () => {
  assert.equal(show(1200000, "EUR", "en-GB"), "€1,200.00");
  assert.equal(show(1200000, "$", "en-GB"), "$1,200.00");
  assert.match(show(1200000, "EUR", "de-DE"), /^1\.200,00\s€$/);
  assert.equal(show(1250500, "KWD", "en-GB").replace(/\s/, " "), "KWD 1,250.500");
  // To an American US dollars are $ as well, so they are told apart from a bare $.
  assert.equal(show(1200000, "USD", "en-US").replace(/\s/, " "), "USD 1,200.00");
  assert.equal(show(1200000, "EUR", "en-US"), "€1,200.00");
  assert.equal(show(5000, "EUR", "not a language!"), show(5000, "EUR"));
});

test("reads dates in several languages, and only real ones", () => {
  for (const s of ["3 November 2026", "Nov 3, 2026", "November 3rd, 2026", "2026-11-03", "3 de noviembre de 2026", "3. November 2026", "3 novembre 2026", "03-Nov-26", "2026年11月3日", "3.11.2026"]) assert.equal(datesIn(s)[0]?.iso, "2026-11-03", s);
  for (const s of ["31/02/2026", "1.200,00", "555-01-2026", "Total 3"]) assert.deepEqual(datesIn(s), [], s);
});
test("a date with two readings keeps both", () => {
  const [d] = datesIn("03/04/2026");
  assert.deepEqual([d.iso, d.dmy, d.mdy], [undefined, "2026-04-03", "2026-03-04"]);
  assert.equal(datesIn("13/04/2026")[0].iso, "2026-04-13");
  assert.equal(orderIn("03/04/2026 and 13/04/2026"), "dmy");
  assert.equal(orderIn("04/13/2026"), "mdy");
  assert.equal(orderIn("04/13/2026 13/04/2026"), "both");
  assert.equal(orderIn("03/04/2026"), undefined);
});
test("counts days over a clock change and a leap day", () => {
  assert.equal(daysBetween("2026-10-24", "2026-10-26"), 2);
  assert.equal(addDays("2028-02-28", 2), "2028-03-01");
});
test("a line is found whatever its gaps, and a number only whole", () => {
  assert.deepEqual(find("a\nTotal  |  due\n€1,200.00 b", "total due €1,200.00"), { from: 2, to: 25 });
  assert.equal(find("Total 1,200.00", "200.00"), undefined);
  assert.equal(find("Total 200.00.50", "200.00"), undefined);
  assert.equal(find("Marrowby Ltd", "Marrow"), undefined);
  assert.ok(find("Total 200.00.", "200.00"));
});
