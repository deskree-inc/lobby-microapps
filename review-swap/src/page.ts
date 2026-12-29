// The page: a room of teammates, the pull requests this person puts up, and the one swap that is theirs to answer. Names
// and titles are other people's words, so they only ever go on as text.
import { $, announce, button, h, many } from "./dom";
import { news, size } from "./news";
import { keyOf, isRoom, MOST_PRS, urlOf, type Pr, type Room, type Swap, type ToHost } from "./protocol";
import { agentBusy, behind, readChoice, readRadar, saveChoice, type Choice, type Mode, type Radar } from "./seat";

const lobby = window.lobby, shared = lobby.shared;
const notice = $("notice"), start = $("start"), roomEl = $("room"), deal = $("deal"), mineEl = $("mine"), others = $("others"), bar = $("bar");
let now: SharedNow | undefined, room: Room | undefined, choice: Choice = { mode: "now", up: [] }, radar: Radar = { state: "empty" }, radarAt = 0, busy: boolean | undefined, hello = 0;
const where = typeof lobby.surface === "function" ? await lobby.surface().catch(() => "page" as const) : "page" as const;

const send = (m: ToHost) => void shared.send(m as never).then((r) => { if (!r.ok) say(r.reason, "bad"); }, () => undefined);
function say(text: string, tone: "" | "bad" = "", ...acts: HTMLElement[]) {
  notice.hidden = !text;
  notice.className = `notice ${tone}`;
  notice.replaceChildren(h("p", {}, text), ...acts, button("Close", () => say(""), "btn quiet"));
  if (text) announce(text);
}
const put = (e: HTMLElement, ...kids: (Node | string | false)[]) => e.replaceChildren(...kids.filter((k): k is Node | string => k !== false));
const nameOf = (p: number) => room?.people.find((x) => x.p === p)?.name ?? "Someone who left";
const mySwap = () => room?.swaps.find((s) => (s.state === "asked" || s.state === "on") && s.sides.some((x) => x.p === now?.you));

/** Only in the page Lobby keeps loaded for the session: reads afresh what the person chose, and tells the room. */
let toldCan = "", telling = Promise.resolve();
function tell(oldest: number) {
  if (where !== "background") return;
  telling = telling.then(async () => {
    if (!room || !now) return;
    if (Date.now() - radarAt > oldest) { radar = await readRadar(); radarAt = Date.now(); }
    [choice, busy] = await Promise.all([readChoice(), agentBusy()]);
    if (!room || !now) return;
    const next = behind(room, now.you, choice, radar, busy, toldCan);
    toldCan = next.can;
    next.say.forEach(send);
  }).catch(() => undefined);
}
/** Saves the choice. The room's answer to "ask" reaches the page above too, which then reads the choice. */
async function choose(next: Choice) { choice = next; draw(); await saveChoice(next); send({ t: "ask" }); }

// --- the session ----------------------------------------------------------------------------------------------------
function onSession(next: SharedNow | undefined) {
  const joined = !!next && !now;
  now = next;
  if (!now) { room = undefined; clearInterval(hello); }
  if (joined) {
    toldCan = "";
    say("");
    // (the first can go before host.js counts this person in)
    send({ t: "ask" });
    clearInterval(hello);
    hello = window.setInterval(() => { if (room || !now) clearInterval(hello); else send({ t: "ask" }); }, 1000);
  }
  draw();
}
shared.onChange(onSession);
shared.onMessage((data) => {
  if (!isRoom(data)) return;
  const before = room;
  room = data;
  tell(10_000);
  // The page Lobby keeps loaded for the session is the one that notifies, so nobody is told twice.
  const n = now && news(before, room, now.you);
  if (n && where === "background") void lobby.notify(n).catch(() => undefined);
  if (n && where !== "background") announce(`${n.title}. ${n.body}`);
  draw();
});

// --- the swap in front of the person --------------------------------------------------------------------------------
function side(label: string, pr: Pr, most: number, open: boolean): HTMLElement {
  const w = pr.lines === null ? 0 : Math.max(3, Math.round((Math.log(pr.lines + 1) / Math.log(most + 1)) * 100)), track = h("div", { className: "track" }, h("i"));
  (track.firstChild as HTMLElement).style.width = `${w}%`;
  return h("div", { className: "side" }, h("p", { className: "small" }, label), h("p", { className: "title" }, pr.title), h("p", { className: "small mono" }, `${pr.repo} #${pr.number}`),
    h("p", { className: "lines" }, pr.lines === null ? "Size not known" : size(pr.lines)), track, open && button("Open their change", () => void lobby.openLink(urlOf(pr)), "btn main", { title: urlOf(pr) }));
}
function drawDeal() {
  const s = mySwap(), me = room?.people.find((x) => x.p === now?.you);
  if (!s || !now) {
    const last = [...(room?.swaps ?? [])].reverse().find((x) => x.sides.some((y) => y.p === now?.you) && (x.state === "off" || x.state === "done")), alone = (room?.people.length ?? 1) < 2;
    const who = last && nameOf(last.sides.find((x) => x.p !== now?.you)!.p);
    const line = alone ? "You're the only one here. Copy the invitation and send it to your team." : !me?.prs.length ? "Put one of your pull requests up, and someone with one about as big is asked to swap." : !me.free ? choice.mode === "busy" ? "You're asked as soon as one of your agents is working." : "You won't be asked until you're ready again." : "Looking for someone with a change about as big.";
    deal.className = "deal idle";
    deal.replaceChildren(h("h2", {}, last?.state === "done" ? `You and ${who} are done. Both reviewed.` : last?.why ? `No swap with ${who}: ${last.why}.` : alone ? "Waiting for your team" : "No swap yet"), h("p", {}, line));
    return;
  }
  const i = s.sides.findIndex((x) => x.p === now!.you), mine = s.sides[i]!, other = s.sides[1 - i]!, who = nameOf(other.p), most = Math.max(mine.pr.lines ?? 0, other.pr.lines ?? 0, 50);
  const said = s.yes.includes(now.you), did = s.done.includes(now.you), theirs = s.done.includes(other.p);
  deal.className = `deal ${s.state}`;
  deal.replaceChildren(
    h("h2", {}, s.state === "asked" ? (said ? `Waiting for ${who}` : s.yes.length ? `${who} asks you to swap reviews` : `Swap reviews with ${who}?`) : did ? `Waiting for ${who} to finish yours` : `Review ${who}'s now`),
    h("div", { className: "sides" }, side(s.state === "asked" ? "You review" : did ? "You reviewed" : "You review", other.pr, most, s.state === "on" && !did), side(s.state === "asked" ? `${who} reviews` : theirs ? `${who} reviewed` : `${who} is reviewing`, mine.pr, most, false)),
    h("div", { className: "acts" },
      s.state === "asked" && !said && button("Swap", () => send({ t: "yes", id: s.id }), "btn main"),
      s.state === "asked" && button(said ? "Take it back" : "Not this one", () => send({ t: "no", id: s.id }), "btn quiet"),
      s.state === "on" && !did && button("I've reviewed it", () => send({ t: "done", id: s.id }), "btn"),
      s.state === "on" && !s.done.length && button("Call it off", () => send({ t: "no", id: s.id }), "btn quiet"),
      s.state === "on" && theirs && !did && h("p", { className: "small" }, `${who} has finished yours.`)));
}

// --- what this person puts up ---------------------------------------------------------------------------------------
function ago(t: number): string { const m = Math.round((Date.now() - t) / 60_000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 60 * 24 ? `${many(Math.round(m / 60), "hour")} ago` : `${many(Math.round(m / 1440), "day")} ago`; }
async function toggle(pr: Pr, on: boolean) {
  const key = keyOf(pr);
  await choose({ ...choice, up: on ? [...choice.up.filter((k) => k !== key), key].slice(-MOST_PRS) : choice.up.filter((k) => k !== key) });
}
function drawMine() {
  const again = button("Look again", () => void load(), "link");
  if (radar.state !== "ok") {
    mineEl.replaceChildren(h("h3", {}, "Your pull requests"), h("p", { className: "small" }, radar.state === "missing" ? "Review swap takes them from PR radar. Add PR radar from Community apps, watch your projects there and refresh it." : radar.state === "off" ? "Review swap takes them from PR radar, and that is switched off for it." : "PR radar hasn't read any yet. Open it, watch your projects and refresh."),
      h("div", { className: "acts" }, radar.state === "off" && button("Open settings", () => void lobby.openSettings(), "btn"), again));
    return;
  }
  const up = radar.prs.filter((p) => choice.up.includes(keyOf(p)));
  put(mineEl, h("h3", {}, "Your pull requests"), h("p", { className: "small" }, "Only the ones you switch on are shown to the room."),
    radar.prs.length ? h("ul", {}, ...radar.prs.map((p) => { const on = up.includes(p); return h("li", {}, h("label", {}, h("input", { type: "checkbox", checked: on, onchange: (e: Event) => void toggle(p, (e.target as HTMLInputElement).checked) }), h("span", {}, h("b", {}, p.title), h("span", { className: "small" }, [`${p.repo} #${p.number}`, size(p.lines)].filter(Boolean).join(", "))))); }))
      : h("p", {}, "None of yours is waiting for a review."),
    radar.unsized && h("p", { className: "small" }, "PR radar didn't say how big they are. Update it and refresh it, so the swaps are fair."),
    h("p", { className: "small" }, radar.at ? `As PR radar read them ${ago(radar.at)}. ` : "", again));
}

// --- the room -------------------------------------------------------------------------------------------------------
const MODES: [Mode, string][] = [["now", "Ready now"], ["busy", "While my agent works"], ["off", "Not now"]];
async function setMode(mode: Mode) {
  // Asked straight from the click, as Lobby needs.
  if (mode === "busy" && busy === undefined && !(await lobby.permissions.request(["sessions"]).catch(() => false))) { say("Without seeing your agent sessions, it can't tell when your agent is working."); drawBar(); return; }
  busy = await agentBusy();
  if (mode === "off") send({ t: "free", on: false, drop: true });
  await choose({ ...choice, mode });
}
function drawBar() {
  const host = now?.role === "host";
  put(bar, h("h1", {}, "Review swap"),
    h("div", { className: "modes", role: "group", "aria-label": "When to ask you" }, ...MODES.map(([m, label]) => button(label, () => void setMode(m), "mode", { "aria-pressed": String(choice.mode === m) }))), h("span", { className: "grow" }),
    host && button("Copy invitation", async (e) => { const b = e.currentTarget as HTMLButtonElement, r = await shared.copyInvitation(); b.textContent = r.ok ? "Copied" : "Copy invitation"; if (!r.ok) say(r.reason, "bad"); else setTimeout(() => { b.textContent = "Copy invitation"; }, 1600); }, "btn"),
    button(host ? "End the room" : "Leave", () => void shared.leave(), "btn quiet"));
}
function drawOthers() {
  if (!room || !now) return;
  const me = room.people.find((x) => x.p === now!.you), taken = !!mySwap(), rest = room.people.filter((x) => x.p !== now!.you);
  const open = (p: number) => room!.swaps.find((s) => (s.state === "asked" || s.state === "on") && s.sides.some((x) => x.p === p));
  const reviewed = (p: number, pr: Pr) => room!.swaps.some((s) => (s.state === "on" || s.state === "done") && s.sides.some((x) => x.p === p && keyOf(x.pr) === keyOf(pr)));
  put(others, h("h3", {}, "In the room"), rest.length ? h("ul", {}, ...rest.map((x) => {
    const s = open(x.p), state = s ? (s.state === "on" ? "reviewing now" : "being asked") : x.free ? "ready" : "not now";
    return h("li", {}, h("p", {}, h("b", {}, x.name), " ", h("span", { className: `small ${x.free && !s ? "ready" : ""}` }, state)),
      ...x.prs.map((pr) => {
        // The change of this person's that is nearest in size goes with it.
        const near = [...(me?.prs ?? [])].filter((y) => !reviewed(now!.you, y)).sort((a, b) => Math.abs((a.lines ?? 0) - (pr.lines ?? 0)) - Math.abs((b.lines ?? 0) - (pr.lines ?? 0)))[0], can = radar.state === "ok" && radar.repos.some((r) => r.toLowerCase() === pr.repo.toLowerCase());
        return h("div", { className: "theirs" }, h("span", {}, pr.title, h("span", { className: "small" }, [`${pr.repo} #${pr.number}`, size(pr.lines)].filter(Boolean).join(", "))),
          reviewed(x.p, pr) ? h("span", { className: "small" }, "in a swap") : !!near && can && !s && !taken && button("Ask to swap", () => send({ t: "want", p: x.p, theirs: keyOf(pr), mine: keyOf(near) }), "btn small-btn"));
      }), !x.prs.length && h("p", { className: "small" }, "Nothing up yet"));
  })) : h("p", { className: "small" }, "Nobody else yet."), room.count > 0 && h("p", { className: "small" }, `${many(room.count, "swap")} finished here.`));
}
function draw() {
  start.hidden = !!now;
  roomEl.hidden = !now;
  if (!now) return;
  drawBar();
  deal.hidden = !room;
  $("wait").hidden = !!room;
  if (now.state === "reconnecting") say("Reconnecting…");
  drawDeal(); drawMine(); drawOthers();
}

async function load() {
  [choice, radar, busy] = await Promise.all([readChoice(), readRadar(), agentBusy()]);
  radarAt = Date.now();
  draw();
}
$("open").addEventListener("click", async () => { const r = await shared.open(); if (!r.ok) say(r.reason, "bad"); });
$("join").addEventListener("click", async () => { const r = await shared.join(); if (!r.ok && !/did not join/.test(r.reason)) say(r.reason, "bad"); });
document.addEventListener("visibilitychange", () => { if (where !== "background" && document.visibilityState === "visible") void load(); });
// Lobby's news of the agents doesn't reach the page it keeps loaded, and nobody clicks there: it looks for itself.
setInterval(() => tell(60_000), 15_000);

await load();
onSession(await shared.current().catch(() => undefined));
