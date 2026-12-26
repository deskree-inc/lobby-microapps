// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ under the content security
// policy and sandbox Lobby serves it with, Lobby's design files under /_lobby/, and a stand-in for window.lobby and
// document.modelContext. Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder,
// as for `npm run check` (default ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget.
// ?store=x names the saved state, kept by this server while it runs, so the page and the widget share it.
// The notes folder is dev/notes; ?nofolder starts with none picked. The stand-in agent answers what
// window.script(request) returns, by default the lines of dev/answers.jsonl whose quote is in the notes it was given.
// ?fail makes every task fail, ?off starts with the agent switched off, ?old is a Lobby with no folder calls.
// ?unseen is the copy of the page Lobby keeps running out of sight during a session.
// ?as=host is a live quiz you host with three made-up classmates, ?as=guest one you joined, with host.js in the page.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist"), notes = path.join(here, "notes");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4414);
const own = `http://localhost:${port}`;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const POLICY = `default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own} data: blob:; font-src ${own}; connect-src ${own}; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts`;
const answers = path.join(here, "answers.jsonl");

const stub = `
const q = new URLSearchParams(location.search), at = "/_preview/state?store=" + encodeURIComponent(q.get("store") ?? "main");
let queue = Promise.resolve();
const call = (body) => (queue = queue.then(async () => (await fetch(at, { method: "POST", body: JSON.stringify(body) })).json()));
let on = !q.has("off"), picked = !q.has("nofolder");
Object.assign(window, { asked: [], tasks: [] });
const ANSWERS = ${fs.existsSync(answers) ? JSON.stringify(fs.readFileSync(answers, "utf8")) : '""'};
const letters = (s) => s.toLowerCase().replace(/[^\\p{L}\\p{N}]/gu, "");
window.script = ({ data }) => {
  const given = letters(data);
  return ANSWERS.split("\\n").filter((l) => { try { return given.includes(letters(JSON.parse(l).quote).slice(0, 24)); } catch { return false; } }).join("\\n");
};
function task(req, onEvent) {
  const t = { id: "t" + window.tasks.length, req, over: false };
  const end = (e) => { if (!t.over) { t.over = true; onEvent(e); } };
  t.cancel = () => end({ type: "done", outcome: "cancelled" });
  window.tasks.push(t);
  (async () => {
    const text = q.has("fail") ? "" : await window.script(req);
    for (let i = 0; i < text.length; i += 60) {
      await new Promise((r) => setTimeout(r, window.pace ?? 3));
      if (t.over) return;
      onEvent({ type: "text", text: text.slice(i, i + 60), message: 0 });
    }
    end(q.has("fail") ? { type: "done", outcome: "failed", reason: "Your Claude usage limit is reached. Try again once it resets." } : { type: "done", outcome: "completed" });
  })();
  return { ok: true, taskId: t.id };
}
const folder = async (what, p) => { const r = await fetch("/_preview/" + what + "?path=" + encodeURIComponent(p ?? "")); if (!r.ok) throw new Error("There is no file at that path."); return r.json(); };

// The made-up classmates, and host.js beside the page as on the host's computer.
const as = q.get("as"), you = as === "guest" ? 2 : 0, toHost = [], toPage = [], onNow = [];
const people = [{ participant: 0, name: as === "guest" ? "Maya" : "Alex" }, { participant: 1, name: "Theo" }, { participant: 2, name: as === "guest" ? "Alex" : "Priya" }, { participant: 3, name: "Jun" }];
let now = as ? { role: as === "guest" ? "guest" : "host", you, state: "live", people, path: "direct" } : undefined;
const copy = (d) => JSON.parse(JSON.stringify(d));
const hostSays = (from, d) => setTimeout(() => toHost.forEach((cb) => cb(from, copy(d))));
window.hostSays = hostSays;
let seen = "";
const classmates = (m) => {
  if (m.t !== "quiz" || !as) return;
  const key = m.id + ":" + m.n + ":" + m.phase;
  if (key === seen) return;
  seen = key;
  const others = people.filter((p) => p.participant !== you).map((p) => p.participant), slow = Number(q.get("slow") ?? 500);
  if (m.phase === "question") for (const p of others) setTimeout(() => hostSays(p, { t: "pick", n: m.n, pick: (m.n * p + p) % 4 }), slow * (p + 1));
  if (as === "guest" && m.phase === "shown") setTimeout(() => hostSays(0, { t: "next" }), Number(q.get("read") ?? 1500));
};
window.lobby = {
  state: {
    get: async (key) => (await call({ get: key })).value,
    set: async (key, value) => { await call({ set: key, value }); },
    remove: async (key) => { await call({ remove: key }); },
    keys: async () => (await call({})).keys,
  },
  agent: { run: async (req, onEvent) => (on ? task(req, onEvent) : { ok: false, reason: "Agent tasks are switched off for this microapp" }), cancel: async (id) => { window.tasks.find((t) => t.id === id)?.cancel(); } },
  permissions: { request: async (names) => { window.asked.push(...names); if (q.has("refuse")) return false; on = true; return true; } },
  ...(q.has("old") ? {} : { folders: {
    list: async () => [{ index: 0, purpose: "the notes you want to be quizzed on", write: false, ready: picked, name: picked ? "Uni notes" : null }],
    pick: async () => { picked = true; return { ok: true }; },
    entries: (_, dir) => folder("entries", dir),
    read: async (_, p) => (await folder("read", p)).data,
  } }),
  surface: async () => (q.has("unseen") ? "background" : "page"),
  openPage: async () => { window.opened = true; return true; },
  shared: {
    open: async () => ({ ok: false, reason: "Set a relay in settings first." }),
    join: async () => ({ ok: false, reason: "The person did not join." }),
    current: async () => now,
    send: async (d) => { hostSays(you, d); return { ok: true }; },
    onMessage: (cb) => { toPage.push(cb); return () => {}; },
    onChange: (cb) => { onNow.push(cb); return () => {}; },
    leave: async () => { now = undefined; onNow.forEach((cb) => cb(undefined)); },
    copyInvitation: async () => ({ ok: true }),
  },
  host: {
    people: async () => people, onJoin: () => () => {}, onLeave: () => () => {},
    onMessage: (cb) => { toHost.push(cb); return () => {}; },
    send: async (to, d) => { const m = copy(d); if (to === "all") setTimeout(() => classmates(m)); if (to === "all" || to === you) setTimeout(() => toPage.forEach((cb) => cb(m))); return { ok: true }; },
  },
};
window.tools = {};
document.modelContext = { registerTool: ({ name, execute }) => { window.tools[name] = execute; }, unregisterTool: (name) => { delete window.tools[name]; } };
`;

const stores = new Map();
const inNotes = (p) => { const f = path.resolve(notes, p); if (f !== notes && !f.startsWith(notes + path.sep)) throw new Error("outside"); return f; };
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), name = url.pathname === "/" ? "/page.html" : url.pathname;
  const send = (code, body, type = "text/plain") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store", "access-control-allow-origin": "*", "content-security-policy": POLICY }); res.end(body); };
  try {
    if (name === "/favicon.ico") return send(204, "");
    if (name === "/_preview/lobby.js") return send(200, stub, TYPES[".js"]);
    if (name === "/_preview/entries") {
      const dir = inNotes(url.searchParams.get("path"));
      return send(200, JSON.stringify(fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith(".")).map((e) => { const s = fs.statSync(path.join(dir, e.name)); return { name: e.name, kind: e.isDirectory() ? "folder" : "file", size: e.isDirectory() ? 0 : s.size, modified: Math.round(s.mtimeMs) }; }).sort((a, b) => (a.name < b.name ? -1 : 1))), TYPES[".json"]);
    }
    if (name === "/_preview/read") return send(200, JSON.stringify({ data: fs.readFileSync(inNotes(url.searchParams.get("path"))).toString("base64") }), TYPES[".json"]);
    if (name === "/_preview/state") {
      let text = "";
      for await (const c of req) text += c;
      const id = url.searchParams.get("store"), s = stores.get(id) ?? {}, r = JSON.parse(text);
      stores.set(id, s);
      if (r.set) s[r.set] = r.value;
      if (r.remove) delete s[r.remove];
      return send(200, JSON.stringify({ value: r.get ? s[r.get] : undefined, keys: Object.keys(s) }), TYPES[".json"]);
    }
    const root = name.startsWith("/_lobby/") ? design : dist, file = path.join(root, name.replace(/^\/_lobby/, ""));
    if (!file.startsWith(root + path.sep)) return send(403, "no");
    let body = fs.readFileSync(file);
    if (name === "/page.html" || name === "/widget.html") body = String(body).replace(/<script type="module"/, `<script src="/_preview/lobby.js"></script>\n${url.searchParams.has("as") ? '<script src="/host.js"></script>\n' : ""}<script type="module"`);
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on ${own}`));
