// A preview of the page outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's design
// files under /_lobby/, and a stand-in for window.lobby that runs dist/host.js in the same page with made-up people and
// made-up pull requests. The one page stands for both the open one and the one Lobby keeps loaded for a session.
// Nothing here is built into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check`.
//   /                      not in a session
//   /?as=host              you opened the room; Ana and Ben are in it, and say yes to a swap after a moment
//   /?as=alone             you opened the room, and nobody else is there yet
//   &radar=missing|off|empty|old   PR radar not there, switched off for it, never refreshed, or before 1.3.0
//   &agent=running|idle|ask        what your agent does; ask: the app may not see it until you allow that
//   &still=1               the made-up people answer nothing
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname), dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4424);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search), as = q.get("as") ?? "none", radar = q.get("radar") ?? "ok", store = "review-swap:" + (q.get("store") ?? "");
const kept = new Map(JSON.parse(localStorage.getItem(store) ?? "[]")), keep = () => localStorage.setItem(store, JSON.stringify([...kept]));
const later = (f, ms = 0) => setTimeout(f, ms), toHost = [], toPage = [], onNow = [], onJoin = [], onLeave = [];
let people = as === "host" ? [{ participant: 0, name: "You" }, { participant: 1, name: "Ana" }, { participant: 2, name: "Ben" }] : [{ participant: 0, name: "You" }];
let now = as === "none" ? undefined : { role: "host", you: 0, state: "live", people, path: "direct" }, seen = q.get("agent") !== "ask";
const pr = (repo, number, title, added, removed, more = {}) => ({ repo, number, title, yours: true, draft: false, reviewDecision: null, reviewAsked: false, linesAdded: radar === "old" ? undefined : added, linesRemoved: radar === "old" ? undefined : removed, ...more });
window.sent = []; window.links = []; window.notes = []; window.copies = 0;
window.lobby = {
  state: { get: async (k) => kept.get(k), set: async (k, v) => { kept.set(k, structuredClone(v)); keep(); }, remove: async (k) => { kept.delete(k); keep(); }, keys: async () => [...kept.keys()] },
  surface: async () => "background", openPage: async () => true, openSettings: async () => {}, openLink: async (u) => { links.push(u); },
  permissions: { request: async () => { seen = q.get("say") !== "no"; return seen; } }, notify: async (n) => { notes.push(n); return { ok: true }; },
  sessions: { read: async () => ({ granted: seen, records: seen && q.get("agent") === "running" ? [{ status: "running" }] : [] }), onChange: () => () => {} },
  tools: { call: async (app, tool, input) => {
    if (radar === "missing") throw new Error("The microapp's manifest does not list that tool.");
    if (radar === "off") throw new Error("The calling microapp may not use that tool.");
    if (radar === "empty") return { readAt: null, note: "Not refreshed yet", repos: [], prs: [] };
    return { readAt: new Date(Date.now() - 6 * 60000).toISOString(), repos: [{ repo: "lantern/shop" }, { repo: "lantern/mail" }], prs: [
      pr("lantern/shop", 412, "Keep the basket when someone signs in", 61, 19), pr("lantern/mail", 88, "Send the receipt again on request", 240, 35),
      pr("lantern/shop", 405, "Try the new checkout", 900, 700, { draft: true }), pr("lantern/shop", 399, "Fix the sold out badge", 4, 2, { reviewDecision: "approved" }) ] };
  } },
  shared: {
    open: async () => { if (q.get("relay") === "none") return { ok: false, reason: "Set a relay in settings first." }; now = { role: "host", you: 0, state: "live", people, path: "direct" }; onNow.forEach((f) => f(now)); return { ok: true }; },
    join: async () => ({ ok: false, reason: "The person did not join." }), current: async () => now,
    send: async (d) => { const m = JSON.parse(JSON.stringify(d)); sent.push(m); later(() => toHost.forEach((f) => f(0, m))); return { ok: true }; },
    onMessage: (f) => { toPage.push(f); return () => {}; }, onChange: (f) => { onNow.push(f); return () => {}; },
    leave: async () => { now = undefined; onNow.forEach((f) => f(undefined)); }, copyInvitation: async () => { copies++; return { ok: true }; },
  },
  host: { people: async () => people, onJoin: (f) => { onJoin.push(f); return () => {}; }, onLeave: (f) => { onLeave.push(f); return () => {}; }, onMessage: (f) => { toHost.push(f); return () => {}; },
    send: async (to, d) => { const m = JSON.parse(JSON.stringify(d)); if (to === "all" || to === 0) later(() => toPage.forEach((f) => f(m))); return { ok: true }; } },
};
window.as = (p, d) => toHost.forEach((f) => f(p, d));
window.goes = (p) => { people = people.filter((x) => x.participant !== p); onLeave.forEach((f) => f(p)); };
if (as === "host") {
  later(() => { for (const [p, prs] of [[1, [{ repo: "lantern/shop", number: 418, title: "Show delivery days in the basket", lines: 95 }]], [2, [{ repo: "lantern/mail", number: 91, title: "Move the templates to one folder", lines: 1310 }]]]) { as2(p, { t: "offer", prs }); as2(p, { t: "can", repos: ["lantern/shop", "lantern/mail"] }); as2(p, { t: "free", on: true }); } }, 50);
  const as2 = window.as, did = new Set();
  if (!q.has("still")) toPage.push((m) => { for (const s of m.swaps ?? []) for (const x of s.sides) { const key = s.id + s.state + x.p; if (x.p === 0 || did.has(key)) continue; did.add(key); if (s.state === "asked") later(() => as2(x.p, { t: "yes", id: s.id }), 2500); if (s.state === "on") later(() => as2(x.p, { t: "done", id: s.id }), 6000); } });
}
`;
http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/_preview.js") { res.writeHead(200, { "content-type": TYPES[".js"] }); return res.end(`(() => {${stub}})();`); }
  const file = url.pathname.startsWith("/_lobby/") ? path.join(design, url.pathname.slice(8)) : path.join(dist, url.pathname === "/" ? "page.html" : url.pathname);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(file);
  // The stand-in goes first, then host.js, as on the host's computer, where it runs beside the page.
  if (file.endsWith(".html")) body = body.toString().replace('<script type="module"', '<script src="/_preview.js"></script>\n<script src="/host.js"></script>\n<script type="module"');
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  res.end(body);
}).listen(port, () => console.log(`preview at http://localhost:${port}/`));
