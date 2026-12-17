// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget (?size=medium draws it at that size).
// The stand-in keeps the notes in localStorage, so the page and the widget in two tabs share them (each test has a
// fresh one), and serves the tools as window.tools[name](input), for the end-to-end tests. Events go to every tab
// through a BroadcastChannel and are logged in window.published. ?projects lets the page see two made-up projects;
// ?seed starts with a few notes.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4392);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const HOUR = 3600000, now = Date.now();
const SEED = [
  { id: "s1", project: "/Users/you/Projects/clipdeck", kind: "blocker", text: "The sync test needs a running relay; start it with npm run relay before npm test.", at: now - 2 * HOUR, by: "Claude Code" },
  { id: "s2", project: "/Users/you/Projects/clipdeck", kind: "next", text: "Wire the pin button to items.pin() and add a test for it.", at: now - 3 * HOUR, by: "Claude Code" },
  { id: "s3", project: "/Users/you/Projects/clipdeck", kind: "note", text: "Moved the poll timer into watch/poll.ts. Nothing else changed in main.", at: now - 26 * HOUR, by: "Codex", done: now - 20 * HOUR },
  { id: "s4", project: "/Users/you/Projects/storefront", kind: "note", text: "Prices come from the cache for 10 minutes; clear it with the admin page.", at: now - 50 * HOUR, by: "you" },
];
const read = () => JSON.parse(localStorage.getItem("state") ?? (q.has("seed") ? JSON.stringify({ notes: SEED }) : "{}"));
const PROJECTS = [
  { id: "/Users/you/Projects/clipdeck", name: "clipdeck", harnesses: ["claude-code"], places: [{ folder: "/Users/you/Projects/clipdeck", branch: "main", worktree: false }] },
  { id: "/Users/you/Projects/relay", name: "relay", harnesses: ["codex"], places: [{ folder: "/Users/you/Projects/relay", branch: "main", worktree: false }] },
];
let granted = q.has("projects");
window.asked = [];
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); localStorage.setItem("state", JSON.stringify(s)); },
    remove: async (key) => { const s = read(); delete s[key]; localStorage.setItem("state", JSON.stringify(s)); },
    keys: async () => Object.keys(read()),
  },
  sessions: {
    read: async () => ({ granted, records: [], harnesses: [] }),
    projects: async () => (granted ? PROJECTS : []),
    onChange: () => () => {},
  },
  permissions: { request: async (names) => { window.asked.push(...names); if (names.includes("sessions")) granted = true; return true; } },
  openPage: async () => { window.opened = true; return true; },
  // Events reach this tab and the other tabs of the preview, as they reach every frame of the microapp in Lobby.
  events: {
    publish: async (event, data) => { window.published.push({ event, data }); deliver(event, data); bus.postMessage({ event, data }); return { ok: true }; },
    on: (microapp, event, cb) => { const l = { microapp, event, cb }; listeners.push(l); return () => listeners.splice(listeners.indexOf(l), 1); },
  },
};
window.published = [];
const listeners = [], bus = new BroadcastChannel("events");
const deliver = (event, data) => { for (const l of [...listeners]) if (l.microapp === "handoff-notes" && l.event === event) l.cb(structuredClone(data)); };
bus.onmessage = (m) => deliver(m.data.event, m.data.data);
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
