// Pit crew's page: the track, the cars in the order of their laps, the pit wall with a stopwatch for each session
// that waits on the person, today's pit stops, the finished runs and the bets.
import { advance, lookForPr, pitBoard, placeBet, readBets, readBook, readFolder, readReads, readSettings, saveSettings, settleBets, spendOf, type Reads } from "./race";
import { clockFace, dayOf, dayStats, folderName, grade, pitPoints, plural, stopwatch, workOf, type Bet, type Book, type Happening, type Run } from "./rules";
import { COLORS, Track, type CarView } from "./track";

const lobby = window.lobby;
// The tool first, before anything waits, so an agent's call is served while the page loads.
document.modelContext.registerTool({ name: "pit_board", execute: (input) => pitBoard(input as { project?: string }) });

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const track = new Track($<HTMLCanvasElement>(".track"));
let records: SessionRecord[] = [];
let granted = true;
let book: Book = { v: 1, runs: {}, done: [], pits: [] };
let reads: Reads = {};
let bets: Bet[] = [];
let liveOn = false;
let betting: Run | null = null;
let hasSpend = false;

// A car's number and colour come from its session, so they stay the same from one look to the next.
function hash(s: string) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
const numOf = (key: string) => (hash(key) % 89) + 10;
const colorOf = (key: string) => COLORS[hash(key + "c") % COLORS.length];
const statusOf = (key: string) => records.find((r) => r.key === key)?.status;
// A run's length: "45 min", "2 h 10 min"; under a minute in seconds.
function runLength(ms: number) {
  const m = Math.round(ms / 60_000);
  return ms < 60_000 ? stopwatch(ms) : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}
// A default branch has no pull request of its own to look for.
const MAIN = /^(main|master|trunk|develop|dev)$/;
const hm = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// The notice above the track: a sentence, and a button that fixes it when there is one.
function notice(text: string, act?: { label: string; run: () => void }) {
  const n = $(".notice");
  n.hidden = !text;
  $(".notice-text").textContent = text;
  const b = $<HTMLButtonElement>(".notice-act");
  b.hidden = !act;
  if (act) { b.textContent = act.label; b.onclick = act.run; }
}

// Race radio: one line over the track for a few seconds.
let radioTimer = 0;
function radio(text: string) {
  const r = $(".radio");
  r.textContent = text;
  r.classList.add("show");
  clearTimeout(radioTimer);
  radioTimer = window.setTimeout(() => r.classList.remove("show"), 3500);
}
function say(h: Happening) {
  const n = `#${numOf(h.run.key)}`;
  if (h.type === "start") radio(`${n} leaves the grid`);
  if (h.type === "pit-in") radio(`${n} is in the pit. It waits on you.`);
  if (h.type === "pit-out" && h.pit.clocked) radio(`${n} is back out after ${stopwatch(h.pit.to - h.pit.from)}. ${grade(h.pit.to - h.pit.from).name}!`);
  if (h.type === "finish") radio(`${n} takes the chequered flag`);
}

// ---------------------------------------------------------------------------------------------------------------
// Drawing

function draw() {
  const now = Date.now();
  const day = dayStats(book.pits, now);
  $(".s-stops .n").textContent = String(day.stops);
  $(".s-best .n").textContent = day.best === null ? "–" : stopwatch(day.best);
  $(".s-avg .n").textContent = day.average === null ? "–" : stopwatch(day.average);
  $(".s-points .n").textContent = String(day.points);

  const runs = Object.values(book.runs).map((r) => ({ r, w: workOf(r, reads[r.cwd], now) })).sort((a, b) => b.w.distance - a.w.distance || a.r.start - b.r.start);
  track.set(runs.map(({ r, w }): CarView => ({ id: r.id, num: numOf(r.key), color: colorOf(r.key), laps: w.laps, pit: !!r.pit, pitSince: r.pit?.from ?? null, running: statusOf(r.key) === "running" })));
  const empty = $(".track-empty");
  empty.hidden = runs.length > 0;
  empty.textContent = granted ? "The grid is empty. Start an agent session and it lines up here." : "Pit crew can't see your agent sessions. Allow it to watch the race.";

  drawCars(runs, now);
  drawPitWall(runs.map((x) => x.r).filter((r) => r.pit), now);
  drawStops(now);
  drawDone(now);
  drawBets();
  tick();
}

function drawCars(runs: { r: Run; w: ReturnType<typeof workOf> }[], now: number) {
  const list = $(".cars");
  list.replaceChildren();
  $(".cars-empty").hidden = runs.length > 0;
  runs.forEach(({ r, w }, i) => {
    const li = el("li", "car");
    li.dataset.run = r.id;
    li.append(el("span", "pos", String(i + 1)));
    const num = el("span", "num", String(numOf(r.key)));
    num.style.background = colorOf(r.key);
    li.append(num);
    const body = el("div", "body");
    body.append(el("span", "name", r.title));
    body.append(el("span", "sub", `${folderName(r.cwd)} · ${r.known ? `out since ${hm(r.start)}` : `seen since ${hm(r.start)}`}${r.pits ? ` · ${plural(r.pits, "pit stop")}` : ""}`));
    body.append(el("span", "work", w.read ? `Lap ${(w.laps + 1).toFixed(1).replace(/\.0$/, "")} · ${plural(w.commits, "commit")} · ${w.lines} lines · ${plural(w.files, "file")}` : "On the grid: its folder isn't read yet"));
    const state = el("span", r.pit ? "state pit" : "state");
    if (r.pit) { state.dataset.since = String(r.pit.from); state.dataset.prefix = "In the pit "; state.textContent = `In the pit ${clockFace(now - r.pit.from)}`; }
    else state.textContent = "Racing";
    body.append(state);
    li.append(body);
    const acts = el("div", "acts");
    const bet = bets.find((b) => b.runId === r.id);
    if (bet) acts.append(el("span", "mybet", `Your bet: ${betText(bet)}`));
    else {
      const b = el("button", "c-btn ghost bet-open", "Bet");
      b.type = "button";
      b.onclick = () => openBet(r);
      acts.append(b);
    }
    li.append(acts);
    list.append(li);
  });
}

function drawPitWall(pitted: Run[], now: number) {
  const wall = $(".pitwall");
  wall.replaceChildren();
  $(".pit-empty").hidden = pitted.length > 0;
  for (const r of pitted.sort((a, b) => a.pit!.from - b.pit!.from)) {
    const w = el("div", "watch");
    const face = el("span", "face", clockFace(now - r.pit!.from));
    face.dataset.since = String(r.pit!.from);
    face.dataset.face = "1";
    w.append(face);
    const body = el("div", "body");
    const name = el("span", "name", `#${numOf(r.key)} ${r.title}`);
    body.append(name);
    body.append(el("span", "sub", `${folderName(r.cwd)} · ${r.pit!.tool ? `waits to use ${r.pit!.tool}` : "waits on your answer"}`));
    w.append(body);
    const copy = el("button", "c-btn ghost resume", "Copy resume command");
    copy.type = "button";
    copy.title = "Copies the command that opens this session in a terminal";
    copy.onclick = async () => { copy.textContent = (await lobby.sessions.copyResumeCommand(r.key).catch(() => false)) ? "Copied" : "Couldn't copy"; };
    if (r.harness === "claude-code") w.append(copy); // Lobby has a resume command for Claude Code only
    wall.append(w);
  }
}

function drawStops(now: number) {
  const list = $(".stops");
  list.replaceChildren();
  const today = book.pits.filter((p) => dayOf(p.to) === dayOf(now)).slice(-12).reverse();
  $(".stops-empty").hidden = today.length > 0;
  for (const p of today) {
    const ms = p.to - p.from;
    const li = el("li", "stop");
    li.append(el("span", "time", stopwatch(ms)));
    const g = grade(ms);
    li.append(el("span", p.clocked ? `medal ${g.tier}` : "medal unclocked", p.clocked ? `${g.name} +${pitPoints(ms)}` : "Not clocked"));
    li.append(el("span", "what", `#${numOf(p.key)} ${p.title} · ${hm(p.to)}`));
    if (!p.clocked) li.title = "Pit crew wasn't open when this stop began or ended, so it doesn't score.";
    list.append(li);
  }
}

function drawDone(now: number) {
  const list = $(".done");
  list.replaceChildren();
  const done = book.done.slice(-12).reverse();
  $(".done-empty").hidden = done.length > 0;
  for (const r of done) {
    const w = workOf(r, reads[r.cwd], now);
    const li = el("li", "fin");
    const num = el("span", "num", String(numOf(r.key)));
    num.style.background = colorOf(r.key);
    li.append(num);
    const body = el("div", "body");
    body.append(el("span", "name", r.title));
    const len = runLength((r.end ?? now) - r.start);
    body.append(el("span", "sub", `${folderName(r.cwd)} · ${r.known ? "ran" : "seen for"} ${len} · ${r.pits ? `${plural(r.pits, "pit stop")}, ${stopwatch(r.pitMs)} in the pit` : "no pit stops"} · ended ${hm(r.end ?? now)}`));
    if (w.read) body.append(el("span", "work", `${plural(w.commits, "commit")} · ${w.lines} lines · ${plural(w.files, "file")}`));
    const flagRow = el("span", "flag");
    if (r.pr) {
      const a = el("button", "prlink", r.pr.merged ? `Merged: #${r.pr.number} ${r.pr.title}` : `Pull request #${r.pr.number} is open`);
      a.type = "button";
      a.onclick = () => void lobby.openLink(r.pr!.url);
      flagRow.classList.toggle("merged", r.pr.merged);
      flagRow.append(r.pr.merged ? "Chequered flag. " : "Not over the line yet. ", a);
    } else {
      const branch = r.branch ?? reads[r.cwd]?.branch ?? null;
      if (branch && !MAIN.test(branch)) {
        const b = el("button", "prlink look-pr", r.pr === null ? `No pull request from ${branch} yet. Look again` : `Look for the pull request from ${branch}`);
        b.type = "button";
        b.onclick = async () => {
          b.disabled = true;
          b.textContent = "Looking…";
          const res = await lookForPr(r, branch);
          if (!res.ok) notice(res.reason);
          book = await readBook();
          draw();
        };
        flagRow.append(b);
      }
    }
    if (flagRow.childNodes.length) body.append(flagRow);
    li.append(body);
    list.append(li);
  }
}

function betText(b: Bet) {
  const parts: string[] = [];
  if (b.minutes !== undefined) parts.push(`${b.minutes} min`);
  if (b.files !== undefined) parts.push(plural(b.files, "file"));
  if (b.cost !== undefined) parts.push(`$${b.cost.toFixed(2)}`);
  return parts.join(" · ");
}
const scoreText = (label: string, s: { guess: number; actual: number; points: number } | null | undefined, unit: (n: number) => string) =>
  s ? `${label} ${unit(s.actual)} (you said ${unit(s.guess)}) +${s.points}` : s === null ? `${label}: doesn't count` : "";

function drawBets() {
  const list = $(".bets");
  list.replaceChildren();
  const shown = bets.slice(-12).reverse();
  $(".bets-empty").hidden = shown.length > 0;
  const settled = bets.filter((b) => b.settled);
  $(".bet-total").textContent = settled.length ? `${settled.reduce((a, b) => a + (b.settled?.points ?? 0), 0)} points from ${plural(settled.length, "bet")}` : "";
  for (const b of shown) {
    const li = el("li", "bet");
    const num = el("span", "num", String(numOf(b.key)));
    num.style.background = colorOf(b.key);
    li.append(num);
    const body = el("div", "body");
    body.append(el("span", "name", b.title));
    body.append(el("span", "sub", `You said ${betText(b)} · ${hm(b.placedAt)}`));
    if (b.settled) {
      const s = b.settled;
      const lines = [scoreText("Ran", s.minutes, (n) => `${n} min`), scoreText("Touched", s.files, (n) => plural(n, "file")), scoreText("Cost", s.cost, (n) => `$${n.toFixed(2)}`)].filter(Boolean);
      for (const line of lines) body.append(el("span", "work", line));
      for (const n of s.notes) body.append(el("span", "work", n));
    } else {
      const run = book.done.find((d) => d.id === b.runId);
      body.append(el("span", "work", !run ? "Still racing" : waitingOn(b, run)));
    }
    li.append(body);
    li.append(el("span", b.settled ? "pts" : "pts open", b.settled ? `+${b.settled.points}` : "open"));
    list.append(li);
  }
}
function waitingOn(b: Bet, run: Run) {
  const read = reads[run.cwd];
  if (b.files !== undefined && !(read && run.end !== null && read.at >= run.end)) return "Finished. Read the track to count its files.";
  if (b.cost !== undefined) return "Finished. Waiting for Spend meter to read your usage again.";
  return "Finished. Settling…";
}

// The stopwatches count every second without drawing the lists again (a bet being typed keeps its place).
function tick() {
  const now = Date.now();
  for (const e of document.querySelectorAll<HTMLElement>("[data-since]")) e.textContent = `${e.dataset.prefix ?? ""}${clockFace(now - Number(e.dataset.since))}`;
}
setInterval(tick, 1000);

// ---------------------------------------------------------------------------------------------------------------
// Bets

async function openBet(r: Run) {
  betting = r;
  const box = $<HTMLFormElement>(".betbox");
  box.hidden = false;
  $(".bet-car").textContent = `#${numOf(r.key)} ${r.title}`;
  const min = $<HTMLInputElement>(".g-min"), cost = $<HTMLInputElement>(".g-cost");
  for (const i of box.querySelectorAll("input")) i.value = "";
  min.disabled = !r.known;
  // Spend meter counts Claude Code's use only, so another agent's run has no cost to settle a bet with.
  const counted = r.harness === "claude-code";
  hasSpend = counted && !!(await spendOf(r.cwd));
  cost.disabled = !hasSpend;
  const why: string[] = [];
  if (!r.known) why.push("Pit crew didn't see this run start, so you can't bet on its length.");
  if (!counted) why.push("You can bet on the cost of a Claude Code run only.");
  else if (!hasSpend) why.push("To bet on cost, add Spend meter and read your usage there.");
  why.push("Points: 100 within a tenth, 60 within a quarter, 25 within a half.");
  $(".why").textContent = why.join(" ");
  (r.known ? min : $<HTMLInputElement>(".g-files")).focus();
}
$(".bet-cancel").addEventListener("click", () => { betting = null; $(".betbox").hidden = true; });
// Lobby's sandbox sends no form, so a form's submit never fires: the button and Return in a field each call this. The
// browser checks the fields only for a submit, so they are checked here. One bet is placed at a time.
let placing = false;
async function place() {
  if (!betting || placing || !$<HTMLFormElement>(".betbox").reportValidity()) return;
  const val = (s: string) => { const i = $<HTMLInputElement>(s); const n = i.value.trim() === "" || i.disabled ? NaN : Number(i.value); return Number.isFinite(n) && n >= 0 ? n : undefined; };
  const guess = { minutes: val(".g-min"), files: val(".g-files"), cost: val(".g-cost") };
  if (guess.minutes === undefined && guess.files === undefined && guess.cost === undefined) { $(".why").textContent = "Guess at least one: run length, files or cost."; return; }
  const clean = Object.fromEntries(Object.entries(guess).filter(([, v]) => v !== undefined).map(([k, v]) => [k, k === "cost" ? Math.round(v! * 100) / 100 : Math.round(v!)]));
  if (!book.runs[betting.key] || book.runs[betting.key].id !== betting.id) { $(".why").textContent = "This run has already finished."; return; }
  placing = true;
  try {
    await placeBet(betting, clean);
    betting = null;
    $(".betbox").hidden = true;
    bets = await readBets();
    draw();
  } finally {
    placing = false;
  }
}
$(".bet-go").addEventListener("click", () => void place());
$(".betbox").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); void place(); }
});

// ---------------------------------------------------------------------------------------------------------------
// Reading git: on the person's click, and with live timing on, as the sessions work

let reading = false;
async function readFolders(folders: string[], why: "click" | "live") {
  if (reading || !folders.length) return;
  reading = true;
  try {
    for (const f of [...new Set(folders)]) {
      const res = await readFolder(f);
      if (!res.ok) {
        if (res.off) notice("Pit crew can't run git: its Run programs permission is off.", { label: "Allow", run: async () => { if (await lobby.permissions.request(["commands"])) { notice(""); void readTrack(); } } });
        else if (res.declined) {
          notice(why === "live" ? "You chose not to run git, so live timing is off. The cars stay where they are." : "You chose not to run git, so the cars stay where they are.");
          if (liveOn) await setLive(false);
        } else notice(res.reason);
        break;
      }
      if (res.read.problem) notice(`${folderName(f)}: ${res.read.problem}`);
    }
  } finally {
    reading = false;
  }
  reads = await readReads();
  bets = await settleBets(book, reads);
  draw();
}
// The folders worth reading: the cars on the track, and finished runs that a bet still needs counted.
function wanted(): string[] {
  const out = Object.values(book.runs).map((r) => r.cwd);
  for (const b of bets) {
    const run = book.done.find((d) => d.id === b.runId);
    if (!b.settled && run && b.files !== undefined && !(reads[run.cwd]?.at >= (run.end ?? 0))) out.push(run.cwd);
  }
  return out;
}
const readTrack = () => readFolders(wanted(), "click");
$(".read-track").addEventListener("click", () => { notice(""); void readTrack(); });

// Live timing reads a folder again when its session has done something since the last read, at most every 40 s.
let liveTimer = 0;
function liveSoon() {
  if (!liveOn) return;
  clearTimeout(liveTimer);
  liveTimer = window.setTimeout(() => {
    const now = Date.now();
    const due = wanted().filter((f) => {
      const read = reads[f];
      const last = Math.max(0, ...records.filter((r) => r.cwd === f).map((r) => r.lastEventAt));
      return !read || (now - read.at > 40_000 && last > read.at) || book.done.some((d) => d.cwd === f && d.end !== null && d.end > read.at);
    });
    void readFolders(due, "live");
  }, 3000);
}
async function setLive(on: boolean) {
  liveOn = on;
  const s = $(".live-switch");
  s.classList.toggle("on", on);
  s.setAttribute("aria-checked", String(on));
  await saveSettings({ live: on }).catch(() => undefined);
}
$(".live").addEventListener("click", async (e) => {
  e.preventDefault();
  await setLive(!liveOn);
  if (liveOn) { notice(""); liveSoon(); }
});
setInterval(liveSoon, 60_000);

// ---------------------------------------------------------------------------------------------------------------
// The feed

async function onFeed(feed: SessionsFeed, watching: boolean) {
  granted = feed.granted;
  records = feed.records;
  if (!granted) {
    notice("Pit crew can't see your agent sessions, so there is no race to show.", { label: "Allow", run: async () => { if (await lobby.permissions.request(["sessions"])) { notice(""); void onFeed(await lobby.sessions.read(), false); } } });
  }
  // With no feed, the race stands still: an empty feed would end every run.
  const res = granted ? await advance(records, watching) : { book: await readBook(), happened: [] as Happening[] };
  book = res.book;
  if (watching) res.happened.forEach(say);
  reads = await readReads();
  bets = await settleBets(book, reads);
  draw();
  if (res.happened.length) liveSoon();
}

async function start() {
  liveOn = (await readSettings()).live;
  await setLive(liveOn);
  await onFeed(await lobby.sessions.read().catch(() => ({ granted: false, records: [], harnesses: [] })), false);
  liveSoon();
}
lobby.sessions.onChange((feed) => void onFeed(feed, true).catch(() => undefined));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void lobby.sessions.read().then((f) => onFeed(f, true)).catch(() => undefined); });
// Spend meter reads on its own schedule: a cost bet settles once it has read after the run ended.
setInterval(async () => { if (bets.some((b) => !b.settled && b.cost !== undefined)) { bets = await settleBets(book, reads); drawBets(); } }, 60_000);
void start();
