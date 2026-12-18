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
  assert.equal(s.room().order.at(-1), 7);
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

  // Someone who arrives gets what was said before, without the half-said line.
  await s.join(3, "Di");
  await s.say(3, { t: "ask" });
  assert.deepEqual(s.got(3).filter((m) => m.t === "heard").flatMap((m) => m.lines.map((l) => [l.name, l.live])), [["Ben", false], ["Cy", false]]);

  // A new standup starts with nothing said.
  await s.say(0, { t: "start", seconds: 60, shuffle: false });
  await s.say(0, { t: "end" });
  await s.say(0, { t: "again" });
  await s.join(4, "Eli");
  await s.say(4, { t: "ask" });
  assert.equal(s.got(4).filter((m) => m.t === "heard").length, 0);
  s.stop();
});

test("saying its name asks the host's agent: the question in the same breath or the next, and never in the prompt", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben", "Cy"], { agent });
  await s.say(1, { t: "update", text: "Fixed the export." });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  let n = 0;
  const line = (p, text) => s.say(0, { t: "line", id: `l${++n}`, p, text, live: false });
  await line(1, "Lobby crashed again on my Mac.");
  await line(1, "I told the lobby team, okay.");
  assert.equal(agent.calls.length, 0, "its name inside a sentence is not a call");

  await line(1, "That is all from me. Hey Lobby, what is blocking Cy?");
  assert.equal(agent.calls.length, 1);
  const first = agent.calls[0];
  assert.deepEqual([first.kind, first.req.keep, "project" in first.req], ["run", true, false]);
  assert.match(first.req.data, /Written update from Ben:\nFixed the export\./);
  assert.match(first.req.data, /What was said:\nBen: Lobby crashed again on my Mac\. I told the lobby team, okay\. That is all from me\. Hey Lobby, what is blocking Cy\?/);
  assert.match(first.req.data, /Question from Ben, asked aloud:\nwhat is blocking Cy\?$/);
  assert.doesNotMatch(first.req.prompt, /blocking|Ben|Cy|export/, "teammates' words stay out of the prompt");
  assert.deepEqual([note(s, 2).status, note(s, 2).spoken, note(s, 2).fromName], ["answering", true, "Ben"]);

  // What the agent says while it reads is not the answer; its last message is.
  first.on({ type: "text", text: "Reading the standup.", message: 0 });
  first.on({ type: "text", text: "Nothing blocks Cy. ", message: 1 });
  first.on({ type: "text", text: "Ben fixed the export.", message: 1 });
  first.on({ type: "done", outcome: "completed" });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([note(s, 2).status, note(s, 2).answer], ["answered", "Nothing blocks Cy. Ben fixed the export."]);

  // Only its name, then the question: the next thing that person says is asked, on the agent's same session, with
  // only what was said since.
  await line(2, "Okay Lobby.");
  await line(1, "Not a question for it.");
  assert.equal(agent.calls.length, 1, "someone else's words are not the question");
  await line(2, "Who has not spoken yet?");
  assert.equal(agent.calls.length, 2);
  const second = agent.calls[1];
  assert.deepEqual([second.kind, second.after], ["followUp", "t1"]);
  assert.match(second.req.data, /What was said since your last answer:\nCy: Okay Lobby\.\n\nBen: Not a question for it\.\n\nCy: Who has not spoken yet\?/);
  assert.doesNotMatch(second.req.data, /crashed again/);
  assert.match(second.req.data, /Question from Cy, asked aloud:\nWho has not spoken yet\?$/);
  s.stop();
});

test("a question asked aloud is taken when its asker has stopped talking, with every part of it", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent, pauseMs: 60 });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  let n = 0;
  const line = (p, text, live = false) => s.say(0, { t: "line", id: live ? "live" : `l${++n}`, p, text, live });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // A breath mid-sentence ends a line; the question is not taken until they have been quiet.
  await line(1, "Hey Lobby, who is blocked");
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
  await line(0, "Lobby, what about");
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

test("asked aloud, the agent's own few words about the question go out the moment they are written, apart from the answer", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  let n = 0;
  const line = (p, text) => s.say(0, { t: "line", id: `l${++n}`, p, text, live: false });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const notes = () => s.got(1).filter((m) => m.t === "note").map((m) => m.note);

  // The reaction is a short first line; it is sent as soon as its line ends, before any of the answer.
  await line(1, "Hey Lobby, is the staging database back?");
  const first = agent.calls[0];
  first.on({ type: "text", text: "The staging data", message: 0 });
  await tick();
  assert.equal(notes().some((x) => x.react || x.answer), false, "half a line is neither yet");
  first.on({ type: "text", text: "base, let me look.\n\nNot yet. ", message: 0 });
  await tick();
  assert.deepEqual([note(s, 1).status, note(s, 1).react], ["answering", "The staging database, let me look."]);
  first.on({ type: "text", text: "Ben restarts it after this.", message: 0 });
  first.on({ type: "done", outcome: "completed" });
  await tick();
  assert.deepEqual([note(s, 1).status, note(s, 1).react, note(s, 1).answer], ["answered", "The staging database, let me look.", "Not yet. Ben restarts it after this."]);

  // It reacts, reads, then answers in a later message: the reaction stays, and the later message is the answer.
  await line(1, "Lobby, which tests still fail?");
  const second = agent.calls[1];
  second.on({ type: "text", text: "Failing tests, digging in.\n\nReading the code.", message: 0 });
  second.on({ type: "text", text: "Two, both in billing.", message: 2 });
  second.on({ type: "done", outcome: "completed" });
  await tick();
  assert.deepEqual([note(s, 1).react, note(s, 1).answer], ["Failing tests, digging in.", "Two, both in billing."]);

  // A reply of one line is the answer, with no reaction; so is a long first line.
  await line(1, "Lobby, thanks for that, can you hear me?");
  agent.calls[2].on({ type: "text", text: "Loud and clear!", message: 0 });
  agent.calls[2].on({ type: "done", outcome: "completed" });
  await tick();
  assert.deepEqual([note(s, 1).react, note(s, 1).answer], [undefined, "Loud and clear!"]);
  await line(1, "Lobby, what is left?");
  agent.calls[3].on({ type: "text", text: "Two things are left before the release can go out today, the tests and the notes.\nWant the detail?", message: 0 });
  agent.calls[3].on({ type: "done", outcome: "completed" });
  await tick();
  assert.deepEqual([note(s, 1).react, note(s, 1).answer], [undefined, "Two things are left before the release can go out today, the tests and the notes.\nWant the detail?"]);

  // A typed question is answered as before: its first line is part of the answer.
  await s.say(1, { t: "q", text: "Who is blocked?" });
  agent.calls[4].on({ type: "text", text: "Nobody.\n\nAll clear.", message: 0 });
  agent.calls[4].on({ type: "done", outcome: "completed" });
  await tick();
  assert.deepEqual([note(s, 1).react, note(s, 1).answer], [undefined, "Nobody.\n\nAll clear."]);
  s.stop();
});

test("asked aloud, it answers to be heard: short, one next step, more on \"go on\"; typed, it answers to be read", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  let n = 0;
  const line = (p, text) => s.say(0, { t: "line", id: `l${++n}`, p, text, live: false });
  const finish = async (call, text) => { call.on({ type: "text", text, message: 0 }); call.on({ type: "done", outcome: "completed" }); await new Promise((r) => setTimeout(r, 0)); };

  await line(1, "Hey Lobby, what is blocking the release?");
  const spoken = agent.calls[0].req.prompt;
  assert.match(spoken, /a voice says your reply to the room/);
  assert.match(spoken, /Open with a reaction on a line of its own: three to eight words/);
  assert.match(spoken, /never the answer itself/);
  assert.match(spoken, /about 30 words at most/);
  assert.match(spoken, /the one next step and who takes it/);
  assert.match(spoken, /No lists, markdown, code, file paths or symbols/);
  assert.match(spoken, /end with "Want the detail\?"/);
  assert.doesNotMatch(spoken, /120 words|path:line/);
  await finish(agent.calls[0], "Staging is down, so the invoice test cannot run. Ben restarts it after this. Want the detail?");

  // Right after it has said the answer, a few words from anyone ask for more, with no name; other talk does not.
  await line(0, "Okay, moving on to Ben.");
  assert.equal(agent.calls.length, 1);
  await line(0, "Yes please.");
  assert.equal(agent.calls.length, 2);
  assert.match(agent.calls[1].req.data, /Question from Ana, asked aloud:\nSay more about your last answer\.$/);
  assert.match(agent.calls[1].req.prompt, /asked to say more, to expand or to go on, give the detail of your last answer in about 80 words at most/);
  await finish(agent.calls[1], "The database went down at nine.");
  // The offer is taken once, and it lapses: the same words later are just talk.
  await s.say(0, { t: "line", id: "late", p: 1, text: "Go on.", live: false });
  assert.equal(agent.calls.length, 3, "still within a few seconds of the second answer");
  await finish(agent.calls[2], "That is everything.");

  // Typed, the same agent is told to write for reading.
  await s.say(1, { t: "q", text: "Which file sets the timeout?" });
  const typed = agent.calls[3].req.prompt;
  assert.match(typed, /This question was typed, and everyone reads your answer/);
  assert.match(typed, /120 words/);
  assert.match(typed, /path:line/);
  assert.doesNotMatch(typed, /a voice says your answer/);
  s.stop();
});

test("a few words need no thinking: thanks and hello are answered at once, and stop ends what it is answering", async () => {
  const agent = agentStub();
  const s = await session(["Ana", "Ben"], { agent });
  await s.say(0, { t: "scribe", on: true, name: "Lobby" });
  let n = 0;
  const line = (p, text) => s.say(0, { t: "line", id: `l${++n}`, p, text, live: false });
  const last = () => s.got(1).filter((m) => m.t === "note").at(-1).note;

  await line(1, "Hey Lobby, thanks.");
  assert.deepEqual([last().fromName, last().text, last().answer, last().status, last().spoken], ["Ben", "thanks.", "Anytime.", "answered", true]);
  await line(0, "Thanks, Lobby!");
  assert.deepEqual([last().fromName, last().answer], ["Ana", "Anytime."]);
  await line(1, "Okay Lobby.");
  await line(1, "Can you hear us?");
  assert.equal(last().answer, "I’m here.");
  assert.equal(agent.calls.length, 0, "none of it reached the agent");
  await line(1, "Thanks for the update, Ana.");
  assert.equal(last().answer, "I’m here.", "thanks to a person is not for it");

  // Written down with no comma after its name, as speech often is: a question or a request still reaches it.
  await line(1, "Lobby thanks");
  assert.deepEqual([last().text, last().answer], ["thanks", "Anytime."]);
  await line(0, "Lobby who is blocked today");
  assert.equal(agent.calls.length, 1);
  assert.deepEqual([last().fromName, last().text, last().spoken], ["Ana", "who is blocked today", true]);
  agent.calls[0].on({ type: "text", text: "Nobody.", message: 1 });
  agent.calls[0].on({ type: "done", outcome: "completed" });
  await new Promise((r) => setTimeout(r, 0));
  for (const said of ["Lobby is down again.", "Lobby crashed on my Mac.", "Lobby does not start.", "The lobby who knows."]) await line(1, said);
  assert.equal(agent.calls.length, 1, "its name in a sentence is not a call");

  // It answers to what it is as well as to its name.
  await line(1, "Hey note taker, are you there?");
  assert.deepEqual([last().text, last().answer], ["are you there?", "I’m here."]);
  await line(0, "Notetaker, thanks.");
  assert.deepEqual([last().fromName, last().answer], ["Ana", "Anytime."]);
  await line(1, "Thank you, note taker.");
  assert.deepEqual([last().fromName, last().answer], ["Ben", "Anytime."]);
  await line(1, "The note taker is there.");
  await line(1, "Our note taker crashed.");
  assert.equal(agent.calls.length, 1, "talking about it is not a call");

  // Stop: the answer being written is cancelled, and it says so in a word.
  await line(1, "Hey Lobby, summarize everything that was said so far.");
  assert.equal(agent.calls.length, 2);
  const asked = s.got(1).filter((m) => m.t === "note").at(-1).note.id;
  await line(0, "Lobby, stop.");
  assert.deepEqual(agent.cancelled, ["t2"]);
  assert.deepEqual([last().text, last().answer, last().status], ["stop.", "Okay.", "answered"]);
  agent.calls[1].on({ type: "done", outcome: "cancelled" });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(s.got(1).filter((m) => m.t === "note" && m.note.id === asked).at(-1).note.status, "stopped");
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
