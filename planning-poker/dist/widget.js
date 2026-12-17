// src/history.ts
var KEY = "history";
var KEEP = 200;
var state = () => window.lobby?.state;
var isPast = (v) => {
  if (typeof v !== "object" || v === null) return false;
  const x = v;
  return typeof x.id === "string" && typeof x.story === "string" && (x.estimate === null || typeof x.estimate === "string") && Array.isArray(x.votes) && typeof x.at === "number";
};
async function readKept() {
  const v = await state()?.get(KEY).catch(() => []);
  return Array.isArray(v) ? v.filter(isPast) : [];
}
var saving = Promise.resolve();
function serveTool() {
  document.modelContext?.registerTool({
    name: "list_estimates",
    execute: async (input) => {
      const limit = typeof input?.limit === "number" ? Math.max(1, Math.min(KEEP, Math.floor(input.limit))) : 20;
      const kept = (await readKept()).slice(0, limit);
      return {
        estimates: kept.map((x) => ({
          story: x.story,
          estimate: x.estimate,
          votes: Object.fromEntries(x.votes),
          at: new Date(x.at).toISOString()
        }))
      };
    }
  });
}

// src/mark.ts
var NS = "http://www.w3.org/2000/svg";
function mark(size) {
  const svg = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, String(v));
  for (const [tag, attrs] of [
    ["rect", { x: 2.5, y: 6.5, width: 8.5, height: 12, rx: 1.5, transform: "rotate(-12 6.75 12.5)" }],
    ["rect", { x: 13, y: 5.5, width: 8.5, height: 12, rx: 1.5, transform: "rotate(12 17.25 11.5)" }],
    ["circle", { cx: 6.75, cy: 12.5, r: 1.25 }],
    ["circle", { cx: 17.25, cy: 11.5, r: 1.25 }]
  ]) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    svg.append(e);
  }
  return svg;
}

// src/widget.ts
serveTool();
var shared = window.lobby.shared;
var line = document.querySelector(".line");
document.querySelector(".mark").append(mark(40));
var inside = false;
var table = null;
function show() {
  if (!inside) {
    line.textContent = "Not in a session";
    return;
  }
  if (!table) {
    line.textContent = "In a session";
    return;
  }
  const voters = table.seats.filter((s) => !s.watching);
  const voted = voters.filter((s) => s.voted).length;
  if (table.phase === "revealed") line.textContent = `Estimate ${table.estimate ?? table.summary?.suggest ?? "\u2013"}`;
  else line.textContent = `${voted} of ${voters.length} voted`;
}
shared.onChange((now) => {
  if (now && !inside) void shared.send({ t: "ask" });
  inside = now !== void 0;
  if (!inside) table = null;
  show();
});
shared.onMessage((data) => {
  const m = data;
  if (m && typeof m === "object" && m.t === "table" && Array.isArray(m.seats)) {
    table = m;
    show();
  }
});
void shared.current().then((now) => {
  inside = now !== void 0;
  if (inside) void shared.send({ t: "ask" });
  show();
}, () => show());
document.addEventListener("click", () => {
  void window.lobby.openPage?.().catch(() => void 0);
});
