import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
const { blot, likePassword, place, readAccount, renew, signinOf } = await load("accounts.ts");
const { rank, tokens } = await load("find.ts");
const { Objects } = await load("agent.ts");

const list = [];
new Objects((o) => { const a = readAccount(o); if (a) list.push(a); }).push(fs.readFileSync(new URL("../dev/answers/read.jsonl", import.meta.url), "utf8"));
const fits = (q, notes) => rank(q, list, notes).filter((f) => f.all).map((f) => f.account.name);

test("takes accounts someone can sign in with, and leaves patterns out", () => {
  assert.deepEqual(list.map((a) => a.name), ["Ines Owner", "Tomas Trial", "Wen Clerk", "Noor Late", "Eli Empty"]);
  assert.equal(readAccount({ login: "" }), undefined);
  assert.equal(readAccount({ login: "a@b.c", path: "/etc/x" }).path, undefined);
  assert.equal(signinOf("https://u:p@a.test/login"), undefined);
  assert.equal(signinOf("javascript:alert(1)"), undefined);
});
test("a password never gets in, whatever field it comes in", () => {
  assert.equal(JSON.stringify(list).includes("hunter2"), false);
  for (const [said, kept] of [
    ["password: hunter2", "password: •••"], ["the pw is 'Tr0ub4dor'", "the pw is •••"], ["password=abc123 in x.ts", "password=••• in x.ts"], ["postgres://app:s3cret@db/shop", "postgres://app:•••@db/shop"],
    ["password is set in seed.ts", "password is set in seed.ts"], ["password: SEED_PASSWORD in seed.ts", "password: SEED_PASSWORD in seed.ts"], ["passwordless", "passwordless"],
  ]) assert.equal(blot(said), kept);
  assert.equal(place('"letmein" in db/seed.ts, line 3'), "••• in db/seed.ts, line 3");
  assert.equal(place("SEED_PASSWORD in db/seed.ts, line 9"), "SEED_PASSWORD in db/seed.ts, line 9");
  assert.equal(place("Tr0ub4dor&3"), undefined);
  const a = readAccount({ login: "a@b.c", facts: ["password: hunter2"], about: "Use pwd=abc", secret: "x", pass: "hunter2" });
  assert.equal(/hunter2|abc/.test(JSON.stringify(a)), false);
});
test("tells a password from where one is kept", () => {
  for (const p of ["hunter2!", "Tr0ub4dor&3", "password", "Password123", "changeme", "abc123"]) assert.equal(likePassword(p), true, p);
  for (const p of ["The team vault, under Staging", "SEED_PASSWORD", "db/seed.ts", "seed.ts:14", "1Password vault", "https://vault.acme.dev/x", "", "Bitwarden"]) assert.equal(likePassword(p), false, p);
});
test("finds the account by what makes it different, however it is said", () => {
  assert.deepEqual(fits("expired trial"), ["Tomas Trial"]);
  assert.deepEqual(fits("someone whose trial has ended"), ["Tomas Trial"]);
  assert.deepEqual(fits("two shops"), ["Ines Owner"]);
  assert.deepEqual(fits("2fa"), ["Ines Owner"]);
  assert.deepEqual(fits("two-factor"), ["Ines Owner"]);
  assert.deepEqual(fits("failed payment"), ["Noor Late"]);
  assert.deepEqual(fits("a clerk"), ["Wen Clerk"]);
  assert.deepEqual(fits("1240 orders"), ["Ines Owner"]);
  assert.deepEqual(fits("no orders"), ["Tomas Trial"]);
  assert.deepEqual(fits("prices"), [], "a clerk who can't see prices is no answer to prices");
});
test("a number belongs to the word after it", () => {
  assert.deepEqual(fits("3 invoices"), ["Noor Late"]);
  assert.deepEqual(fits("3 shops"), []);
});
test("when none has everything, the closest comes first and says what it lacks", () => {
  const [first] = rank("expired trial with two shops", list);
  assert.equal(first.all, false);
  assert.equal(rank("expired trial with two shops", list).slice(0, 2).some((f) => f.account.name === "Tomas Trial"), true);
  assert.ok(first.lacks.length);
});
test("notes count, and nothing typed keeps the order", () => {
  assert.deepEqual(fits("friday demo", { [list[2].key]: "Used in the Friday demo" }), ["Wen Clerk"]);
  assert.deepEqual(rank("", list).map((f) => f.account.name), list.map((a) => a.name));
  assert.deepEqual(tokens("2 companies, no Orders"), ["2", "company", "0", "order"]);
});
test("reading again keeps what the person added, and counts what is new and gone", () => {
  const mine = { ...readAccount({ login: "me@staging.dev", where: "Staging" }), mine: true };
  const old = { folder: "/x", name: "x", at: 1, hidden: [], notes: {}, list: [mine, ...list] };
  const r = renew(old, [...list.slice(1), readAccount({ login: "new@lantern.test" })]);
  assert.deepEqual([r.list[0].login, r.fresh, r.gone, r.list.length], ["me@staging.dev", 1, 1, 6]);
  assert.equal(renew(undefined, list).fresh, 0);
});
