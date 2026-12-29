// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby. Nothing here is built into dist/. Run `npm run build`
// first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default ../../lobby/apps/lobby). /page.html is the
// page and /widget.html the widget (?size=medium draws it at that size).
// The stand-in starts with a few made-up sessions, of all five agents: only Claude's have a title, and Grok Build's and
// Antigravity's never wait. ?denied starts without the permission, ?empty with no sessions,
// ?many with 24, and ?live moves them between working, waiting and idle every few seconds. The tests change the
// sessions with window.setSessions(records) and read what the page asked Lobby for from window.calls.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4394);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const MIN = 60000, now = Date.now();
const P = (name) => "/Users/you/Projects/" + name;
const SEED = [
  { key: "a", harness: "claude-code", sessionId: "a1", cwd: P("storefront"), title: "Checkout refactor", origin: "outside", status: "waiting", waitingTool: "Bash", lastEventAt: now - 2 * MIN },
  { key: "b", harness: "antigravity", sessionId: "b1", cwd: P("price-cache"), origin: "outside", status: "running", lastEventAt: now - 10000 },
  { key: "c", harness: "codex", sessionId: "c1", cwd: P("relay"), origin: "outside", status: "running", lastEventAt: now - 30000 },
  { key: "d", harness: "cursor", sessionId: "d1", cwd: P("docs-site"), origin: "outside", status: "idle", lastEventAt: now - 25 * MIN },
  { key: "e", harness: "opencode", sessionId: "e1", cwd: P("clipdeck"), origin: "outside", status: "running", lastEventAt: now - 5000 },
  { key: "f", harness: "codex", sessionId: "f1", cwd: P("mobile-app"), origin: "outside", status: "finished", lastEventAt: now - 90 * MIN },
  { key: "g", harness: "claude-code", sessionId: "g1", cwd: P("infra"), origin: "outside", status: "waiting", waitingTool: "Edit", lastEventAt: now - 4 * MIN },
  { key: "h", harness: "claude-code", sessionId: "h1", cwd: P("blog"), origin: "outside", status: "stale", lastEventAt: now - 300 * MIN },
];
const STATUSES = ["running", "running", "waiting", "idle"];
const many = () => Array.from({ length: 24 }, (_, i) => ({ key: "m" + i, harness: i % 4 === 2 ? ["claude-code", "codex", "opencode"][i % 3] : ["claude-code", "codex", "cursor", "opencode", "antigravity"][i % 5], sessionId: "m" + i, cwd: P("project-" + (i + 1)), origin: "outside", status: STATUSES[i % 4], waitingTool: i % 4 === 2 ? "Bash" : undefined, lastEventAt: now - i * MIN }));
let granted = !q.has("denied");
let records = q.has("empty") ? [] : q.has("many") ? many() : SEED;
const listeners = new Set();
const feed = () => ({ granted, records: granted ? structuredClone(records) : [], harnesses: granted ? [{ id: "claude-code", state: "receiving" }] : [] });
const tell = () => { for (const cb of listeners) cb(feed()); };
window.setSessions = (r) => { records = r; tell(); };
window.calls = [];
if (q.has("live")) setInterval(() => { records = records.map((s) => Math.random() < 0.3 ? { ...s, status: STATUSES[Math.floor(Math.random() * 4)], waitingTool: "Bash", lastEventAt: Date.now() } : s); tell(); }, 3000);
const state = JSON.parse(sessionStorage.getItem("state") ?? "{}");
window.lobby = {
  state: {
    get: async (key) => structuredClone(state[key]),
    set: async (key, value) => { state[key] = structuredClone(value); sessionStorage.setItem("state", JSON.stringify(state)); },
    remove: async (key) => { delete state[key]; sessionStorage.setItem("state", JSON.stringify(state)); },
    keys: async () => Object.keys(state),
  },
  sessions: {
    read: async () => feed(),
    projects: async () => [],
    onChange: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    copyResumeCommand: async (key) => { window.calls.push(["copyResumeCommand", key]); return records.some((s) => s.key === key && s.harness === "claude-code"); },
  },
  permissions: { request: async (names) => { window.calls.push(["request", names]); if (names.includes("sessions")) granted = true; tell(); return true; } },
  showFolder: async (p) => { window.calls.push(["showFolder", p]); return true; },
  openSettings: async () => { window.calls.push(["openSettings"]); },
  openPage: async () => { window.calls.push(["openPage"]); return true; },
};
document.modelContext = { registerTool: () => {}, unregisterTool: () => {} };
`;

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x"), name = url.pathname === "/" ? "/page.html" : url.pathname;
  const send = (code, body, type = "text/plain") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
  try {
    if (name === "/favicon.ico") return send(204, "");
    if (name === "/_preview/lobby.js") return send(200, stub, TYPES[".js"]);
    const root = name.startsWith("/_lobby/") ? design : dist, file = path.join(root, name.replace(/^\/_lobby/, ""));
    if (!file.startsWith(root + path.sep)) return send(403, "no");
    let body = fs.readFileSync(file);
    if (name === "/page.html" || name === "/widget.html") body = String(body).replace(/<script type="module"/, '<script src="/_preview/lobby.js"></script>\n<script type="module"');
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on http://localhost:${port}`));
