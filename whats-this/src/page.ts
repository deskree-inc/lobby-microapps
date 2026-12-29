// The page: a place to paste, what each value in it is, and the guide behind the answers. What is pasted is looked up
// here, on this computer, and never kept; it goes to the agent only when the person asks about it.
import { Agent } from "./agent";
import { $, announce, button, copier, h, many, when } from "./dom";
import { dropGuide, learn, readGuides, readKind, renew, saveGuide, type Guide, type Kind } from "./guide";
import { address, filled, look, madeAt, type Could, type Find, type Result } from "./match";
import { isOff, PERMISSIONS, readPlaces, type Place } from "./projects";
import { ASK, askData, LEARN, projectData } from "./prompt";

const lobby = window.lobby;
const agent = new Agent();
const box = $<HTMLTextAreaElement>("paste"), mirror = $("mirror"), answers = $("answers"), notice = $("notice"), start = $("start"), desk = $("desk"), panel = $("guide");
let guides: Guide[] = [], places: Place[] = [], result: Result = { finds: [], unknown: [], cut: false };
let filter = "";                                     // what the person typed over the guide's list
let reading: { folder: string; name: string; kinds: Kind[]; left: number } | undefined;
type Asked = { value: string; state: "asking" | "none" | "failed"; text?: string };
const asked = new Map<string, Asked>();              // by value, for as long as the page is open
let told = "";

// --- notices --------------------------------------------------------------------------------------------------------
function say(text: string, tone: "" | "bad" = "", ...acts: HTMLElement[]) {
  notice.hidden = !text;
  notice.className = `notice ${tone}`;
  notice.replaceChildren(h("p", {}, text), ...acts, button("Close", () => say(""), "btn quiet"));
  if (text) announce(text);
}
/** Why a task didn't start, with Lobby's own dialog when a switch is off. */
function refused(reason: string, again: () => void) {
  if (isOff(reason)) say("What's this? needs your agent to read the project, and that is switched off.", "", button("Allow", async () => { if (await lobby.permissions.request(PERMISSIONS).catch(() => false)) { say(""); places = await readPlaces(); draw(); again(); } }, "btn main"));
  else if (/right after a click/i.test(reason)) say("Press the button once more to start your agent.");
  else say(reason, "bad");
}

// --- reading a project ----------------------------------------------------------------------------------------------
async function read(folder: string) {
  const place = places.find((p) => p.folder === folder);
  if (!place || agent.busy) return;
  const now = reading = { folder, name: place.label, kinds: [], left: 0 } as NonNullable<typeof reading>;
  say("");
  const run = agent.run({ prompt: LEARN, data: projectData(folder), project: folder }, (o) => {
    const k = readKind(o);
    if (!k) now.left++;
    else if (!now.kinds.some((x) => x.key === k.key)) now.kinds.push(k);
    drawReading();
  }, () => { now.kinds = []; now.left = 0; });
  draw();
  const end = await run;
  reading = undefined;
  if (now.kinds.length) {
    const old = guides.find((g) => g.folder === folder);
    // A task cut short keeps what it found, and never replaces a longer guide.
    const kinds = end.ok || !old ? renew(old, now.kinds) : renew({ ...old, kinds: old.kinds.map((k) => ({ ...k, asked: k.asked ?? old.at })) }, now.kinds);
    const guide: Guide = { folder, name: place.label, at: Date.now(), kinds, left: now.left };
    try { await saveGuide(guide); } catch { say("The guide couldn't be kept: this app's saved state is full. Forget a project you no longer need.", "bad"); }
    guides = [guide, ...guides.filter((g) => g.folder !== folder)];
    announce(`The guide to ${place.label} is ready, with ${many(kinds.length, "kind")}.`);
  }
  if (!end.ok && !end.stopped) refused(end.reason, () => void read(folder));
  else if (!now.kinds.length && end.ok) say(`Your agent found no ids or codes in ${place.label}.`);
  search();
  draw();
  if (guides.length && !box.value) box.focus();
}

// --- asking about one value -----------------------------------------------------------------------------------------
async function ask(value: string, from: number, folder: string) {
  const guide = guides.find((g) => g.folder === folder);
  if (!guide || agent.busy) return;
  const text = box.value, a = text.lastIndexOf("\n", from - 1) + 1, b = text.indexOf("\n", from);
  // Only the line it stands in goes along, and no more than some 200 characters each side.
  const around = text.slice(Math.max(a, from - 200), Math.min(b < 0 ? text.length : b, from + value.length + 200));
  asked.set(value, { value, state: "asking" });
  let kind: Kind | undefined, none = "";
  const run = agent.run({ prompt: ASK, data: askData(folder, value, around), project: folder }, (o) => {
    if (o.none === true) { none = typeof o.means === "string" ? o.means.slice(0, 400) : ""; kind = undefined; return; }
    const k = readKind(o);
    if (k) kind = { ...k, asked: Date.now(), ...(o.sure === true ? {} : { guess: true as const }) };
  }, () => { kind = undefined; none = ""; });
  drawAnswers();
  const end = await run;
  if (!end.ok) { asked.delete(value); if (!end.stopped) refused(end.reason, () => void ask(value, from, folder)); drawAnswers(); return; }
  if (!kind) { asked.set(value, { value, state: none ? "none" : "failed", text: none }); drawAnswers(); return; }
  const now = guides.find((g) => g.folder === folder) ?? guide, next = { ...now, kinds: learn(now.kinds, kind) };
  // Its shape has to fit the value it was asked about; if it doesn't, it is said but not learned.
  if (!look(value, [{ ...next, kinds: [kind] }]).finds.some((f) => f.value === value)) { asked.set(value, { value, state: "none", text: `${kind.name}: ${kind.means}` }); drawAnswers(); return; }
  await saveGuide(next).catch(() => undefined);
  guides = guides.map((g) => (g === now ? next : g));
  asked.delete(value);
  search();
  draw();
}
async function remove(guide: Guide, kind: Kind) {
  const next = { ...guide, kinds: guide.kinds.filter((k) => k.key !== kind.key) };
  await saveGuide(next).catch(() => undefined);
  guides = guides.map((g) => (g.folder === guide.folder ? next : g));
  search();
  draw();
  say(`${kind.name} is out of the guide.`, "", button("Undo", async () => { await saveGuide(guide).catch(() => undefined); guides = guides.map((g) => (g.folder === guide.folder ? guide : g)); say(""); search(); draw(); }));
}

// --- the paste box --------------------------------------------------------------------------------------------------
function search() {
  result = look(box.value, guides);
  // The same text again, behind the box, with each value found underlined.
  const spans = [...result.finds.map((f) => ({ ...f, cls: f.sure ? "sure" : "maybe" })), ...result.unknown.map((u) => ({ ...u, cls: "unknown" }))].sort((a, b) => a.from - b.from);
  let at = 0;
  const kids: (Node | string)[] = [];
  for (const s of spans) { kids.push(box.value.slice(at, s.from), h("mark", { className: s.cls }, box.value.slice(s.from, s.to))); at = s.to; }
  kids.push(`${box.value.slice(at)}\n`);
  mirror.replaceChildren(...kids);
  desk.classList.toggle("one", !!box.value.trim() && !/\s/.test(box.value.trim()) && box.value.trim().length <= 60);
  measure();
  $("clear").hidden = !box.value;
  drawAnswers();
}

// --- answers --------------------------------------------------------------------------------------------------------
type Group = { value: string; from: number; times: number; find: Find };
function groups(): Group[] {
  const out = new Map<string, Group>();
  for (const f of result.finds) {
    const key = `${f.value}|${f.could.map((c) => c.kind.key).join("|")}`, g = out.get(key);
    if (g) g.times++; else out.set(key, { value: f.value, from: f.from, times: 1, find: f });
  }
  // Ids first, then codes, each in the order of the text; what is unsure after what is sure.
  const rank = (g: Group) => (g.find.could[0]!.kind.kind === "id" ? 0 : 2) + (g.find.sure ? 0 : 1);
  return [...out.values()].sort((a, b) => rank(a) - rank(b) || a.from - b.from);
}
const short = (v: string, n = 64) => (v.length > n ? `${v.slice(0, n - 13)}…${v.slice(-12)}` : v);

function fact(label: string, ...kids: (Node | string | false)[]) { return h("div", { className: "fact" }, h("dt", {}, label), h("dd", {}, ...kids)); }
function detail(c: Could, value: string, folded = false): HTMLElement {
  const k = c.kind, made = k.kind === "id" ? madeAt(value) : undefined, facts: HTMLElement[] = [];
  if (k.path) {
    const at = `${k.path}${k.line ? `:${k.line}` : ""}`;
    facts.push(fact(k.kind === "id" ? "Made in" : "Defined in", h("span", { className: "mono" }, at), copier(at, "Copy", "Copied", "link"), !!k.code && h("code", {}, k.code)));
  }
  if (made) facts.push(fact("Made on", `${new Date(made).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" })}, going by the id itself`));
  if (c.by) facts.push(fact("Known by", h("span", { className: "mono" }, c.by), " next to it"));
  if (k.find) { const q = filled(k.find, value); facts.push(fact("Look it up", h("code", {}, q), copier(q, "Copy", "Copied", "link"))); }
  if (guides.length > 1) facts.push(fact("Project", c.guide.name));
  return h("div", {}, h("p", { className: "means" }, k.means), !!k.secret && h("p", { className: "secret" }, "This value lets someone in. If it was in a log or a chat, change it."),
    !!k.guess && h("p", { className: "small" }, "Your agent's best guess: the code doesn't show it for sure."), facts.length > 0 && (folded ? h("details", { className: "more" }, h("summary", {}, "Where it's made and how to look it up"), h("dl", {}, ...facts)) : h("dl", {}, ...facts)));
}
function acts(c: Could, value: string, from: number, few: boolean): HTMLElement {
  const url = c.kind.open && c.kind.kind === "id" ? address(c.kind.open, value) : undefined;
  return h("div", { className: "acts" },
    !!url && button(`Open on ${new URL(url).host}`, () => void lobby.openLink(url).then((ok) => { if (!ok) say("Lobby couldn't open that page.", "bad"); }), few ? "btn main" : "btn", { title: url }),
    !c.kind.secret && button("Ask your agent", () => void ask(value, from, c.guide.folder), "btn quiet", { disabled: agent.busy, title: "Has your agent look for this value in the code" }),
    button("Not right? Remove it", () => void remove(c.guide, c.kind), "btn quiet"));
}
/** `few`: with one or two answers each shows all it knows; with more, the names come first. */
function card(g: Group, few: boolean, alone: boolean): HTMLElement {
  const top = g.find.could[0]!, value = !(alone && box.value.trim() === g.value) && h("p", { className: "value mono", title: g.value }, short(g.value), g.times > 1 && h("span", { className: "times" }, `${g.times} times`));
  const busy = asked.get(g.value)?.state === "asking" && h("p", { className: "small working", role: "status" }, "Your agent is looking in the code…");
  if (g.find.sure) return h("article", { className: `card ${top.kind.kind}`, "data-value": g.value }, value, h("h2", {}, top.kind.name, h("span", { className: "tag" }, top.kind.kind === "id" ? "id" : "code")), detail(top, g.value, !few), busy, acts(top, g.value, g.from, few));
  // Several kinds look like this and nothing next to it tells them apart.
  const most = 6, more = g.find.could.length - most;
  return h("article", { className: "card maybe", "data-value": g.value }, value, h("h2", {}, `One of ${g.find.could.length} kinds that look the same`),
    h("p", { className: "small" }, "Paste it with the words around it, such as the field's name, and it can say which."),
    h("div", { className: "could" }, ...g.find.could.slice(0, most).map((c) => h("details", {}, h("summary", {}, h("b", {}, c.kind.name), h("span", { className: "small" }, c.kind.means)), detail(c, g.value)))),
    more > 0 && h("p", { className: "small" }, `And ${many(more, "more kind")} in the guide.`), busy,
    h("div", { className: "acts" }, button("Ask your agent", () => void ask(g.value, g.from, top.guide.folder), "btn", { disabled: agent.busy })));
}
function stranger(u: { value: string; from: number }): HTMLElement {
  const a = asked.get(u.value);
  const value = h("p", { className: "value mono", title: u.value }, short(u.value));
  if (a?.state === "asking") return h("article", { className: "card unknown" }, value, h("p", { className: "small working", role: "status" }, "Your agent is looking in the code…"), h("div", { className: "acts" }, button("Stop", () => agent.stop(), "btn quiet")));
  if (a) return h("article", { className: "card unknown" }, value, h("h2", {}, a.state === "none" ? "Not made by this project" : "No answer"), h("p", { className: "means" }, a.text || "Your agent gave no answer that could be read. Try again."),
    h("div", { className: "acts" }, button("Ask again", () => { asked.delete(u.value); void ask(u.value, u.from, guides[0]!.folder); }, "btn quiet", { disabled: agent.busy })));
  const which = guides.length > 1 ? h("select", { "aria-label": "Project to look in" }, ...guides.map((g) => h("option", { value: g.folder }, g.name))) : undefined;
  return h("article", { className: "card unknown" }, value, h("p", { className: "small" }, "Not in the guide. Your agent can look for it in the code, and the guide learns the answer."),
    h("div", { className: "acts" }, which, button("Ask your agent", () => void ask(u.value, u.from, which?.value ?? guides[0]!.folder), "btn", { disabled: agent.busy })));
}
function drawAnswers() {
  const all = groups(), kids: (HTMLElement | false)[] = [];
  if (box.value.trim() && guides.length) {
    const n = all.length + result.unknown.length;
    kids.push(...all.map((g) => card(g, n < 3, n === 1)), ...result.unknown.map(stranger));
    if (!all.length && !result.unknown.length) kids.push(h("p", { className: "none" }, "Nothing here looks like an id or a code."));
    if (result.cut) kids.push(h("p", { className: "none" }, "Only the first 20,000 characters were looked at."));
  }
  answers.classList.toggle("single", kids.length === 1);
  answers.replaceChildren(...kids.filter((k): k is HTMLElement => !!k));
  const now = !kids.length ? "" : `${many(all.length, "value")} known, ${result.unknown.length} not known.`;
  if (now !== told) { told = now; if (now) announce(now); }
}

// --- the guide ------------------------------------------------------------------------------------------------------
function picker(id: string): HTMLSelectElement {
  return h("select", { id, "aria-label": "Project" }, ...places.map((p) => h("option", { value: p.folder }, p.label)));
}
function drawReading() {
  const el = document.getElementById("found");
  if (el && reading) el.replaceChildren(...reading.kinds.slice(-8).reverse().map((k) => h("li", {}, h("b", {}, k.name), " ", h("span", { className: "mono small" }, k.example ?? k.shapes[0]!))));
  const n = document.getElementById("count");
  if (n && reading) n.textContent = reading.kinds.length ? `${many(reading.kinds.length, "kind")} found so far` : "Your agent is reading the code…";
}
function drawStart() {
  start.hidden = guides.length > 0 && !reading;
  desk.hidden = !start.hidden;
  if (start.hidden) return;
  if (reading) {
    start.replaceChildren(h("h1", {}, `Reading ${reading.name}`), h("p", { className: "lead", id: "count", role: "status" }), h("ul", { id: "found" }), h("div", { className: "acts" }, button("Stop", () => agent.stop())));
    return drawReading();
  }
  const pick = picker("first");
  start.replaceChildren(h("h1", {}, "Paste an id. See what it is."),
    h("p", { className: "lead" }, "Your agent reads a project once and makes a guide to its ids and error codes. After that, paste one from a log, a ticket or a chat, and the answer comes at once."),
    places.length ? h("div", { className: "acts" }, pick, button("Read this project", () => void read(pick.value), "btn main"))
      : h("div", { className: "acts" }, button("Show my projects", async () => { await lobby.permissions.request(PERMISSIONS).catch(() => false); places = await readPlaces(); draw(); if (!places.length) say("No projects yet. One shows up here once an agent has worked in it with Lobby open."); }, "btn main")),
    h("p", { className: "small" }, "What you paste is looked up on this computer and never kept. Your agent sees a value only when you ask it to look."));
}
function drawGuide() {
  if (!guides.length) { panel.replaceChildren(); return; }
  const others = places.filter((p) => !guides.some((g) => g.folder === p.folder));
  const list = h("div", { className: "kinds" });
  const fill = () => {
    const q = filter.trim().toLowerCase();
    list.replaceChildren(...guides.map((g) => {
      const kinds = g.kinds.filter((k) => !q || `${k.name} ${k.means} ${k.labels.join(" ")} ${k.shapes.join(" ")}`.toLowerCase().includes(q));
      return h("section", {}, h("header", {}, h("h3", {}, g.name), h("span", { className: "small" }, `${many(g.kinds.length, "kind")}, read ${when(g.at)}`),
        h("span", { className: "grow" }),
        places.some((p) => p.folder === g.folder) && button("Read again", () => void read(g.folder), "link", { disabled: agent.busy }),
        button("Forget", async () => { await dropGuide(g.folder).catch(() => undefined); guides = guides.filter((x) => x !== g); search(); draw(); say(`The guide to ${g.name} is gone.`, "", button("Undo", async () => { await saveGuide(g).catch(() => undefined); guides = await readGuides(); say(""); search(); draw(); })); }, "link")),
      ...(["id", "code"] as const).map((kind) => { const some = kinds.filter((k) => k.kind === kind); return some.length > 0 && h("ul", { "aria-label": kind === "id" ? "Ids" : "Codes" }, ...some.map((k) => h("li", {}, h("b", {}, k.name), k.kind === "id" && h("span", { className: "mono small" }, k.example ?? k.shapes[0]!), h("span", { className: "small" }, k.means), k.path && h("span", { className: "mono small dim" }, `${k.path}${k.line ? `:${k.line}` : ""}`)))); }),
      !kinds.length && h("p", { className: "small" }, "Nothing in this guide fits that."));
    }));
  };
  fill();
  const pick = h("select", { "aria-label": "Another project" }, ...others.map((p) => h("option", { value: p.folder }, p.label)));
  panel.replaceChildren(h("summary", {}, `The guide: ${many(guides.reduce((n, g) => n + g.kinds.length, 0), "kind")} of ids and codes`),
    h("div", { className: "tools" }, h("input", { type: "search", placeholder: "Find in the guide", value: filter, "aria-label": "Find in the guide", oninput: (e: Event) => { filter = (e.target as HTMLInputElement).value; fill(); } }),
      others.length > 0 && h("div", { className: "acts" }, pick, button("Read this project too", () => void read(pick.value), "btn", { disabled: agent.busy }))), list);
}
function draw() { drawStart(); drawGuide(); drawAnswers(); measure(); }
/** Makes the box as high as its text. (It can only be measured while it shows.) */
function measure() {
  if (desk.hidden) return;
  box.style.height = "auto";
  box.style.height = `${Math.min(box.scrollHeight, Math.round(innerHeight * 0.42))}px`;
  mirror.scrollTop = box.scrollTop;
}

box.addEventListener("input", search);
box.addEventListener("scroll", () => { mirror.scrollTop = box.scrollTop; });
// Putting the caret in a value brings up its card.
box.addEventListener("click", () => {
  const at = box.selectionStart, f = result.finds.find((x) => x.from <= at && at <= x.to);
  const el = f && [...answers.querySelectorAll<HTMLElement>("[data-value]")].find((c) => c.dataset.value === f.value);
  if (!el || result.finds.length < 2) return;
  el.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  for (const c of answers.querySelectorAll(".here")) c.classList.remove("here");
  el.classList.add("here");
});
$("clear").addEventListener("click", () => { box.value = ""; search(); box.focus(); });
addEventListener("pagehide", () => agent.stop());
document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible" && !agent.busy) { places = await readPlaces(); await take(); } });

/** What the widget handed over, taken out of the state as soon as it is read. */
async function take() {
  const from = await lobby.state.get("hand").catch(() => undefined) as { text?: unknown; at?: unknown } | undefined;
  if (!from) return;
  await lobby.state.remove("hand").catch(() => undefined);
  if (typeof from.text === "string" && typeof from.at === "number" && Date.now() - from.at < 60_000) { box.value = from.text; search(); }
}
[guides, places] = await Promise.all([readGuides(), readPlaces()]);
draw();
await take();
if (guides.length) box.focus();
