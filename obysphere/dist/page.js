// Obysphere's page: one Sphere at a time. The sidebar names the Sphere and lists its pages, channels and people;
// the column beside it shows the Inbox, Activity (the grid and every ask), Files, the audit log, a conversation, or
// one of the settings pages in settings.js. Everything it shows comes from data.js, and every piece of text goes on
// the page as text, never as markup.
import { spheres, open, decide, send, set, join, auditPage, exportAudit, writesSoFar, Unreachable } from "./data.js";

import { $, $$, el, icon, press, rockIn, button, toggle } from "./dom.js";
import { drawSettings, drawYou, drawAdmin } from "./settings.js";

const ed = $("#ed"), sendButton = $("#send");
let sphere;                       // the Sphere on show
let section = "inbox";            // which page of it
let chatId = null;                // the conversation open, when section is "chat"
let range = "today";              // Activity's range
let pick = null;                  // Activity's filter: null, one Oby's id, or "from>to" for a pair

// Someone no longer in the Sphere still has a name and a grey rock wherever their old messages show.
const person = (id) => sphere.people.find((p) => p.id === id) ?? { id, name: id, handle: id, color: "#8a8f98", online: false };
const channel = (id) => sphere.channels.find((c) => c.id === id);
const nameOf = (id, inside = false) => (id === "you" && inside ? "you" : person(id).name);
const owned = (name) => `${name}'s Oby`;
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

// An Oby: the page's rock, in its owner's colour.
const rock = (id, cls = "") => rockIn(person(id).rock ?? person(id).color, cls);
const state = (cls, text) => el("span", { class: `o-status ${cls}` }, el("span", { class: "c-dot" }), text);
const STATES = { working: ["is-working", "Working"], waiting: ["is-waiting", "Waiting for you"], late: ["is-waiting", "No answer"] };
const stateOf = (ask) => (STATES[ask.state] ? state(...STATES[ask.state]) : el("span", { class: "o-time", text: ask.at }));
const none = (text) => el("div", { class: "x-set o-none", text });
// A row of a list: what leads it, its label and the line under it, then what trails it.
const row = (attrs, lead, label, detail, ...trail) =>
  el("div", { ...attrs, class: `x-set ${attrs.class ?? ""}`.trim() }, lead, el("div", { class: "grow" }, el("div", { class: "l" }, label), detail && el("div", { class: "d", text: detail })), trail);

// ── Which page shows ────────────────────────────────────────────────────────────────────────────────────────────

const DRAW = { nooby: drawNoOby, welcome: drawWelcome, inbox: drawInbox, activity: drawActivity, files: drawFiles, chat: drawChat, settings: () => drawSettings(sphere), admin: () => drawAdmin(sphere), you: () => drawYou(sphere), audit: drawAudit };

function show(next, chat = null) {
  if (next !== section || chat !== chatId) { ed.textContent = ""; sendButton.classList.remove("ready"); }
  section = next;
  chatId = chat;
  DRAW[section]();
  for (const s of $$("#main > [data-s]")) s.hidden = s.dataset.s !== section;
  if (section === "chat") tuck();
  jumpShown();
  railDrawn();
  $("#main").classList.toggle("is-chat", section === "chat");
  document.body.classList.toggle("is-bare", section === "nooby");
  drawSide();
  // A conversation opens at its newest message; every other page at its top.
  $("#main").scrollTop = section === "chat" ? $("#main").scrollHeight : 0;
}

// ── The sidebar ─────────────────────────────────────────────────────────────────────────────────────────────────

let joined = [];                  // the Spheres you have joined
let menuOpen = null;               // the menu open: "spheres", "me" or null

function drawSide() {
  if (!sphere) return;
  const at = (s, chat = null) => section === s && chatId === chat;
  const page = (s, lead, label, trail) =>
    el("button", { type: "button", class: `c-row${at(s) ? " on" : ""}`, on: { click: () => show(s) } }, lead, el("span", { class: "grow", text: label }), trail);
  const talk = (id, lead, label, trail, cls = "") =>
    el("button", { type: "button", class: `c-row ${cls}${at("chat", id) ? " on" : ""}`.trim(), on: { click: () => show("chat", id) } }, lead, el("span", { class: "grow", text: label }), trail);
  const waiting = sphere.waiting.filter((w) => !w.done).length;

  $("#side").replaceChildren(...[
    el("div", { class: "o-switch" },
      el("button", { type: "button", class: "c-row o-sphere", "aria-haspopup": "menu", "aria-expanded": String(menuOpen === "spheres"), on: { click: (e) => { e.stopPropagation(); menu("spheres"); } } },
        el("span", { class: "grow", text: sphere.name }), icon("updown")),
      el("div", { class: "c-menu", role: "menu", hidden: menuOpen !== "spheres" },
        joined.map((s) => el("button", { type: "button", class: "mi", role: "menuitemradio", "aria-checked": String(s.id === sphere.id), on: { click: () => enter(s.id) } },
          s.name, s.id === sphere.id && icon("check"))),
        el("hr"),
        el("button", { type: "button", class: "mi", role: "menuitem", on: { click: () => { menuOpen = null; drawSide(); openJoin(); } } }, icon("plus", "ic is-lead"), "Join a Sphere…"))),
    el("div", { class: "o-rule", role: "separator" }),
    steps(sphere).left > 0 && page("welcome", icon("check"), "Welcome", el("span", { class: "o-steps", text: `${steps(sphere).done}/${steps(sphere).all}` })),
    page("inbox", icon("inbox"), "Inbox", waiting > 0 && el("span", { class: "o-unread", title: `${waiting} waiting for you`, "aria-label": `${waiting} waiting for you` })),
    page("activity", icon("activity"), "Activity"),
    page("files", icon("file"), "Files"),
    page("audit", icon("scroll"), "Audit log"),
    person("you").admin && page("admin", icon("shield"), "Admin"),
    el("div", { class: "o-rule", role: "separator" }),
    el("div", { class: "c-sh normal", text: "Channels" }),
    sphere.channels.map((c) => talk(c.id, icon("hash"), c.name)),
    el("div", { class: "c-sh normal", text: "People" }),
    sphere.people.filter((p) => p.id !== "you").map((p) => talk(p.id, rock(p.id), p.name, p.online && el("span", { class: "c-dot", title: "Online" }), p.online ? "" : "is-away")),
    el("div", { class: "o-gap" }),
    me(),
  ].flat().filter((kid) => kid != null && kid !== false));
  statuses();
}

// The other statuses, beside your menu and level with your status. They hang from the page, not the sidebar: the
// sidebar scrolls, so it would cut them off at its edge.
function statuses() {
  $(".o-flyout")?.remove();
  if (menuOpen !== "status") return;
  const away = sphere.you.away;
  const choose = (value) => async () => { await set(sphere, "you.away", value); menu(null); };
  const flyout = el("div", { class: "c-menu o-flyout", role: "menu", "aria-label": "Status" },
    STATUS.map(([value, words]) => el("button", { type: "button", class: "mi", role: "menuitemradio", "aria-checked": String(away === value), on: { click: choose(value) } },
      el("span", { class: `c-dot${value ? " is-away" : ""}` }), el("span", { class: "grow", text: words }), away === value && icon("check"))));
  document.body.append(flyout);
  const item = $(".o-status-item > .mi").getBoundingClientRect(), box = $(".o-me > .c-menu").getBoundingClientRect();
  // Level with your status, but never past the window's foot.
  const top = Math.min(item.top - parseFloat(getComputedStyle(flyout).paddingTop), innerHeight - flyout.offsetHeight - 8);
  flyout.style.setProperty("top", `${Math.max(8, top)}px`);
  flyout.style.setProperty("left", `${box.right + 4}px`);
}

// You, at the foot of the sidebar, and your menu: who you are here and what you signed up as, your status, which
// opens a list of the others to its side, and the way to your Oby's look. Leaving the Sphere is in Settings.
const STATUS = [[false, "Active"], ["Away", "Away"], ["Away for 1 hour", "Away for 1 hour"], ["Away until tomorrow", "Away until tomorrow"]];
function me() {
  const away = sphere.you.away;
  return el("div", { class: "o-me" },
    el("div", { class: "c-menu", role: "menu", hidden: menuOpen !== "me" && menuOpen !== "status" },
      // Your rock in its tile, then your name with your @handle under it, as in the row at the sidebar's foot.
      el("div", { class: "head" }, el("span", { class: "o-avatar is-big" }, el("span", { class: "o-pic" }, rock("you"), el("span", { class: `c-dot${away ? " is-away" : ""}`, title: away || "Active" }))),
        el("span", { class: "o-who" }, el("span", { class: "n", text: sphere.you.name }), el("span", { class: "h", text: `@${sphere.you.handle}` }))),
      el("hr"),
      el("div", { class: "o-status-item" },
        el("button", { type: "button", class: `mi${menuOpen === "status" ? " on" : ""}`, role: "menuitem", "aria-haspopup": "menu", "aria-expanded": String(menuOpen === "status"),
          on: { click: (e) => { e.stopPropagation(); menuOpen = menuOpen === "status" ? "me" : "status"; drawSide(); } } },
          el("span", { class: "grow", text: "Change status" }), icon("chev", "ic o-trail"))),
      el("hr"),
      el("button", { type: "button", class: "mi", role: "menuitem", text: "Customize your Oby", on: { click: () => { menuOpen = null; show("you"); } } })),
    // Your Oby at the foot of the sidebar, in a square tile the size of the gear's: it opens your menu; the gear beside
    // it opens this Sphere's settings.
    el("div", { class: `o-me-box${section === "you" ? " on" : ""}` },
      el("button", { type: "button", class: "o-me-who", "aria-haspopup": "menu", "aria-expanded": String(menuOpen === "me" || menuOpen === "status"),
        on: { click: (e) => { e.stopPropagation(); menu("me"); } } },
        // Your rock with your status dot on its tile; "You", with your away status in words while you're away; your
        // @handle under it.
        el("span", { class: "o-avatar" }, el("span", { class: "o-pic" }, rock("you"), el("span", { class: `c-dot${away ? " is-away" : ""}`, title: away || "Active" }))),
        el("span", { class: "o-who" },
          el("span", { class: "o-who-line" },
            el("span", { class: "n", text: "You" }),
            away && el("span", { class: "s", text: away })),
          el("span", { class: "h", text: `@${sphere.you.handle}` }))),
      el("button", { type: "button", class: `c-ibtn${section === "settings" ? " on" : ""}`, "aria-label": "Settings", title: "Settings",
        "aria-current": section === "settings" ? "page" : null, on: { click: () => { menuOpen = null; show("settings"); } } }, icon("gear"))));
}

// Opens one menu, or closes it when it is the one open; null closes whichever is.
function menu(which) {
  menuOpen = which && menuOpen !== which && !(which === "me" && menuOpen === "status") ? which : null;
  drawSide();
}
document.addEventListener("click", (e) => { if (menuOpen && !e.target.closest(".c-menu")) menu(null); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menuOpen) menu(null); });

// Join a Sphere with an invite link someone sent you: a new Obysphere profile, with your Oby reading the folder you
// pick. obysphere joins and starts it; then it opens here.
const joinBox = el("dialog", { class: "c-modal o-dialog is-small", "aria-labelledby": "join-title" });
document.body.append(joinBox);
joinBox.addEventListener("close", () => joinBox.replaceChildren());
function openJoin() {
  const v = { link: "", handle: "", owner: sphere?.you.name ?? "", folder: "" };
  const input = (key, ph, label) => el("input", { class: "c-input", placeholder: ph, "aria-label": label, value: v[key], spellcheck: "false",
    on: { input: (e) => { v[key] = e.target.value.trim(); ready(); } } });
  // A field: its label above it, then the control at full width, then what to know about it.
  const f = (label, control, hint) => el("div", { class: "o-f" }, el("span", { class: "o-f-label", text: label }),
    el("div", { class: "o-f-control" }, control), hint && el("p", { class: "o-f-hint", text: hint }));
  // The folder: its path in a field you can't type in, and Browse… beside it, which opens the Mac's folder picker.
  const folderPath = el("input", { class: "c-input", placeholder: "No folder chosen", "aria-label": "Folder", readonly: true, tabindex: "-1" });
  const browse = async () => {
    const path = await window.lobby?.chooseFolder?.();
    if (path) { v.folder = path; folderPath.value = path; ready(); }
  };
  folderPath.addEventListener("click", browse);
  const folderButton = el("div", { class: "o-folder" }, folderPath, button("Browse…", browse));
  const note = el("p", { class: "o-note o-join-note", hidden: true });
  const say = (text, bad = false) => { note.hidden = !text; note.textContent = text; note.classList.toggle("is-bad", bad); };
  const go = button("Join", async () => {
    go.disabled = true;
    say("Joining…");
    try {
      const id = await join({ link: v.link, handle: v.handle, owner: v.owner, folder: v.folder });
      joined = await spheres();
      joinBox.close();
      await enter(id);
    } catch (error) {
      say(error.message, true);
      ready();
    }
  }, "primary");
  const ready = () => { go.disabled = !(v.link && /^[a-z0-9][a-z0-9_-]{0,31}$/.test(v.handle) && v.owner && v.folder); };
  joinBox.replaceChildren(
    el("div", { class: "o-dialog-head" },
      el("h3", { id: "join-title", text: "Join a Sphere" }),
      el("button", { type: "button", class: "c-ibtn", "aria-label": "Close", on: { click: () => joinBox.close() } }, icon("x"))),
    el("div", { class: "o-dialog-body" },
      el("div", { class: "o-form is-stacked" },
        f("Invite link", input("link", "https://…", "Invite link"), "The link someone in the Sphere sent you."),
        f("Your Oby's handle", input("handle", "alex", "Your Oby's handle"), "How the Sphere names your Oby: lower-case letters and digits."),
        f("Your name", input("owner", "As your team knows you", "Your name")),
        f("Folder", folderButton, "Your Oby answers only from this folder. You can add more in Settings.")),
      note),
    el("div", { class: "o-dialog-foot" }, el("div", { class: "actions" }, el("span", { class: "grow" }), button("Cancel", () => joinBox.close()), go)));
  ready();
  joinBox.showModal();
  $("input", joinBox)?.focus();
}

// Another Sphere: everything on show is replaced, and it opens at its Inbox. The choice is kept for next time.
async function enter(id) {
  sphere = await open(id, joined);
  menuOpen = null;
  pick = null;
  range = "today";
  show(steps(sphere).left > 0 ? "welcome" : "inbox");
  window.lobby?.state.set("sphere", sphere.id).catch(() => undefined);
}

// ── Inbox ───────────────────────────────────────────────────────────────────────────────────────────────────────

// The two buttons of a decision, the same in the Inbox and on its message.
// Decline and the yes. In a conversation Decline is a secondary button; the Inbox's own turn will decide its rows.
function buttons(waiting, decline = "ghost") {
  const answer = (yes) => (e) => {
    e.stopPropagation();
    const both = [...e.currentTarget.parentElement.querySelectorAll("button")];
    for (const b of both) b.disabled = true; // one answer only
    decided(waiting, yes).catch(() => { for (const b of both) b.disabled = false; });
  };
  return [
    el("button", { type: "button", class: `c-btn ${decline}`.trim(), text: "Decline", on: { click: answer(false) } }),
    el("button", { type: "button", class: "c-btn primary", text: waiting.yes, on: { click: answer(true) } }),
  ];
}

// A decision made, from either place: its Inbox row fades out, and whatever is on show is drawn again.
async function decided(waiting, yes) {
  await decide(sphere, waiting.id, yes);
  const leaving = $(`#waiting [data-ask="${CSS.escape(waiting.id)}"]`);
  if (section === "inbox" && leaving) {
    leaving.classList.add("is-leaving");
    await new Promise((done) => setTimeout(done, 200));
  }
  DRAW[section]();
  drawSide();
}

function drawInbox() {
  const waiting = sphere.waiting.filter((w) => !w.done);
  $("#waiting").replaceChildren(...(waiting.length
    ? waiting.map((w) => row({ class: "o-ask is-link", "data-ask": w.id, tabindex: "0", on: press((e) => { if (!e.target.closest("button")) show("chat", w.chat); }) },
      rock(w.who), w.q, w.detail, el("div", { class: "acts" }, buttons(w))))
    : [none("Nothing is waiting for you.")]));

  const recent = sphere.asks.filter((a) => !a.event && a.chat && a.state !== "waiting").slice(0, 6);
  $("#recent").replaceChildren(...(recent.length
    ? recent.map((a) => {
      const asked = a.route[0] === "you";
      const how = a.took ? ` · answered in ${a.took}` : a.note ? ` · ${a.note}` : "";
      return row({ class: "o-ask is-link", tabindex: "0", on: press(() => show("chat", a.chat)) },
        rock(asked ? a.route[1] : a.route[0]), a.q, (asked ? `You asked ${nameOf(a.route[1])}` : `${nameOf(a.route[0])} asked your Oby`) + how, stateOf(a));
    })
    : [none("No asks yet.")]));
}

// ── Activity ────────────────────────────────────────────────────────────────────────────────────────────────────

const RANGES = { live: 0, today: 1, week: 2, all: 3 };
const hops = (ask) => (ask.event ? [] : ask.route.slice(1).map((to, i) => `${ask.route[i]}>${to}`));
const picked = (ask) => !pick || (pick.includes(">") ? hops(ask).includes(pick) : ask.route.includes(pick));
const route = (ids) => ids.map((id, i) => nameOf(id, i > 0)).join(" → ");
function drawActivity() {
  $("#range").value = range;
  const shown = sphere.asks.filter((a) => RANGES[a.range] <= RANGES[range]);

  // Who asked whom, as a grid: the Oby that asked down the side, the one it asked across the top, and in each cell
  // how many asks went that way. Brighter is more; amber, one is waiting; a green dot, one is being worked on.
  const pairs = new Map();
  for (const ask of shown) for (const hop of hops(ask)) {
    const pair = pairs.get(hop) ?? { n: 0 };
    pair.n++;
    pair.amber ||= ask.state === "waiting" || ask.state === "late";
    pair.working ||= ask.state === "working";
    pairs.set(hop, pair);
  }
  const most = Math.max(1, ...[...pairs.values()].map((x) => x.n));
  const people = sphere.people;
  const choose = (what) => () => { pick = pick === what ? null : what; drawActivity(); };
  // A pressed Oby lights its row and column; a pressed cell lights its own.
  const lit = (from, to) => !pick || (pick.includes(">") ? pick === `${from}>${to}` : pick === from || pick === to);
  const who = (p, cls) => el("button", { type: "button", class: `o-gwho ${cls}${pick === p.id ? " on" : ""}${p.online ? "" : " is-away"}`, "aria-pressed": String(pick === p.id), on: { click: choose(p.id) } },
    rock(p.id), el("span", { text: p.name }));
  const total = (n) => el("td", { class: "o-tot", text: n ? String(n) : "·" });
  const head = el("tr", {}, el("th", { class: "o-corner", text: "asked →" }), people.map((p) => el("th", { scope: "col" }, who(p, "is-col"))), el("th", { class: "o-tot", text: "all" }));
  const body = people.map((from) => el("tr", {},
    el("th", { scope: "row" }, who(from, "is-row")),
    people.map((to) => {
      if (from.id === to.id) return el("td", { class: "o-self" });
      const hop = `${from.id}>${to.id}`, pair = pairs.get(hop);
      if (!pair) return el("td", { class: `o-zero${lit(from.id, to.id) ? "" : " is-dim"}`, text: "·" });
      const cell = el("button", { type: "button", class: `o-cell${pair.amber ? " is-amber" : ""}${pair.working ? " is-working" : ""}${pick === hop ? " on" : ""}`, "aria-pressed": String(pick === hop),
        "aria-label": `${nameOf(from.id)} asked ${nameOf(to.id, true)} ${plural(pair.n, "time")}`, title: `${nameOf(from.id)} asked ${nameOf(to.id, true)} ${plural(pair.n, "time")}`, on: { click: choose(hop) }, text: String(pair.n) });
      cell.style.setProperty("--a", String(Math.round(8 + 40 * pair.n / most)));
      return el("td", { class: lit(from.id, to.id) ? "" : "is-dim" }, cell);
    }),
    total(people.reduce((n, to) => n + (pairs.get(`${from.id}>${to.id}`)?.n ?? 0), 0))));
  const foot = el("tr", {}, el("th", { class: "o-tot", text: "all" }),
    people.map((to) => total(people.reduce((n, from) => n + (pairs.get(`${from.id}>${to.id}`)?.n ?? 0), 0))),
    total([...pairs.values()].reduce((n, x) => n + x.n, 0)));
  $("#map").replaceChildren(el("thead", {}, head), el("tbody", {}, body, foot));

  drawStats();
  const rows = shown.filter(picked);
  // The console's Traffic table: when it started, who asked whom, what, how long it took, and where it stands.
  // An away note isn't an exchange: it's in the audit log, not here.
  const exchanges = rows.filter((a) => !a.event);
  $("#feed-title").textContent = `${!pick ? "Everyone" : pick.includes(">") ? `${nameOf(pick.split(">")[0])} → ${nameOf(pick.split(">")[1])}` : nameOf(pick)} · ${plural(exchanges.length, "exchange")}`;
  $("#feed-clear").hidden = !pick;
  $("#feed").replaceChildren(...(exchanges.length
    ? exchanges.map((a) => el("tr", {},
      el("td", { class: "o-mono", text: a.when ?? a.at }),
      el("td", {}, routeCell(a)),
      el("td", { class: "fill" }, el("div", { class: "o-clip", text: a.q })),
      el("td", { class: "r o-mono", text: a.state === "posted" ? "—" : a.took ?? "—" }),
      el("td", {}, exState(a))))
    : [emptyRow(range === "live" ? "Nothing in flight." : "Nothing here.", 5)]));
}
$("#range").addEventListener("change", (e) => { range = e.target.value; drawActivity(); });
$("#feed-clear").addEventListener("click", () => { pick = null; drawActivity(); });

// The console's three numbers, beside the map: Obys online, exchanges today, and how long an answer takes.
const seconds = (took) => (took.match(/(\d+(?:\.\d+)?)m/)?.[1] ?? 0) * 60 + +(took.match(/(\d+(?:\.\d+)?)s/)?.[1] ?? 0);
const took = (s) => (s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, "0")}s`);
// The exchanges and the answer times follow the Show menu, as the map and the table do; who's online is always now.
function drawStats() {
  const online = sphere.people.filter((p) => p.online).length;
  const shown = sphere.asks.filter((a) => !a.event && RANGES[a.range] <= RANGES[range]);
  const times = shown.filter((a) => !a.state && a.took).map((a) => seconds(a.took)).sort((x, y) => x - y);
  const at = (q) => times[Math.min(times.length - 1, Math.floor(q * times.length))];
  const stat = (label, value, sub, go) => el(go ? "button" : "div", { class: `x-setlist o-stat${go ? " is-link" : ""}`, ...(go ? { type: "button", on: { click: go } } : {}) },
    el("div", { class: "l" }, label, go && icon("chev", "ic")), el("div", { class: "v" }, value), sub && el("div", { class: "s", text: sub }));
  const me = sphere.people.find((p) => p.id === "you");
  $("#stats").replaceChildren(
    stat("Obys online now", [String(online), el("span", { class: "of", text: ` / ${sphere.people.length}` })], null, me?.admin ? () => show("admin") : null),
    stat({ live: "Exchanges in flight", today: "Exchanges today", week: "Exchanges, 7 days", all: "Exchanges, all time" }[range], String(shown.length), null, () => $("#feed").closest("section").scrollIntoView({ behavior: "smooth", block: "start" })),
    stat("Median answer", times.length ? took(at(.5)) : "—", times.length ? `95% within ${took(at(.95))}` : null));
}

// A table's cells, as the console draws them: who asked whom as rocks, and an exchange's state as a dot and words.
const arrowTo = () => icon("to", "ic o-arrow");
function routeCell(a) {
  if (a.direct) return el("span", { class: "o-route" }, rock(a.route[0]), arrowTo(), `${person(a.direct).name}, directly`);
  return el("span", { class: "o-route", title: route(a.route) }, a.route.flatMap((id, i) => (i ? [arrowTo(), rock(id)] : [rock(id)])));
}
const EX_STATES = { working: ["is-working", "Working"], waiting: ["is-waiting", "Waiting for you"], late: ["is-quiet", "No answer in time"], posted: ["is-quiet", "Posted"],
  declined: ["is-quiet", "Declined"], failed: ["is-bad", "Couldn't answer"] };
const exState = (a) => state(...(EX_STATES[a.state] ?? ["on", "Answered"]));
const emptyRow = (text, span) => el("tr", {}, el("td", { class: "o-none", colspan: String(span), text }));

// ── Files ───────────────────────────────────────────────────────────────────────────────────────────────────────

function drawFiles() {
  // The console's columns: the file, its size, who sent it to whom, when, and the exchange it came in.
  const total = sphere.files.reduce((n, f) => n + (f.bytes ?? 0), 0);
  const size = total < 1024 ** 2 ? `${(total / 1024).toFixed(1)} KB` : `${(total / 1024 ** 2).toFixed(1)} MB`;
  $("#files-head").textContent = sphere.files.length ? `${plural(sphere.files.length, "file")} · ${size}` : "";
  const to = (id) => (id.startsWith("#") ? el("span", { class: "o-to", text: id }) : rock(id));
  $("#files").replaceChildren(...(sphere.files.length
    ? sphere.files.map((f) => el("tr", {},
      el("td", { class: "fill" }, el("span", { class: "o-fname" }, icon("file", "ic o-file"), el("span", { class: "o-clip", text: f.name }))),
      el("td", { class: "o-mono", text: f.size }),
      el("td", {}, el("span", { class: "o-route", title: `${nameOf(f.from)} → ${f.to.startsWith("#") ? f.to : nameOf(f.to, true)}` }, rock(f.from), arrowTo(), to(f.to))),
      el("td", { class: "o-mono faint", text: f.when ?? f.at }),
      el("td", { class: "r" }, f.ask ? el("button", { type: "button", class: "o-link", text: "Exchange" }) : null)))
    : [emptyRow("No files yet. When an Oby attaches one, it shows up here.", 5)]));
}

// The conversation's slim header shows once its opening has scrolled up under it.
function tuck() {
  const intro = $("#thread > .o-intro"), head = $(".o-chat > .o-title");
  head.classList.toggle("is-tucked", !!intro && intro.getBoundingClientRect().bottom > head.getBoundingClientRect().bottom);
}
// In a conversation scrolled more than a screen up from its end, a button takes you back down.
function jumpShown() {
  const main = $("#main");
  $("#jump").hidden = section !== "chat" || main.scrollHeight - main.scrollTop - main.clientHeight < main.clientHeight;
}
// The conversation's scrollbar: a thumb as tall as the part in view, where the view is; dragged, it scrolls.
function railDrawn() {
  const main = $("#main"), rail = $("#rail"), thumb = $("#thumb");
  rail.hidden = section !== "chat" || main.scrollHeight <= main.clientHeight + 1;
  if (rail.hidden) return;
  const box = main.getBoundingClientRect();
  rail.style.setProperty("--top", `${box.top}px`);
  rail.style.setProperty("--height", `${box.height}px`);
  const room = box.height - 8, size = Math.max(32, (main.clientHeight / main.scrollHeight) * room);
  thumb.style.setProperty("--size", `${size}px`);
  thumb.style.setProperty("--at", `${(main.scrollTop / (main.scrollHeight - main.clientHeight)) * (room - size)}px`);
}
// One scroll handler, at most once a frame, and only in a conversation: show() draws all three on the way in and out.
let scrollFrame = 0;
$("#main").addEventListener("scroll", () => {
  if (section !== "chat" || scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; tuck(); jumpShown(); railDrawn(); });
}, { passive: true });
window.addEventListener("resize", railDrawn);
new ResizeObserver(railDrawn).observe($("#thread"));
$("#thumb").addEventListener("pointerdown", (e) => {
  e.preventDefault();
  const main = $("#main"), thumb = $("#thumb"), from = e.clientY, top = main.scrollTop;
  const per = (main.scrollHeight - main.clientHeight) / ($("#rail").clientHeight - 8 - thumb.offsetHeight);
  thumb.setPointerCapture(e.pointerId);
  thumb.classList.add("is-held");
  const move = (m) => { main.scrollTop = top + (m.clientY - from) * per; };
  // Let go however the drag ends: lifted, cancelled by the system, or the capture lost.
  const ends = ["pointerup", "pointercancel", "lostpointercapture"];
  const done = () => { thumb.classList.remove("is-held"); thumb.removeEventListener("pointermove", move); for (const e of ends) thumb.removeEventListener(e, done); };
  thumb.addEventListener("pointermove", move);
  for (const e of ends) thumb.addEventListener(e, done);
});
$("#jump").addEventListener("click", () => $("#main").scrollTo({ top: $("#main").scrollHeight, behavior: "smooth" }));

// ── A conversation ──────────────────────────────────────────────────────────────────────────────────────────────

// A message's text: paragraphs at blank lines, `code` in code, and https links that open in your browser.
const inline = (text) => text.split(/(`[^`]+`|\*\*[^*]+\*\*|https:\/\/\S+)/).filter(Boolean).map((bit) =>
  bit.startsWith("`") ? el("code", { text: bit.slice(1, -1) })
    : bit.startsWith("**") ? el("strong", {}, inline(bit.slice(2, -2)))
      : bit.startsWith("https://") ? el("a", { href: bit, text: bit.slice(8) })
        : bit);
// A block's lines: a run of "- " lines is a list, the lines around it are paragraphs.
const prose = (text) => el("div", { class: "x-prose" }, text.split(/\n\n+/).flatMap((block) => {
  if (/^\*\*[^*]+\*\*$/.test(block)) return [el("h4", {}, inline(block.slice(2, -2)))];
  const out = [];
  for (const line of block.split("\n")) {
    const item = line.startsWith("- ");
    const last = out.at(-1);
    if (item && last?.tagName === "UL") last.append(el("li", {}, inline(line.slice(2))));
    else if (item) out.push(el("ul", {}, el("li", {}, inline(line.slice(2)))));
    else if (last?.tagName === "P") last.append(" ", ...inline(line));
    else out.push(el("p", {}, inline(line)));
  }
  return out;
}));
// One thread for a person or a channel. Yours are bubbles on the right; every Oby's message, theirs or yours, is on
// the left with its rock, its name, what it's doing, and the time. Under a message: how long it took, what you
// can do about it, or what became of it.
function post(p, withWho) {
  if (p.day) return el("div", { class: "o-day", text: p.day });
  // Above your bubble, who asked and whom: the Oby of this conversation, or in a channel the one you @mentioned.
  const asked = p.me && (withWho ?? sphere.people.find((x) => x.id !== "you" && new RegExp(`^@${x.name}\\b`, "i").test(p.me)));
  if (p.me) return el("div", { class: "x-turn o-mine" }, el("div", { class: "o-asked", text: asked ? `You asked ${owned(asked.name)}` : "You" }),
    el("div", { class: "x-user" }, inline(p.me)),
    el("div", { class: "o-meta" }, p.just && el("span", { text: `Just for ${owned(person(p.just).name)}` }), p.at && el("span", { text: p.at }), p.declined && el("span", { class: "o-declined", text: `${p.declined} declined` })));
  if (p.oby) p = { from: withWho.id, at: p.at, via: p.via, text: p.oby };
  const by = p.from ? person(p.from) : null;
  const name = p.from === "you" ? "Your Oby" : p.owner ? by.name : by ? `${owned(by.name)}` : p.name;
  const doing = !p.from ? null : p.from === "you" ? `answers ${owned(withWho.name)}` : p.asks ? "asks your Oby" : "answers you";
  const waiting = p.ask && sphere.waiting.find((w) => w.id === p.ask);
  const fixed = p.fix && sphere.mine.github.repos.includes(p.fix.repo);
  const foot = [
    p.took && el("div", { class: "o-foot" }, icon("laptop"), `On ${p.from === "you" ? "your computer" : `${owned(by.name).replace(" Oby", "")} computer`} \u00b7 ${p.took}`),
    p.narrowed && el("div", { class: "o-foot" }, `Answered without the risky reach: ${p.narrowed}`),
    p.hop && el("div", { class: "o-foot" }, "Passed on: asked while answering another ask"),
    p.owner && el("div", { class: "o-foot" }, `Written by ${by.name}`),
    p.failed && el("div", { class: "o-foot is-bad" }, "Couldn't answer on your computer"),
  ].filter(Boolean);
  return el("div", { class: "o-post" }, rock(p.from ?? p.who), el("div", { class: "grow" },
    el("div", { class: "who" }, el("b", { text: name }), doing && el("span", { class: "o-doing", text: doing }), el("span", { class: "o-time", text: p.at })),
    prose(p.text),
    foot.length > 0 && el("div", { class: "o-feet" }, foot),
    p.fix && (fixed ? el("div", { class: "o-decided", text: `Added ${p.fix.repo}.` })
      : el("div", { class: "o-acts" }, button(p.fix.words, async () => { const there = chatId; await set(sphere, "mine.github.repos", [...sphere.mine.github.repos, p.fix.repo]); if (section === "chat" && chatId === there) drawChat(); }))),
    waiting && (waiting.done ? el("div", { class: "o-decided", text: waiting.done }) : el("div", { class: "o-acts" }, buttons(waiting, "")))));
}

// In a channel, "Just for" sends your ask to one Oby there instead of the whole channel.
let justFor = false;
let justWho = null;
function drawChat() {
  const room = channel(chatId), who = room ? null : person(chatId);
  const posts = sphere.chats[chatId].posts;
  // Your last ask of this person has no answer yet while their Oby is still on it.
  const working = who && sphere.asks.some((a) => a.chat === chatId && a.route[0] === "you" && a.state === "working");
  $("#chat-pic").hidden = !!room;
  // Their rock in the same box as yours at the foot of the sidebar, with the same dot: green when they're on.
  $("#chat-pic").replaceChildren(...(who ? [el("span", { class: "o-avatar is-big" }, el("span", { class: "o-pic" }, rock(who.id),
    el("span", { class: `c-dot${who.online && !who.away ? "" : " is-away"}`, title: who.away ?? (who.online ? "Online" : "Offline") })))] : []));
  $("#chat-name").textContent = room ? `# ${room.name}` : owned(who.name);
  $("#chat-status").className = `o-status${who?.online ? " on" : ""}`;
  $("#chat-status").replaceChildren(...(room
    ? [el("span", { class: "o-stack" }, sphere.people.slice(0, Math.min(room.members, 4)).map((p) => rock(p.id))), plural(room.members, "member")]
    : [el("span", { class: "o-stack" }, rock("you"), rock(who.id)), `Yours and ${owned(who.name)}`]));
  $("#thread").className = "x-thread";
  // A conversation with a person opens as Welcome does: their rock, their Oby's name, what it answers from, a line.
  // The slim header at the top shows only once you've scrolled past it.
  const intro = who && el("header", { class: "o-intro" },
    el("span", { class: "o-avatar is-huge" }, el("span", { class: "o-pic" }, rock(who.id),
      el("span", { class: `c-dot${who.online && !who.away ? "" : " is-away"}`, title: who.away ?? (who.online ? "Online" : "Offline") }))), el("h2", { text: owned(who.name) }),
    // What's worth knowing before you ask: whether it can answer now, how fast it usually does, and how often it has.
    el("p", { text: [who.away ?? (who.online ? "Online" : `Offline, so it answers when ${who.name}'s computer is on`),
      who.median && `usually answers in ${who.median}`, who.answered && `${plural(who.answered, "ask")} answered`].filter(Boolean).join(" · ") }));
  $(".o-chat").classList.toggle("has-intro", !!who);
  const empty = room && !posts.length ? [el("p", { class: "o-empty", text: "No messages yet." })] : [];
  $("#thread").replaceChildren(...(intro ? [intro] : []), ...empty, ...posts.map((p) => post(p, who)),
    ...(working ? [el("div", { class: "o-post is-pending" }, rock(who.id), el("div", { class: "grow" },
      el("div", { class: "who" }, el("b", { text: `${owned(who.name)}` }), el("span", { class: "o-doing", text: "is working on your ask" }))))] : []));
  const members = room ? sphere.people.slice(0, room.members) : [];
  const others = members.filter((p) => p.id !== "you");
  if (room && !others.some((p) => p.id === justWho)) justWho = others[0]?.id ?? null;
  // In a channel the box has two rows, Lobby's stacked composer: the text, then +, "Just for" and send.
  $("#just").hidden = !room;
  $(".o-box .x-composer").classList.toggle("stacked", !!room);
  if (room) $("#just").replaceChildren(el("label", { class: `o-just-pill${justFor ? " on" : ""}` },
    toggle("just", justFor, (on) => { justFor = on; drawChat(); }, "Just for one Oby"),
    el("span", { text: "Just for" }),
    el("select", { class: "o-just-who", "aria-label": "Which Oby", on: { change: (e) => { justWho = e.target.value; justFor = true; drawChat(); } } },
      others.map((p) => el("option", { value: p.id, selected: p.id === justWho, text: owned(p.name) })))));
  $("#ed").dataset.ph = room ? (justFor && justWho ? `Ask ${owned(person(justWho).name)} in #${room.name}\u2026` : `Message #${room.name}\u2026`) : `Ask ${owned(who.name)}\u2026`;
}

ed.addEventListener("input", () => sendButton.classList.toggle("ready", !!ed.textContent.trim()));
async function sendNow() {
  const text = ed.textContent.trim();
  if (!text || section !== "chat") return;
  const there = chatId;
  ed.textContent = "";
  sendButton.classList.remove("ready");
  try { await send(sphere, there, text, channel(there) && justFor ? justWho : null); }
  catch { if (section === "chat" && chatId === there && !ed.textContent.trim()) { ed.textContent = text; sendButton.classList.add("ready"); } return; }
  if (section !== "chat" || chatId !== there) return;
  drawChat();
  $("#main").scrollTop = $("#main").scrollHeight;
}
sendButton.addEventListener("click", sendNow);
ed.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendNow(); } });

// ── Settings ────────────────────────────────────────────────────────────────────────────────────────────────────

// A setting changed on one of the settings pages: the sidebar follows (the Sphere's name, whether you are still an
// admin), and a page you may no longer see closes.
window.addEventListener("obysphere:go", (e) => show(e.detail));
window.addEventListener("obysphere:changed", () => {
  joined = joined.map((s) => (s.id === sphere.id ? { ...s, name: sphere.name } : s));
  if (section === "admin" && !person("you").admin) show("settings");
  else drawSide();
});

// The audit log, and its search: every word typed must be in the row.
// The audit log. With no filter it lists the newest 200 events the Sphere was read with; with any, the console
// filters the whole log and the list is its answer, the newest 200 that match.
let auditShown = null;   // { rows, matched } from the console while a filter is set
let auditAsked = 0;      // the latest filter asked, so a slower earlier answer is dropped
const auditFilter = () => {
  const when = $("#audit-when").value, now = new Date();
  const since = when === "hour" ? new Date(now - 3600_000) : when === "today" ? new Date(now.getFullYear(), now.getMonth(), now.getDate()) : when === "week" ? new Date(now - 7 * 864e5) : null;
  return { group: $("#audit-type").value, member: $("#audit-who").value, since, q: $("#audit-q").value };
};
async function auditFetch() {
  const f = auditFilter(), asked = ++auditAsked;
  if (f.group === "all" && !f.member && !f.since && !f.q.trim()) { auditShown = null; drawAudit(); return; }
  try {
    const page = await auditPage(sphere, f);
    if (asked === auditAsked) { auditShown = page; drawAudit(); }
  } catch {}
}
function drawAudit() {
  $("#audit-head").replaceChildren(state(sphere.audit.verified ? "on" : "is-bad", sphere.audit.verified ? `Chain verified by the relay · ${plural(sphere.audit.events, "event")}` : "Chain broken: an event was changed or removed"));
  // Who: everyone, you, each member, and the admin key, as the console filters by.
  const who = $("#audit-who"), picked = who.value;
  who.replaceChildren(...[["", "Everyone"], ...sphere.people.map((p) => [p.agent, p.id === "you" ? "You" : p.name]), ["operator", "The admin key"]]
    .map(([v, words]) => el("option", { value: v, text: words, selected: v === picked })));
  const rows = auditShown?.rows ?? sphere.audit.rows;
  $("#audit-rows").replaceChildren(...(rows.length ? rows.map((r, i) => el("tr", {},
    el("td", { class: "o-mono faint", text: `#${r.seq ?? sphere.audit.events - i}` }), el("td", { class: "o-mono", text: r.at }),
    el("td", { class: "o-mono", text: r.kind.toLowerCase() }), el("td", { class: "fill" }, el("div", { class: "o-clip", text: r.text })),
    el("td", { class: "o-mono faint", text: r.hash.padEnd(10, "0").slice(0, 10) }))) : [emptyRow("No events match.", 5)]));
}
let auditTyping = 0;
$("#audit-q").addEventListener("input", () => { clearTimeout(auditTyping); auditTyping = setTimeout(auditFetch, 250); });
for (const id of ["#audit-type", "#audit-who", "#audit-when"]) $(id).addEventListener("change", auditFetch);
// Export all: the whole log, as JSON Lines, into a folder you pick, saved by the CLI as `obysphere admin audit export`
// does. Then how to check it yourself: the relay's "verified" is the relay's own word.
$("#audit-export").addEventListener("click", async () => {
  const folder = await window.lobby?.chooseFolder?.();
  if (!folder) return;
  const say = $("#audit-check");
  say.hidden = false;
  say.textContent = "Saving…";
  try {
    const file = await exportAudit(sphere, folder);
    say.replaceChildren(`Saved to ${file}. Anyone with the admin key can check it: `, el("code", { text: `obysphere admin audit verify ${file}` }), ".");
  } catch (error) { say.textContent = error.message; }
});

// ── No Oby on this computer ─────────────────────────────────────────────────────────────────────────────────────
// What Obysphere shows when Lobby finds no Oby. Two ways in: your team already has a Sphere and you have its invite
// link, or you start one for your team. Obysphere can't install anything itself, so each way ends in one thing to
// paste: a prompt for Claude Code, or commands for Terminal, with the invite link already in it.
const GUIDE = "https://github.com/obi-ai-bot/oby-sphere#3-run-your-own-sphere";
const INSTALL = "curl -fsSL https://raw.githubusercontent.com/obi-ai-bot/oby-sphere/main/install.sh | sh";
let way = "join";            // "join" a team's Sphere, or "start" one
let installWith = "claude";  // "claude" (Claude Code) or "terminal"
let inviteLink = "";
const openWeb = (href) => window.lobby?.openLink?.(href);
function drawNoOby() {
  const link = () => inviteLink.trim() || "<your invite link>";
  // What to paste: a box with its text and a Copy button. Prose for Claude Code, commands for Terminal.
  const paste = (text, kind) => {
    const body = el("div", { class: "o-paste-text", text: text() });
    const box = el("div", { class: `o-paste${kind === "commands" ? " is-commands" : ""}` }, body,
      button("Copy", () => navigator.clipboard?.writeText(text()).catch(() => undefined), "ghost"));
    box.refresh = () => { body.textContent = text(); };
    return box;
  };
  const sub = (text, cls = "") => el("p", { class: `o-how ${cls}`.trim(), text });
  const act = (...buttons) => el("div", { class: "o-step-act" }, buttons);
  const check = (when, then) => [when, then && sub(then),
    act(button("Check again", () => show(steps(sphere).left > 0 ? "welcome" : "inbox"), "primary"))];
  const linkField = (value, set, box, label) => el("input", { class: "c-input", type: "url", placeholder: "https://…", value, "aria-label": label, spellcheck: "false",
    on: { input: (e) => { set(e.target.value); box.refresh(); } } });

  let steps_;
  if (way === "join") {
    const box = installWith === "claude"
      ? paste(() => `Set up Obysphere on this computer and join my team's Sphere. Install it with:\n${INSTALL}\nThen join with my invite link: ${link()}`)
      : paste(() => `${INSTALL}\nobysphere join "${link()}"`, "commands");
    const field = linkField(inviteLink, (v) => { inviteLink = v; }, box, "Invite link");
    steps_ = [
      ["Paste your invite link", field, sub("Don't have one? Ask whoever runs Obysphere for your team.", "is-faint")],
      [installWith === "claude" ? "Paste this into Claude Code" : "Run this in Terminal", box],
      check(installWith === "claude" ? "When Claude says you've joined" : "When it says you've joined"),
    ];
  } else {
    // Claude Code can do it all with you, asking when it needs you to sign in. In Terminal, the guide walks you through.
    steps_ = installWith === "claude"
      ? [
        ["Paste this into Claude Code", paste(() => `Start an Obysphere for my team. Follow ${GUIDE} to host it, install Oby on this computer, join it, and make me its admin. Ask me whenever you need me to sign in or choose something.`)],
        check("When Claude says you're its admin"),
      ]
      : [
        ["Run this in Terminal", paste(() => INSTALL, "commands")],
        ["Host your Sphere", sub("The guide takes you through hosting it and joining as its admin."), act(button("Open the guide", () => openWeb(GUIDE)))],
        check("When you've joined as its admin"),
      ];
  }

  // Oby is installed and only out of reach (a switch off, the console stopped): no setup steps, just why and the fix.
  const installed = Boolean(why) && !/not found|No such file|ENOENT|can't run/i.test(why);
  const header = el("header", { class: "o-welcome" },
      el("span", { class: "o-missing" }, rockIn("#8a8f98", "o-sleepy"), el("span", { class: "o-alert", "aria-hidden": "true", text: "!" })),
      el("h1", { text: installed ? "Lobby can't reach your Oby" : "Oby isn't on this computer yet" }),
      why && el("p", { class: "o-why" }, why, " ", /switched off/i.test(why)
        ? el("button", { type: "button", class: "o-link", text: "Open settings", on: { click: () => window.lobby?.openSettings() } })
        : el("button", { type: "button", class: "o-link", text: "Try again", on: { click: () => start() } })),
      el("p", {}, "Obysphere needs Oby, a small open-source program that lets your agent answer your team’s agents. ",
        el("a", { class: "o-link", href: "https://github.com/obi-ai-bot/oby-sphere", text: "Learn more" })));
  if (installed) {
    header.lastChild.remove();
    $("#nooby").replaceChildren(header);
    return;
  }
  $("#nooby").replaceChildren(
    header,
    el("div", { class: "o-choices o-ways", role: "radiogroup", "aria-label": "How you'll start" },
      [["join", "I have an invite link", "Join your team's Sphere."], ["start", "Start one for my team", "Host a Sphere, then invite people."]].map(([v, words, line]) =>
        el("button", { type: "button", class: `o-choice${way === v ? " on" : ""}`, role: "radio", "aria-checked": String(way === v), on: { click: () => { way = v; drawNoOby(); } } },
          el("span", { class: "o-radio", "aria-hidden": "true" }), el("span", { class: "l", text: words }), el("span", { class: "d", text: line })))),
    el("div", { class: "c-toggles o-tabs o-install-tabs", role: "tablist", "aria-label": "Set up with" },
      [["claude", "Claude Code"], ["terminal", "Terminal"]].map(([id, words]) =>
        el("button", { type: "button", class: `c-toggle${installWith === id ? " on" : ""}`, role: "tab", "aria-selected": String(installWith === id), text: words, on: { click: () => { installWith = id; drawNoOby(); } } }))),
    el("ol", { class: "o-install" }, steps_.map(([words, ...what], n) =>
      el("li", {}, el("span", { class: "o-n", text: String(n + 1) }), el("div", { class: "grow" }, el("div", { class: "l", text: words }), what)))),
  );
}
// A web link in the page opens in the default browser, through Lobby; the page itself never navigates away.
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href^='https:']");
  if (!a) return;
  e.preventDefault();
  openWeb(a.href);
});

// ── Welcome ──────────────────────────────────────────────────────────────────────────────────────────────────────
// The same for everyone: a new Sphere starts clean, whatever Spheres you're already in. Three seconds to know where
// you are: your rock and the Sphere's name, what's left to set up, and who's here.
// What you did on Welcome, per Sphere. A step is also done when your Oby's settings already say so: a folder to read,
// or GitHub on. An Oby that was set up before opens at its Inbox.
const welcomeDone = new Proxy({}, { get: (o, id) => (o[id] ??= new Set()) });
const welcomeHidden = new Set(); // Spheres whose Welcome you skipped
const continued = new Set();    // Spheres whose Welcome you continued from: it stays, with a button to close it
function steps(s) {
  const list = ["folders", "access", "github"];
  const set = (k) => welcomeDone[s.id].has(k) || (k === "folders" && s.mine.machine.folders.length > 0) || (k === "github" && s.mine.github.on)
    || (k === "access" && s.mine.machine.folders.length > 0);
  const done = list.filter(set).length;
  return { list, done, all: list.length, left: welcomeHidden.has(s.id) ? 0 : list.length - done };
}
function drawWelcome() {
  const others = sphere.people.filter((p) => p.id !== "you");
  const doneHere = welcomeDone[sphere.id];
  const finish = () => show("inbox");
  // Your choice for Obys you haven't listed: two of Settings' four levels. Nothing is chosen until you choose.
  const askPick = () => {
    const chosen = doneHere.has("access");
    return el("select", { class: "c-select", "aria-label": "When another Oby asks", on: { change: async (e) => {
      await set(sphere, "mine.access.unlisted", e.target.value); doneHere.add("access"); drawWelcome(); drawSide(); } } },
      !chosen && el("option", { value: "", selected: true, disabled: true, text: "Choose\u2026" }),
      [["approve", "Check with me"], ["answer", "Answer"]].map(([v, words]) =>
        el("option", { value: v, selected: chosen && sphere.mine.access.unlisted === v, text: words })));
  };
  // In the real thing this signs in through GitHub in your browser; here it just connects.
  const connectGitHub = async () => {
    await set(sphere, "mine.github.on", true);
    doneHere.add("github"); drawWelcome(); drawSide();
  };
  // One step: a tick, what to do, one line, one button. Done, the line says what you chose.
  const step = (k, words, sub, doneSub, action, go) => {
    const done = doneHere.has(k);
    return el("div", { class: `x-set o-step${done ? " is-done" : ""}` },
      el("span", { class: "o-tick", "aria-hidden": "true" }, done && icon("check")),
      el("div", { class: "grow" }, el("div", { class: "l", text: words }), el("div", { class: "d", text: done ? doneSub() : sub })),
      typeof action === "string" ? !done && button(action, go) : action);
  };
  const chooseFolder = async () => {
    const path = window.lobby?.chooseFolder ? await window.lobby.chooseFolder() : "~/code/rocco-api";
    if (!path) return;
    const folders = sphere.mine.machine.folders;
    if (!folders.some((f) => f.path === path)) await set(sphere, "mine.machine.folders", [...folders, { path, write: false }]);
    doneHere.add("folders");
    drawWelcome(); drawSide();
  };
  const who = el("section", { class: "o-group" },
    el("div", { class: "c-sh normal", text: "Who's here" }),
    el("div", { class: "x-setlist" }, el("div", { class: "x-set" },
      el("span", { class: "o-stack" }, others.slice(0, 5).map((p) => rock(p.id))),
      el("div", { class: "grow" },
        el("div", { class: "l", text: plural(others.length, "person", "people") + " besides you" }),
        el("div", { class: "d", text: others.length > 3 ? `${others.slice(0, 3).map((p) => p.name).join(", ")} and ${others.length - 3} more.` : `${others.map((p) => p.name).join(" and ")}.` })),
)));
  const { done, all } = steps(sphere);

  $("#welcome").replaceChildren(...[
    el("header", { class: "o-welcome" },
      rock("you"),
      el("h1", { text: `Welcome to ${sphere.name}` }),
      el("p", { text: "Your team's agents can ask your Oby. It answers from the folders you choose." })),
    [
        el("section", { class: "o-group" },
          el("div", { class: "c-sh normal o-steps-head" }, el("span", { text: "Get set up" }), el("span", { class: "o-count", text: `${done} of ${all}` })),
          el("div", { class: "o-bar", "aria-hidden": "true" }, el("span", { class: "o-bar-fill" })),
          el("div", { class: "x-setlist" },
            step("folders", "Choose a folder", "Your Oby reads nothing until you do.",
              () => `Reads ${sphere.mine.machine.folders.map((f) => f.path).join(", ")}.`, "Choose…", chooseFolder),
            step("access", "When another Oby asks", "Should yours check with you, or answer on its own?",
              () => "You can change it any time in Settings.", askPick()),
            step("github", "Connect GitHub", "Optional. For pull requests and reviews.",
              () => `Signed in as @${sphere.mine.github.account}. It asks you before approving or commenting.`, "Connect", connectGitHub))),
        who,
        el("div", { class: "o-welcome-foot" }, continued.has(sphere.id)
          ? button("Close this page", () => { welcomeHidden.add(sphere.id); finish(); })
          : button("Continue", () => { continued.add(sphere.id); finish(); }, "primary")),
    ],
  ].flat().filter(Boolean));
  $(".o-bar-fill").style.setProperty("width", `${(done / all) * 100}%`);
}

// ── Start ───────────────────────────────────────────────────────────────────────────────────────────────────────

// Your Spheres come from the Obysphere console on this Mac. When there is none, or Lobby can't reach it, the page
// says how to get one.
let why = null;                    // why the console couldn't be reached, for the no-Oby page
async function start() {
  try {
    joined = await spheres();
    sphere = await open(await window.lobby?.state.get("sphere").catch(() => undefined), joined);
    window.lobby?.state.set("sphere", sphere.id).catch(() => undefined);   // the widget reads once it is set
    why = null;
    show(steps(sphere).left > 0 ? "welcome" : "inbox");
  } catch (error) {
    why = error instanceof Unreachable ? error.message : `Lobby couldn't read your console: ${error.message}`;
    show("nooby");
  }
}
// One try at a time: closing Lobby's dialog focuses the page again, which must not start another.
let starting = start().finally(() => { starting = null; });
await starting;
// Back from Lobby's settings, with a switch turned on: try again.
const retry = () => {
  if (sphere || document.hidden || starting) return;
  starting = start().finally(() => { starting = null; });
};
document.addEventListener("visibilitychange", retry);
window.addEventListener("focus", retry);

// Kept current: every 20 s while the page shows, the Sphere is read again and the page drawn again where you are. A
// conversation scrolled to its end stays at its end; anywhere else stays put. Not while a dialog is open or you are
// typing in a field, and a read is dropped when you changed Sphere or saved anything while it was on its way.
let polling = false;
const typing = () => document.activeElement?.matches?.("#main input:not([type=checkbox]):not([type=radio]), #main textarea, #main select");
setInterval(async () => {
  if (!sphere || polling || document.hidden || document.querySelector("dialog[open]") || menuOpen || typing()) return;
  polling = true;
  const id = sphere.id, saved = writesSoFar();
  try {
    const next = await open(id, joined);
    if (sphere?.id !== id || writesSoFar() !== saved || typing()) return;
    const main = $("#main"), atEnd = main.scrollHeight - main.scrollTop - main.clientHeight < 8, top = main.scrollTop;
    sphere = next;
    DRAW[section]();
    drawSide();
    main.scrollTop = section === "chat" && atEnd ? main.scrollHeight : top;
  } catch {} finally { polling = false; }
}, 20_000);
