// A preview of the page outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's design
// files under /_lobby/, and a stand-in for window.lobby that holds one project with a map already built (fixture.json).
// Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check`
// (default ../../lobby/apps/lobby).
// ?agents gives the project sessions of every agent Lobby connects, and of one no version knows.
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
// project depends on, fixture-deps.json after three seconds; or, asked for its screens, fixture-screens.json.
// git log, for the Changes map, is made up here: 60 commits over the last 80 days, most of them in a few folders.
const LOG = (() => {
  const sets = [["src/main/index.ts", "src/main/hotkey.ts"], ["src/main/watch/poll.ts", "src/main/db/items.ts"], ["src/renderer/picker/list.tsx", "src/renderer/ui/row.tsx"], ["src/renderer/picker/list.tsx", "src/renderer/picker/search.tsx", "tests/picker.test.ts"],
    ["workers/sync/push.ts", "src/main/watch/poll.ts"], ["src/renderer/settings/index.tsx", "src/main/prefs.ts"], ["src/main/db/items.ts", "migrations/004_pins.sql"], ["README.md", "docs/sync.md"], ["src/renderer/picker/preview.tsx"], ["package.json", "package-lock.json"]];
  const now = Math.floor(Date.now() / 1000);
  return Array.from({ length: 60 }, (_, i) => "\0" + (now - i * 115000) + "\n\n" + sets[(i * 7 + (i % 3)) % (i % 4 ? 5 : sets.length)].join("\n") + "\n").join("");
})();
// fixture-more.json: two more made-up projects, with only their maps (for the pictures on the Community page).
const stub = (map, deps, code, screens, more) => `
const MORE = {"flows": [{"id": "copy", "name": "Copy is kept", "starts": "the person copies text", "steps": [{"from": "watcher", "to": "pasteboard", "what": "reads"}, {"from": "watcher", "to": "history", "what": "saves"}]}, {"id": "launch", "name": "App starts", "starts": "the person opens the app", "steps": [{"from": "tooling", "to": "main", "what": "packaged build runs"}, {"from": "main", "to": "prefs", "what": "loads the settings"}, {"from": "main", "to": "watcher", "what": "starts the poll timer"}]}, {"id": "browse", "name": "Browse history", "starts": "the hotkey", "steps": [{"from": "main", "to": "picker", "what": "opens the picker"}, {"from": "main", "to": "history", "what": "reads recent items"}]}, {"id": "bad", "name": "Not on the links", "starts": "x", "steps": [{"from": "settings", "to": "history", "what": "no such link"}, {"from": "history", "to": "relay", "what": "nor this"}]}]};
const project = { id: "/Users/you/Projects/clipdeck", name: "clipdeck", harnesses: new URLSearchParams(location.search).has("agents") ? ["claude-code", "codex", "cursor", "opencode", "antigravity", "made-up-agent"] : ["claude-code"], places: [{ folder: "/Users/you/Projects/clipdeck", worktree: false }] };
const others = ${JSON.stringify(more)}.map((m) => ({ project: { id: "/Users/you/Projects/" + m.name, name: m.name, harnesses: [m.harness], places: [{ folder: "/Users/you/Projects/" + m.name, worktree: false }] }, ago: m.ago, map: m.map }));
// (the page keeps a map under its project's hash: page.ts, hashOf)
const hashOf = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16); };
const mapOf = (key) => { const o = others.find((x) => key === "map:" + hashOf(x.project.id)); return o ? { v: 2, project: o.project.id, name: o.project.name, at: Date.now() - o.ago, map: o.map } : { v: 2, project: project.id, name: project.name, at: Date.now() - 180000, map: ${JSON.stringify(map)} }; };
const kept = new Map();
let stop = () => {};
window.lobby = {
  sessions: { projects: async () => [project, ...others.map((o) => o.project)] },
  state: {
    get: async (key) => kept.get(key) ?? (key.startsWith("map:") ? mapOf(key) : undefined),
    set: async (key, value) => { kept.set(key, value); },
    remove: async (key) => { kept.delete(key); },
  },
  // (?nocommands: the commands permission is refused, as when the person says Don't allow)
  permissions: { request: async (names) => !(names.includes("commands") && new URLSearchParams(location.search).has("nocommands")) },
  openSettings: async () => { console.log("openSettings"); },
  // (git, as the Code map runs it: its files, then what they import, a second each)
  commands: {
    run: async (argv, opts) => {
      (window.ran ??= []).push(argv);   // (what the page ran, for the end-to-end test)
      await new Promise((r) => setTimeout(r, 1000));
      const q = new URLSearchParams(location.search);
      if (q.has("nocommands")) return { ok: false, reason: "Commands are switched off for this microapp." };
      // (Lobby's own limit, run-command.ts there: a command its dialog could not show in 40 rows of 40 is refused)
      const rows = ["Architecture map wants to run a command.", "It says: " + (opts?.purpose ?? "") + ".", ...argv.map((a, i) => (i ? "Argument: " : "Program: ") + JSON.stringify(a)), "Folder: /Users/someone/Library/Application Support/Lobby/microapp-data/architecture-map/work", "", "Always runs this exact command without asking again. Stop it in Settings."]
        .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0);
      if (rows > 40) return { ok: false, reason: "This command is not valid." };
      // (?nogit: the project is not a git repository, so find lists its files)
      if (q.has("nogit") && (argv.includes("ls-files") || argv.includes("log"))) return { ok: true, code: 128, stdout: "", stderr: "fatal: not a git repository (or any of the parent directories): .git", truncated: false };
      if (argv[0].endsWith("/find")) return { ok: true, code: 0, stdout: ${JSON.stringify(code.files)}.map((f) => argv[1] + "/" + f).join("\0") + "\0", stderr: "", truncated: false };
      const out = argv.includes("log") ? ${JSON.stringify(LOG)} : argv.includes("ls-files") ? ${JSON.stringify(code.files)}.join("\\0") + "\\0" : ${JSON.stringify(code.grep)};
      return { ok: true, code: 0, stdout: out, stderr: "", truncated: false };
    },
  },
  agent: {
    run: async (req, on) => {
      let n = 0;
      const leans = req.prompt.startsWith("You list what"), names = req.prompt.startsWith("You name the parts"), more = req.prompt.startsWith("You find more flows"), seen = req.prompt.startsWith("You map the screens");
      const timer = setInterval(() => {
        if (leans || names || more || seen) n = 8;
        if (++n <= 7) return on({ type: "text", text: "step " + n, message: n });
        clearInterval(timer);
        const answer = JSON.stringify(seen ? ${JSON.stringify(screens)} : more ? MORE : names ? ${JSON.stringify(code.answer)} : leans ? ${JSON.stringify(deps)} : ${JSON.stringify(map)});
        on({ type: "text", text: answer.slice(0, 200), message: 8 });
        on({ type: "text", text: answer.slice(200), message: 8 });
        // (?fail: the agent stops before it finishes, with Lobby's sentence for why)
        if (new URLSearchParams(location.search).has("fail")) on({ type: "done", outcome: "failed", reason: "Claude Code is not signed in. Run claude in a terminal and type /login, then try again." });
        else on({ type: "done", outcome: "completed" });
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
    if (name === "/favicon.ico") return send(204, "");   // (a browser asks; Lobby shows the icon itself)
    if (name === "/_preview/lobby.js") return send(200, stub(...["fixture.json", "fixture-deps.json", "fixture-code.json", "fixture-screens.json", "fixture-more.json"].map((f) => JSON.parse(fs.readFileSync(path.join(here, f), "utf8")))), TYPES[".js"]);
    const root = name.startsWith("/_lobby/") ? design : dist, file = path.join(root, name.replace(/^\/_lobby/, ""));
    if (!file.startsWith(root + path.sep)) return send(403, "no");
    let body = fs.readFileSync(file);
    if (name === "/page.html") body = String(body).replace('<script type="module" src="page.js">', '<script src="/_preview/lobby.js"></script>\n<script type="module" src="page.js">');
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on http://localhost:${port}`));
