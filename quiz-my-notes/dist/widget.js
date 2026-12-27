// src/sets.ts
var STEPS = [1, 3, 7, 14, 30, 60];
var LEARNED = 3;
var NEW_PER_DAY = 10;
var COLORS = 6;
var two = (n) => String(n).padStart(2, "0");
var dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
function addDays(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
var isNew = (q) => q.step === null;
var isDue = (q, today) => q.due !== null && q.due <= today;
var cards = (sets) => sets.flatMap((s) => s.qs.map((q) => ({ set: s.id, q })));
function waiting(sets, today, day) {
  const due = cards(sets).filter((c) => isDue(c.q, today)).sort((a, b) => a.q.due.localeCompare(b.q.due) || b.q.misses - a.q.misses);
  const left = Math.max(0, NEW_PER_DAY - (day?.date === today ? day.fresh : 0));
  const news = sets.map((s) => s.qs.filter(isNew).map((q) => ({ set: s.id, q }))), fresh = [];
  for (let i = 0; fresh.length < left && news.some((n) => i < n.length); i++) for (const n of news) if (n[i] && fresh.length < left) fresh.push(n[i]);
  return [...due, ...fresh];
}
function spread(qs) {
  const n = [0, ...STEPS.map(() => 0)];
  for (const q of qs) n[q.step === null ? 0 : q.step + 1]++;
  return n;
}
var learned = (s) => s.qs.filter((q) => q.step !== null && q.step >= LEARNED).length;
var newId = () => Math.random().toString(36).slice(2, 10);
var line = (v, max) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
function question(d) {
  const q = line(d.q, 300), right = line(d.right, 160), wrong = (Array.isArray(d.wrong) ? d.wrong : []).map((w) => line(w, 160)).filter(Boolean).slice(0, 3);
  if (!q || !right || wrong.length !== 3 || new Set([right, ...wrong].map((s) => s.length < 3 ? s : s.toLowerCase())).size !== 4) return void 0;
  return { id: newId(), q, right, wrong, why: line(d.why, 300), quote: d.quote ?? "", around: d.around ?? ["", ""], from: line(d.from, 160), step: null, due: null, misses: 0, seen: 0, ...d.by ? { by: d.by } : {} };
}
var same = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}+\-=<>*/^#%\u2200-\u22ff]+/gu, " ").trim();
var asksTheSame = (qs, q) => qs.some((x) => same(x.q) === same(q.q));
var KEY = "set.";
var isSet = (v) => typeof v === "object" && v !== null && Array.isArray(v.qs) && typeof v.name === "string";
async function readSet(id) {
  const v = await window.lobby.state.get(KEY + id);
  return isSet(v) ? v : void 0;
}
async function readSets() {
  const keys = (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY));
  return (await Promise.all(keys.map((k) => readSet(k.slice(KEY.length))))).filter((s) => s !== void 0).sort((a, b) => b.made - a.made);
}
async function readDay() {
  const v = await window.lobby.state.get("day");
  return v && typeof v.date === "string" && typeof v.fresh === "number" ? v : void 0;
}
var last = Promise.resolve();
function inTurn(job) {
  const p = last.then(job, job);
  last = p.catch(() => void 0);
  return p;
}
var write = (s) => window.lobby.state.set(KEY + s.id, s);
var saveSet = (s) => inTurn(() => write(s));
var changeSet = (id, change) => inTurn(async () => {
  const s = await readSet(id);
  if (!s) return void 0;
  const next = change(s);
  await write(next);
  return next;
});
function nextColor(sets) {
  const n = Array.from({ length: COLORS }, (_, c) => sets.filter((s) => s.color === c).length);
  return n.indexOf(Math.min(...n));
}
var makeSet = (name, sets, more = {}) => ({ id: newId(), name: line(name, 80) || "My notes", color: nextColor(sets), made: Date.now(), files: [], doubts: [], qs: [], ...more });

// src/tools.ts
var find = (sets, name) => sets.find((s) => s.name.toLowerCase() === name.toLowerCase()) ?? sets.find((s) => s.name.toLowerCase().includes(name.toLowerCase()));
function serveTools(after) {
  document.modelContext.registerTool({
    name: "get_progress",
    execute: async ({ set }) => {
      const all = await readSets(), one = set?.trim() ? find(all, set.trim()) : void 0;
      if (set?.trim() && !one) return { error: `There is no set called ${set}.`, sets: all.map((s) => s.name) };
      const today = dayOf(/* @__PURE__ */ new Date());
      const told = (most) => ({
        ...!one && all.length > 40 ? { sets_not_shown: all.length - 40 } : {},
        sets: (one ? [one] : all).slice(0, 40).map((s) => ({
          name: s.name,
          questions: s.qs.length,
          due_today: s.qs.filter((q) => isDue(q, today)).length,
          not_started: s.qs.filter(isNew).length,
          learned: learned(s),
          missed_most: s.qs.filter((q) => q.misses > 0).sort((a, b) => b.misses - a.misses).slice(0, most).map((q) => ({ question: q.q, right_answer: q.right, times_missed: q.misses, times_asked: q.seen, ...q.quote ? { line_in_notes: q.quote } : {}, ...q.from ? { from: q.from } : {}, ...q.by ? { added_by: q.by === "quiz" ? "kept from someone else's live quiz" : "an agent" } : {} }))
        }))
      });
      for (let most = one ? 20 : 3; ; most--) {
        const r = told(most);
        if (most === 0 || new TextEncoder().encode(JSON.stringify(r)).length < 9e4) return r;
      }
    }
  });
  document.modelContext.registerTool({
    name: "add_questions",
    execute: async ({ set, questions }) => {
      const all = await readSets();
      let to = all.find((s) => s.name.toLowerCase() === set.trim().toLowerCase());
      const made = questions.map((x) => question({ q: x.question, right: x.right, wrong: x.wrong, why: x.why, from: x.source, by: "agent" }));
      if (!made.some(Boolean)) return { added: 0, error: "Each question needs one right answer and exactly three different wrong ones." };
      if (!to) {
        to = makeSet(set, all);
        await saveSet(to);
      }
      let added = 0;
      const next = await changeSet(to.id, (s) => {
        const qs = [...s.qs];
        added = 0;
        for (const q of made) if (q && !asksTheSame(qs, q)) {
          qs.push(q);
          added++;
        }
        return { ...s, qs };
      });
      after();
      return { added, left_out: questions.length - added, set: next?.name ?? to.name, questions_now: next?.qs.length ?? added };
    }
  });
}

// src/widget.ts
serveTools(() => void refresh());
var $ = (id) => document.getElementById(id);
async function refresh() {
  try {
    const sets = await readSets(), today = dayOf(/* @__PURE__ */ new Date()), n = waiting(sets, today, await readDay()).length;
    const all = sets.flatMap((s) => s.qs), tomorrow = all.filter((q) => isDue(q, addDays(today, 1))).length;
    $("count").textContent = all.length ? n ? String(n) : "Done" : "Quiz";
    $("text").textContent = !all.length ? "from your own notes" : n ? `${n === 1 ? "question" : "questions"} today` : tomorrow ? `${tomorrow} back tomorrow` : "for today";
    $("open").classList.toggle("idle", n === 0);
    const by = spread(all), most = Math.max(1, ...by);
    $("bars").replaceChildren(...by.map((v) => {
      const i = document.createElement("i");
      i.style.height = `${v ? Math.max(8, Math.round(v / most * 100)) : 0}%`;
      return i;
    }));
    $("bars").hidden = !all.length;
  } catch (e) {
    $("count").textContent = "Quiz";
    $("text").textContent = e instanceof Error ? e.message : "Your questions could not be read.";
  }
}
$("open").addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
setInterval(() => {
  if (document.visibilityState === "visible") void refresh();
}, 6e4);
void refresh();
