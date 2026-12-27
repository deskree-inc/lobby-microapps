// The page: what waits today, a round of questions, a set and its questions, and making a set from notes.
import { $, announce, button, h, many, passage, short } from "./dom";
import { Live } from "./live";
import { canRead, folder, listNotes, readNotes, type Listing, type Note } from "./notes";
import { isSample, sampleSet } from "./sample";
import {
  LEARNED, NEW_PER_DAY, ROUND, STEP_NAMES, addDays, changeSet, dayOf, graded, isDue, isNew, learned, makeSet, readDay, readSets, removeSet, saveAnswer, question, saveSet, shuffled, spread, waiting, weakest,
  type Card, type Day, type Doc, type Grade, type Question, type StudySet,
} from "./sets";
import { serveTools } from "./tools";
import { Checker, MAX_TEXT, Writer } from "./write";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools(() => void load().then(() => { if (view === "home") home(); }));

let sets: StudySet[] = [], day: Day | undefined, sample = sampleSet(dayOf(new Date())), sampleDay: Day | undefined;
let view: "home" | "round" | "end" | "set" | "live" = "home";
const writer = new Writer();

const today = () => dayOf(new Date());
/** Without a set of their own, the person sees the example. */
const shown = () => (sets.length ? sets : [sample]);
const waits = () => waiting(shown(), today(), sets.length ? day : sampleDay);
const setOf = (id: string) => (isSample(id) ? sample : sets.find((s) => s.id === id));
async function load(): Promise<void> { [sets, day] = await Promise.all([readSets(), readDay()]); }

function put(name: typeof view, ...kids: Node[]): void {
  if (view === "home" && name !== "home") news = "";
  view = name;
  if (name !== "live") live.hide();
  $("view").className = name;
  $("view").replaceChildren(...kids);
}
const swipe = (s: StudySet, tag: "span" | "h1" = "span") => h(tag, { className: "swipe", "data-color": s.color }, s.name);
const names = (list: string[]) => (list.length < 2 ? (list[0] ?? "") : list.length === 2 ? `${list[0]} and ${list[1]}` : `${list[0]} and ${list.length - 1} more sets`);

// ---- home ------------------------------------------------------------------------------------------------------------

/** How a run of the agent ended while the person was elsewhere. Shown here until they go on to something else. */
let news = "";
function home(problem = ""): void {
  const list = waits(), n = list.length, own = sets.length > 0, all = shown().flatMap((s) => s.qs);
  const next = all.filter((q) => q.due && q.due > today()).map((q) => q.due!).sort()[0];
  const title = !own ? "Get quizzed on your own notes" : n ? `${many(n, "question")} today` : all.length ? "Done for today" : "No questions yet";
  const sub = !own ? "Pick your notes and your agent writes the questions. The ones you miss come back on later days, until you know them."
    : n ? `From ${names([...new Set(list.map((c) => setOf(c.set)?.name ?? ""))])}.` : next ? `The next ones come back ${when(next)}.` : "Add notes to a set to get some.";
  put("home", h("section", { className: "hero" }, h("h1", {}, title), h("p", {}, sub),
    h("div", { className: "acts" },
      own ? n > 0 && button("Start", () => begin(list), "btn main") : button("Choose your notes", () => void ask(), "btn main"),
      own ? button("New set", () => void ask(), n ? "btn" : "btn main") : button("Try the example", example),
      window.lobby.shared && button("Live quiz", openLive)),
    problem ? h("p", { className: "problem", role: "alert" }, problem) : null,
    news ? h("p", { className: "note", role: "status" }, news) : null),
  h("ul", { className: "sets" }, ...shown().map((s) => {
    const due = list.filter((c) => c.set === s.id).length;
    return h("li", {}, h("button", { type: "button", onclick: () => openSet(s.id) }, swipe(s), h("small", {}, `${due ? `${due} today` : "None today"}, ${learned(s)} of ${s.qs.length} learned`)));
  })), shelf(shown()));
}
/** The example starts over once its questions for today are done. */
function example(): void {
  if (!waits().length) { sample = sampleSet(today()); sampleDay = undefined; }
  begin(waits());
}
function when(d: string): string {
  const t = today();
  if (d <= t) return "today";
  if (d === addDays(t, 1)) return "tomorrow";
  const n = Math.round((Date.parse(d) - Date.parse(t)) / 86400000);
  return n < 14 ? `in ${n} days` : `in ${Math.round(n / 7)} weeks`;
}

/** Every question as a stroke of its set's marker, standing on the gap it has earned. */
function shelf(of: StudySet[]): HTMLElement {
  const columns = [[], ...STEP_NAMES.map(() => [])] as { color: number }[][];
  for (const s of of) for (const q of s.qs) columns[q.step === null ? 0 : q.step + 1]!.push({ color: s.color });
  const most = Math.max(...columns.map((c) => c.length)), size = most > 60 ? 2 : most > 28 ? 4 : most > 14 ? 7 : most > 8 ? 12 : 20;
  return h("figure", { className: "shelf" }, h("figcaption", {}, "How long each question waits before it comes back"),
    h("ol", {}, ...columns.map((c, i) => h("li", { "aria-label": `${i ? STEP_NAMES[i - 1] : "New"}: ${many(c.length, "question")}` },
      h("div", { className: "pile", "aria-hidden": "true", "--size": `${size}px` }, ...c.slice(0, 160).map((x) => h("i", { "data-color": x.color }))),
      h("b", { "aria-hidden": "true" }, String(c.length)), h("span", { "aria-hidden": "true" }, i ? STEP_NAMES[i - 1]! : "New")))));
}

// ---- a round ---------------------------------------------------------------------------------------------------------

type Turn = Card & { again: boolean; options: string[] };
let round: { turns: Turn[]; at: number; right: number; asked: number; further: number; missed: Card[]; one?: string } | undefined;
let picked: { i: number; how: Grade; before: number | null; after: Question } | undefined;

function begin(list: Card[], one?: string): void {
  if (!list.length) return;
  // Mixed, so one set does not give the next answer away.
  round = { turns: shuffled(list.slice(0, ROUND)).map((c) => ({ ...c, again: false, options: shuffled([c.q.right, ...c.q.wrong]) })), at: 0, right: 0, asked: 0, further: 0, missed: [], ...(one ? { one } : {}) };
  picked = undefined;
  drawTurn();
}
const turn = () => round?.turns[round.at];

async function record(t: Card, how: Grade, correction = false): Promise<void> {
  const date = today();
  if (isSample(t.set)) {
    if (isNew(t.q) && !correction) sampleDay = { date, fresh: (sampleDay?.date === date ? sampleDay.fresh : 0) + 1 };
    sample = { ...sample, qs: sample.qs.map((q) => (q.id === t.q.id ? graded(t.q, how, date) : q)) };
    return;
  }
  const next = await saveAnswer(t.set, t.q, how, date, correction);
  if (next) sets = sets.map((s) => (s.id === next.id ? next : s));
  day = await readDay();
}
let saving: Promise<void> = Promise.resolve();

function answer(i: number): void {
  const t = turn();
  if (!round || !t || picked || i >= t.options.length) return;
  const ok = t.options[i] === t.q.right;
  picked = { i, how: ok ? "right" : "wrong", before: t.q.step, after: t.again ? t.q : graded(t.q, ok ? "right" : "wrong", today()) };
  if (!t.again) {
    round.asked++;
    if (ok) round.right++; else round.missed.push(t);
    if (ok && moves(t.q)) round.further++;
    keepAnswer(t, ok ? "right" : "wrong");
  }
  // A miss is asked again before the round ends; that second try changes nothing about when it comes back.
  if (!ok) round.turns.push({ ...t, again: true, options: shuffled(t.options) });
  announce(ok ? "Right." : `The answer is ${t.q.right}`);
  drawTurn();
}
/** Saves an answer the moment it is given, so closing the page loses none. "I guessed" then saves it again. */
function keepAnswer(t: Card, how: Grade, correction = false): void {
  saving = saving.then(() => record(t, how, correction)).catch((e: unknown) => { saveProblem = e instanceof Error ? e.message : "Your answer could not be saved."; });
}
let saveProblem = "";
function guessed(): void {
  const t = turn();
  if (!t || !picked || picked.how !== "right" || t.again || !moves(t.q)) return;
  round!.further--;
  picked = { ...picked, how: "guess", after: graded(t.q, "guess", today()) };
  keepAnswer(t, "guess", true);
  drawTurn();
}
/** Whether an answer today can change when it comes back: it is new or due. */
const moves = (q: Question) => isNew(q) || isDue(q, today());
function onward(): void {
  if (!round || !picked) return;
  picked = undefined;
  round.at++;
  if (turn()) drawTurn(); else void saving.then(ended);
}
function leaveRound(): void {
  const one = round?.one;
  round = undefined;
  picked = undefined;
  void saving.then(() => (one && setOf(one) ? openSet(one) : home(saveProblem)));
}

function drawTurn(): void {
  const t = turn(), s = t && setOf(t.set);
  if (!round || !t || !s) return home();
  const p = picked, ok = p && p.how !== "wrong";
  const back = !p ? "" : t.again ? "" : !ok ? "It comes back tomorrow." : p.how === "guess" ? "Then it comes back tomorrow." : moves(t.q) ? `It comes back ${when(p.after.due!)}.` : `It still comes back ${when(t.q.due!)}.`;
  put("round", h("header", { className: "bar" }, button("Stop", leaveRound, "btn quiet"),
    h("ol", { className: "steps", "aria-label": `Question ${round.at + 1} of ${round.turns.length}` }, ...round.turns.map((_, i) => h("li", { className: i < round!.at ? "done" : i === round!.at ? "now" : "" }))), swipe(s)),
  h("section", { className: "asking" }, h("div", { className: "stage" },
    t.again && !p ? h("p", { className: "small" }, "You missed this one a moment ago.") : null,
    h("h1", { className: "q", tabIndex: -1 }, t.q.q),
    h("div", { className: "opts" }, ...t.options.map((o, i) => h("button", { type: "button", className: `opt ${!p ? "" : o === t.q.right ? "right" : p.i === i ? "wrong" : "off"}`, disabled: !!p, onclick: () => answer(i) }, h("kbd", {}, "ABCD"[i]!), h("span", {}, o)))),
    p ? h("div", { className: "after" },
      h("p", { className: "verdict" }, h("b", {}, ok ? (p.how === "guess" ? "A lucky one." : "Right.") : "Not this one."), " ", t.q.why),
      t.q.quote ? passage(t.q.around, t.q.quote, t.q.from) : t.q.from ? h("p", { className: "small" }, `From ${short(t.q.from)}${t.q.by === "agent" ? ", added by an agent" : ""}`) : null,
      h("div", { className: "acts" }, button("Next", onward, "btn main", { id: "next" }), p.how === "right" && !t.again && moves(t.q) ? button("I guessed", guessed, "btn quiet") : null, h("span", { className: "small" }, back))) : null)),
  path(p ? (p.after.step) : t.q.step, s.color));
  // The marker walks to its new place once it stands at the old one.
  if (p && p.before !== p.after.step) {
    const m = $("view").querySelector<HTMLElement>(".path i")!, to = m.style.getPropertyValue("--at");
    m.style.setProperty("--at", String(p.before === null ? 0 : p.before + 1));
    void m.offsetWidth;
    m.style.setProperty("--at", to);
  }
  if (p) $("next").focus({ preventScroll: false }); else $("view").querySelector<HTMLElement>(".q")?.focus();
}
/** The gaps a question climbs, with this one's place on them. */
function path(step: number | null, color: number): HTMLElement {
  const at = step === null ? 0 : step + 1;
  return h("footer", { className: "path", "aria-hidden": "true" }, h("ol", {}, ...["New", ...STEP_NAMES].map((n, i) => h("li", { className: i === at ? "here" : "" }, n))), h("i", { "data-color": color, "--at": at }));
}

function ended(): void {
  if (!round) return home();
  const { right, asked, further, missed, one } = round, more = one ? [] : waits();
  round = undefined;
  put("end", h("section", { className: "middle" }, h("h1", {}, `${right} of ${asked} right`),
    h("p", {}, missed.length ? `The ${missed.length === 1 ? "one" : missed.length} you missed ${missed.length === 1 ? "comes" : "come"} back tomorrow.` : further === asked ? "Each one waits longer now before it comes back." : further ? `${further} of them ${further === 1 ? "waits" : "wait"} longer now before coming back.` : "None of them waits longer now: the ones you guessed come back tomorrow, and any you practised early keep their day."),
    h("div", { className: "acts" }, more.length ? button(`Go on, ${more.length} left today`, () => begin(more), "btn main") : null, button("Done", () => (one && setOf(one) ? openSet(one) : home()), more.length ? "btn" : "btn main"),
      !sets.length && button("Choose your notes", () => { home(); void ask(); })),
    saveProblem ? h("p", { className: "problem", role: "alert" }, saveProblem) : null,
    missed.length ? h("ul", { className: "missed" }, ...missed.map((c) => h("li", {}, h("p", {}, c.q.q), h("b", {}, c.q.right), c.q.quote ? h("div", {}, h("q", {}, c.q.quote)) : null))) : null));
  saveProblem = "";
  $("view").querySelector<HTMLElement>(".main")?.focus();
}

// ---- one set ---------------------------------------------------------------------------------------------------------

let writing: { set: string; found: number; checker: Checker } | undefined;
/** What to say on a set's page. One the person has not seen yet waits until they open that set. */
let note = { set: "", text: "", seen: true };
const say = (set: string, text: string) => { note = { set, text, seen: false }; };
let changed: { set: string; paths: string[] } | undefined;

function openSet(id: string): void {
  if (note.seen) note.text = "";
  drawSet(id);
  const s = setOf(id);
  if (s?.files.length && canRead()) void whatChanged(s);
}
// A quiet look at whether the notes were edited since the questions were written.
async function whatChanged(s: StudySet): Promise<void> {
  try {
    if (!(await folder()).ready) return;
    const now = new Map((await listNotes()).notes.map((n) => [n.path, n.modified]));
    const paths = s.files.filter((f) => (now.get(f.path) ?? 0) > f.modified).map((f) => f.path);
    changed = paths.length ? { set: s.id, paths } : undefined;
    if (paths.length && view === "set" && current === s.id && !writing) drawSet(s.id);
  } catch { /* the folder is gone or switched off: the set still works */ }
}
let current = "";
function drawSet(id: string): void {
  const s = setOf(id);
  if (!s) return home();
  current = id;
  const said = note.set === id ? note.text : "", practice = weakest(s);
  if (said) note.seen = true;
  const due = waiting([s], today(), isSample(id) ? sampleDay : day), busy = writing?.set === id, by = spread(s.qs), stale = changed?.set === id ? changed.paths : [];
  put("set", h("header", { className: "bar" }, button("All sets", () => home(), "btn quiet"), h("span", {}),
    !s.sample && !busy && button("Rename", () => rename(s), "btn quiet"), !s.sample && !busy && button("Delete", () => erase(s), "btn quiet")),
  h("section", { className: "sheet" }, swipe(s, "h1"),
    h("p", {}, busy ? "" : `${many(s.qs.length, "question")}, ${by[0]} not started, ${learned(s)} learned.`),
    busy ? h("div", { className: "writing" }, h("p", {}, h("b", { id: "found" }, foundText())), button("Stop", () => writer.stop())) :
    h("div", { className: "acts" }, s.qs.length ? due.length ? button(`Start, ${due.length} today`, () => begin(due, id), "btn main") : practice.length ? button("Practise anyway", () => begin(practice, id), "btn main") : null : null,
      s.sample ? button("Choose your notes", () => void ask()) : button("More questions", () => void ask(s), s.qs.length ? "btn" : "btn main")),
    !busy && s.qs.length && !due.length ? h("p", { className: "small" }, `${by[0] ? `You've started today's ${NEW_PER_DAY} new questions, so the rest here can wait until tomorrow.` : "Nothing is due."}${practice.length ? " Practising early doesn't move a question further, but a miss brings it back tomorrow." : ""}`) : null,
    said ? h("p", { className: "note", role: "status" }, said) : null,
    stale.length ? h("p", { className: "note" }, `You edited ${names(stale.map(short))} after these questions were written. More questions covers what is new.`) : null,
    s.doubts.length ? h("div", { className: "doubts" }, h("h2", {}, "Check these in your notes"), h("p", { className: "small" }, "Your agent thinks they may be wrong, so it asked nothing about them. It can be mistaken too."),
      h("ul", {}, ...s.doubts.map((d) => h("li", {}, h("div", {}, h("div", {}, h("q", {}, d.quote)), h("p", {}, d.why), h("small", {}, short(d.from))), button("Remove", () => void edit(id, (x) => ({ ...x, doubts: x.doubts.filter((y) => y.quote !== d.quote) })), "btn quiet"))))) : null,
    h("ul", { className: "questions", id: "questions" }, ...s.qs.map((q) => row(s, q)))));
}
function row(s: StudySet, q: Question): HTMLElement {
  const state = q.step === null ? "New" : isDue(q, today()) ? "Today" : `Back ${when(q.due!)}`;
  return h("li", {}, h("div", {}, h("p", {}, q.q), h("b", {}, q.right), h("small", {}, [state, q.misses ? `missed ${many(q.misses, "time")}` : "", q.step !== null && q.step >= LEARNED ? "learned" : "", q.by === "agent" ? "added by an agent" : q.by === "quiz" ? "from a live quiz" : "", q.from && short(q.from)].filter(Boolean).join(" · "))),
    !s.sample && writing?.set !== s.id ? button("Remove", () => void edit(s.id, (x) => ({ ...x, qs: x.qs.filter((y) => y.id !== q.id) })), "btn quiet", { "aria-label": `Remove: ${q.q}` }) : null);
}
async function edit(id: string, change: (s: StudySet) => StudySet): Promise<void> {
  try {
    const next = await changeSet(id, change);
    if (next) sets = sets.map((s) => (s.id === id ? next : s));
    say(id, "");
  } catch (e) { say(id, e instanceof Error ? e.message : "That could not be saved."); }
  drawSet(id);
}

// ---- dialogs ---------------------------------------------------------------------------------------------------------

const dialog = $<HTMLDialogElement>("dialog");
/** Goes up with each dialog, so work a dialog started can tell the person has left it. */
let opened = 0;
function open(...kids: Node[]): void { opened++; dialog.replaceChildren(...kids); if (!dialog.open) dialog.showModal(); }
const shut = () => dialog.close();
const foot = (...kids: (Node | null)[]) => h("div", { className: "foot" }, button("Cancel", shut), ...kids);

function rename(s: StudySet): void {
  const field = h("input", { type: "text", id: "name", maxLength: 80, value: s.name, autocomplete: "off" });
  const save = () => { const name = field.value.replace(/\s+/g, " ").trim(); if (name) { shut(); void edit(s.id, (x) => ({ ...x, name })); } };
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });
  open(h("h2", { id: "dialogTitle" }, "Rename the set"), h("label", { for: "name" }, "Name"), field, foot(button("Rename", save, "btn main")));
  field.select();
}
function erase(s: StudySet): void {
  open(h("h2", { id: "dialogTitle" }, `Delete ${s.name}?`), h("p", {}, `Its ${many(s.qs.length, "question")} and when each comes back are deleted. Your notes stay as they are.`),
    foot(button("Delete", () => { shut(); void removeSet(s.id).then(load).then(() => home(), () => home("The set could not be deleted.")); }, "btn main")));
}

/** Asks what to write questions from: files of the notes folder, or pasted text. For a new set, or for more in one. */
async function ask(to?: StudySet): Promise<void> {
  if (writer.busy) { home("Your agent is still writing questions. Wait for it, or stop it on its set's page."); return; }
  const chosen = new Set<string>(), usable = canRead();
  let listing: Listing | undefined, count = 10, named = "";
  const paste = h("textarea", { id: "paste", rows: 2, maxLength: MAX_TEXT, placeholder: "Paste a page of notes" });
  const name = h("input", { type: "text", id: "name", maxLength: 80, autocomplete: "off", placeholder: "My notes" });
  const files = h("div", { className: "files" }), say = h("p", { className: "problem", role: "alert" }), go = button("Write questions", () => void start(), "btn main");
  name.addEventListener("input", () => { named = name.value; });
  const counts = h("div", { className: "chips" }), drawCounts = () => counts.replaceChildren(...[10, 20, 30].map((n) => button(String(n), () => { count = n; drawCounts(); }, "chip", { "aria-pressed": n === count })));

  const group = (p: string) => (p.includes("/") ? p.slice(0, p.indexOf("/")) : "");
  const suggest = () => {
    if (named) return;
    const list = [...chosen], groups = new Set(list.map(group));
    name.value = !list.length ? "" : list.length === 1 ? short(list[0]!).replace(/\.[^.]+$/, "") : groups.size === 1 && !groups.has("") ? [...groups][0]! : (listing?.name ?? "");
  };
  function drawFiles(): void {
    const keep = files.querySelector(".list")?.scrollTop ?? 0;
    if (!usable) { files.replaceChildren(h("p", { className: "small" }, "This Lobby is too old to let an app read a folder. Update Lobby, or paste your notes below.")); return; }
    if (!listing) { files.replaceChildren(button("Choose your notes folder", () => void pick(), "btn"), h("p", { className: "small" }, "It is only read, never changed. PDF, Word, PowerPoint, Markdown and text files work.")); return; }
    const groups = new Map<string, Note[]>();
    for (const n of listing.notes) { const g = groups.get(group(n.path)); if (g) g.push(n); else groups.set(group(n.path), [n]); }
    const box = (label: string, on: boolean, some: boolean, className: string, set: (v: boolean) => void, key = label) => {
      const i = h("input", { type: "checkbox", checked: on, onchange: () => { set(i.checked); suggest(); drawFiles(); files.querySelector<HTMLElement>(`[data-at="${CSS.escape(key)}"]`)?.focus(); }, "data-at": key });
      i.indeterminate = some && !on;
      return h("label", { className }, i, h("span", {}, label));
    };
    const stale = new Set(to && changed?.set === to.id ? changed.paths : []);
    files.replaceChildren(h("div", { className: "in" }, h("span", {}, `In ${listing.name}`), button("Change folder", () => void pick(), "btn quiet")),
      listing.notes.length ? h("div", { className: "list" }, ...[...groups].flatMap(([g, list]) => [
        g ? box(g, list.every((n) => chosen.has(n.path)), list.some((n) => chosen.has(n.path)), "group", (v) => list.forEach((n) => (v ? chosen.add(n.path) : chosen.delete(n.path))), `${g}/`) : null,
        ...list.map((n) => box(g ? n.path.slice(g.length + 1) + (stale.has(n.path) ? " (edited)" : "") : n.path + (stale.has(n.path) ? " (edited)" : ""), chosen.has(n.path), false, g ? "file inner" : "file", (v) => (v ? chosen.add(n.path) : chosen.delete(n.path)), n.path)),
      ]).filter((x) => x !== null)) : h("p", {}, "There are no notes in this folder that can be read."),
      h("p", { className: "small" }, [listing.more ? "Only the first 500 files are shown." : "", listing.pictures ? `${many(listing.pictures, "picture")} left out: photos and scans can't be read yet.` : ""].filter(Boolean).join(" ")));
    const box2 = files.querySelector(".list");
    if (box2) box2.scrollTop = keep;
  }
  async function list(): Promise<void> {
    try {
      listing = await listNotes();
      if (to) for (const f of to.files) if (listing.notes.some((n) => n.path === f.path)) chosen.add(f.path);
    } catch (e) { say.textContent = e instanceof Error ? e.message : "The folder could not be read."; }
    suggest();
    drawFiles();
  }
  async function pick(): Promise<void> {
    say.textContent = "";
    const r = await window.lobby.folders.pick(0);
    if (r.ok) { chosen.clear(); await list(); } else if (r.reason !== "No folder was picked.") say.textContent = r.reason;
  }
  async function start(): Promise<void> {
    say.textContent = "";
    if (!chosen.size && !paste.value.trim()) { say.textContent = usable ? "Tick a file, or paste some notes." : "Paste some notes first."; return; }
    // Cancelled while Lobby asks or the notes are read: nothing is sent.
    const mine = opened, left = () => opened !== mine || !dialog.open;
    const ready = (problem = "") => { go.disabled = false; go.textContent = "Write questions"; say.textContent = problem; };
    go.disabled = true;
    // Asked on this click, since Lobby shows its own question only right after one.
    if (!(await window.lobby.permissions.request(["agent-read"]).catch(() => true))) return ready("Your agent writes the questions, so it has to be allowed first. You can allow it under Read files with your agent.");
    if (left()) return;
    go.textContent = "Reading your notes";
    const picked = (listing?.notes ?? []).filter((n) => chosen.has(n.path)), { docs, problems } = await readNotes(picked);
    if (left()) return;
    if (paste.value.trim()) docs.push({ name: "Pasted notes", text: paste.value.trim() });
    const size = docs.reduce((n, d) => n + d.text.length, 0);
    if (!docs.length) return ready(problems.join(" "));
    if (size > MAX_TEXT) return ready(`That is too much for one go. Leave out about ${Math.ceil((1 - MAX_TEXT / size) * 100)}% of it and add the rest afterwards.`);
    shut();
    const read = new Set(docs.map((d) => d.name));
    await write(to, name.value, docs, count, picked.filter((n) => read.has(n.path)).map(({ path, modified }) => ({ path, modified })), problems);
  }
  drawCounts();
  drawFiles();
  open(h("h2", { id: "dialogTitle" }, to ? `More questions for ${to.name}` : "What should the questions be about?"), files,
    h("label", { for: "paste" }, "Or paste some notes"), paste,
    ...(to ? [] : [h("label", { for: "name" }, "Name of the set"), name]),
    h("p", { className: "label" }, "How many questions"), counts,
    h("p", { className: "small" }, "The notes go to your own agent, which uses some of your plan. Every question has to rest on a line found in them, or it is thrown away. Lobby lets your agent read the whole folder you picked, not only the files you tick."), say, foot(go));
  if (usable && (await folder().catch(() => ({ ready: false }))).ready) await list();
}

const foundText = () => (writing?.found ? `${many(writing.found, "question")} so far` : "Your agent is reading your notes");

/** Writes questions into a set, each kept as soon as its line is found in the notes. */
async function write(to: StudySet | undefined, name: string, docs: Doc[], count: number, files: StudySet["files"], problems: string[]): Promise<void> {
  const s = to ?? makeSet(name, sets);
  const checker = new Checker(docs, s.qs);
  const run = { set: s.id, found: 0, checker };
  writing = run;
  say(s.id, "");
  try {
    if (!to) { await saveSet(s); sets = [s, ...sets]; }
  } catch (e) { writing = undefined; return home(e instanceof Error ? e.message : "The set could not be saved."); }
  drawSet(s.id);
  let kept: Promise<unknown> = Promise.resolve(), full = "";
  const out = await writer.write(docs, s.qs, count, (o) => {
    const got = checker.take(o);
    if (!got) return;
    kept = kept.then(async () => {
      const next = await changeSet(s.id, (x) => ("q" in got ? { ...x, qs: [...x.qs, got.q] } : { ...x, doubts: [...x.doubts.filter((d) => d.quote !== got.doubt.quote), got.doubt].slice(-12) }));
      if (!next) return;
      sets = sets.map((x) => (x.id === s.id ? next : x));
      if ("q" in got) run.found++;
      if (view === "set" && current === s.id) { $("found").textContent = foundText(); if ("q" in got) $("questions").append(row(next, got.q)); }
    }).catch((e: unknown) => { full = e instanceof Error ? e.message : "The questions could not be saved."; writer.stop(); });
  });
  await kept;
  const found = run.found, lost = writer.lost;
  writing = undefined;
  changed = undefined;
  if (found && (out.ok || files.length)) {
    const paths = new Set(files.map((f) => f.path));
    const next = await changeSet(s.id, (x) => ({ ...x, files: [...x.files.filter((f) => !paths.has(f.path)), ...files] })).catch(() => undefined);
    if (next) sets = sets.map((x) => (x.id === s.id ? next : x));
  }
  const why = full || (!out.ok && !out.stopped ? out.reason : "");
  // A new set that got nothing is not worth keeping.
  if (!found && !to) {
    await removeSet(s.id).catch(() => undefined);
    sets = sets.filter((x) => x.id !== s.id);
    const text = why || (!out.ok ? "" : checker.unproven ? "Your agent wrote questions, but none rested on a line in your notes. Try again." : lost ? "Your agent's questions could not be read. Try again." : "Your agent found nothing to ask in those notes. Try a file with more in it.");
    if (view === "set" && current === s.id) home(text);
    else { news = text && `${s.name}: ${text}`; if (view === "home") home(); }
    return;
  }
  say(s.id, [why, found ? `${many(found, "new question")}.` : "No new questions.", checker.unproven ? `${many(checker.unproven, "more was", "more were")} thrown away because the line behind ${checker.unproven === 1 ? "it" : "them"} is not in your notes.` : "",
    lost ? `${lost} more could not be read.` : "", ...problems].filter(Boolean).join(" "));
  if (view === "set" && current === s.id) drawSet(s.id); else { news = `${s.name}: ${note.text}`; if (view === "home") home(); }
}

// ---- the live quiz ---------------------------------------------------------------------------------------------------

const live = new Live({
  sets: () => shown().filter((s) => s.qs.length),
  missed: (set, id) => { const s = setOf(set), q = s?.qs.find((x) => x.id === id); if (q) saving = saving.then(() => record({ set, q }, "wrong")).catch(() => undefined); },
  keep: async (title, qs) => {
    try {
      // Someone else's page sent these, so they pass the same check as any question.
      const kept = qs.map((m) => question({ q: m.q, right: m.options[m.answer], wrong: m.options.filter((_, i) => i !== m.answer), why: m.why, quote: String(m.quote), from: m.from, by: "quiz" })).filter((q) => q !== undefined);
      if (!kept.length) return false;
      const s = makeSet(`From a live quiz: ${title}`, sets, { qs: kept });
      await saveSet(s);
      await load();
      return true;
    } catch { return false; }
  },
  joined: () => { if (view !== "round" && !dialog.open) openLive(); },
  leave: () => void saving.then(load).then(() => home(), () => home()),
});
function openLive(): void { view = "live"; live.show(); }

document.addEventListener("keydown", (e) => {
  if (dialog.open || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (view === "live") return live.key(e);
  if (view !== "round") return;
  const letter = e.key.length === 1 ? "ABCD".indexOf(e.key.toUpperCase()) : -1, n = Number(e.key) - 1;
  if (!picked && letter >= 0) answer(letter); else if (!picked && n >= 0 && n < 4) answer(n);
  else if (e.key === "Escape") leaveRound();
  else if (picked && (e.key === "ArrowRight" || (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)))) onward();
});
// A new day, or a change made by an agent or the widget, while the page was behind.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && view === "home" && !dialog.open) void load().then(() => { if (view === "home") home(); }).catch(() => undefined);
});

void (async () => {
  let problem = "";
  try { await load(); } catch (e) { problem = e instanceof Error ? e.message : "Your sets could not be read."; }
  if (view === "home") home(problem);
  if (await live.start()) openLive();
})();
