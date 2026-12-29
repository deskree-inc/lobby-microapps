// A preview of the page outside Lobby, for looking at a change in a browser: dist/ under the content security
// policy and sandbox Lobby serves it with, Lobby's design files under /_lobby/, and a stand-in for window.lobby that
// runs dist/host.js in the same page, with made-up teammates who ask questions and a made-up agent that streams an
// answer. Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run
// check` (default ../../lobby/apps/lobby).
//   /page.html             you hold office hours
//   /page.html?as=guest    you joined someone's office hours
//   /page.html?as=none     not in a session, with two answers kept
//   &quiet=1               the made-up teammates ask nothing
//   &busy=1                (as the host) a second teammate asks too
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4395), own = `http://localhost:${port}`;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const POLICY = `default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own} data: blob:; font-src ${own}; connect-src ${own}; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts`;
// The sandbox gives the page an origin of its own, so its module scripts need the last header to load.
const headers = (type) => ({ "content-type": type, "content-security-policy": POLICY, "access-control-allow-origin": "*" });

const stub = `
const q = new URLSearchParams(location.search);
const as = q.get("as") ?? "host";
const quiet = q.has("quiet");
const you = as === "guest" ? 2 : 0;
const people = [{ participant: 0, name: as === "guest" ? "Maya" : "Alex" }, { participant: 1, name: "Theo" }, { participant: 2, name: as === "guest" ? "Alex" : "Priya" }];
const later = (f, ms = 0) => setTimeout(f, ms);
const toHost = [], toPage = [];
const kept = new Map(as === "none" ? [["log", [
  { id: "a-2", name: "Theo", text: "Where do microapp permissions get checked?", answer: "In the main process: src/main/microapps/permissions.ts:42 checks the calling frame, then the switch for that permission.", topic: "lobby", at: Date.now() - 86400000, saved: true },
  { id: "a-1", name: "Priya", text: "How does a shared session pick direct or relay?", answer: "src/main/shared/path.ts:18 tries a direct connection first unless Stay on the relay is on, and falls back to the relay after 5 s.", topic: "lobby", at: Date.now() - 90000000, saved: false },
]]] : []);
const now = as === "none" ? undefined : { role: as === "guest" ? "guest" : "host", you, state: "live", people, path: "direct" };
const ANSWER = "Lobby decides a session needs you when its harness reports a waiting tool.\\n\\n- src/main/sessions.ts:118 sets status to \\"waiting\\" when a PermissionRequest hook arrives.\\n- src/main/board/needs.ts:30 sorts waiting sessions first.\\n\\nThe widget only shows counts; the session list lives in the main process.";
const ANSWER_TS = "Lobby ships no runtime package, so its pages stay small and nothing outside the repository runs in them.\\n\\n- docs/adr/0020-no-runtime-packages.md says why, and that a new package needs a decision record first.\\n- apps/lobby/package.json ends with an empty dependencies.\\n\\nReact left in Task 24, when the board moved to plain TypeScript.";
let tasks = 0;
window.lobby = {
  state: { get: async (k) => structuredClone(kept.get(k)), set: async (k, v) => { kept.set(k, structuredClone(v)); }, remove: async (k) => { kept.delete(k); } },
  openPage: async () => true,
  openSettings: async () => {},
  notify: async (n) => { window.__notes = (window.__notes ?? []).concat([n]); return { ok: true }; },
  permissions: { request: async (names) => { window.__asked = (window.__asked ?? []).concat(names); return true; } },
  sessions: { projects: async () => [
    { id: "lobby", name: "lobby", harnesses: ["claude-code"], places: [{ folder: "/work/lobby", branch: "main", worktree: false }, { folder: "/work/lobby-wt", branch: "shared-sessions", worktree: true }] },
    { id: "site", name: "website", harnesses: ["claude-code"], places: [{ folder: "/work/website", branch: "main", worktree: false }] },
  ] },
  tools: { call: async (app, tool, input) => { window.__saved = (window.__saved ?? []).concat([{ app, tool, input }]); return { ok: true }; } },
  agent: {
    followUp: async (taskId, req, onEvent) => window.lobby.agent.run({ ...req, followUpOf: taskId }, onEvent),
    end: async () => {},
    run: async (req, onEvent) => {
      const id = "t" + ++tasks;
      const answer = req.data.includes("TypeScript") ? ANSWER_TS : ANSWER;
      let i = 0, stopped = false;
      window.__tasks = (window.__tasks ?? []).concat([req]);
      later(() => onEvent({ type: "text", text: "Let me read the code.", message: 0 }), 200);
      const step = () => {
        if (stopped) return;
        if (i >= answer.length) return onEvent({ type: "done", outcome: "completed" });
        onEvent({ type: "text", text: answer.slice(i, i + 12), message: 1 }); i += 12; later(step, 30);
      };
      later(step, 700);
      window.__cancel = () => { stopped = true; onEvent({ type: "done", outcome: "cancelled" }); };
      return { ok: true, taskId: id };
    },
    cancel: async () => window.__cancel?.(),
  },
  shared: {
    open: async (opts) => { window.__opened = opts ?? null; return { ok: false, reason: "Set a relay in settings first." }; },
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
    project: async () => (as === "host" ? "/work/lobby" : null),
    onJoin: () => () => {}, onLeave: () => () => {},
    onMessage: (cb) => { toHost.push(cb); return () => {}; },
    send: async (to, data) => { const d = JSON.parse(JSON.stringify(data)); if (to === "all" || to === you) later(() => toPage.forEach((cb) => cb(d))); return { ok: true }; },
  },
};
document.modelContext = { registerTool: () => {}, unregisterTool: () => {} };
// The made-up teammates: Theo asks a moment in. When you joined, the made-up host lets every question through.
const say = (from, d) => later(() => toHost.forEach((cb) => cb(from, d)), 0);
if (as !== "none" && !quiet) later(() => say(1, { t: "ask", text: "How does Lobby decide which session needs me?" }), 600);
if (as === "host" && q.has("busy")) later(() => say(2, { t: "ask", text: "Is there a test that covers a session going stale?" }), 1200);
if (as === "guest") {
  say(0, { t: "room", topic: "lobby", auto: false });
  toPage.push((m) => { if (m.t === "item" && m.item.status === "waiting") later(() => say(0, { t: "approve", id: m.item.id }), 400); });
}
`;

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/_preview.js") { res.writeHead(200, headers(TYPES[".js"])); return res.end(stub); }
  const file = url.pathname.startsWith("/_lobby/") ? path.join(design, url.pathname.slice(8)) : path.join(dist, url.pathname === "/" ? "page.html" : url.pathname);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(file);
  // The stand-in goes first, then host.js, as on the host's Mac where it runs beside the page.
  if (file.endsWith(".html")) body = body.toString().replace('<script type="module"', '<script src="/_preview.js"></script>\n<script src="/host.js"></script>\n<script type="module"');
  res.writeHead(200, headers(TYPES[path.extname(file)] ?? "application/octet-stream"));
  res.end(body);
}).listen(port, () => console.log(`preview at http://localhost:${port}/page.html`));
