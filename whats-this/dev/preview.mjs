// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ under the content security
// policy and sandbox Lobby serves it with, Lobby's design files under /_lobby/, and a stand-in for window.lobby.
// Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check`
// (default ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget. ?store=x names the saved
// state, kept by this server while it runs, so the page and the widget share it. The stand-in agent answers with the
// made-up project in dev/answers. ?off has the permissions switched off until the page asks, ?refuse says no when it
// does, ?fail makes every task fail, ?none has the agent find nothing, ?two has two projects.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname), dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4420), own = `http://localhost:${port}`;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const POLICY = `default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own} data: blob:; font-src ${own}; connect-src ${own}; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts`;
const learn = fs.readFileSync(path.join(here, "answers/learn.jsonl"), "utf8"), ask = fs.readFileSync(path.join(here, "answers/ask.json"), "utf8");

const stub = `
const q = new URLSearchParams(location.search), store = encodeURIComponent(q.get("store") ?? "main");
let queue = Promise.resolve(), on = !q.has("off");
const call = (body) => (queue = queue.then(async () => (await fetch("/_preview/state?store=" + store, { method: "POST", body: JSON.stringify(body) })).json()));
const projects = [{ name: "lantern-books" }, ...(q.has("two") ? [{ name: "till" }] : [])].map((p) => ({ id: "/Users/you/code/" + p.name, name: p.name, harnesses: ["claude-code"], places: [{ folder: "/Users/you/code/" + p.name, branch: "main", worktree: false }] }));
Object.assign(window, { asked: [], tasks: [], links: [] });
window.lobby = {
  state: { get: async (key) => (await call({ get: key })).value, set: async (key, value) => { await call({ set: key, value }); }, remove: async (key) => { await call({ remove: key }); }, keys: async () => (await call({})).keys },
  sessions: { projects: async () => (on ? projects : []) },
  permissions: { request: async (names) => { window.asked.push(...names); if (q.has("refuse")) return false; on = true; return true; } },
  openLink: async (url) => { window.links.push(url); return true; },
  openPage: async () => { window.opened = true; return true; },
  agent: {
    cancel: async (id) => window.tasks.find((t) => t.id === id)?.cancel(),
    run: async (req, onEvent) => {
      if (!on) return { ok: false, reason: "Agent tasks are switched off for this microapp" };
      const t = { id: "t" + window.tasks.length, req, over: false }, end = (e) => { if (!t.over) { t.over = true; onEvent(e); } };
      t.cancel = () => end({ type: "done", outcome: "cancelled" });
      window.tasks.push(t);
      const text = q.has("fail") ? "" : req.data.includes("Value: ") ? (q.has("none") ? '{"none":true,"means":"It looks like an id of a parcel service. Nothing in this project makes or stores one."}' : ${JSON.stringify(ask)}) : q.has("none") ? "There are none." : "I'll read the project first." ;
      const answer = !req.data.includes("Value: ") && !q.has("none") && !q.has("fail") ? ${JSON.stringify(learn)} : "";
      (async () => {
        const wait = () => new Promise((r) => setTimeout(r, Number(q.get("pace") ?? 2)));
        for (const [message, piece] of [text, answer].entries()) for (let i = 0; i < piece.length; i += 90) { await wait(); if (t.over) return; onEvent({ type: "text", text: piece.slice(i, i + 90), message }); }
        end(q.has("fail") ? { type: "done", outcome: "failed", reason: "Your Claude usage limit is reached. Try again once it resets." } : { type: "done", outcome: "completed" });
      })();
      return { ok: true, taskId: t.id };
    },
  },
};
document.modelContext = { registerTool: () => undefined, unregisterTool: () => undefined };
`;

const stores = new Map();
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), name = url.pathname === "/" ? "/page.html" : decodeURIComponent(url.pathname);
  const send = (code, body, type = "text/plain") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store", "access-control-allow-origin": "*", "content-security-policy": POLICY }); res.end(body); };
  try {
    if (name === "/favicon.ico") return send(204, "");
    if (name === "/_preview/lobby.js") return send(200, stub, TYPES[".js"]);
    if (name === "/_preview/state") {
      let text = "";
      for await (const c of req) text += c;
      const r = JSON.parse(text), id = url.searchParams.get("store"), state = stores.get(id) ?? stores.set(id, {}).get(id);
      if (r.set) state[r.set] = r.value;
      if (r.remove) delete state[r.remove];
      return send(200, JSON.stringify({ value: r.get ? state[r.get] : undefined, keys: Object.keys(state) }), TYPES[".json"]);
    }
    const root = name.startsWith("/_lobby/") ? design : dist, file = path.join(root, name.replace(/^\/_lobby/, ""));
    if (!file.startsWith(root + path.sep)) return send(403, "no");
    let body = fs.readFileSync(file);
    if (name === "/page.html" || name === "/widget.html") body = String(body).replace(/<script type="module"/, `<script src="/_preview/lobby.js"></script>\n<script type="module"`);
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch { send(404, "not found"); }
}).listen(port, "127.0.0.1", () => console.log(`preview on ${own}`));
