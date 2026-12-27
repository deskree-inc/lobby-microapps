// Runs a live quiz on the host's computer: who is here, the questions, the clock and the points. The right answer stays
// here until it is shown, and nothing is kept once the session ends. Names and messages come from other people: check
// them, keep them as text, never act on them. Built into dist/host.js as one classic script, as Lobby requires.
import { MAX_ASKED, SECONDS, points, type Asked, type Mine, type Phase, type View } from "./protocol";

const host = window.lobby.host!;
const RETRY_MS = 250;   // how often an update Lobby refused is sent again
const GRACE_MS = 400;   // an answer sent as the clock ran out still counts

type Person = { name: string; score: number; pick: number | null; left: number; gained: number | null; told: number };
const people = new Map<number, Person>();
const session = Date.now().toString(36);   // so no quiz of another session has the same id
const quiz = { run: 0, phase: "lobby" as Phase, title: "", seconds: 20, questions: [] as Asked[], n: 0, ends: 0 };
let clock: ReturnType<typeof setTimeout> | undefined;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const nameOf = (p: number) => people.get(p)?.name || (p === 0 ? "Host" : `Guest ${p}`);

function view(): View {
  const now = quiz.questions[quiz.n], shown = quiz.phase === "shown", asking = quiz.phase === "question" || shown;
  return {
    t: "quiz", id: `${session}-${quiz.run}`, phase: quiz.phase, title: quiz.title, n: quiz.n, total: quiz.questions.length, seconds: quiz.seconds,
    left: quiz.phase === "question" ? Math.max(0, quiz.ends - Date.now()) : 0,
    q: asking && now ? now.q : "", options: asking && now ? now.options : [],
    players: [...people].map(([p, x]) => ({ p, name: nameOf(p), score: x.score, answered: x.pick !== null, gained: shown ? x.gained : null })).sort((a, b) => b.score - a.score || a.p - b.p),
    answer: shown && now ? now.answer : null,
    counts: shown && now ? now.options.map((_, i) => [...people.values()].filter((x) => x.pick === i).length) : [],
    why: shown && now ? now.why : "", quote: shown && now ? now.quote : "", from: shown && now ? now.from : "",
  };
}

// Everyone gets the whole view. If Lobby refuses (a rate limit, a slow guest), the timer sends the then-current one.
let owed = false;
function tell(): void {
  owed = false;
  host.send("all", view() as never).then((r) => { if (!r?.ok) owed = true; }, () => { owed = true; });
}
setInterval(() => { if (owed) tell(); }, RETRY_MS);
function mine(p: number): void {
  const m: Mine = { t: "mine", id: `${session}-${quiz.run}`, n: quiz.n, pick: people.get(p)?.pick ?? null };
  void host.send(p, m as never).catch(() => undefined);
}

function join(p: number, name: unknown): void {
  if (people.has(p)) return;
  people.set(p, { name: text(name, 32), score: 0, pick: null, left: 0, gained: null, told: 0 });
  tell();
}
function ask(n: number): void {
  clearTimeout(clock);
  quiz.phase = "question";
  quiz.n = n;
  for (const x of people.values()) { x.pick = null; x.gained = null; }
  quiz.ends = Date.now() + quiz.seconds * 1000;
  clock = setTimeout(show, quiz.seconds * 1000 + GRACE_MS);
  tell();
  for (const p of people.keys()) mine(p);
}
function show(): void {
  if (quiz.phase !== "question") return;
  clearTimeout(clock);
  quiz.phase = "shown";
  const { answer } = quiz.questions[quiz.n]!;
  for (const x of people.values()) {
    if (x.pick === null) continue;
    x.gained = x.pick === answer ? points(x.left, quiz.seconds * 1000) : 0;
    x.score += x.gained;
  }
  tell();
}
const allIn = () => people.size > 0 && [...people.values()].every((x) => x.pick !== null);

function asked(v: unknown): Asked | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const d = v as Record<string, unknown>, options = Array.isArray(d["options"]) ? d["options"].map((o) => text(o, 160)) : [];
  const q = text(d["q"], 300), answer = d["answer"];
  if (!q || options.length !== 4 || options.some((o) => !o) || !Number.isInteger(answer) || (answer as number) < 0 || (answer as number) > 3) return undefined;
  return { q, options, answer: answer as number, why: text(d["why"], 300), quote: text(d["quote"], 400), from: text(d["from"], 160) };
}

host.onJoin((x) => join(x.participant, x.name));
host.onLeave((p) => {
  if (!people.delete(p)) return;
  if (quiz.phase === "question" && allIn()) show(); else tell();
});

// A message can come before Lobby reports its sender's join. The sender is added only if Lobby lists them in the
// session, so a late message from someone who left doesn't bring them back; their page asks again.
const looking = new Set<number>();
function lookUp(p: number): void {
  if (looking.has(p)) return;
  looking.add(p);
  host.people().then((list) => {
    const x = list.find((y) => y.participant === p);
    if (x) { join(p, x.name); mine(p); }
  }, () => undefined).finally(() => looking.delete(p));
}

host.onMessage((from, data) => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return;
  const x = people.get(from);
  if (!x) return lookUp(from);
  const d = data as Record<string, unknown>, runs = from === 0;
  switch (d["t"]) {
    case "ask":
      // (a page asks once a second at most; one that asks without end must not use up what everyone shares)
      if (Date.now() - x.told < 200) return;
      x.told = Date.now();
      void host.send(from, view() as never).catch(() => { owed = true; });
      return mine(from);
    case "pick": {
      // One answer each, for the question that is up, while the clock runs.
      const pick = d["pick"];
      if (quiz.phase !== "question" || d["n"] !== quiz.n || x.pick !== null || !Number.isInteger(pick) || (pick as number) < 0 || (pick as number) > 3) return mine(from);
      x.pick = pick as number;
      x.left = Math.max(0, quiz.ends - Date.now());
      mine(from);
      return allIn() ? show() : tell();
    }
    case "set": {
      if (!runs || quiz.phase === "question" || quiz.phase === "shown" || !Array.isArray(d["questions"])) return;
      const questions = d["questions"].slice(0, MAX_ASKED).map(asked).filter((q) => q !== undefined);
      quiz.questions = questions;
      quiz.title = text(d["title"], 80);
      quiz.seconds = SECONDS.find((s) => s === d["seconds"]) ?? 20;
      quiz.phase = "lobby";
      return tell();
    }
    case "start":
      if (!runs || quiz.phase !== "lobby" || !quiz.questions.length) return;
      quiz.run++;
      for (const y of people.values()) y.score = 0;
      return ask(0);
    case "show":
      if (runs) show();
      return;
    case "next":
      if (!runs || quiz.phase !== "shown") return;
      if (quiz.n + 1 < quiz.questions.length) return ask(quiz.n + 1);
      quiz.phase = "end";
      return tell();
    case "clear":
      if (!runs) return;
      clearTimeout(clock);
      quiz.phase = "lobby";
      quiz.questions = [];
      quiz.title = "";
      return tell();
  }
});

void host.people().then((list) => { for (const x of list) join(x.participant, x.name); }, () => undefined);
