// src/face.ts
var SKINS = ["#f6d7bd", "#f0c7a2", "#e6b48c", "#c98d63", "#8d5a3b", "#5f3b28"];
var SHADES = ["#e0b896", "#d9a57b", "#c98f66", "#a86f49", "#6f4429", "#452a1c"];
var HAIRS = ["#17110f", "#2a1a16", "#5b3a24", "#a4501f", "#d9a94e", "#8d8d92", "#e4e2de"];
var TOPS = ["#1f4fd8", "#17643f", "#b8234a", "#5a3fc0", "#2b2b30", "#b4530f", "#0f6b78"];
var CUTS = ["short", "bob", "long", "bun", "curly", "bald", "scarf"];
var FEELINGS = ["calm", "warm", "surprised", "worried", "sad", "annoyed", "doubtful"];
var NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
}
var clamp = (v, a, b) => Math.max(a, Math.min(b, v));
var NOBODY = { skin: 3, hair: 1, cut: "bob", top: 0, beard: false, glasses: false };
function randomLook() {
  const n = (k) => Math.floor(Math.random() * k);
  const cut = CUTS[n(CUTS.length)], canBeard = cut === "short" || cut === "bald" || cut === "curly";
  return { skin: n(SKINS.length), hair: n(HAIRS.length), cut, top: n(TOPS.length), beard: canBeard && n(3) === 0, glasses: n(3) === 0 };
}
var mix = (a, b, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
var tone = (m) => m < 0 ? mix("#b9aee8", "#7391e0", clamp(-m * 1.6, 0, 1)) : m < 0.35 ? mix("#b9aee8", "#f7afb4", m / 0.35) : mix("#f7afb4", "#ffb05c", clamp((m - 0.35) / 0.3, 0, 1));
var POSES = {
  calm: { mouth: 0.12, open: 0, inner: 0, outer: 0, eyes: 1, skew: 0, down: 0 },
  warm: { mouth: 0.7, open: 0.42, inner: 1, outer: 3, eyes: 0.92, skew: 0, down: 0 },
  surprised: { mouth: 0, open: 0.55, inner: 8, outer: 9, eyes: 1.3, skew: 0, down: 0 },
  worried: { mouth: -0.35, open: 0, inner: 9, outer: -2, eyes: 1.08, skew: 0, down: 0.5 },
  sad: { mouth: -0.7, open: 0, inner: 8, outer: -4, eyes: 0.72, skew: 0, down: 2.5 },
  annoyed: { mouth: -0.55, open: 0, inner: -7, outer: 3, eyes: 0.78, skew: 0, down: 0 },
  doubtful: { mouth: -0.2, open: 0, inner: -2, outer: 0, eyes: 0.88, skew: 9, down: 0 }
};
var feelingOf = (mood) => mood > 0.4 ? "warm" : mood < -0.45 ? "annoyed" : mood < -0.15 ? "doubtful" : "calm";
var calm = matchMedia("(prefers-reduced-motion: reduce)");
var Face = class {
  constructor(alive = true) {
    this.alive = alive;
    this.el = svg("svg", { viewBox: "0 0 200 200", preserveAspectRatio: "xMidYMax meet", role: "img" });
    this.el.append(this.body);
    const start = () => {
      if (!this.raf && document.visibilityState === "visible") this.raf = requestAnimationFrame(this.step);
    };
    document.addEventListener("visibilitychange", start);
    calm.addEventListener("change", start);
    start();
    if (this.alive)
      addEventListener("pointermove", (e) => {
        const r = this.el.getBoundingClientRect();
        this.gazeTo = { x: clamp((e.clientX - r.left - r.width / 2) / 300, -1, 1), y: clamp((e.clientY - r.top - r.height / 2) / 300, -1, 1) };
        start();
      });
  }
  el;
  /** Called with the mood as it moves, to colour the room with it. */
  onMood = () => {
  };
  body = svg("g");
  head = svg("g");
  parts = {};
  now = { ...POSES.calm };
  to = { ...POSES.calm };
  mood = 0;
  moodTo = 0;
  gaze = { x: 0, y: 0 };
  gazeTo = { x: 0, y: 0 };
  talking = false;
  thinking = false;
  nextBlink = -1e9;
  raf = 0;
  last = 0;
  look(p, label) {
    this.el.setAttribute("aria-label", label);
    const skin = SKINS[p.skin], dark = SHADES[p.skin], hair = HAIRS[p.hair], top = TOPS[p.top];
    const back = [], front = [];
    const path = (d, fill) => svg("path", { d, fill });
    const dot = (cx, cy, r) => svg("circle", { cx, cy, r, fill: hair });
    const crop = "M50 86C44 40 72 24 104 26c34 0 50 22 46 60-6-8-8-18-10-26-24 4-54 2-74-6-8 8-12 18-16 32z";
    const fringe = "M48 90C46 46 70 32 100 32s53 14 53 62c-14-14-20-24-26-34-16 14-46 20-79 30z";
    if (p.cut === "bob") {
      back.push(path("M46 92C42 34 74 22 100 22s58 12 54 70c-1 26 2 40 6 56-20 8-100 8-120 0 4-16 7-30 6-56z", hair));
      front.push(path(fringe, hair));
    } else if (p.cut === "long") {
      back.push(path("M44 92C40 32 74 20 100 20s60 12 56 72c-1 34 4 60 10 88-24 10-108 10-132 0 6-28 11-54 10-88z", hair));
      front.push(path("M49 94C46 48 72 30 102 31c30 1 51 17 49 63-10-22-28-36-50-44-14 18-34 24-52 44z", hair));
    } else if (p.cut === "bun") {
      back.push(dot(100, 20, 19));
      front.push(path("M52 84C50 44 74 32 100 32s50 12 48 52c-8-20-26-30-48-30S60 64 52 84z", hair));
    } else if (p.cut === "curly") {
      back.push(...[[52, 70, 17], [58, 48, 18], [78, 32, 19], [102, 27, 19], [125, 34, 18], [143, 50, 18], [149, 72, 16]].map(([x, y, r]) => dot(x, y, r)));
      front.push(...[[64, 56, 12], [82, 47, 13], [102, 44, 13], [121, 48, 13], [137, 58, 11]].map(([x, y, r]) => dot(x, y, r)));
    } else if (p.cut === "scarf") {
      back.push(path("M40 98C34 34 72 18 100 18s66 16 60 80c-2 32 6 48 14 66-30 18-118 18-148 0 8-18 16-34 14-66z", hair));
      front.push(path("M47 100C42 46 70 28 100 28s58 18 53 72c-3 34-20 58-40 66h-26c-20-8-37-32-40-66zM100 48c-26 0-40 16-39 44 1 34 16 60 39 60s38-26 39-60c1-28-13-44-39-44z", hair));
      front.at(-1).setAttribute("fill-rule", "evenodd");
    } else if (p.cut === "bald") front.push(path("M50 96c-4-12-3-24 2-32 2 10 3 20 2 32zM150 96c4-12 3-24-2-32-2 10-3 20-2 32z", hair));
    else front.push(path(crop, hair));
    const ears = p.cut === "scarf" ? [] : [svg("circle", { cx: 51, cy: 102, r: 9, fill: dark }), svg("circle", { cx: 149, cy: 102, r: 9, fill: dark })];
    const brow = p.cut === "scarf" ? "#2a1a16" : p.hair >= 5 ? "#6e6e74" : hair;
    const line = (stroke, width) => svg("path", { fill: "none", stroke, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" });
    const q = this.parts = {
      eyeL: svg("ellipse", { cx: 79, cy: 103, rx: 9, fill: "#fff" }),
      eyeR: svg("ellipse", { cx: 121, cy: 103, rx: 9, fill: "#fff" }),
      pupL: svg("ellipse", { rx: 4.6, fill: "#17120f" }),
      pupR: svg("ellipse", { rx: 4.6, fill: "#17120f" }),
      browL: line(brow, 5),
      browR: line(brow, 5),
      mouth: line(p.beard && p.hair < 5 ? "#f3d9cf" : "#5b2320", 4.5)
    };
    const beard = p.beard ? [path("M53 104c4 40 22 58 47 58s43-18 47-58c-6 16-14 22-24 22-8-4-38-4-46 0-10 0-18-6-24-22z", hair)] : [];
    const glasses = p.glasses ? [svg("g", { fill: "none", stroke: "#17120f", "stroke-width": 3 }, svg("circle", { cx: 79, cy: 104, r: 15 }), svg("circle", { cx: 121, cy: 104, r: 15 }), svg("path", { d: "M94 102q6-4 12 0" }))] : [];
    this.head.replaceChildren(
      ...ears,
      path("M52 86c0-34 20-52 48-52s48 18 48 52c0 44-20 74-48 74S52 130 52 86z", skin),
      ...beard,
      ...front,
      q.eyeL,
      q.eyeR,
      q.pupL,
      q.pupR,
      q.browL,
      q.browR,
      ...glasses,
      svg("path", { d: "M100 106q-6 14 2 16", fill: "none", stroke: dark, "stroke-width": 4, "stroke-linecap": "round" }),
      q.mouth
    );
    const behind = svg("g", {}, ...back);
    this.parts.behind = behind;
    this.body.replaceChildren(behind, path("M10 204c4-38 40-44 90-44s86 6 90 44z", top), path("M82 138h36v28c-8 12-28 12-36 0z", dark), this.head);
    this.draw(0);
  }
  /** What the character feels, and how open it is, from -1 to 1. at once: with no movement, for a new scene. */
  feel(feeling, mood, atOnce = false) {
    const p = POSES[feeling];
    this.to = { ...p, mouth: clamp(p.mouth + mood * 0.25, -1, 1) };
    this.moodTo = mood;
    if (atOnce || calm.matches) {
      this.now = { ...this.to };
      this.mood = mood;
      this.onMood(mood);
      this.draw(0);
    }
  }
  talk(on) {
    this.talking = on;
  }
  /** Listening to what was just said: the eyes come to the person and a brow lifts. */
  think(on) {
    this.thinking = on;
  }
  step = (t) => {
    this.raf = 0;
    const dt = Math.min(0.05, (t - this.last) / 1e3);
    this.last = t;
    if (calm.matches) return void this.draw(0);
    const k = 1 - Math.exp(-dt * 7);
    for (const key of Object.keys(this.now)) this.now[key] += (this.to[key] - this.now[key]) * k;
    if (Math.abs(this.moodTo - this.mood) > 1e-3) {
      this.mood += (this.moodTo - this.mood) * (1 - Math.exp(-dt * 4));
      this.onMood(this.mood);
    }
    const g = this.thinking ? { x: 0.05, y: -0.25 } : this.gazeTo;
    this.gaze.x += (g.x - this.gaze.x) * k;
    this.gaze.y += (g.y - this.gaze.y) * k;
    this.draw(t);
    if (document.visibilityState === "visible" && this.alive) this.raf = requestAnimationFrame(this.step);
  };
  draw(t) {
    const q = this.parts, p = this.now;
    if (!q.mouth) return;
    if (t > this.nextBlink + 150) this.nextBlink = t + 2200 + Math.random() * 3200;
    const blink = t > 0 && t > this.nextBlink ? 0.12 : 1, ry = 7 * p.eyes * blink;
    const gx = this.gaze.x * 3.4, gy = this.gaze.y * 2 + p.down;
    for (const [eye, pupil, cx] of [[q.eyeL, q.pupL, 79], [q.eyeR, q.pupR, 121]]) {
      eye.setAttribute("ry", ry.toFixed(2));
      pupil.setAttribute("cx", (cx + gx).toFixed(2));
      pupil.setAttribute("cy", (104 + gy).toFixed(2));
      pupil.setAttribute("ry", Math.min(4.6, ry * 0.8).toFixed(2));
    }
    const by = 88, lift = this.thinking ? 3 : 0, i = by - p.inner - lift, o = by - p.outer - lift;
    q.browL.setAttribute("d", `M66 ${o.toFixed(1)}Q78 ${(Math.min(i, o) - 5).toFixed(1)} 91 ${i.toFixed(1)}`);
    q.browR.setAttribute("d", `M134 ${(o - p.skew).toFixed(1)}Q122 ${(Math.min(i, o) - 5 - p.skew).toFixed(1)} 109 ${(i - p.skew * 0.4).toFixed(1)}`);
    const say = this.talking && t ? 0.16 + 0.34 * Math.abs(Math.sin(t / 88) * Math.sin(t / 231)) : 0;
    const open = Math.max(p.open, say), m = p.mouth, w = 18 - open * 5, my = 142 - m * 3;
    const upper = my + m * 15 - open * 7, lower = my + m * 15 + open * 30;
    q.mouth.setAttribute("d", `M${100 - w} ${my.toFixed(1)}Q100 ${upper.toFixed(1)} ${100 + w} ${my.toFixed(1)}Q100 ${lower.toFixed(1)} ${100 - w} ${my.toFixed(1)}z`);
    q.mouth.setAttribute("fill", open < 0.08 ? "none" : m > 0.4 ? "#fff" : "#5b2320");
    const breath = t ? Math.sin(t / 1100) : 0, tilt = this.thinking ? 2.5 : this.gaze.x * 1.6 - (p.skew > 4 ? 2 : 0);
    const move = `translate(${(this.gaze.x * 1.5).toFixed(2)} ${(breath * 0.9 + p.down).toFixed(2)}) rotate(${tilt.toFixed(2)} 100 160)`;
    this.head.setAttribute("transform", move);
    q.behind.setAttribute("transform", move);
  }
};

// src/scenes.ts
var MAX_SCENES = 60;
var quotes = (s) => s.replace(/(^|[\s([{—–-])"/g, "$1\u201C").replace(/"/g, "\u201D").replace(/(^|[\s([{—–-])'([^']*(?:\w'\w[^']*)*)'(?=[\s.,;:!?)”]|$)/g, "$1\u2018$2\u2019");
var text = (v, max) => typeof v === "string" ? quotes(v.replace(/\s+/g, " ").trim()).slice(0, max) : "";
function readLook(v) {
  const o = v ?? {}, any = randomLook();
  const n = (x, len, or) => Number.isInteger(x) && x >= 0 && x < len ? x : or;
  return {
    skin: n(o.skin, SKINS.length, any.skin),
    hair: n(o.hair, HAIRS.length, any.hair),
    top: n(o.top, TOPS.length, any.top),
    cut: CUTS.find((c) => c === o.cut) ?? any.cut,
    beard: o.beard === true,
    glasses: o.glasses === true
  };
}
var readFeeling = (v, mood) => FEELINGS.find((f) => f === v) ?? feelingOf(mood);
function readOptions(v) {
  if (!Array.isArray(v)) return [];
  return v.map((o) => ({ label: text(o?.label, 40), line: text(o?.line, 400) })).filter((o) => o.line).slice(0, 3);
}
var moment = (s, id) => s.moments.find((m) => m.id === id) ?? s.moments[0];
var here = (s) => moment(s, s.at);
function pathTo(s, id) {
  const out = [];
  for (let m = moment(s, id); m; m = m.parent < 0 ? void 0 : s.moments.find((x) => x.id === m.parent)) out.unshift(m);
  return out;
}
var tries = (s) => s.moments.filter((m) => m.parent >= 0 && !s.moments.some((x) => x.parent === m.id));
var KEY = "scene.";
var ok = (v) => !!v && typeof v === "object" && Array.isArray(v.moments) && v.moments.length > 0 && typeof v.name === "string";
var leftOver = (s) => s.id.startsWith("sample-") && !s.review && s.moments.every((m) => m.parent < 0 || s.moments.some((from) => from.id === m.parent && from.options.some((o) => "script" in o && o.line === m.line)));
async function readScene(id) {
  const v = await window.lobby.state.get(KEY + id);
  return ok(v) && !leftOver(v) ? v : null;
}
var saved = async () => (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY)).map((k) => k.slice(KEY.length));
async function readScenes() {
  return (await Promise.all((await saved()).map(readScene))).filter((s) => s !== null).sort((a, b) => b.changed - a.changed);
}
async function clearSamples() {
  for (const id of (await saved()).filter((id2) => id2.startsWith("sample-"))) {
    const v = await window.lobby.state.get(KEY + id);
    if (ok(v) && leftOver(v)) await removeScene(id);
  }
}
async function saveScene(s) {
  s.changed = Date.now();
  await window.lobby.state.set(KEY + s.id, s);
}
var removeScene = (id) => window.lobby.state.remove(KEY + id);
var newId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
function sceneFrom(v, base) {
  const o = v ?? {}, name = text(o.name, 40), opener = text(o.opener, 600);
  if (!name || !opener) return null;
  const mood = readMood(o.mood, -0.1);
  return {
    ...base,
    title: text(o.title, 44) || `Talk to ${name}`,
    name,
    role: text(o.role, 60),
    goal: text(o.goal, 120),
    secret: text(o.secret, 400),
    lang: /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(String(o.lang)) ? String(o.lang) : "en",
    look: readLook(o.look),
    at: 0,
    review: null,
    changed: Date.now(),
    moments: [{ id: 0, parent: -1, label: "", line: "", reply: opener, thought: text(o.thought, 200), coach: text(o.coach, 300), mood, feeling: readFeeling(o.feeling, mood), options: readOptions(o.options), over: false }]
  };
}
var readMood = (v, or) => typeof v === "number" && Number.isFinite(v) ? clamp(v / 100, -1, 1) : or;
var moodWords = (s, mood) => `${s.name} ${mood < -0.4 ? "is closing up" : mood < 0 ? "is guarded" : mood < 0.4 ? "is listening" : "is with you"}`;
function serveTools(changed) {
  const serve = (name, execute) => document.modelContext.registerTool({ name, execute });
  serve("create_rehearsal", async (i) => {
    await clearSamples();
    if ((await saved()).length >= MAX_SCENES) return { ok: false, reason: `There are already ${MAX_SCENES} rehearsals. The person can delete some in Rehearsal.` };
    const s = sceneFrom({ ...i, secret: i.hidden_motive, options: i.suggested_lines, coach: "" }, { id: newId(), situation: text(i.situation, 2e3), toughness: i.toughness ?? "realistic" });
    if (!s) return { ok: false, reason: "A rehearsal needs a name and an opener that are not empty." };
    await saveScene(s);
    await window.lobby.state.set("last", s.id);
    changed(s);
    return { ok: true, id: s.id, title: s.title, note: "Saved. The person opens Rehearsal in Lobby to practise it." };
  });
  serve("list_rehearsals", async () => ({
    rehearsals: (await readScenes()).map((s) => ({ id: s.id, title: s.title, with: `${s.name}, ${s.role}`, goal: s.goal, tries: tries(s).length, reviewed: !!s.review }))
  }));
  serve("get_rehearsal", async ({ id }) => {
    const s = await readScene(id);
    if (!s) return { ok: false, reason: "There is no rehearsal with that id. list_rehearsals gives the ids." };
    const talk = pathTo(s, s.at).slice(-40).map((m) => ({ ...m.line && { person: m.line }, [s.name]: m.reply, mood: Math.round(m.mood * 100) }));
    return { ok: true, id: s.id, title: s.title, with: `${s.name}, ${s.role}`, goal: s.goal, situation: s.situation, tries: tries(s).length, conversation: talk, review: s.review };
  });
}

// src/widget.ts
serveTools(() => void refresh());
var $ = (id) => document.getElementById(id);
var face = new Face(false);
$("face").append(face.el);
face.onMood = (m) => document.documentElement.style.setProperty("--room", tone(m));
async function refresh() {
  try {
    const id = await window.lobby.state.get("last"), s = (typeof id === "string" ? await readScene(id) : null) ?? (await readScenes())[0];
    if (!s) {
      face.look(NOBODY, "Someone to practise with");
      face.feel("calm", 0.2, true);
      $("title").textContent = "Rehearsal";
      $("status").textContent = "Practise a hard conversation before you have it.";
      return;
    }
    const m = here(s), n = tries(s).length;
    face.look(s.look, `${s.name}, ${s.role}`);
    face.feel(m.feeling, m.mood, true);
    $("title").textContent = s.title;
    $("status").textContent = `${moodWords(s, m.mood)}. ${n === 1 ? "1 try" : `${n} tries`} so far.`;
  } catch (e) {
    $("title").textContent = "Rehearsal";
    $("status").textContent = e instanceof Error ? e.message : "The rehearsals could not be read.";
  }
}
$("open").addEventListener("click", () => void window.lobby.openPage());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refresh();
});
void refresh();
