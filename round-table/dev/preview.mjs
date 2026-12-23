// A preview of the microapp outside Lobby, for looking at a change in a browser: dist/ as Lobby serves it, Lobby's
// design files under /_lobby/, and a stand-in for window.lobby and document.modelContext. Nothing here is built into
// dist/. Run `npm run build` first; LOBBY_DIR is Lobby's app folder, as for `npm run check` (default
// ../../lobby/apps/lobby). /page.html is the page and /widget.html the widget.
// The stand-in keeps the state in sessionStorage and serves the tools as window.tools[name](input). Its agent gives
// made-up answers in the form the real one is asked for. ?fail makes every task fail, ?off starts with agent tasks
// switched off, ?garbled answers without the labels, ?stray answers in Spanish the first time,
// and ?slow takes seconds, as a real agent does.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "../dist");
const design = path.join(process.env.LOBBY_DIR ?? path.join(here, "../../../lobby/apps/lobby"), "../../design");
const port = Number(process.env.PORT ?? process.argv[2] ?? 4424);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const stub = `
const q = new URLSearchParams(location.search);
const read = () => JSON.parse(sessionStorage.getItem("state") ?? "{}");
let granted = !q.has("off");
window.tasks = [];
window.asked = [];
const OPEN = {
  Money: [-35, "Not yet. The first year costs more than it brings in.", "New costs start on day one and new income does not. I want to see six months of cash first.", "A partner covers the first year of rent", 55, "Then the risk is not ours alone. I would go."],
  Law: [10, "Nothing forbids it, but the permit takes time.", "The rules allow it with a permit. The waiting time is the real question.", "The permit is approved within a month", 60, "Then nothing stands in the way."],
  People: [62, "They have been asking for this for years.", "Everyone I hear from wants it. The daily change is small for them.", "Half of them would have to travel longer", -30, "Then this is worse for the people it is meant to help."],
  Practical: [25, "It can be done, if we start small.", "We have the hands for one step at a time, not for everything at once.", "Two more people can start in March", 80, "Then I would start tomorrow."],
  Skeptic: [-70, "We said the same thing last time, and look.", "The last plan had the same numbers and the same smiles. I want to know what is different.", "A similar place kept it going for three years", 40, "All right. That is more than a good start."],
};
function answer({ prompt, data }) {
  const name = /Your seat: (.*)/.exec(data)?.[1], now = Number(/Your lean now: (-?\\d+)/.exec(data)?.[1] ?? 0), i = Math.max(0, Object.keys(OPEN).indexOf(name));
  const o = OPEN[name] ?? [[-40, 20, 60, -10, -65][(name ?? "").length % 5], "From where I sit, it depends on the details.", "I have seen it go both ways.", name + " gets what it needs", 50, "Then I am in."];
  if (prompt.includes("SEAT: <")) return "SEAT: Nurses | The people who would work the extra day\\nSEAT: Patients | Who cannot come on weekdays\\nSEAT: Budget | What the extra day costs\\nSEAT: Building | Heating, cleaning and keys\\nSEAT: Skeptic | Whether anyone will really come";
  if (prompt.includes("WHY: <")) return "LEAN: " + o[0] + "\\nSAY: " + o[1] + "\\nWHY: " + o[2] + "\\nASK: " + o[3] + "\\nTHEN: " + o[4] + "\\nTHENSAY: " + o[5];
  if (prompt.includes("pointed at a place")) return "ASK: Someone guarantees it in writing\\nTHEN: " + (/pointed at: (-?\\d+)/.exec(data)?.[1] ?? 50) + "\\nTHENSAY: In writing? Then I can stand here.";
  if (prompt.includes("hear where the other")) return "LEAN: " + Math.min(100, now + [5, 0, -10, 15, 20][i]) + "\\nSAY: People has a point, but nobody has answered my question.";
  if (prompt.includes("speaks to you directly")) return "LEAN: " + Math.min(100, now + 20) + "\\nSAY: That is fair. It moves me a little, not all the way.";
  return "LEAN: " + Math.max(-100, Math.min(100, now + [70, 0, 25, -15, 40][i])) + "\\nSAY: " + ["That changes the sums.", "This is not a question of law.", "Good news for everyone I speak for.", "It makes the work harder, not easier.", "Hm. I did not expect that."][i];
}
window.lobby = {
  state: {
    get: async (key) => structuredClone(read()[key]),
    set: async (key, value) => { const s = read(); s[key] = structuredClone(value); sessionStorage.setItem("state", JSON.stringify(s)); },
    remove: async (key) => { const s = read(); delete s[key]; sessionStorage.setItem("state", JSON.stringify(s)); },
    keys: async () => Object.keys(read()),
  },
  agent: {
    run: async (req, onEvent) => {
      if (!granted) return { ok: false, reason: "Agent tasks are switched off for this microapp" };
      const n = window.tasks.length, task = { id: "t" + n, req, over: false };
      task.end = (e) => { if (!task.over) { task.over = true; onEvent({ type: "done", ...e }); } };
      window.tasks.push(task);
      const lag = (q.has("slow") ? 1500 : 60) + (n % 5) * (q.has("slow") ? 900 : 40), text = q.has("stray") && !req.prompt.includes("wrong language") ? "LEAN: 90\\nSAY: Abriría los sábados si la cuenta sale, pero no por menos.\\nWHY: x\\nASK: x\\nTHEN: 1\\nTHENSAY: x" : q.has("garbled") ? "I would say it depends." : answer(req);
      const later = (ms, f) => setTimeout(() => { if (!task.over) f(); }, ms);
      later(lag / 2, () => onEvent({ type: "text", text: "Let me think.\\n", message: 0 }));
      if (q.has("fail") || window.failNext > 0) { window.failNext--; later(lag, () => task.end({ outcome: "failed", reason: "Your Claude usage limit is reached. Try again once it resets." })); }
      else {
        const half = text.indexOf("\\n") + 5;
        later(lag, () => onEvent({ type: "text", text: text.slice(0, half), message: 1 }));
        later(lag * 1.3, () => { onEvent({ type: "text", text: text.slice(half), message: 1 }); task.end({ outcome: "completed" }); });
      }
      return { ok: true, taskId: task.id };
    },
    cancel: async (id) => { const t = window.tasks.find((t) => t.id === id); setTimeout(() => t?.end({ outcome: "cancelled" }), 0); },
  },
  permissions: { request: async (names) => { window.asked.push(...names); if (names.includes("agent-read")) granted = true; return true; } },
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
