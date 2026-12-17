// A preview of the page and the widget outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it,
// Lobby's design files under /_lobby/, and a stand-in for window.lobby whose projects, git commands and agent come
// from the made-up project in fixture.json. Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR
// is Lobby's app folder, as for `npm run check` (default ../../lobby/apps/lobby).
// The query string sets how the stand-ins behave: ?noprojects (no project until agent-projects is allowed),
// ?nocommands (commands are switched off until allowed), ?decline (the person says Don't run), ?fail (the agent's
// task fails), ?read (the city is already read), ?nocity (Code city is not installed), ?slow (clues come slowly), ?partial
// (the agent writes no clue for the second building).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4398);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const fixture = JSON.parse(fs.readFileSync(path.join(here, "fixture.json"), "utf8"));

const stub = `
const q = new URLSearchParams(location.search);
const fixture = ${JSON.stringify(fixture)};
const NOW = Date.now(), DAY = 86400000;
const FOLDER = "/Users/you/Projects/" + fixture.name;
const files = fixture.files;
const projects = [{ id: FOLDER, name: fixture.name, harnesses: ["claude-code"], places: [{ folder: FOLDER, branch: "main", worktree: false }] }];
// git's answers, in the shapes src/git.ts reads.
const tree = () => files.map(([p, size]) => "100644 blob 0123456789abcdef0123456789abcdef01234567 " + String(size).padStart(7) + "\\t" + p).join("\\0") + "\\0";
const log = () => fixture.commits.map((c) => "\\0" + Math.floor((NOW - c.days * DAY) / 1000) + "\\n\\n" + c.files.join("\\n") + "\\n").join("");
const diff = () => fixture.pending.join("\\0") + "\\0";
// State is kept in sessionStorage, so it lasts through a reload and is shared by the page and the widget; a load
// with another query string starts over.
const KEY = "lost-in-the-city-preview";
if (sessionStorage.getItem(KEY + "-q") !== location.search) sessionStorage.removeItem(KEY);
sessionStorage.setItem(KEY + "-q", location.search);
const kept = () => JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
const keep = (all) => sessionStorage.setItem(KEY, JSON.stringify(all));
if (q.has("read") && !kept().cities) {
  const key = "city:" + (() => { let h = 0x811c9dc5; for (let i = 0; i < FOLDER.length; i++) { h ^= FOLDER.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); })();
  const recent = {};
  for (const c of fixture.commits) for (const f of c.files) recent[f] = Math.max(recent[f] ?? 0, NOW - c.days * DAY);
  keep({ cities: [key], last: FOLDER, [key]: { v: 1, folder: FOLDER, name: fixture.name, at: NOW - 60000, files, recent: Object.entries(recent), pending: fixture.pending } });
}
let projectsOn = !q.has("noprojects"), commands = !q.has("nocommands");
const tools = new Map();
window.ran = [];
window.tasks = [];
window.cancelled = [];
window.published = [];
window.called = [];
document.modelContext = { registerTool: ({ name, execute }) => tools.set(name, execute), unregisterTool: (name) => tools.delete(name) };
window.callTool = (name, input) => tools.get(name)(input);   // (for the end-to-end test)
// The clue for a file, as the agent would write it: the fixture's own, or a plain one.
const clueOf = (p) => fixture.clues[p] ?? ["Part of " + fixture.name + " that the others lean on.", "A file of " + fixture.name + "."];
window.lobby = {
  sessions: {
    read: async () => ({ granted: false, records: [], harnesses: [] }),
    projects: async () => (projectsOn ? projects : []),
    onChange: () => () => {},
  },
  state: {
    get: async (key) => kept()[key],
    set: async (key, value) => { const all = kept(); all[key] = value; keep(all); },
    remove: async (key) => { const all = kept(); delete all[key]; keep(all); },
    keys: async () => Object.keys(kept()),
  },
  permissions: { request: async (names) => { if (names.includes("agent-projects")) projectsOn = true; if (names.includes("commands")) commands = true; return true; } },
  openSettings: async () => { console.log("openSettings"); },
  openPage: async () => true,
  events: { publish: async (event, data) => { window.published.push({ event, data }); return { ok: true }; }, on: () => () => {} },
  tools: {
    call: async (microapp, tool, input) => {
      window.called.push({ microapp, tool, input });
      if (q.has("nocity")) throw new Error("That microapp is not installed.");
      return { ok: true, project: fixture.name, path: input.path };
    },
  },
  commands: {
    run: async (argv, opts) => {
      window.ran.push(argv);
      await new Promise((r) => setTimeout(r, 80));
      if (!commands) return { ok: false, reason: "Direct commands are switched off for this microapp." };
      if (q.has("decline")) return { ok: false, reason: "The person chose not to run this command." };
      // (Lobby's own limit, run-command.ts there: a command its dialog could not show in 40 rows of 40 is refused)
      const rows = ["Lost in the city wants to run a command.", "It says: " + (opts?.purpose ?? "") + ".", ...argv.map((a, i) => (i ? "Argument: " : "Program: ") + JSON.stringify(a)), "Folder: /Users/someone/Library/Application Support/Lobby/microapp-data/lost-in-the-city/work", "", "Always runs this exact command without asking again. Stop it in Settings."]
        .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0);
      if (rows > 40 || (opts?.purpose ?? "").length > 120) return { ok: false, reason: "This command is not valid." };
      const verb = argv[5];
      if (verb === "ls-tree") return { ok: true, code: 0, stdout: tree(), stderr: "", truncated: false };
      if (verb === "log") return { ok: true, code: 0, stdout: log(), stderr: "", truncated: false };
      if (verb === "diff") return { ok: true, code: 0, stdout: diff(), stderr: "", truncated: false };
      return { ok: true, code: 1, stdout: "", stderr: "unknown\\n", truncated: false };
    },
  },
  agent: {
    run: async (req, onEvent) => {
      if (req.project && !navigator.userActivation.isActive) return { ok: false, reason: "A task that reads a project starts only right after a click or key press." };
      window.tasks.push(req);
      const paths = req.data.split("\\n").slice(1).map((l) => l.replace(/^\\d+\\. /, ""));
      if (q.has("fail")) { setTimeout(() => onEvent({ type: "done", outcome: "failed", reason: "Your Claude usage limit is reached. Try again once it resets." }), 60); return { ok: true, taskId: "t1" }; }
      const gap = q.has("slow") ? 900 : 40;
      setTimeout(() => onEvent({ type: "text", text: "Let me read these files.", message: 0 }), 20);
      // each line in two pieces, so the page sees a line before it is complete
      paths.forEach((p, i) => {
        if (q.has("partial") && i === 1) return;
        const [clue, about] = clueOf(p), line = (i + 1) + " | " + clue + " | " + about + "\\n", cut = Math.floor(line.length / 2);
        setTimeout(() => onEvent({ type: "text", text: line.slice(0, cut), message: 1 }), 60 + i * gap);
        setTimeout(() => onEvent({ type: "text", text: line.slice(cut), message: 1 }), 60 + i * gap + gap / 2);
      });
      setTimeout(() => onEvent({ type: "done", outcome: "completed" }), 80 + paths.length * gap);
      return { ok: true, taskId: "t1" };
    },
    cancel: async (id) => { window.cancelled.push(id); },
  },
};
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
    if (name === "/page.html" || name === "/widget.html") body = String(body).replace(/<script type="module" src="(page|widget)\.js">/, '<script src="/_preview/lobby.js"></script>\n$&');
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on http://localhost:${port}`));
