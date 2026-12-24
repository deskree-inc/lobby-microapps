// src/desk.ts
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
  const now = s.computers.find((c) => c.active);
  if (now) return `Your mouse and keyboard are on ${now.name}.`;
  const got = reached(s.computers), names = s.computers.filter((c) => got.has(c.id)).map((c) => c.name);
  return names.length > 0 ? `Push the pointer off the edge to reach ${list(names)}.` : `Waiting for ${list(s.computers.map((c) => c.name))}.`;
}

// src/widget.ts
var desk = window.lobby.desk;
var byId = (id) => document.getElementById(id);
var NS = "http://www.w3.org/2000/svg";
var W = 64;
var H = 42;
function draw(s) {
  const mini = byId("mini");
  const say = s === void 0 ? "Update Lobby to use One desk." : s.state === "off" ? "Turn on to share your mouse and keyboard." : s.state === "unavailable" ? s.reason : s.computers.length === 0 && !s.main ? "Add your other computers." : sentence(s);
  byId("say").textContent = say;
  byId("widget").setAttribute("aria-label", `One desk. ${say}`);
  const all = s?.state === "ready" ? screens(s) : [];
  const shown = all.length > 1 ? all : [{ at: { x: 0, y: 0 }, os: "mac", lit: s?.state === "ready", mouse: true }, { at: { x: 1, y: 0 }, os: "windows", lit: false, mouse: false }];
  const xs = shown.map((c) => c.at.x), ys = shown.map((c) => c.at.y), left = Math.min(...xs), top = Math.min(...ys);
  mini.setAttribute("viewBox", `-4 -4 ${(Math.max(...xs) - left + 1) * (W + 8)} ${(Math.max(...ys) - top + 1) * (H + 8)}`);
  mini.replaceChildren(...shown.flatMap((c) => {
    const x = (c.at.x - left) * (W + 8), y = (c.at.y - top) * (H + 8);
    const rect = document.createElementNS(NS, "rect");
    for (const [k, v] of Object.entries({ x, y, width: W, height: H, rx: 6 })) rect.setAttribute(k, String(v));
    rect.setAttribute("class", `${c.os}${c.lit ? "" : " dim"}${c.mouse ? " mouse" : ""}`);
    if (!c.mouse) return [rect];
    const arrow = document.createElementNS(NS, "path");
    arrow.setAttribute("d", "M0 0v17l4.300-4 2.800 7 3.300-1.300-2.800-6.900 6-.4Z");
    arrow.setAttribute("transform", `translate(${x + W / 2 - 6} ${y + H / 2 - 9})`);
    return [rect, arrow];
  }));
}
draw(desk ? await desk.status() : void 0);
desk?.onChange(draw);
var open = () => void window.lobby.openPage();
byId("widget").addEventListener("click", open);
byId("widget").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    open();
  }
});
