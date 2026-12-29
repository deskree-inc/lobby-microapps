// Review roulette's page: the scores, the deck, and the table where a hunk is dealt, called in 30 seconds and judged
// by the person's agent. Every piece of text from git, Lobby or the agent goes on the page with textContent.
import { folderDeck, gitProblem, logArgs, logPurpose, mergeDecks, pickNext, workArgs, workPurpose, DAYS, type Hunk, type Known, type Session } from "./hunks";
import {
  CALL_NAME, ROUND, VERDICT_PROMPT, disagreed, fileName, folderName, leaveNote, plural, readCalls, readDeck, readVerdict, saveCall, saveDeck, score, serveTools, stats, verdictData,
  type Call, type Deck, type Played, type Verdict,
} from "./game";

// The tool first, before anything waits, so it is registered even when the page is loaded unseen for a call.
serveTools();

const lobby = window.lobby;
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const notice = $(".notice"), intro = $(".intro"), card = $(".card"), timer = $(".timer"), fill = $(".timer-fill"), clockEl = $(".c-clock");
const hunkEl = $(".hunk"), reveal = $(".reveal"), deckInfo = $(".deck-info"), played = $(".played"), sideEmpty = $(".side-empty");
const shuffleBtn = $<HTMLButtonElement>(".shuffle"), dealBtn = $<HTMLButtonElement>(".deal"), nextBtn = $<HTMLButtonElement>(".next");
const shipBtn = $<HTMLButtonElement>(".call.ship"), workBtn = $<HTMLButtonElement>(".call.work"), cityBtn = $<HTMLButtonElement>(".to-city");

let deck: Deck | undefined;
let calls: Played[] = [];
let records: SessionRecord[] = [];
let projects: Project[] = [];
let reading = "";                      // what the shuffle is reading now, or "" when it isn't
// The round on the table. you: undefined until the call, null when time ran out. agent: undefined while the agent
// thinks, null when it gave no verdict.
type Round = { hunk: Hunk; dealtAt: number; you?: Call | null; secs: number; agent?: Verdict | null; agentText: string; agentProblem?: string; taskId?: string; done: boolean; result?: Played };
let round: Round | undefined;
let tick: number | undefined;
const AGENT_LIMIT = 120_000;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function button(text: string, cls: string, go: () => void) {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", go);
  return b;
}
function say(text: string, kind: "info" | "warning" | "danger" = "info", buttons: { text: string; go: () => void; primary?: boolean }[] = []) {
  notice.hidden = false;
  notice.className = `notice c-callout ${kind === "info" ? "" : kind}`;
  notice.replaceChildren(el("span", "grow", text), ...buttons.map((b) => button(b.text, `c-btn${b.primary ? " primary" : ""}`, b.go)));
}
const unsay = () => { notice.hidden = true; notice.replaceChildren(); };
function allow(text: string, perms: string[], again: () => void) {
  say(text, "warning", [
    { text: "Open settings", go: () => void lobby.openSettings() },
    { text: "Allow", primary: true, go: async () => { if (await lobby.permissions.request(perms).catch(() => false)) { unsay(); again(); } } },
  ]);
}
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
// Codex and OpenCode only say that a turn ended, so Lobby has their open sessions as finished: for an hour they are open.
const openStill = (r: SessionRecord) => r.status === "finished" && (r.harness === "codex" || r.harness === "opencode") && Date.now() - r.lastEventAt < 60 * 60_000;
const titleOf = (r: SessionRecord) => r.title?.trim() || folderName(r.cwd);
const calledIds = () => new Set(calls.map((c) => c.id));

// ---- Scores, deck and history ----

function drawScores(bump = false) {
  const s = stats(calls);
  const set = (cls: string, v: string) => { $(`.score.${cls} .score-n`).textContent = v; };
  set("s-score", String(s.score));
  set("s-streak", String(s.streak));
  set("s-best", String(s.best));
  set("s-agree", s.agree === null ? "–" : `${s.agree}%`);
  if (bump) for (const cls of ["s-score", "s-streak"]) {
    const t = $(`.score.${cls}`);
    t.classList.remove("bump");
    void t.offsetWidth;
    t.classList.add("bump");
  }
}

function drawDeck() {
  shuffleBtn.disabled = !!reading;
  shuffleBtn.textContent = reading ? "Shuffling…" : "Shuffle the deck";
  if (reading) { deckInfo.textContent = reading; return; }
  if (!deck) { deckInfo.textContent = "No deck yet"; return; }
  const called = calledIds(), left = deck.hunks.filter((h) => !called.has(h.id)).length;
  deckInfo.textContent = `${plural(left, "hunk")} left · read ${ago(deck.readAt)}`;
}

function drawHistory() {
  sideEmpty.hidden = calls.length > 0;
  played.replaceChildren(...calls.slice(0, 40).map((c) => {
    const kind = !c.you ? "out" : disagreed(c) ? "split" : c.agent ? "agree" : "out";
    const li = el("li", `pl ${kind}`);
    const f = el("span", "pl-file", fileName(c.path));
    f.title = `${folderName(c.folder)}/${c.path}`;
    const you = c.you ? CALL_NAME[c.you] : "Time ran out", agent = c.agent ? CALL_NAME[c.agent.call] : "no verdict";
    li.append(f, el("span", "pl-sub", `You: ${you} · Agent: ${agent}`), el("span", "pl-sub", `${c.points ? `+${c.points}` : "0"} · ${folderName(c.folder)} · ${ago(c.at)}`));
    if (c.agent?.why) li.title = c.agent.why;
    return li;
  }));
}

// ---- Shuffling: reading the agents' changes into the deck ----

async function shuffle(thenDeal = false): Promise<void> {
  if (reading) return;
  unsay();
  const feed = await lobby.sessions.read().catch(() => ({ granted: false, records: [] as SessionRecord[] }));
  if (!feed.granted) return allow("Review roulette deals what your agents changed, so it needs to see your agent sessions.", ["sessions"], () => void shuffle(thenDeal));
  records = feed.records;
  const since = Date.now() - DAYS * 86_400_000;
  const recent = records.filter((r) => r.lastEventAt >= since);
  const folders = [...new Set(recent.map((r) => r.cwd))];
  if (!folders.length) {
    say(`None of your agents worked in the last ${DAYS} days, so there is nothing to deal yet.`);
    return;
  }
  const sessions: Session[] = recent.map((r) => ({ cwd: r.cwd, title: titleOf(r), lastEventAt: r.lastEventAt }));
  reading = "Asking Change replay…";
  drawDeck();
  const known: Known = new Map();
  try {
    const wc = await lobby.tools.call("change-replay", "what_changed", { hours: DAYS * 24 - 1 }) as { sessions?: { folder: string; title: string; commits: { hash: string }[] | null }[] };
    for (const s of wc.sessions ?? []) {
      if (!s.commits) continue;
      const list = known.get(s.folder) ?? [];
      list.push(...s.commits.map((c) => ({ hash: c.hash, by: s.title })));
      known.set(s.folder, list);
    }
  } catch { /* (without Change replay, a commit counts when a session in its folder ran at the time) */ }
  const decks: Hunk[][] = [], problems: string[] = [];
  for (const [i, folder] of folders.entries()) {
    const name = folderName(folder);
    reading = `Reading ${name} (${i + 1} of ${folders.length})…`;
    drawDeck();
    const log = await lobby.commands.run(logArgs(folder), { purpose: logPurpose(name), timeoutMs: 60_000 });
    if (!log.ok) {
      if (/switched off/i.test(log.reason)) {
        reading = "";
        drawDeck();
        return allow("Review roulette reads your projects' changes with git. Lobby has running programs switched off for it.", ["commands"], () => void shuffle(thenDeal));
      }
      problems.push(`${name}: ${log.reason}`);
      continue;
    }
    if (log.code !== 0) {
      const p = gitProblem(log.code, log.stderr);
      if (p) problems.push(`${name}: ${p}`);
      continue;
    }
    const live = recent.some((r) => r.cwd === folder && (r.status === "running" || r.status === "waiting" || r.status === "idle" || openStill(r)));
    let work: { stdout: string } | null = null;
    if (live) {
      const w = await lobby.commands.run(workArgs(folder), { purpose: workPurpose(name), timeoutMs: 60_000 });
      if (w.ok && w.code === 0) work = w;
    }
    decks.push(folderDeck(folder, log, work, sessions, known));
  }
  deck = { readAt: Date.now(), hunks: mergeDecks(decks), problems };
  reading = "";
  try { await saveDeck(deck); } catch { /* (the deck still plays this visit) */ }
  drawDeck();
  if (!deck.hunks.length) say(problems.length ? `No hunks to deal. ${problems.slice(0, 3).join(" · ")}` : `Your agents changed no reviewable lines in the last ${DAYS} days.`);
  else if (problems.length) say(`Couldn't read every project: ${problems.slice(0, 3).join(" · ")}`, "warning");
  if (thenDeal && deck.hunks.length) deal();
}

// ---- A round ----

function drawHunk(h: Hunk) {
  $(".c-file").textContent = h.path;
  $(".c-meta").textContent = [folderName(h.folder), h.by && `by ${h.by}`, h.commit ? `${h.commit.slice(0, 7)} · ${ago(h.at)}` : "not committed yet", h.header && `near ${h.header}`, `+${h.add} −${h.del}`].filter(Boolean).join(" · ");
  $(".c-subject").textContent = h.commit ? h.subject : "";
  let n = h.start;
  hunkEl.replaceChildren(...h.lines.map((l) => {
    const row = el("div", `hl${l.k === "+" ? " add" : l.k === "-" ? " del" : ""}`);
    row.append(el("span", "hl-n", l.k === "-" ? "" : String(n)), el("span", "hl-k", l.k === " " ? "" : l.k), el("span", "hl-t", l.t || " "));
    if (l.k !== "-") n++;
    return row;
  }));
  hunkEl.scrollTop = 0;
}

function deal(): void {
  if (round && !round.done) return;
  if (!deck) return void shuffle(true);
  const next = pickNext(deck.hunks, calledIds(), round?.hunk);
  if (!next) {
    say(`You've called every hunk in the deck. Shuffle to read what your agents changed since.`, "info", [{ text: "Shuffle the deck", primary: true, go: () => void shuffle(true) }]);
    return;
  }
  unsay();
  round = { hunk: next, dealtAt: Date.now(), secs: 0, agentText: "", done: false };
  intro.hidden = true;
  card.hidden = false;
  card.classList.remove("dealt");
  void card.offsetWidth;
  card.classList.add("dealt");
  drawHunk(next);
  reveal.hidden = true;
  for (const cls of [".why", ".outcome", ".noted"]) $(cls).textContent = "";
  for (const b of [shipBtn, workBtn]) { b.disabled = false; b.classList.remove("picked"); }
  timer.className = "timer";
  shipBtn.focus({ preventScroll: true });
  startTimer();
  void askAgent(round);
  drawDeck();
}

function startTimer() {
  if (tick) clearInterval(tick);
  const r = round!;
  const step = () => {
    const left = Math.max(0, ROUND * 1000 - (Date.now() - r.dealtAt));
    fill.style.transform = `scaleX(${left / (ROUND * 1000)})`;
    clockEl.textContent = String(Math.ceil(left / 1000));
    timer.classList.toggle("low", left <= 10_000);
    if (left <= 0) { timer.classList.add("out"); call(null); }
  };
  step();
  tick = window.setInterval(step, 100);
}

// The place of Lobby's project list that holds the folder, for the agent to read around the hunk.
function placeOf(folder: string): string | undefined {
  let best: string | undefined;
  for (const p of projects) for (const pl of p.places) {
    if ((folder === pl.folder || folder.startsWith(pl.folder.replace(/\/+$/, "") + "/")) && (!best || pl.folder.length > best.length)) best = pl.folder;
  }
  return best;
}

// The agent starts reviewing the moment the hunk is dealt (the deal is the click that lets it read the project), and
// its verdict stays hidden until the person calls.
async function askAgent(r: Round): Promise<void> {
  const place = placeOf(r.hunk.folder);
  let message = 0;
  const onEvent = (e: MicroappTaskEvent) => {
    if (round !== r || r.agent !== undefined) return;
    if (e.type === "text") {
      const n = e.message ?? 0;
      if (n > message) { message = n; r.agentText = ""; }
      if (n === message) r.agentText += e.text;
      return;
    }
    r.agent = e.outcome === "completed" ? readVerdict(r.agentText) : null;
    if (!r.agent) r.agentProblem = e.outcome === "completed" ? "Your agent answered without a clear verdict." : e.reason ?? "Your agent stopped before it gave a verdict.";
    void settle();
  };
  const req = { prompt: VERDICT_PROMPT, data: verdictData(r.hunk), ...(place ? { project: place } : {}) };
  let started = await lobby.agent.run(req, onEvent);
  // (without the project, as when agent-projects is off, the agent judges the hunk alone)
  if (!started.ok && place) started = await lobby.agent.run({ prompt: VERDICT_PROMPT, data: verdictData(r.hunk) }, onEvent);
  if (!started.ok) {
    if (round !== r) return;
    r.agent = null;
    r.agentProblem = started.reason;
    if (/switched off/i.test(started.reason)) allow("Your agent gives the second verdict. Lobby has reading files with your agent switched off for Review roulette.", ["agent-read", "agent-projects"], () => unsay());
    void settle();
    return;
  }
  const taskId = r.taskId = started.taskId;
  setTimeout(() => {
    if (round === r && r.agent === undefined) { void lobby.agent.cancel(taskId); r.agent = null; r.agentProblem = "Your agent took too long to decide."; void settle(); }
  }, AGENT_LIMIT);
}

function call(you: Call | null): void {
  const r = round;
  if (!r || r.you !== undefined) return;
  r.you = you;
  r.secs = Math.min(ROUND, Math.round((Date.now() - r.dealtAt) / 100) / 10);
  if (tick) { clearInterval(tick); tick = undefined; }
  for (const b of [shipBtn, workBtn]) b.disabled = true;
  if (you) (you === "ship" ? shipBtn : workBtn).classList.add("picked");
  reveal.hidden = false;
  cityBtn.hidden = true;
  nextBtn.disabled = true;
  $(".v-you .v-call").textContent = you ? CALL_NAME[you] : "Time ran out";
  $(".v-you .v-call").className = `v-call ${you ?? ""}`;
  void settle();
}

// Once both have called: the agent's reason, the points, and a note when the two disagree.
async function settle(): Promise<void> {
  const r = round;
  if (!r || r.you === undefined) return;
  const agentCall = $(".v-agent .v-call"), why = $(".why"), outcome = $(".outcome"), noted = $(".noted");
  if (r.agent === undefined) {
    agentCall.textContent = "Reviewing…";
    agentCall.className = "v-call wait";
    why.textContent = outcome.textContent = noted.textContent = "";
    return;
  }
  if (r.done) return;
  r.done = true;
  agentCall.textContent = r.agent ? CALL_NAME[r.agent.call] : "No verdict";
  agentCall.className = `v-call ${r.agent?.call ?? ""}`;
  why.textContent = r.agent ? r.agent.why : r.agentProblem ?? "";
  const s = score(r.you, r.agent, r.secs, stats(calls).streak);
  outcome.className = `outcome ${s.agreed ? "agree" : r.you && r.agent ? "split" : ""}`;
  outcome.textContent = !r.you ? "Time ran out. No points this round." : !r.agent ? `+${s.points} for a call in ${r.secs}s.`
    : s.agreed ? `You agree. +${s.points}${s.streak > 1 ? `, ${s.streak} in a row` : ""}.` : "You two disagree. +50, and it becomes a note.";
  const h = r.hunk;
  const p: Played = { id: h.id, folder: h.folder, path: h.path, header: h.header, commit: h.commit, subject: h.subject, by: h.by, you: r.you, agent: r.agent, secs: r.secs, points: s.points, at: Date.now() };
  r.result = p;
  cityBtn.hidden = false;
  nextBtn.disabled = false;
  nextBtn.focus({ preventScroll: true });
  try { calls = await saveCall(p); } catch { calls = [p, ...calls]; say("Review roulette couldn't keep this call: its saved state is full or unreadable.", "danger"); }
  drawScores(s.points > 0);
  drawHistory();
  drawDeck();
  if (disagreed(p)) {
    noted.textContent = "Leaving a note for the project's next session…";
    p.noted = await leaveNote(p);
    if (round === r) noted.textContent = p.noted === "handoff" ? `Left a note in Handoff notes for ${folderName(p.folder)}.` : p.noted ?? "";
    try { calls = await saveCall(p); } catch { /* (the note itself was left) */ }
  }
}

async function showInCity(): Promise<void> {
  const r = round, p = r?.result;
  if (!p) return;
  const why = p.agent ? `${CALL_NAME[p.agent.call]}: ${p.agent.why}`.slice(0, 140) : "Review roulette";
  try {
    await lobby.tools.call("code-city", "go_to_file", { path: p.path, project: p.folder, why });
    if (round === r) $(".noted").textContent = "Code city flew to the file.";
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    say(/not installed/i.test(m) ? "Add Code city to see the file in your project's skyline." : `Code city didn't take it: ${m.slice(0, 160)}`, "warning");
  }
}

// ---- Wiring ----

shuffleBtn.addEventListener("click", () => void shuffle());
dealBtn.addEventListener("click", deal);
nextBtn.addEventListener("click", deal);
shipBtn.addEventListener("click", () => call("ship"));
workBtn.addEventListener("click", () => call("work"));
cityBtn.addEventListener("click", () => void showInCity());
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === " " || k === "enter") {
    if (!round || round.done) { e.preventDefault(); deal(); }
    else if (k === " ") e.preventDefault();
  } else if (k === "s" && round && round.you === undefined) { e.preventDefault(); call("ship"); }
  else if (k === "n" && round && round.you === undefined) { e.preventDefault(); call("work"); }
});
window.addEventListener("pagehide", () => { if (round?.taskId && round.agent === undefined) void lobby.agent.cancel(round.taskId); });

async function start(): Promise<void> {
  [calls, deck] = await Promise.all([readCalls().catch(() => []), readDeck().catch(() => undefined)]);
  drawScores();
  drawHistory();
  drawDeck();
  const feed = await lobby.sessions.read().catch(() => ({ granted: false, records: [] as SessionRecord[] }));
  records = feed.records;
  projects = await lobby.sessions.projects().catch(() => []);
  lobby.sessions.onChange((f) => { records = f.records; void lobby.sessions.projects().then((p) => { projects = p; }, () => undefined); });
  if (!feed.granted) allow("Review roulette deals what your agents changed, so it needs to see your agent sessions.", ["sessions"], () => void start());
}
void start();
