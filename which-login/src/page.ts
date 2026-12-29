// The page: say what you want to test, and the accounts that fit come up as you type. Your agent reads the accounts out
// of the project once, can pick among them, and can say how to add one that is missing. Passwords are never kept.
import { Agent } from "./agent";
import { drop, first, keyOf, likePassword, readAccount, readAll, renew, save, shown, signinOf, type Account, type Accounts } from "./accounts";
import { $, announce, button, copier, h, many, when } from "./dom";
import { rank, tokens, type Fit } from "./find";
import { isOff, PERMISSIONS, readPlaces, type Place } from "./projects";
import { MAKE, PICK, READ, readData } from "./prompt";

const lobby = window.lobby;
const agent = new Agent();
const want = $<HTMLInputElement>("want"), list = $("list"), notice = $("notice"), start = $("start"), desk = $("desk"), verdict = $("verdict"), foot = $("foot"), top = $("top"), dialog = $<HTMLDialogElement>("edit");
let all: Accounts[] = [], places: Place[] = [];
let reading: { name: string; list: Account[] } | undefined;
type Picked = { asked: string; best: { key: string; why: string }[]; missing: string };
type Made = { asked: string; path?: string; after?: number; code?: string; run?: string; note?: string };
let picked: Picked | undefined, made: Made | undefined, working: "pick" | "make" | undefined;

function say(text: string, tone: "" | "bad" = "", ...acts: HTMLElement[]) {
  notice.hidden = !text;
  notice.className = `notice ${tone}`;
  notice.replaceChildren(h("p", {}, text), ...acts, button("Close", () => say(""), "btn quiet"));
  if (text) announce(text);
}
function refused(reason: string, again: () => void) {
  if (isOff(reason)) say("Which login? needs your agent to read the project, and that is switched off.", "", button("Allow", async () => { if (await lobby.permissions.request(PERMISSIONS).catch(() => false)) { say(""); places = await readPlaces(); draw(); again(); } }, "btn main"));
  else if (/right after a click/i.test(reason)) say("Press the button once more to start your agent.");
  else say(reason, "bad");
}
const now = () => all[0];
async function change(next: Accounts) {
  all = [next, ...all.filter((a) => a.folder !== next.folder)];
  try { await save(next); } catch { say("That couldn't be kept: this app's saved state is full. Forget a project you no longer need.", "bad"); }
  draw();
}

// --- reading a project ----------------------------------------------------------------------------------------------
async function read(folder: string) {
  const p = places.find((x) => x.folder === folder);
  if (!p || agent.busy) return;
  const run = reading = { name: p.label, list: [] as Account[] };
  say("");
  picked = made = undefined;
  const going = agent.run({ prompt: READ, data: readData(folder), project: folder }, (o) => {
    const a = readAccount(o);
    if (a && !run.list.some((x) => x.key === a.key)) run.list.push(a);
    drawReading();
  }, () => { run.list = []; });
  draw();
  const end = await going, old = all.find((a) => a.folder === folder);
  reading = undefined;
  // (a task cut short never takes accounts away)
  if (run.list.length || end.ok) {
    const r = renew(old, end.ok ? run.list : [...run.list, ...(old?.list ?? []).filter((a) => !a.mine && !run.list.some((x) => x.key === a.key))]);
    await change({ folder, name: p.label, at: Date.now(), list: r.list, hidden: old?.hidden ?? [], notes: old?.notes ?? {} });
    if (old && end.ok) say(r.fresh || r.gone ? `${[r.fresh && `${r.fresh} new`, r.gone && `${r.gone} gone`].filter(Boolean).join(", ")} since last time.` : "Nothing changed since last time.");
    else announce(`${many(r.list.length, "account")} in ${p.label}.`);
  }
  if (!end.ok && !end.stopped) refused(end.reason, () => void read(folder));
  draw();
  if (all.length) want.focus();
}

// --- the agent picks, or says how to add one ------------------------------------------------------------------------
/** What the agent is told of the accounts: what sets them apart, never where a password is. */
const listed = (a: Accounts) => shown(a).map((x, i) => JSON.stringify({ id: `a${i + 1}`, login: x.login, name: x.name, role: x.role, where: x.where, facts: x.facts, about: x.about, note: a.notes[x.key] })).join("\n");
async function pick() {
  const a = now(), asked = want.value.trim();
  if (!a || !asked || agent.busy) return;
  const accounts = shown(a);
  let got: Picked | undefined;
  picked = made = undefined; working = "pick"; say("");
  const going = agent.run({ prompt: PICK, data: `What they want to test: ${asked}\n\nThe accounts:\n${listed(a)}` }, (o) => {
    const best = (Array.isArray(o.best) ? o.best : []).flatMap((b: { id?: unknown; why?: unknown }) => { const x = accounts[Number(String(b?.id ?? "").replace(/^a/, "")) - 1]; return x ? [{ key: x.key, why: typeof b.why === "string" ? b.why.slice(0, 200) : "" }] : []; }).slice(0, 3);
    got = { asked, best, missing: typeof o.missing === "string" ? o.missing.trim().slice(0, 300) : "" };
  }, () => { got = undefined; });
  draw();
  const end = await going;
  working = undefined;
  if (!end.ok) { if (!end.stopped) refused(end.reason, () => void pick()); }
  else if (!got || (!got.best.length && !got.missing)) say("Your agent gave no answer that could be read. Try again.", "bad");
  else { picked = got; announce(got.missing ? "No account fits all of that." : "Your agent picked an account."); }
  draw();
}
async function make() {
  const a = now(), p = picked;
  if (!a || !p || agent.busy) return;
  const near = a.list.find((x) => x.key === p.best[0]?.key);
  let got: Made | undefined;
  made = undefined; working = "make"; say("");
  const text = (v: unknown, most: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, most) : undefined);
  const going = agent.run({ prompt: MAKE, data: `${readData(a.folder)}\nWhat they want to test: ${p.asked}\nWhat the closest account lacks: ${p.missing}\n${near ? `The closest account: ${JSON.stringify({ login: near.login, where: near.where, facts: near.facts, path: near.path, line: near.line })}` : ""}`, project: a.folder }, (o) => {
    const code = text(o.code, 6000), path = text(o.path, 300), run = text(o.run, 300), note = text(o.note, 400);
    if (code || note) got = { asked: p.asked, ...(code ? { code } : {}), ...(path ? { path } : {}), ...(Number.isInteger(o.after) ? { after: o.after as number } : {}), ...(run ? { run } : {}), ...(note ? { note } : {}) };
  }, () => { got = undefined; });
  draw();
  const end = await going;
  working = undefined;
  if (!end.ok) { if (!end.stopped) refused(end.reason, () => void make()); }
  else if (!got) say("Your agent gave no answer that could be read. Try again.", "bad");
  else { made = got; announce("How to add it is ready."); }
  draw();
}

// --- drawing --------------------------------------------------------------------------------------------------------
function row(f: Fit, a: Accounts, best?: { why: string }): HTMLElement {
  const x = f.account, note = a.notes[x.key], at = x.path ? `${x.path}${x.line ? `:${x.line}` : ""}` : "";
  const signin = x.signin && (x.signin.startsWith("https:") ? button("Open sign-in", () => void lobby.openLink(x.signin!), "link", { title: x.signin }) : copier(x.signin, "Copy sign-in address", "Copied", "link"));
  return h("li", { className: `account${best ? " best" : ""}`, "data-key": x.key },
    h("div", { className: "who" }, h("p", { className: "login" }, x.login), h("p", { className: "small" }, [x.name, x.role, x.where].filter(Boolean).join(", "))),
    copier(x.login, "Copy login", "Copied", `btn${best ? " main" : ""}`),
    !!best?.why && h("p", { className: "why" }, best.why),
    x.facts.length > 0 && h("ul", { className: "facts" }, ...x.facts.map((t) => h("li", { className: f.hit.has(t) ? "hit" : "" }, t))),
    !!x.about && h("p", { className: "about" }, x.about),
    !!note && h("p", { className: "note" }, h("b", {}, "Your note: "), note),
    h("p", { className: "small line" }, h("span", {}, x.password ? `Password: ${x.password}` : "Where its password is kept isn't known"), !!at && h("span", { className: "mono" }, at), signin,
      button(x.mine ? "Edit" : note ? "Edit note" : "Add a note", () => edit(x), "link"),
      button(x.mine ? "Remove" : "Hide", () => void hide(x), "link")));
}
async function hide(x: Account) {
  const a = now()!;
  await change(x.mine ? { ...a, list: a.list.filter((y) => y.key !== x.key) } : { ...a, hidden: [...a.hidden, x.key] });
  say(`${x.login} is ${x.mine ? "removed" : "hidden"}.`, "", button("Undo", () => { say(""); void change(a); }));
}
function drawList() {
  const a = now();
  if (!a || reading) { list.replaceChildren(); verdict.replaceChildren(); return; }
  const q = want.value.trim(), fits = rank(q, shown(a), a.notes), asked = picked && picked.asked === q ? picked : undefined;
  const kids: HTMLElement[] = [];
  if (asked) {
    const best = asked.best.flatMap((b) => { const f = fits.find((x) => x.account.key === b.key); return f ? [row(f, a, b)] : []; });
    kids.push(...best);
    const rest = fits.filter((f) => !asked.best.some((b) => b.key === f.account.key));
    if (rest.length) kids.push(h("li", { className: "rest" }, h("details", {}, h("summary", {}, `The other ${many(rest.length, "account")}`), h("ul", { className: "accounts" }, ...rest.map((f) => row(f, a))))));
  } else {
    const useful = q && tokens(q).length ? fits.filter((f) => f.score > 0) : fits, full = useful.filter((f) => f.all), show = full.length ? full : useful;
    kids.push(...show.map((f) => row(f, a)));
    const rest = fits.filter((f) => !show.includes(f));
    if (q && rest.length && show.length) kids.push(h("li", { className: "rest" }, h("details", {}, h("summary", {}, `${many(rest.length, "account")} that ${rest.length === 1 ? "doesn't" : "don't"} fit`), h("ul", { className: "accounts" }, ...rest.map((f) => row(f, a))))));
  }
  list.replaceChildren(...kids);
  drawVerdict(q, fits, asked);
}
function drawVerdict(q: string, fits: Fit[], asked?: Picked) {
  const kids: (HTMLElement | false)[] = [], full = fits.filter((f) => f.all).length, near = fits[0]?.score ? fits[0] : undefined;
  const help = button("Ask your agent to pick", () => void pick(), "btn", { disabled: agent.busy });
  if (working) kids.push(h("p", { className: "working", role: "status" }, working === "pick" ? "Your agent is going through the accounts…" : "Your agent is looking at how the project makes its accounts…"), button("Stop", () => agent.stop(), "btn quiet"));
  else if (asked) {
    kids.push(h("p", {}, asked.missing ? h("b", {}, asked.best.length ? "No account fits all of it. " : "No account comes close. ") : h("b", {}, "Your agent's pick"), asked.missing));
    if (asked.missing && !made) kids.push(button("Show how to add one", () => void make(), "btn", { disabled: agent.busy }));
  } else if (q && fits.length) {
    kids.push(h("p", {}, full ? `${many(full, "account")} ${full === 1 ? "has" : "have"} all of that.` : near ? `No account has all of that. The first is the closest, without “${near.lacks.join("”, “")}”.` : "Nothing in the list mentions that."), help);
  }
  if (made && asked) kids.push(h("section", { className: "made" }, h("h2", {}, "How to add one"), !!made.note && h("p", {}, made.note),
    !!made.code && h("div", {}, h("p", { className: "small" }, made.path ? `In ${made.path}${made.after ? `, after line ${made.after}` : ""}` : "The lines to add"), h("pre", {}, made.code), copier(made.code, "Copy the lines", "Copied", "link")),
    !!made.run && h("div", {}, h("p", { className: "small" }, "Then run"), h("pre", {}, made.run), copier(made.run, "Copy the command", "Copied", "link"))));
  verdict.replaceChildren(...kids.filter((k): k is HTMLElement => !!k));
  verdict.hidden = !verdict.childElementCount;
}
function drawReading() {
  const n = document.getElementById("count"), l = document.getElementById("found");
  if (!reading || !n || !l) return;
  n.textContent = reading.list.length ? `${many(reading.list.length, "account")} found so far` : "Your agent is reading the seeds, the tests and the docs…";
  l.replaceChildren(...reading.list.slice(-6).reverse().map((a) => h("li", {}, h("b", {}, a.login), " ", h("span", { className: "small" }, a.facts.slice(0, 2).join(", ")))));
}
function drawStart() {
  start.hidden = all.length > 0 && !reading;
  desk.hidden = !start.hidden;
  if (start.hidden) return;
  if (reading) {
    start.replaceChildren(h("h1", {}, `Reading ${reading.name}`), h("p", { className: "lead", id: "count", role: "status" }), h("ul", { id: "found" }), h("div", { className: "acts" }, button("Stop", () => agent.stop())));
    return drawReading();
  }
  const which = h("select", { "aria-label": "Project" }, ...places.map((p) => h("option", { value: p.folder }, p.label)));
  start.replaceChildren(h("h1", {}, "Say what you want to test. Get the account that fits."),
    h("p", { className: "lead" }, "Your agent lists the test accounts in your project's seeds, tests and docs, with what makes each one different. After that you search them as you type."),
    places.length ? h("div", { className: "acts" }, which, button("Read this project", () => void read(which.value), "btn main"))
      : h("div", { className: "acts" }, button("Show my projects", async () => { await lobby.permissions.request(PERMISSIONS).catch(() => false); places = await readPlaces(); draw(); if (!places.length) say("No projects yet. One shows up here once an agent has worked in it with Lobby open."); }, "btn main")),
    h("p", { className: "small" }, "It never keeps a password, only where yours is written down."));
}
function drawFrame() {
  const a = now();
  if (!a) return;
  top.replaceChildren(all.length > 1 ? h("select", { "aria-label": "Project", onchange: (e: Event) => { const f = (e.target as HTMLSelectElement).value, x = all.find((y) => y.folder === f)!; all = [x, ...all.filter((y) => y !== x)]; picked = made = undefined; void first(f); draw(); } }, ...all.map((x) => h("option", { value: x.folder, selected: x === a }, x.name))) : h("span", { className: "small" }, a.name));
  const others = places.filter((p) => !all.some((x) => x.folder === p.folder));
  const more = h("select", { "aria-label": "Another project" }, ...others.map((p) => h("option", { value: p.folder }, p.label)));
  foot.replaceChildren(h("span", { className: "small" }, `${many(shown(a).length, "account")}, read ${when(a.at)}`),
    button("Add one by hand", () => edit(), "link"),
    places.some((p) => p.folder === a.folder) ? button("Read again", () => void read(a.folder), "link", { disabled: agent.busy }) : "",
    a.hidden.length ? button(`Show ${a.hidden.length} hidden`, () => void change({ ...a, hidden: [] }), "link") : "",
    button("Forget this project", async () => { await drop(a.folder).catch(() => undefined); all = all.filter((x) => x !== a); draw(); say(`The accounts of ${a.name} are gone from this app.`, "", button("Undo", () => { say(""); void change(a); })); }, "link"),
    ...(others.length ? [h("span", { className: "grow" }), more, button("Read this project too", () => void read(more.value), "btn", { disabled: agent.busy })] : []));
}
function draw() { drawStart(); drawFrame(); drawList(); }

// --- adding one by hand ---------------------------------------------------------------------------------------------
/** A form for an account of the person's own, or for a note on one the agent found. */
function edit(x?: Account) {
  const a = now();
  if (!a) return;
  const problem = h("p", { className: "problem", role: "alert" });
  const field = (label: string, value: string, hint = "", props: Record<string, unknown> = {}) => { const input = h("input", { type: "text", value, placeholder: hint, spellcheck: false, autocomplete: "off", ...props }); return { input, el: h("label", {}, h("span", {}, label), input) }; };
  const close = () => dialog.close();
  // (Lobby's sandbox sends no form, not even to a handler of the page's own, so this is one in looks only)
  const form = (send: () => void, label: string, ...kids: (Node | string)[]) => h("div", { className: "form", role: "form", onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); send(); } } },
    ...kids, h("div", { className: "acts" }, button(label, send, "btn main"), button("Cancel", close, "btn quiet")));
  if (x && !x.mine) {
    const note = field("Your note", a.notes[x.key] ?? "", "Used in the Friday demo, don't change it", { maxLength: 200 });
    dialog.replaceChildren(form(() => { const notes = { ...a.notes }, t = note.input.value.trim(); if (t) notes[x.key] = t; else delete notes[x.key]; close(); void change({ ...a, notes }); }, "Save",
      h("h2", {}, x.login), note.el));
  } else {
    const login = field("Login", x?.login ?? "", "ana@acme.test"), role = field("Role", x?.role ?? "", "Admin"), where = field("Where", x?.where ?? "", "Staging");
    const facts = field("What makes it different", x?.facts.join(", ") ?? "", "trial expired, 2 companies"), kept = field("Where its password is kept", x?.password ?? "", "The team vault, under Staging"), signin = field("Sign-in address", x?.signin ?? "", "https://staging.acme.dev/login");
    dialog.replaceChildren(form(() => {
      if (!login.input.value.trim()) { problem.textContent = "It needs a login."; login.input.focus(); return; }
      if (likePassword(kept.input.value)) { problem.textContent = "That looks like the password itself. Say where it is kept instead."; kept.input.focus(); return; }
      if (signin.input.value.trim() && !signinOf(signin.input.value.trim())) { problem.textContent = "The sign-in address has to start with http:// or https://."; signin.input.focus(); return; }
      const made = readAccount({ login: login.input.value.replace(/\s+/g, ""), role: role.input.value, where: where.input.value || "Staging", facts: facts.input.value.split(","), password: kept.input.value, signin: signin.input.value.trim() });
      if (!made) { problem.textContent = "That login can't be used."; return; }
      const next: Account = { ...made, key: keyOf(made.login, made.where), mine: true };
      close();
      void change({ ...a, list: [next, ...a.list.filter((y) => y.key !== next.key && y.key !== x?.key)], hidden: a.hidden.filter((k) => k !== next.key) });
    }, x ? "Save" : "Add", h("h2", {}, x ? "Edit this account" : "Add an account"), login.el, h("div", { className: "two" }, role.el, where.el), facts.el, kept.el, signin.el, problem));
  }
  dialog.showModal();
  dialog.querySelector("input")!.focus();
}

want.addEventListener("input", () => { if (picked && picked.asked !== want.value.trim()) made = undefined; drawList(); });
want.addEventListener("keydown", (e) => { if (e.key === "Enter") void pick(); });
addEventListener("pagehide", () => agent.stop());
document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible" && !agent.busy && !dialog.open) { places = await readPlaces(); drawFrame(); } });
[all, places] = await Promise.all([readAll(), readPlaces()]);
draw();
if (all.length) want.focus();
