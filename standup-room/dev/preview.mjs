// A preview of the page outside Lobby, for looking at a change in a browser and for the browser tests: dist/ under the
// content security policy and sandbox Lobby serves it with, Lobby's design files under /_lobby/, and a stand-in for
// window.lobby. Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for
// `npm run check` (default ../../lobby/apps/lobby).
//   /page.html                     you host, with four made-up people who share updates and take their turns
//   /page.html?as=guest            you joined; a made-up host runs the standup
//   /page.html?as=none             not in a session, with one standup kept
//   /widget.html                   the board widget, with the same choices (?as=none for no standup)
//   /page.html?room=x              you host room x with nobody made up; other tabs of the same browser join it with
//   /page.html?room=x&you=1&name=Theo    as a real second person: messages cross tabs, so the voice call is a real one
//   &heard=no                      the made-up people say nothing, so the note taker has no transcript
//   &agent=off                     the stand-in agent refuses, as Lobby does with its switch off
//   &speech=missing | off | none   speech to text with no model yet, with its switch off, or in a Lobby without it
//   &voice=missing | none          its voice not on this Mac yet, or a Lobby that cannot speak
//   &screens=1,2                   the made-up people 1 and 2 (Theo, Priya) show their screens, once you are in the call
//   &door=Maya,Ravi                these people knock while you host; with as=guest, &door=1 has you wait at the door
//                                  until the made-up host lets you in, 4 seconds later
//   &folder=no | picked            a Lobby that cannot give a page a folder, or a folder already picked with one
//                                  standup in it; otherwise no folder is picked yet and picking one works
//   &team=<name>                   the team's folder is picked; tabs with the same name share it, as over a drive
//   &noting=yes                    transcription is on already when the host's page asks for the room, as after a reload
//   &display=blocked               showing your own screen is refused, as Lobby does today; otherwise you show a made-up one
// Its voice is a stand-in too: a tone as long as the words would take. With SPEECH_VOICE (the voice's folder) set
// beside SPEECH_PROGRAM, the real program speaks.
// Speech to text is a stand-in too: each voice the host's page gives it "says" a made-up line for every second of
// sound. With SPEECH_PROGRAM (Lobby's lobby-speech) and SPEECH_MODEL (the model's folder) set, the real program
// writes down the audio instead, so the page's whole path can be tried with a real voice.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4397), own = `http://localhost:${port}`;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
// The page declares the microphone, so Lobby gives it allow-same-origin too; the widget gets it only here, where the
// stand-in's team folder is kept in localStorage.
const POLICY = `default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own} data: blob:; font-src ${own}; connect-src ${own}; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts allow-same-origin`;

// --- the real speech program, when this server was given one ---------------------------------------------------
const speechProgram = process.env.SPEECH_PROGRAM, speechModel = process.env.SPEECH_MODEL;
const speechReal = Boolean(speechProgram && speechModel);
let helper, nextStream = 0;
const listeners = new Map();   // tab -> the response its lines are written to
const streamTab = new Map();   // stream -> the tab that opened it
const frame = (kind, body) => { const head = Buffer.alloc(5); head.write(kind, 0, "latin1"); head.writeUInt32LE(body.length, 1); return Buffer.concat([head, body]); };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
function program() {
  if (helper) return helper;
  helper = spawn(speechProgram, [speechModel, "5"], { stdio: ["pipe", "pipe", "inherit"], env: {} });
  let rest = "";
  helper.stdout.on("data", (chunk) => {
    const parts = (rest + chunk).split("\n");
    rest = parts.pop();
    for (const text of parts) {
      let m;
      try { m = JSON.parse(text); } catch { continue; }
      const to = listeners.get(streamTab.get(m.s));
      if (m.t === "line" && to) to.write("data: " + JSON.stringify({ line: { stream: m.s, line: m.n, text: m.text.trim(), final: m.final, startMs: Math.round(m.start * 1000), durationMs: Math.round(m.duration * 1000) } }) + "\n\n");
    }
  });
  helper.on("exit", () => { helper = undefined; });
  return helper;
}
// The same program in its speaking mode, when a voice was given.
const speechVoice = process.env.SPEECH_VOICE;
const voiceReal = Boolean(speechProgram && speechVoice);
let talker, nextSay = 0;
const sayOf = new Map();       // the program's say number -> { tab, say }
function voiceProgram() {
  if (talker) return talker;
  talker = spawn(speechProgram, ["speak", speechVoice, "0.6"], { stdio: ["pipe", "pipe", "inherit"], env: {} });
  let rest = "";
  talker.stdout.on("data", (chunk) => {
    const parts = (rest + chunk).split("\n");
    rest = parts.pop();
    for (const text of parts) {
      let m;
      try { m = JSON.parse(text); } catch { continue; }
      const who = sayOf.get(m.id);
      const to = who && listeners.get(who.tab);
      if (!to) continue;
      if (m.t === "sound") to.write("data: " + JSON.stringify({ sound: { say: who.say, rate: m.rate, pcm: m.pcm } }) + "\n\n");
      else if (m.t === "said" || m.t === "unsaid") { sayOf.delete(m.id); to.write("data: " + JSON.stringify({ said: { say: who.say, ok: m.t === "said", ...(m.reason ? { reason: m.reason } : {}) } }) + "\n\n"); }
    }
  });
  talker.on("exit", () => { talker = undefined; });
  return talker;
}
process.on("exit", () => { helper?.kill(); talker?.kill(); });
const bodyOf = (req) => new Promise((resolve) => { const all = []; req.on("data", (c) => all.push(c)); req.on("end", () => resolve(Buffer.concat(all))); });
async function speechCall(url, req, res) {
  const tab = url.searchParams.get("tab"), stream = Number(url.searchParams.get("stream"));
  const json = (v) => { res.writeHead(200, { "content-type": TYPES[".json"] }); res.end(JSON.stringify(v)); };
  switch (url.pathname) {
    case "/_speech/events":
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      listeners.set(tab, res);
      req.on("close", () => { if (listeners.get(tab) === res) listeners.delete(tab); for (const [s, t] of streamTab) if (t === tab) { helper?.stdin.write(frame("C", u32(s))); streamTab.delete(s); } });
      return res.write(": open\n\n");
    case "/_speech/open": { const s = ++nextStream; streamTab.set(s, tab); program().stdin.write(frame("O", u32(s))); return json({ ok: true, stream: s }); }
    case "/_speech/audio": { const audio = await bodyOf(req); if (streamTab.get(stream) === tab) program().stdin.write(frame("A", Buffer.concat([u32(stream), audio]))); return json({}); }
    case "/_speech/terms": { const terms = await bodyOf(req); program().stdin.write(frame("T", terms)); return json({ ok: true }); }
    case "/_speech/say": {
      const text = (await bodyOf(req)).toString("utf8").replace(/\s+/g, " ").trim();
      const id = ++nextSay;
      sayOf.set(id, { tab, say: Number(url.searchParams.get("say")) });
      voiceProgram().stdin.write(frame("S", Buffer.concat([u32(id), Buffer.from("harper\n" + text, "utf8")])));
      return json({ ok: true });
    }
    case "/_speech/hush": { if ([...sayOf.values()].some((s) => s.tab === tab)) talker?.stdin.write(frame("H", Buffer.alloc(0))); return json({}); }
    case "/_speech/close": { if (streamTab.get(stream) === tab) helper?.stdin.write(frame("C", u32(stream))); return json({}); }
    default: res.writeHead(404); return res.end();
  }
}

const stub = `
const q = new URLSearchParams(location.search);
const roomName = q.get("room");
const as = q.get("as") ?? "host";
const you = roomName ? Number(q.get("you") ?? 0) : as === "guest" ? 3 : 0;
const later = (f, ms = 0) => setTimeout(f, ms);
const toHost = [], toPage = [], onJoin = [], onLeave = [], onChange = [];
const kept = new Map(as === "none" ? [["past", [{ id: "a-1", at: Date.now() - 86400000, took: 372000,
  people: [{ name: "Maya", update: "Shipped the invoice export.", took: 80000 }, { name: "Theo", update: "Passkey sign-in is in review.", took: 95000 }],
  items: [{ kind: "blocker", from: "Theo", to: "", text: "Waiting on the staging database." }] }]]] : []);
window.previewCalls = [];
// A stand-in for the folder the person picks: its files in a Map the tests can read, by path inside the folder.
const folderIs = q.get("folder");
window.previewFiles = new Map(folderIs === "picked" ? [
  ["2026-11-03 09.30 Daily meeting/summary.md", "# Daily meeting\\nTuesday, November 3, 2026, 9:30 AM (4:10)\\n\\n## Action items\\n- **Maya:** Send the invoice export for review.\\n"],
  ["2026-11-03 09.30 Daily meeting/transcript.md", "# Transcript: Daily meeting\\nTuesday, November 3, 2026, 9:30 AM (4:10)\\n\\n**Maya:** The invoice export is done.\\n"],
  ["2026-11-03 09.30 Daily meeting/tasks.md", "# Tasks: Daily meeting\\nTuesday, November 3, 2026, 9:30 AM (4:10)\\n\\n- [ ] Blocker, Theo: Waiting on the staging database.\\n"],
] : []);
let folderReady = folderIs === "picked";
// The team's folder is the second one. Its files are kept by the browser, so tabs with the same ?team=<name> share
// them as teammates share a drive. previewTeam.offline() is a Mac whose drive lost its connection: it sees what it had.
const team = q.get("team");
const teamKey = "team-" + team;
let teamReady = team !== null;
let teamHeld = null;
window.previewTeam = {
  read: () => teamHeld ?? JSON.parse(localStorage.getItem(teamKey) ?? "{}"),
  write: (f) => { if (teamHeld) teamHeld = f; else localStorage.setItem(teamKey, JSON.stringify(f)); },
  offline: () => { teamHeld = JSON.parse(localStorage.getItem(teamKey) ?? "{}"); },
  // Back online: the drive brings what others wrote, and takes what this Mac wrote.
  online: () => { const mine = teamHeld ?? {}; teamHeld = null; const all = window.previewTeam.read(); for (const [p, f] of Object.entries(mine)) if (!all[p] || all[p].at < f.at) all[p] = f; window.previewTeam.write(all); },
};
const needFolder = (i = 0) => { if (!(i === 1 ? teamReady : folderReady)) throw new Error("This folder is not picked yet."); };
const folders = folderIs === "no" ? undefined : {
  list: async () => [{ index: 0, purpose: "where your standups are saved", write: true, ready: folderReady, name: folderReady ? "Standups" : null },
    { index: 1, purpose: "the folder your team shares", write: true, ready: teamReady, name: teamReady ? "Team standups" : null }],
  pick: async (i) => { if (i === 1) teamReady = true; else folderReady = true; return { ok: true }; },
  entries: async (i, dir = "") => {
    needFolder(i);
    if (i === 1) {
      const here = Object.entries(window.previewTeam.read()).filter(([p]) => p.startsWith(dir + "/"));
      if (here.length === 0) throw new Error("There is no folder at that path.");
      return here.map(([p, f]) => ({ name: p.slice(dir.length + 1), kind: "file", size: f.text.length, modified: f.at }));
    }
    const under = dir ? dir + "/" : "", seen = new Map();
    for (const [path, text] of window.previewFiles) {
      if (!path.startsWith(under)) continue;
      const [first, ...more] = path.slice(under.length).split("/");
      if (!seen.has(first)) seen.set(first, { name: first, kind: more.length ? "folder" : "file", size: more.length ? 0 : text.length, modified: Date.now() });
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  },
  read: async (i, path) => { needFolder(i); if (i === 1) { const f = window.previewTeam.read()[path]; if (!f) throw new Error("There is no such file."); return f.text; } if (!window.previewFiles.has(path)) throw new Error("There is no such file."); return window.previewFiles.get(path); },
  write: async (i, path, data) => { needFolder(i); if (i === 1) return window.previewTeam.write({ ...window.previewTeam.read(), [path]: { text: String(data), at: Date.now() } }); window.previewFiles.set(path, String(data)); },
};
let people = roomName
  ? [{ participant: you, name: q.get("name") ?? (you === 0 ? "Alex" : "Guest " + you) }]
  : [{ participant: 0, name: as === "guest" ? "Maya" : "Alex" }, { participant: 1, name: "Theo" }, { participant: 2, name: "Priya" }, { participant: 3, name: as === "guest" ? "Alex" : "Sam" }, { participant: 4, name: "Jun" }];
// At the door as a guest: you are not in the session's list when host.js starts, and knock a moment later.
const knock = as === "guest" && q.get("door") === "1";
const knocker = knock ? people.find((p) => p.participant === you) : null;
if (knock) people = people.filter((p) => p.participant !== you);
let now = as === "none" ? undefined : { role: you === 0 ? "host" : "guest", you, state: "live", people, path: "direct" };
const changed = () => { if (now) now = { ...now, people: [...people] }; onChange.forEach((cb) => cb(now)); };

// With a room name, tabs of one browser are the Macs of a session: the host's tab runs host.js and the others reach
// it over a BroadcastChannel, which stands in for Lobby's relay.
const wire = roomName ? new BroadcastChannel("standup-" + roomName) : null;
const isHost = you === 0;
if (wire) wire.onmessage = (e) => {
  const m = e.data;
  if (isHost) {
    if (m.k === "hello" && !people.some((p) => p.participant === m.p)) { people.push({ participant: m.p, name: m.name }); onJoin.forEach((cb) => cb({ participant: m.p, name: m.name })); wire.postMessage({ k: "people", people }); changed(); }
    else if (m.k === "up") toHost.forEach((cb) => cb(m.from, m.d));
    else if (m.k === "bye") { people = people.filter((p) => p.participant !== m.p); onLeave.forEach((cb) => cb(m.p)); wire.postMessage({ k: "people", people }); changed(); }
  } else {
    if (m.k === "down" && (m.to === "all" || m.to === you)) toPage.forEach((cb) => cb(m.d));
    else if (m.k === "people") { people = m.people; changed(); }
  }
};
if (wire && !isHost) { later(() => wire.postMessage({ k: "hello", p: you, name: people[0].name }), 50); addEventListener("pagehide", () => wire.postMessage({ k: "bye", p: you })); }

// Speech to text, as Lobby's window.lobby.speech answers.
const speechReal = ${speechReal};
const voiceReal = ${voiceReal};
const speechTab = Math.random().toString(36).slice(2);
let speechState = ["off", "missing"].includes(q.get("speech")) ? q.get("speech") : "ready";
const onLine = [], onClosed = [], heardBy = new Map(), onSound = [], onSaid = [];
let streamCount = 0, sayCount = 0, voiceState = q.get("voice") === "missing" ? "missing" : "ready";
const talking = new Set();
window.previewSpeech = { opened: [], closed: [], terms: [], samples: {}, said: [], hushes: 0 };
const floats = (base64) => { const b = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)); const v = new DataView(b.buffer); const out = new Float32Array(b.length >> 1); for (let i = 0; i < out.length; i++) out[i] = v.getInt16(i * 2, true) / 32768; return out; };
if (speechReal) new EventSource("/_speech/events?tab=" + speechTab).onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.line) onLine.forEach((cb) => cb(m.line));
  if (m.sound) onSound.forEach((cb) => cb({ say: m.sound.say, rate: m.sound.rate, samples: floats(m.sound.pcm) }));
  if (m.said) onSaid.forEach((cb) => cb(m.said));
};
// Made up: a tone a quarter of a second long for each word, given half a second at a time and far faster than it plays.
const tone = async (say, text) => {
  talking.add(say);
  const total = Math.round(text.split(" ").filter(Boolean).length * 0.25 * 24000);
  for (let at = 0; at < total && talking.has(say); at += 12000) {
    const piece = new Float32Array(Math.min(12000, total - at));
    for (let i = 0; i < piece.length; i++) piece[i] = 0.2 * Math.sin((2 * Math.PI * 300 * (at + i)) / 24000);
    onSound.forEach((cb) => cb({ say, rate: 24000, samples: piece }));
    await new Promise((r) => later(r, 20));
  }
  const ok = talking.delete(say);
  onSaid.forEach((cb) => cb(ok ? { say, ok } : { say, ok, reason: "It was stopped." }));
};
const post = (path, body) => fetch("/_speech/" + path + (path.includes("?") ? "&" : "?") + "tab=" + speechTab, { method: "POST", body }).then((r) => r.json());
const speech = {
  status: async () => ({ state: speechState }),
  prepare: async () => { if (speechState === "off") return { ok: false, reason: "Speech to text is switched off for this microapp." }; await new Promise((r) => later(r, 300)); speechState = "ready"; return { ok: true }; },
  open: async (opts) => {
    if (speechState !== "ready") return { ok: false, reason: speechState === "off" ? "Speech to text is switched off for this microapp." : "Speech to text is not on this Mac yet." };
    const r = speechReal ? await post("open") : { ok: true, stream: ++streamCount };
    window.previewSpeech.opened.push(r.stream);
    if (opts?.terms) { window.previewSpeech.terms = opts.terms; if (speechReal) void post("terms", opts.terms.join(",")); }
    heardBy.set(r.stream, { loud: 0, line: 0 });
    return r;
  },
  send: async (stream, samples) => {
    const h = heardBy.get(stream);
    if (!h) return;
    window.previewSpeech.samples[stream] = (window.previewSpeech.samples[stream] ?? 0) + samples.length;
    if (speechReal) return void post("audio?stream=" + stream, samples.buffer.slice(samples.byteOffset, samples.byteOffset + samples.byteLength));
    // Made up: a line for every second of sound, shown half-said first (none while a test sets deaf).
    if (window.previewSpeech.deaf) {
      // A line half said when the test went deaf is finished at once, so it is not still open when the test speaks:
      // left half-said, it would become the start of whatever the test says next on this stream.
      if (h.loud > 0) { const line = { stream, line: h.line, startMs: h.line * 1000, durationMs: 1000 }; h.loud = 0; h.line++; onLine.forEach((cb) => cb({ ...line, text: "I heard a whole second of sound.", final: true })); }
      return;
    }
    let sum = 0;
    for (const v of samples) sum += v * v;
    if (Math.sqrt(sum / samples.length) < 0.01) return;
    h.loud += samples.length;
    const line = { stream, line: h.line, startMs: h.line * 1000, durationMs: 1000 };
    if (h.loud >= 16000) { h.loud = 0; h.line++; onLine.forEach((cb) => cb({ ...line, text: "I heard a whole second of sound.", final: true })); }
    else if (h.loud === samples.length) onLine.forEach((cb) => cb({ ...line, text: "I heard", final: false }));
  },
  terms: async (list) => { window.previewSpeech.terms = list; if (speechReal) void post("terms", list.join(",")); return { ok: true }; },
  close: async (stream) => { if (heardBy.delete(stream)) { window.previewSpeech.closed.push(stream); if (speechReal) void post("close?stream=" + stream); } },
  onLine: (cb) => { onLine.push(cb); return () => { onLine.splice(onLine.indexOf(cb), 1); }; },
  onClosed: (cb) => { onClosed.push(cb); return () => { onClosed.splice(onClosed.indexOf(cb), 1); }; },
  ...(q.get("voice") === "none" ? {} : {
    voiceStatus: async () => ({ state: speechState === "off" ? "off" : voiceState }),
    prepareVoice: async () => { await new Promise((r) => later(r, 300)); voiceState = "ready"; return { ok: true }; },
    say: async (text) => {
      if (voiceState !== "ready" || speechState === "off") return { ok: false, reason: "The voice is not on this Mac yet." };
      const say = ++sayCount;
      window.previewSpeech.said.push(text);
      if (speechReal && voiceReal) void post("say?say=" + say, text); else later(() => tone(say, text));
      return { ok: true, say };
    },
    hush: async () => { window.previewSpeech.hushes++; talking.clear(); if (speechReal && voiceReal) void post("hush"); },
    onSound: (cb) => { onSound.push(cb); return () => { onSound.splice(onSound.indexOf(cb), 1); }; },
    onSaid: (cb) => { onSaid.push(cb); return () => { onSaid.splice(onSaid.indexOf(cb), 1); }; },
  }),
};
// What Lobby does when the person turns the switch off, for a test to call.
// For tests: a stream is heard to say this, as one finished line.
window.previewSpeech.hear = (stream, text) => { const h = heardBy.get(stream); if (!h) return false; const n = 1000 + h.line++; onLine.forEach((cb) => cb({ stream, line: n, startMs: n * 1000, durationMs: 1000, text, final: true })); return true; };
window.previewSpeech.off = () => { speechState = "off"; for (const s of [...heardBy.keys()]) { heardBy.delete(s); onClosed.forEach((cb) => cb({ stream: s, reason: "Speech to text was switched off." })); } };

const called = async (app, tool, input) => {
  window.previewCalls.push({ app, tool, input });
  if (q.get("apps") === "none") throw new Error("That microapp is not installed.");
  if (app === "agent-standup") return { text: "Agent standup, today\\n3 sessions in 2 projects: 1 waiting, 2 finished\\n\\nlobby (2 sessions: 2 finished)\\n- Moved the session bar into the page\\n- Fixed the reconnect notice\\n\\nbilling-api (1 session: 1 waiting)\\n- Invoice export: waiting on a question about rounding" };
  if (app === "crew-radio") return q.get("radio") === "busy" || (!roomName && as === "host") ? { intents: [], collisions: [{ between: [{ person: "Theo", agent: "passkeys" }, { person: "Priya", agent: "billing-fix" }], where: ["src/auth/"] }] } : { intents: [], collisions: [] };
  return { ok: true };
};

// The stand-in agent: it answers from the data it was given, a piece at a time, and remembers each task for the tests.
window.previewTasks = [];
let taskNo = 0, summaries = 0;
const answer = (kind, req, onEvent) => {
  if (q.get("agent") === "off") return { ok: false, reason: "Turn on “Read files with your agent” for Standup room in settings." };
  const taskId = "task-" + (++taskNo);
  window.previewTasks.push({ kind, taskId, ...req });
  const asks = String(req.data ?? "").split("Question from ").pop() ?? "";
  const summing = /summary of the meeting so far|Write the whole summary again/.test(String(req.prompt));
  if (summing) summaries++;
  const pieces = summing
    ? ["## Action items\\n- **Theo:** Ask Maya about the email code screen.\\n- **Priya:** Rerun the invoice suite once staging is back.\\n", "\\n## Passkey sign-in\\n- In review. The recovery flow is next.\\n", "\\n## Staging database\\n- Down since yesterday, so the invoice suite can't run.\\n- Written " + summaries + (summaries === 1 ? " time" : " times") + " so far."]
    : ["Priya is blocked on the staging database: ", "it is down, so the invoice test cannot run. ", "Theo is waiting on an answer about the email code screen."];
  // Far quicker than a real agent, which takes two to three seconds to write its first word: timings seen here say
  // nothing about how long people wait in Lobby.
  later(() => onEvent({ type: "text", text: "Reading the standup.", message: 0 }), 150);
  pieces.forEach((text, i) => later(() => onEvent({ type: "text", text, message: 1 }), 400 + i * 350));
  later(() => onEvent({ type: "done", outcome: "completed" }), 400 + pieces.length * 350);
  return { ok: true, taskId };
};

window.lobby = {
  sessions: { projects: async () => [{ id: "/Users/alex/code/billing-api", name: "billing-api", places: [{ folder: "/Users/alex/code/billing-api", branch: "main", worktree: false }], harnesses: ["claude-code"] }] },
  agent: {
    run: async (req, onEvent) => answer("run", req, onEvent),
    followUp: async (taskId, req, onEvent) => answer("followUp", { ...req, after: taskId }, onEvent),
    cancel: async () => {}, end: async () => {},
  },
  ...(folders ? { folders } : {}),
  state: { get: async (k) => kept.get(k), set: async (k, v) => { kept.set(k, JSON.parse(JSON.stringify(v))); }, remove: async (k) => { kept.delete(k); }, keys: async () => [...kept.keys()] },
  openPage: async () => true,
  surface: async () => q.get("surface") ?? (location.pathname.startsWith("/widget") ? "widget" : "page"),
  notify: async (n) => { (window.previewNotes ??= []).push(n); return { ok: true }; },
  onWake: (cb) => { (window.previewWake ??= []).push(cb); return () => {}; },
  permissions: { request: async (names) => { if (names.includes("speech") && speechState === "off") speechState = "ready"; return true; } },
  ...(q.get("speech") === "none" ? {} : { speech }),
  tools: { call: called },
  shared: {
    open: async () => ({ ok: false, reason: "Set a relay in settings first." }),
    join: async () => ({ ok: false, reason: "The person did not join." }),
    current: async () => now,
    send: async (data) => {
      const d = JSON.parse(JSON.stringify(data));
      if (wire && !isHost) wire.postMessage({ k: "up", from: you, d });
      else later(() => {
        if (d.t === "ask" && isHost && q.get("noting") === "yes") toHost.forEach((cb) => cb(0, { t: "scribe", on: true, name: "Lobby" }));
        toHost.forEach((cb) => cb(you, d));
      });
      return { ok: true };
    },
    onMessage: (cb) => { toPage.push(cb); return () => {}; },
    onChange: (cb) => { onChange.push(cb); return () => {}; },
    leave: async () => { now = undefined; if (wire && !isHost) wire.postMessage({ k: "bye", p: you }); onChange.forEach((cb) => cb(undefined)); },
    copyInvitation: async () => ({ ok: true }),
  },
  host: {
    people: async () => people,
    project: async () => q.get("reads"),
    onJoin: (cb) => { onJoin.push(cb); return () => {}; }, onLeave: (cb) => { onLeave.push(cb); return () => {}; },
    onMessage: (cb) => { toHost.push(cb); return () => {}; },
    remove: async (p) => { people = people.filter((x) => x.participant !== p); onLeave.forEach((cb) => cb(p)); changed(); },
    send: async (to, data) => {
      const d = JSON.parse(JSON.stringify(data));
      (window.previewSent ??= []).push({ to, d });
      // Someone who has not knocked yet is not in the session, so what goes to everyone does not reach them.
      if ((to === "all" && people.some((p) => p.participant === you)) || to === you) later(() => toPage.forEach((cb) => cb(d)));
      else if (!wire && d.t === "rtc") fakeSignal(to, d.d);
      if (wire) wire.postMessage({ k: "down", to, d });
      return { ok: true };
    },
  },
};
document.modelContext = { registerTool: (t) => { (window.previewTools ??= {})[t.name] = t; }, unregisterTool: () => {} };

// A made-up screen: an editor with code that scrolls, so a screen being shown can be seen moving.
const fakeScreen = (title, hue) => {
  const c = Object.assign(document.createElement("canvas"), { width: 1280, height: 800 });
  const g = c.getContext("2d");
  const code = ["export function roundInvoice(lines: Line[]): Money {", "  const total = lines.reduce((sum, l) => sum + l.amount, 0);", "  // Banker's rounding, as the ledger does.", "  return roundHalfEven(total, 2);", "}", "", "test('rounds half to even', () => {", "  expect(roundInvoice([{ amount: 10.005 }])).toBe(10);", "  expect(roundInvoice([{ amount: 10.015 }])).toBe(10.02);", "});", ""];
  let t = 0;
  const draw = () => {
    t++;
    g.fillStyle = "#1b1c1f"; g.fillRect(0, 0, 1280, 800);
    g.fillStyle = "#26272b"; g.fillRect(0, 0, 1280, 44); g.fillRect(0, 44, 240, 756);
    ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(24 + i * 22, 22, 7, 0, 7); g.fill(); });
    g.fillStyle = "#c9cacf"; g.font = "600 18px -apple-system, sans-serif"; g.fillText(title, 110, 28);
    g.font = "16px -apple-system, sans-serif";
    ["src", "  billing", "    invoice.ts", "    ledger.ts", "  auth", "tests", "  invoice.test.ts"].forEach((f, i) => { g.fillStyle = i === 2 ? "hsl(" + hue + " 70% 70%)" : "#8b8d94"; g.fillText(f, 20, 86 + i * 30); });
    g.font = "20px ui-monospace, Menlo, monospace";
    const top = (t * 2) % 40;
    for (let i = 0; i < 26; i++) {
      const line = code[(i + Math.floor(t / 20)) % code.length], y = 84 + i * 28 - top;
      g.fillStyle = "#5c5e66"; g.fillText(String(i + 1 + Math.floor(t / 20)).padStart(3), 262, y);
      g.fillStyle = line.trim().startsWith("//") ? "#6b8f71" : line.includes("expect") ? "hsl(" + hue + " 60% 72%)" : "#d6d7db";
      g.fillText(line, 320, y);
    }
    if (t % 10 < 5) { g.fillStyle = "#fff"; g.fillRect(320 + 12 * 30, 84 + 5 * 28 - top - 18, 2, 24); }
  };
  draw();
  setInterval(draw, 100);
  return c.captureStream(10);
};
const shows = (q.get("screens") ?? "").split(",").filter(Boolean).map(Number);
const screenOf = new Map();
const screenTrack = (p) => {
  if (!screenOf.has(p)) screenOf.set(p, fakeScreen((people.find((x) => x.participant === p)?.name ?? "Someone") + " — billing-api", 140 + p * 70).getVideoTracks()[0]);
  return screenOf.get(p);
};
// Your own screen, as the system picker would give it, or refused as Lobby refuses it today.
if (navigator.mediaDevices) navigator.mediaDevices.getDisplayMedia = async () => {
  if (q.get("display") === "blocked") throw new DOMException("Permission denied", "NotAllowedError");
  return fakeScreen("Your screen — standup-room", 210);
};

// The made-up people who are in the call take it, with nothing to hear from them, so the page shows a call that
// connected. Of each pair the lower number calls, as in the page.
const fakes = new Map();
let fakeTurn = Promise.resolve();
const fakeSay = (p, d) => toHost.forEach((cb) => cb(p, { t: "rtc", to: you, d }));
const fakePeer = (p) => {
  fakes.get(p)?.close();
  const pc = new RTCPeerConnection();
  fakes.set(p, pc);
  pc.onicecandidate = (e) => { if (e.candidate) fakeSay(p, { ice: e.candidate.toJSON() }); };
  return pc;
};
const fakeSignal = (p, d) => {
  fakeTurn = fakeTurn.then(async () => {
    if (d.sdp?.type === "offer") {
      const pc = fakePeer(p);
      await pc.setRemoteDescription(d.sdp);
      // Someone made up to show their screen sends it in the video slot your offer brought.
      const video = pc.getTransceivers().find((t) => t.receiver.track.kind === "video");
      if (video && shows.includes(p)) { video.direction = "sendrecv"; await video.sender.replaceTrack(screenTrack(p)); }
      await pc.setLocalDescription(await pc.createAnswer());
      fakeSay(p, { sdp: { type: "answer", sdp: pc.localDescription.sdp } });
    } else if (d.sdp?.type === "answer") await fakes.get(p)?.setRemoteDescription(d.sdp);
    else if (d.ice) await fakes.get(p)?.addIceCandidate(d.ice);
  }).catch((e) => { (window.previewFakeErrors ??= []).push(String(e)); });
};
const fakeCall = (p) => {
  fakeTurn = fakeTurn.then(async () => {
    const pc = fakePeer(p);
    pc.addTransceiver("audio", { direction: "recvonly" });
    pc.addTransceiver(shows.includes(p) ? screenTrack(p) : "video", { direction: "sendrecv" });
    await pc.setLocalDescription(await pc.createOffer());
    fakeSay(p, { sdp: { type: "offer", sdp: pc.localDescription.sdp } });
  }).catch((e) => { (window.previewFakeErrors ??= []).push(String(e)); });
};

// The made-up people (no room name): each shares an update soon after arriving, all are in the call, one of them muted, one raises a
// blocker and one asks you something; in a running standup each hands over a few seconds into their turn. The
// made-up host (when you joined) starts once you have shared.
if (!roomName && as !== "none") {
  const say = (from, d, ms = 0) => later(() => toHost.forEach((cb) => cb(from, d)), ms);
  const updates = { 0: "Reviewed the relay change with my agent.\\nNext: release notes.", 1: "Passkey sign-in is in review.\\nNext: the recovery flow.", 2: "Agents fixed the flaky invoice test.\\nBlocked on the staging database.", 3: "Session bar moved into the page.", 4: "Read through the billing rounding bug.\\nNext: a fix with tests." };
  let step = -1, begun = false;
  for (const p of people) if (p.participant !== you) say(p.participant, { t: "update", text: updates[p.participant] }, 300 + p.participant * 200);
  for (const p of people) if (p.participant !== you) say(p.participant, { t: "voice", on: true, quiet: p.participant === 2 }, 500 + p.participant * 50);
  for (const p of shows) if (p !== you) say(p, { t: "share", on: true }, 1300);
  if (knocker) {
    later(() => { people.push(knocker); onJoin.forEach((cb) => cb(knocker)); changed(); }, 300);
    say(0, { t: "letin", p: you }, 4000);
  }
  const knockers = as === "host" && q.get("door") ? q.get("door").split(",").map((name, i) => ({ participant: 5 + i, name: name.trim() })).filter((x) => x.name) : [];
  for (const x of knockers) later(() => { people.push(x); onJoin.forEach((cb) => cb(x)); changed(); }, 1500 + x.participant * 150);
  say(2, { t: "item", kind: "blocker", text: "The staging database is down, so the invoice test cannot run.", to: null }, 900);
  say(1, { t: "item", kind: "question", text: "Can the recovery flow reuse the email code screen?", to: you }, 1100);
  // The host's page says what it heard in the call: here, made-up lines, and a question Theo asks holding the button.
  if (q.get("heard") !== "no") {
    let n = 0;
    const line = (p, text, ms, live = false) => say(0, { t: "line", id: "l" + (live ? n + 1 : ++n), p, text, live }, ms);
    say(0, { t: "scribe", on: true, name: "Lobby" }, 1200);
    line(1, "Passkey sign-in is in review.", 1500);
    line(1, "The recovery flow is next, I started it this morning.", 1900);
    line(2, "The flaky invoice test is fixed, but I can't run it.", 2300);
    line(2, "Staging has been down since yesterday.", 2600);
    // Theo holds the button to ask.
    say(1, { t: "talk", on: true }, 2800);
    line(1, "what is", 2900, true);
    line(1, "what is blocking us right now?", 3200);
    say(1, { t: "talk", on: false }, 3300);
  }
  const fakeCalled = new Set();
  toPage.push((m) => {
    if (m.t !== "room") return;
    // Once you are in the call, the made-up people with a lower number call you.
    if (m.seats.find((s) => s.p === you)?.voice) for (const s of m.seats) if (s.voice && s.p < you && !fakeCalled.has(s.p)) { fakeCalled.add(s.p); fakeCall(s.p); }
    if (as === "guest" && m.phase === "gathering" && !begun && m.seats.some((s) => s.p === you)) { begun = true; say(0, { t: "start", seconds: 90, shuffle: false }, 1500); }
    if (m.phase !== "running" || m.turn === step) return;
    step = m.turn;
    const at = m.order[m.turn];
    const hold = Number(q.get("hold") ?? 1500);
    if (at !== you) say(at, { t: "done" }, hold);
  });
}
`;

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/_speech/")) return void (speechReal ? speechCall(url, req, res) : (res.writeHead(404), res.end()));
  if (url.pathname === "/_preview.js") { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(stub); }
  const file = url.pathname.startsWith("/_lobby/") ? path.join(design, url.pathname.slice(8)) : path.join(dist, url.pathname === "/" ? "page.html" : url.pathname);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(file);
  // The stand-in goes first, then host.js on the host's tab, as on the host's Mac where it runs beside the page.
  if (file.endsWith(".html")) {
    const guestTab = url.searchParams.has("room") && Number(url.searchParams.get("you") ?? 0) !== 0;
    body = body.toString().replace('<script type="module"', `<script src="/_preview.js"></script>\n${guestTab ? "" : '<script src="/host.js"></script>\n'}<script type="module"`);
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "content-security-policy": POLICY });
  res.end(body);
}).listen(port, () => console.log(`preview at http://localhost:${port}/page.html`));
