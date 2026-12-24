// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ under the content security
// policy and sandbox Lobby serves it with, Lobby's design files under /_lobby/, and a stand-in for window.lobby.desk
// that moves no mouse. Run `npm run build` first; LOBBY_DIR is Lobby's app folder (default ../../lobby/apps/lobby).
// /page.html is the page and /widget.html the widget. ?case= picks what the desk looks like: new, two (default),
// three, follow, off, old, access, wayland, unavailable. window.desk.set(change) changes it, as Lobby would.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4430);
const own = `http://localhost:${port}`;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const POLICY = `default-src 'none'; script-src ${own}; style-src ${own}; img-src ${own} data: blob:; font-src ${own}; connect-src ${own}; frame-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts`;

const stub = `
const kind = new URLSearchParams(location.search).get("case") ?? "two";
const pc = { id: "a", name: "Studio PC", os: "windows", at: { x: 1, y: 0 }, swap: true, connected: true, able: true, active: false };
const box = { id: "b", name: "Workbench", os: "linux", at: { x: 0, y: -1 }, swap: true, connected: true, able: true, active: false };
const old = { id: "c", name: "Kitchen laptop", os: "windows", at: { x: -1, y: 0 }, swap: true, connected: false, able: false, active: false };
let s = { state: "ready", here: { name: "MacBook Pro", os: "mac" }, on: true, clipboard: true, canBeMain: true, needsAccess: false, computers: [pc] };
if (kind === "three") s.computers.push(box, old);
if (kind === "new" || kind === "wayland" || kind === "follow") s = { ...s, on: kind === "follow", computers: [] };
if (kind === "wayland") s = { ...s, canBeMain: false, here: { name: "Workbench", os: "linux" } };
if (kind === "follow") s = { ...s, here: { name: "Studio PC", os: "windows" }, main: { name: "MacBook Pro", os: "mac", connected: true, moving: false } };
if (kind === "access") s.needsAccess = true;
if (kind === "off") s = { state: "off" };
if (kind === "unavailable") s = { state: "unavailable", reason: "This copy of Lobby cannot share a mouse and keyboard.", here: s.here };
const told = new Set(), calls = [], copy = () => structuredClone(s);
const set = (change) => { s = { ...s, ...change }; for (const cb of told) cb(copy()); return { ok: true }; };
const each = (id, change) => set({ computers: s.computers.map((c) => (c.id === id ? { ...c, ...change } : c)) });
const clicked = () => navigator.userActivation.isActive ? undefined : { ok: false, reason: "Only right after the person clicks or presses a key." };
window.desk = { set, each, calls, get now() { return copy(); } };
const say = (name, work) => async (...args) => { calls.push([name, ...args]); return window.desk.refuse ? { ok: false, reason: window.desk.refuse } : work(...args); };
window.lobby = {
  permissions: { request: async (names) => { calls.push(["request", names]); if (!clicked()) set({ state: "ready", here: { name: "MacBook Pro", os: "mac" }, on: false, clipboard: true, canBeMain: true, needsAccess: false, computers: [] }); return true; } },
  openPage: async () => { calls.push(["openPage"]); return true; },
  desk: kind === "old" ? undefined : {
    status: async () => copy(),
    onChange: (cb) => { told.add(cb); return () => told.delete(cb); },
    add: say("add", async () => clicked() ?? (await new Promise((r) => setTimeout(r, 400)), set({ on: true, computers: [...s.computers, s.computers.length ? box : pc] }))),
    join: say("join", async () => clicked() ?? set({ on: true, main: { name: "MacBook Pro", os: "mac", connected: true, moving: false }, here: { name: "Studio PC", os: "windows" } })),
    turn: say("turn", async (on) => (on && clicked()) || set({ on })),
    place: say("place", async (id, at) => { const c = s.computers.find((o) => o.id === id), there = s.computers.find((o) => o.at.x === at.x && o.at.y === at.y); return set({ computers: s.computers.map((o) => (o === c ? { ...o, at } : o === there ? { ...o, at: c.at } : o)) }); }),
    change: say("change", async (id, to) => each(id, to)),
    remove: say("remove", async (id) => { const computers = s.computers.filter((c) => c.id !== id); return clicked() ?? set({ computers, on: computers.length > 0 && s.on }); }),
    leave: say("leave", async () => clicked() ?? set({ main: undefined, on: false })),
    setClipboard: say("setClipboard", async (clipboard) => set({ clipboard })),
    openAccess: say("openAccess", async () => ({ ok: true })),
  },
};
`;

http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://x"), name = pathname === "/" ? "/page.html" : pathname;
  const send = (code, body, type = "text/plain") => { res.writeHead(code, { "content-type": type, "cache-control": "no-store", "access-control-allow-origin": "*", "content-security-policy": POLICY }); res.end(body); };
  try {
    if (name === "/_preview/lobby.js") return send(200, stub, TYPES[".js"]);
    const root = name.startsWith("/_lobby/") ? design : dist, file = path.join(root, name.replace(/^\/_lobby/, ""));
    if (!file.startsWith(root + path.sep)) return send(403, "no");
    let body = fs.readFileSync(file);
    if (name === "/page.html" || name === "/widget.html") body = String(body).replace(/<script type="module"/, '<script src="/_preview/lobby.js"></script>\n<script type="module"');
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on ${own}`));
