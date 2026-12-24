// src/desk.ts
var OS = { mac: "Mac", windows: "Windows", linux: "Linux" };
var REACH = 8;
var SIDES = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
var same = (a, b) => a.x === b.x && a.y === b.y;
var touch = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
function reached(computers) {
  const got = /* @__PURE__ */ new Set(), queue = [{ x: 0, y: 0 }];
  for (let at = queue.pop(); at; at = queue.pop()) {
    for (const c of computers) if (c.able && !got.has(c.id) && touch(at, c.at)) {
      got.add(c.id);
      queue.push(c.at);
    }
  }
  return got;
}
function screens(s) {
  if (s.main) {
    const { main } = s, live = s.on && main.connected;
    return [
      { id: "main", name: main.name, os: main.os, at: { x: 0, y: 0 }, here: false, mouse: live && !main.moving, lit: live, say: !s.on ? "Sharing is off" : live ? main.moving ? "Lending its mouse" : "Has the mouse" : "Looking for it", tone: live ? "good" : "away" },
      { id: "here", name: s.here.name, os: s.here.os, at: { x: 1, y: 0 }, here: true, mouse: live && main.moving, lit: live && !s.needsAccess, say: s.on && s.needsAccess ? "Needs your permission" : "This computer", tone: s.on && s.needsAccess ? "wait" : "good" }
    ];
  }
  const got = reached(s.computers), away = s.computers.some((c) => c.active);
  return [
    { id: "here", name: s.here.name, os: s.here.os, at: { x: 0, y: 0 }, here: true, mouse: !away, lit: true, say: s.on && s.needsAccess ? "Needs your permission" : "This computer", tone: s.on && s.needsAccess ? "wait" : "good" },
    ...s.computers.map((c) => {
      const lit = s.on && !s.needsAccess && got.has(c.id);
      return {
        id: c.id,
        name: c.name,
        os: c.os,
        at: c.at,
        here: false,
        mouse: c.active,
        lit,
        tone: lit ? "good" : c.connected ? "wait" : "away",
        say: !s.on ? "Sharing is off" : !c.connected ? "Not reachable now" : !c.able ? "Needs permission there" : !got.has(c.id) ? "Not next to a screen" : c.active ? "Has the mouse" : "Ready"
      };
    })
  ];
}
var list = (names) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
function sentence(s) {
  if (s.main) {
    if (!s.on) return `Not following ${s.main.name} for now.`;
    if (!s.main.connected) return `Looking for ${s.main.name} on this network.`;
    return s.main.moving ? `${s.main.name}'s mouse and keyboard are on this computer.` : `Follows ${s.main.name}'s mouse and keyboard.`;
  }
  if (s.computers.length === 0) return "One mouse and keyboard for all your computers.";
  if (!s.on) return "Sharing is off. Each computer uses its own mouse.";
  if (s.needsAccess) return "Sharing starts once you allow it.";
  const now2 = s.computers.find((c) => c.active);
  if (now2) return `Your mouse and keyboard are on ${now2.name}.`;
  const got = reached(s.computers), names = s.computers.filter((c) => got.has(c.id)).map((c) => c.name);
  return names.length > 0 ? `Push the pointer off the edge to reach ${list(names)}.` : `Waiting for ${list(s.computers.map((c) => c.name))}.`;
}

// src/page.ts
var desk = window.lobby.desk;
var byId = (id) => document.getElementById(id);
var stage = byId("stage");
var holder = byId("screens");
var slots = byId("slots");
var cursor = byId("cursor");
var card = byId("card");
var RATIO = 0.66;
var WIDEST = 330;
var now;
var problem = "";
var selected;
var drag;
var view = { w: 0, h: 0, x: 0, y: 0 };
var ready = () => now?.state === "ready" ? now : void 0;
var spot = (at) => ({ x: view.x + at.x * view.w, y: view.y + at.y * view.h });
var put = (el, x, y) => {
  el.style.transform = `translate(${x}px, ${y}px)`;
};
async function act(work) {
  const answer = await work;
  problem = !answer || answer.ok || answer.reason.startsWith("The person closed") ? "" : answer.reason;
  now = desk && await desk.status();
  draw();
  return answer?.ok === true;
}
function fit(all) {
  const room = stage.getBoundingClientRect();
  const xs = all.map((c) => c.at.x), ys = all.map((c) => c.at.y);
  const left = Math.min(...xs), top = Math.min(...ys), wide = Math.max(...xs) - left + 1, high = Math.max(...ys) - top + 1;
  const spare = ready()?.main ? 0.4 : 1.3;
  const w = Math.min(WIDEST, room.width / (wide + spare), room.height / RATIO / (high + spare * 0.75));
  const h = w * RATIO;
  view = { w, h, x: (room.width - wide * w) / 2 - left * w, y: (room.height - high * h) / 2 - top * h };
}
function screenOf(c) {
  let el = holder.querySelector(`[data-id="${c.id}"]`);
  if (!el) {
    el = document.createElement("div");
    el.dataset.id = c.id;
    el.tabIndex = 0;
    el.setAttribute("role", "group");
    const glass = document.createElement("div"), head = document.createElement("div");
    glass.className = "glass";
    for (const name of ["name", "os"]) head.append(Object.assign(document.createElement("span"), { className: name }));
    glass.append(head, Object.assign(document.createElement("span"), { className: "state" }));
    el.append(glass);
    if (c.id !== "here" && c.id !== "main") {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "more";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 18 18");
      for (const x of [3, 9, 15]) {
        const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        for (const [k, v] of Object.entries({ cx: x, cy: 9, r: 1.8 })) dot.setAttribute(k, String(v));
        svg.append(dot);
      }
      more.append(svg);
      more.addEventListener("pointerdown", (e) => e.stopPropagation());
      more.addEventListener("click", () => openCard(c.id));
      el.append(more);
      el.addEventListener("pointerdown", (e) => pick(e, c.id));
      el.addEventListener("keydown", (e) => nudge(e, c.id));
    }
    holder.append(el);
  }
  el.className = `screen${c.here ? " here" : ""}${c.lit ? "" : " dim"}${c.mouse ? " mouse" : ""}${view.w < 170 ? " small" : ""}${drag?.moved && drag.id === c.id ? " dragged" : ""}`;
  el.dataset.os = c.os;
  el.style.width = `${view.w}px`;
  el.style.height = `${view.h}px`;
  el.style.setProperty("--w", `${view.w}px`);
  el.querySelector(".name").textContent = c.name;
  el.querySelector(".os").textContent = OS[c.os];
  el.querySelector(".state").textContent = c.say;
  el.querySelector(".more")?.setAttribute("aria-label", `Settings for ${c.name}`);
  const movable = c.id !== "here" && c.id !== "main";
  el.setAttribute("aria-label", `${c.name}, ${OS[c.os]}. ${c.say}.${movable ? " Drag it, or press an arrow key, to move it." : ""}`);
  const at = spot(c.at);
  if (!(drag?.moved && drag.id === c.id)) put(el, at.x, at.y);
  return el;
}
function draw() {
  const s = ready();
  byId("app").hidden = !s;
  byId("only").hidden = !!s;
  if (!s) {
    drawOnly();
    return;
  }
  const all = screens(s), empty = !s.main && s.computers.length === 0;
  byId("say").textContent = sentence(s);
  byId("start").hidden = !empty;
  byId("foot").hidden = empty;
  byId("add").hidden = empty || !!s.main || s.computers.length >= 8;
  const share = byId("share");
  share.hidden = empty;
  share.setAttribute("aria-checked", String(s.on));
  byId("shareSay").textContent = s.on ? "Sharing" : "Off";
  byId("startAdd").disabled = !s.canBeMain;
  byId("startAddSay").textContent = s.canBeMain ? "Add a computer with a short code." : "Not on this Linux desktop: it uses Wayland. It can follow another computer.";
  byId("clip").setAttribute("aria-checked", String(s.clipboard));
  byId("hint").textContent = s.main || s.computers.length === 0 ? "" : "Drag a screen to where it stands on your desk.";
  byId("hint").hidden = byId("hint").textContent === "";
  byId("home").hidden = !!s.main;
  byId("altKey").textContent = s.here.os === "mac" ? "Option" : "Alt";
  byId("leave").hidden = !s.main;
  byId("leave").textContent = s.main ? `Leave ${s.main.name}` : "";
  drawNotice(s);
  stage.classList.toggle("follows", !!s.main);
  const drawn = empty ? [...all, { id: "ghost", name: "", os: "windows", at: { x: 1, y: 0 }, here: false, mouse: false, lit: false, say: "", tone: "away" }] : all;
  if (!drag?.moved) fit(drawn);
  for (const el of holder.querySelectorAll(".screen")) if (!all.some((c) => c.id === el.dataset.id)) el.remove();
  for (const c of all) screenOf(c);
  drawDoors(all);
  drawSlots(empty ? [{ x: 1, y: 0 }] : []);
  const mouse = all.find((c) => c.mouse);
  cursor.style.display = mouse ? "" : "none";
  if (mouse) {
    const p = spot(mouse.at);
    put(cursor, p.x + view.w * 0.55, p.y + view.h * 0.48);
  }
  if (selected !== void 0 && !s.computers.some((c) => c.id === selected)) selected = void 0;
  drawCard(s);
}
function drawDoors(all) {
  holder.querySelectorAll(".door").forEach((d) => d.remove());
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
    if (!a.lit || !b.lit || !touch(a.at, b.at)) continue;
    const beside = a.at.y === b.at.y, corner = spot({ x: Math.max(a.at.x, b.at.x), y: Math.max(a.at.y, b.at.y) });
    const door = Object.assign(document.createElement("div"), { className: "door" });
    door.style.width = beside ? "6px" : `${view.w * 0.4}px`;
    door.style.height = beside ? `${view.h * 0.4}px` : "6px";
    put(door, corner.x + (beside ? -3 : view.w * 0.3), corner.y + (beside ? view.h * 0.3 : -3));
    holder.append(door);
  }
}
function drawSlots(at, over) {
  slots.replaceChildren(...at.map((a) => {
    const el = Object.assign(document.createElement("div"), { className: `slot${over && same(a, over) ? " over" : ""}` });
    el.style.width = `${view.w}px`;
    el.style.height = `${view.h}px`;
    const p = spot(a);
    put(el, p.x, p.y);
    return el;
  }));
}
function drawNotice(s) {
  const go = byId("noticeGo");
  const say = (title, text, button = "", work = () => void 0) => {
    byId("notice").hidden = title === "";
    byId("noticeTitle").textContent = title;
    byId("noticeText").textContent = text;
    go.hidden = button === "";
    go.textContent = button;
    go.onclick = () => void work();
  };
  const again = async () => {
    await desk.turn(false);
    await act(desk.turn(true));
  };
  if (problem !== "") say("That didn't work", problem, "OK", () => {
    problem = "";
    draw();
  });
  else if (s.on && s.trouble) say("Sharing stopped", s.trouble, "Try again", again);
  else if (s.on && s.needsAccess && s.here.os === "mac") say("Your Mac needs your permission", "In System Settings, under Accessibility, switch on Lobby. Sharing starts by itself after that.", "Open System Settings", () => act(desk.openAccess()));
  else if (s.on && s.needsAccess) say("This desktop is asking you", "Allow remote control in its own window, so the other computer can move the mouse here.");
  else say("", "");
}
function drawOnly() {
  const go = byId("onlyGo");
  const say = (title, text, button = "", work) => {
    byId("onlyTitle").textContent = title;
    byId("onlyText").textContent = text;
    go.hidden = button === "";
    go.textContent = button;
    go.onclick = () => void work?.();
  };
  if (!desk) say("Update Lobby to use One desk", "Sharing a mouse and keyboard needs a newer Lobby than this one. Update it here and on your other computers.");
  else if (now?.state === "unavailable") say("Not on this computer", now.reason);
  else say(
    "One mouse and keyboard for all your computers",
    "Push the pointer off the edge of one screen and it lands on the next, with your keyboard and what you copied. Works between Mac, Windows and Linux. This app never sees what you type.",
    "Turn it on",
    async () => {
      await window.lobby.permissions.request(["desk"]);
      now = await desk.status();
      draw();
    }
  );
}
function open(id) {
  const others = [{ x: 0, y: 0 }, ...ready().computers.filter((c) => c.id !== id).map((c) => c.at)];
  const out = [];
  for (const o of others) for (const d of SIDES) {
    const at = { x: o.x + d.x, y: o.y + d.y };
    if (Math.abs(at.x) <= REACH && Math.abs(at.y) <= REACH && !others.some((t) => same(t, at)) && !out.some((t) => same(t, at))) out.push(at);
  }
  return [...out, ...others.slice(1)];
}
function pick(e, id) {
  if (e.button !== 0) return;
  const c = ready()?.computers.find((o) => o.id === id), el = e.currentTarget;
  if (!c) return;
  const p = spot(c.at), start = { x: e.clientX, y: e.clientY };
  drag = { id, from: c.at, dx: e.clientX - p.x, dy: e.clientY - p.y, moved: false };
  el.setPointerCapture(e.pointerId);
  const move = (m) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(m.clientX - start.x, m.clientY - start.y) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      closeCard();
      stage.classList.add("dragging");
      el.classList.add("dragged");
    }
    const x = m.clientX - drag.dx, y = m.clientY - drag.dy, free = open(id);
    put(el, x, y);
    const far = (a) => {
      const q = spot(a);
      return Math.hypot(q.x - x, q.y - y);
    };
    drag.over = free.reduce((best, a) => far(a) < far(best) ? a : best);
    drawSlots(free, drag.over);
  };
  const end = async (cancelled) => {
    el.removeEventListener("pointermove", move);
    const was = drag;
    drag = void 0;
    stage.classList.remove("dragging");
    if (!was?.moved || cancelled || !was.over || same(was.over, was.from)) {
      draw();
      return;
    }
    await act(desk.place(id, was.over));
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", () => void end(false), { once: true });
  el.addEventListener("pointercancel", () => void end(true), { once: true });
}
var ARROWS = { ArrowRight: { x: 1, y: 0 }, ArrowLeft: { x: -1, y: 0 }, ArrowDown: { x: 0, y: 1 }, ArrowUp: { x: 0, y: -1 } };
function nudge(e, id) {
  const step = ARROWS[e.key], c = ready()?.computers.find((o) => o.id === id);
  if (!step || !c || e.target !== e.currentTarget) return;
  e.preventDefault();
  let at = { x: c.at.x + step.x, y: c.at.y + step.y };
  if (same(at, { x: 0, y: 0 })) at = { x: at.x + step.x, y: at.y + step.y };
  void act(desk.place(id, at));
}
function openCard(id) {
  selected = selected === id ? void 0 : id;
  draw();
  if (selected) byId("swap").focus({ preventScroll: true });
}
function closeCard() {
  selected = void 0;
  card.hidden = true;
}
function drawCard(s) {
  const c = s.computers.find((o) => o.id === selected);
  card.hidden = !c;
  if (!c) return;
  const shown = screens(s).find((o) => o.id === c.id);
  byId("cardName").textContent = c.name;
  byId("cardSay").textContent = `${OS[c.os]}. ${shown.say}.`;
  byId("swap").setAttribute("aria-checked", String(c.swap));
  const cmd = s.here.os === "mac" || c.os === "mac" ? "\u2318" : s.here.os === "windows" ? "the Windows key" : "the Super key";
  byId("swapSay").textContent = `Swap ${cmd} and Ctrl`;
  byId("swapWhy").textContent = s.here.os === "mac" && c.os !== "mac" ? `On: \u2318C copies on ${c.name}, as it does here.` : c.os === "mac" && s.here.os !== "mac" ? `On: Ctrl+C copies on ${c.name}, as it does here.` : "For keyboards made for another system.";
  const room = stage.getBoundingClientRect(), p = spot(c.at), size = card.getBoundingClientRect();
  const right = room.left + p.x + view.w + 4, left = room.left + p.x - size.width - 4;
  const x = c.at.x >= 0 && right + size.width < innerWidth - 12 || left < 12 ? right : left;
  const beside = c.at.x === 0 || x === right || c.at.x < 0;
  put(
    card,
    Math.max(12, Math.min(innerWidth - size.width - 12, beside ? x : room.left + p.x + view.w - size.width)),
    Math.max(12, Math.min(innerHeight - size.height - 12, room.top + p.y + (beside ? 6 : view.h + 4)))
  );
}
byId("add").onclick = byId("startAdd").onclick = () => void act(desk.add());
byId("startJoin").onclick = () => void act(desk.join());
byId("share").onclick = () => void act(desk.turn(!ready().on));
byId("clip").onclick = () => void act(desk.setClipboard(!ready().clipboard));
byId("leave").onclick = () => void act(desk.leave());
byId("swap").onclick = () => {
  const c = ready()?.computers.find((o) => o.id === selected);
  if (c) void act(desk.change(c.id, { swap: !c.swap }));
};
byId("remove").onclick = () => {
  if (selected) void act(desk.remove(selected));
};
byId("cardOk").onclick = () => {
  closeCard();
};
addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeCard();
});
addEventListener("pointerdown", (e) => {
  if (!card.hidden && !card.contains(e.target) && !e.target.closest(".more")) closeCard();
});
now = desk && await desk.status();
desk?.onChange((s) => {
  now = s;
  draw();
});
draw();
new ResizeObserver(() => {
  if (!drag) draw();
}).observe(stage);
