// The card: dealing, lines and the score.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const { SQUARES, FREE, deal, lines, score, sizeFor, lineName } = await load("squares.ts");
const { cleanCard, onCard, standings } = await load("race.ts");
const ALL = [...new Set(SQUARES.map((s) => s.source))];

test("every square has a short name that fits the widget, and ids are unique", () => {
  assert.equal(new Set(SQUARES.map((s) => s.id)).size, SQUARES.length);
  for (const s of SQUARES) assert.ok(s.short.length <= 12, s.short);
  assert.ok(SQUARES.length >= 24, "enough squares for a full card");
});

test("the same day and seed deal the same card; another day deals another", () => {
  const a = deal("2026-12-17", ALL), b = deal("2026-12-17", ALL), c = deal("2026-12-18", ALL);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.cells, c.cells);
  assert.notDeepEqual(a.cells, deal("2026-12-17", ALL, "crew").cells);
});

test("a card is as big as the squares available allow, with a free middle on odd sizes", () => {
  assert.equal(sizeFor(26), 5); assert.equal(sizeFor(16), 4); assert.equal(sizeFor(10), 3); assert.equal(sizeFor(7), 0);
  const full = deal("2026-12-17", ALL);
  assert.equal(full.size, 5);
  assert.equal(full.cells[12], FREE);
  assert.equal(new Set(full.cells).size, 25);
  const sessions = deal("2026-12-17", ["sessions"]);
  assert.equal(sessions.size, 3);
  assert.equal(sessions.cells[4], FREE);
  assert.ok(sessions.cells.every((c) => c === FREE || SQUARES.find((s) => s.id === c).source === "sessions"));
  assert.equal(deal("2026-12-17", ["pr-radar"]), undefined);
});

test("a card has rows, columns and two diagonals", () => {
  assert.equal(lines(5).length, 12);
  assert.deepEqual(lines(3)[6], [0, 4, 8]);
  assert.deepEqual(lines(3)[7], [2, 4, 6]);
  assert.equal(lineName(5, 1), "Row 2");
  assert.equal(lineName(5, 7), "Column 3");
  assert.equal(lineName(5, 11), "Diagonal");
});

test("the score counts squares, finds a bingo, and says which squares would finish the closest line", () => {
  const card = deal("2026-12-17", ALL);
  const none = score(card, new Set());
  assert.equal(none.ticked, 0);
  assert.equal(none.total, 24);
  assert.equal(none.toGo, 4, "a line through the free middle needs four");
  // The middle row, but one.
  const row = card.cells.slice(10, 15).filter((c) => c !== FREE);
  const almost = score(card, new Set(row.slice(0, 3)));
  assert.equal(almost.toGo, 1);
  assert.deepEqual(almost.wanted.map((i) => card.cells[i]), [row[3]]);
  const done = score(card, new Set(row));
  assert.deepEqual(done.bingos, [2]);
  assert.equal(done.blackout, false);
  assert.equal(score(card, new Set(card.cells)).blackout, true);
});

test("a card from the wire is checked, and squares not on it are dropped", () => {
  const card = deal("2026-12-17", ALL);
  assert.deepEqual(cleanCard(JSON.parse(JSON.stringify(card))), card);
  assert.equal(cleanCard({ ...card, cells: card.cells.slice(1) }), undefined);
  assert.equal(cleanCard({ ...card, cells: card.cells.map((c, i) => (i === 0 ? "made-up" : c)) }), undefined);
  assert.equal(cleanCard({ ...card, cells: card.cells.map((c, i) => (i === 1 ? card.cells[0] : c)) }), undefined, "no repeats");
  assert.equal(cleanCard({ ...card, size: 6 }), undefined);
  assert.deepEqual(onCard(card, [card.cells[0], card.cells[0], "made-up", FREE]), [card.cells[0]]);
});

test("standings put bingo first by time, then most squares", () => {
  const card = deal("2026-12-17", ALL);
  const ps = standings(card, [
    { participant: 0, name: "A", done: card.cells.slice(0, 3), bingoAt: null },
    { participant: 1, name: "B", done: card.cells.slice(0, 5), bingoAt: 200 },
    { participant: 2, name: "C", done: card.cells.slice(5, 10), bingoAt: 100 },
  ]);
  assert.deepEqual(ps.map((p) => p.name), ["C", "B", "A"]);
});
