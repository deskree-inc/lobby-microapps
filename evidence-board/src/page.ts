// The page: one board on the wall, and everything a person does to it.
import { Agent, MAX_TEXT, NO_FOLDER, textSize, type Outcome } from "./agent";
import {
  clearSample, connect, currentId, day as realDay, days, dayWords, deleteBoard, docOf, emptyBoard, factOf, inPlace, isOffice, listBoards, loadBoard, loadTexts,
  openClashes, Reader, removeFact, report, saveBoard, saveTexts, setCurrent, sourceLine,
  type Added, type Board, type Fact, type Link, type Texts,
} from "./board";
import { ACCEPT, FileProblem, readFile } from "./files";
import { byDocument, byTime, freeSpot } from "./layout";
import { serveTools } from "./tools";
import { PINS, Wall } from "./wall";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools({ busy: () => agent.busy, before: () => flush(), after: async (id) => { if (id === board.id) await open(id); } });

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const REST = "Drag the cards to rearrange them. Pull the arrow on a card's corner to another card to connect them.";
/** What the line under the wall says when nothing else does. */
const rest = () => (openClashes(board).length ? `${REST} Click a red label to see why two facts disagree.` : REST);

/** The board on the wall. Before the person has one it is blank: it has no name, and is saved once something hangs on it. */
let board: Board = emptyBoard("");
let texts: Texts = {};
const blank = () => board.title === "";
let step: number | null = null;                    // how far the time slider is, or null for the whole story
let lit: { facts: Set<string>; q: string } | null = null;
let undos: string[] = [];
const agent = new Agent();

// ---- saving --------------------------------------------------------------------------------------------------------

let timer: ReturnType<typeof setTimeout> | undefined;
function save(): void {
  if (blank()) {
    if (!board.facts.length) return;
    board.title = "New board";
  }
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), 400);
}
async function flush(): Promise<void> {
  if (timer === undefined) return;
  clearTimeout(timer);
  timer = undefined;
  try { await saveBoard(board); }
  catch (e) { say(`This board could not be saved. ${e instanceof Error ? e.message : ""} Delete a board you no longer need, then try again.`, true); }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void flush(); });
window.addEventListener("pagehide", () => { void flush(); agent.stop(); agent.forget(); });

/** Before a change the person can take back. */
function remember(): void {
  undos.push(JSON.stringify(board));
  if (undos.length > 40) undos.shift();
}
function undo(): void {
  const last = agent.busy ? undefined : undos.pop();
  if (!last) return;
  const { title } = board;
  board = JSON.parse(last) as Board;
  board.title ||= title;
  lit = null;
  save();
  draw();
  say("Taken back.");
}

// ---- drawing -------------------------------------------------------------------------------------------------------

const wall = new Wall($("wall"), {
  open: (f) => openCard(f),
  string: (l) => (l.kind === "clash" ? openCompare(l) : openTie(l)),
  connect: (a, b) => tie(a, b),
  grab: () => { remember(); touched = true; },
  moved: () => { save(); undoButton(); },
});
let touched = false;                                // the person arranged cards while the agent was still pinning

function say(text: string, wrong = false): void {
  $("say").textContent = text;
  $("say").classList.toggle("wrong", wrong);
  $("app").classList.toggle("quiet", text === "");
  undoButton();
}
function undoButton(): void { $("undo").hidden = undos.length === 0 || agent.busy; }

function docCount(): string {
  const all = board.docs.length, read = board.docs.filter((d) => !d.problem).length;
  return read === all ? count(all, "document") : `${read} of ${count(all, "document")}`;
}
function draw(): void {
  const all = days(board);
  if (step !== null && step >= all.length - 1) step = null;
  const day = step === null ? null : all[step]!;
  wall.show(board, { day, lit: lit?.facts ?? null });
  const open = openClashes(board).length, clashes = board.links.filter((l) => l.kind === "clash").length;
  $("app").classList.toggle("blank", blank());
  $<HTMLButtonElement>("boards").disabled = blank();
  $("title").textContent = board.title || "Evidence board";
  $("sub").textContent = blank() ? "" : `${docCount()}, ${count(board.facts.length, "fact")}${clashes && !open ? ", every disagreement settled" : ""}`;
  $("settle").hidden = open === 0;
  $("settle").textContent = `${count(open, "disagreement")} to settle`;
  $("nothing").hidden = board.facts.length > 0 || agent.busy;
  $("intro").hidden = !blank();
  $("bare").hidden = blank();
  $("docs").textContent = board.docs.length ? docCount() : "Documents";
  $("chips").replaceChildren(...board.questions.map((q) => {
    const b = make("button", q.q, "chip");
    b.type = "button";
    b.title = q.q;
    b.setAttribute("aria-pressed", String(lit?.q === q.q));
    b.onclick = () => {
      stopPlaying();
      const on = lit?.q === q.q;
      lit = on || !q.facts.length ? null : { q: q.q, facts: new Set(q.facts) };
      step = null;
      say(on ? rest() : q.a);
      draw();
    };
    return b;
  }));
  drawTime(all, day);
  undoButton();
}

function drawTime(all: string[], day: string | null): void {
  $("time").hidden = all.length < 2;
  const slide = $<HTMLInputElement>("slide");
  slide.max = String(Math.max(1, all.length - 1));
  slide.value = String(step ?? all.length - 1);
  const now = day ? `Up to ${dayWords(day)}` : "The whole story";
  $("day").textContent = now;
  slide.setAttribute("aria-valuetext", now);
  const n = all.map((d) => board.facts.filter((f) => f.date === d).length), most = Math.max(...n, 1);
  $("ticks").replaceChildren(...n.map((k, i) => {
    const t = make("i", "", i <= (step ?? all.length - 1) ? "on" : "");
    t.style.left = `${(i / Math.max(1, all.length - 1)) * 100}%`;
    t.style.height = `${4 + (k / most) * 10}px`;
    return t;
  }));
}

async function open(id: string): Promise<void> {
  const b = await loadBoard(id);
  if (!b) return;
  if (board.id !== id) { agent.forget(); undos = []; }
  board = b;
  texts = await loadTexts(id);
  step = null;
  lit = null;
  await setCurrent(id);
  draw();
  wall.fit(false);
}

/** The blank wall of someone with no board. */
function noBoard(): void {
  agent.forget();
  board = emptyBoard("");
  texts = {};
  undos = [];
  step = lit = null;
  draw();
  say("");
}

// ---- time ----------------------------------------------------------------------------------------------------------

let playing: ReturnType<typeof setInterval> | undefined;
function stopPlaying(): void {
  clearInterval(playing);
  playing = undefined;
  $("play").classList.remove("on");
  $("play").setAttribute("aria-label", "Play the story");
}
function goTo(i: number): void {
  const all = days(board);
  step = i >= all.length - 1 ? null : Math.max(0, i);
  lit = null;
  const d = all[Math.min(Math.max(0, i), all.length - 1)]!;
  say(`${dayWords(d)}: ${board.facts.filter((f) => f.date === d).map((f) => `“${f.quote}” (${sourceLine(board, f)})`).join("; ")}`);
  draw();
}
$("slide").addEventListener("input", (e) => { stopPlaying(); goTo(Number((e.target as HTMLInputElement).value)); });
$("play").onclick = () => {
  if (playing !== undefined) return stopPlaying();
  let i = step ?? 0;
  if (i >= days(board).length - 1) i = 0;
  goTo(i);
  $("play").classList.add("on");
  $("play").setAttribute("aria-label", "Pause the story");
  playing = setInterval(() => { goTo(++i); if (i >= days(board).length - 1) stopPlaying(); }, 1500);
};

// ---- the agent at work -----------------------------------------------------------------------------------------------

function working(text: string | null): void {
  $("working").hidden = text === null;
  wall.busy = text !== null;
  $("workingSay").textContent = text ?? "";
  $("nothing").hidden = board.facts.length > 0 || agent.busy;
  undoButton();
}
$("stop").onclick = () => { agent.stop(); $("workingSay").textContent = "Stopping…"; };

/** Asks for the switch if it is off. Call it first thing in a click. */
async function allowed(): Promise<boolean> {
  try { return await window.lobby.permissions.request(["agent-read"]); } catch { return true; }
}
const OFF = "This needs your agent. Press again and choose Allow.";

/** Finds a place for what a run just pinned. While reading, the cards line up; asked later, they hang near their kin. */
function hang(added: Added): void {
  for (const f of added.facts) {
    wall.show(board, { day: null, lit: lit?.facts ?? null });
    const n = board.facts.length - 1, wide = Math.max(3, Math.ceil(Math.sqrt(n + 1) * 1.5));
    const [cx, cy] = wall.centre();
    Object.assign(f, freeSpot(board, wall.height, f.id, reading ? (n % wide) * 250 : cx, reading ? Math.floor(n / wide) * 190 : cy));
  }
}
let reading = false;

async function readInto(files: { name: string; text: string }[], focus: string, folder: boolean): Promise<Outcome> {
  const only = new Set<string>();
  for (const f of files) {
    // A file the agent could not open in the folder is the same document when it is dropped here.
    const old = board.docs.find((d) => d.name === f.name && d.problem), id = old?.id ?? `d${board.next++}`;
    if (old) delete old.problem; else board.docs.push({ id, name: f.name });
    texts[id] = f.text;
    only.add(id);
  }
  if (folder) board.folder = true;
  reading = true;
  touched = false;
  step = null;
  lit = null;
  const before = board.facts.length, what = folder ? "the folder" : count(files.length, "document");
  const status = () => working(`Reading ${what}… ${board.facts.length > before ? `${count(board.facts.length - before, "fact")} pinned` : folder ? "your agent opens the files first, so the first cards can take half a minute" : "this can take a minute"}`);
  const reader = new Reader(board, texts, board.facts.map((f) => f.id));
  let out: Outcome;
  try {
    await saveTexts(board.id, texts);
    const run = agent.read(board, texts, { focus, only, folder }, (row) => {
      const added = reader.take(row);
      if (!added.changed) return;
      hang(added);
      save();
      draw();
      status();
      if (!wall.steered) wall.fit();
    });
    status();
    out = await run;
  } catch (e) {
    out = { ok: false, reason: `These documents could not be saved. ${e instanceof Error ? e.message : ""} Delete a board you no longer need, then try again.` };
  }
  reading = false;
  if (board.facts.length > before && !touched) { byTime(board, wall.height, wall.aspect); draw(); wall.fit(); }
  save();
  if (out.ok) await checkQuotes();
  working(null);
  draw();
  if (!wall.steered) wall.fit();
  return out;
}

// The page looks for a quote itself when it has the document. For files only the agent saw, a second run looks.
async function checkQuotes(): Promise<void> {
  const blind = board.facts.filter((f) => f.check === "unchecked" && f.doc && texts[f.doc] === undefined);
  if (!blind.length) return;
  const run = agent.recheck(board, blind, (row) => {
    const f = blind.find((g) => g.id === row["check"]);
    if (!f || typeof row["found"] !== "boolean") return;
    f.check = row["found"] ? "found" : "missing";
    if (typeof row["around"] === "string" && inPlace(row["around"], f.quote)) f.around = row["around"].slice(0, 500);
    save();
    draw();
  });
  working(`Checking ${count(blind.length, "quote")} against the files…`);
  await run;
}

function summary(): string {
  const wrong = board.facts.filter((f) => f.check === "missing").length, blind = board.facts.filter((f) => f.check === "unchecked" && f.doc).length, unread = board.docs.filter((d) => d.problem).length, office = board.docs.filter((d) => d.problem && isOffice(d.name)).length, open = openClashes(board).length;
  return [
    `Pinned ${count(board.facts.length, "fact")} from ${count(board.docs.length - unread, "document")}.`,
    open ? `${open === 1 ? "One pair disagrees" : `${open} pairs disagree`}: click a red label to compare them.` : "No two of them disagree.",
    wrong ? `${count(wrong, "quote")} could not be found word for word, so check ${wrong === 1 ? "it" : "them"} before you rely on ${wrong === 1 ? "it" : "them"}.` : "",
    blind ? `${count(blind, "quote")} could not be checked.` : "",
    office ? `Now drop ${office === 1 ? "the Word, Excel or PowerPoint file" : `the ${office} Word, Excel and PowerPoint files`} from that folder on the board: your agent can't open ${office === 1 ? "it" : "them"}, but this app can.` : "",
    unread > office ? `${count(unread - office, "file")} could not be read: see Documents.` : "",
    board.facts.length > 14 ? "Scroll to move over the wall, and pinch or press + to come closer." : "",
  ].filter(Boolean).join(" ");
}

$("ask").addEventListener("submit", (e) => {
  e.preventDefault();
  const box = $<HTMLInputElement>("question"), q = box.value.trim();
  if (q) void ask(q).then((asked) => { if (asked) box.value = ""; });
});
// Lobby's pages have no form submission: Enter and the button are heard here instead.
$("ask").querySelector("button")!.addEventListener("click", (e) => { e.preventDefault(); $("ask").dispatchEvent(new Event("submit", { cancelable: true })); });
$("question").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); $("ask").dispatchEvent(new Event("submit", { cancelable: true })); } });

async function ask(q: string): Promise<boolean> {
  if (agent.busy) { say("Your agent is still working. Wait for it, or press Stop."); return false; }
  if (!board.facts.length) { say("Add documents first, then ask about them."); return false; }
  if (!(await allowed())) { say(OFF); return false; }
  stopPlaying();
  step = null;
  lit = null;
  remember();
  let answer = "", named: unknown[] = [];
  const here = board, reader = new Reader(board, texts, board.facts.map((f) => f.id));
  const light = () => { const ids = reader.ids(named); lit = ids.length ? { q, facts: new Set(ids) } : null; };
  const run = agent.ask(board, texts, q, {
    row: (row) => {
      if (Array.isArray(row["facts"]) && !("fact" in row)) named = row["facts"];
      else if ("fact" in row) hang(reader.take(row));
      light();
      draw();
    },
    prose: (t) => { answer = t; say(t); },
  });
  say("");
  working("Looking for the answer…");
  draw();
  const out = await run;
  working(null);
  if (board !== here) return true;
  if (!out.ok) { undos.pop(); lit = null; say(outcome(out), !out.stopped); }
  else if (!answer) say("Your agent gave no answer. Try asking in another way.", true);
  else {
    board.questions = [{ q, a: answer, facts: reader.ids(named) }, ...board.questions.filter((o) => o.q !== q)].slice(0, 12);
    light();
    say(answer);
  }
  save();
  draw();
  return out.ok;
}

function outcome(o: Outcome): string {
  if (o.ok) return "";
  return o.reason === NO_FOLDER ? "Your agent was given no folder. In Lobby's settings, under Read a folder, pick the folder and switch it on." : o.reason;
}

// ---- adding documents ------------------------------------------------------------------------------------------------

type Picked = { name: string; text?: string; problem?: string };
let picked: Picked[] = [], into: "new" | "here" = "new";
const add = $<HTMLDialogElement>("add");

function openAdd(where: "new" | "here"): void {
  if (agent.busy) return say("Your agent is still working. Wait for it, or press Stop.");
  closePops();
  into = where;
  $("addTitle").textContent = where === "new" ? "Pin a new board" : `Add to “${board.title}”`;
  $("addSay").textContent = "";
  if (!add.open) $<HTMLDetailsElement>("folder").open = false;
  drawFiles();
  if (!add.open) add.showModal();
}
function drawFiles(): void {
  $("files").replaceChildren(...picked.map((p) => {
    const li = make("li", "", p.problem ? "bad" : ""), x = make("button", "×");
    x.type = "button";
    x.setAttribute("aria-label", `Leave out ${p.name}`);
    x.onclick = () => { picked = picked.filter((o) => o !== p); drawFiles(); };
    li.append(make("b", p.name), make("small", p.problem ?? (p.text === undefined ? "Reading…" : words(p.text))), x);
    return li;
  }));
  const pasted = $<HTMLTextAreaElement>("pasted").value.trim(), size = picked.reduce((n, p) => n + (p.text?.length ?? 0), 0) + pasted.length + (into === "here" ? textSize(texts) : 0);
  const over = size > MAX_TEXT;
  if (over) $("addSay").textContent = `That is more than your agent can read at once, by about ${Math.ceil(((size - MAX_TEXT) / size) * 100)}%. Leave out a document, or split them over two boards.`;
  else if ($("addSay").textContent?.startsWith("That is more")) $("addSay").textContent = "";
  const ready = picked.filter((p) => p.text).length + (pasted ? 1 : 0);
  $("addGo").textContent = ready ? `Pin the facts from ${count(ready, "document")}` : "Pin the facts";
  $<HTMLButtonElement>("addGo").disabled = over || picked.some((p) => p.text === undefined && !p.problem) || (!pasted && !picked.some((p) => p.text));
}
function words(t: string): string {
  const n = t.split(/\s+/).length;
  return n < 200 ? count(n, "word") : `About ${(Math.round(n / 100) * 100).toLocaleString()} words`;
}
async function take(files: readonly File[]): Promise<void> {
  const fresh = files.filter((f) => !picked.some((p) => p.name === f.name)).slice(0, 60).map((file) => ({ file, p: { name: file.name } as Picked }));
  picked.push(...fresh.map((f) => f.p));
  drawFiles();
  for (const { file, p } of fresh) {
    try { p.text = await readFile(file); }
    catch (e) { p.problem = e instanceof FileProblem ? e.message : "This file could not be read."; }
    drawFiles();
  }
  // What this page cannot read, an agent looking at the folder can.
  if (picked.some((p) => p.problem?.includes("Read the folder"))) $<HTMLDetailsElement>("folder").open = true;
}

/** Starts a board, or adds to this one, and leaves nothing behind when the agent pinned nothing. */
async function pin(folder: boolean): Promise<void> {
  if (!(await allowed())) { $("addSay").textContent = OFF; return; }
  const focus = $<HTMLInputElement>("focus").value.trim(), pasted = $<HTMLTextAreaElement>("pasted").value.trim();
  const files = folder ? [] : picked.flatMap((p) => (p.text ? [{ name: p.name, text: p.text }] : []));
  if (pasted && !folder) files.push({ name: "Pasted text", text: pasted });
  await flush();
  const was = { board: JSON.stringify(board), texts: { ...texts } }, fresh = into === "new";
  if (fresh) {
    agent.forget();
    board = emptyBoard("New board");
    texts = {};
    undos = [];
  } else remember();
  add.close();
  draw();
  say("");
  wall.fit(false);
  const before = board.facts.length, id = board.id;
  if (fresh) { await saveBoard(board); await setCurrent(id); }
  const out = await readInto(files, focus, folder);
  if (board.facts.length > before) {
    picked = [];
    $<HTMLTextAreaElement>("pasted").value = "";
    $<HTMLInputElement>("focus").value = "";
    if (fresh && board.title === "New board") board.title = files[0]?.name ?? "My documents";
    save();
    draw();
    return say(out.ok ? summary() : `${outcome(out)} ${count(board.facts.length - before, "fact")} pinned before that ${board.facts.length - before === 1 ? "is" : "are"} kept.`, !out.ok && !out.stopped);
  }
  // Nothing came of it: back to the board that was here, with the files still picked and the reason.
  clearTimeout(timer);
  timer = undefined;
  if (fresh) await deleteBoard(id); else undos.pop();
  board = JSON.parse(was.board) as Board;
  texts = was.texts;
  if (!blank()) await setCurrent(board.id);
  if (!fresh) { await saveBoard(board); await saveTexts(board.id, texts); }
  draw();
  wall.fit(false);
  say(blank() ? "" : rest());
  openAdd(into);
  $("addSay").textContent = out.ok ? "Your agent found no facts to pin in these. Say what you want to find out, then try again." : outcome(out);
  if (!out.ok && out.reason === NO_FOLDER) $<HTMLDetailsElement>("folder").open = true;
}

const pick = $<HTMLInputElement>("pick");
pick.accept = ACCEPT;
$("drop").onclick = () => pick.click();
pick.onchange = () => { const f = [...(pick.files ?? [])]; pick.value = ""; void take(f); };
$("pasted").addEventListener("input", drawFiles);
$("addGo").onclick = () => void pin(false);
$("readFolder").onclick = () => void pin(true);
$("openSettings").onclick = () => void window.lobby.openSettings();
$("addNo").onclick = () => { picked = []; add.close(); };
$("new").onclick = () => openAdd("new");
$("more").onclick = $("first").onclick = () => openAdd(blank() ? "new" : "here");
// Files can be dropped anywhere. They are added to the board on the wall, or start the first one.
document.addEventListener("dragover", (e) => { e.preventDefault(); if (e.dataTransfer?.types.includes("Files")) $(add.open ? "drop" : "wall").classList.add("over"); });
document.addEventListener("dragleave", (e) => { if (e.relatedTarget === null) unhover(); });
document.addEventListener("drop", (e) => {
  e.preventDefault();
  unhover();
  const files = [...(e.dataTransfer?.files ?? [])];
  if (!files.length || agent.busy || (!add.open && document.querySelector("dialog[open]"))) return;
  if (!add.open) openAdd(blank() ? "new" : "here");
  void take(files);
});
function unhover(): void { $("drop").classList.remove("over"); $("wall").classList.remove("over"); }

// ---- comparing two that disagree ---------------------------------------------------------------------------------------

const compare = $<HTMLDialogElement>("compare");
let clash = "";
const pinOf = (f: Fact) => { const n = board.docs.findIndex((d) => d.id === f.doc); return n < 0 ? "note" : String(n % PINS); };

/** The quote where it stands in its document, marked. */
function place(f: Fact): HTMLElement {
  const p = make("p", "", "place"), doc = f.doc ? texts[f.doc] : undefined;
  const at = doc !== undefined ? inPlace(doc, f.quote) : f.around ? inPlace(f.around, f.quote) : null;
  p.append(at?.before ?? "", make("mark", at?.quote ?? f.quote), at?.after ?? "");
  return p;
}
function openCompare(l: Link): void {
  const sides = [factOf(board, l.a), factOf(board, l.b)];
  if (!sides[0] || !sides[1]) return;
  clash = l.id;
  $("compareTitle").textContent = l.text;
  $("sides").replaceChildren(...(sides as Fact[]).map((f) => {
    const s = make("section", "", `side${l.trust && l.trust !== "both" && l.trust !== f.id ? " lost" : ""}`), go = make("button", l.trust === f.id ? "You trust this one" : "Trust this one", "c-btn primary");
    s.dataset["pin"] = pinOf(f);
    go.type = "button";
    go.disabled = l.trust === f.id;
    go.onclick = () => settle(l.id, f.id);
    s.append(make("b", sourceLine(board, f)), place(f));
    if (f.date) s.append(make("small", dayWords(f.date)));
    if (f.check !== "found") s.append(make("small", checkWords(f)));
    s.append(go);
    return s;
  }));
  $("both").hidden = l.trust === "both";
  $("reopen").hidden = !l.trust;
  $("compareNo").textContent = l.trust ? "Close" : "Leave it open";
  compare.showModal();
}
function settle(id: string, trust: string | undefined): void {
  const l = board.links.find((k) => k.id === id);
  if (!l) return;
  remember();
  if (trust === undefined) delete l.trust; else l.trust = trust;
  lit = null;
  save();
  compare.close();
  draw();
  const left = openClashes(board).length, next = left ? ` ${count(left, "disagreement")} left.` : " That was the last one.";
  const [won, gone] = trust === l.a ? [l.a, l.b] : [l.b, l.a];
  if (trust === undefined) say("Open again.");
  else if (trust === "both") say(`Settled: both can be true.${next}`);
  else say(`Settled: you trust “${factOf(board, won)!.quote}” over “${factOf(board, gone)!.quote}”.${next}`);
}
$("both").onclick = () => settle(clash, "both");
$("reopen").onclick = () => settle(clash, undefined);
$("compareNo").onclick = () => compare.close();
$("help").onclick = () => {
  const l = board.links.find((k) => k.id === clash);
  compare.close();
  if (l) void ask(`${l.text} Which side do the documents support, and what would settle it?`);
};
$("settle").onclick = () => { const l = openClashes(board)[0]; if (l) openCompare(l); };

// ---- one card ------------------------------------------------------------------------------------------------------------

const card = $<HTMLDialogElement>("card");
let shown = "";
const BLANK = "Write what you know or suspect";
function checkWords(f: Fact): string {
  if (!f.doc) return f.source ? "Pinned by an agent. Nobody checked it against the source." : "Your own note.";
  return { found: "Checked: these words are in the document.", missing: "These exact words were not found in the document. Read it yourself before you rely on this.", unchecked: "Not checked against the document yet." }[f.check];
}
function openCard(f: Fact): void {
  shown = f.id;
  const note = !f.doc && !f.source;
  $("cardTitle").textContent = note ? "Your note" : sourceLine(board, f);
  $("cardNote").hidden = !note;
  $<HTMLTextAreaElement>("cardNote").value = note ? f.quote : "";
  $("cardPlace").hidden = note;
  $("cardPlace").replaceChildren(...place(f).childNodes);
  $("cardCheck").textContent = note ? "" : checkWords(f);
  $("cardCheck").classList.toggle("wrong", f.check === "missing");
  $<HTMLInputElement>("cardDate").value = f.date ?? "";
  const tied = new Set(board.links.flatMap((l) => (l.a === f.id ? [l.b] : l.b === f.id ? [l.a] : [])));
  $("cardTo").replaceChildren(new Option("Choose another card", ""), ...board.facts.filter((o) => o.id !== f.id && !tied.has(o.id)).map((o) => new Option(`${o.quote.slice(0, 70)} (${docOf(board, o)?.name ?? o.source ?? "note"})`, o.id)));
  card.showModal();
}
card.addEventListener("close", () => {
  const f = factOf(board, shown), text = $<HTMLTextAreaElement>("cardNote").value.replace(/\s+/g, " ").trim(), date = realDay($<HTMLInputElement>("cardDate").value), to = $<HTMLSelectElement>("cardTo").value;
  if (!f) return;
  const note = !f.doc && !f.source;
  if ((note && text !== f.quote) || date !== f.date) {
    remember();
    if (note && text) f.quote = text;
    if (date) f.date = date; else delete f.date;
    save();
  }
  if (note && (!text || text === BLANK)) { removeFact(board, f.id); save(); return draw(); }
  draw();
  if (to) tie(f.id, to); else wall.focus(f.id);
});
$("cardOk").onclick = () => card.close();
$("cardOff").onclick = () => {
  remember();
  removeFact(board, shown);
  if (lit) lit.facts.delete(shown);
  save();
  card.close();
  draw();
  say("Taken off the board.");
};
$("note").onclick = () => {
  if (reading) return;
  remember();
  const f: Fact = { id: `f${board.next++}`, quote: BLANK, check: "unchecked", x: 0, y: 0 }, [x, y] = wall.centre();
  board.facts.push(f);
  Object.assign(f, freeSpot(board, wall.height, f.id, x, y));
  // (on a blank wall the note is saved once it says something, so a change of mind leaves no board behind)
  if (!blank()) save();
  draw();
  openCard(f);
  $<HTMLTextAreaElement>("cardNote").select();
};

// ---- one string ------------------------------------------------------------------------------------------------------------

const tieBox = $<HTMLDialogElement>("tie");
let tied = "";
function tie(a: string, b: string): void {
  const was = board.links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  if (was) return was.kind === "clash" ? openCompare(was) : openTie(was);
  remember();
  const l = connect(board, a, b, "link", "");
  if (!l) { undos.pop(); return; }
  save();
  draw();
  openTie(l);
}
function openTie(l: Link): void {
  tied = l.id;
  $("tied").replaceChildren(...[l.a, l.b].map((id) => {
    const f = factOf(board, id)!, p = make("p", f.quote);
    p.dataset["pin"] = pinOf(f);
    p.append(make("small", sourceLine(board, f)));
    return p;
  }));
  $<HTMLInputElement>("tieText").value = l.text;
  tieSay(l.doubt ?? "", !l.doubt);
  tieBox.showModal();
}
function tieSay(text: string, calm = true): void { $("tieSay").textContent = text; $("tieSay").classList.toggle("calm", calm); }
const theTie = () => board.links.find((l) => l.id === tied);
tieBox.addEventListener("close", () => {
  const l = theTie(), text = $<HTMLInputElement>("tieText").value.replace(/\s+/g, " ").trim();
  if (l && l.kind === "link" && l.text !== text) { l.text = text; save(); draw(); }
  if (testing) agent.stop();
});
$("tieOk").onclick = () => tieBox.close();
$("tieText").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) tieBox.close(); });
$("tieCut").onclick = () => { remember(); board.links = board.links.filter((l) => l.id !== tied); save(); tieBox.close(); draw(); say("String cut."); };
function toClash(l: Link, question: string): void {
  l.kind = "clash";
  l.text = question;
  delete l.doubt;
  save();
  tieBox.close();
  draw();
  openCompare(l);
}
$("tieClash").onclick = () => { const l = theTie(); if (l) { remember(); toClash(l, $<HTMLInputElement>("tieText").value.trim() || "Can both be true?"); } };
let testing = false;
$("tieTest").onclick = async () => {
  const l = theTie();
  if (!l) return;
  if (agent.busy) return tieSay("Your agent is still working on something else.", false);
  if (!(await allowed())) return tieSay(OFF, false);
  l.text = $<HTMLInputElement>("tieText").value.replace(/\s+/g, " ").trim();
  let verdict: Record<string, unknown> = {}, why = "";
  testing = true;
  $<HTMLButtonElement>("tieTest").disabled = true;
  tieSay("Reading the documents…");
  const out = await agent.test(board, texts, l, { row: (r) => { if ("holds" in r) verdict = r; }, prose: (t) => { why = t; if (tieBox.open) tieSay(t); } });
  testing = false;
  $<HTMLButtonElement>("tieTest").disabled = false;
  undoButton();
  if (!tieBox.open || theTie() !== l) return;
  if (!out.ok) return tieSay(outcome(out), false);
  if (verdict["holds"] === "clash") {
    remember();
    toClash(l, typeof verdict["ask"] === "string" && verdict["ask"].trim() ? verdict["ask"].trim().slice(0, 100) : "Can both be true?");
    return say(why || "These two disagree.");
  }
  if (verdict["holds"] === "no") l.doubt = why || "Your agent found nothing that connects these two.";
  else if (verdict["holds"] === "yes") {
    delete l.doubt;
    if (!$<HTMLInputElement>("tieText").value.trim() && typeof verdict["why"] === "string") $<HTMLInputElement>("tieText").value = verdict["why"].trim().slice(0, 60);
  }
  tieSay(why || "Your agent gave no clear answer. Try again.", verdict["holds"] === "yes");
  save();
  draw();
};

// ---- the menus -------------------------------------------------------------------------------------------------------------

function closePops(): void {
  for (const [p, b] of [["boardsPop", "boards"], ["docsPop", "docs"]] as const) { $(p).hidden = true; $(b).setAttribute("aria-expanded", "false"); }
}
function toggle(pop: string, button: string): boolean {
  const was = $(pop).hidden;
  closePops();
  $(pop).hidden = !was;
  $(button).setAttribute("aria-expanded", String(was));
  return was;
}
document.addEventListener("pointerdown", (e) => { if (!(e.target as Element).closest(".pop, #boards, #docs")) closePops(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closePops();
  if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey && !(e.target as Element).closest("input, textarea") && !document.querySelector("dialog[open]")) { e.preventDefault(); undo(); }
});

$("boards").onclick = async () => {
  if (!toggle("boardsPop", "boards")) return;
  await flush();
  $("boardSay").textContent = "";
  $("delete").textContent = "Delete this board";
  $<HTMLInputElement>("name").value = board.title;
  const all = await listBoards();
  $("boardList").replaceChildren(...all.map((b) => {
    const li = make("li"), go = make("button");
    go.type = "button";
    go.setAttribute("aria-current", String(b.id === board.id));
    go.append(make("span", b.title), make("small", `${count(b.facts, "fact")}${b.open ? `, ${b.open} to settle` : ""}`));
    go.onclick = async () => {
      if (agent.busy) { $("boardSay").textContent = "Your agent is still working on this board. Wait for it, or press Stop."; return; }
      closePops();
      stopPlaying();
      await open(b.id);
      say(rest());
    };
    li.append(go);
    return li;
  }));
};
$("name").addEventListener("input", (e) => { const t = (e.target as HTMLInputElement).value.trim(); if (t) { board.title = t; $("title").textContent = t; save(); } });
$("name").addEventListener("keydown", (e) => { if (e.key === "Enter") closePops(); });
$("copy").onclick = () => {
  const box = $<HTMLTextAreaElement>("clip");
  box.value = report(board);
  box.select();
  $("boardSay").textContent = document.execCommand("copy") ? "Copied. Paste it into a document, an email or a chat." : "It could not be copied.";
  $("copy").focus();
};
$("share").onclick = async () => {
  $("boardSay").textContent = (await window.lobby.permissions.request(["outside-tools"]))
    ? "New agent sessions can now read your boards and pin facts to them, when “Agents that can use Lobby's tools” is on in Lobby's settings."
    : "Not shared.";
};
$("delete").onclick = async () => {
  if (agent.busy) { $("boardSay").textContent = "Press Stop first."; return; }
  if ($("delete").textContent !== "Press again to delete it for good") { $("delete").textContent = "Press again to delete it for good"; return; }
  clearTimeout(timer);
  timer = undefined;
  await deleteBoard(board.id);
  closePops();
  const next = await currentId();
  if (!next) return noBoard();
  await open(next);
  say(rest());
};

$("docs").onclick = () => { if (toggle("docsPop", "docs")) drawDocs(); };
function drawDocs(): void {
  $("docList").replaceChildren(...board.docs.map((d, i) => {
    const li = make("li"), b = make("button"), mine = board.facts.filter((f) => f.doc === d.id).map((f) => f.id), key = `doc:${d.id}`;
    b.type = "button";
    b.dataset["pin"] = String(i % PINS);
    b.setAttribute("aria-pressed", String(lit?.q === key));
    b.append(make("i"), make("span", d.name), make("small", d.problem ?? (mine.length ? `${count(mine.length, "fact")}${d.date ? `, ${dayWords(d.date)}` : ""}` : "Nothing pinned from it")));
    b.onclick = () => { step = null; lit = lit?.q === key || !mine.length ? null : { q: key, facts: new Set(mine) }; draw(); drawDocs(); };
    li.append(b);
    return li;
  }));
}

$("wall").addEventListener("click", (e) => {
  if (wall.clicked(e)) return;
  if (e.target === $("wall") && lit) { lit = null; say(rest()); draw(); }
});
$("wall").querySelectorAll(".tools, .working, .nothing").forEach((t) => t.addEventListener("pointerdown", (e) => e.stopPropagation()));
$("byTime").onclick = () => tidy(byTime);
$("byDoc").onclick = () => tidy(byDocument);
function tidy(how: typeof byTime): void {
  if (reading) return;
  remember();
  how(board, wall.height, wall.aspect);
  save();
  draw();
  wall.fit();
}
$("fit").onclick = () => wall.fit();
$("in").onclick = () => wall.zoom(1.25);
$("out").onclick = () => wall.zoom(0.8);
$("undo").onclick = undo;
for (const d of document.querySelectorAll("dialog")) d.addEventListener("click", (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });

// ---- start -------------------------------------------------------------------------------------------------------------------

async function start(): Promise<void> {
  // The page Lobby loads unseen for a tool call only answers it.
  if ((await window.lobby.surface()) === "background") return;
  try {
    await clearSample();
    const id = await currentId();
    if (id) { await open(id); say(rest()); }
    else noBoard();
  } catch (e) {
    draw();
    wall.fit(false);
    say(e instanceof Error ? e.message : "Your boards could not be read.", true);
  }
  await document.fonts.ready;
  draw();
  if (!wall.steered) wall.fit(false);
}
void start();
