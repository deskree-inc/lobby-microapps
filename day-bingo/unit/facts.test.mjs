// What ticks a square: the session feed and the other microapps' answers. Time is local, so the clock is set at
// 15:30 local today; TZ=UTC in the npm script keeps the hours steady.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const F = await load("facts.ts");
const MIN = 60_000;
const at = (h, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime(); };
const NOW = at(15, 30);
const iso = (t) => new Date(t).toISOString();
const day = () => F.newDay(F.dayOf(NOW));
const rec = (key, status, lastEventAt, cwd = "/w/a") => ({ key, status, lastEventAt, cwd });

/** Plays a list of feeds, each [time, records], and gives back the last day and every id got. */
function play(feeds) {
  let d = day(), w = F.newWatch();
  const got = [];
  for (const [t, records] of feeds) {
    const r = F.fromSessions(d, w, records, t);
    d = r.day; w = r.watch; got.push(...r.fresh);
  }
  return { d, w, got };
}

test("answering a permission within a minute is a quick draw; after two minutes it is not", () => {
  const t0 = NOW - 10 * MIN;
  const fast = play([[t0, [rec("s", "running", t0 - MIN)]], [t0 + 1000, [rec("s", "waiting", t0 + 1000)]], [t0 + 40_000, [rec("s", "running", t0 + 40_000)]]]);
  assert.ok(fast.got.includes("quick-draw"));
  assert.match(fast.d.got["quick-draw"].note, /39 s/);
  const slow = play([[t0, [rec("s", "waiting", t0)]], [t0 + 3 * MIN, [rec("s", "running", t0 + 3 * MIN)]]]);
  assert.ok(!slow.got.includes("quick-draw"));
  assert.equal(slow.d.replies.length, 1);
});

test("a status first seen as running is not a reply: the wait was not watched", () => {
  const r = play([[NOW, [rec("s", "running", NOW - 30_000)]]]);
  assert.deepEqual(r.d.replies, []);
});

test("a next prompt within two minutes of a finished turn ticks next please, and the turn counts", () => {
  const t0 = NOW - 30 * MIN;
  const r = play([[t0, [rec("s", "running", t0)]], [t0 + 5 * MIN, [rec("s", "finished", t0 + 5 * MIN)]], [t0 + 6 * MIN, [rec("s", "running", t0 + 6 * MIN)]]]);
  assert.ok(r.got.includes("next-please"));
  assert.equal(r.d.turns.length, 1);
});

test("three quick replies in a row are a hot streak; a slow one in between breaks it", () => {
  const feeds = [];
  let t = NOW - 60 * MIN;
  for (const wait of [30_000, 60_000, 90_000]) {
    feeds.push([t, [rec("s", "waiting", t)]]);
    t += wait;
    feeds.push([t, [rec("s", "running", t)]]);
    t += MIN;
  }
  assert.ok(play(feeds).got.includes("hot-streak"));
  assert.equal(F.streak([{ at: 1, wait: 1000 }, { at: 2, wait: 5 * MIN }, { at: 3, wait: 1000 }, { at: 4, wait: 1000 }]), 2);
});

test("seeing the same change twice counts it once, as two frames would", () => {
  const t0 = NOW - 30 * MIN;
  const a = F.fromSessions(day(), F.newWatch(), [rec("s", "running", t0)], t0);
  const b = F.fromSessions(a.day, a.watch, [rec("s", "finished", t0 + MIN)], t0 + MIN);
  const again = F.fromSessions(b.day, a.watch, [rec("s", "finished", t0 + MIN)], t0 + MIN);
  assert.equal(again.day.turns.length, 1);
});

test("ten turns, running together, projects, hands free and an early start", () => {
  const feeds = [];
  for (let i = 0; i < 10; i++) {
    const t = NOW - (100 - i * 5) * MIN;
    feeds.push([t, [rec(`s${i}`, "running", t)]], [t + MIN, [rec(`s${i}`, "finished", t + MIN)]]);
  }
  assert.ok(play(feeds).got.includes("ten-turns"));
  const many = play([[NOW, [rec("a", "running", NOW, "/w/a"), rec("b", "running", NOW, "/w/b"), rec("c", "running", NOW, "/w/c"), rec("d", "running", NOW - 25 * MIN, "/w/a"), rec("e", "idle", at(8, 15), "/w/a")]]]);
  for (const id of ["full-house", "crowded", "globetrotter", "hands-free", "early-bird"]) assert.ok(many.got.includes(id), id);
  const named = F.fromSessions(day(), F.newWatch(), [rec("a", "running", NOW, "/w/shop/x"), rec("b", "running", NOW, "/w/shop/y")], NOW, () => "shop");
  assert.deepEqual(named.day.projects, ["shop"]);
});

test("a calm hour needs an hour of looks with agents running and none waiting; a gap starts it again", () => {
  const looks = (gap) => {
    const feeds = [];
    for (let m = 0; m <= 60; m += gap) feeds.push([NOW - 61 * MIN + m * MIN, [rec("a", "running", NOW - 61 * MIN)]]);
    return feeds;
  };
  assert.ok(play(looks(1)).got.includes("calm-hour"));
  assert.ok(!play(looks(10)).got.includes("calm-hour"), "looks 10 minutes apart were not watched");
  const broken = looks(1);
  broken[30][1] = [rec("a", "running", NOW - 61 * MIN), rec("b", "waiting", NOW - 31 * MIN)];
  assert.ok(!play(broken).got.includes("calm-hour"));
});

test("yesterday's events tick nothing", () => {
  const y = NOW - 24 * 60 * MIN;
  const r = play([[NOW, [rec("a", "idle", y)]]]);
  assert.deepEqual(r.got, []);
});

test("handoff notes: a note left, a blocker closed, three closed", () => {
  const notes = { notes: [
    { id: "1", kind: "blocker", written: iso(at(9)), closed: iso(at(11)) },
    { id: "2", kind: "note", written: iso(NOW - 48 * 60 * MIN), closed: iso(at(12)) },
    { id: "3", kind: "next", written: iso(NOW - 48 * 60 * MIN), closed: iso(at(13)) },
  ] };
  const r = F.fromNotes(day(), notes, NOW);
  assert.deepEqual(r.fresh.sort(), ["blocker-busted", "note-left", "tidy-up"]);
  assert.deepEqual(F.fromNotes(r.day, notes, NOW).day.closed, ["1", "2", "3"]);
});

test("ask-me desk: a fast answer, your call, and a clear desk", () => {
  const qs = { questions: [
    { status: "answered", asked: iso(at(10)), answered: iso(at(10, 4)) },
    { status: "answered", asked: iso(at(11)), answered: iso(at(12)), yourCall: true },
  ] };
  assert.deepEqual(F.fromQuestions(day(), qs, NOW).fresh.sort(), ["desk-clear", "fast-answer", "your-call"]);
  qs.questions.push({ status: "open", asked: iso(at(14)) });
  assert.ok(!F.fromQuestions(day(), qs, NOW).fresh.includes("desk-clear"));
});

test("PR radar: all green, a review done and a pull request gone, only from a newer good read", () => {
  const repos = [{ repo: "o/r", problem: null }];
  const first = { readAt: iso(at(10)), repos, prs: [
    { repo: "o/r", number: 1, yours: true, checks: "passing" },
    { repo: "o/r", number: 2, yours: true, checks: "pending" },
    { repo: "o/r", number: 3, yours: false, reviewRequestedFromYou: true },
  ] };
  const a = F.fromPrs(day(), F.newPrMemory(), first, NOW);
  assert.deepEqual(a.fresh, []);
  const second = { readAt: iso(at(11)), repos, prs: [{ repo: "o/r", number: 1, yours: true, checks: "passing" }, { repo: "o/r", number: 3, yours: false, reviewRequestedFromYou: false }] };
  const b = F.fromPrs(a.day, a.mem, second, NOW);
  assert.deepEqual(b.fresh.sort(), ["all-green", "reviewed", "shipped"]);
  // The same read again, or a read whose repository failed, says nothing went.
  const failed = { readAt: iso(at(12)), repos: [{ repo: "o/r", problem: "gh failed" }], prs: [] };
  assert.deepEqual(F.fromPrs(day(), a.mem, failed, NOW).fresh, []);
  assert.deepEqual(F.fromPrs(day(), b.mem, second, NOW).fresh, ["all-green"]);
});

test("Spend meter: a lean start from noon, under budget only after 5 PM", () => {
  const spend = (h, spent) => ({ asOf: iso(at(h)), budget: { dailyUsd: 40, spentTodayUsd: spent } });
  assert.deepEqual(F.fromSpend(day(), spend(15, 5), NOW).fresh, ["lean-morning"]);
  assert.deepEqual(F.fromSpend(day(), spend(11, 5), NOW).fresh, []);
  assert.deepEqual(F.fromSpend(day(), spend(15, 20), NOW).fresh, []);
  assert.deepEqual(F.fromSpend(day(), spend(17.5, 20), at(18)).fresh, ["under-budget"]);
  assert.deepEqual(F.fromSpend(day(), { asOf: iso(at(15)), budget: null }, NOW).fresh, []);
});

test("estimates, standups, crew radio and Code city", () => {
  assert.deepEqual(F.fromEstimates(day(), { estimates: [{ estimate: "5", at: iso(at(10)) }] }, NOW).fresh, ["estimated"]);
  assert.deepEqual(F.fromEstimates(day(), { estimates: [{ estimate: null, at: iso(at(10)) }] }, NOW).fresh, []);
  assert.deepEqual(F.fromStandups(day(), { standups: [{ when: iso(at(9, 30)) }] }, NOW).fresh, ["stood-up"]);
  assert.deepEqual(F.fromCrew(day(), { collisions: [{}] }, NOW).fresh, ["heads-up"]);
  assert.deepEqual(F.fromCrew(day(), { collisions: [] }, NOW).fresh, []);
  assert.deepEqual(F.fromEvent(day(), "code-city", "file-focused", { by: "agent" }, NOW).fresh, ["city-tour"]);
  assert.deepEqual(F.fromEvent(day(), "code-city", "file-focused", { by: "person" }, NOW).fresh, ["sightseer"]);
  assert.deepEqual(F.fromEvent(day(), "crew-radio", "collision", {}, NOW).fresh, ["heads-up"]);
  assert.deepEqual(F.fromEvent(day(), "other", "collision", {}, NOW).fresh, []);
});

test("a fact once got keeps its first time", () => {
  const a = F.fromCrew(day(), { collisions: [{}] }, NOW - MIN);
  const b = F.fromCrew(a.day, { collisions: [{}] }, NOW);
  assert.deepEqual(b.fresh, []);
  assert.equal(b.day.got["heads-up"].at, NOW - MIN);
});
