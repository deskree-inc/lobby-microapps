// Obysphere on the board: your rock, and beside it how many asks are going on and how many need you, read from the
// console of the Sphere the page last showed. Read when it loads, when Home comes back into view, and every 30 s
// while it shows. A click anywhere opens the full page.
//
// Until the console has been read once (here or by the page, which saves the Sphere it showed), the widget waits
// for a click: reading runs obysphere, and a command not yet allowed for good would ask on every read. Until then,
// and whenever the console is out of reach, your Oby sleeps on its stage beside why, and the one button that helps.
import { glance, Unreachable } from "./data.js";
import { el } from "./dom.js";
import { rock, specOf } from "./rock.js";

const stage = document.querySelector("#stage"), lines = document.querySelector("#lines");
const SLEEPING = specOf({ color: "bone", eyes: "sleepy" }, "obysphere");
const RETRIES = [1000, 3000];   // a refused call is retried this long after, quietly, before the widget says so

// One line: a dot in Lobby's state colour, then the words; a line with nothing in it is grey, its words dim.
const line = (kind, text) => el("div", { class: `it${kind === "off" ? " is-none" : ""}` }, el("span", { class: `dot ${kind}` }), el("p", { class: "t", text }));

// What is drawn now, so a read that changed nothing leaves the lines alone and a screen reader hears only news.
let drawn;
function draw(g) {
  const key = JSON.stringify([g.rock, g.away, g.active, g.waiting]);
  if (key === drawn) return;
  drawn = key;
  document.body.classList.remove("is-asleep");
  document.body.classList.toggle("is-away", !!g.away);
  stage.replaceChildren(rock(g.rock, { size: 72 }));
  const { active, waiting } = g;
  lines.replaceChildren(...[
    g.away && line("off", g.away),
    active > 0 ? line("run", `${active} active conversation${active === 1 ? "" : "s"}`) : line("off", "No active conversation"),
    waiting > 0 ? line("wait", `${waiting} ${waiting === 1 ? "needs" : "need"} you`) : line("off", "Nothing needs you"),
  ].filter(Boolean));
}

// Your Oby asleep, why in muted words, and the button that helps: Allow asks for the switches, then reads; the
// others open the page, which says how to start the console or set Oby up.
const NEED = {
  first: ["See your Oby here", "Allow"],
  off: ["Needs permission to reach your Oby", "Allow"],
  local: ["Turn on Talk to programs on this Mac", "Settings"],
  declined: ["Lobby needs to run obysphere to reach your Oby", "Allow"],
  missing: ["Oby isn't on this Mac yet", "Set up"],
  join: ["Join a Sphere to see your Oby here", "Open"],
  stopped: ["Your console isn't running", "Open"],
};
function drawNeed(why) {
  if (drawn === why) return;
  drawn = why;
  const [words, act] = NEED[why];
  document.body.classList.remove("is-away");
  document.body.classList.add("is-asleep");
  stage.replaceChildren(rock(SLEEPING, { size: 72 }));
  const b = el("button", { type: "button", class: "c-btn", text: act, on: { click: async (e) => {
    e.stopPropagation();
    if (act === "Settings") return void window.lobby.openSettings().catch(() => undefined);
    if (act !== "Allow") return void window.lobby.openPage().catch(() => undefined);
    // Only commands can be asked for here; local is a switch in Lobby's settings, and an off one says so on the read.
    const allowed = await window.lobby.permissions.request(["commands"]).catch(() => false);
    if (allowed) { ready = true; refresh(); }
  } } });
  lines.replaceChildren(el("div", { class: "need" }, el("p", { text: words }), b));
}

// What went wrong, in the widget's words; undefined for a call Lobby refused, which is retried.
function whyOf(error) {
  if (!(error instanceof Unreachable)) return undefined;
  const m = error.message;
  if (/Talking to programs/i.test(m)) return "local";
  if (/switched off|can't run programs/i.test(m)) return "off";
  if (/chose not to run/i.test(m)) return "declined";
  if (/not found|No such file|ENOENT/i.test(m)) return "missing";
  return "stopped";
}

let ready = false, shown = false, reading = null;
async function read() {
  for (let attempt = 0; ; attempt++) {
    try {
      return { g: await glance(await window.lobby.state.get("sphere").catch(() => undefined)) };
    } catch (error) {
      const why = whyOf(error);
      if (why !== undefined) return { why };
      if (attempt >= RETRIES.length) return { why: "stopped" };
      await new Promise((r) => setTimeout(r, RETRIES[attempt]));
    }
  }
}
function refresh() {
  if (!ready || reading) return reading;
  reading = read().then(({ g, why }) => {
    if (g === null) return drawNeed("join");
    if (g) {
      shown = true;
      window.lobby.state.get("sphere").then((s) => s ?? window.lobby.state.set("sphere", g.id)).catch(() => undefined);
      return draw(g);
    }
    // A read that fails once leaves the last good one in place; the next read says so if it lasts.
    if (why === "stopped" && shown) { shown = false; return; }
    if (why === "off" || why === "declined") ready = false;   // no more reads until a click
    drawNeed(why);
  }).finally(() => { reading = null; });
  return reading;
}

// Loading: the stage and a line in grey, until the first read lands.
stage.replaceChildren(el("span", { class: "c-skel" }));
lines.replaceChildren(el("span", { class: "c-skel skel-line" }));
// Nothing is read until the person allows it here, or the page has opened a Sphere, which it notes in state.
async function wake() {
  if (!ready) ready = (await window.lobby.state.get("sphere").catch(() => undefined)) !== undefined;
  if (ready) refresh();
  else drawNeed("first");
}
wake();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") wake(); });
setInterval(() => { if (document.visibilityState === "visible") wake(); }, 30_000);
document.addEventListener("click", () => window.lobby.openPage().catch(() => undefined));
