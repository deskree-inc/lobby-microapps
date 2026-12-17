// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget (?size=medium draws it at that size).
// The stand-in keeps the state in sessionStorage, so the page and the widget in two tabs share it, answers the scan
// with 40 days of made-up usage over four projects, and serves the tools as window.tools[name](input), for the
// end-to-end tests. ?seed starts with a scan already kept; ?decline answers the command with Don't run; ?noperm
// refuses what the page asks for. window.wake() wakes it as Lobby would; window.notified logs notifications.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4393);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const pad = (n) => String(n).padStart(2, "0");
const day = (back) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - back); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
// Made-up scan rows, the same every time: a busy project, a quieter one, a worktree of the first, and one on Sonnet.
function scanRows() {
  const lines = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let back = 0; back < 40; back++) {
    if (back % 7 === 5 || back % 7 === 6) continue; // weekends off
    const k = 0.5 + rnd();
    const row = (folder, model, f) => lines.push([day(back), folder, model, ...[4000, 90000, 900000, 9000000, 100000, 300].map((n) => Math.round(n * f * k))]);
    row("/Users/you/Projects/storefront", "claude-opus-4-5-20251101", 1);
    if (back % 3 === 0) row("/Users/you/Projects/storefront/.claude/worktrees/fix-cart", "claude-opus-4-5-20251101", 0.4);
    row("/Users/you/Projects/relay", "claude-sonnet-4-5-20250929", 0.8);
    if (back % 2 === 0) row("/Users/you/Projects/docs-site", "claude-haiku-4-5-20251001", 1.5);
  }
  return lines;
}
const scanOutput = () => scanRows().map((r) => r.slice(0, 3).join("\\t") + "\\t" + r.slice(3).join(" ")).join("\\n") + "\\n";
const read = () => JSON.parse(sessionStorage.getItem("state") ?? "{}");
const save = (s) => sessionStorage.setItem("state", JSON.stringify(s));
window.ran = [];
window.asked = [];
window.notified = [];
const wakers = [];
window.wake = () => wakers.forEach((cb) => cb());
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); save(s); },
    remove: async (key) => { const s = read(); delete s[key]; save(s); },
    keys: async () => Object.keys(read()),
  },
  commands: {
    run: async (argv, opts) => {
      window.ran.push({ argv, opts });
      await new Promise((r) => setTimeout(r, 200));
      if (q.has("decline")) return { ok: false, reason: "The person chose not to run this command." };
      return { ok: true, code: 0, stdout: scanOutput(), stderr: "", truncated: false };
    },
  },
  permissions: { request: async (names) => { window.asked.push(...names); return !q.has("noperm"); } },
  // Wakes come when a test calls window.wake(); notifications are logged in window.notified.
  onWake: (cb) => { wakers.push(cb); return () => wakers.splice(wakers.indexOf(cb), 1); },
  notify: async (n) => { window.notified.push(n); return { ok: true }; },
  openPage: async () => { window.opened = true; return true; },
};
window.tools = {};
document.modelContext = { registerTool: ({ name, execute }) => { window.tools[name] = execute; }, unregisterTool: (name) => { delete window.tools[name]; } };
if (q.has("seed") && !read().snapshot) save({ ...read(), snapshot: { v: 1, at: Date.now() - 5 * 60000, truncated: false, rows: scanRows() }, ...(q.has("budget") ? { budget: Number(q.get("budget")) } : {}) });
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
    if (name === "/page.html" || name === "/widget.html") body = String(body).replace(/<script type="module"/, '<script src="/_preview/lobby.js"></script>\n<script type="module"');
    if (name === "/widget.html") {
      const size = url.searchParams.get("size") ?? "small", [w, h] = { small: [150, 150], medium: [314, 150], large: [314, 314] }[size] ?? [150, 150];
      body = String(body).replace("</head>", `<style>html{width:${w}px;height:${h}px;border:1px solid #333}</style></head>`);
    }
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on http://localhost:${port}`));
