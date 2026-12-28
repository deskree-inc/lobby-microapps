// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget.
// The stand-in keeps the state in sessionStorage and serves the tools as window.tools[name](input), for the end-to-end
// tests. Its agent answers every line the same made-up way, a few characters at a time. ?off starts with agent tasks
// switched off, ?fail makes every task fail, ?garbled makes answers that are not JSON, ?closed closes kept sessions, ?long gives long answers,
// ?spanish answers in Spanish until told not to.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4412);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const read = () => JSON.parse(sessionStorage.getItem("state") ?? "{}");
let granted = !q.has("off");
window.tasks = [];
window.ended = [];
window.asked = [];
const lines = [
  { label: "Say it plainly", line: "The date has moved by two weeks, and I want to tell you why." },
  { label: "Blame the team", line: "The team didn't deliver, there was nothing I could do." },
  { label: "Ask first", line: "What did you promise the customer, exactly?" },
];
const SCENE = { title: "Tell Sam it's late", name: "Sam", role: "your boss", goal: "Agree on a new date today", secret: "Sam already told the customer it was done.", lang: "en",
  look: { skin: 1, hair: 3, cut: "curly", top: 3, beard: false, glasses: true }, feeling: "doubtful", mood: -20, opener: "Tell me we're still on for Friday.", thought: "Please say yes.", coach: "Say the news in your first sentence.", options: lines };
const REVIEW = (at) => ({ headline: "You were clear, and Sam came round", worked: ["You gave the reason right after the news.", "You asked what Sam had promised."],
  turn: at ? { id: at, why: "Sam heard an excuse before hearing the date.", better: "It will be the 24th. I should have told you on Monday." } : null, say: ["It will be the 24th, and here is what we did about it.", "What do you need from me to tell the customer?"] });
let said = 0;
// The made-up agent. A scene, a review or a turn, told apart by what the data holds.
function answer(req) {
  const d = JSON.parse(req.data);
  if (d.otherPerson !== undefined) return SCENE;
  if (d.tries) return REVIEW(Object.values(d.tries).at(-1).at(-1).id);
  said++;
  if (q.has("long")) return { feeling: "doubtful", mood: -15, reply: "I told them it launches next week, in plain words, and now it won't. Don't call it a correction, either. But yes, I need help with that, so what's the new date, and can you stand behind it?", thought: "Don't make me look foolish.", coach: "Offering to draft the story spoke to a real fear: looking wrong in public.", over: false,
    options: [{ label: "Commit to a date", line: "It's [the new date], and you'll have that in writing from me this afternoon." }, { label: "Reframe the story", line: "Fair point, let's call it an update. I can draft the wording with you right now." }, { label: "Promise too much", line: "I can't be sure of the date yet, but let's tell them three weeks and hope." }] };
  const bad = /team|excuse|fault/i.test(d.personSays);
  return bad ? { feeling: "annoyed", mood: -60, reply: "So it's nobody's fault. \\"Great.\\" What do I tell the customer?", thought: "I'm going to have to clean this up.", coach: "Blaming the team left Sam alone with the problem.", over: false, options: lines }
    : { feeling: "warm", mood: 50, reply: "Okay. Two weeks I can explain. Thank you for telling me now.", thought: "At least I can plan with this.", coach: "The news came first, so Sam could start solving it.", over: said >= 4, options: said >= 4 ? [] : lines };
}
function start(req, onEvent, of) {
  const task = { id: "t" + window.tasks.length, req, of, cancelled: false, over: false, cancel: () => { if (!task.over) { task.over = task.cancelled = true; onEvent({ type: "done", outcome: "cancelled" }); } } };
  window.tasks.push(task);
  const spanish = q.has("spanish") && !/wrong language/.test(req.prompt);
  const all = spanish ? JSON.stringify({ feeling: "warm", mood: 50, reply: "No es la fecha que le di a la prensa, pero me gusta que lo digas.", thought: "", coach: "", over: false, options: [] }) : q.has("garbled") ? "I would rather not." : "Here it is: " + JSON.stringify(answer(req)), step = 9, ms = Number(q.get("ms") ?? 12);
  let at = 0;
  const wait = Number(q.get("wait") ?? 150);
  setTimeout(function next() {
    if (task.over) return;
    if (q.has("fail")) { task.over = true; return onEvent({ type: "done", outcome: "failed", reason: "Your Claude usage limit is reached. Try again once it resets." }); }
    if (at < all.length) { onEvent({ type: "text", text: all.slice(at, at + step), message: 1 }); at += step; return void setTimeout(next, ms); }
    task.over = true;
    onEvent({ type: "done", outcome: "completed" });
  }, wait);
  return { ok: true, taskId: task.id };
}
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); sessionStorage.setItem("state", JSON.stringify(s)); },
    remove: async (key) => { const s = read(); delete s[key]; sessionStorage.setItem("state", JSON.stringify(s)); },
    keys: async () => Object.keys(read()),
  },
  agent: {
    run: async (req, onEvent) => (granted ? start(req, onEvent) : { ok: false, reason: "Agent tasks are switched off for this microapp" }),
    followUp: async (id, req, onEvent) => (q.has("closed") ? { ok: false, reason: "The agent's session has closed." } : start(req, onEvent, id)),
    end: async (id) => { window.ended.push(id); },
    cancel: async (id) => { window.tasks.find((t) => t.id === id)?.cancel(); },
  },
  permissions: { request: async (names) => { window.asked.push(...names); if (window.refuse) return false; granted = true; return true; } },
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
    const root = name.startsWith("/_lobby/") ? design : dist, file = path.join(root, name.replace(/^\/_lobby/, ""));
    if (!file.startsWith(root + path.sep)) return send(403, "no");
    let body = fs.readFileSync(file);
    if (name === "/page.html" || name === "/widget.html") body = String(body).replace(/<script type="module"/, '<script src="/_preview/lobby.js"></script>\n<script type="module"');
    send(200, body, TYPES[path.extname(file)] ?? "application/octet-stream");
  } catch {
    send(404, "not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`preview on http://localhost:${port}`));
