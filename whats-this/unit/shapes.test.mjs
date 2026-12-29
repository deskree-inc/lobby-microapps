import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";
const { fits, readShape } = await load("shapes.ts");

test("reads the patterns agents write", () => {
  for (const [shape, yes, no] of [
    ["cus_[A-Za-z0-9]{14,24}", "cus_9s6XKzkNRiz8i3", "cus_short"],
    ["\\d{5,7}", "104882", "1048"],
    ["[A-Z0-9]{8}-\\d{4}", "K7QX2MZ9-0003", "K7QX2MZ9_0003"],
    ["cs_(test|live)_[A-Za-z0-9]{10,}", "cs_live_a1Vd7KpQ3xN", "cs_prod_a1Vd7KpQ3xN"],
    ["link.clicked", "link.clicked", "linkxclicked"],
    ["customer[.]subscription[.](created|updated)", "customer.subscription.updated", "customer.subscription.gone"],
    ["[A-Z0-9]{1,8}[|][A-Z0-9]{4}", "ACME|XNAS", "ACME XNAS"],
    ["gid://shop/[A-Za-z:]+/[0-9a-f-]{36}", "gid://shop/Sync/27f8d5a3-1c60-4be9-8f72-a49e03d6b51c", "gid://shop//x"],
    ["^ord_[a-z0-9]{4}$", "ord_a1b2", "xord_a1b2"],
    ["(tmp_)?[a-f]{4}", "abcd", "tmpabcd"],
    ["Invalid Configuration", "Invalid Configuration", "Invalid"],
  ]) {
    const s = readShape(shape);
    assert.ok(s, shape);
    assert.equal(fits(s, yes), true, `${shape} fits ${yes}`);
    assert.equal(fits(s, no), false, `${shape} does not fit ${no}`);
  }
});
test("a UUID is the same in capitals", () => {
  const s = readShape("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
  assert.equal(fits(s, "0D6FB900-8025-45D9-B52B-AD6DA830816B"), true);
});
test("refuses what it doesn't know, and what could take long to search with", () => {
  for (const bad of ["", ".*", "(a+)+$", "(?=x)y", "[^a]+", "a{2}", "ab*", "x|y", "[a-z", "[z-a]", "[a-z]{9,2}", "[a-z]{1,999}", "\\bfoo", "é+", "[a-z]+[a-z]+[a-z]+", "\\w+\\w+\\w+x", "((a|b)c)+", "a".repeat(400)])
    assert.equal(readShape(bad), undefined, bad);
});
test("the hardest pattern it takes is quick on the longest text", () => {
  const s = readShape("[a-z]+[a-z0-9]+_x");
  assert.ok(s);
  const t = performance.now();
  "a".repeat(20_000).match(new RegExp(`(?<![A-Za-z0-9_\\-])(?:${s.source})`, "g"));
  "a.".repeat(10_000).match(new RegExp(s.source, "g"));
  assert.ok(performance.now() - t < 500);
});
