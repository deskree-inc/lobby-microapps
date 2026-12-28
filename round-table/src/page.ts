// The page: one decision, the people who judge it, and the facts that move them. Every piece of text goes on the page
// as text, never as markup.
import { Advisers } from "./advisers";
import { face, Face } from "./face";
import { stage } from "./stage";
import { clearExample, clearOffer, Offer, readCurrent, readOffer, readTable, readTables, removeTable, saveCurrent, saveTable, trimTables } from "./store";
import {
  addFact, Choice, CHOICES, count, Fact, FACES, fiveRoles, lastWords, lean, MAX_FACT, missing, newTable, nextToCheck, onTable, putOn, reach, Role, ROLES,
  Seat, stands, Table, tidy, verdict, writeUp,
} from "./table";
import { serveTools } from "./tools";

let table: Table | undefined;
let offer: Offer | undefined;
// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools({
  table: () => table,
  changed: (what) => {
    if (what.offer) offer = what.offer;
    if (what.table && what.table.id === table?.id) fresh = what.table.facts.at(-1)?.id ?? null;
    offered();
    render();
  },
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const button = (cls: string, text: string, click: () => void) => {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", click);
  return b;
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const bub = $(".bub"), tail = $(".tail"), slot = $(".bub-slot"), sayField = $<HTMLInputElement>("#say"), sayGo = $<HTMLButtonElement>(".say-go");
const factField = $<HTMLInputElement>("#fact"), factGo = $<HTMLButtonElement>(".fact-go"), cards = $(".cards"), status = $(".status"), act = $<HTMLButtonElement>(".status-act");
const listBox = $(".list"), listButton = $(".open-list"), decide = $<HTMLDialogElement>(".decide");

/** The adviser whose words are in the bubble, those with something new to say, and whether the reasons are open. */
let selected = "s0";
let unread = new Set<string>();
let whyOpen = false;
/** The card that just arrived, which drops in once. */
let fresh: string | null = null;
/** Facts put on the table whose advisers have not all been asked yet, in order. */
const queue: { table: Table; fact: Fact }[] = [];
/** Tables read so far: a task still running on one keeps writing to the same object the page shows. */
const loaded = new Map<string, Table>();
/** Something that went wrong with saving, or a note for the person. */
let note: { text: string; bad: boolean } | null = null;

// --- Saving ---

const dirty = new Map<string, Table>();
let saver = 0;
function save(t: Table): void {
  dirty.set(t.id, t);
  if (!saver) saver = window.setTimeout(flush, 300);
}
function flush(): void {
  clearTimeout(saver);
  saver = 0;
  const all = [...dirty.values()];
  dirty.clear();
  for (const t of all) saveTable(t).catch((e) => { note = { text: message(e), bad: true }; render(); });
}
addEventListener("pagehide", flush);

const advisers = new Advisers((t) => {
  save(t);
  render();
});

// --- The table ---

const seatOf = (t: Table, id: string) => t.seats.find((s) => s.id === id);
const scene = stage($(".floor"), {
  pick: (id) => { select(id); },
  drop: (id, target) => { const s = table && seatOf(table, id); if (s) void askReach(s, target); },
});

function select(id: string): void {
  if (selected !== id) whyOpen = false;
  selected = id;
  unread.delete(id);
  render();
}

function placeBubble(): void {
  const x = scene.x(selected), w = bub.offsetWidth, W = slot.clientWidth, left = Math.max(0, Math.min(W - w, x - w / 2));
  bub.style.transform = `translateX(${left}px)`;
  tail.style.left = `${Math.max(26, Math.min(w - 26, x - left))}px`;
}
scene.onMove = placeBubble;

function render(): void {
  const t = table;
  if (!t) return;
  if (!seatOf(t, selected)) selected = t.seats[0].id;
  const work = advisers.work?.table === t ? advisers.work : null, busy = advisers.work !== null;
  const title = $(".question");
  title.textContent = t.question;
  title.classList.toggle("is-long", t.question.length > 64);
  const stamp = $(".stamp");
  stamp.hidden = !t.decided;
  if (t.decided) stamp.textContent = `You decided: ${CHOICES[t.decided.choice].toLowerCase()}`;

  const c = count(t), next = nextToCheck(t);
  $(".tally").textContent = work?.kind === "open" && !c.all ? "They are thinking it over." : c.all ? verdict(t) : "Nobody has answered yet.";
  $(".next").textContent = next ? `Find out whether “${lower(short(next.fact.text))}”. That would move ${next.most.name} the most.` : "";
  $<HTMLButtonElement>(".open-decide").disabled = !c.all;

  $(".offer").hidden = !offer;
  if (offer) $(".offer-text").textContent = `Your agent drafted a decision: ${offer.question}`;

  renderBubble(t, busy);
  renderFacts(t);
  scene.draw(t, { selected, thinking: work?.waiting ?? new Set(), unread, locked: busy });
  placeBubble();
}

/** A fact inside a sentence starts small, unless its first word is a name, an "I" or an abbreviation. */
function lower(s: string): string {
  return /^(?:the|a|an|this|that|these|those|our|my|we|they|you|it|there|nobody|everyone|most|all|two|three|four|five|at|in|if|no)\b/i.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}

function renderBubble(t: Table, busy: boolean): void {
  const s = seatOf(t, selected)!, w = lastWords(t, s), v = lean(t, s), thinking = advisers.work?.table === t && advisers.work.waiting.has(s.id);
  $(".bub-name").textContent = s.name;
  $(".bub-stand").textContent = !s.in ? "has left the table" : s.base === null ? "" : { for: "is for it", against: "is against it", undecided: "is undecided" }[stands(v)];
  $(".bub-about").textContent = s.base === null ? "" : w.you ? `on “${w.you}”` : w.about ? `on “${w.about}”` : "";
  $(".bub-say").textContent = w.say || (thinking ? "Thinking…" : "I haven't been asked yet.");
  const opening = !w.about && !w.you && !!s.why && s.base !== null;
  const why = $(".bub-why"), whyLink = $(".why-link");
  whyLink.hidden = !opening;
  whyLink.textContent = whyOpen ? "Less" : "Why?";
  why.hidden = !opening || !whyOpen;
  why.textContent = s.why;
  const can = s.in && s.base !== null;
  $(".say-form").hidden = !can;
  sayField.placeholder = "Ask, or argue back";
  sayGo.disabled = busy || !sayField.value.trim();
  const change = $<HTMLButtonElement>(".reach-link"), leave = $<HTMLButtonElement>(".leave-link");
  change.hidden = !can;
  change.disabled = busy;
  leave.textContent = s.in ? "Send away" : "Call back";
  leave.disabled = busy || (s.in && t.seats.filter((x) => x.in).length === 1);
}

function renderFacts(t: Table): void {
  const work = advisers.work?.table === t ? advisers.work : null;
  const waiting = new Set(queue.filter((q) => q.table === t).map((q) => q.fact.id));
  // What is happening, or what is left undone, with the one thing to press.
  const gaps = missing(t).length + onTable(t).filter((f) => !waiting.has(f.id)).reduce((n, f) => n + missing(t, f).length, 0);
  const show = (text: string, bad: boolean, label = "", click?: () => void) => {
    status.textContent = text;
    status.classList.toggle("is-bad", bad);
    act.hidden = !label;
    act.textContent = label;
    act.onclick = click ?? null;
  };
  if (work) {
    const got = work.asked.length - work.waiting.size, one = seatOf(t, work.asked[0])?.name ?? "They";
    show(work.asked.length > 1 ? `${got} of ${work.asked.length} have answered` : work.kind === "reach" ? `${one} is working out what it would take` : `${one} is thinking`, false, "Stop", () => { queue.length = 0; advisers.stop(); });
  } else if (advisers.work) show(`Your advisers are still busy with “${short(advisers.work.table.question)}”`, false);
  else if (gaps) {
    const off = /switched off/i.test(advisers.problem ?? "");
    show(advisers.problem ?? (gaps === 1 ? "One answer is missing." : `${gaps} answers are missing.`), !!advisers.problem, off ? "Turn it on" : advisers.problem ? "Try again" : "Ask them", () => void (off ? allow() : fill(t)));
  } else if (advisers.problem) show(advisers.problem, true, /switched off/i.test(advisers.problem) ? "Turn it on" : "", () => void allow());
  else if (note) show(note.text, note.bad);
  else if (t.seats.filter((s) => s.in && s.base !== null).length > 1) show("", false, "Let them hear each other", () => void hearEachOther(t));
  else show("", false);

  factGo.disabled = !factField.value.trim() || !count(t).all;
  const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(".card")?.dataset.id;
  const scrolled = cards.scrollLeft;
  cards.replaceChildren(...t.facts.map((f) => {
    const card = el("div", "card"), b = button("card-in", "", () => void toggle(t, f)), left = missing(t, f).length, asking = work?.fact === f;
    card.dataset.id = f.id;
    b.setAttribute("aria-pressed", String(f.on > 0));
    card.classList.toggle("is-on", f.on > 0);
    card.classList.toggle("is-round", f.by === "round");
    b.append(el("span", "card-text", f.text));
    b.title = f.text;
    card.classList.toggle("is-new", fresh === f.id);
    if (asking) {
      const bar = el("span", "card-bar"), fill = el("i");
      fill.style.width = `${((work!.asked.length - work!.waiting.size) / work!.asked.length) * 100}%`;
      bar.append(fill);
      b.append(bar);
    } else {
      // (a long name is shortened, never the way it went)
      const [who, way] = footnote(t, f, waiting.has(f.id), left).split(" → "), line = el("small");
      line.append(el("span", "card-who", who));
      if (way) line.append(el("span", "card-way", ` → ${way}`));
      b.append(line);
    }
    card.append(b);
    if (!f.on) {
      const x = button("card-x", "×", () => { t.facts = t.facts.filter((o) => o !== f); save(t); render(); });
      x.setAttribute("aria-label", `Remove: ${f.text}`);
      card.append(x);
    }
    return card;
  }));
  cards.classList.toggle("is-many", t.facts.length > 6);
  cards.scrollLeft = scrolled;
  arrows();
  fresh = null;
  if (focused) cards.querySelector<HTMLElement>(`[data-id="${focused}"] .card-in`)?.focus({ preventScroll: true });
}

const short = (s: string) => (s.length > 50 ? `${s.slice(0, 48).trimEnd()}…` : s);

function footnote(t: Table, f: Fact, waiting: boolean, left: number): string {
  if (waiting) return "Up next";
  const { most, shift } = reach(t, f), moved = most && Math.abs(shift) >= 5;
  if (f.on) return f.by === "round" || !moved ? (moved ? `Moved ${most.name} most` : left ? "On the table" : "Changed nobody's mind") : `${most.name} → ${shift > 0 ? "yes" : "no"}`;
  const from = f.by === "agent" ? `From your agent${f.source ? `: ${f.source}` : ""}` : f.source ?? "";
  if (from) return from;
  const who = seatOf(t, f.by)?.name;
  return who ? `Asked by ${who}` : "Off the table";
}

/** After a change: the bubble goes to whoever moved most, and the others who moved have something to say. */
function follow(t: Table, f: Fact): void {
  if (table !== t) return;
  const moved = t.seats.filter((s) => s.in && f.moves[s.id]?.say).sort((a, b) => Math.abs(f.moves[b.id].shift) - Math.abs(f.moves[a.id].shift));
  if (!moved.length) return;
  selected = moved[0].id;
  whyOpen = false;
  unread = new Set(moved.slice(1).map((s) => s.id));
}

// --- What the person does ---

async function toggle(t: Table, f: Fact): Promise<void> {
  note = null;
  if (f.on) {
    f.on = 0;
    const i = queue.findIndex((q) => q.fact === f);
    if (i >= 0) queue.splice(i, 1);
    unread.clear();
  } else {
    advisers.problem = null;
    putOn(t, f);
    follow(t, f);
    if (missing(t, f).length) queue.push({ table: t, fact: f });
  }
  save(t);
  render();
  await pump();
}

/** Asks about the facts waiting, one after the other, so each is judged with the ones before it. */
async function pump(): Promise<void> {
  while (!advisers.work && queue.length) {
    const { table: t, fact } = queue.shift()!;
    if (!fact.on || !missing(t, fact).length) continue;
    const result = await advisers.hear(t, fact);
    follow(t, fact);
    if (result !== "done") queue.length = 0;
    // (nobody answered: it was never really on the table)
    if (result !== "done" && !Object.values(fact.moves).some((m) => m.say)) fact.on = 0;
    save(t);
    render();
  }
}

/** Brings a card into view among the cards, without moving the page away from the advisers. */
function reveal(f: Fact): void {
  const c = cards.querySelector<HTMLElement>(`[data-id="${f.id}"]`);
  if (!c) return;
  const a = c.getBoundingClientRect(), b = cards.getBoundingClientRect();
  cards.scrollLeft += Math.max(0, a.right - b.right + 6) || Math.min(0, a.left - b.left - 6);
}
const back = $(".cards-back"), more = $(".cards-more");
function arrows(): void {
  back.hidden = more.hidden = cards.scrollWidth <= cards.clientWidth + 2;
  (back as HTMLButtonElement).disabled = cards.scrollLeft < 12;
  (more as HTMLButtonElement).disabled = cards.scrollLeft > cards.scrollWidth - cards.clientWidth - 12;
}
back.addEventListener("click", () => cards.scrollBy({ left: -cards.clientWidth, behavior: "smooth" }));
more.addEventListener("click", () => cards.scrollBy({ left: cards.clientWidth, behavior: "smooth" }));
cards.addEventListener("scroll", arrows);
new ResizeObserver(arrows).observe(cards);
// (a mouse wheel moves the row of cards sideways)
cards.addEventListener("wheel", (e) => {
  if (e.deltaX || e.ctrlKey || cards.scrollWidth <= cards.clientWidth) return;
  cards.scrollLeft += e.deltaY;
  e.preventDefault();
}, { passive: false });

function putFact(): void {
  const t = table, text = tidy(factField.value, MAX_FACT);
  if (!t || !text || !count(t).all) return;
  let f;
  try { f = addFact(t, { text, by: "you" }); }
  catch (e) { note = { text: message(e), bad: true }; render(); return; }
  factField.value = "";
  fresh = f.id;
  // (a fact typed again that is on already stays on)
  if (!f.on) void toggle(t, f);
  else render();
  reveal(f);
}

async function hearEachOther(t: Table): Promise<void> {
  if (advisers.work) return;
  const n = t.facts.filter((f) => f.by === "round").length;
  try { await toggle(t, addFact(t, { text: n ? `They heard each other again (${n + 1})` : "They heard each other", by: "round" })); }
  catch (e) { note = { text: message(e), bad: true }; render(); }
}

async function speak(): Promise<void> {
  const t = table, you = tidy(sayField.value, 600), s = t && seatOf(t, selected);
  if (!t || !s || !you || advisers.work) return;
  sayField.value = "";
  note = null;
  const result = await advisers.talk(t, s, you);
  if (result === "done" && table === t) select(s.id);
  else if (result !== "done" && !sayField.value && table === t) { sayField.value = you; render(); }
  await pump();
}

async function askReach(s: Seat, target: number): Promise<void> {
  const t = table;
  if (!t || advisers.work) return;
  note = null;
  selected = s.id;
  unread.delete(s.id);
  const was = t.facts.length, f = await advisers.reach(t, s, target);
  if (f && table === t) {
    fresh = f.id;
    note = { text: t.facts.length > was ? `${s.name} named what it would take. Tap it to see them move.` : `${s.name} asks for something already here: “${short(f.text)}”`, bad: false };
    render();
    reveal(f);
  }
  await pump();
}

/** Asks everyone whose answer is missing: opening positions first, then each fact on the table. */
async function fill(t: Table): Promise<void> {
  if (advisers.work) return;
  if (missing(t).length && (await advisers.open(t)) !== "done") return;
  for (const fact of onTable(t)) if (missing(t, fact).length) queue.push({ table: t, fact });
  await pump();
}

async function allow(): Promise<void> {
  if (await window.lobby.permissions.request(["agent-read"])) {
    advisers.problem = null;
    render();
    if (table) await fill(table);
  }
}

$(".say-form").addEventListener("submit", (e) => e.preventDefault());
$(".fact-form").addEventListener("submit", (e) => e.preventDefault());
const onEnter = (field: HTMLElement, f: () => void) => field.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); f(); }
});
onEnter(sayField, () => void speak());
onEnter(factField, putFact);
sayGo.addEventListener("click", () => void speak());
factGo.addEventListener("click", putFact);
sayField.addEventListener("input", () => { sayGo.disabled = advisers.work !== null || !sayField.value.trim(); });
factField.addEventListener("input", () => { factGo.disabled = !factField.value.trim() || !table || !count(table).all; });
$(".why-link").addEventListener("click", () => { whyOpen = !whyOpen; render(); });
$(".reach-link").addEventListener("click", () => {
  const s = table && seatOf(table, selected);
  // (to the other side; someone undecided is asked what would win them over)
  if (s) void askReach(s, lean(table!, s) > 10 ? -70 : 70);
});
$(".leave-link").addEventListener("click", () => {
  const s = table && seatOf(table, selected);
  if (!s) return;
  s.in = !s.in;
  save(table!);
  render();
});

// --- Moving between tables ---

async function show(id: string): Promise<void> {
  const t = loaded.get(id) ?? (await readTable(id));
  if (!t) return;
  loaded.set(id, t);
  table = t;
  selected = t.seats[0].id;
  unread = new Set();
  whyOpen = false;
  note = null;
  if (!advisers.work) advisers.problem = null;
  sayField.value = factField.value = "";
  void saveCurrent(id);
  view("table");
  render();
}

function view(name: "table" | "new"): void {
  $(".table-view").hidden = name !== "table";
  $(".new-view").hidden = name !== "new";
  closeList();
  scrollTo(0, 0);
}

function closeList(): void {
  listBox.hidden = true;
  listButton.setAttribute("aria-expanded", "false");
}
async function openList(): Promise<void> {
  flush();
  const all = (await readTables()).map((t) => loaded.get(t.id) ?? t);
  $(".list-items").replaceChildren(...all.map((t) => {
    const li = el("li"), item = button("item", t.question, () => void show(t.id));
    li.classList.toggle("is-here", t.id === table?.id);
    item.append(el("small", "", t.decided ? `You decided: ${CHOICES[t.decided.choice].toLowerCase()}` : verdict(t) || "Not asked yet"));
    li.append(item);
    if (advisers.work?.table !== t) {
      const x = button("item-x", "Delete", () => {
        if (!x.classList.contains("is-sure")) { x.classList.add("is-sure"); x.textContent = "Delete it"; return; }
        void drop(t);
      });
      x.setAttribute("aria-label", `Delete: ${t.question}`);
      x.addEventListener("blur", () => { x.classList.remove("is-sure"); x.textContent = "Delete"; });
      li.append(x);
    }
    return li;
  }));
  listBox.hidden = false;
  listButton.setAttribute("aria-expanded", "true");
}
async function drop(t: Table): Promise<void> {
  dirty.delete(t.id);
  loaded.delete(t.id);
  await removeTable(t.id);
  if (table?.id !== t.id) return openList();
  const next = (await readTables())[0];
  if (next) { await show(next.id); return openList(); }
  table = undefined;
  startNew(offer);
}
listButton.addEventListener("click", () => { if (listBox.hidden) void openList(); else closeList(); });
document.addEventListener("pointerdown", (e) => {
  if (!listBox.hidden && !listBox.contains(e.target as Node) && !listButton.contains(e.target as Node)) closeList();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !listBox.hidden) { closeList(); listButton.focus(); }
});
$(".share").addEventListener("click", async () => {
  if (await window.lobby.permissions.request(["outside-tools"])) {
    $(".share-text").textContent = "On. Also switch on “Agents that can use Lobby's tools” in Settings, Agents, then start a new session.";
    $(".share").hidden = true;
  }
});

// --- A new decision ---

const STARTERS = ["Should I take the job in another city?", "Should we raise our prices?", "Should the clinic open on Saturdays?", "Should we move Mom closer to us?"];
const qField = $<HTMLTextAreaElement>("#q"), dField = $<HTMLTextAreaElement>("#d"), nameField = $<HTMLInputElement>("#sn"), caresField = $<HTMLTextAreaElement>("#sc");
const go = $<HTMLButtonElement>(".go"), fit = $<HTMLButtonElement>(".fit"), seatsBox = $(".seats"), newProblem = $(".new-problem");
let roles: Role[] = fiveRoles(), seat = 0, fitting = false;
const heads: { b: HTMLButtonElement; f: Face; name: HTMLElement }[] = FACES.map((name, i) => {
  const b = button("seat", "", () => { seat = i; renderNew(); }), f = face(name), label = el("span");
  f.mood([0.6, 0.2, 0.7, 0.3, -0.35][i]);
  b.append(f.svg, label);
  seatsBox.append(b);
  return { b, f, name: label };
});
$(".starters").append(...STARTERS.map((s) => button("", s, () => { qField.value = s; renderNew(); dField.focus(); })));

function renderNew(typing = false): void {
  heads.forEach((h, i) => { h.name.textContent = roles[i].name || "Someone"; h.b.setAttribute("aria-pressed", String(i === seat)); });
  if (!typing) { nameField.value = roles[seat].name; caresField.value = roles[seat].cares; }
  $(".roles").replaceChildren(...ROLES.map((r) => {
    const b = button("", r.name, () => { roles[seat] = { ...r }; renderNew(); }), here = roles[seat].name === r.name;
    b.setAttribute("aria-pressed", String(here));
    b.disabled = !here && roles.some((x) => x.name === r.name);
    return b;
  }));
  const has = qField.value.trim() !== "";
  $(".starters").hidden = has;
  go.disabled = !has || fitting || advisers.work !== null || roles.some((r) => !r.name.trim());
  fit.disabled = !has || fitting || advisers.work !== null;
  fit.textContent = fitting ? "Looking for the right people…" : "Pick five for this decision";
  seatsBox.classList.toggle("is-busy", fitting);
  if (advisers.work) newProblem.textContent = `Your advisers are still busy with “${short(advisers.work.table.question)}”.`;
}
function startNew(from?: Offer): void {
  qField.value = from?.question ?? "";
  dField.value = from?.details ?? "";
  roles = from ? fiveRoles(from.seats) : fiveRoles();
  seat = 0;
  newProblem.textContent = "";
  $(".from-agent").hidden = !from;
  $(".about").hidden = !!from || table !== undefined;
  $(".back").hidden = !table;
  view("new");
  renderNew();
  qField.focus();
}
/** With no table to show a draft beside, it goes straight into the form, unless the person is writing there. */
function offered(): void { if (offer && !table && !qField.value.trim()) startNew(offer); }
qField.addEventListener("input", () => renderNew(true));
qField.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); dField.focus(); } });
caresField.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
nameField.addEventListener("input", () => { roles[seat] = { ...roles[seat], name: nameField.value }; renderNew(true); });
caresField.addEventListener("input", () => { roles[seat] = { ...roles[seat], cares: caresField.value }; });
fit.addEventListener("click", async () => {
  fitting = true;
  newProblem.textContent = "";
  renderNew();
  try { roles = fiveRoles(await advisers.seats(tidy(qField.value, 300), dField.value.trim())); }
  catch (e) {
    newProblem.textContent = message(e);
    if (/switched off/i.test(message(e)) && (await window.lobby.permissions.request(["agent-read"]))) newProblem.textContent = "It's on now. Try again.";
  }
  fitting = false;
  renderNew();
});
go.addEventListener("click", async () => {
  if (go.disabled) return;
  const t = newTable(qField.value, dField.value, roles);
  loaded.set(t.id, t);
  try { await saveTable(t); } catch (e) { newProblem.textContent = message(e); return; }
  if (offer && !$(".from-agent").hidden) { offer = undefined; void clearOffer(); }
  await show(t.id);
  void trimTables();
  if ((await advisers.open(t)) === "done" && table === t) {
    // (the one with the strongest view speaks first)
    selected = [...t.seats].sort((a, b) => Math.abs(b.base ?? 0) - Math.abs(a.base ?? 0))[0].id;
    unread = new Set(t.seats.filter((s) => s.id !== selected).map((s) => s.id));
    render();
  }
  await pump();
});
$(".open-new").addEventListener("click", () => startNew());
$(".back").addEventListener("click", () => { view("table"); render(); });
$(".offer-look").addEventListener("click", () => startNew(offer));
$(".offer-no").addEventListener("click", () => { offer = undefined; void clearOffer(); render(); });

// --- Deciding ---

const whyField = $<HTMLInputElement>("#dw"), whole = $<HTMLTextAreaElement>("#wu"), copied = $(".copied");
const choices = (Object.keys(CHOICES) as Choice[]).map((c) => {
  const b = button("", CHOICES[c], () => { if (table) { table.decided = { choice: c, why: tidy(whyField.value, 300), at: Date.now() }; renderDecide(); } });
  $(".choices").append(b);
  return { c, b };
});
function renderDecide(): void {
  if (!table) return;
  for (const { c, b } of choices) b.setAttribute("aria-pressed", String(table.decided?.choice === c));
  $(".reopen").hidden = !table.decided;
  whole.value = writeUp(table);
  save(table);
  render();
}
function openDecide(): void {
  whyField.value = table?.decided?.why ?? "";
  copied.textContent = "";
  renderDecide();
  decide.showModal();
}
$(".open-decide").addEventListener("click", openDecide);
$(".stamp").addEventListener("click", openDecide);
whyField.addEventListener("input", () => { if (table?.decided) { table.decided.why = tidy(whyField.value, 300); renderDecide(); } });
$(".reopen").addEventListener("click", () => { delete table?.decided; renderDecide(); });
$(".close").addEventListener("click", () => decide.close());
decide.addEventListener("click", (e) => { if (e.target === decide) decide.close(); });
$(".copy").addEventListener("click", () => {
  // (the page has no clipboard permission of its own, so it copies what is selected)
  whole.focus();
  whole.select();
  copied.textContent = document.execCommand("copy") ? "Copied" : "Press ⌘C to copy";
});

// --- Start ---

// (an agent may have left a fact or a draft through the widget while this page was out of sight)
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible") { flush(); return; }
  offer = await readOffer();
  offered();
  render();
});

void (async () => {
  try {
    await clearExample();
    const [t, o] = await Promise.all([readCurrent(), readOffer()]);
    offer = o;
    if (!t) return startNew(o);
    loaded.set(t.id, t);
    table = t;
    // The one furthest from yes speaks first: they have the most to be won over by.
    if (count(t).all) selected = [...t.seats].filter((s) => s.in).sort((a, b) => lean(t, a) - lean(t, b))[0].id;
    render();
  } catch (e) {
    $(".question").textContent = "Your decisions could not be read";
    $(".verdict").textContent = message(e);
  }
})();
