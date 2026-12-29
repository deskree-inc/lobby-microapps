// A preview of the page and the widget outside Lobby: dist/ as Lobby serves it, Lobby's design files under /_lobby/,
// and a stand-in for window.lobby with made-up sessions in three projects. Nothing here is built into dist/.
// Run `npm run build` first. LOBBY_DIR is Lobby's app folder, as for `npm run check` (default ../../lobby/apps/lobby).
// Query: ?off (sessions switched off), ?none (no sessions today), ?fail (the agent fails), ?agentoff (agent tasks off),
// ?closed (every follow-up finds the session closed), ?agents (a session of each agent, on Windows, and one of an agent
// no version knows), ?nonumbers (the agent's messages come without their number, as an older Lobby gives Grok Build's).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4380);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const min = 60000, now = Date.now(), midnight = new Date(now).setHours(0, 0, 0, 0);
const at = (m) => Math.max(midnight + 60000, now - m * min);
const AGENTS = ["claude-code", "codex", "cursor", "opencode", "antigravity", "made-up-agent"];
const records = q.has("none") ? [] : q.has("agents") ? AGENTS.map((harness, i) => ({ key: "a" + i, harness, sessionId: "s" + i, cwd: i % 2 ? "C:\\\\work\\\\shop\\\\api" : "C:\\\\work\\\\shop", origin: "outside", status: "running", lastEventAt: at(i + 1) })) : [
  { key: "1", harness: "claude-code", sessionId: "a", cwd: "/Users/you/Projects/clipdeck", title: "Add pinning to the history list", origin: "outside", status: "waiting", waitingTool: "Bash", lastEventAt: at(3) },
  { key: "2", harness: "claude-code", sessionId: "b", cwd: "/Users/you/Projects/clipdeck/.worktrees/sync", title: "Fix sync retry on sleep", origin: "lobby", status: "running", lastEventAt: at(1) },
  { key: "3", harness: "codex", sessionId: "c", cwd: "/Users/you/Projects/clipdeck", title: "Write tests for the picker", origin: "outside", status: "finished", lastEventAt: at(95) },
  { key: "4", harness: "claude-code", sessionId: "d", cwd: "/Users/you/Projects/weather-api/server", title: "Cache forecasts for an hour", origin: "outside", status: "idle", lastEventAt: at(40) },
  { key: "5", harness: "cursor", sessionId: "e", cwd: "/Users/you/Projects/weather-api", origin: "outside", status: "finished", lastEventAt: at(180) },
  { key: "6", harness: "claude-code", sessionId: "f", cwd: "/Users/you/scratch", title: "Rename photos by date", origin: "outside", status: "stale", lastEventAt: at(300) },
  { key: "7", harness: "claude-code", sessionId: "g", cwd: "/Users/you/Projects/old", title: "Yesterday's work", origin: "outside", status: "finished", lastEventAt: midnight - 3 * 3600000 },
];
const projects = q.has("agents") ? [{ id: "shop", name: "shop", harnesses: AGENTS, places: [{ folder: "C:\\\\work\\\\shop", branch: "main", worktree: false }] }] : [
  { id: "/Users/you/Projects/clipdeck", name: "clipdeck", harnesses: ["claude-code", "codex"], places: [{ folder: "/Users/you/Projects/clipdeck", branch: "main", worktree: false }, { folder: "/Users/you/Projects/clipdeck/.worktrees/sync", branch: "sync", worktree: true }] },
  { id: "/Users/you/Projects/weather-api", name: "weather-api", harnesses: ["claude-code", "cursor"], places: [{ folder: "/Users/you/Projects/weather-api", branch: "main", worktree: false }] },
  { id: "/Users/you/Projects/old", name: "old", harnesses: ["claude-code"], places: [{ folder: "/Users/you/Projects/old", branch: "main", worktree: false }] },
];
const n = (message) => (q.has("nonumbers") ? {} : { message });
const kept = new Map();
const granted = () => !q.has("off");
window.ran = [];
window.lobby = {
  sessions: {
    read: async () => granted() ? { granted: true, records, harnesses: [] } : { granted: false, records: [], harnesses: [] },
    onChange: () => () => {},
    projects: async () => granted() ? projects : [],
  },
  state: {
    get: async (k) => kept.get(k),
    set: async (k, v) => { kept.set(k, JSON.parse(JSON.stringify(v))); },
    remove: async (k) => { kept.delete(k); },
    keys: async () => [...kept.keys()],
  },
  permissions: { request: async () => true },
  openPage: async () => { console.log("openPage"); return true; },
  openSettings: async () => {},
  agent: {
    run: async (req, on) => {
      window.ran.push(req);
      if (q.has("agentoff")) return { ok: false, reason: "Reading your projects is switched off for this microapp" };
      const answer = req.project.endsWith("clipdeck")
        ? "- Added pinned items to the history list, kept across restarts.\\n- Sync now retries after the Mac wakes; under way on the sync branch.\\n- New tests cover the picker's search and keyboard moves."
        : "- Forecasts are cached for an hour, cutting calls to the weather service.";
      let i = 0;
      const timer = setInterval(() => {
        if (i === 0) on({ type: "text", text: "Reading the git log.", ...n(0) });
        else if (i === 1) on({ type: "text", text: answer.slice(0, 30), ...n(1) });
        else {
          clearInterval(timer);
          on({ type: "text", text: answer.slice(30), ...n(1) });
          if (q.has("fail")) on({ type: "done", outcome: "failed", reason: "Your Claude usage limit is reached. Try again once it resets." });
          else on({ type: "done", outcome: "completed" });
        }
        i++;
      }, 400);
      return { ok: true, taskId: "t" + window.ran.length };
    },
    // A follow-up on a kept task rewrites the note in one line; ?closed: Lobby closed the session.
    followUp: async (id, req, on) => {
      window.ran.push({ ...req, followUpOf: id });
      if (q.has("closed") || window.ended.includes(id)) return { ok: false, reason: "The agent's session has closed." };
      setTimeout(() => on({ type: "text", text: "- Pinned items, sync retries and picker tests.", ...n(0) }), 100);
      setTimeout(() => on({ type: "done", outcome: "completed" }), 200);
      return { ok: true, taskId: "t" + window.ran.length };
    },
    end: async (id) => { window.ended.push(id); },
    cancel: async () => {},
  },
};
window.ended = [];
const tools = new Map();
document.modelContext = { registerTool: ({ name, execute }) => tools.set(name, execute), unregisterTool: (n) => tools.delete(n) };
window.callTool = (name, input) => tools.get(name)(input ?? {});
`;

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let file;
  if (url.pathname === "/_stub.js") { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(stub); }
  if (url.pathname.startsWith("/_lobby/")) file = path.join(design, url.pathname.slice(8));
  else file = path.join(dist, url.pathname === "/" ? "page.html" : url.pathname.slice(1));
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); return res.end(); }
    if (file.endsWith(".html")) body = Buffer.from(String(body).replace("<head>", '<head>\n<script src="/_stub.js"></script>'));
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    res.end(body);
  });
}).listen(port, () => console.log(`preview on http://localhost:${port}/page.html and /widget.html`));
