// A preview of the page and the widget outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it,
// Lobby's design files under /_lobby/, and a stand-in for window.lobby whose commands answer as git and gh would, for
// the made-up projects in fixture.json. Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is
// Lobby's app folder, as for `npm run check` (default ../../lobby/apps/lobby).
// The query string sets how the stand-ins behave: ?nosessions (the sessions permission is off until allowed),
// ?nocommands (commands are switched off until allowed), ?decline (the person says Don't run), ?nogh (gh is not
// installed), ?noauth (gh is not signed in), ?watched (every GitHub project is already watched and read), ?noperm
// (the person refuses what the page asks for). window.wake() wakes it as Lobby would; window.notified logs notifications.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4392);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const fixture = JSON.parse(fs.readFileSync(path.join(here, "fixture.json"), "utf8"));

// gh's answer for one repository, in the shape GitHub gives the radar's query (src/github.ts, QUERY).
function answer(repo, asked = repo) {
  const prs = fixture.prs[repo] ?? [];
  const now = Date.now();
  const node = (p) => ({
    number: p.number, title: p.title, url: `https://github.com/${repo}/pull/${p.number}`, isDraft: !!p.draft,
    updatedAt: new Date(now - p.hours * 3600_000).toISOString(), additions: p.number % 7 * 41 + 12, deletions: p.number % 5 * 9, reviewDecision: p.review ?? null, author: { login: p.author },
    commits: { nodes: [{ commit: { statusCheckRollup: p.checks ? { state: p.checks, contexts: { nodes: [
      { name: "build", conclusion: "SUCCESS", detailsUrl: `https://github.com/${repo}/actions/runs/1` },
      ...(p.failing ?? []).map(([name, kind]) => (kind === "CheckRun"
        ? { name, conclusion: "FAILURE", detailsUrl: `https://github.com/${repo}/actions/runs/2` }
        : { context: name, state: "FAILURE", targetUrl: "https://circleci.com/gh/x/1" })),
    ] } } : null } }] },
  });
  // `asked`: the name the review requests were searched under. GitHub's search does not follow a rename; the lookup does.
  return { data: { viewer: { login: fixture.viewer }, r: { nodes: asked === repo ? prs.filter((p) => p.asked).map((p) => ({ number: p.number })) : [] }, repository: { nameWithOwner: repo, pullRequests: { nodes: prs.map(node) } } } };
}
const answers = Object.fromEntries(Object.keys(fixture.prs).map((r) => [r, answer(r)]));
// A renamed repository asked for by its old name: its pull requests under the name it has now, and no review requests.
const moved = Object.fromEntries(Object.entries(fixture.renamed ?? {}).map(([old, now]) => [old, answer(now, old)]));

const stub = `
const q = new URLSearchParams(location.search);
const fixture = ${JSON.stringify(fixture)};
const answers = ${JSON.stringify(answers)};
const moved = ${JSON.stringify(moved)};
const projects = fixture.projects.filter((p) => !p.onlyRenamed || q.has("renamed")).map((p) => ({ id: "/Users/you/Projects/" + p.name, name: p.name, harnesses: ["claude-code"], places: [{ folder: "/Users/you/Projects/" + p.name, branch: "main", worktree: false }] }));
// State is kept in sessionStorage, so the page and the widget in two tabs of the preview share it.
const KEY = "pr-radar-preview";
const kept = () => JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
const keep = (all) => sessionStorage.setItem(KEY, JSON.stringify(all));
if (q.has("watched") && !kept().watch) {
  keep({ watch: projects.filter((p, i) => fixture.projects[i].remote?.includes("github.com")).map((p, i) => ({ project: p.id, name: p.name, folder: p.places[0].folder, repo: fixture.projects.find((f) => f.name === p.name).remote.replace(/^.*github\\.com[:/]/, "").replace(/\\.git$/, "") })) });
}
let sessions = !q.has("nosessions"), commands = !q.has("nocommands");
const listeners = [];
const tools = new Map();
window.ran = [];
window.asked = [];
window.notified = [];
const wakers = [];
window.wake = () => wakers.forEach((cb) => cb());
document.modelContext = { registerTool: ({ name, execute }) => tools.set(name, execute), unregisterTool: (name) => tools.delete(name) };
window.callTool = (name, input) => tools.get(name)(input);   // (for the end-to-end test)
window.lobby = {
  sessions: {
    read: async () => ({ granted: sessions, records: [], harnesses: [] }),
    projects: async () => (sessions ? projects : []),
    onChange: (cb) => { listeners.push(cb); return () => {}; },
  },
  state: {
    get: async (key) => kept()[key],
    set: async (key, value) => { const all = kept(); all[key] = value; keep(all); },
    remove: async (key) => { const all = kept(); delete all[key]; keep(all); },
    keys: async () => Object.keys(kept()),
  },
  permissions: { request: async (names) => { window.asked.push(...names); if (names.includes("sessions")) sessions = true; if (names.includes("commands")) commands = true; return !q.has("noperm"); } },
  // Wakes come when a test calls window.wake(); notifications are logged in window.notified.
  onWake: (cb) => { wakers.push(cb); return () => wakers.splice(wakers.indexOf(cb), 1); },
  notify: async (n) => { window.notified.push(n); return { ok: true }; },
  openSettings: async () => { console.log("openSettings"); },
  openPage: async () => true,
  openLink: async (url) => { (window.opened ??= []).push(url); return true; },
  commands: {
    run: async (argv, opts) => {
      window.ran.push(argv);
      await new Promise((r) => setTimeout(r, 250));
      if (!commands) return { ok: false, reason: "Direct commands are switched off for this microapp." };
      if (q.has("decline")) return { ok: false, reason: "The person chose not to run this command." };
      // (Lobby's own limit, run-command.ts there: a command its dialog could not show in 40 rows of 40 is refused)
      const rows = ["PR radar wants to run a command.", "It says: " + (opts?.purpose ?? "") + ".", ...argv.map((a, i) => (i ? "Argument: " : "Program: ") + JSON.stringify(a)), "Folder: /Users/someone/Library/Application Support/Lobby/microapp-data/pr-radar/work", "", "Always runs this exact command without asking again. Stop it in Settings."]
        .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0);
      if (rows > 40 || (opts?.purpose ?? "").length > 120) return { ok: false, reason: "This command is not valid." };
      if (argv[0] === "/usr/bin/git") {
        const p = fixture.projects.find((x) => argv[2].endsWith("/" + x.name));
        return p?.remote ? { ok: true, code: 0, stdout: p.remote + "\\n", stderr: "", truncated: false } : { ok: true, code: 2, stdout: "", stderr: "error: No such remote 'origin'\\n", truncated: false };
      }
      if (q.has("nogh")) return { ok: true, code: 127, stdout: "", stderr: "env: gh: No such file or directory\\n", truncated: false };
      if (q.has("noauth")) return { ok: true, code: 4, stdout: "", stderr: "To get started with GitHub CLI, please run:  gh auth login\\n", truncated: false };
      const repo = argv.find((a) => a.startsWith("o=")).slice(2) + "/" + argv.find((a) => a.startsWith("n=")).slice(2);
      const got = moved[repo] ?? answers[repo] ?? { data: { viewer: { login: fixture.viewer }, r: { nodes: [] }, repository: { nameWithOwner: repo, pullRequests: { nodes: [] } } } };
      return { ok: true, code: 0, stdout: JSON.stringify(got), stderr: "", truncated: false };
    },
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
