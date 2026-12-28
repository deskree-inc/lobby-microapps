// The page: what is overdue and by whom, one invoice beside its file, and a reminder to copy.
import { Agent } from "./agent";
import { dayOf, daysBetween, isDay, showDay, type Order } from "./dates";
import { $, announce, button, h, many } from "./dom";
import { canRead, folder, lookOver, picked, readMissed, saveMissed, type Look, type Missed, type Source } from "./folder";
import {
  blank, changeInvoice, changeSettings, customers, dropInvoice, fileOf, label, lateWords, mixed, mustAsk, owed, readInvoices, readSettings, rows, saveInvoice, saveRead, senders, sums, type Customer, type Field, type Fix, type Invoice, type Row, type Settings,
} from "./invoices";
import { same } from "./find";
import { currencyOf, show, typed } from "./money";
import { paper } from "./paper";
import { readAll, type Job } from "./reading";
import { brief, drafted, plainDraft, toneFor, type Draft, type Tone } from "./remind";
import { SAMPLE_DAY, sample, samples } from "./sample";
import { serveTools } from "./tools";
import { canTell, listen } from "./watch";

// The tool comes first, so it is registered before anything waits (as `lobby check --tools` needs).
serveTools();
listen(() => void load().then(() => { if (view === "home") home(); }));

let mine: Invoice[] = [], set: Settings = {}, missed: Missed[] = [];
let example: { invoices: Invoice[]; settings: Settings } | undefined;
let look: Look | undefined, view: "home" | "one" = "home", tab: "owed" | "paid" | "aside" | "missed" = "owed";
let news = "", undo: (() => Promise<unknown>) | undefined;
const agent = new Agent();
let reading: { done: number; of: number } | undefined;

/** Until they pick a folder or enter an invoice, the person sees the example. */
const isExample = () => !mine.length && !reading && !look && !!example;
const all = () => (isExample() ? example!.invoices : mine);
const now = () => (isExample() ? example!.settings : set);
const today = () => (isExample() ? SAMPLE_DAY : dayOf(new Date()));
const source = (): Source => (isExample() ? samples : picked);
const table = () => rows(all(), now(), today());
async function load(): Promise<void> { [mine, set, missed] = await Promise.all([readInvoices(), readSettings(), readMissed()]); }

/** Changes one invoice, in the example only on this page. */
async function change(id: string, how: (i: Invoice) => Invoice): Promise<void> {
  if (isExample()) { example!.invoices = example!.invoices.map((i) => (i.id === id ? how(i) : i)); return; }
  const next = await changeInvoice(id, how);
  if (next) mine = mine.map((i) => (i.id === id ? next : i));
}
async function settle(how: (s: Settings) => Settings): Promise<void> { if (isExample()) example!.settings = how(example!.settings); else set = await changeSettings(how); }
/** Does a change the person asked for, says so, and offers to take it back. */
async function act(said: string, job: () => Promise<unknown>, back?: () => Promise<unknown>): Promise<void> {
  try { await job(); news = said; undo = back; announce(said); } catch (e) { news = e instanceof Error ? e.message : "That could not be saved."; undo = undefined; }
}
const without = <T extends object, K extends keyof T>(o: T, k: K): Omit<T, K> => { const { [k]: _, ...rest } = o; return rest; };

function put(name: typeof view, ...kids: (Node | null | false)[]): void {
  view = name;
  $("view").className = name;
  $("view").replaceChildren(...kids.filter((k): k is Node => !!k));
}

// ---- home ------------------------------------------------------------------------------------------------------------

function home(): void {
  const of = table(), late = sums(of, "overdue"), coming = sums(of, "coming"), owing = customers(of), check = of.filter((r) => r.state === "check"), waiting = mustAsk(all(), now()), ask = waiting && !reading;
  const by = owing.filter((c) => c.late > 0).length, signs = mixed(of);
  const counts = { owed: of.filter((r) => r.state === "overdue" || r.state === "coming").length, paid: of.filter((r) => r.state === "paid").length, aside: of.filter((r) => r.state === "aside").length, missed: isExample() ? 0 : missed.length };
  if (tab !== "owed" && !counts[tab]) tab = "owed";
  const money = (list: typeof late) => listed(list.map((s) => show(s.value, s.cur)));
  // (who the person is gets asked once all is read; until then nothing is counted)
  const hero = waiting && reading ? h("section", { className: "hero" }, h("h1", {}, "Reading your invoices")) : ask ? h("section", { className: "hero" }, h("h1", {}, senders(all()).length > 1 ? "Which of these is you?" : "Are these yours?"))
    : h("section", { className: "hero" },
      late.length ? h("h1", { className: late.length > 1 ? "several" : "" }, ...late.map((s) => h("span", { className: "sum" }, show(s.value, s.cur))), h("span", { className: "tail" }, `overdue from ${many(by, "customer")}`))
        : h("h1", {}, all().length ? (check.length ? `${many(check.length, "invoice")} to check` : counts.owed ? "Nothing is overdue" : reading ? "Reading your invoices" : "Nobody owes you anything") : reading ? "Reading your invoices" : "See who still owes you"),
      coming.length ? h("p", {}, `${money(coming)}${late.length ? " more" : ""} ${coming.length > 1 || coming[0]!.count > 1 ? "aren't" : "isn't"} due yet.`) : !all().length && !reading ? h("p", {}, `${look ? "" : "Pick the folder your invoices are in. "}Your agent says what each file is, and this page keeps count of what is late.`) : null,
      signs ? h("p", { className: "hint" }, `Some invoices say only ${signs.sign}, so they are kept apart from ${signs.could.join(" and ")}. `, ...signs.could.map((c) => button(`On mine, ${signs.sign} is ${c}`, () => void act(`${signs.sign} counts as ${c} from now on.`, () => settle((s) => ({ ...s, signs: { ...s.signs, [signs.sign]: c } })), () => settle((s) => ({ ...s, signs: Object.fromEntries(Object.entries(s.signs ?? {}).filter(([k]) => k !== signs.sign)) }))).then(home), "link"))) : null);
  const tabs = ([["owed", "Owed"], ["paid", "Paid"], ["aside", "Set aside"], ["missed", "Couldn't read"]] as const).filter(([k]) => k === "owed" || counts[k]);
  put("home",
    isExample() && h("p", { className: "banner" }, h("span", {}, h("b", {}, "An example."), ` Made-up invoices, on ${showDay(SAMPLE_DAY)}. Nothing you do here is kept.`), canRead() ? button("Choose your invoices folder", () => void choose(), "btn main") : h("span", {}, "Update Lobby to let it read your invoices folder.")),
    h("header", { className: "top" }, hero, h("div", { className: "side" }, ...folderBox())),
    news ? h("p", { className: "note", role: "status" }, h("span", {}, news), undo ? button("Undo", () => { const u = undo!; undo = undefined; void act("Taken back.", u).then(home); }, "link") : null) : null,
    ask ? whoBox() : null,
    !waiting && check.length > 0 && h("section", { className: "tocheck" }, h("div", {}, h("h2", {}, `${many(check.length, "invoice")} to check`), h("p", {}, `${check.length === 1 ? "It isn't" : "They aren't"} counted until you've looked: ${reasons(check)}.`)), button(check.length === 1 ? "Check it" : "Check them", () => open(check[0]!.inv.id, true), late.length ? "btn" : "btn main")),
    !waiting && tabs.length > 1 && h("nav", { className: "tabs" }, ...tabs.map(([k, name]) => button(`${name} ${counts[k]}`, () => { tab = k; news = ""; home(); }, "tab", { "aria-pressed": tab === k }))),
    !waiting && (tab === "owed" ? (owing.length ? chart(owing) : null) : tab === "missed" ? missedList() : list(of.filter((r) => r.state === tab))),
    all().length > 0 && footer());
}
const WHY: Record<Field, string> = { amount: "an amount", due: "a due date", customer: "a name", from: "who sent one", copy: "two files that disagree", credit: "a credit note", part: "a part already paid", picture: "a picture or a scan", currency: "a currency" };
function reasons(of: Row[]): string {
  return listed([...new Set(of.flatMap((r) => r.doubts.map((d) => WHY[d.field])))]);
}
const listed = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
function folderBox(): (Node | null)[] {
  if (isExample()) return [];
  if (reading) return [h("div", { className: "reading", role: "status" }, h("p", {}, h("b", {}, reading.done ? `${reading.done} of ${reading.of} read` : `Reading ${many(reading.of, "file")}`)), h("progress", { max: reading.of, value: reading.done, "aria-label": "Files read" }), button("Stop", () => agent.stop()))];
  const n = look ? look.fresh.length + look.changed.length : 0;
  if (look && n) return [h("p", {}, `${many(n, look.changed.length && !look.fresh.length ? "changed file" : "new file")} in ${look.name}`), button(n === 1 ? "Read it" : "Read them", () => void read(), "btn main"), h("p", { className: "small" }, "Your agent does it, with some of your plan.")];
  return [h("p", { className: "small" }, look ? `Nothing new in ${look.name}` : canRead() ? "" : "This Lobby is too old to let an app read a folder. Update Lobby."), canRead() ? button(look ? "Look again" : "Choose your invoices folder", () => void (look ? again() : choose()), look ? "btn quiet" : "btn main") : null];
}
function whoBox(): HTMLElement {
  const of = senders(all()), chosen = new Set<string>(), say = (me: string[]) => void act("", () => settle((s) => ({ ...s, me, others: of.map((x) => x.key).filter((k) => !me.includes(k)) }))).then(home);
  if (of.length === 1) return h("section", { className: "who" }, h("p", {}, of[0]!.name ? `What was read so far is from ${of[0]!.name}. Is that you, or someone who bills you?` : "What was read so far doesn't name who sent it. Are these the invoices you send, or bills to you?"),
    h("div", { className: "acts" }, button(of[0]!.name ? "That's me" : "I sent them", () => say([of[0]!.key]), "btn main"), button("They bill me", () => say([]))));
  const go = button("That's me", () => say([...chosen]), "btn main", { disabled: true });
  return h("section", { className: "who" }, h("p", {}, "The folder holds invoices from more than one sender. Tick every name you send invoices under. The rest are bills to you, and are set aside."),
    h("div", { className: "senders" }, ...of.map((s) => { const i = h("input", { type: "checkbox", onchange: () => { if (i.checked) chosen.add(s.key); else chosen.delete(s.key); go.disabled = !chosen.size; } }); return h("label", {}, i, h("span", {}, s.name || "Invoices that don't name a sender"), h("small", {}, many(s.count, "invoice"))); })), go);
}

/** Every invoice as the time it has waited: a bar from the day it was due to today, or on from today for one to come. */
function chart(owing: Customer[]): HTMLElement {
  const of = owing.flatMap((c) => c.rows), oldest = Math.max(0, ...of.map((r) => r.late)), last = Math.max(0, ...of.map((r) => -r.late));
  const past = [14, 30, 60, 90, 180, 365, 730].find((n) => n >= oldest) ?? oldest, ahead = last ? [14, 30, 60, 90].find((n) => n >= last) ?? last : 0, span = past + ahead;
  const at = (late: number) => `${((past - late) / span) * 100}%`, step = [7, 14, 30, 60, 90, 180, 365].find((n) => past / n <= 4) ?? 365;
  const ticks = Array.from({ length: Math.floor(past / step) }, (_, i) => (i + 1) * step);
  return h("section", { className: "chart" }, h("div", { className: "row head", "aria-hidden": "true" }, h("span", {}), h("span", {}), h("span", { className: "axis" }, ...ticks.map((t) => h("i", { "--at": at(t) }, t === ticks[0] ? `${t} days` : String(t))), h("i", { className: "today", "--at": at(0) }, "Today"))),
    h("ul", {}, ...owing.map((c) => h("li", { className: "customer" }, h("h2", {}, c.name),
      h("ul", {}, ...c.rows.map((r) => h("li", {}, h("button", { type: "button", className: `row ${r.late > 0 ? "late" : ""}`, onclick: () => open(r.inv.id), "aria-label": `${c.name}, ${label(r)}, ${owed(r)}, ${lateWords(r.late)}` },
        h("span", { className: "no" }, r.number || fileOf(r.inv.path) || "By hand"), h("span", { className: "bar", "--today": at(0) }, h("i", r.late > 0 ? { "--from": at(r.late), "--to": at(0) } : { "--from": at(0), "--to": at(r.late) })), h("span", { className: "when" }, lateWords(r.late)), h("b", {}, owed(r)))))),
      h("div", { className: "nudge" }, button(c.late > 0 ? "Write a reminder" : "Write to them", () => void remind(c), c.late > 0 ? "btn" : "btn quiet", { "aria-label": `Write a reminder to ${c.name}` }), reminded(c)))))); 
}
function reminded(c: Customer): Node | null {
  const last = c.rows.flatMap((r) => r.inv.reminded).sort().at(-1);
  if (!last) return null;
  const n = daysBetween(last, today());
  return h("small", {}, n <= 0 ? "Reminded today" : `Reminded ${many(n, "day")} ago`);
}
function list(of: Row[]): HTMLElement {
  return h("ul", { className: "plainlist" }, ...of.sort((a, b) => ((b.due ?? "") < (a.due ?? "") ? -1 : 1)).map((r) => h("li", {}, h("button", { type: "button", onclick: () => open(r.inv.id) },
    h("span", {}, h("b", {}, r.inv.kind === "invoice" ? r.customer : fileOf(r.inv.path)), h("small", {}, [r.number && r.inv.kind === "invoice" ? r.number : "", r.why, r.inv.named && !r.inv.mine ? "though it has the word invoice in it" : ""].filter(Boolean).join(" · "))), r.value === undefined ? null : h("span", { className: "amount" }, show(r.value, r.cur))))));
}
function missedList(): HTMLElement {
  return h("ul", { className: "plainlist" }, h("li", { className: "missed" }, h("small", {}, "Once a file is put right, or if your agent only skipped it, it can be read again."), button("Try them again", () => { missed = []; void saveMissed([]).then(again); }, "btn quiet")), ...missed.map((m) => h("li", { className: "missed" }, h("span", {}, h("b", {}, m.path), h("small", {}, m.why)), button("Enter it by hand", () => byHand(m), "btn quiet"))));
}
function footer(): HTMLElement {
  const known = senders(all()), me = (now().me ?? []).map((k) => known.find((s) => s.key === k)?.name || (k ? "" : "no name")).filter(Boolean);
  const items = [me.length ? h("span", {}, `Invoices from ${me.join(", ")}`) : null, now().me && !isExample() ? button("Change who you are", () => void settle((s) => without(without(s, "me"), "others")).then(home), "link") : null,
    ...(isExample() ? [] : [button("Enter one by hand", () => byHand(), "link"), canRead() ? button("Change folder", () => void choose(), "link") : null,
      canTell() ? button(set.tell ? "Stop telling me when one is overdue" : "Tell me when one is overdue", () => void tell(), "link") : null])];
  return h("footer", { className: "foot" }, ...items, h("p", { className: "small" }, "It can't see your bank, so mark an invoice when it's paid. It sends nothing."));
}
async function tell(): Promise<void> {
  if (!set.tell && !(await window.lobby.permissions.request(["background", "notifications"]).catch(() => false))) { news = "Lobby has to be allowed to wake this app and to notify you first."; undo = undefined; return home(); }
  await act(set.tell ? "It stays quiet from now on." : "Once a day, Lobby tells you which invoices became overdue.", () => settle((s) => (s.tell ? { ...s, tell: false } : { ...s, tell: true, told: dayOf(new Date()) })));
  home();
}

// ---- the folder ------------------------------------------------------------------------------------------------------

async function choose(): Promise<void> {
  const before = await folder().catch(() => undefined), r = await window.lobby.folders.pick(0).catch(() => ({ ok: false as const, reason: "The folder could not be opened." }));
  if (!r.ok) { if (r.reason !== "No folder was picked.") { news = r.reason; home(); } return; }
  look = undefined;
  await again();
  // Another folder: what was read in the last one goes, unless the person did something with it.
  if (before?.ready && look && (look as Look).name !== before.name) {
    for (const i of mine.filter((x) => x.gone && !x.payments.length && x.paid === undefined && !x.reminded.length && !x.fix)) await dropInvoice(i.id);
    await load();
    home();
  }
}
/** What is new in the folder. The agent is only asked on a click. */
async function again(): Promise<void> {
  try {
    if (!canRead() || !(await folder()).ready) { look = undefined; return home(); }
    const seen = await lookOver(picked, mine, missed);
    look = seen;
    for (const { id, note } of seen.notes) await changeInvoice(id, (i) => ({ ...i, ...note }));
    if (JSON.stringify(seen.missed) !== JSON.stringify(missed)) await saveMissed(seen.missed);
    await load();
  } catch (e) { news = e instanceof Error ? e.message : "The folder could not be read."; undo = undefined; }
  if (view === "home") home();
}
async function read(): Promise<void> {
  if (!look || reading || agent.busy) return;
  // Asked on this click, since Lobby shows its own question only right after one.
  if (!(await window.lobby.permissions.request(["agent-read"]).catch(() => true))) { news = "Your agent reads the invoices, so it has to be allowed first, under Read files with your agent."; undo = undefined; return home(); }
  const jobs: Job[] = [...look.fresh, ...look.changed.map((c) => c.file)].map((file) => ({ file }));
  if (!jobs.length) return;
  reading = { done: 0, of: jobs.length };
  news = "";
  undo = undefined;
  tab = "owed";
  home();
  const bad: Missed[] = [], paths = new Set(jobs.map((j) => j.file.path));
  const out = await readAll(picked, jobs, agent, {
    keep: async (inv) => { await saveRead(inv); mine = await readInvoices(); if (view === "home") home(); },
    missed: (m) => { bad.push(m); },
    progress: (done, of) => { reading = { done, of }; if (view === "home") home(); },
  }).catch((e: unknown) => ({ ok: false as const, reason: e instanceof Error ? e.message : "The invoices could not be read.", read: 0 }));
  reading = undefined;
  missed = [...missed.filter((m) => !paths.has(m.path)), ...bad];
  await saveMissed(missed).catch(() => undefined);
  news = out.ok ? "" : ("stopped" in out && out.stopped ? "Stopped. What was read is kept." : out.reason);
  await again();
}

// ---- one invoice -----------------------------------------------------------------------------------------------------

let current = "", checking = false, drawn: { id: string; el: Promise<HTMLElement> } | undefined;
function open(id: string, inTurn = false): void { checking = inTurn; news = ""; undo = undefined; one(id); $("view").scrollTop = 0; window.scrollTo(0, 0); }
function back(): void { drawn = undefined; home(); }
/** The next one to check, or home when none is left. */
function onward(from: string): void {
  const left = table().filter((r) => r.state === "check" && r.inv.id !== from);
  if (checking && left.length) { const said = news, u = undo; one(left[0]!.inv.id); news = said; undo = u; } else back();
}
function one(id: string, edit = false): void {
  const r = table().find((x) => x.inv.id === id);
  if (!r) return back();
  current = id;
  const i = r.inv, unsure = r.state === "check", open = r.state === "overdue" || r.state === "coming";
  const holder = h("div", { className: "holder" });
  if (drawn?.id !== id) drawn = { id, el: paper(source(), i) };
  const el = drawn.el;
  void el.then((p) => { if (current === id && holder.isConnected) holder.replaceChildren(p); });
  const title = r.number ? `Invoice ${r.number}` : i.kind === "invoice" ? "Invoice with no number" : fileOf(i.path);
  put("one", h("header", { className: "bar" }, button("All invoices", back, "btn quiet"), checking ? h("span", { className: "small" }, `${many(table().filter((x) => x.state === "check").length, "invoice")} to check`) : null),
    h("div", { className: "both" }, h("section", { className: "facts" }, h("h1", { tabIndex: -1 }, title),
      open && !edit ? h("p", { className: `big ${r.late > 0 ? "late" : ""}` }, h("b", {}, owed(r)), ` ${lateWords(r.late)}`) : null,
      r.state === "paid" || r.state === "aside" ? h("p", { className: "big" }, `${r.why}.`) : null,
      ...(unsure || edit ? form(r) : [facts(r), ...actions(r)])), holder));
  $("view").querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
}
/** Points at the place on the page where a value stands. */
const point = (key: string, on: boolean) => document.querySelectorAll(`.mark[data-key="${key}"]`).forEach((m) => { m.classList.toggle("on", on); if (on) m.scrollIntoView({ block: "nearest" }); });
function facts(r: Row): HTMLElement {
  const i = r.inv, f = i.fix, you = "You said so", from = (q?: { quote: string }, said?: boolean) => (said ? you : i.source === "hand" ? "You entered it" : i.source === "picture" ? "Read off the picture" : q?.quote ? `“${q.quote}”` : "");
  const row = (key: string, name: string, value: string, how: string) => (value ? h("div", { className: "fact", onmouseenter: () => point(key, true), onmouseleave: () => point(key, false) }, h("dt", {}, name), h("dd", {}, h("b", {}, value), how ? h("small", {}, how) : null)) : null);
  const paid = i.payments.reduce((n, p) => n + p.value, 0);
  return h("dl", {}, row("customer", "Customer", r.customer, from(i.customer, !!f?.customer)), row("amount", "Amount", r.value === undefined ? "" : show(r.value, r.cur), from(i.amount, f?.value !== undefined)),
    row("part", "Received", paid ? show(paid, r.cur) : "", i.payments.map((p) => `${show(p.value, r.cur)} on ${showDay(p.on)}`).join(", ")),
    row("due", "Due", r.due ? showDay(r.due, undefined, "long") : "", r.how === "you" ? from(undefined, true) : r.how === "terms" ? `${i.days!.n ? `${i.days!.n} days after it was sent` : "The day it was sent"}. ${from(i.days)}` : from(i.due)),
    row("issued", "Sent", r.issued ? showDay(r.issued, undefined, "long") : "", from(i.issued)), row("from", "From", i.from?.text ?? "", ""), row("file", "File", i.path, r.copies.length ? `Also in ${r.copies.join(", ")}, counted once` : ""),
    row("reminded", "Reminded", i.reminded.length ? i.reminded.map((d) => showDay(d)).join(", ") : "", ""));
}
function actions(r: Row): (Node | null)[] {
  const id = r.inv.id, name = label(r).replace(/^i/, "I"), was = r.inv;
  const did = (said: string, how: (i: Invoice) => Invoice) => void act(said, () => change(id, how), () => change(id, () => was)).then(back);
  const c = customers(table()).find((x) => x.rows.some((y) => y.inv.id === id));
  if (r.state === "paid") return [h("div", { className: "acts" }, button("It isn't paid", () => did(`${name} counts as unpaid again.`, (i) => ({ ...i, paid: false, payments: [] }))))];
  if (r.state === "aside") return [h("div", { className: "acts" }, r.why.startsWith("Another copy") ? null : button(was.out ? "Count it again" : "It's an invoice of mine", () => did(`${name} is back.`, (i) => ({ ...without(i, "out"), ...(was.out ? {} : { mine: true }) })), "btn main"))];
  return [h("div", { className: "acts" }, button("Mark as paid", () => did(`${name} is marked paid.`, (i) => ({ ...i, paid: today() })), "btn main"), button("Part paid", () => part(r)), c ? button("Write a reminder", () => void remind(c)) : null),
    h("div", { className: "acts" }, button("Change something", () => one(id, true), "link"), button("Leave it out", () => did(`${name} is set aside.`, (i) => ({ ...i, out: true })), "link"))];
}

/** The values with a field each, to put right beside the file. Used for a doubtful one, and for one entered by hand. */
function form(r: Row | undefined, start?: Partial<Row>, save?: (f: Fix & { number: string }) => void): Node[] {
  const v = r ?? start ?? {}, id = r?.inv.id ?? "", say = h("p", { className: "problem", role: "alert" });
  const field = (name: string, key: string, props: Record<string, unknown>, doubt?: string) => {
    const input = h("input", { id: `f-${key}`, autocomplete: "off", ...props, onfocus: () => point(key, true), onblur: () => point(key, false) });
    if (doubt) input.setAttribute("aria-describedby", `d-${key}`);
    return { input, el: h("div", { className: `field ${doubt ? "doubt" : ""}` }, h("label", { for: `f-${key}` }, name), input, doubt ? h("small", { id: `d-${key}` }, doubt) : null) };
  };
  const doubts = r?.doubts ?? [], of = (...f: Field[]) => doubts.filter((d) => f.includes(d.field)).map((d) => d.text).join(" ");
  const either = doubts.find((d) => d.either)?.either, plainly = doubts.filter((d) => d.field === "copy" || d.field === "picture" || d.field === "from");
  const customer = field("Customer", "customer", { type: "text", maxLength: 200, value: r?.inv.customer?.text && !r.inv.fix?.customer ? r.inv.customer.text : v.customer === "No name found" ? "" : v.customer ?? "" }, of("customer"));
  const given = v.left === undefined ? "" : (v.left / 1000).toLocaleString("en", { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const amount = field("Still owed", "amount", { type: "text", inputMode: "decimal", maxLength: 24, value: given }, of("amount", "credit", "part"));
  const cur = field("Currency", "currency", { type: "text", maxLength: 5, value: v.cur ?? "", placeholder: "EUR" }, of("currency"));
  const due = field("Due", "due", { type: "date", value: v.due ?? "" }, either ? "" : of("due")), number = field("Invoice number", "number", { type: "text", maxLength: 40, value: v.number ?? "" });
  const go = () => {
    const c = currencyOf(cur.input.value.trim().length === 3 ? cur.input.value.trim().toUpperCase() : cur.input.value.trim()), written = amount.input.value.trim();
    // (what the form showed is not read again: 407.575 would come back as thousands)
    const n = given && written === given ? v.left : typed(written, c);
    if (!customer.input.value.trim()) { say.textContent = "Who is it for?"; customer.input.focus(); return; }
    if (!n || n <= 0) { say.textContent = "How much is still owed? Write it with its cents, like 1200.00."; amount.input.focus(); return; }
    if (!c) { say.textContent = "In which currency? Write it like EUR."; cur.input.focus(); return; }
    if (!isDay(due.input.value)) { say.textContent = "When is it due?"; due.input.focus(); return; }
    const f = { customer: customer.input.value.replace(/\s+/g, " ").trim(), number: number.input.value.replace(/\s+/g, " ").trim(), value: n, cur: c, due: due.input.value };
    if (save) return save(f);
    const was = r!.inv;
    // What is still owed is asked for, so payments noted before stay beside it.
    const paid = was.payments.reduce((x, p) => x + p.value, 0);
    void act(`Invoice ${f.number || "with no number"} counts now.`, () => change(id, (i) => ({ ...i, fix: { ...f, value: f.value + paid, seen: true, ...(r!.credits.length ? { credits: r!.credits } : {}) } })), () => change(id, () => was)).then(() => onward(id));
  };
  const settleDate = (day: string, order: Order) => button(showDay(day, undefined, "long"), () => void act("Dates on your invoices are read that way from now on.", () => settle((s) => ({ ...s, order })), () => settle((s) => without(s, "order"))).then(() => { const left = table().find((x) => x.inv.id === id); if (left?.state === "check") one(id); else onward(id); }), "btn");
  const issued = v.issued;
  return [plainly.length ? h("ul", { className: "doubts" }, ...plainly.map((d) => h("li", {}, d.text))) : null,
    either ? h("div", { className: "doubts either" }, h("p", {}, `${doubts.find((d) => d.either)!.text} When is it due? Your answer settles it for all your invoices.`), h("div", { className: "acts" }, settleDate(either[0], "dmy"), settleDate(either[1], "mdy"))) : null,
    h("div", { className: "form" }, customer.el, number.el, h("div", { className: "pair" }, amount.el, cur.el), due.el, !v.due && issued && !either ? h("p", { className: "small" }, `It was sent on ${showDay(issued)}. `, ...[14, 30].map((n) => button(`${n} days later`, () => { due.input.value = new Date(Date.parse(issued) + n * 86_400_000).toISOString().slice(0, 10); }, "link"))) : null),
    say, h("div", { className: "acts" }, button(save ? "Add it" : "It's right, count it", go, "btn main"), r && r.state === "check" ? button("It's paid", () => { const was = r.inv; void act(`${label(r).replace(/^i/, "I")} is marked paid.`, () => change(id, (i) => ({ ...i, paid: today() })), () => change(id, () => was)).then(() => onward(id)); }) : null,
      r ? button("Leave it out", () => { const was = r.inv; void act(`${label(r).replace(/^i/, "I")} is set aside.`, () => change(id, (i) => ({ ...i, out: true })), () => change(id, () => was)).then(() => onward(id)); }) : button("Cancel", back),
      r && r.state !== "check" ? button("Cancel", () => one(id), "btn quiet") : null)].filter((x): x is NonNullable<typeof x> => x !== null);
}
function byHand(m?: Missed): void {
  current = "";
  put("one", h("header", { className: "bar" }, button("All invoices", back, "btn quiet")), h("div", { className: "both" }, h("section", { className: "facts" }, h("h1", {}, m ? fileOf(m.path) : "Enter an invoice"), ...form(undefined, {}, (f) => {
    const i: Invoice = { ...blank(m?.path ?? "", m?.size ?? 0, m?.modified ?? 0, "hand"), fix: { ...f, seen: true } };
    void act(`Invoice ${f.number || "with no number"} counts now.`, async () => { await saveInvoice(i); if (m) await saveMissed(missed.filter((x) => x.path !== m.path)); await load(); }).then(back);
  })), h("div", { className: "holder" }, h("div", { className: "paper none" }, h("p", {}, m ? m.why : "An invoice that isn't in the folder.")))));
  $("view").querySelector<HTMLElement>("input")?.focus();
}

// ---- dialogs ---------------------------------------------------------------------------------------------------------

const dialog = $<HTMLDialogElement>("dialog");
const shut = () => dialog.close();
function pop(...kids: (Node | null)[]): void { dialog.replaceChildren(...kids.filter((k) => k !== null)); if (!dialog.open) dialog.showModal(); }

function part(r: Row): void {
  const amount = h("input", { id: "p-amount", type: "text", inputMode: "decimal", autocomplete: "off", maxLength: 24 }), on = h("input", { id: "p-on", type: "date", value: today(), max: today() }), say = h("p", { className: "problem", role: "alert" }), id = r.inv.id, was = r.inv;
  const save = () => {
    const n = typed(amount.value, r.cur);
    if (!n) { say.textContent = "Write the amount with its cents, like 200.00."; amount.focus(); return; }
    if (n > r.left!) { say.textContent = `That is more than the ${owed(r)} still owed.`; amount.focus(); return; }
    if (!isDay(on.value)) { say.textContent = "On which day?"; on.focus(); return; }
    shut();
    void act(`${show(n, r.cur)} noted for ${label(r)}.`, () => change(id, (i) => ({ ...i, payments: [...i.payments, { on: on.value, value: n }].sort((a, b) => (a.on < b.on ? -1 : 1)) })), () => change(id, () => was)).then(back);
  };
  amount.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });
  pop(h("h2", { id: "dialogTitle" }, `How much did ${r.customer} pay?`), h("p", {}, `${owed(r)} is still owed on ${label(r)}.`), h("div", { className: "pair" }, h("div", { className: "field" }, h("label", { for: "p-amount" }, `Amount in ${r.cur}`), amount), h("div", { className: "field" }, h("label", { for: "p-on" }, "On"), on)), say,
    h("div", { className: "foot" }, button("Cancel", shut), button("Save", save, "btn main")));
  amount.focus();
}

const drafts = new Map<string, Draft>();
let writer: Agent | undefined;
/** A reminder for everything a customer is late with. The agent words it; the app puts in the numbers; the person sends it. */
async function remind(asked: Customer): Promise<void> {
  // (another window may have marked one paid since this was drawn)
  if (!isExample()) await load().catch(() => undefined);
  const c = customers(table()).find((x) => same(x.name) === same(asked.name));
  if (!c) { news = `${asked.name} owes nothing any more.`; undo = undefined; return home(); }
  const late = c.rows.filter((r) => r.late > 0), of = late.length ? late : c.rows, me = sender();
  let tone: Tone = toneFor(of), run = 0, draft: Draft | undefined;
  const subject = h("input", { id: "r-subject", type: "text", maxLength: 300, autocomplete: "off" }), body = h("textarea", { id: "r-body", rows: 13, maxLength: 5000 }), note = h("input", { id: "r-note", type: "text", maxLength: 300, autocomplete: "off", placeholder: "They promised to pay on Friday" });
  const chips = h("div", { className: "chips", role: "group", "aria-label": "Tone" }), how = h("p", { className: "small", role: "status" }), said = h("p", { className: "small", role: "status" });
  const draw = () => { chips.replaceChildren(...(["friendly", "plain", "firm"] as const).map((t) => button(t[0]!.toUpperCase() + t.slice(1), () => { tone = t; draw(); void write(); }, "chip", { "aria-pressed": t === tone }))); };
  const fill = (d: Draft, why: string) => { draft = d; subject.value = d.subject; body.value = d.body; how.textContent = why; };
  const key = () => JSON.stringify([tone, note.value.trim(), today(), me, ...of.map((r) => [r.inv.id, r.left, r.cur, r.due, r.number, r.inv.reminded.length])]);
  async function write(): Promise<void> {
    const mine = ++run, kept = drafts.get(key()), k = key();
    said.textContent = "";
    if (kept) return fill(kept, "Worded by your agent. The app put in the numbers.");
    writer?.stop();
    fill(plainDraft(of, me, tone), "");
    if (isExample()) { how.textContent = "In the example, these are the app's own words. With your invoices, your agent words it, in the invoice's language."; return; }
    if (reading) { how.textContent = "Your agent is still reading your invoices, so these are the app's own words."; return; }
    how.textContent = "Your agent is wording it. This is the app's own draft until then.";
    body.classList.add("busy");
    const own = (writer = new Agent());
    let got: Draft | undefined;
    const out = await own.write(brief(of, me, tone, note.value), (t) => { got ??= drafted(t, of, me, note.value); });
    if (mine !== run || !dialog.open) return;
    body.classList.remove("busy");
    const untouched = draft && body.value === draft.body && subject.value === draft.subject;
    if (got) { drafts.set(k, got); if (untouched) fill(got, "Worded by your agent. The app put in the numbers."); else how.textContent = "Your agent's words are ready. Pick a tone again to use them instead of yours."; }
    else how.textContent = out.ok ? "What your agent wrote had a number of its own in it or left the invoices out, so these are the app's own words." : `${out.reason} These are the app's own words.`;
  }
  note.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void write(); } });
  const copy = (what: HTMLInputElement | HTMLTextAreaElement, name: string) => { what.focus(); what.select(); said.textContent = document.execCommand("copy") ? `${name} copied. Paste it into your mail.` : "It could not be copied. Select it and copy it yourself."; };
  const sent = () => { shut(); const day = today(), was = of.map((r) => r.inv); void act(`Noted: ${c.name} was reminded today.`, async () => { for (const r of of) await change(r.inv.id, (i) => ({ ...i, reminded: [...new Set([...i.reminded, day])].sort() })); }, async () => { for (const i of was) await change(i.id, () => i); }).then(() => (view === "home" ? home() : back())); };
  draw();
  pop(h("h2", { id: "dialogTitle" }, `A reminder for ${c.name}`), h("div", { className: "tone" }, chips, h("div", { className: "field" }, h("label", { for: "r-note" }, "Anything to work in?"), h("div", { className: "inline" }, note, button("Reword", () => void write())))), how,
    h("div", { className: "field" }, h("label", { for: "r-subject" }, "Subject"), h("div", { className: "inline" }, subject, button("Copy", () => copy(subject, "The subject is")))), h("div", { className: "field" }, h("label", { for: "r-body" }, "Message"), body), said,
    h("div", { className: "foot" }, h("span", { className: "small" }, "This app sends nothing."), button("Close", shut), button("I sent it", sent), button("Copy the message", () => copy(body, "The message is"), "btn main")));
  void write();
}
function sender(): string {
  const known = senders(all()), me = now().me ?? known.map((s) => s.key);
  return known.find((s) => s.name && me.includes(s.key))?.name ?? "";
}

// ---- start -----------------------------------------------------------------------------------------------------------

// Another window or an agent may have changed something, and a page left open sees a new day come.
let drawnOn = "";
async function fresh(): Promise<void> {
  if (document.visibilityState !== "visible" || reading || dialog.open || view !== "home" || isExample()) return;
  const was = JSON.stringify([mine, set, missed, drawnOn]);
  await load().catch(() => undefined);
  drawnOn = today();
  if (view === "home" && !dialog.open && !reading && JSON.stringify([mine, set, missed, drawnOn]) !== was) home();
}
document.addEventListener("visibilitychange", () => void fresh());
window.addEventListener("focus", () => void fresh());
setInterval(() => void fresh(), 60_000);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && view === "one" && !dialog.open) back(); });
void (async () => {
  // Loaded unseen for a tool call or a wake: those are served above, and there is nobody to draw for.
  if ((await window.lobby.surface?.().catch(() => "page")) === "background") return;
  try { await load(); } catch (e) { news = e instanceof Error ? e.message : "Your invoices could not be read."; }
  if (!mine.length) example = await sample().catch(() => undefined);
  home();
  await again();
})();
