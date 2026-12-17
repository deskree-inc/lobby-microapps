// A preview of the page and widget outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it,
// Lobby's design files under /_lobby/, and a stand-in for window.lobby that runs dist/host.js in the same page, with
// two made-up teammates whose agents are on the radio, and PR radar and Code city answering. Nothing here is built
// into dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder (default ../../lobby/apps/lobby).
//   /page.html            you host the crew
//   /page.html?as=none    not in a session: only this Mac's agents
//   /widget.html          the widget, sized by the window
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4395);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const as = q.get("as") ?? "host";
const people = [{ participant: 0, name: "Alex" }, { participant: 1, name: "Maya" }, { participant: 2, name: "Theo" }];
const toHost = [], toPage = [], changes = [];
const kept = new Map();
let now = as === "none" ? undefined : { role: "host", you: 0, state: "live", people, path: "direct" };
const later = (f, ms = 0) => setTimeout(f, ms);
const clone = (d) => JSON.parse(JSON.stringify(d));
window.__preview = { kept, toHost: (from, d) => later(() => toHost.forEach((cb) => cb(from, clone(d)))) };
window.lobby = {
  state: { get: async (k) => clone(kept.get(k) ?? null) ?? undefined, set: async (k, v) => { kept.set(k, clone(v)); }, remove: async (k) => { kept.delete(k); }, keys: async () => [...kept.keys()] },
  openPage: async () => true,
  openLink: async () => true,
  permissions: { request: async () => true },
  tools: { call: async (app, tool) => {
    if (app === "pr-radar") return { readAt: new Date(Date.now() - 4 * 60000).toISOString(), prs: [
      { repo: "acme/shop", number: 482, title: "Checkout: retry failed payments", url: "https://github.com/acme/shop/pull/482", author: "maya" },
      { repo: "acme/shop", number: 479, title: "Bump eslint", url: "https://github.com/acme/shop/pull/479", author: "dependabot" } ] };
    if (app === "code-city") return { project: "shop", readAt: new Date(Date.now() - 3600000).toISOString(), mostChanged: [
      { path: "src/checkout/payment.ts", commits: 23 }, { path: "src/checkout/cart.ts", commits: 11 }, { path: "src/ui/header.tsx", commits: 6 } ] };
    throw new Error("not installed");
  } },
  shared: {
    open: async () => ({ ok: false, reason: "Set a relay in settings first." }),
    join: async () => ({ ok: false, reason: "The person did not join." }),
    current: async () => now,
    send: async (data) => { window.__preview.toHost(0, data); return { ok: true }; },
    onMessage: (cb) => { toPage.push(cb); return () => {}; },
    onChange: (cb) => { changes.push(cb); return () => {}; },
    leave: async () => { now = undefined; changes.forEach((cb) => cb(undefined)); },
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
document.modelContext = { registerTool: () => {}, unregisterTool: () => {} };
// The made-up teammates' agents go on air a moment in.
const min = 60000;
if (now) later(() => {
  window.__preview.toHost(1, { t: "hello", intents: [
    { agent: "payments-retry", project: "acme/shop", paths: ["src/checkout/"], summary: "Retry failed card payments with backoff", age: 12 * min, left: 70 * min },
    { agent: "docs", project: "shop", paths: ["docs/api.md"], summary: "Document the cart API", age: 3 * min, left: 40 * min } ] });
  window.__preview.toHost(2, { t: "hello", intents: [
    { agent: "header-redesign", project: "shop", paths: ["src/ui/header.tsx", "src/ui/nav/"], summary: "New header and navigation", age: 25 * min, left: 55 * min } ] });
}, 200);
// This Mac's own agent, already on air.
kept.set("mine", [{ agent: "cart-totals", project: "shop", paths: ["src/checkout/cart.ts", "src/lib/money.ts"], summary: "Fix rounding in cart totals", at: Date.now() - 8 * min, until: Date.now() + 82 * min }]);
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
