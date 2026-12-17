// A preview of the page and the widget outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it,
// Lobby's design files under /_lobby/, and a stand-in for window.lobby whose sessions, git commands and agent come
// from the made-up projects in fixture.json. Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR
// is Lobby's app folder, as for `npm run check` (default ../../lobby/apps/lobby).
// The query string sets how the stand-ins behave: ?nosessions (the sessions permission is off until allowed),
// ?nocommands (commands are switched off until allowed), ?decline (the person says Don't run), ?noagent (agent tasks
// are switched off until allowed), ?read (every folder is already read), ?here (the person never left: nothing is new),
// ?closed (every follow-up finds the session closed).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4392);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const fixture = JSON.parse(fs.readFileSync(path.join(here, "fixture.json"), "utf8"));

const stub = `
const q = new URLSearchParams(location.search);
const fixture = ${JSON.stringify(fixture)};
const NOW = Date.now(), MIN = 60000;
const ROOT = "/Users/you/Projects/";
const records = fixture.sessions.map((s) => ({ key: "claude-code:" + s.id, harness: "claude-code", sessionId: s.id, cwd: ROOT + s.project, title: s.title, origin: "outside", status: s.status, lastEventAt: NOW - s.lastMin * MIN }));
const projects = [...new Set(fixture.sessions.map((s) => s.project))].map((name) => ({ id: ROOT + name, name, harnesses: ["claude-code"], places: [{ folder: ROOT + name, branch: fixture.projects[name].branch ?? null, worktree: false }] }));
// git's answers, in the shapes src/git.ts reads.
const hash = (c) => [...c.subject].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, "0") + "c2e1d4b5a6c7d8e9f001122334455667788";
const log = (p) => p.commits.map((c) => "\\x1e" + hash(c).slice(0, 40) + "\\x1f" + Math.floor((NOW - c.min * MIN) / 1000) + "\\x1f" + c.subject + "\\n\\n" + c.files.map(([f, a, d]) => (a ?? "-") + "\\t" + (d ?? "-") + "\\t" + f).join("\\n") + "\\n").join("");
const status = (p) => ["## " + p.branch + "...origin/" + p.branch, ...p.pending.flatMap(([xy, f, from]) => from ? [xy + " " + f, from] : [xy + " " + f])].join("\\0") + "\\0";
// State is kept in sessionStorage, so it lasts through a reload; a load with another query string starts over.
const KEY = "change-replay-preview";
if (sessionStorage.getItem(KEY + "-q") !== location.pathname + location.search) sessionStorage.removeItem(KEY);
sessionStorage.setItem(KEY + "-q", location.pathname + location.search);
const kept = () => JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
const keep = (all) => sessionStorage.setItem(KEY, JSON.stringify(all));
if (!kept().seen) {
  const all = { seen: Object.fromEntries(fixture.sessions.map((s) => ["claude-code:" + s.id, { at: NOW - s.startMin * MIN, fresh: s.fresh }])), viewed: q.has("here") ? NOW : NOW - 4 * 60 * MIN };
  if (q.has("read")) {
    all.reads = {};
    for (const [name, p] of Object.entries(fixture.projects)) {
      all.reads[ROOT + name] = p.git === false
        ? { at: NOW, branch: null, commits: [], pending: [], problem: "This folder isn't in a git repository, so there are no commits to replay." }
        : { at: NOW, branch: p.branch, pending: p.pending.map(([xy, f, from]) => ({ path: f, state: { " M": "modified", "M ": "modified", "??": "untracked", "R ": "renamed" }[xy], ...(from ? { from } : {}) })), commits: p.commits.map((c, i) => ({ hash: hash(c).slice(0, 40), at: NOW - c.min * MIN, subject: c.subject, files: c.files.map(([f, a, d]) => ({ path: f, add: a, del: d })) })) };
    }
  }
  keep(all);
}
let sessions = !q.has("nosessions"), commands = !q.has("nocommands"), agent = !q.has("noagent");
const listeners = [];
const tools = new Map();
window.ran = [];
window.tasks = [];
document.modelContext = { registerTool: ({ name, execute }) => tools.set(name, execute), unregisterTool: (name) => tools.delete(name) };
window.callTool = (name, input) => tools.get(name)(input);   // (for the end-to-end test)
window.lobby = {
  sessions: {
    read: async () => (sessions ? { granted: true, records, harnesses: [{ id: "claude-code", state: "receiving" }] } : { granted: false, records: [], harnesses: [] }),
    projects: async () => (sessions ? projects : []),
    onChange: (cb) => { listeners.push(cb); return () => {}; },
  },
  state: {
    get: async (key) => kept()[key],
    set: async (key, value) => { const all = kept(); all[key] = value; keep(all); },
    remove: async (key) => { const all = kept(); delete all[key]; keep(all); },
    keys: async () => Object.keys(kept()),
  },
  permissions: { request: async (names) => { if (names.includes("sessions")) sessions = true; if (names.includes("commands")) commands = true; if (names.includes("agent-read")) agent = true; return true; } },
  openSettings: async () => { console.log("openSettings"); },
  openPage: async () => true,
  commands: {
    run: async (argv, opts) => {
      window.ran.push(argv);
      await new Promise((r) => setTimeout(r, 150));
      if (!commands) return { ok: false, reason: "Direct commands are switched off for this microapp." };
      if (q.has("decline")) return { ok: false, reason: "The person chose not to run this command." };
      // (Lobby's own limit, run-command.ts there: a command its dialog could not show in 40 rows of 40 is refused)
      const rows = ["Change replay wants to run a command.", "It says: " + (opts?.purpose ?? "") + ".", ...argv.map((a, i) => (i ? "Argument: " : "Program: ") + JSON.stringify(a)), "Folder: /Users/someone/Library/Application Support/Lobby/microapp-data/change-replay/work", "", "Always runs this exact command without asking again. Stop it in Settings."]
        .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0);
      if (rows > 40 || (opts?.purpose ?? "").length > 120) return { ok: false, reason: "This command is not valid." };
      const p = fixture.projects[argv[2].slice(ROOT.length)];
      if (!p || p.git === false) return { ok: true, code: 128, stdout: "", stderr: "fatal: not a git repository (or any of the parent directories): .git\\n", truncated: false };
      if (argv[3] === "log") return { ok: true, code: 0, stdout: log(p), stderr: "", truncated: false };
      if (argv[3] === "status") return { ok: true, code: 0, stdout: status(p), stderr: "", truncated: false };
      if (argv[3] === "diff") return { ok: true, code: 0, stdout: "diff --git a/src/waitlist/remind.ts b/src/waitlist/remind.ts\\n+export function remind() {}\\n", stderr: "", truncated: false };
      return { ok: true, code: 1, stdout: "", stderr: "unknown\\n", truncated: false };
    },
  },
  agent: {
    run: async (req, onEvent) => {
      if (!agent) return { ok: false, reason: "Agent tasks are switched off for this microapp" };
      window.tasks.push(req);
      const words = fixture.summary.split(/(?<= )/);
      setTimeout(() => onEvent({ type: "text", text: "Let me look at the diff.", message: 0 }), 50);
      words.forEach((w, i) => setTimeout(() => onEvent({ type: "text", text: w, message: 1 }), 100 + i * 8));
      setTimeout(() => onEvent({ type: "done", outcome: "completed" }), 150 + words.length * 8);
      return { ok: true, taskId: "t1" };
    },
    // A follow-up on the kept task answers in one line; ?closed: Lobby closed the session.
    followUp: async (id, req, onEvent) => {
      if (q.has("closed") || window.ended.includes(id)) return { ok: false, reason: "The agent's session has closed." };
      window.tasks.push({ ...req, followUpOf: id });
      const taskId = "t" + window.tasks.length;
      setTimeout(() => onEvent({ type: "text", text: "Quiet hours stop texts at night.", message: 0 }), 50);
      setTimeout(() => onEvent({ type: "done", outcome: "completed" }), 100);
      return { ok: true, taskId };
    },
    end: async (id) => { window.ended.push(id); },
    cancel: async () => {},
  },
};
window.ended = [];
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
