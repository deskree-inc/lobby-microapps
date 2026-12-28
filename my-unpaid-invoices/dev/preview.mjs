// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ under the content security
// policy and sandbox Lobby serves it with, Lobby's design files under /_lobby/, and a stand-in for window.lobby and
// document.modelContext. Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder,
// as for `npm run check` (default ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget.
// ?store=x names the saved state, kept by this server while it runs, so the page and the widget share it.
// The invoices folder is a copy of dev/invoices made for each store; none is picked until the page asks, or with
// ?picked. The stand-in agent (dev/stand-in.mjs) answers unless window.script says otherwise. ?fail makes every task
// fail, ?refuse says no to Lobby's questions, ?old is a Lobby with no folder calls. ?day=2026-12-14 sets the date.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { answer } from "./stand-in.mjs";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist"), made = path.join(here, "invoices");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4416);
const own = `http://localhost:${port}`;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const POLICY = `default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own} data: blob:; font-src ${own}; connect-src ${own}; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts`;

const stub = `
const q = new URLSearchParams(location.search), store = encodeURIComponent(q.get("store") ?? "main");
if (q.has("day")) {
  const Real = Date, start = Real.now(), at = Real.parse(q.get("day") + "T10:00:00");
  window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(at + Real.now() - start); } static now() { return at + Real.now() - start; } };
}
let queue = Promise.resolve();
const post = async (what, body) => { const r = await fetch("/_preview/" + what + "?store=" + store, { method: "POST", body: JSON.stringify(body) }); if (!r.ok) throw new Error("There is no file at that path."); return r.json(); };
const call = (body) => (queue = queue.then(() => post("state", body)));
let picked = q.has("picked");
Object.assign(window, { asked: [], tasks: [], told: [], script: async ({ data }) => (await post("answer", { data })).text });
function task(req, onEvent) {
  const t = { id: "t" + window.tasks.length, req, over: false };
  const end = (e) => { if (!t.over) { t.over = true; onEvent(e); } };
  t.cancel = () => end({ type: "done", outcome: "cancelled" });
  window.tasks.push(t);
  (async () => {
    const text = q.has("fail") ? "" : await window.script(req);
    for (let i = 0; i < text.length; i += 90) {
      await new Promise((r) => setTimeout(r, window.pace ?? Number(q.get("pace") ?? 2)));
      if (t.over) return;
      onEvent({ type: "text", text: text.slice(i, i + 90), message: 0 });
    }
    end(q.has("fail") ? { type: "done", outcome: "failed", reason: "Your Claude usage limit is reached. Try again once it resets." } : { type: "done", outcome: "completed" });
  })();
  return { ok: true, taskId: t.id };
}
window.lobby = {
  state: {
    get: async (key) => (await call({ get: key })).value,
    // (Lobby takes nothing that is not JSON, an undefined included)
    set: async (key, value) => { const no = (v) => v === undefined || (typeof v === "object" && v !== null && Object.values(v).some(no)); if (no(value)) throw new Error("not JSON: " + key); await call({ set: key, value }); },
    remove: async (key) => { await call({ remove: key }); },
    keys: async () => (await call({})).keys,
  },
  agent: { run: async (req, onEvent) => task(req, onEvent), cancel: async (id) => { window.tasks.find((t) => t.id === id)?.cancel(); } },
  permissions: { request: async (names) => { window.asked.push(...names); return !q.has("refuse"); } },
  ...(q.has("old") ? {} : { folders: {
    list: async () => [{ index: 0, purpose: "the invoices you sent", write: false, ready: picked, name: picked ? "Invoices" : null }],
    pick: async () => { if (q.has("refuse")) return { ok: false, reason: "No folder was picked." }; picked = true; return { ok: true }; },
    entries: (_, path) => post("entries", { path: path ?? "" }),
    read: async (_, path) => (await post("read", { path })).data,
  } }),
  notify: async (n) => { window.told.push(n); return { ok: true }; },
  onWake: (cb) => { window.wake = cb; return () => {}; },
  openPage: async () => { window.opened = true; return true; },
};
window.tools = {};
document.modelContext = { registerTool: ({ name, execute }) => { window.tools[name] = execute; }, unregisterTool: (name) => { delete window.tools[name]; } };
`;

const stores = new Map(), folders = fs.mkdtempSync(path.join(os.tmpdir(), "my-unpaid-invoices-preview-"));
process.on("exit", () => fs.rmSync(folders, { recursive: true, force: true }));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit());
const openStore = (id) => {
  if (!stores.has(id)) { const dir = path.join(folders, String(stores.size)); fs.cpSync(made, dir, { recursive: true, preserveTimestamps: true }); stores.set(id, { dir, state: {} }); }
  return stores.get(id);
};
const inside = (dir, p) => { const f = path.resolve(dir, p); if (f !== dir && !f.startsWith(dir + path.sep)) throw new Error("outside"); return f; };
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), name = url.pathname === "/" ? "/page.html" : decodeURIComponent(url.pathname);
  const send = (code, body, type = "text/plain") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store", "access-control-allow-origin": "*", "content-security-policy": POLICY }); res.end(body); };
  const json = (o) => send(200, JSON.stringify(o), TYPES[".json"]);
  try {
    if (name === "/favicon.ico") return send(204, "");
    if (name === "/_preview/lobby.js") return send(200, stub, TYPES[".js"]);
    if (name.startsWith("/_preview/")) {
      let text = "";
      for await (const c of req) text += c;
      const { dir, state } = openStore(url.searchParams.get("store")), r = JSON.parse(text);
      switch (name.slice(10)) {
        case "answer": return json({ text: answer(r.data) });
        // (a test moves and changes files of its own copy of the folder)
        case "folder": return json({ dir });
        case "read": return json({ data: fs.readFileSync(inside(dir, r.path)).toString("base64") });
        case "entries": return json(fs.readdirSync(inside(dir, r.path), { withFileTypes: true }).filter((e) => !e.name.startsWith(".")).map((e) => { const s = fs.statSync(path.join(inside(dir, r.path), e.name)); return { name: e.name, kind: e.isDirectory() ? "folder" : "file", size: e.isDirectory() ? 0 : s.size, modified: Math.round(s.mtimeMs) }; }).sort((a, b) => (a.name < b.name ? -1 : 1)));
        case "state": {
          if (r.set) state[r.set] = r.value;
          if (r.remove) delete state[r.remove];
          return json({ value: r.get ? state[r.get] : undefined, keys: Object.keys(state) });
        }
      }
    }
    const root = name.startsWith("/_lobby/") ? design : dist, file = path.join(root, name.replace(/^\/_lobby/, ""));
    if (!file.startsWith(root + path.sep)) return send(403, "no");
    let body = fs.readFileSync(file);
    if (name === "/page.html" || name === "/widget.html") body = String(body).replace(/<script type="module"/, `<script src="/_preview/lobby.js"></script>\n<script type="module"`);
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on ${own}`));
