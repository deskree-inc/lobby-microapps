// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget (?size=medium draws it at that size).
//
// The stand-in's commands.run really runs git (and only git) on this machine, without a dialog, so the city is a real
// repository: PREVIEW_REPOS is a list of folders split by ":" (default: this repository, and Lobby's checkout when it
// is there). window.agentAt(folder) makes a stand-in session in that folder move, as an agent's edit would.
// The stand-in keeps state in sessionStorage. ?noperm starts with the permissions off.
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const lobbyApp = process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby");
const design = path.join(lobbyApp, "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4393);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const repos = (process.env.PREVIEW_REPOS ?? [path.join(here, "../.."), path.join(lobbyApp, "../..")].join(":")).split(":").filter((f) => fs.existsSync(path.join(f, ".git"))).map((f) => path.resolve(f));
const PROJECTS = repos.map((f) => ({ id: f, name: path.basename(f), harnesses: ["claude-code"], places: [{ folder: f, branch: "main", worktree: false }] }));

const stub = `
const q = new URLSearchParams(location.search);
const PROJECTS = ${JSON.stringify(PROJECTS)};
// ?crowded: a folder outside git first on the list, a project with worktrees, and two projects of one name, as on a
// Mac where agents have worked in many folders.
if (q.has("crowded")) {
  const home = PROJECTS[0];
  PROJECTS.unshift({ id: "/Users/you/Projects", name: "Projects", harnesses: ["claude-code"], places: [{ folder: "/Users/you/Projects", branch: null, worktree: false }] });
  home.places.push({ folder: home.places[0].folder + "/.worktrees/fix-a", branch: "fix/a", worktree: true }, { folder: home.places[0].folder + "/.worktrees/spike", branch: null, worktree: true });
  PROJECTS.push({ id: "/Users/you/clone/" + home.name, name: home.name, harnesses: ["claude-code"], places: [{ folder: "/Users/you/clone/" + home.name, branch: "main", worktree: false }] });
}
const read = () => JSON.parse(sessionStorage.getItem("state") ?? "{}");
let granted = !q.has("noperm");
const listeners = new Set();
const records = PROJECTS.map((p, i) => ({ key: "k" + i, harness: "claude-code", sessionId: "s" + i, cwd: p.places[0].folder, origin: "outside", status: "idle", lastEventAt: 1 }));
const feed = () => ({ granted, records: granted ? structuredClone(records) : [], harnesses: [] });
window.agentAt = (folder) => { const r = records.find((x) => x.cwd === folder); r.status = "running"; r.lastEventAt = Date.now(); for (const l of listeners) l(feed()); };
window.ran = [];
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); sessionStorage.setItem("state", JSON.stringify(s)); },
    remove: async (key) => { const s = read(); delete s[key]; sessionStorage.setItem("state", JSON.stringify(s)); },
    keys: async () => Object.keys(read()),
  },
  sessions: {
    read: async () => feed(),
    projects: async () => (granted ? PROJECTS : []),
    onChange: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
  },
  commands: {
    run: async (argv, opts) => {
      window.ran.push({ argv, purpose: opts && opts.purpose });
      const r = await fetch("/_preview/run", { method: "POST", body: JSON.stringify(argv) });
      return r.json();
    },
  },
  permissions: { request: async (names) => { granted = true; return true; } },
  openPage: async () => { window.opened = true; return true; },
  showFolder: async (p) => { window.shownFolder = p; return true; },
  // events reach every frame of the preview, across tabs, as Lobby sends them to every frame that hears them
  events: (() => {
    const ch = new BroadcastChannel("events"), subs = [];
    window.published = [];
    const deliver = (m) => { for (const s of subs) if (s.app === m.app && s.event === m.event) s.cb(structuredClone(m.data)); };
    ch.onmessage = (e) => deliver(e.data);
    return {
      publish: async (event, data) => { const m = { app: "code-city", event, data }; window.published.push(m); ch.postMessage(m); deliver(m); return { ok: true }; },
      on: (app, event, cb) => { const s = { app, event, cb }; subs.push(s); return () => subs.splice(subs.indexOf(s), 1); },
    };
  })(),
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
    if (name === "/_preview/run" && req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const argv = JSON.parse(body);
        // only git, only in one of the preview's repositories
        if (argv[0] !== "/usr/bin/git" || argv[1] !== "-C" || !repos.includes(argv[2])) return send(200, JSON.stringify({ ok: false, reason: "The preview runs only git in its own repositories." }), TYPES[".json"]);
        execFile("git", argv.slice(1), { maxBuffer: 1024 * 1024, encoding: "utf8" }, (err, stdout, stderr) => {
          const truncated = !!err && err.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER";
          send(200, JSON.stringify({ ok: true, code: err && !truncated ? (typeof err.code === "number" ? err.code : 1) : 0, stdout, stderr, truncated }), TYPES[".json"]);
        });
      });
      return;
    }
    const root = name.startsWith("/_lobby/") ? design : dist, file = path.join(root, name.replace(/^\/_lobby/, ""));
    if (!file.startsWith(root + path.sep)) return send(403, "no");
    let body = fs.readFileSync(file);
    if (name === "/page.html" || name === "/widget.html") body = String(body).replace(/<script type="module"/, '<script src="/_preview/lobby.js"></script>\n<script type="module"');
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on http://localhost:${port}`));
