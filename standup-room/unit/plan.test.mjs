// The team's next standup, from src/plan.ts itself: when it is, and how changes made on several Macs come together
// through a shared folder that each Mac may see late.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LATE_MS, askToRemind, calledMe, changeOf, current, latest, nextOf, remind, reminding, save } from "../src/plan.ts";

const MIN = 60_000;
const utc = (s) => Date.parse(s);

// One person's Mac: its own copy of the team's folder, its own state, and Lobby's calls. sync() is the drive.
function mac() {
  const m = { files: new Map(), state: new Map(), notes: [], unread: new Set(), inside: undefined, ready: true, allow: true };
  m.lobby = {
    folders: {
      list: async () => [{ index: 0, ready: false, name: null }, { index: 1, ready: m.ready, name: m.ready ? "Team" : null }],
      pick: async () => ({ ok: true }),
      entries: async (i, dir) => {
        assert.equal(i, 1, "only the team's folder is read");
        const here = [...m.files].filter(([p]) => p.startsWith(`${dir}/`));
        if (here.length === 0) throw new Error("There is no folder at that path.");
        return here.map(([p, f]) => ({ name: p.slice(dir.length + 1), kind: "file", size: f.text.length, modified: 0 }));
      },
      read: async (_i, p) => { if (m.unread.has(p) || !m.files.has(p)) throw new Error("The file could not be read."); return m.files.get(p).text; },
      write: async (i, p, text) => { assert.equal(i, 1); m.files.set(p, { text, v: (m.files.get(p)?.v ?? 0) + 1 }); },
    },
    state: { get: async (k) => m.state.get(k), set: async (k, v) => { m.state.set(k, structuredClone(v)); }, remove: async (k) => { m.state.delete(k); } },
    permissions: { request: async () => m.allow },
    shared: { current: async () => m.inside },
    notify: async (n) => { if (m.allow) m.notes.push(n); return { ok: m.allow }; },
  };
  m.do = async (f) => { globalThis.window = { lobby: m.lobby }; return f(); };
  return m;
}
const sync = (...macs) => {
  for (const a of macs) for (const b of macs) for (const [p, f] of a.files) if ((b.files.get(p)?.v ?? 0) < f.v) b.files.set(p, f);
};
const plan = (at, repeat = "once", zone = "UTC") => ({ at, repeat, zone });

test("a standup planned once is next until 15 minutes after it was to start", () => {
  const at = utc("2026-12-28T15:00Z");
  assert.equal(nextOf(plan(at), at - 1000), at);
  assert.equal(nextOf(plan(at), at + LATE_MS - 1), at);
  assert.equal(nextOf(plan(at), at + LATE_MS), null);
  assert.equal(nextOf(null, at), null);
});

test("every weekday skips the weekend, and every week keeps its day", () => {
  const friday = utc("2026-12-25T15:00Z");
  assert.equal(nextOf(plan(friday, "weekdays"), friday + 60 * MIN), utc("2026-12-28T15:00Z"));
  assert.equal(nextOf(plan(friday, "weekly"), friday + 60 * MIN), utc("2027-01-01T15:00Z"));
  // Long after it was planned.
  assert.equal(nextOf(plan(friday, "weekdays"), utc("2028-03-04T00:00Z")), utc("2028-03-06T15:00Z"));
  assert.equal(nextOf(plan(friday, "weekly"), utc("2028-03-04T00:00Z")), utc("2028-03-10T15:00Z"));
});

test("a repeating standup keeps to the clock of the place it was planned in when that clock changes", () => {
  // 10:00 in Toronto is 15:00 UTC in winter and 14:00 in summer: the clocks go forward on March 14, 2027.
  const p = plan(utc("2027-03-12T15:00Z"), "weekdays", "America/Toronto");
  assert.equal(nextOf(p, utc("2027-03-12T16:00Z")), utc("2027-03-15T14:00Z"));
  // Panama's never change.
  assert.equal(nextOf({ ...p, zone: "America/Panama" }, utc("2027-03-12T16:00Z")), utc("2027-03-15T15:00Z"));
  // A day that is a weekday in Auckland, still Sunday in UTC.
  assert.equal(nextOf(plan(utc("2027-01-10T20:00Z"), "weekdays", "Pacific/Auckland"), utc("2027-01-14T21:00Z")), utc("2027-01-17T20:00Z"));
});

test("someone who was offline sees the plan once their drive catches up, and can change it for everyone", async () => {
  const [ana, ben] = [mac(), mac()];
  const monday = utc("2026-12-28T15:00Z");
  assert.equal(await ben.do(current), null, "an empty folder has no plan");
  await ana.do(() => calledMe("Ana"));
  await ana.do(() => save(plan(monday)));
  assert.equal(await ben.do(current), null, "nothing has reached Ben yet");
  sync(ana, ben);
  const got = await ben.do(current);
  assert.deepEqual([got.plan.at, got.by], [monday, "Ana"]);
  await ben.do(() => save(plan(monday + 30 * MIN)));
  sync(ana, ben);
  assert.equal((await ana.do(current)).plan.at, monday + 30 * MIN);
  // Each wrote a file of their own, so the drive never had two versions of one.
  assert.equal(ana.files.size, 2);
  await ana.do(() => save(null));
  sync(ana, ben);
  assert.equal((await ben.do(current)).plan, null, "called off for everyone");
});

test("changes made by two people while both are offline end the same on every Mac", async () => {
  const macs = [mac(), mac(), mac()];
  await macs[0].do(() => save(plan(1_800_000_000_000)));
  sync(...macs);
  await macs[1].do(() => save(plan(1_800_000_100_000)));
  await macs[2].do(() => save(plan(1_800_000_200_000)));
  sync(...macs);
  const all = [];
  for (const m of macs) all.push(await m.do(current));
  assert.deepEqual(all[1], all[0]);
  assert.deepEqual(all[2], all[0]);
  // A change made after seeing another wins, even from a Mac whose clock is behind.
  const now = Date.now;
  Date.now = () => 1_000_000;
  try { await macs[1].do(() => save(plan(1_800_000_300_000))); } finally { Date.now = now; }
  sync(...macs);
  assert.equal((await macs[2].do(current)).plan.at, 1_800_000_300_000);
});

test("a file the drive lists but cannot open keeps what it last said, and one that is not ours is left out", async () => {
  const m = mac();
  await m.do(() => save(plan(1_800_000_000_000)));
  await m.do(current);
  const [path] = m.files.keys();
  m.unread.add(path);
  assert.equal((await m.do(current)).plan.at, 1_800_000_000_000);
  m.unread.clear();
  m.files.set(path, { text: '{"v":1,"id', v: 9 });
  assert.equal((await m.do(current)).plan.at, 1_800_000_000_000, "half arrived");
  m.files.set("Standup schedule/notes.json", { text: '{"plan":1}', v: 1 });
  m.files.set("Standup schedule/huge.json", { text: "x".repeat(5000), v: 1 });
  assert.equal((await m.do(current)).plan.at, 1_800_000_000_000);
  m.files.delete(path);
  assert.equal(await m.do(current), null, "a file that is gone is forgotten");
  m.ready = false;
  assert.equal(await m.do(current), null);
});

test("what a teammate's file holds is checked", () => {
  const ok = { v: 1, id: "0123456789abcdef", count: 1, saved: 5, by: "  A\nvery ".repeat(20), plan: plan(1_800_000_000_000) };
  assert.equal(changeOf(JSON.stringify(ok)).by.length, 32);
  assert.ok(!changeOf(JSON.stringify(ok)).by.includes("\n"));
  for (const bad of [{ v: 2 }, { id: "../x" }, { count: 0 }, { count: 1e300 }, { saved: "now" }, { plan: undefined }, { plan: plan(-1) }, { plan: plan(1e300) }, { plan: plan(5, "hourly") }, { plan: plan(5, "once", "Mars/Base") }])
    assert.equal(changeOf(JSON.stringify({ ...ok, ...bad })), null, JSON.stringify(bad));
  assert.equal(changeOf("null"), null);
  assert.equal(latest([]), null);
});

test("a person is reminded once, only when they asked to be, and not while they are in a standup", async () => {
  const m = mac();
  const at = 1_800_000_000_000;
  await m.do(() => save(plan(at)));
  assert.equal(await m.do(() => remind(at - 5 * MIN)), false, "reminders are off until turned on");
  m.allow = false;
  assert.equal(await m.do(askToRemind), false);
  assert.equal(await m.do(() => remind(at - 5 * MIN)), false);
  m.allow = true;
  await m.do(askToRemind);
  assert.equal(await m.do(() => remind(at - 11 * MIN)), false, "too early");
  m.inside = { you: 0 };
  assert.equal(await m.do(() => remind(at - 9 * MIN)), false);
  m.inside = undefined;
  assert.equal(await m.do(() => remind(at - 8 * MIN)), true);
  assert.equal(await m.do(() => remind(at - 3 * MIN)), false, "once");
  assert.equal(m.notes.length, 1);
  assert.match(m.notes[0].title, /^Standup at \d/);
  assert.equal(m.notes[0].body, "It starts in 8 minutes.");
  // Moved after the reminder: the new time gets one of its own.
  await m.do(() => save(plan(at + 60 * MIN)));
  assert.equal(await m.do(() => remind(at + 55 * MIN)), true);
  // Woken every 5 minutes from any minute, no standup is missed.
  for (let off = 0; off < 5; off++) {
    m.notes.length = 0;
    await m.do(() => save(plan(at + (off + 1) * 86_400_000)));
    for (let t = -30 + off; t < 10; t += 5) await m.do(() => remind(at + (off + 1) * 86_400_000 + t * MIN));
    assert.equal(m.notes.length, 1, `woken ${off} minutes past`);
  }
  // Notifications switched off in Lobby's settings: reminders are off here too, so the button can offer them again.
  const last = at + 9 * 86_400_000;
  await m.do(() => save(plan(last)));
  m.allow = false;
  assert.equal(await m.do(() => remind(last - 5 * MIN)), false);
  assert.equal(await m.do(reminding), false);
});
