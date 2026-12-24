// Runs the built dist/host.js against a stand-in for window.lobby.host, as Lobby would on the host's Mac, and plays
// standups through it. Shared sessions need a relay, which the browser tests don't run, so the room is tested here.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../dist/host.js", import.meta.url), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 0));

async function session(names = ["Ana", "Ben", "Cy"], more = {}) {
  const listeners = { join: [], leave: [], message: [] };
  const inbox = new Map();
  let people = names.map((name, participant) => ({ participant, name }));
  let clock = 1_000_000;
  const deliver = (p, data) => { if (!inbox.has(p)) inbox.set(p, []); inbox.get(p).push(structuredClone(data)); };
  const host = {
    ended: 0, removed: [],
    end: async () => { host.ended++; },
    remove: async (p) => { host.removed.push(p); },
    people: async () => people.map((x) => ({ ...x })),
    onJoin: (cb) => { listeners.join.push(cb); return () => undefined; },
    onLeave: (cb) => { listeners.leave.push(cb); return () => undefined; },
    onMessage: (cb) => { listeners.message.push(cb); return () => undefined; },
    send: async (to, data) => {
      JSON.stringify(data);
      if (to === "all") for (const x of people) deliver(x.participant, data);
      else if (people.some((x) => x.participant === to)) deliver(to, data);
      else return { ok: false, reason: "There is no such participant in this session." };
      return { ok: true };
    },
  };
  const timers = [];
  const FakeDate = { now: () => clock };
  const context = vm.createContext({ STANDUP_PAUSE_MS: more.pauseMs ?? 0, STANDUP_BACK_MS: 20, window: { lobby: { host, ...more } }, setInterval: (f, ms) => { const t = setInterval(f, ms); timers.push(t); return t; }, setTimeout, clearTimeout, Date: FakeDate, Math, Promise, JSON, Object, Array, Map, Set, Number, String, Boolean });
  vm.runInContext(code, context);
  await tick();
  return {
    say: async (from, data) => { for (const cb of listeners.message) cb(from, data); await tick(); },
    join: async (participant, name) => { people.push({ participant, name }); for (const cb of listeners.join) cb({ participant, name }); await tick(); },
    leave: async (participant) => { people = people.filter((x) => x.participant !== participant); for (const cb of listeners.leave) cb(participant); await tick(); },
    // In the session, before Lobby has told host.js: what goes to everyone reaches them already.
    arrive: (participant, name) => { people.push({ participant, name }); },
    pass: (ms) => { clock += ms; },
    room: (p = 0) => [...(inbox.get(p) ?? [])].reverse().find((m) => m.t === "room"),
    got: (p) => inbox.get(p) ?? [],
    stop: () => timers.forEach(clearInterval),
    host,
  };
}

const speaking = (r) => r.seats.find((s) => s.p === r.order[r.turn])?.name;

test("everyone shares an update, the host starts, and each person takes a turn that is timed", async () => {
  const s = await session();
  await s.say(1, { t: "update", text: "  Fixed the export.\r\nNext: tests.  " });
  assert.equal(s.room().seats[1].update, "Fixed the export.\nNext: tests.");
  assert.equal(s.room().phase, "gathering");
  await s.say(1, { t: "start", seconds: 60, shuffle: false });
  assert.equal(s.room().phase, "gathering", "a guest cannot start");
  await s.say(0, { t: "start", seconds: 60, shuffle: false });
  let r = s.room();
  assert.deepEqual([r.phase, r.seconds, r.order, speaking(r)], ["running", 60, [0, 1, 2], "Ana"]);
  s.pass(42_000);
  await s.say(1, { t: "done" });
  assert.equal(speaking(s.room()), "Ana", "only the speaker hands over");
  await s.say(0, { t: "done" });
  r = s.room();
  assert.deepEqual([speaking(r), r.seats[0].spoke, r.seats[0].took], ["Ben", true, 42_000]);
  s.pass(10_000);
  await s.say(2, { t: "next" });
  assert.equal(speaking(s.room()), "Ben", "a guest cannot move the standup on");
  await s.say(0, { t: "next" });
  assert.equal(speaking(s.room()), "Cy");
  s.pass(5_000);
  await s.say(2, { t: "done" });
  r = s.room();
  assert.deepEqual([r.phase, r.ended - r.began, r.seats.map((x) => x.took)], ["done", 57_000, [42_000, 10_000, 5_000]]);
  s.stop();
});

test("an unknown time is refused, a shuffle keeps everyone, and someone who arrives mid-standup speaks last", async () => {
  const s = await session(["Ana", "Ben", "Cy", "Di"]);
  await s.say(0, { t: "start", seconds: 7, shuffle: true });
  let r = s.room();
  assert.equal(r.seconds, 90);
  assert.deepEqual([...r.order].sort(), [0, 1, 2, 3]);
  await s.join(7, "Eve");
  await s.say(0, { t: "letin", p: 7 });
  assert.equal(s.room().order.at(-1), 7);
  s.stop();
});

test("the door: someone who arrives waits with nothing of the standup until the host lets them in or turns them away", async () => {
  const s = await session();
  await s.say(0, { t: "start", seconds: 60, shuffle: false });
  const door = () => s.got(0).filter((m) => m.t === "door").at(-1).at;
  await s.join(5, "Eve");
  await s.say(5, { t: "ask" });
  await s.say(5, { t: "update", text: "Let me in." });
  assert.deepEqual([...new Set(s.got(5).map((m) => m.t))], ["wait"], "nothing of the standup reaches the door");
  assert.deepEqual(door(), [{ p: 5, name: "Eve" }]);
  assert.equal(s.room().seats.some((x) => x.name === "Eve"), false);
  await s.say(1, { t: "letin", p: 5 });
  assert.deepEqual(door(), [{ p: 5, name: "Eve" }], "a guest lets nobody in");
  await s.say(0, { t: "letin", p: 5 });
  assert.deepEqual(door(), []);
  assert.equal(s.room(5).seats.some((x) => x.name === "Eve"), true);
  assert.equal(s.room().order.at(-1), 5);

  // Turned away, they are out of the session; everyone at the door comes in at once.
  await s.join(6, "Fay");
  await s.say(0, { t: "deny", p: 6 });
  assert.deepEqual(s.host.removed, [6]);
  await s.join(7, "Gus");
  await s.join(8, "Hal");
  await s.say(0, { t: "letin", p: "all" });
  assert.deepEqual(door(), []);
  assert.deepEqual(s.room().seats.map((x) => x.name).slice(-2), ["Gus", "Hal"]);
  s.stop();
});

test("the door: someone in the session before Lobby says they joined gets nothing of the standup either", async () => {
  const s = await session();
  s.arrive(5, "Eve");
  await s.say(1, { t: "update", text: "The launch slipped." });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  await s.say(0, { t: "line", id: "a", p: 1, text: "Between us, the launch slipped.", live: false });
  assert.deepEqual(s.got(5), []);
  assert.equal(s.room(2).seats[1].update, "The launch slipped.", "everyone let in still hears it");
  s.stop();
});

test("the agent is told to answer from the standup alone and open no files: its folder holds other meetings", async () => {
  const asked = [];
  const agent = { run: async (req) => { asked.push(req); return { ok: true, taskId: "t1" }; }, cancel: async () => undefined, end: async () => undefined };
  const s = await session(undefined, { agent });
  await s.say(1, { t: "q", text: "What was said last week?" });
  assert.match(asked[0].prompt, /do not open, list or search any file or folder/);
  assert.doesNotMatch(asked[0].prompt, /last week/);
  s.stop();
});

test("the host changes who is next: only the people still to speak, only the host, and never the one speaking", async () => {
  const s = await session(["Ana", "Ben", "Cy", "Di"]);
  await s.say(0, { t: "order", order: [3, 2, 1] });
  assert.deepEqual(s.room().order, [], "there is no order before the standup starts");
  await s.say(0, { t: "start", seconds: 60, shuffle: false });
  await s.say(1, { t: "order", order: [3, 2, 1] });
  assert.deepEqual(s.room().order, [0, 1, 2, 3], "a guest cannot change it");
  await s.say(0, { t: "order", order: [3, 1, 2] });
  let r = s.room();
  assert.deepEqual([r.order, speaking(r)], [[0, 3, 1, 2], "Ana"]);
  // Someone who spoke, someone not here, the same person twice, or too few: left as it was.
  for (const order of [[0, 1, 2, 3], [3, 1, 9], [3, 3, 1], [3, 1], "3,1,2", [3, 1, "2"]]) await s.say(0, { t: "order", order });
  assert.deepEqual(s.room().order, [0, 3, 1, 2]);
  await s.say(0, { t: "done" });
  assert.equal(speaking(s.room()), "Di");
  await s.say(0, { t: "order", order: [2, 1] });
  r = s.room();
  assert.deepEqual([r.order, speaking(r)], [[0, 3, 2, 1], "Di"]);
  await s.say(0, { t: "next" });
  assert.equal(speaking(s.room()), "Cy");
  s.stop();
});

test("when the speaker leaves, the next person is up; when the last one leaves, the standup is done", async () => {
  const s = await session();
  await s.say(0, { t: "start", seconds: 90, shuffle: false });
  await s.say(0, { t: "done" });
  await s.leave(1);
  assert.equal(speaking(s.room()), "Cy");
  await s.leave(2);
  assert.equal(s.room().phase, "done");
  s.stop();
});

test("blockers, questions and heads-ups: checked, capped, and removed only by who raised them or the host", async () => {
  const s = await session();
  await s.say(1, { t: "item", kind: "blocker", text: "Staging is down", to: 2 });
  await s.say(1, { t: "item", kind: "blocker", text: "Staging is down", to: null });
  await s.say(2, { t: "item", kind: "question", text: "Reuse the code screen?", to: 1 });
  await s.say(2, { t: "item", kind: "question", text: "x".repeat(900), to: 99 });
  await s.say(2, { t: "item", kind: "command", text: "nope", to: null });
  await s.say(2, { t: "item", kind: "blocker", text: "   ", to: null });
  let items = s.room().items;
  assert.deepEqual(items.map((i) => [i.kind, i.fromName, i.to, i.toName, i.text.length]), [["blocker", "Ben", null, "", 15], ["question", "Cy", 1, "Ben", 22], ["question", "Cy", null, "", 500]]);
  await s.say(1, { t: "heads", lines: ["a", "b", "c", "d", "e", "f", "a"] });
  await s.say(1, { t: "heads", lines: ["g"] });
  assert.equal(s.room().items.filter((i) => i.kind === "heads-up").length, 5, "at most five heads-ups a person");
  await s.say(2, { t: "drop", id: items[0].id });
  assert.equal(s.room().items.length, 8, "not theirs to remove");
  await s.say(1, { t: "drop", id: items[0].id });
  await s.say(0, { t: "drop", id: items[1].id });
  assert.equal(s.room().items.length, 6);
  s.stop();
});

test("voice set-up messages go only between two people in the call, only to the one they are for, only when small", async () => {
  const s = await session();
  await s.say(1, { t: "rtc", to: 2, d: { sdp: { type: "offer", sdp: "v=0" } } });
  assert.equal(s.got(2).filter((m) => m.t === "rtc").length, 0, "neither is in the call");
  await s.say(1, { t: "voice", on: true, quiet: false });
  await s.say(1, { t: "rtc", to: 2, d: { sdp: { type: "offer", sdp: "v=0" } } });
  assert.equal(s.got(2).filter((m) => m.t === "rtc").length, 0, "the other is not in the call");
  await s.say(2, { t: "voice", on: true, quiet: true });
  assert.deepEqual(s.room().seats.map((x) => [x.voice, x.quiet]), [[false, false], [true, false], [true, true]]);
  await s.say(1, { t: "rtc", to: 2, d: { sdp: { type: "offer", sdp: "v=0" } } });
  await s.say(1, { t: "rtc", to: 2, d: { ice: { candidate: "x".repeat(30_000) } } });
  await s.say(1, { t: "rtc", to: 2, d: "text" });
  await s.say(1, { t: "rtc", to: 1, d: {} });
  assert.deepEqual(s.got(2).filter((m) => m.t === "rtc"), [{ t: "rtc", from: 1, d: { sdp: { type: "offer", sdp: "v=0" } } }]);
  assert.equal(s.got(0).filter((m) => m.t === "rtc").length, 0);
  await s.say(2, { t: "voice", on: false, quiet: true });
  assert.deepEqual(s.room().seats[2].quiet, false);
  s.stop();
});

test("a new standup clears turns and what was raised, and keeps the written updates", async () => {
  const s = await session(["Ana", "Ben"]);
  await s.say(1, { t: "update", text: "Did things" });
  await s.say(1, { t: "item", kind: "blocker", text: "Stuck", to: null });
  await s.say(0, { t: "start", seconds: 120, shuffle: false });
  const first = s.room().id;
  await s.say(0, { t: "end" });
  assert.deepEqual([s.room().phase, s.room().seats[0].spoke], ["done", true]);
  await s.say(1, { t: "again" });
  assert.equal(s.room().phase, "done");
  await s.say(0, { t: "again" });
  const r = s.room();
  assert.deepEqual([r.phase, r.items.length, r.seats[1].update, r.seats[0].spoke, r.id !== first], ["gathering", 0, "Did things", false, true]);
  s.stop();
});

test("a closed page leaves: the host's ends the session, a guest's is removed, and a page that reloads in time stays", async () => {
  const s = await session();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // A reload: gone, then back asking for the room before the wait is up.
  await s.say(1, { t: "bye" });
  await s.say(1, { t: "ask" });
  await wait(40);
  assert.deepEqual([s.host.removed, s.host.ended], [[], 0]);
  // Closed for good.
  await s.say(2, { t: "bye" });
  await wait(40);
  assert.deepEqual(s.host.removed, [2]);
  await s.say(0, { t: "bye" });
  await wait(40);
  assert.equal(s.host.ended, 1);
  s.stop();
});

test("a message from someone Lobby has not reported yet adds them only if Lobby lists them", async () => {
  const s = await session(["Ana"]);
  await s.say(5, { t: "update", text: "ghost" });
  await tick();
  assert.equal(s.room().seats.length, 1);
  s.stop();
});

// A stand-in for the host's agent: it remembers each task, and the test plays the agent's part through `on`.
function agentStub() {
  const a = {
    calls: [], cancelled: [], ended: [], refuse: null,
    run: async (req, on) => {
      if (a.refuse) return { ok: false, reason: a.refuse };
      const call = { kind: "run", id: `t${a.calls.length + 1}`, req, on };
      a.calls.push(call);
      return { ok: true, taskId: call.id };
    },
    followUp: async (after, req, on) => {
      const call = { kind: "followUp", id: `t${a.calls.length + 1}`, after, req, on };
      a.calls.push(call);
      return { ok: true, taskId: call.id };
    },
    cancel: async (id) => { a.cancelled.push(id); a.calls.find((c) => c.id === id)?.on({ type: "done", outcome: "cancelled" }); },
    end: async (id) => { a.ended.push(id); },
  };
  return a;
}
const said = (s, p) => s.got(p).filter((m) => m.t === "said").map((m) => [m.line.name, m.line.text, m.line.live]);
const note = (s, p = 0) => [...s.got(p)].reverse().find((m) => m.t === "note")?.note;

test("the note taker keeps what the host's page heard: only from the host, only while it is on, each line once", async () => {
  const s = await session();
  await s.say(0, { t: "line", id: "a", p: 1, text: "Too early.", live: false });
  assert.deepEqual(said(s, 2), [], "it is off");
  assert.deepEqual(s.room().scribe, { on: false, asks: false, name: "Lobby", project: "" });
  await s.say(1, { t: "scribe", on: true, name: "Mine" });
  assert.equal(s.room().scribe.on, false, "a guest cannot turn it on");
  await s.say(0, { t: "scribe", on: true, name: "  Scribe<b>!  " });
  assert.deepEqual(s.room().scribe, { on: true, asks: true, name: "Scribeb", project: "" });
  await s.say(1, { t: "line", id: "a", p: 1, text: "A guest says what was heard.", live: false });
  await s.say(0, { t: "line", id: "a", p: 9, text: "From nobody here.", live: false });
  await s.say(0, { t: "line", id: "a", p: 1, text: "  Staging is\r\n down.  ", live: true });
  await s.say(0, { t: "line", id: "a", p: 1, text: "Staging is down.", live: false });
  await s.say(0, { t: "line", id: "a", p: 1, text: "Staging is down.", live: false });
  await s.say(0, { t: "line", id: "b", p: 2, text: "x".repeat(900), live: false });
  assert.deepEqual(said(s, 2).map((x) => [x[0], x[1].length, x[2]]), [["Ben", 17, true], ["Ben", 16, false], ["Cy", 600, false]]);

  // Someone let in gets what was said before, without the half-said line.
  await s.join(3, "Di");
  await s.say(0, { t: "letin", p: 3 });
  assert.deepEqual(s.got(3).filter((m) => m.t === "heard").flatMap((m) => m.lines.map((l) => [l.name, l.live])), [["Ben", false], ["Cy", false]]);

  // A new standup starts with nothing said.
  await s.say(0, { t: "start", seconds: 60, shuffle: false });
  await s.say(0, { t: "end" });
  await s.say(0, { t: "again" });
  await s.join(4, "Eli");
  await s.say(0, { t: "letin", p: 4 });
  assert.equal(s.got(4).some((m) => m.t === "room"), true);
  assert.equal(s.got(4).filter((m) => m.t === "heard").length, 0);
  s.stop();
});

test("holding the button asks the host's agent: what was said is data, never the prompt, and its name said in the call asks nothing", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben", "Cy"], { agent });
  await s.say(1, { t: "update", text: "Fixed the export." });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  for (const p of [1, 2]) await s.say(p, { t: "voice", on: true, quiet: false });
  let n = 0;
  const line = (p, text) => s.say(0, { t: "line", id: `l${++n}`, p, text, live: false });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ask = async (p, text) => { await s.say(p, { t: "talk", on: true }); await line(p, text); await s.say(p, { t: "talk", on: false }); await wait(5); };
  await line(1, "Lobby crashed again on my Mac.");
  await line(1, "Hey Lobby, what is blocking Cy?");
  await wait(5);
  assert.equal(agent.calls.length, 0, "its name said in the call asks nothing");

  await ask(1, "what is blocking Cy?");
  assert.equal(agent.calls.length, 1);
  const first = agent.calls[0];
  assert.deepEqual([first.kind, first.req.keep, "project" in first.req], ["run", true, false]);
  assert.match(first.req.data, /Written update from Ben:\nFixed the export\./);
  assert.match(first.req.data, /Ben: Lobby crashed again on my Mac\./);
  assert.match(first.req.data, /Question from Ben, asked aloud:\nwhat is blocking Cy\?$/);
  assert.doesNotMatch(first.req.prompt, /blocking|Ben|Cy|export/, "teammates' words stay out of the prompt");
  const asked = s.got(1).filter((m) => m.t === "note").at(-1).note;
  assert.deepEqual([asked.status, asked.spoken, asked.fromName], ["answering", true, "Ben"]);

  // What the agent says while it reads is not the answer; its last message is.
  first.on({ type: "text", text: "Reading the standup.", message: 0 });
  first.on({ type: "text", text: "Nothing blocks Cy. ", message: 1 });
  first.on({ type: "text", text: "Ben fixed the export.", message: 1 });
  first.on({ type: "done", outcome: "completed" });
  await wait(0);
  const done = s.got(1).filter((m) => m.t === "note" && m.note.id === asked.id).at(-1).note;
  assert.deepEqual([done.status, done.answer], ["answered", "Nothing blocks Cy. Ben fixed the export."]);

  // The next question goes on the agent's same session, with only what was said since.
  await line(1, "Not a question for it.");
  await ask(2, "Who has not spoken yet?");
  assert.equal(agent.calls.length, 2);
  const second = agent.calls[1];
  assert.deepEqual([second.kind, second.after], ["followUp", "t1"]);
  assert.match(second.req.data, /What was said since your last answer:/);
  assert.match(second.req.data, /Ben: Not a question for it\./);
  assert.doesNotMatch(second.req.data, /crashed again/);
  assert.match(second.req.data, /Question from Cy, asked aloud:\nWho has not spoken yet\?$/);
  s.stop();
});

test("a question held and let go is taken when its asker has stopped talking, with every part of it", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent, pauseMs: 60 });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  for (const p of [0, 1]) await s.say(p, { t: "voice", on: true, quiet: false });
  let n = 0;
  const line = (p, text, live = false) => s.say(0, { t: "line", id: live ? "live" : `l${++n}`, p, text, live });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Let go mid-sentence: the rest of what they say is still the question, until they have been quiet.
  await s.say(1, { t: "talk", on: true });
  await line(1, "who is blocked");
  await s.say(1, { t: "talk", on: false });
  assert.equal(agent.calls.length, 0, "not while they may still be talking");
  await wait(30);
  await line(1, "on the staging", true);
  await wait(40);
  await line(1, "on the staging database", true);
  await wait(40);
  assert.equal(agent.calls.length, 0, "words still being said keep it open");
  await line(0, "Someone else says something.");
  await line(1, "on the staging database, and since when?");
  assert.equal(agent.calls.length, 0);
  await wait(90);
  assert.equal(agent.calls.length, 1);
  assert.match(agent.calls[0].req.data, /Question from Ben, asked aloud:\nwho is blocked on the staging database, and since when\?$/);
  const asked = s.got(1).filter((m) => m.t === "note").at(-1).note;
  assert.deepEqual([asked.fromName, asked.text, asked.spoken], ["Ben", "who is blocked on the staging database, and since when?", true]);

  // "Never mind" takes back a question half asked, at once.
  const notes = () => s.got(1).filter((m) => m.t === "note").map((m) => m.note);
  await s.say(0, { t: "talk", on: true });
  await line(0, "what about");
  await s.say(0, { t: "talk", on: false });
  await line(0, "never mind");
  assert.deepEqual(notes().filter((x) => x.text === "never mind").map((x) => [x.fromName, x.answer]).at(-1), ["Ana", "Okay."]);
  await wait(90);
  assert.equal(agent.calls.length, 1, "a question taken back is not asked");
  assert.equal(notes().some((x) => /what about/.test(x.text)), false);
  s.stop();
});

test("with the notes off, the host's Mac writes down only whoever holds the button: their words are the question, and nothing is kept", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent, pauseMs: 40 });
  await s.say(1, { t: "voice", on: true, quiet: false });
  let n = 0;
  const line = (p, text, live = false) => s.say(0, { t: "line", id: live ? "live" : `a${++n}`, p, text, live });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ears = () => s.got(0).filter((m) => m.t === "ear").map((m) => [m.p, m.on]);
  const last = (p) => s.got(p).filter((m) => m.t === "room").at(-1);

  // Until the host's page says it can, the button does nothing; a guest cannot say so for it.
  await s.say(1, { t: "asks", on: true });
  assert.equal(last(1).scribe.asks, false);
  await s.say(1, { t: "talk", on: true });
  assert.deepEqual(ears(), []);
  await s.say(0, { t: "asks", on: true });
  assert.equal(last(1).scribe.asks, true);
  assert.equal(last(1).scribe.on, false);

  // Held: the host's page is told whose voice to write down, and only it. Words nobody holds the button for are dropped.
  await s.say(1, { t: "talk", on: true });
  assert.deepEqual(ears(), [[1, true]]);
  assert.equal(s.got(1).some((m) => m.t === "ear"), false);
  await line(0, "Ana says something meanwhile.");
  await line(1, "is staging", true);
  await line(1, "is staging back");
  await wait(80);
  assert.equal(agent.calls.length, 0, "nothing is taken while the button is held");
  // The words go to whoever said them, marked as not kept, and to nobody else.
  assert.deepEqual(s.got(1).filter((m) => m.t === "said").map((m) => [m.line.text, m.line.live, m.line.aside]), [["is staging", true, true], ["is staging back", false, true]]);
  assert.equal(s.got(0).some((m) => m.t === "said"), false);

  // Let go: the host's page is told to stop, and the last words ask it at once.
  await s.say(1, { t: "talk", on: false });
  assert.deepEqual(ears(), [[1, true], [1, false]]);
  await line(1, "yet");
  assert.equal(agent.calls.length, 1);
  assert.match(agent.calls[0].req.data, /Question from Ben, asked aloud:\nis staging back yet$/);
  assert.doesNotMatch(agent.calls[0].req.data, /Ana says something/);
  assert.match(agent.calls[0].req.data, /What is said is not being written down in this standup\./);
  // What comes after is nobody's question.
  await line(1, "And this is just talk.");
  await wait(80);
  assert.equal(agent.calls.length, 1);
  assert.equal(s.got(1).filter((m) => m.t === "said").length, 3);

  // Let go at once, to type: the host's page stops too.
  await s.say(1, { t: "talk", on: true });
  await s.say(1, { t: "talk", on: false, cancel: true });
  assert.deepEqual(ears().slice(2), [[1, true], [1, false]]);
  s.stop();
});

test("holding the button speaks to it: no name needed, a bare \"no\" counts, and nothing is taken until it is let go", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent, pauseMs: 40 });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  await s.say(1, { t: "voice", on: true, quiet: false });
  let n = 0;
  const line = (p, text, live = false) => s.say(0, { t: "line", id: live ? "live" : `l${++n}`, p, text, live });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const notes = () => s.got(1).filter((m) => m.t === "note").map((m) => m.note);

  await s.say(1, { t: "talk", on: true });
  assert.equal(s.got(0).some((m) => m.t === "hush"), true, "it stops talking for whoever speaks to it");
  await line(1, "which tests are still failing");
  await wait(80);
  assert.equal(agent.calls.length, 0, "nothing is taken while the button is held, however long the pause");
  await line(0, "Ana says something meanwhile.");
  await line(1, "on the billing service");
  await s.say(1, { t: "talk", on: false });
  await wait(80);
  assert.equal(agent.calls.length, 1);
  assert.match(agent.calls[0].req.data, /Question from Ben, asked aloud:\nwhich tests are still failing on the billing service$/);
  agent.calls[0].on({ type: "text", text: "Two. Want the detail?", message: 1 });
  agent.calls[0].on({ type: "done", outcome: "completed" });
  await wait(0);

  // A bare "no", said and let go before it is written down: it still reaches the agent.
  await s.say(1, { t: "talk", on: true });
  await s.say(1, { t: "talk", on: false });
  await wait(60);
  await line(1, "No.");
  await wait(80);
  assert.equal(agent.calls.length, 2);
  assert.match(agent.calls[1].req.data, /Question from Ben, asked aloud:\nNo\.$/);

  // Pressed and let go at once, to type the question in: what they say next is not taken for one.
  await s.say(1, { t: "talk", on: true });
  await s.say(1, { t: "talk", on: false, cancel: true });
  await line(1, "I will type this one.");
  await wait(80);
  assert.equal(agent.calls.length, 2);
  assert.equal(notes().some((x) => x.text === "I will type this one."), false);

  // Held and nothing said: nothing is asked. Not in the call: the button does nothing.
  await s.say(1, { t: "talk", on: true });
  await s.say(1, { t: "talk", on: false });
  await s.say(0, { t: "talk", on: true });
  await line(0, "what about me");
  await s.say(0, { t: "talk", on: false });
  await wait(80);
  assert.equal(notes().some((x) => x.text === "what about me"), false);
  s.stop();
});

test("asked aloud, the answer is all the agent writes: the room heard its few words already, from the host's page", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  await s.say(1, { t: "voice", on: true, quiet: false });
  let n = 0;
  const line = (p, text) => s.say(0, { t: "line", id: `l${++n}`, p, text, live: false });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const ask = async (p, text) => { await s.say(p, { t: "talk", on: true }); await line(p, text); await s.say(p, { t: "talk", on: false }); await new Promise((r) => setTimeout(r, 5)); };

  await ask(1, "is the staging database back?");
  const first = agent.calls[0];
  first.on({ type: "text", text: "Not yet. ", message: 0 });
  first.on({ type: "text", text: "Ben restarts it after this.", message: 0 });
  first.on({ type: "done", outcome: "completed" });
  await tick();
  assert.deepEqual([note(s, 1).status, note(s, 1).answer], ["answered", "Not yet. Ben restarts it after this."]);

  // It reads, then answers in a later message: the later message is the answer.
  await ask(1, "which tests still fail?");
  const second = agent.calls[1];
  second.on({ type: "text", text: "Reading the code.", message: 0 });
  second.on({ type: "text", text: "Two, both in billing.", message: 2 });
  second.on({ type: "done", outcome: "completed" });
  await tick();
  assert.equal(note(s, 1).answer, "Two, both in billing.");
  s.stop();
});

test("asked aloud, it answers to be heard: short, one next step, more when held and asked; typed, it answers to be read", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  for (const p of [0, 1]) await s.say(p, { t: "voice", on: true, quiet: false });
  let n = 0;
  const line = (p, text) => s.say(0, { t: "line", id: `l${++n}`, p, text, live: false });
  const ask = async (p, text) => { await s.say(p, { t: "talk", on: true }); await line(p, text); await s.say(p, { t: "talk", on: false }); await new Promise((r) => setTimeout(r, 5)); };
  const finish = async (call, text) => { call.on({ type: "text", text, message: 0 }); call.on({ type: "done", outcome: "completed" }); await new Promise((r) => setTimeout(r, 0)); };

  await ask(1, "what is blocking the release?");
  const spoken = agent.calls[0].req.prompt;
  assert.match(spoken, /a voice says your reply to the room/);
  assert.match(spoken, /do not open with a reaction/);
  assert.match(spoken, /about 30 words at most/);
  assert.match(spoken, /the one next step and who takes it/);
  assert.match(spoken, /No lists, markdown, code, file paths or symbols/);
  assert.match(spoken, /end with "Want the detail\?"/);
  assert.doesNotMatch(spoken, /120 words/);
  await finish(agent.calls[0], "Staging is down, so the invoice test cannot run. Ben restarts it after this. Want the detail?");

  // Words said in the call after its answer ask for nothing; holding the button and saying "go on" does.
  await line(0, "Yes please.");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(agent.calls.length, 1);
  await ask(0, "go on");
  assert.equal(agent.calls.length, 2);
  assert.match(agent.calls[1].req.data, /Question from Ana, asked aloud:\ngo on$/);
  assert.match(agent.calls[1].req.prompt, /asked to say more, to expand or to go on, give the detail of your last answer in about 80 words at most/);
  await finish(agent.calls[1], "The database went down at nine.");

  // Typed, the same agent is told to write for reading.
  await s.say(1, { t: "q", text: "Which file sets the timeout?" });
  const typed = agent.calls[2].req.prompt;
  assert.match(typed, /This question was typed, and everyone reads your answer/);
  assert.match(typed, /120 words/);
  assert.doesNotMatch(typed, /a voice says your answer/);
  s.stop();
});

test("a few words need no thinking: thanks and hello are answered at once, and stop ends what it is answering", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  for (const p of [0, 1]) await s.say(p, { t: "voice", on: true, quiet: false });
  let n = 0;
  const line = (p, text) => s.say(0, { t: "line", id: `l${++n}`, p, text, live: false });
  const ask = async (p, text) => { await s.say(p, { t: "talk", on: true }); await line(p, text); await s.say(p, { t: "talk", on: false }); await new Promise((r) => setTimeout(r, 5)); };
  const notes = () => s.got(1).filter((m) => m.t === "note");
  const last = () => notes().at(-1).note;

  await ask(1, "thanks.");
  assert.deepEqual([last().fromName, last().text, last().answer, last().status, last().spoken], ["Ben", "thanks.", "Anytime.", "answered", true]);
  await ask(0, "Thank you!");
  assert.deepEqual([last().fromName, last().answer], ["Ana", "Anytime."]);
  await ask(1, "Can you hear us?");
  assert.equal(last().answer, "I’m here.");
  assert.equal(agent.calls.length, 0, "none of it reached the agent");

  // Said in the call, not held: nothing answers, its name or not.
  const before = notes().length;
  for (const said of ["Thanks, Lobby!", "Hey Lobby, are you there?", "Lobby, stop."]) await line(1, said);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(notes().length, before);

  // Its name at the start of what is held is not part of the question.
  await ask(0, "Lobby who is blocked today");
  assert.equal(agent.calls.length, 1);
  assert.deepEqual([last().fromName, last().text, last().spoken], ["Ana", "who is blocked today", true]);
  agent.calls[0].on({ type: "text", text: "Nobody.", message: 1 });
  agent.calls[0].on({ type: "done", outcome: "completed" });
  await new Promise((r) => setTimeout(r, 0));

  // Stop: the answer being written is cancelled, and it says so in a word.
  await ask(1, "summarize everything that was said so far.");
  assert.equal(agent.calls.length, 2);
  const asked = last().id;
  await ask(0, "stop.");
  assert.deepEqual(agent.cancelled, ["t2"]);
  assert.deepEqual([last().text, last().answer, last().status], ["stop.", "Okay.", "answered"]);
  agent.calls[1].on({ type: "done", outcome: "cancelled" });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(notes().filter((m) => m.note.id === asked).at(-1).note.status, "stopped");
  s.stop();
});

test("a typed question: one answer at a time, stopped only by who asked or the host, and a refusal in Lobby's words", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben", "Cy"], { agent });
  await s.say(2, { t: "q", text: "  What did Ben ship?  " });
  await s.say(1, { t: "q", text: "And what is next?" });
  await s.say(1, { t: "q", text: "   " });
  assert.equal(agent.calls.length, 1, "the second waits for the first");
  const notes = () => { const by = new Map(); for (const m of s.got(0)) if (m.t === "note") by.set(m.note.id, m.note); return [...by.values()]; };
  assert.deepEqual(notes().map((x) => [x.fromName, x.text, x.status, x.spoken]), [["Cy", "What did Ben ship?", "answering", false], ["Ben", "And what is next?", "waiting", false]]);
  assert.match(agent.calls[0].req.data, /What is said is not being written down in this standup\./);

  await s.say(1, { t: "stopq", id: notes()[0].id });
  assert.deepEqual(agent.cancelled, [], "not theirs to stop");
  await s.say(2, { t: "stopq", id: notes()[0].id });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(agent.cancelled, ["t1"]);
  assert.deepEqual(notes().map((x) => x.status), ["stopped", "answering"], "the next one starts");
  await s.say(0, { t: "stopq", id: notes()[1].id });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(notes().map((x) => x.status), ["stopped", "stopped"]);

  agent.refuse = "Turn on “Read files with your agent” for Standup room in settings.";
  await s.say(0, { t: "q", text: "Anything?" });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([notes()[2].status, notes()[2].reason], ["failed", agent.refuse]);
  s.stop();

  // A Lobby from before agent tasks: the question fails with a reason, and nothing throws.
  const old = await session();
  await old.say(1, { t: "q", text: "Hello?" });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([note(old).status, note(old).reason], ["failed", "This Lobby cannot run agent tasks for microapps."]);
  old.stop();
});
