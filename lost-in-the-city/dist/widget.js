// src/game.ts
var ROUNDS = 5;
var baseName = (p) => p.slice(p.lastIndexOf("/") + 1);
var CLUE_PROMPT = [
  "You write clues for a guessing game about the code of the project you can read.",
  "The data lists numbered files of that project, by their path in it. Read each file, then write exactly one line for it, in this form:",
  "<number> | <clue> | <about>",
  "<clue> is one sentence of at most 20 words on what the file does or holds, so that someone who knows the code could recognise it. Never use the file's name, its folders' names, or any word taken from its path.",
  "<about> is one plain sentence on what the file is for, which may name things.",
  "Write nothing else: no heading, no code, no blank lines, no markdown. Start with 1 and keep the order."
].join("\n");
var MAX_GAME = ROUNDS * 100 + 10 * ((ROUNDS - 1) * ROUNDS) / 2;

// src/store.ts
var QUEUE = 20;
var EMPTY = { v: 1, games: 0, rounds: 0, correct: 0, best: 0, dayRounds: 0, dayCorrect: 0, dayPoints: 0 };
var today = (t = Date.now()) => new Date(t).toDateString();
var lobby = () => window.lobby;
async function readHistory() {
  const h = await lobby().state.get("history");
  return Array.isArray(h) ? h.filter((r) => r && typeof r.path === "string") : [];
}
async function readStats() {
  const s = await lobby().state.get("stats");
  if (!s || s.v !== 1) return { ...EMPTY };
  return s.day === today() ? s : { ...s, day: today(), dayRounds: 0, dayCorrect: 0, dayPoints: 0 };
}
function toLearn(history) {
  const out = /* @__PURE__ */ new Map();
  for (const r of history) {
    const k = `${r.folder}\0${r.path}`;
    if (r.correct) out.delete(k);
    else out.set(k, r);
  }
  return [...out.values()].reverse();
}
async function readQueue() {
  const q = await lobby().state.get("queue");
  return Array.isArray(q) ? q.filter((x) => x && typeof x.path === "string") : [];
}
var setQueue = (q) => lobby().state.set("queue", q.slice(-QUEUE));
function serveTools() {
  document.modelContext.registerTool({
    name: "quiz_me_on",
    execute: async (input) => {
      const { path, project, why } = input ?? {};
      if (typeof path !== "string" || !path.trim()) return { ok: false, reason: "Give the path of a file." };
      const q = { path: path.trim().slice(0, 1e3), at: Date.now(), ...typeof project === "string" && project.trim() ? { project: project.trim().slice(0, 400) } : {}, ...typeof why === "string" && why.trim() ? { why: why.trim().slice(0, 140) } : {} };
      const rest = (await readQueue()).filter((x) => !(x.path === q.path && x.project === q.project));
      await setQueue([...rest, q]);
      return { ok: true, queued: rest.length + 1, note: `${baseName(q.path)} comes up in the person's next game of Lost in the city on that project, until they get it right.` };
    }
  });
  document.modelContext.registerTool({
    name: "get_city_scores",
    execute: async () => {
      const [s, history] = await Promise.all([readStats(), readHistory()]);
      return {
        games: s.games,
        rounds: s.rounds,
        correct: s.correct,
        best: s.best,
        today: { rounds: s.dayRounds, correct: s.dayCorrect, points: s.dayPoints },
        lastRounds: history.slice(-10).reverse().map((r) => ({ project: r.project, path: r.path, correct: r.correct, at: new Date(r.at).toISOString() })),
        stillToLearn: toLearn(history).slice(0, 15).map((r) => ({ project: r.project, path: r.path, about: r.about ?? null }))
      };
    }
  });
}

// src/widget.ts
serveTools();
var $ = (s) => document.querySelector(s);
var bestEl = $(".best .n");
var todayEl = $(".today .n");
var todayBox = $(".today");
var sub = $(".sub");
async function draw() {
  const [s, history] = await Promise.all([readStats(), readHistory()]);
  bestEl.textContent = s.games ? String(s.best) : "\u2013";
  todayEl.textContent = s.dayRounds ? `${s.dayCorrect}/${s.dayRounds}` : "\u2013";
  todayBox.classList.toggle("alert", s.dayRounds > 0 && s.dayCorrect === s.dayRounds);
  const left = toLearn(history).length;
  sub.textContent = left ? `${left} file${left === 1 ? "" : "s"} left to learn` : s.games ? "Nothing left to learn. Play again?" : "Click to play on your own code";
}
document.body.addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void draw().catch(() => void 0);
});
setInterval(() => void draw().catch(() => void 0), 6e4);
void draw().catch(() => void 0);
