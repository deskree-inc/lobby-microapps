// A preview of the page and widget outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it,
// Lobby's design files under /_lobby/, and a stand-in for window.lobby with made-up sessions and made-up answers from
// the other microapps. Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder
// (default ../../lobby/apps/lobby).
//   /page.html              a day under way, on this Mac only
//   /page.html?as=host      racing a made-up crew: dist/host.js runs in the same page
//   /page.html?as=empty     no session permission and no other microapp: no card yet
//   /widget.html            the widget, sized by the window
// window.__preview.sessions(records) changes the session feed; window.__preview.tools holds the tools the page served;
// window.__preview.publish(app, event, data) plays another microapp's event; window.__preview.answers holds the other
// microapps' answers, and window.__preview.wake() wakes the page to read them again; window.__preview.kept is the state.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4398);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const as = q.get("as") ?? "solo";
const empty = as === "empty";
const MIN = 60000;
const now = () => Date.now();
const iso = (t) => new Date(t).toISOString();
const today = (h, m = 0) => { const d = new Date(now()); d.setHours(h, m, 0, 0); return d.getTime(); };
const clone = (d) => d === undefined ? undefined : JSON.parse(JSON.stringify(d));
const later = (f, ms = 0) => setTimeout(f, ms);
const kept = new Map();
const feedCbs = [], toHost = [], toPage = [], changes = [], events = [], tools = {};
const people = [{ participant: 0, name: "Alex" }, { participant: 1, name: "Maya" }, { participant: 2, name: "Theo" }];
let shared = as === "host" ? { role: "host", you: 0, state: "live", people, path: "direct" } : undefined;
let records = empty ? [] : [
  { key: "claude-code:a", harness: "claude-code", sessionId: "a", cwd: "/work/shop", status: "idle", lastEventAt: today(8, 40), origin: "outside" },
  { key: "claude-code:b", harness: "claude-code", sessionId: "b", cwd: "/work/api", status: "running", lastEventAt: now() - 4 * MIN, origin: "outside" },
  { key: "claude-code:c", harness: "claude-code", sessionId: "c", cwd: "/work/docs", status: "running", lastEventAt: now() - 2 * MIN, origin: "outside" },
  { key: "claude-code:e", harness: "claude-code", sessionId: "e", cwd: "/work/shop", status: "running", lastEventAt: now() - 6 * MIN, origin: "outside" },
  { key: "codex:d", harness: "codex", sessionId: "d", cwd: "/work/shop/.worktrees/cart", status: "waiting", waitingTool: "Bash", lastEventAt: now() - 1 * MIN, origin: "outside" },
];
const feed = () => ({ granted: !empty, records: clone(records), harnesses: [] });
const answers = {
  "handoff-notes": () => ({ notes: [
    { id: "n1", project: "/work/shop", kind: "blocker", text: "Staging keys expired", written: iso(today(9)), closed: iso(now() - 30 * MIN) },
    { id: "n2", project: "/work/api", kind: "next", text: "Add paging to /orders", written: iso(now() - 50 * MIN) } ], total: 2 }),
  "ask-me-desk": () => ({ questions: [
    { id: "q1", project: "/work/shop", status: "answered", question: "Keep the old endpoint?", asked: iso(now() - 40 * MIN), answer: "Yes, for a week", answered: iso(now() - 37 * MIN) },
    { id: "q2", project: "/work/api", status: "open", question: "Which date format?", asked: iso(now() - 10 * MIN) } ] }),
  "pr-radar": () => ({ readAt: iso(now() - 3 * MIN), repos: [{ repo: "acme/shop", readAt: iso(now() - 3 * MIN), problem: null }], prs: [
    { repo: "acme/shop", number: 482, title: "Checkout: retry failed payments", yours: true, checks: "passing", reviewRequestedFromYou: false },
    { repo: "acme/shop", number: 479, title: "Bump eslint", yours: false, checks: "pending", reviewRequestedFromYou: true } ] }),
  "spend-meter": () => ({ asOf: iso(now() - 5 * MIN), budget: { dailyUsd: 40, spentTodayUsd: 6.2, leftTodayUsd: 33.8, over: false } }),
  "crew-radio": () => ({ sharedSession: true, intents: [], collisions: [{ between: [], where: ["src/checkout/"] }] }),
  "code-city": () => ({ project: "shop", mostChanged: [] }),
  "planning-poker": () => ({ estimates: [{ story: "Cart totals", estimate: "5", votes: {}, at: iso(now() - 2 * 60 * MIN) }] }),
};
window.__preview = {
  kept, tools, answers, wakes: [],
  wake: () => window.__preview.wakes.forEach((cb) => cb()),
  sessions: (next) => { records = next; feedCbs.forEach((cb) => cb(feed())); },
  publish: (app, event, data) => events.filter((e) => e.app === app && e.event === event).forEach((e) => e.cb(clone(data))),
  published: [], notified: [],
};
window.lobby = {
  state: { get: async (k) => clone(kept.get(k)), set: async (k, v) => { kept.set(k, clone(v)); }, remove: async (k) => { kept.delete(k); }, keys: async () => [...kept.keys()] },
  sessions: { read: async () => feed(), onChange: (cb) => { feedCbs.push(cb); return () => {}; }, projects: async () => empty ? [] : [
    { id: "shop", name: "shop", places: [{ folder: "/work/shop" }, { folder: "/work/shop/.worktrees/cart" }], harnesses: ["claude-code"] },
    { id: "api", name: "api", places: [{ folder: "/work/api" }], harnesses: ["claude-code"] } ] },
  tools: { call: async (app, tool, input) => {
    if (empty || !answers[app]) throw new Error("That microapp is not installed.");
    return answers[app](input);
  } },
  events: {
    publish: async (event, data) => { window.__preview.published.push({ event, data: clone(data) }); window.__preview.publish("day-bingo", event, data); return { ok: true }; },
    on: (app, event, cb) => { events.push({ app, event, cb }); return () => {}; },
  },
  notify: async (m) => { window.__preview.notified.push(m); return { ok: true }; },
  onWake: (cb) => { window.__preview.wakes.push(cb); return () => {}; },
  surface: async () => (location.pathname.includes("widget") ? "widget" : "page"),
  openPage: async () => true, openSettings: async () => {}, openLink: async () => true,
  permissions: { request: async () => true },
  shared: {
    open: async () => ({ ok: false, reason: "Set a relay in settings first." }),
    join: async () => ({ ok: false, reason: "The person did not join." }),
    current: async () => shared,
    send: async (data) => { later(() => toHost.forEach((cb) => cb(0, clone(data)))); return { ok: true }; },
    onMessage: (cb) => { toPage.push(cb); return () => {}; },
    onChange: (cb) => { changes.push(cb); return () => {}; },
    leave: async () => { shared = undefined; changes.forEach((cb) => cb(undefined)); },
    copyInvitation: async () => ({ ok: true }),
  },
  host: {
    people: async () => people,
    onJoin: () => () => {}, onLeave: () => () => {},
    onMessage: (cb) => { toHost.push(cb); return () => {}; },
    send: async (to, data) => { if (to === "all" || to === 0) later(() => toPage.forEach((cb) => cb(clone(data)))); return { ok: true }; },
    remove: async () => {}, end: async () => {},
  },
};
document.modelContext = { registerTool: ({ name, execute }) => { tools[name] = execute; }, unregisterTool: () => {} };
// The made-up crew: once the host's card reaches host.js, Maya has the top row and Theo two squares.
if (shared) toHost.push((from, m) => {
  if (from !== 0 || m?.t !== "card") return;
  const cells = m.card.cells.filter((c) => c !== "free");
  later(() => toHost.forEach((cb) => cb(2, { t: "ticks", day: m.card.day, done: cells.slice(5, 7) })), 150);
  later(() => toHost.forEach((cb) => cb(1, { t: "ticks", day: m.card.day, done: m.card.cells.slice(0, m.card.size) })), 300);
});
`;

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/_preview.js") { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(stub); }
  const file = url.pathname.startsWith("/_lobby/") ? path.join(design, url.pathname.slice(8)) : path.join(dist, url.pathname === "/" ? "page.html" : url.pathname);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(file);
  // The stand-in goes first, then host.js (the page only), as on the host's Mac where it runs beside the page.
  if (file.endsWith(".html")) body = body.toString().replace('<script type="module"', `<script src="/_preview.js"></script>\n${file.endsWith("page.html") ? '<script src="/host.js"></script>\n' : ""}<script type="module"`);
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  res.end(body);
}).listen(port, () => console.log(`preview at http://localhost:${port}/page.html`));
