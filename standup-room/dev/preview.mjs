// A preview of the page outside Lobby, for looking at a change in a browser and for the browser tests: dist/ as Lobby
// serves it, Lobby's design files under /_lobby/, and a stand-in for window.lobby. Nothing here is built into dist/.
// Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default ../../lobby/apps/lobby).
//   /page.html                     you host, with four made-up people who share updates and take their turns
//   /page.html?as=guest            you joined; a made-up host runs the standup
//   /page.html?as=none             not in a session, with one standup kept
//   /page.html?room=x              you host room x with nobody made up; other tabs of the same browser join it with
//   /page.html?room=x&you=1&name=Theo    as a real second person: messages cross tabs, so the voice call is a real one
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4397);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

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
let people = roomName
  ? [{ participant: you, name: q.get("name") ?? (you === 0 ? "Alex" : "Guest " + you) }]
  : [{ participant: 0, name: as === "guest" ? "Maya" : "Alex" }, { participant: 1, name: "Theo" }, { participant: 2, name: "Priya" }, { participant: 3, name: as === "guest" ? "Alex" : "Sam" }, { participant: 4, name: "Jun" }];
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

const called = async (app, tool, input) => {
  window.previewCalls.push({ app, tool, input });
  if (q.get("apps") === "none") throw new Error("That microapp is not installed.");
  if (app === "agent-standup") return { text: "Agent standup, today\\n3 sessions in 2 projects: 1 waiting, 2 finished\\n\\nlobby (2 sessions: 2 finished)\\n- Moved the session bar into the page\\n- Fixed the reconnect notice\\n\\nbilling-api (1 session: 1 waiting)\\n- Invoice export: waiting on a question about rounding" };
  if (app === "crew-radio") return q.get("radio") === "busy" || (!roomName && as === "host") ? { intents: [], collisions: [{ between: [{ person: "Theo", agent: "passkeys" }, { person: "Priya", agent: "billing-fix" }], where: ["src/auth/"] }] } : { intents: [], collisions: [] };
  return { ok: true };
};

window.lobby = {
  surface: async () => "page",
  state: { get: async (k) => kept.get(k), set: async (k, v) => { kept.set(k, JSON.parse(JSON.stringify(v))); }, remove: async (k) => { kept.delete(k); }, keys: async () => [...kept.keys()] },
  openPage: async () => true,
  permissions: { request: async () => true },
  tools: { call: called },
  shared: {
    open: async () => ({ ok: false, reason: "Set a relay in settings first." }),
    join: async () => ({ ok: false, reason: "The person did not join." }),
    current: async () => now,
    send: async (data) => {
      const d = JSON.parse(JSON.stringify(data));
      if (wire && !isHost) wire.postMessage({ k: "up", from: you, d });
      else later(() => toHost.forEach((cb) => cb(you, d)));
      return { ok: true };
    },
    onMessage: (cb) => { toPage.push(cb); return () => {}; },
    onChange: (cb) => { onChange.push(cb); return () => {}; },
    leave: async () => { now = undefined; onChange.forEach((cb) => cb(undefined)); },
    copyInvitation: async () => ({ ok: true }),
  },
  host: {
    people: async () => people,
    onJoin: (cb) => { onJoin.push(cb); return () => {}; }, onLeave: (cb) => { onLeave.push(cb); return () => {}; },
    onMessage: (cb) => { toHost.push(cb); return () => {}; },
    send: async (to, data) => {
      const d = JSON.parse(JSON.stringify(data));
      if (to === "all" || to === you) later(() => toPage.forEach((cb) => cb(d)));
      if (wire) wire.postMessage({ k: "down", to, d });
      return { ok: true };
    },
  },
};
document.modelContext = { registerTool: (t) => { (window.previewTools ??= {})[t.name] = t; }, unregisterTool: () => {} };

// The made-up people (no room name): each shares an update soon after arriving, two join the call, one raises a
// blocker and one asks you something; in a running standup each hands over a few seconds into their turn. The
// made-up host (when you joined) starts once you have shared.
if (!roomName && as !== "none") {
  const say = (from, d, ms = 0) => later(() => toHost.forEach((cb) => cb(from, d)), ms);
  const updates = { 0: "Reviewed the relay change with my agent.\\nNext: release notes.", 1: "Passkey sign-in is in review.\\nNext: the recovery flow.", 2: "Agents fixed the flaky invoice test.\\nBlocked on the staging database.", 3: "Session bar moved into the page.", 4: "Read through the billing rounding bug.\\nNext: a fix with tests." };
  let step = -1, begun = false;
  for (const p of people) if (p.participant !== you) say(p.participant, { t: "update", text: updates[p.participant] }, 300 + p.participant * 200);
  say(1, { t: "voice", on: true, quiet: false }, 500);
  say(2, { t: "voice", on: true, quiet: true }, 600);
  say(2, { t: "item", kind: "blocker", text: "The staging database is down, so the invoice test cannot run.", to: null }, 900);
  say(1, { t: "item", kind: "question", text: "Can the recovery flow reuse the email code screen?", to: you }, 1100);
  toPage.push((m) => {
    if (m.t !== "room") return;
    if (as === "guest" && m.phase === "gathering" && !begun && m.seats.find((s) => s.p === you)?.update) { begun = true; say(0, { t: "start", seconds: 90, shuffle: false }, 600); }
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
  if (url.pathname === "/_preview.js") { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(stub); }
  const file = url.pathname.startsWith("/_lobby/") ? path.join(design, url.pathname.slice(8)) : path.join(dist, url.pathname === "/" ? "page.html" : url.pathname);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(file);
  // The stand-in goes first, then host.js on the host's tab, as on the host's Mac where it runs beside the page.
  if (file.endsWith(".html")) {
    const guestTab = url.searchParams.has("room") && Number(url.searchParams.get("you") ?? 0) !== 0;
    body = body.toString().replace('<script type="module"', `<script src="/_preview.js"></script>\n${guestTab ? "" : '<script src="/host.js"></script>\n'}<script type="module"`);
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  res.end(body);
}).listen(port, () => console.log(`preview at http://localhost:${port}/page.html`));
