// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget.
// The stand-in keeps the state in sessionStorage and serves the tools as window.tools[name](input), for the end-to-end
// tests. window.answers is what the made-up agent says, one entry a turn; ?slow makes it write slowly; ?off starts with agent tasks switched off.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4412);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const read = () => JSON.parse(sessionStorage.getItem("state") ?? "{}");
const heard = [];
let granted = !q.has("off");
window.asked = []; window.tasks = []; window.ended = []; window.answers = [];
const turn = (task, onEvent) => {
  window.tasks.push(task);
  const answer = window.answers.shift() ?? { fail: "Your Claude usage limit is reached. Try again once it resets." };
  const text = typeof answer === "string" ? answer : JSON.stringify(answer), size = q.has("slow") ? 60 : 4000, wait = q.has("slow") ? 90 : 5;
  let at = 0;
  task.onCancel = () => { clearInterval(task.timer); onEvent({ type: "done", outcome: "cancelled" }); };
  task.timer = setInterval(() => {
    if (answer.fail) { clearInterval(task.timer); return onEvent({ type: "done", outcome: "failed", reason: answer.fail }); }
    if (at < text.length) { onEvent({ type: "text", text: text.slice(at, at + size), message: 0 }); at += size; return; }
    clearInterval(task.timer); onEvent({ type: "done", outcome: "completed" });
  }, wait);
  return { ok: true, taskId: task.id };
};
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); sessionStorage.setItem("state", JSON.stringify(s)); },
    remove: async (key) => { const s = read(); delete s[key]; sessionStorage.setItem("state", JSON.stringify(s)); },
    keys: async () => Object.keys(read()),
  },
  events: {
    publish: async (event, data) => { for (const [e, cb] of heard) if (e === event) setTimeout(() => cb(structuredClone(data)), 0); return { ok: true }; },
    on: (app, event, cb) => { heard.push([event, cb]); return () => {}; },
  },
  agent: {
    run: async (req, onEvent) => granted ? turn({ id: "t" + window.tasks.length, req }, onEvent) : { ok: false, reason: "Agent tasks are switched off for this microapp" },
    followUp: async (id, req, onEvent) => turn({ id: "t" + window.tasks.length, req, after: id }, onEvent),
    end: async (id) => { window.ended.push(id); },
    cancel: async (id) => { window.tasks.find((t) => t.id === id)?.onCancel(); },
  },
  permissions: { request: async (names) => { window.asked.push(...names); if (names.includes("agent-read")) granted = true; return true; } },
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
