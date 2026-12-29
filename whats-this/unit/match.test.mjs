import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
const { pageOf, readKind, renew, learn } = await load("guide.ts");
const { address, filled, look, machineMade, madeAt, words } = await load("match.ts");
const { Objects } = await load("agent.ts");

const kinds = [];
new Objects((o) => { const k = readKind(o); if (k) kinds.push(k); }).push(fs.readFileSync(new URL("../dev/answers/learn.jsonl", import.meta.url), "utf8"));
const shop = { folder: "/code/shop", name: "shop", at: 0, kinds, left: 1 };
const log = fs.readFileSync(new URL("../dev/log.txt", import.meta.url), "utf8");
const A = "01a2bcf5-7808-7e21-b0c4-2f5d83916ae8", B = "01a21d50-4c38-7c55-9a3f-6d2e81b0c4f7";
const said = (text) => look(text, [shop]).finds.map((f) => [f.value, f.sure ? f.could[0].kind.name : f.could.map((c) => c.kind.name)]);

test("what the agent said is checked: a pattern that can't be used is left out", () => {
  assert.equal(kinds.length, 12);
  assert.equal(kinds.some((k) => k.name === "Nonsense"), false);
  assert.equal(readKind({ name: "x", means: "y", shapes: ["(a+)+"] }), undefined);
  assert.equal(readKind({ name: "x", means: "y", shapes: ["ab_\\d{3}"], path: "/etc/passwd", line: 3 }).path, undefined);
  assert.equal(readKind({ name: "x", means: "y", shapes: ["ab_\\d{3}"], path: "../x" }).path, undefined);
  assert.equal(readKind({ name: "x", means: "y", shapes: ["ab_\\d{3}"], example: "zz" }).example, undefined);
  assert.equal(readKind({ name: "Key", means: "y", shapes: ["ab_\\d{3}"], example: "ab_123", secret: true }).example, undefined, "no example of a secret");
});
test("names every value in a log", () => {
  const got = look(log, [shop]);
  assert.deepEqual(got.finds.map((f) => (f.sure ? f.could[0].kind.name : "?")), ["Request", "Order", "Customer", "PAY_042", "Stripe payment", "Request", "?"]);
  assert.deepEqual(got.unknown.map((u) => u.value), ["PJ-Q7XA-0231"]);
});
test("ids that look the same are told apart by the words next to them", () => {
  assert.deepEqual(said(A), [[A, ["Customer", "Basket", "Shipment"]]]);
  for (const [text, name] of [
    [`{"shipmentId":"${A}"}`, "Shipment"], [`shipment_id=${A}`, "Shipment"], [`GET /customers/${A}/edit`, "Customer"], [`basket: ${A}`, "Basket"],
    [`"shipment": {\n    "id": "${A}",`, "Shipment"], [`-- customers\nid: ${A}`, "Customer"], [`shipments.id = '${A}'`, "Shipment"], [`Shipment ID\n${A}`, "Shipment"],
  ]) assert.deepEqual(said(text), [[A, name]], text);
  assert.deepEqual(said(`from basket ${A} to customer ${B}`), [[A, "Basket"], [B, "Customer"]]);
});
test("the head of a column names what is under it", () => {
  const table = `shop=# select id, customer_id from shipments;\n                  id                  |             customer_id\n--------------------------------------+--------------------------------------\n ${A} | ${B}\n(1 row)`;
  assert.deepEqual(said(table), [[A, "Shipment"], [B, "Customer"]]);
  const mysql = `| basket_id | customer_id |\n+---+---+\n| ${A} | ${B} |`;
  assert.deepEqual(said(mysql), [[A, "Basket"], [B, "Customer"]]);
});
test("a plain number is an id only when something says so", () => {
  assert.deepEqual(said("104882"), [["104882", ["Order number"]]]);
  assert.deepEqual(said("order number 104882"), [["104882", "Order number"]]);
  assert.deepEqual(said("took 104882 ms at 2026-12-28 14:02:11, port 54321"), []);
});
test("an everyday word is a code only next to its field", () => {
  assert.deepEqual(said("we held the meeting"), []);
  assert.deepEqual(said('"status": "held"'), [["held", "held"]]);
});
test("a value inside a longer one is not named", () => {
  assert.deepEqual(said("xPAY_042 PAY_0421 PAY_042-b"), []);
});
test("finds what looks machine made, and leaves words, dates and versions", () => {
  for (const v of ["PJ-Q7XA-0231", "a20fa6ec45fe42df838b210274009863", "E1042", "ERR_BAD_CARD", "in_1RvTG2KQ4tWcMbR1W4fHs8xJ", "459711814995"]) assert.equal(machineMade(v), true, v);
  for (const v of ["2026-12-28", "customer_id", "lantern-books-2", "Processing", "eu-west-1", "2026-12-28T14"]) assert.equal(machineMade(v), false, v);
});
test("reads the time out of a UUID version 7 and a ULID, and out of nothing else", () => {
  const now = Date.UTC(2026, 11, 29);
  assert.equal(new Date(madeAt(A, now)).toISOString().slice(0, 19), "2026-12-28T14:02:13");
  assert.equal(new Date(madeAt(log.match(/ord_\w+/)[0], now)).toISOString().slice(0, 19), "2026-12-28T14:02:11");
  assert.equal(madeAt("0d6fb900-8025-45d9-b52b-ad6da830816b", now), undefined);
  assert.equal(madeAt("cus_9s6XKzkNRiz8i3", now), undefined);
});
test("only a safe value goes into a query, and an address is made whole", () => {
  assert.equal(filled("WHERE id = '{id}'", "ord_1"), "WHERE id = 'ord_1'");
  assert.equal(filled("WHERE id = '{id}'", "x' OR 1=1"), "WHERE id = '{id}'");
  assert.equal(address("https://a.shop/o/{id}", "a/b?c"), "https://a.shop/o/a%2Fb%3Fc");
  for (const bad of ["http://a.shop/{id}", "https://a.shop/", "https://{id}.shop/x", "https://u:p@a.shop/{id}", "javascript:{id}", "https://app.example.com/{id}", "https://localhost/{id}"]) assert.equal(pageOf(bad), undefined, bad);
});
test("words are the same however a field is written", () => {
  for (const v of ["customerOrderId", "customer_order_id", "Customer order ID", "customer.order-id"]) assert.deepEqual(words(v), ["customer", "order", "id"], v);
});
test("reading a project again keeps what was learned by asking", () => {
  const extra = { ...readKind({ name: "Print job", means: "A label.", shapes: ["PJ-[A-Z0-9]{4}-\\d{4}"] }), asked: 5 };
  const now = learn(kinds, extra);
  assert.equal(now.length, 13);
  assert.equal(renew({ ...shop, kinds: now }, kinds).length, 13);
  assert.equal(learn(now, extra).length, 13);
  assert.equal(renew({ ...shop, kinds: now }, [readKind({ name: "print job", means: "Now in the guide.", shapes: ["PJ-[A-Z0-9]{4}-\\d{4}"] })]).length, 1);
});
test("a long paste is quick", () => {
  const t = performance.now(), got = look(log.repeat(60), [shop]);
  assert.equal(got.cut, true);
  assert.ok(performance.now() - t < 400, String(performance.now() - t));
});
