// A preview of the page and the widget outside Lobby, for looking at a change in a browser: dist/ under the content
// security policy and sandbox Lobby serves it with, Lobby's design files under /_lobby/, and a stand-in for window.lobby
// whose sessions, git, gh and Spend meter answer from the made-up projects below. Nothing here is built into dist/. Run
// `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default ../../lobby/apps/lobby).
// The query string sets how the stand-ins behave: ?seed (a day of racing already kept: pit stops, finished runs and
// bets), ?nosessions (the sessions permission is off until allowed), ?decline (the person says Don't run), ?nospend
// (Spend meter isn't installed). In the page, window.setStatus(key, status, tool?) changes a session and tells the
// frames, as Lobby's feed would; window.ran lists the commands run and window.published the events.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4399), own = `http://localhost:${port}`;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
// (allow-same-origin is the one thing Lobby does not give: the stand-in below keeps its state in sessionStorage)
const POLICY = `default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own} data: blob:; font-src ${own}; connect-src ${own}; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts allow-same-origin`;

const fixture = {
  sessions: [
    { id: "s1", project: "harborbook", title: "Add waitlist SMS reminders", status: "running", lastMin: 0.5 },
    { id: "s2", project: "ledgerline", title: "Rate-limit the export API", status: "running", lastMin: 0.4 },
    { id: "s3", project: "tidepool", title: "Move the map tiles to a worker", status: "running", lastMin: 0.2 },
    { id: "s4", project: "grainfield", title: "Canvas grain shader", status: "finished", lastMin: 300 },
  ],
  projects: {
    harborbook: { branch: "waitlist-sms", repo: "harborbook/app", commits: [
      { min: 2, subject: "Send a text an hour before a slot opens", files: [["src/waitlist/remind.ts", 96, 4], ["src/waitlist/remind.test.ts", 120, 0], ["src/sms/client.ts", 18, 6]] },
      { min: 1, subject: "Add a reminders table", files: [["db/migrations/0042_reminders.sql", 34, 0], ["src/db/schema.ts", 22, 2]] },
      { min: 900, subject: "Older work, before the race", files: [["README.md", 3, 1]] },
    ], diff: [["src/waitlist/remind.ts", 12, 3], ["docs/reminders.md", 40, 0]] },
    ledgerline: { branch: "export-limit", repo: "ledgerline/api", commits: [
      { min: 1, subject: "Limit exports to 10 a minute", files: [["src/middleware/limit.ts", 64, 0], ["src/routes/export.ts", 9, 3]] },
    ], diff: [["src/middleware/limit.test.ts", 30, 0]] },
    tidepool: { branch: "tiles-worker", repo: null, commits: [], diff: [["src/map/worker.ts", 410, 22], ["src/map/tiles.ts", 88, 140], ["src/map/index.ts", 12, 9]] },
    grainfield: { branch: "main", repo: "grainfield/canvas", commits: [], diff: [] },
  },
};

const stub = `
const q = new URLSearchParams(location.search);
const fixture = ${JSON.stringify(fixture)};
const NOW = Date.now(), MIN = 60000;
const ROOT = "/Users/you/Projects/";
const KEY = "pit-crew-preview";
// State is kept in sessionStorage, so it lasts through a reload; a load with another query string starts over.
if (sessionStorage.getItem(KEY + "-q") !== location.search) { sessionStorage.removeItem(KEY); sessionStorage.removeItem(KEY + "-rec"); }
sessionStorage.setItem(KEY + "-q", location.search);
const kept = () => JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
const keep = (all) => sessionStorage.setItem(KEY, JSON.stringify(all));
let records = JSON.parse(sessionStorage.getItem(KEY + "-rec") ?? "null") ?? fixture.sessions.map((s) => ({ key: "claude-code:" + s.id, harness: "claude-code", sessionId: s.id, cwd: ROOT + s.project, title: s.title, origin: "outside", status: s.status, lastEventAt: NOW - s.lastMin * MIN }));
const saveRecords = () => sessionStorage.setItem(KEY + "-rec", JSON.stringify(records));

if (q.has("seed") && !kept().book) {
  const H = 60 * MIN, at = (m) => NOW - m * MIN;
  const run = (id, key, title, project, startMin, endMin, pits, pitMs, extra = {}) => ({ id: key + "#" + at(startMin), key, title, cwd: ROOT + project, harness: "claude-code", start: at(startMin), known: true, end: endMin === null ? null : at(endMin), pit: null, pits, pitMs, ...extra });
  const pit = (key, title, fromMin, secs, clocked = true) => ({ id: key + "@" + at(fromMin), runId: key + "#x", key, title, from: at(fromMin), to: at(fromMin) + secs * 1000, clocked });
  const done = [
    run("d1", "claude-code:d1", "Speed up the invoice PDF export", "ledgerline", 190, 150, 2, 95000, { branch: "invoice-pdf", pr: { number: 412, url: "https://github.com/ledgerline/api/pull/412", title: "Speed up the invoice PDF export", merged: true, at: at(140) } }),
    run("d2", "claude-code:d2", "Dark mode for the booking widget", "harborbook", 120, 84, 1, 11000, { branch: "dark-widget", pr: { number: 88, url: "https://github.com/harborbook/app/pull/88", title: "Dark mode for the booking widget", merged: false, at: at(80) } }),
    run("d3", "claude-code:s4", "Canvas grain shader", "grainfield", 340, 300, 3, 610000, { branch: "main" }),
  ];
  const pits = [
    pit("claude-code:d1", "Speed up the invoice PDF export", 185, 41), pit("claude-code:d1", "Speed up the invoice PDF export", 160, 54),
    pit("claude-code:d2", "Dark mode for the booking widget", 100, 11), pit("claude-code:s4", "Canvas grain shader", 330, 480, false),
    pit("claude-code:s4", "Canvas grain shader", 320, 9), pit("claude-code:x", "Bump the Node version", 60, 26),
  ];
  const runs = {};
  for (const s of fixture.sessions.filter((s) => s.status === "running")) runs["claude-code:" + s.id] = run(s.id, "claude-code:" + s.id, s.title, s.project, { s1: 22, s2: 9, s3: 14 }[s.id], null, s.id === "s1" ? 1 : 0, s.id === "s1" ? 22000 : 0);
  const bets = [
    { id: "b1", runId: done[0].id, key: done[0].key, title: done[0].title, cwd: done[0].cwd, placedAt: at(185), minutes: 35, files: 6, cost: 1.5, costBase: 2.1, costDay: "x", settled: { at: at(140), minutes: { guess: 35, actual: 40, points: 60 }, files: { guess: 6, actual: 6, points: 100 }, cost: { guess: 1.5, actual: 1.84, points: 25 }, points: 185, notes: [] } },
    { id: "b2", runId: done[1].id, key: done[1].key, title: done[1].title, cwd: done[1].cwd, placedAt: at(118), minutes: 20, files: 12, settled: { at: at(80), minutes: { guess: 20, actual: 36, points: 0 }, files: { guess: 12, actual: 14, points: 60 }, cost: null, points: 60, notes: [] } },
    { id: "b3", runId: runs["claude-code:s1"].id, key: "claude-code:s1", title: "Add waitlist SMS reminders", cwd: ROOT + "harborbook", placedAt: at(20), minutes: 30, files: 8 },
  ];
  keep({ book: { v: 1, runs, done, pits }, bets, settings: { live: true } });
}

let sessions = !q.has("nosessions"), commands = true;
const listeners = [];
const tools = new Map();
window.ran = [];
window.published = [];
window.links = [];
window.spend = q.has("nospend") ? null : { asOf: new Date(NOW - 2 * MIN).toISOString(), today: { day: new Date().toISOString().slice(0, 10), costUsd: 4.2 } };
document.modelContext = { registerTool: ({ name, execute }) => tools.set(name, execute), unregisterTool: (name) => tools.delete(name) };
window.callTool = (name, input) => tools.get(name)(input);
const feed = () => (sessions ? { granted: true, records: records.map((r) => ({ ...r })), harnesses: [{ id: "claude-code", state: "receiving" }] } : { granted: false, records: [], harnesses: [] });
window.setStatus = (key, status, tool) => {
  records = records.map((r) => r.key === key ? { ...r, status, lastEventAt: Date.now(), ...(tool ? { waitingTool: tool } : { waitingTool: undefined }) } : r);
  saveRecords();
  for (const cb of listeners) cb(feed());
};
window.addSession = (id, project, title, harness = "claude-code") => {
  records.push({ key: "claude-code:" + id, harness, sessionId: id, cwd: ROOT + project, title, origin: "outside", status: "running", lastEventAt: Date.now() });
  saveRecords();
  for (const cb of listeners) cb(feed());
};
// git's and gh's answers, in the shapes src/git.ts reads.
const hash = (s) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, "0") + "a1b2c3d4e5f60718293a4b5c6d7e8f9000112233";
const log = (p) => p.commits.map((c, i) => "\\x1e" + hash(c.subject).slice(0, 40) + "\\x1f" + Math.floor((NOW - c.min * MIN) / 1000) + "\\x1f" + (i === 0 ? "HEAD -> " + p.branch + ", origin/" + p.branch : "") + "\\x1f" + c.subject + "\\n\\n" + c.files.map(([f, a, d]) => a + "\\t" + d + "\\t" + f).join("\\n") + "\\n").join("");
const ok = (stdout) => ({ ok: true, code: 0, stdout, stderr: "", truncated: false });
window.lobby = {
  sessions: {
    read: async () => feed(),
    onChange: (cb) => { listeners.push(cb); return () => {}; },
    projects: async () => [],
    copyResumeCommand: async () => true,
  },
  state: {
    get: async (key) => kept()[key],
    set: async (key, value) => { const all = kept(); all[key] = value; keep(all); },
    remove: async (key) => { const all = kept(); delete all[key]; keep(all); },
    keys: async () => Object.keys(kept()),
  },
  permissions: { request: async (names) => { if (names.includes("sessions")) sessions = true; if (names.includes("commands")) commands = true; return true; } },
  events: { publish: async (event, data) => { window.published.push({ event, data }); return { ok: true }; }, on: () => () => {} },
  tools: { call: async (app, tool, input) => { if (app !== "spend-meter" || tool !== "get_spend" || !window.spend) throw new Error("Spend meter isn't installed."); return window.spend; } },
  openSettings: async () => {},
  openPage: async () => true,
  openLink: async (url) => { window.links.push(url); return true; },
  commands: {
    run: async (argv, opts) => {
      window.ran.push(argv);
      await new Promise((r) => setTimeout(r, 60));
      if (!commands) return { ok: false, reason: "Direct commands are switched off for this microapp." };
      if (q.has("decline")) return { ok: false, reason: "The person chose not to run this command." };
      // (Lobby's own limit, run-command.ts there: a command its dialog could not show in 40 rows of 40 is refused)
      const rows = ["Pit crew wants to run a command.", "It says: " + (opts?.purpose ?? "") + ".", ...argv.map((a, i) => (i ? "Argument: " : "Program: ") + JSON.stringify(a)), "Folder: /Users/someone/Library/Application Support/Lobby/microapp-data/pit-crew/work", "", "Always runs this exact command without asking again. Stop it in Settings."]
        .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0);
      if (rows > 40 || (opts?.purpose ?? "").length > 120) return { ok: false, reason: "This command is not valid." };
      if (argv[1] === "gh") {
        const repo = argv[argv.indexOf("--repo") + 1], branch = argv[argv.indexOf("--head") + 1];
        const p = Object.values(fixture.projects).find((x) => x.repo === repo);
        return ok(JSON.stringify(p && branch === p.branch ? [{ number: 77, title: "Waitlist SMS reminders", url: "https://github.com/" + repo + "/pull/77", state: "MERGED", mergedAt: new Date().toISOString() }] : []));
      }
      const p = fixture.projects[argv[2].slice(ROOT.length)];
      if (!p) return { ok: true, code: 128, stdout: "", stderr: "fatal: not a git repository (or any of the parent directories): .git\\n", truncated: false };
      if (argv[3] === "log") return ok(log(p));
      if (argv[3] === "diff") return ok(p.diff.map(([f, a, d]) => a + "\\t" + d + "\\t" + f).join("\\n") + "\\n");
      if (argv[3] === "remote") return p.repo ? ok("https://github.com/" + p.repo + ".git\\n") : { ok: true, code: 2, stdout: "", stderr: "error: No such remote 'origin'\\n", truncated: false };
      return { ok: true, code: 1, stdout: "", stderr: "unknown\\n", truncated: false };
    },
  },
};
`;

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x"), name = url.pathname === "/" ? "/page.html" : url.pathname;
  const send = (code, body, type = "text/plain") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store", "content-security-policy": POLICY }); res.end(body); };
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
