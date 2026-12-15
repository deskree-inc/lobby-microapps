// A preview of the page outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's design
// files under /_lobby/, and a stand-in for window.lobby that holds one project with a map already built (fixture.json).
// Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check`
// (default ../../lobby/apps/lobby).
// The pretend agent writes as Lobby passes a real one on: each message in pieces, with nothing between messages.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4378);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

// window.lobby, as far as the page uses it: one project, its map kept under whatever key the page asks for, and an
// agent that plays a read: a step every second and a half, then the same map as its answer; or, asked what the
// project depends on, fixture-deps.json after three seconds.
const stub = (map, deps, code) => `
const MORE = {"flows": [{"id": "copy", "name": "Copy is kept", "starts": "the person copies text", "steps": [{"from": "watcher", "to": "pasteboard", "what": "reads"}, {"from": "watcher", "to": "history", "what": "saves"}]}, {"id": "launch", "name": "App starts", "starts": "the person opens the app", "steps": [{"from": "tooling", "to": "main", "what": "packaged build runs"}, {"from": "main", "to": "prefs", "what": "loads the settings"}, {"from": "main", "to": "watcher", "what": "starts the poll timer"}]}, {"id": "browse", "name": "Browse history", "starts": "the hotkey", "steps": [{"from": "main", "to": "picker", "what": "opens the picker"}, {"from": "main", "to": "history", "what": "reads recent items"}]}, {"id": "bad", "name": "Not on the links", "starts": "x", "steps": [{"from": "settings", "to": "history", "what": "no such link"}, {"from": "history", "to": "relay", "what": "nor this"}]}]};
const project = { id: "/Users/you/Projects/clipdeck", name: "clipdeck", harnesses: ["claude-code"], places: [{ folder: "/Users/you/Projects/clipdeck", worktree: false }] };
const kept = new Map();
let stop = () => {};
window.lobby = {
  sessions: { projects: async () => [project] },
  state: {
    get: async (key) => kept.get(key) ?? (key.startsWith("map:") ? { v: 2, project: project.id, name: project.name, at: Date.now() - 180000, map: ${JSON.stringify(map)} } : undefined),
    set: async (key, value) => { kept.set(key, value); },
    remove: async (key) => { kept.delete(key); },
  },
  permissions: { request: async () => true },
  // (git, as the Code map runs it: its files, then what they import, a second each)
  commands: {
    run: async (argv) => {
      await new Promise((r) => setTimeout(r, 1000));
      const out = argv.includes("ls-files") ? ${JSON.stringify(code.files)}.join("\\0") + "\\0" : ${JSON.stringify(code.grep)};
      return { ok: true, code: 0, stdout: out, stderr: "", truncated: false };
    },
  },
  agent: {
    run: async (req, on) => {
      let n = 0;
      const leans = req.prompt.startsWith("You list what"), names = req.prompt.startsWith("You name the parts"), more = req.prompt.startsWith("You find more flows");
      const timer = setInterval(() => {
        if (leans || names || more) n = 8;
        if (++n <= 7) return on({ type: "text", text: "step " + n, message: n });
        clearInterval(timer);
        const answer = JSON.stringify(more ? MORE : names ? ${JSON.stringify(code.answer)} : leans ? ${JSON.stringify(deps)} : ${JSON.stringify(map)});
        on({ type: "text", text: answer.slice(0, 200), message: 8 });
        on({ type: "text", text: answer.slice(200), message: 8 });
        on({ type: "done", outcome: "completed" });
      }, leans ? 3000 : 1500);
      stop = () => { clearInterval(timer); on({ type: "done", outcome: "cancelled" }); };
      return { ok: true, taskId: "preview" };
    },
    cancel: async () => stop(),
  },
};
`;

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x"), name = url.pathname === "/" ? "/page.html" : url.pathname;
  const send = (code, body, type = "text/plain") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
  try {
    if (name === "/_preview/lobby.js") return send(200, stub(...["fixture.json", "fixture-deps.json", "fixture-code.json"].map((f) => JSON.parse(fs.readFileSync(path.join(here, f), "utf8")))), TYPES[".js"]);
    const root = name.startsWith("/_lobby/") ? design : dist, file = path.join(root, name.replace(/^\/_lobby/, ""));
    if (!file.startsWith(root + path.sep)) return send(403, "no");
    let body = fs.readFileSync(file);
    if (name === "/page.html") body = String(body).replace('<script type="module" src="page.js">', '<script src="/_preview/lobby.js"></script>\n<script type="module" src="page.js">');
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on http://localhost:${port}`));
