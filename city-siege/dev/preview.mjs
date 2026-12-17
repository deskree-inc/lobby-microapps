// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget.
//
// The other microapps are played by the stand-in: tools.call answers from what the test or ?seed put in
// localStorage under "fake:<app>", and window.fake.set(app, value) / window.fake.fail(app, reason) change it. Events
// go to every tab through a BroadcastChannel (window.emit(app, event, data) sends one as that app) and are logged in
// window.published. Tool calls are logged in window.called, agent tasks in window.tasks.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4410);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const HOUR = 3600000, now = Date.now(), iso = (t) => new Date(t).toISOString();
const SEED = {
  "code-city": { project: "clipdeck", folder: "/Users/you/Projects/clipdeck", largest: [
    { path: "src/sync/relay.ts", size: 48000 }, { path: "src/ui/board.ts", size: 36000 }, { path: "src/store/items.ts", size: 21000 },
    { path: "src/watch/poll.ts", size: 9000 }, { path: "src/auth/login.ts", size: 15000 }, { path: "package.json", size: 3000 },
    { path: "src/ui/theme.css", size: 12000 }, { path: "README.md", size: 7000 }, { path: "src/main.ts", size: 26000 }, { path: "src/api/client.ts", size: 18000 },
  ], mostChanged: [{ path: "src/sync/relay.ts", commits: 14 }, { path: "src/ui/pin.ts", commits: 6 }] },
  "pr-radar": { readAt: iso(now - 5 * 60000), prs: [
    { repo: "you/clipdeck", number: 41, title: "Pin items to the top of the board", url: "https://github.com/you/clipdeck/pull/41", checks: "failing", failingChecks: ["test (macos)", "lint"] },
    { repo: "you/storefront", number: 7, title: "Cache prices for ten minutes", url: "https://github.com/you/storefront/pull/7", checks: "failing", failingChecks: ["e2e"] },
  ] },
  "handoff-notes": { notes: [
    { id: "n1", project: "/Users/you/Projects/clipdeck", kind: "blocker", text: "The sync test needs a running relay: src/sync/relay.ts hangs on a cold start.", by: "Claude Code", written: iso(now - 30 * HOUR) },
    { id: "n2", project: "/Users/you/Projects/storefront", kind: "blocker", text: "Stripe test keys expired; checkout tests cannot run.", by: "Codex", written: iso(now - 3 * HOUR) },
  ] },
  "ask-me-desk": { questions: [
    { id: "q1", project: "/Users/you/Projects/clipdeck", status: "open", question: "Should pinned items survive a restart, or reset each launch?", assumption: "Keep them across restarts.", urgent: true, by: "Claude Code", asked: iso(now - 50 * 60000) },
  ] },
  "crew-radio": { collisions: [
    { between: [{ person: "you", agent: "pin-items", project: "clipdeck", since: iso(now - 20 * 60000) }, { person: "Sam", agent: "theme", project: "clipdeck", since: iso(now - 40 * 60000) }], where: ["src/ui/board.ts"] },
  ] },
};
const read = () => JSON.parse(localStorage.getItem("state") ?? "{}");
const fakeOf = (app) => { const v = localStorage.getItem("fake:" + app); return v ? JSON.parse(v) : q.has("seed") ? { value: SEED[app] } : { fail: "The microapp's manifest does not list that tool." }; };
window.fake = {
  set: (app, value) => localStorage.setItem("fake:" + app, JSON.stringify({ value })),
  fail: (app, reason) => localStorage.setItem("fake:" + app, JSON.stringify({ fail: reason })),
};
window.called = []; window.tasks = []; window.asked = []; window.opened = []; window.published = [];
let granted = q.has("projects");
const PROJECTS = [{ id: "/Users/you/Projects/clipdeck", name: "clipdeck", harnesses: ["claude-code"], places: [{ folder: "/Users/you/Projects/clipdeck", branch: "main", worktree: false }] }];
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); localStorage.setItem("state", JSON.stringify(s)); },
    remove: async (key) => { const s = read(); delete s[key]; localStorage.setItem("state", JSON.stringify(s)); },
    keys: async () => Object.keys(read()),
  },
  sessions: { read: async () => ({ granted, records: [], harnesses: [] }), projects: async () => (granted ? PROJECTS : []), onChange: () => () => {} },
  permissions: { request: async (names) => { window.asked.push(...names); if (names.includes("agent-projects")) granted = true; return true; } },
  surface: async () => (location.pathname.includes("widget") ? "widget" : "page"),
  openPage: async () => { window.opened.push("page"); return true; },
  openLink: async (url) => { window.opened.push(url); return true; },
  tools: {
    call: async (app, tool, input) => {
      window.called.push({ app, tool, input });
      if (app === "code-city" && tool === "go_to_file") return { ok: true, project: "clipdeck", path: input.path };
      const f = fakeOf(app);
      if (f.fail) throw new Error(f.fail);
      return structuredClone(f.value);
    },
  },
  agent: {
    run: async (opts, onEvent) => {
      const taskId = "t" + (window.tasks.length + 1);
      window.tasks.push({ taskId, ...opts });
      setTimeout(() => onEvent({ type: "text", text: "Looking at relay.ts… ", message: 0 }), 50);
      setTimeout(() => onEvent({ type: "text", text: "Start in src/sync/relay.ts: the cold start waits on a socket that never opens.", message: 1 }), 120);
      setTimeout(() => onEvent({ type: "done", outcome: "completed" }), 200);
      return { ok: true, taskId };
    },
    cancel: async () => {},
  },
  events: {
    publish: async (event, data) => { window.published.push({ event, data }); deliver("city-siege", event, data); bus.postMessage({ app: "city-siege", event, data }); return { ok: true }; },
    on: (microapp, event, cb) => { const l = { microapp, event, cb }; listeners.push(l); return () => listeners.splice(listeners.indexOf(l), 1); },
  },
};
const listeners = [], bus = new BroadcastChannel("events");
const deliver = (app, event, data) => { for (const l of [...listeners]) if (l.microapp === app && l.event === event) l.cb(structuredClone(data)); };
bus.onmessage = (m) => deliver(m.data.app, m.data.event, m.data.data);
window.emit = (app, event, data) => { deliver(app, event, data); bus.postMessage({ app, event, data }); };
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
