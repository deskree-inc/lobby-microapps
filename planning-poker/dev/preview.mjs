// A preview of the page outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's design
// files under /_lobby/, and a stand-in for window.lobby that runs dist/host.js in the same page with four made-up
// people who vote a few seconds after each new round. Nothing here is built into dist/. Run `npm run build` first;
// LOBBY_DIR is Lobby's app folder, as for `npm run check` (default ../../lobby/apps/lobby).
//   /page.html             you host the session
//   /page.html?as=guest    you joined; a made-up host runs the table
//   /page.html?as=none     not in a session, with two estimates kept
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4380);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const as = q.get("as") ?? "host";
const you = as === "guest" ? 3 : 0;
const people = [{ participant: 0, name: as === "guest" ? "Maya" : "Alex" }, { participant: 1, name: "Theo" }, { participant: 2, name: "Priya" }, { participant: 3, name: as === "guest" ? "Alex" : "Sam" }, { participant: 4, name: "Jun" }];
const later = (f, ms = 0) => setTimeout(f, ms);
const toHost = [], toPage = [];
const kept = new Map(as === "none" ? [["history", [
  { id: "a-2", story: "Export invoices as CSV", estimate: "5", votes: [["3", 1], ["5", 3]], at: Date.now() - 86400000 },
  { id: "a-1", story: "Sign in with a passkey", estimate: "13", votes: [["8", 2], ["13", 2], ["?", 1]], at: Date.now() - 90000000 },
]]] : []);
const now = as === "none" ? undefined : { role: as === "guest" ? "guest" : "host", you, state: "live", people, path: "direct" };
window.lobby = {
  state: { get: async (k) => kept.get(k), set: async (k, v) => { kept.set(k, v); }, remove: async (k) => { kept.delete(k); } },
  openPage: async () => true,
  shared: {
    open: async () => ({ ok: false, reason: "Set a relay in settings first." }),
    join: async () => ({ ok: false, reason: "The person did not join." }),
    current: async () => now,
    send: async (data) => { const d = JSON.parse(JSON.stringify(data)); later(() => toHost.forEach((cb) => cb(you, d))); return { ok: true }; },
    onMessage: (cb) => { toPage.push(cb); return () => {}; },
    onChange: () => () => {},
    leave: async () => {},
    copyInvitation: async () => ({ ok: true }),
  },
  host: {
    people: async () => people,
    onJoin: () => () => {}, onLeave: () => () => {},
    onMessage: (cb) => { toHost.push(cb); return () => {}; },
    send: async (to, data) => { const d = JSON.parse(JSON.stringify(data)); if (to === "all" || to === you) later(() => toPage.forEach((cb) => cb(d))); return { ok: true }; },
  },
};
document.modelContext = { registerTool: () => {}, unregisterTool: () => {} };
// The made-up people: each votes once per round, a card near 5, a few seconds in. The made-up host (when you joined)
// names the story at once and reveals once everyone has voted.
const say = (from, d) => later(() => toHost.forEach((cb) => cb(from, d)), 0);
const near = { fibonacci: ["3", "5", "5", "8", "5"], tshirt: ["S", "M", "M", "L", "M"], powers: ["4", "4", "8", "4", "2"] };
let seen = 0;
toPage.push((m) => {
  if (m.t !== "table" || as === "none") return;
  if (as === "guest" && !m.story && m.round === 1) say(0, { t: "story", text: "Export invoices as CSV" });
  if (as === "guest" && m.phase === "voting" && m.seats.every((s) => s.voted || s.watching)) later(() => say(0, { t: "reveal" }), 800);
  if (m.round === seen) return;
  seen = m.round;
  for (const p of people) if (p.participant !== you) later(() => say(p.participant, { t: "vote", round: m.round, card: near[m.deck][p.participant] }), 600 + p.participant * 700);
});
`;

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/_preview.js") { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(stub); }
  const file = url.pathname.startsWith("/_lobby/") ? path.join(design, url.pathname.slice(8)) : path.join(dist, url.pathname === "/" ? "page.html" : url.pathname);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(file);
  // The stand-in goes first, then host.js, as on the host's Mac where it runs beside the page.
  if (file.endsWith(".html")) body = body.toString().replace('<script type="module"', '<script src="/_preview.js"></script>\n<script src="/host.js"></script>\n<script type="module"');
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  res.end(body);
}).listen(port, () => console.log(`preview at http://localhost:${port}/page.html`));
