// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby).
//
// The stand-in makes a small throwaway repository, "shop", with an agent's commits and a change not committed yet,
// and runs the page's git commands on it for real. Its agent answers NEEDS WORK for a hunk with a TODO in it and SHIP
// otherwise, after ?think= milliseconds (default 300); ?agent=fail makes it fail. ?nohandoff makes Handoff notes'
// tool fail, ?nosessions hides the sessions until the person allows them. Calls to other apps' tools are recorded in
// window.logged, agent tasks in window.runs, commands in window.ran, events in window.published.
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4405);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

// The throwaway project.
const repo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "roulette-preview-")), "shop");
fs.mkdirSync(repo);
const env = { ...process.env, GIT_AUTHOR_NAME: "agent", GIT_AUTHOR_EMAIL: "agent", GIT_COMMITTER_NAME: "agent", GIT_COMMITTER_EMAIL: "agent" };
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { env, encoding: "utf8" });
const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), t); };
git("init", "-q", "-b", "main");
put("src/cart.ts", `export type Item = { price: number; qty: number };\n\nexport function total(items: Item[]): number {\n  let sum = 0;\n  for (const i of items) sum += i.price * i.qty;\n  return sum;\n}\n\nexport function count(items: Item[]): number {\n  return items.length;\n}\n`);
put("src/format.ts", `export function money(n: number): string {\n  return "$" + n;\n}\n`);
put("package-lock.json", "{}\n");
git("add", "."); git("commit", "-q", "-m", "Start the shop");
put("src/cart.ts", `export type Item = { price: number; qty: number };\n\nexport function total(items: Item[]): number {\n  let sum = 0;\n  for (const i of items) sum += i.price * i.qty;\n  return Math.round(sum * 100) / 100;\n}\n\nexport function count(items: Item[]): number {\n  return items.reduce((n, i) => n + i.qty, 0);\n}\n`);
put("src/format.ts", `export function money(n: number, currency = "USD"): string {\n  // TODO: other locales\n  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);\n}\n`);
put("package-lock.json", "{\"v\":2}\n");
git("add", "."); git("commit", "-q", "-m", "Round totals and format money");
put("src/discount.ts", `export function discount(total: number, code: string): number {\n  if (code === "HALF") return total / 2;\n  return total;\n}\n`);
git("add", "."); git("commit", "-q", "-m", "Add discount codes");
put("src/cart.ts", fs.readFileSync(path.join(repo, "src/cart.ts"), "utf8").replace("export type Item", "// Prices are in dollars.\nexport type Item"));

const stub = `
const q = new URLSearchParams(location.search);
const now = Date.now(), REPO = ${JSON.stringify(repo)};
const RECORDS = [
  { key: "k1", harness: "claude-code", sessionId: "a", cwd: REPO, title: "Fix the cart totals", origin: "outside", status: "running", lastEventAt: now - 60000 },
];
let granted = !q.has("nosessions");
const read = () => JSON.parse(sessionStorage.getItem("state") ?? "{}");
window.asked = []; window.logged = []; window.runs = []; window.ran = []; window.published = [];
const think = Number(q.get("think") ?? 300);
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); sessionStorage.setItem("state", JSON.stringify(s)); },
    remove: async (key) => { const s = read(); delete s[key]; sessionStorage.setItem("state", JSON.stringify(s)); },
    keys: async () => Object.keys(read()),
  },
  sessions: {
    read: async () => ({ granted, records: granted ? RECORDS : [], harnesses: [] }),
    projects: async () => granted ? [{ id: "p1", name: "shop", places: [{ folder: REPO, branch: "main", worktree: false }], harnesses: ["claude-code"] }] : [],
    onChange: () => () => {},
  },
  commands: {
    run: async (argv, opts) => {
      window.ran.push({ argv, purpose: opts?.purpose });
      const r = await fetch("/_preview/run", { method: "POST", body: JSON.stringify(argv) });
      return r.json();
    },
  },
  agent: {
    run: async (req, onEvent) => {
      window.runs.push(req);
      const id = "t" + window.runs.length;
      setTimeout(() => {
        if (q.get("agent") === "fail") return onEvent({ type: "done", outcome: "failed", reason: "The agent couldn't start." });
        const hunk = JSON.parse(req.data).hunk;
        onEvent({ type: "text", text: "Reading the hunk.", message: 1 });
        onEvent({ type: "text", text: /TODO/.test(hunk) ? "NEEDS WORK: leaves a TODO for other locales in shipped code." : "SHIP: small, clear and does what the commit says.", message: 2 });
        onEvent({ type: "done", outcome: "completed" });
      }, think);
      return { ok: true, taskId: id };
    },
    cancel: async () => {},
    end: async () => {},
  },
  tools: {
    call: async (microapp, tool, input) => {
      window.logged.push({ microapp, tool, input });
      if (microapp === "handoff-notes" && q.has("nohandoff")) throw new Error('The microapp "handoff-notes" is not installed.');
      if (microapp === "change-replay") throw new Error('The microapp "change-replay" is not installed.');
      return { ok: true };
    },
  },
  events: { publish: async (event, data) => { window.published.push({ event, data }); return { ok: true }; }, on: () => () => {} },
  permissions: { request: async (names) => { window.asked.push(...names); if (names.includes("sessions")) granted = true; return true; } },
  openSettings: async () => {},
  openPage: async () => { window.opened = true; return true; },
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
      req.on("data", (c) => { body += c; });
      req.on("end", () => {
        const argv = JSON.parse(body);
        // (only git on the throwaway repository)
        if (argv[0] !== "/usr/bin/git" || argv[1] !== "-C" || argv[2] !== repo) return send(200, JSON.stringify({ ok: false, reason: "Not in the preview." }), TYPES[".json"]);
        execFile("git", argv.slice(1), { maxBuffer: 1024 * 1024, encoding: "utf8" }, (err, stdout, stderr) => {
          send(200, JSON.stringify({ ok: true, code: err ? (typeof err.code === "number" ? err.code : 1) : 0, stdout, stderr, truncated: false }), TYPES[".json"]);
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
