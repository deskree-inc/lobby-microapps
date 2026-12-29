// src/dom.ts
var $ = (id) => document.getElementById(id);
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === void 0 || v === false) continue;
    if (k.startsWith("aria-") || k.startsWith("data-") || k === "role" || k === "for") e.setAttribute(k, String(v));
    else e[k] = v;
  }
  e.append(...kids.filter((k) => k !== false && k !== null && k !== void 0));
  return e;
}
var button = (text, onclick, className = "btn", props = {}) => h("button", { type: "button", className, onclick, ...props }, text);
var many = (n, one, more = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : more}`;
var announce = (text) => {
  $("said").textContent = text;
};

// src/news.ts
var nameOf = (room2, p) => room2.people.find((x) => x.p === p)?.name ?? "Someone";
var size = (n) => n === null ? "" : `${n.toLocaleString("en-US")} ${n === 1 ? "line" : "lines"}`;
function news(before, now2, you) {
  if (!before) return void 0;
  for (const s of now2.swaps) {
    const at = s.sides.findIndex((x) => x.p === you);
    if (at < 0) continue;
    const mine = s.sides[at], other = s.sides[1 - at], was = before.swaps.find((x) => x.id === s.id), who = nameOf(now2, other.p);
    if (!was && s.state === "asked" && !s.yes.includes(you)) return { title: `Swap reviews with ${who}?`.slice(0, 80), body: `Theirs: ${other.pr.title}${size(other.pr.lines) && `, ${size(other.pr.lines)}`}. Yours: ${mine.pr.title}${size(mine.pr.lines) && `, ${size(mine.pr.lines)}`}.`.slice(0, 240) };
    if (was?.state === "asked" && s.state === "on" && was.yes.includes(you)) return { title: `${who} said yes`.slice(0, 80), body: `Review now: ${other.pr.title}`.slice(0, 240) };
    if (was && s.done.includes(other.p) && !was.done.includes(other.p)) return { title: `${who} reviewed yours`.slice(0, 80), body: mine.pr.title.slice(0, 240) };
  }
  return void 0;
}

// src/protocol.ts
var MOST_PRS = 5;
var TITLE = 120;
var keyOf = (pr) => `${pr.repo.toLowerCase()}#${pr.number}`;
var isRepo = (s) => typeof s === "string" && /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(s);
var urlOf = (pr) => `https://github.com/${pr.repo}/pull/${pr.number}/files`;
var whole = (v, most) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : void 0;
function readPr(v) {
  const x = v;
  if (!x || typeof x !== "object" || !isRepo(x.repo)) return void 0;
  const number = whole(x.number, 1e9);
  if (!number) return void 0;
  const title = typeof x.title === "string" ? x.title.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, TITLE) : "";
  const files = whole(x.files, 1e6);
  return { repo: x.repo, number, title: title || `#${number}`, lines: whole(x.lines, 1e8) ?? null, ...files === void 0 ? {} : { files } };
}
var isRoom = (v) => {
  const r = v;
  return !!r && typeof r === "object" && r.t === "room" && Array.isArray(r.people) && Array.isArray(r.swaps);
};

// src/seat.ts
var lobby = window.lobby;
async function readChoice() {
  const v = await lobby.state.get("choice").catch(() => void 0);
  return { mode: v?.mode === "busy" || v?.mode === "off" ? v.mode : "now", up: Array.isArray(v?.up) ? v.up.filter((k) => typeof k === "string").slice(0, MOST_PRS) : [] };
}
var saveChoice = (c) => lobby.state.set("choice", c).catch(() => void 0);
async function readRadar() {
  let got;
  try {
    got = await lobby.tools.call("pr-radar", "list_prs", { filter: "mine" });
  } catch (e) {
    return { state: /may not use/i.test(String(e?.message ?? e)) ? "off" : "missing" };
  }
  const v = got;
  if (!v || !Array.isArray(v.prs) || !Array.isArray(v.repos) || typeof v.readAt !== "string") return { state: "empty" };
  const prs = v.prs.flatMap((p) => {
    if (p.yours !== true || p.draft === true || p.reviewDecision === "approved") return [];
    const lines = typeof p.linesAdded === "number" && typeof p.linesRemoved === "number" ? p.linesAdded + p.linesRemoved : null;
    const pr = readPr({ repo: p.repo, number: p.number, title: p.title, lines });
    return pr ? [pr] : [];
  });
  return { state: "ok", prs, repos: v.repos.flatMap((r) => typeof r.repo === "string" ? [r.repo] : []), at: Date.parse(v.readAt) || null, unsized: prs.some((p) => p.lines === null) };
}
async function agentBusy() {
  const feed = await lobby.sessions.read().catch(() => void 0);
  return feed?.granted ? feed.records.some((r) => r.status === "running") : void 0;
}
var isFree = (mode, busy2) => mode === "now" || mode === "busy" && busy2 === true;
function behind(room2, you, choice2, radar2, busy2, toldCan2) {
  const me = room2.people.find((x) => x.p === you), say2 = [];
  if (!me) return { say: say2, can: toldCan2 };
  const up = radar2.state === "ok" ? radar2.prs.filter((p) => choice2.up.includes(keyOf(p))) : [];
  if (up.length < me.prs.length || up.length > 0 && me.prs.length === 0 || JSON.stringify(up.slice(0, me.prs.length)) !== JSON.stringify(me.prs) || up.length > me.prs.length && room2.people.length <= 25) say2.push({ t: "offer", prs: up });
  const watched = new Set(radar2.state === "ok" ? radar2.repos.map((r) => r.toLowerCase()) : []);
  const can = [...new Set(room2.people.filter((x) => x.p !== you).flatMap((x) => x.prs.map((p) => p.repo.toLowerCase())))].filter((r) => watched.has(r)).sort(), key = `${you}:${can.join()}`;
  if (key !== toldCan2) say2.push({ t: "can", repos: can });
  if (isFree(choice2.mode, busy2) !== me.free) say2.push({ t: "free", on: isFree(choice2.mode, busy2) });
  return { say: say2, can: key };
}

// src/page.ts
var lobby2 = window.lobby;
var shared = lobby2.shared;
var notice = $("notice");
var start = $("start");
var roomEl = $("room");
var deal = $("deal");
var mineEl = $("mine");
var others = $("others");
var bar = $("bar");
var now;
var room;
var choice = { mode: "now", up: [] };
var radar = { state: "empty" };
var radarAt = 0;
var busy;
var hello = 0;
var where = typeof lobby2.surface === "function" ? await lobby2.surface().catch(() => "page") : "page";
var send = (m) => void shared.send(m).then((r) => {
  if (!r.ok) say(r.reason, "bad");
}, () => void 0);
function say(text, tone = "", ...acts) {
  notice.hidden = !text;
  notice.className = `notice ${tone}`;
  notice.replaceChildren(h("p", {}, text), ...acts, button("Close", () => say(""), "btn quiet"));
  if (text) announce(text);
}
var put = (e, ...kids) => e.replaceChildren(...kids.filter((k) => k !== false));
var nameOf2 = (p) => room?.people.find((x) => x.p === p)?.name ?? "Someone who left";
var mySwap = () => room?.swaps.find((s) => (s.state === "asked" || s.state === "on") && s.sides.some((x) => x.p === now?.you));
var toldCan = "";
var telling = Promise.resolve();
function tell(oldest) {
  if (where !== "background") return;
  telling = telling.then(async () => {
    if (!room || !now) return;
    if (Date.now() - radarAt > oldest) {
      radar = await readRadar();
      radarAt = Date.now();
    }
    [choice, busy] = await Promise.all([readChoice(), agentBusy()]);
    if (!room || !now) return;
    const next = behind(room, now.you, choice, radar, busy, toldCan);
    toldCan = next.can;
    next.say.forEach(send);
  }).catch(() => void 0);
}
async function choose(next) {
  choice = next;
  draw();
  await saveChoice(next);
  send({ t: "ask" });
}
function onSession(next) {
  const joined = !!next && !now;
  now = next;
  if (!now) {
    room = void 0;
    clearInterval(hello);
  }
  if (joined) {
    toldCan = "";
    say("");
    send({ t: "ask" });
    clearInterval(hello);
    hello = window.setInterval(() => {
      if (room || !now) clearInterval(hello);
      else send({ t: "ask" });
    }, 1e3);
  }
  draw();
}
shared.onChange(onSession);
shared.onMessage((data) => {
  if (!isRoom(data)) return;
  const before = room;
  room = data;
  tell(1e4);
  const n = now && news(before, room, now.you);
  if (n && where === "background") void lobby2.notify(n).catch(() => void 0);
  if (n && where !== "background") announce(`${n.title}. ${n.body}`);
  draw();
});
function side(label, pr, most, open) {
  const w = pr.lines === null ? 0 : Math.max(3, Math.round(Math.log(pr.lines + 1) / Math.log(most + 1) * 100)), track = h("div", { className: "track" }, h("i"));
  track.firstChild.style.width = `${w}%`;
  return h(
    "div",
    { className: "side" },
    h("p", { className: "small" }, label),
    h("p", { className: "title" }, pr.title),
    h("p", { className: "small mono" }, `${pr.repo} #${pr.number}`),
    h("p", { className: "lines" }, pr.lines === null ? "Size not known" : size(pr.lines)),
    track,
    open && button("Open their change", () => void lobby2.openLink(urlOf(pr)), "btn main", { title: urlOf(pr) })
  );
}
function drawDeal() {
  const s = mySwap(), me = room?.people.find((x) => x.p === now?.you);
  if (!s || !now) {
    const last = [...room?.swaps ?? []].reverse().find((x) => x.sides.some((y) => y.p === now?.you) && (x.state === "off" || x.state === "done")), alone = (room?.people.length ?? 1) < 2;
    const who2 = last && nameOf2(last.sides.find((x) => x.p !== now?.you).p);
    const line = alone ? "You're the only one here. Copy the invitation and send it to your team." : !me?.prs.length ? "Put one of your pull requests up, and someone with one about as big is asked to swap." : !me.free ? choice.mode === "busy" ? "You're asked as soon as one of your agents is working." : "You won't be asked until you're ready again." : "Looking for someone with a change about as big.";
    deal.className = "deal idle";
    deal.replaceChildren(h("h2", {}, last?.state === "done" ? `You and ${who2} are done. Both reviewed.` : last?.why ? `No swap with ${who2}: ${last.why}.` : alone ? "Waiting for your team" : "No swap yet"), h("p", {}, line));
    return;
  }
  const i = s.sides.findIndex((x) => x.p === now.you), mine = s.sides[i], other = s.sides[1 - i], who = nameOf2(other.p), most = Math.max(mine.pr.lines ?? 0, other.pr.lines ?? 0, 50);
  const said = s.yes.includes(now.you), did = s.done.includes(now.you), theirs = s.done.includes(other.p);
  deal.className = `deal ${s.state}`;
  deal.replaceChildren(
    h("h2", {}, s.state === "asked" ? said ? `Waiting for ${who}` : s.yes.length ? `${who} asks you to swap reviews` : `Swap reviews with ${who}?` : did ? `Waiting for ${who} to finish yours` : `Review ${who}'s now`),
    h("div", { className: "sides" }, side(s.state === "asked" ? "You review" : did ? "You reviewed" : "You review", other.pr, most, s.state === "on" && !did), side(s.state === "asked" ? `${who} reviews` : theirs ? `${who} reviewed` : `${who} is reviewing`, mine.pr, most, false)),
    h(
      "div",
      { className: "acts" },
      s.state === "asked" && !said && button("Swap", () => send({ t: "yes", id: s.id }), "btn main"),
      s.state === "asked" && button(said ? "Take it back" : "Not this one", () => send({ t: "no", id: s.id }), "btn quiet"),
      s.state === "on" && !did && button("I've reviewed it", () => send({ t: "done", id: s.id }), "btn"),
      s.state === "on" && !s.done.length && button("Call it off", () => send({ t: "no", id: s.id }), "btn quiet"),
      s.state === "on" && theirs && !did && h("p", { className: "small" }, `${who} has finished yours.`)
    )
  );
}
function ago(t) {
  const m = Math.round((Date.now() - t) / 6e4);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 60 * 24 ? `${many(Math.round(m / 60), "hour")} ago` : `${many(Math.round(m / 1440), "day")} ago`;
}
async function toggle(pr, on) {
  const key = keyOf(pr);
  await choose({ ...choice, up: on ? [...choice.up.filter((k) => k !== key), key].slice(-MOST_PRS) : choice.up.filter((k) => k !== key) });
}
function drawMine() {
  const again = button("Look again", () => void load(), "link");
  if (radar.state !== "ok") {
    mineEl.replaceChildren(
      h("h3", {}, "Your pull requests"),
      h("p", { className: "small" }, radar.state === "missing" ? "Review swap takes them from PR radar. Add PR radar from Community apps, watch your projects there and refresh it." : radar.state === "off" ? "Review swap takes them from PR radar, and that is switched off for it." : "PR radar hasn't read any yet. Open it, watch your projects and refresh."),
      h("div", { className: "acts" }, radar.state === "off" && button("Open settings", () => void lobby2.openSettings(), "btn"), again)
    );
    return;
  }
  const up = radar.prs.filter((p) => choice.up.includes(keyOf(p)));
  put(
    mineEl,
    h("h3", {}, "Your pull requests"),
    h("p", { className: "small" }, "Only the ones you switch on are shown to the room."),
    radar.prs.length ? h("ul", {}, ...radar.prs.map((p) => {
      const on = up.includes(p);
      return h("li", {}, h("label", {}, h("input", { type: "checkbox", checked: on, onchange: (e) => void toggle(p, e.target.checked) }), h("span", {}, h("b", {}, p.title), h("span", { className: "small" }, [`${p.repo} #${p.number}`, size(p.lines)].filter(Boolean).join(", ")))));
    })) : h("p", {}, "None of yours is waiting for a review."),
    radar.unsized && h("p", { className: "small" }, "PR radar didn't say how big they are. Update it and refresh it, so the swaps are fair."),
    h("p", { className: "small" }, radar.at ? `As PR radar read them ${ago(radar.at)}. ` : "", again)
  );
}
var MODES = [["now", "Ready now"], ["busy", "While my agent works"], ["off", "Not now"]];
async function setMode(mode) {
  if (mode === "busy" && busy === void 0 && !await lobby2.permissions.request(["sessions"]).catch(() => false)) {
    say("Without seeing your agent sessions, it can't tell when your agent is working.");
    drawBar();
    return;
  }
  busy = await agentBusy();
  if (mode === "off") send({ t: "free", on: false, drop: true });
  await choose({ ...choice, mode });
}
function drawBar() {
  const host = now?.role === "host";
  put(
    bar,
    h("h1", {}, "Review swap"),
    h("div", { className: "modes", role: "group", "aria-label": "When to ask you" }, ...MODES.map(([m, label]) => button(label, () => void setMode(m), "mode", { "aria-pressed": String(choice.mode === m) }))),
    h("span", { className: "grow" }),
    host && button("Copy invitation", async (e) => {
      const b = e.currentTarget, r = await shared.copyInvitation();
      b.textContent = r.ok ? "Copied" : "Copy invitation";
      if (!r.ok) say(r.reason, "bad");
      else setTimeout(() => {
        b.textContent = "Copy invitation";
      }, 1600);
    }, "btn"),
    button(host ? "End the room" : "Leave", () => void shared.leave(), "btn quiet")
  );
}
function drawOthers() {
  if (!room || !now) return;
  const me = room.people.find((x) => x.p === now.you), taken = !!mySwap(), rest = room.people.filter((x) => x.p !== now.you);
  const open = (p) => room.swaps.find((s) => (s.state === "asked" || s.state === "on") && s.sides.some((x) => x.p === p));
  const reviewed = (p, pr) => room.swaps.some((s) => (s.state === "on" || s.state === "done") && s.sides.some((x) => x.p === p && keyOf(x.pr) === keyOf(pr)));
  put(others, h("h3", {}, "In the room"), rest.length ? h("ul", {}, ...rest.map((x) => {
    const s = open(x.p), state = s ? s.state === "on" ? "reviewing now" : "being asked" : x.free ? "ready" : "not now";
    return h(
      "li",
      {},
      h("p", {}, h("b", {}, x.name), " ", h("span", { className: `small ${x.free && !s ? "ready" : ""}` }, state)),
      ...x.prs.map((pr) => {
        const near = [...me?.prs ?? []].filter((y) => !reviewed(now.you, y)).sort((a, b) => Math.abs((a.lines ?? 0) - (pr.lines ?? 0)) - Math.abs((b.lines ?? 0) - (pr.lines ?? 0)))[0], can = radar.state === "ok" && radar.repos.some((r) => r.toLowerCase() === pr.repo.toLowerCase());
        return h(
          "div",
          { className: "theirs" },
          h("span", {}, pr.title, h("span", { className: "small" }, [`${pr.repo} #${pr.number}`, size(pr.lines)].filter(Boolean).join(", "))),
          reviewed(x.p, pr) ? h("span", { className: "small" }, "in a swap") : !!near && can && !s && !taken && button("Ask to swap", () => send({ t: "want", p: x.p, theirs: keyOf(pr), mine: keyOf(near) }), "btn small-btn")
        );
      }),
      !x.prs.length && h("p", { className: "small" }, "Nothing up yet")
    );
  })) : h("p", { className: "small" }, "Nobody else yet."), room.count > 0 && h("p", { className: "small" }, `${many(room.count, "swap")} finished here.`));
}
function draw() {
  start.hidden = !!now;
  roomEl.hidden = !now;
  if (!now) return;
  drawBar();
  deal.hidden = !room;
  $("wait").hidden = !!room;
  if (now.state === "reconnecting") say("Reconnecting\u2026");
  drawDeal();
  drawMine();
  drawOthers();
}
async function load() {
  [choice, radar, busy] = await Promise.all([readChoice(), readRadar(), agentBusy()]);
  radarAt = Date.now();
  draw();
}
$("open").addEventListener("click", async () => {
  const r = await shared.open();
  if (!r.ok) say(r.reason, "bad");
});
$("join").addEventListener("click", async () => {
  const r = await shared.join();
  if (!r.ok && !/did not join/.test(r.reason)) say(r.reason, "bad");
});
document.addEventListener("visibilitychange", () => {
  if (where !== "background" && document.visibilityState === "visible") void load();
});
setInterval(() => tell(6e4), 15e3);
await load();
onSession(await shared.current().catch(() => void 0));
