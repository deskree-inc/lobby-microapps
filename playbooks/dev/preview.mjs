// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget (?size=medium draws it at that size).
// The stand-in keeps the state in sessionStorage, so the page and the widget in two tabs share it, and serves the
// tools as window.tools[name](input), for the end-to-end tests. ?projects lets the page see two made-up projects and
// run tasks on them; ?fail makes every task fail; ?closed answers every follow-up as closed.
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
const read = () => JSON.parse(sessionStorage.getItem("state") ?? "{}");
const PROJECTS = [
  { id: "/Users/you/Projects/clipdeck", name: "clipdeck", harnesses: ["claude-code"], places: [{ folder: "/Users/you/Projects/clipdeck", branch: "main", worktree: false }] },
  { id: "/Users/you/Projects/relay", name: "relay", harnesses: ["codex"], places: [{ folder: "/Users/you/Projects/relay", branch: "main", worktree: false }] },
];
let granted = q.has("projects");
window.asked = [];
window.tasks = [];
window.ended = [];
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); sessionStorage.setItem("state", JSON.stringify(s)); },
    remove: async (key) => { const s = read(); delete s[key]; sessionStorage.setItem("state", JSON.stringify(s)); },
    keys: async () => Object.keys(read()),
  },
  sessions: {
    read: async () => ({ granted: false, records: [], harnesses: [] }),
    projects: async () => (granted ? PROJECTS : []),
    onChange: () => () => {},
  },
  agent: {
    // A made-up agent: it says something on the way, then answers one line per step; ?fail makes it fail.
    run: async (req, onEvent) => {
      if (!granted) return { ok: false, reason: "Agent tasks are switched off for this microapp" };
      const id = "t" + window.tasks.length, task = { id, req, cancelled: false, onCancel: () => onEvent({ type: "done", outcome: "cancelled" }) };
      window.tasks.push(task);
      const steps = (req.data ?? "").split("\\n").filter((l) => /^\\d+\\./.test(l));
      const say = (ms, f) => setTimeout(() => { if (!task.cancelled) f(); }, ms);
      say(50, () => onEvent({ type: "text", text: "Looking at the project…", message: 0 }));
      steps.forEach((s, i) => say(100 + i * 60, () => onEvent({ type: "text", text: s.split(" ").slice(0, 4).join(" ") + ": looks fine.\\n", message: 1 })));
      say(150 + steps.length * 60, () => q.has("fail")
        ? onEvent({ type: "done", outcome: "failed", reason: "Your Claude usage limit is reached. Try again once it resets." })
        : (onEvent({ type: "text", text: "Result: ready.", message: 1 }), onEvent({ type: "done", outcome: "completed" })));
      return { ok: true, taskId: id };
    },
    // A follow-up on a kept task: the made-up agent answers the question in one line. ?closed: Lobby closed it.
    followUp: async (id, req, onEvent) => {
      const last = window.tasks.find((t) => t.id === id);
      if (q.has("closed") || !last?.req.keep || last.ended) return { ok: false, reason: "The agent's session has closed." };
      const task = { id: "t" + window.tasks.length, req: { ...last.req, prompt: req.prompt, data: req.data, followUpOf: id }, cancelled: false, onCancel: () => onEvent({ type: "done", outcome: "cancelled" }) };
      window.tasks.push(task);
      setTimeout(() => { if (!task.cancelled) onEvent({ type: "text", text: "About that: " + req.prompt.length + " characters asked, answered.", message: 0 }); }, 50);
      setTimeout(() => { if (!task.cancelled) onEvent({ type: "done", outcome: "completed" }); }, 120);
      return { ok: true, taskId: task.id };
    },
    end: async (id) => { const t = window.tasks.find((t) => t.id === id); if (t) { t.ended = true; window.ended.push(id); } },
    cancel: async (id) => { const t = window.tasks.find((t) => t.id === id); if (t && !t.cancelled) { t.cancelled = true; setTimeout(() => t.onCancel?.(), 0); } },
  },
  permissions: { request: async (names) => { window.asked.push(...names); if (names.includes("agent-projects")) granted = true; return true; } },
  openPage: async () => { window.opened = true; return true; },
};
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
