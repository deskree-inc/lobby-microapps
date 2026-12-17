// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget. The stand-in keeps the questions in
// sessionStorage and serves the tools as window.tools[name](input), for the end-to-end tests. ?seed starts with a few
// questions, ?sessions lets the page see two made-up sessions, and ?nohandoff makes Handoff notes' tool fail,
// ?notify lets it show notifications (recorded in window.notified; events in window.published, and window.wake() wakes it); the
// stand-in records each Handoff notes call in window.logged.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4396);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const MIN = 60000, now = Date.now();
const SEED = [
  { id: "s1", project: "/Users/you/Projects/clipdeck", text: "Should pinned items sync across devices, or stay on this Mac?", options: ["Sync them", "This Mac only"], assumption: "This Mac only, behind a flag", context: "Syncing needs a schema change in the relay; local-only is a day's work.", urgent: true, by: "Claude Code", at: now - 40 * MIN },
  { id: "s2", project: "/Users/you/Projects/storefront", text: "Which currency format do you want on the receipt page?", options: ["$1,234.50", "USD 1,234.50", "1.234,50 $"], assumption: "$1,234.50", context: "", urgent: false, by: "Codex", at: now - 95 * MIN },
  { id: "s3", project: "/Users/you/Projects/storefront", text: "Can I delete the old checkout v1 route, or do partners still call it?", options: [], assumption: "Keep it and mark it deprecated", context: "", urgent: false, by: "Claude Code", at: now - 3 * MIN },
  { id: "s4", project: "/Users/you/Projects/clipdeck", text: "Name for the new setting?", options: ["Keep history", "Remember clips"], assumption: "", context: "", urgent: false, by: "Claude Code", at: now - 300 * MIN, answer: "Remember clips", answeredAt: now - 200 * MIN, pickedAt: now - 190 * MIN },
];
const read = () => JSON.parse(sessionStorage.getItem("state") ?? (q.has("seed") ? JSON.stringify({ questions: SEED }) : "{}"));
const RECORDS = [
  { key: "k1", harness: "claude-code", sessionId: "a", cwd: "/Users/you/Projects/clipdeck", origin: "outside", status: "running", lastEventAt: now },
  { key: "k2", harness: "codex", sessionId: "b", cwd: "/Users/you/Projects/storefront/web", origin: "outside", status: "finished", lastEventAt: now },
];
let granted = q.has("sessions");
window.asked = [];
window.logged = [];
window.published = [];
window.notified = [];
// (events reach every frame of the microapp: this tab, and the page or widget in another tab, through a channel)
const listeners = [];
const hear = (event, data) => listeners.filter((l) => l.microapp === "ask-me-desk" && l.event === event).forEach((l) => l.cb(structuredClone(data)));
const bus = new BroadcastChannel("ask-me-desk-events");
bus.onmessage = (e) => hear(e.data.event, e.data.data);
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); sessionStorage.setItem("state", JSON.stringify(s)); },
    remove: async (key) => { const s = read(); delete s[key]; sessionStorage.setItem("state", JSON.stringify(s)); },
    keys: async () => Object.keys(read()),
  },
  sessions: {
    read: async () => ({ granted, records: granted ? RECORDS : [], harnesses: [] }),
    projects: async () => [],
    onChange: () => () => {},
  },
  tools: {
    call: async (microapp, tool, input) => {
      if (q.has("nohandoff")) throw new Error('The microapp "handoff-notes" is not installed.');
      window.logged.push({ microapp, tool, input });
      return { added: { id: "n1" } };
    },
  },
  events: {
    publish: async (event, data) => { window.published.push({ event, data }); bus.postMessage({ event, data }); hear(event, data); return { ok: true }; },
    on: (microapp, event, cb) => { const l = { microapp, event, cb }; listeners.push(l); return () => listeners.splice(listeners.indexOf(l), 1); },
  },
  notify: async (n) => { if (!q.has("notify")) return { ok: false, reason: "Notifications are switched off." }; window.notified.push(n); return { ok: true }; },
  onWake: (cb) => { window.wake = cb; return () => {}; },
  permissions: { request: async (names) => { window.asked.push(...names); if (names.includes("sessions")) granted = true; return true; } },
  openPage: async () => { window.opened = true; return true; },
};
// (?away: as if the person were in another app, so a new question notifies)
if (q.has("away")) document.hasFocus = () => false;
window.tools = {};
document.modelContext = { registerTool: ({ name, execute }) => { window.tools[name] = execute; }, unregisterTool: (name) => { delete window.tools[name]; } };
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
