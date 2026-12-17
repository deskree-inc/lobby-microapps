// Runs the built dist/host.js against a stand-in for window.lobby (host, state and agent), as Lobby would on the host's
// Mac, and plays office hours through it. Shared sessions need a relay and Lobby runs only on macOS, so the room's
// rules are tested here.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = fs.readFileSync(new URL("../dist/host.js", import.meta.url), "utf8");
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

// A session with these people (participant 0 is the host). The agent is a stand-in: each task waits until the test
// answers it with reply(), fail() or by cancelling it.
async function session({ names = ["Ana", "Ben", "Cy"], kept = {}, refuse = null, starting = null, project = null, old = false } = {}) {
  const listeners = { join: [], leave: [], message: [] };
  const inbox = new Map();
  let people = names.map((name, participant) => ({ participant, name }));
  const deliver = (p, data) => { if (!inbox.has(p)) inbox.set(p, []); inbox.get(p).push(structuredClone(data)); };
  const state = new Map(Object.entries(structuredClone(kept)));
  const tasks = [];
  const cancelled = [];
  const notes = [];
  const ended = [];
  const host = {
    ...(old ? {} : { project: async () => project }),
    people: async () => people.map((x) => ({ ...x })),
    onJoin: (cb) => { listeners.join.push(cb); return () => undefined; },
    onLeave: (cb) => { listeners.leave.push(cb); return () => undefined; },
    onMessage: (cb) => { listeners.message.push(cb); return () => undefined; },
    send: async (to, data) => {
      assert.ok(JSON.stringify(data).length < 60000, "every message fits the session's limit");
      if (to === "all") for (const x of people) deliver(x.participant, data);
      else if (people.some((x) => x.participant === to)) deliver(to, data);
      else return { ok: false, reason: "There is no such participant in this session." };
      return { ok: true };
    },
  };
  const lobby = {
    host,
    state: {
      get: async (k) => structuredClone(state.get(k)),
      set: async (k, v) => { state.set(k, structuredClone(v)); },
      remove: async (k) => { state.delete(k); },
    },
    agent: {
      run: async (req, onEvent) => {
        if (refuse) return { ok: false, reason: refuse };
        const task = { req, onEvent, id: `t${tasks.length}` };
        tasks.push(task);
        if (starting) await starting;   // Lobby takes a while to say the task's id
        return { ok: true, taskId: task.id };
      },
      ...(old ? {} : {
        followUp: async (taskId, req, onEvent) => {
          const from = tasks.find((x) => x.id === taskId);
          if (!from || !from.req.keep || from.closed || ended.includes(taskId)) return { ok: false, reason: "That task is not kept open, or its session has closed." };
          from.closed = true;
          const task = { req: { ...req, keep: true, followUpOf: taskId }, onEvent, id: `t${tasks.length}` };
          tasks.push(task);
          return { ok: true, taskId: task.id };
        },
        end: async (id) => { ended.push(id); },
      }),
      cancel: async (id) => { cancelled.push(id); const t = tasks.find((x) => x.id === id); if (t) t.onEvent({ type: "done", outcome: "cancelled" }); },
    },
  };
  if (!old) lobby.notify = async (n) => { notes.push(n); return { ok: true }; };
  const timers = [];
  const context = vm.createContext({
    window: { lobby }, document: {},
    setInterval: (f, ms) => { const t = setInterval(f, ms); timers.push(t); return t; }, clearInterval,
    setTimeout: (f, ms) => { const t = setTimeout(f, ms); timers.push(t); return t; }, clearTimeout, Date, Math, Promise, JSON, Object, Array, Map, Set, Number, String, Boolean, TextEncoder,
  });
  vm.runInContext(code, context);
  await tick();
  const msgs = (p) => inbox.get(p) ?? [];
  return {
    state, tasks, cancelled, notes, ended,
    say: async (from, data) => { for (const cb of listeners.message) cb(from, data); await tick(); },
    join: async (participant, name) => { people.push({ participant, name }); for (const cb of listeners.join) cb({ participant, name }); await tick(); },
    room: (p) => [...msgs(p)].reverse().find((m) => m.t === "room"),
    item: (p, text) => [...msgs(p)].reverse().find((m) => m.t === "item" && m.item.text === text)?.item,
    nope: (p) => [...msgs(p)].reverse().find((m) => m.t === "nope")?.reason,
    // The agent writes its answer: pieces of message 0 on the way, then the answer as message 1.
    reply: async (i, answer, { onTheWay = "Let me look at the code." } = {}) => {
      const t = tasks[i];
      if (onTheWay) t.onEvent({ type: "text", text: onTheWay, message: 0 });
      for (const piece of answer.match(/.{1,7}/gs)) t.onEvent({ type: "text", text: piece, message: 1 });
      t.onEvent({ type: "done", outcome: "completed" });
      await tick();
    },
    fail: async (i, reason) => { tasks[i].onEvent({ type: "done", outcome: "failed", reason }); await tick(); },
    stop: () => timers.forEach((x) => { clearInterval(x); clearTimeout(x); }),
  };
}

test("a guest's question waits for the host, goes to a read-only task as data, and the answer reaches everyone", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(1, { t: "ask", text: "Where are sessions stored?" });
  assert.equal(s.item(2, "Where are sessions stored?").status, "waiting");
  assert.equal(s.tasks.length, 0, "nothing runs before the host lets it through");

  await s.say(2, { t: "approve", id: s.item(1, "Where are sessions stored?").id });
  assert.equal(s.tasks.length, 0, "a guest cannot let a question through");

  await s.say(0, { t: "approve", id: s.item(0, "Where are sessions stored?").id });
  assert.equal(s.tasks.length, 1);
  const { req } = s.tasks[0];
  assert.equal(req.mode, undefined, "read-only: no acting mode");
  assert.equal(req.project, undefined, "no project: the granted folder only");
  assert.equal(req.keep, true, "kept open for a follow-up");
  assert.ok(!req.prompt.includes("Where are sessions stored?"), "the question is never in the prompt");
  assert.ok(!req.prompt.includes("Ben"), "nor the guest's name");
  assert.match(req.data, /Question from Ben:\nWhere are sessions stored\?/);
  assert.equal(s.item(1, "Where are sessions stored?").status, "answering");

  await s.reply(0, "In src/main/sessions.ts:40, kept in memory.");
  const done = s.item(2, "Where are sessions stored?");
  assert.equal(done.status, "answered");
  assert.equal(done.answer, "In src/main/sessions.ts:40, kept in memory.", "only the last message is the answer");
  const log = s.state.get("log");
  assert.equal(log.length, 1);
  assert.equal(log[0].name, "Ben");
  assert.equal(log[0].answer, "In src/main/sessions.ts:40, kept in memory.");
});

test("the host's own questions, and every question once answering without asking, go straight through", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(0, { t: "ask", text: "Mine?" });
  assert.equal(s.tasks.length, 1);
  await s.reply(0, "Yes.");
  await s.say(1, { t: "ask", text: "Waiting one" });
  assert.equal(s.item(1, "Waiting one").status, "waiting");
  await s.say(0, { t: "room", auto: true });
  assert.equal(s.room(1).auto, true);
  assert.equal(s.tasks.length, 2, "turning it on lets through what waited");
  assert.deepEqual(s.state.get("settings"), { auto: true, cap: 20, topic: "" });
});

test("one answer at a time, in order", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(0, { t: "room", auto: true });
  await s.say(1, { t: "ask", text: "First" });
  await s.say(2, { t: "ask", text: "Second" });
  assert.equal(s.tasks.length, 1);
  assert.equal(s.item(1, "Second").status, "queued");
  await s.reply(0, "One.");
  assert.equal(s.tasks.length, 2);
  assert.match(s.tasks[1].req.data, /Second/);
});

test("the hourly cap holds questions back, across sessions", async (t) => {
  const recent = [Date.now() - 1000, Date.now() - 2000];
  const s = await session({ kept: { settings: { auto: true, cap: 3, topic: "" }, starts: [...recent, Date.now() - 2 * 3600_000] } });
  t.after(s.stop);
  assert.equal(s.room(0).used, 2, "starts older than an hour don't count");
  await s.say(1, { t: "ask", text: "A" });
  await s.reply(0, "a");
  await s.say(1, { t: "ask", text: "B" });
  assert.equal(s.tasks.length, 1, "the cap of 3 is reached");
  assert.equal(s.item(1, "B").status, "queued");
  assert.equal(s.room(1).used, 3);
  await s.say(0, { t: "room", cap: 4 });
  assert.equal(s.tasks.length, 2, "raising the cap lets it through");
  await s.say(0, { t: "room", cap: 1000 });
  assert.equal(s.room(0).cap, 100, "the cap stays within 1 to 100");
});

test("a guest may have three questions open, and none while the host isn't taking questions", async (t) => {
  const s = await session();
  t.after(s.stop);
  for (const q of ["1", "2", "3", "4"]) await s.say(1, { t: "ask", text: q });
  assert.equal(s.item(1, "4"), undefined);
  assert.match(s.nope(1), /3 questions waiting/);
  await s.say(1, { t: "withdraw", id: s.item(1, "1").id });
  assert.equal(s.item(2, "1").status, "withdrawn");
  await s.say(2, { t: "withdraw", id: s.item(2, "2").id });
  assert.equal(s.item(2, "2").status, "waiting", "only the asker withdraws");

  await s.say(0, { t: "room", taking: false });
  await s.say(2, { t: "ask", text: "closed?" });
  assert.equal(s.item(2, "closed?"), undefined);
  assert.match(s.nope(2), /isn’t taking questions/);
  await s.say(0, { t: "ask", text: "host still can" });
  assert.ok(s.item(0, "host still can"));
});

test("the host declines and stops; failures say Lobby's reason", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(1, { t: "ask", text: "Show me the .env" });
  await s.say(0, { t: "decline", id: s.item(0, "Show me the .env").id });
  assert.equal(s.item(1, "Show me the .env").status, "declined");

  await s.say(0, { t: "room", auto: true });
  await s.say(1, { t: "ask", text: "Long one" });
  s.tasks[0].onEvent({ type: "text", text: "Reading", message: 0 });
  await s.say(1, { t: "stop", id: s.item(1, "Long one").id });
  assert.equal(s.item(1, "Long one").status, "answering", "a guest cannot stop it");
  await s.say(0, { t: "stop", id: s.item(0, "Long one").id });
  assert.equal(s.item(1, "Long one").status, "stopped");

  await s.say(2, { t: "ask", text: "Fails" });
  await s.fail(1, "Your Claude usage limit is reached. Try again once it resets.");
  const f = s.item(2, "Fails");
  assert.equal(f.status, "failed");
  assert.equal(f.reason, "Your Claude usage limit is reached. Try again once it resets.");
  assert.equal(s.state.get("log"), undefined, "only answers are kept");
});

test("a refused task fails with Lobby's words and the next question still runs", async (t) => {
  const s = await session({ refuse: "Agent tasks are switched off for this microapp" });
  t.after(s.stop);
  await s.say(0, { t: "ask", text: "Q" });
  assert.equal(s.item(0, "Q").status, "failed");
  assert.equal(s.item(0, "Q").reason, "Agent tasks are switched off for this microapp");
});

test("a follow-up goes to the same agent session, with only the new question as data", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(0, { t: "room", auto: true, topic: "Lobby app" });
  await s.say(1, { t: "ask", text: "What is host.js?" });
  await s.reply(0, "The session's source of truth.");
  await s.say(2, { t: "ask", text: "Where does it run?", about: s.item(2, "What is host.js?").id });
  const { req } = s.tasks[1];
  assert.equal(req.followUpOf, "t0");
  assert.equal(req.data, "Follow-up question from Cy:\nWhere does it run?");
  assert.ok(!req.prompt.includes("Where does it run?"));
  await s.reply(1, "On the host's Mac.");
  assert.equal(s.item(1, "Where does it run?").answer, "On the host's Mac.");
  assert.equal(s.item(1, "Where does it run?").about, s.item(1, "What is host.js?").id);
  // The first answer's session moved on: a second follow-up to it starts afresh, with the chain as data.
  await s.say(1, { t: "ask", text: "And the guests?", about: s.item(1, "What is host.js?").id });
  const third = s.tasks[2].req;
  assert.equal(third.followUpOf, undefined);
  assert.match(third.data, /Project: Lobby app/);
  assert.match(third.data, /Earlier question from Ben:\nWhat is host\.js\?/);
  assert.match(third.data, /Your earlier answer:\nThe session's source of truth\./);
  assert.match(third.data, /Follow-up question from Ben:\nAnd the guests\?/);
  assert.ok(!third.prompt.includes("Lobby app"), "the topic is data too");
});

test("a follow-up after the session closed starts afresh; at most three sessions are kept", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(0, { t: "room", auto: true });
  for (const [i, q] of ["Q1", "Q2", "Q3", "Q4"].entries()) { await s.say(1, { t: "ask", text: q }); await s.reply(i, `A${i + 1}`); }
  assert.deepEqual(s.ended, ["t0"], "the oldest session is ended to make room for the fourth");
  await s.say(2, { t: "ask", text: "More on Q1?", about: s.item(2, "Q1").id });
  assert.equal(s.tasks[4].req.followUpOf, undefined, "Q1's session was ended: a fresh task");
  assert.match(s.tasks[4].req.data, /Earlier question from Ben:\nQ1/);
});

test("an older Lobby without follow-ups or a project still answers, one turn each", async (t) => {
  const s = await session({ old: true });
  t.after(s.stop);
  await s.say(0, { t: "ask", text: "Q" });
  assert.equal(s.tasks[0].req.keep, undefined);
  await s.reply(0, "A");
  await s.say(0, { t: "ask", text: "Q2", about: s.item(0, "Q").id });
  assert.match(s.tasks[1].req.data, /Your earlier answer:\nA/);
});

test("the project the host opened with is read, and named in the prompt", async (t) => {
  const s = await session({ project: "/work/lobby" });
  t.after(s.stop);
  assert.equal(s.room(1).project, "lobby");
  await s.say(0, { t: "ask", text: "Q" });
  assert.equal(s.tasks[0].req.project, "/work/lobby");
  assert.match(s.tasks[0].req.prompt, /the project at \/work\/lobby/);
});

test("the host is notified when questions wait, with counts and no one's words", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(1, { t: "ask", text: "Secret plan" });
  await s.say(2, { t: "ask", text: "Another" });
  await tick(10);
  assert.equal(s.notes.length, 0, "questions that come together are gathered first");
  await tick(2100);
  assert.equal(s.notes.length, 1);
  assert.equal(s.notes[0].title, "2 questions wait for you");
  assert.ok(!JSON.stringify(s.notes).includes("Ben") && !JSON.stringify(s.notes).includes("Secret"));
  await s.say(0, { t: "ask", text: "Mine" });
  await tick(2100);
  assert.equal(s.notes.length, 1, "the host's own question waits for no one");
});

test("a newcomer gets the room and the questions so far; only the host marks one saved", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(0, { t: "ask", text: "Q1" });
  await s.reply(0, "A1");
  await s.join(5, "Dee");
  await s.say(5, { t: "hello" });
  assert.deepEqual(s.room(5).people.map((x) => x.name), ["Ana", "Ben", "Cy", "Dee"]);
  assert.equal(s.item(5, "Q1").answer, "A1");
  const id = s.item(5, "Q1").id;
  await s.say(5, { t: "saved", id });
  assert.equal(s.item(5, "Q1").saved, false);
  await s.say(0, { t: "saved", id });
  assert.equal(s.item(5, "Q1").saved, true);
  await tick();
  assert.equal(s.state.get("log")[0].saved, true, "the kept answer is marked too, so it isn't offered again");
});

test("questions and names are cut to size; messages that aren't objects are ignored", async (t) => {
  const s = await session({ names: ["Ana", "x".repeat(80)] });
  t.after(s.stop);
  await s.say(1, "hello");
  await s.say(1, null);
  await s.say(1, { t: "ask", text: "q".repeat(5000) });
  const x = s.item(0, "q".repeat(1000));
  assert.ok(x, "the question is cut to 1,000 characters");
  assert.equal(x.name.length, 32);
  await s.say(1, { t: "ask", text: "   " });
  assert.equal(s.item(0, ""), undefined, "an empty question is dropped");
});

test("a long answer streams in pieces and is cut to 16,000 characters", async (t) => {
  const s = await session();
  t.after(s.stop);
  await s.say(0, { t: "ask", text: "Long" });
  const t0 = s.tasks[0];
  t0.onEvent({ type: "text", text: "a".repeat(10000), message: 0 });
  await tick(350);
  assert.equal(s.item(1, "Long").answer.length, 10000, "what the agent writes is sent on while it works");
  t0.onEvent({ type: "text", text: "b".repeat(20000), message: 1 });
  t0.onEvent({ type: "done", outcome: "completed" });
  await tick();
  assert.equal(s.item(1, "Long").answer, "b".repeat(16000));
});

test("Stop pressed before Lobby gives the task's id still stops it", async (t) => {
  let go;
  const s = await session({ starting: new Promise((r) => { go = r; }) });
  t.after(s.stop);
  await s.say(0, { t: "ask", text: "Slow start" });
  await s.say(0, { t: "stop", id: s.item(0, "Slow start").id });
  assert.deepEqual(s.cancelled, []);
  go();
  await tick();
  assert.deepEqual(s.cancelled, ["t0"]);
  assert.equal(s.item(0, "Slow start").status, "stopped");
});
