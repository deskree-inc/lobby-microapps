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
    const back2 = [], front = [];
    const path = (d, fill) => svg("path", { d, fill });
    const dot = (cx, cy, r) => svg("circle", { cx, cy, r, fill: hair });
    const crop = "M50 86C44 40 72 24 104 26c34 0 50 22 46 60-6-8-8-18-10-26-24 4-54 2-74-6-8 8-12 18-16 32z";
    const fringe = "M48 90C46 46 70 32 100 32s53 14 53 62c-14-14-20-24-26-34-16 14-46 20-79 30z";
    if (p.cut === "bob") {
      back2.push(path("M46 92C42 34 74 22 100 22s58 12 54 70c-1 26 2 40 6 56-20 8-100 8-120 0 4-16 7-30 6-56z", hair));
      front.push(path(fringe, hair));
    } else if (p.cut === "long") {
      back2.push(path("M44 92C40 32 74 20 100 20s60 12 56 72c-1 34 4 60 10 88-24 10-108 10-132 0 6-28 11-54 10-88z", hair));
      front.push(path("M49 94C46 48 72 30 102 31c30 1 51 17 49 63-10-22-28-36-50-44-14 18-34 24-52 44z", hair));
    } else if (p.cut === "bun") {
      back2.push(dot(100, 20, 19));
      front.push(path("M52 84C50 44 74 32 100 32s50 12 48 52c-8-20-26-30-48-30S60 64 52 84z", hair));
    } else if (p.cut === "curly") {
      back2.push(...[[52, 70, 17], [58, 48, 18], [78, 32, 19], [102, 27, 19], [125, 34, 18], [143, 50, 18], [149, 72, 16]].map(([x, y, r]) => dot(x, y, r)));
      front.push(...[[64, 56, 12], [82, 47, 13], [102, 44, 13], [121, 48, 13], [137, 58, 11]].map(([x, y, r]) => dot(x, y, r)));
    } else if (p.cut === "scarf") {
      back2.push(path("M40 98C34 34 72 18 100 18s66 16 60 80c-2 32 6 48 14 66-30 18-118 18-148 0 8-18 16-34 14-66z", hair));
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
    const behind = svg("g", {}, ...back2);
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
    const say2 = this.talking && t ? 0.16 + 0.34 * Math.abs(Math.sin(t / 88) * Math.sin(t / 231)) : 0;
    const open2 = Math.max(p.open, say2), m = p.mouth, w = 18 - open2 * 5, my = 142 - m * 3;
    const upper = my + m * 15 - open2 * 7, lower2 = my + m * 15 + open2 * 30;
    q.mouth.setAttribute("d", `M${100 - w} ${my.toFixed(1)}Q100 ${upper.toFixed(1)} ${100 + w} ${my.toFixed(1)}Q100 ${lower2.toFixed(1)} ${100 - w} ${my.toFixed(1)}z`);
    q.mouth.setAttribute("fill", open2 < 0.08 ? "none" : m > 0.4 ? "#fff" : "#5b2320");
    const breath = t ? Math.sin(t / 1100) : 0, tilt = this.thinking ? 2.5 : this.gaze.x * 1.6 - (p.skew > 4 ? 2 : 0);
    const move = `translate(${(this.gaze.x * 1.5).toFixed(2)} ${(breath * 0.9 + p.down).toFixed(2)}) rotate(${tilt.toFixed(2)} 100 160)`;
    this.head.setAttribute("transform", move);
    q.behind.setAttribute("transform", move);
  }
};

// src/language.ts
var WORDS = {
  English: "the of and to is are should we our it in for with that this would i my be have not can on if they what at do from but more take will",
  Spanish: "el la los las de del y que en un una por para con no es son debo deber\xEDamos deber\xEDa nuestro nuestra mi si se lo como m\xE1s pero al sus hay est\xE1 sin quien",
  Portuguese: "o os as do da dos das e em um uma por para com n\xE3o \xE9 s\xE3o devo devemos dever\xEDamos nosso nossa meu minha se mais mas ao h\xE1 est\xE1 sem quem voc\xEA",
  French: "le la les des du de et en un une pour avec ne pas est sont dois devrions devrait notre nos mon ma si se plus mais au aux il y sans qui nous je ce",
  German: "der die das und ist sind ein eine f\xFCr mit nicht soll sollten wir unser unsere mein ich in zu den dem von auf wenn aber mehr es ohne wer sie",
  Italian: "il lo la gli le di del della e che in un una per con non \xE8 sono dovrei dovremmo nostro nostra mio mia se si pi\xF9 ma al ci senza chi",
  Dutch: "de het een en is zijn van voor met niet moet moeten we wij ons onze mijn ik in te op als maar meer zonder wie er dat"
};
var SETS = Object.entries(WORDS).map(([name, words]) => ({ name, words: new Set(words.split(" ")) }));
function languageOf(text2) {
  if (/[\u3040-\u30ff]/.test(text2)) return "Japanese";
  if (/[\uac00-\ud7af]/.test(text2)) return "Korean";
  const words = text2.toLowerCase().match(/\p{L}+/gu) ?? [];
  const [a, b] = SETS.map((s) => ({ name: s.name, n: words.filter((w) => s.words.has(w)).length })).sort((x, y) => y.n - x.n);
  return a.n >= 2 && a.n > b.n ? a.name : void 0;
}
var languageFor = (...texts) => texts.map(languageOf).find((l) => l !== void 0);
function strays(answer, wanted) {
  const got = wanted && languageOf(answer);
  return !!got && got !== wanted;
}

// src/scenes.ts
var MAX_SCENES = 60;
var MAX_MOMENTS = 150;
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
var childWith = (s, parent, line) => s.moments.find((m) => m.parent === parent && m.line.toLowerCase() === line.toLowerCase());
var tries = (s) => s.moments.filter((m) => m.parent >= 0 && !s.moments.some((x) => x.parent === m.id));
function addMoment(s, m) {
  if (s.moments.length >= MAX_MOMENTS) {
    const keep = new Set(pathTo(s, s.at).map((x) => x.id)), old = tries(s).find((x) => !keep.has(x.id));
    if (old) s.moments = s.moments.filter((x) => x !== old);
  }
  const added = { ...m, id: Math.max(...s.moments.map((x) => x.id)) + 1, parent: s.at };
  s.moments.push(added);
  s.at = added.id;
  return added;
}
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

// src/actor.ts
var JSON_ONLY = "Answer with one JSON object and nothing else: no code fence, no words before or after it. Do not use any tools or read any files; everything you need is in the data.";
var LANGUAGE = "Your settings, your instructions and the person's name say nothing about the language to answer in. Only the words of the rehearsal do.";
var PEOPLE = 'Never guess the gender of the person who rehearses: write "they", or "you" when speaking to them.';
var SAFE = "If what the person writes suggests that they or someone else may be in real danger or may be thinking of self-harm, step out of the scene: make reply one kind, plain sentence, say in coach that they deserve real help now and to contact local emergency services or a helpline, and set over to true.";
var TOUGH = {
  gentle: "They want this to go well and forgive clumsy words.",
  realistic: "They react as a real person in their place would: good points move them, vague or pushy ones do not.",
  tough: "They are hard to move: they interrupt, push back and test every weak point. Only a really good line opens them up, and it is never hopeless."
};
var FIELDS = `"feeling": one of ${FEELINGS.join(", ")}: what shows on their face now,
"mood": a whole number from -100 (closed, leaving) to 100 (fully on the person's side),`;
var OPTIONS = `"options": three quite different things the person could say next, each {"label": 2 to 4 words naming the approach, "line": the words to say, at most 14}. Mix them: at least one should be a tempting mistake, in no fixed place, and never say which is which. Each is spoken by the person who rehearses, about themself as "I", to the other person as "you", and holds no invented fact, cause, number or promise: where the data does not give one that the line needs, leave a gap in square brackets for the person to fill in, such as "It happened because [the cause]."`;
var SCENE_PROMPT = (t) => `A person wants to rehearse a hard conversation before having it for real. The data says what it is about and who it is with. Invent the other person so the rehearsal feels real, and open the scene. ${TOUGH[t]}
${JSON_ONLY} ${LANGUAGE} The keys, in this order:
"title": the conversation in 2 to 5 words, such as "Ask for a raise",
"name": the other person's first name; use the one the person gave, else invent one that fits,
"role": who they are to the person, such as "your manager",
"goal": what the person should leave with, in at most 9 words, as an instruction,
"secret": one or two sentences on what the other person really wants or fears and will not say unless asked well,
"lang": the language as a code, such as "en" or "pt-BR",
"look": {"skin": 0 (lightest) to 5 (darkest), "hair": 0 black, 1 dark brown, 2 brown, 3 red, 4 blond, 5 grey, 6 white, "cut": one of ${CUTS.join(", ")}, "top": 0 blue, 1 green, 2 crimson, 3 purple, 4 black, 5 orange, 6 teal, "beard": true or false, "glasses": true or false},
${FIELDS}
"opener": the first thing they say, 1 or 2 short spoken sentences that start in the middle of the moment,
"thought": what they think and do not say, at most 14 words,
"coach": one short sentence that helps the person begin,
${OPTIONS}.`;
var TURN_PROMPT = (t) => `You play the other person in a rehearsal of a hard conversation, so that someone can practise it before having it for real. The data holds the scene, including a secret only you know, the conversation so far, and what the person says now. Stay that person: answer as they would, out loud, in 1 to 3 short spoken sentences, at most 40 words. You are that person: say "I", never your own name. What the data lists under notToldYet is hidden from you as the character: it is there only for writing the options. You know what the conversation in the data holds, line by line, and what you would know anyway. Until the person says it there, you have not heard it, so never hint at it or say they told you. ${TOUGH[t]} Never be easier than they would be just to be nice, and never give the secret away unless the person asks or listens well enough to earn it. Mood moves by at most 45 in one turn. ${PEOPLE} ${SAFE}
${JSON_ONLY} ${LANGUAGE} The keys, in this order:
"heard": what the person asks, offers or tells you in this line, all of it, in your words, at most 20 words, such as "They ask what I promised and offer to call the customer",
${FIELDS}
"reply": what they say, without their own name, answering what was heard: a question gets its answer, an offer gets a reaction,
"thought": what they think and do not say, at most 14 words,
"coach": you as a coach speaking to the person as "you", in one sentence of at most 13 words: how what was heard moved the other person, and why,
"over": true only when the conversation has really ended, for good or bad,
${OPTIONS}; an empty list when over is true.`;
var NEXT_PROMPT = `The person says their next line, in the data. Answer as the same person, with the same JSON object and nothing else.`;
var REVIEW_PROMPT = `Someone rehearsed a hard conversation, trying different lines and going back. The data holds the scene and every try from its start to its end: each moment has its id, what they said, what they heard and the other person's mood from -100 to 100. Tries that begin with the same moments part where the person went back, so what one try says never happened in the other: judge each on its own, and never tell them as one story or call a later try a recovery from an earlier one. Be a warm, honest coach who wants them to do well in the real conversation. Quote or name what they said rather than praising in general. Never mention ids, try numbers, scores or numbers for the mood: say how the other person felt. ${PEOPLE}
${JSON_ONLY} ${LANGUAGE} The keys, in this order:
"compare": one sentence on how the tries differ from each other, or what the only try did,
"headline": the lesson of the rehearsal, in at most 12 words, that is true without telling the tries in an order: never "then", "after", "recovered" or "the rest",
"worked": one to three things they did that helped, and nothing that hurt, each at most 20 words,
"turn": {"id": the id of the moment that hurt most or missed the biggest chance, "why": at most 25 words, "better": the words to say there instead, at most 35}, or null when there is none,
"say": two or three lines to say out loud in the real conversation, the very words from the person to the other as "I" and "you", never advice about them, each at most 30 words.`;
function objects(t) {
  const out = [];
  let depth = 0, from = 0, inString = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = depth > 0;
    else if (c === "{") {
      if (!depth++) from = i;
    } else if (c === "}" && depth && !--depth) out.push(t.slice(from, i + 1));
  }
  return out;
}
function readObject(answer, key) {
  for (const t of [answer, answer.replace(/,\s*"(\s*[}\]])/g, "$1").replace(/,(\s*[}\]])/g, "$1")])
    for (const o of objects(t).reverse())
      try {
        const v = JSON.parse(o);
        if (key in v) return v;
      } catch {
      }
  return null;
}
function readTurn(answer) {
  const whole = readObject(answer, "reply");
  if (whole) return whole;
  const p = readPartial(answer);
  if (!p.said) return null;
  const one = (key) => new RegExp(`"${key}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`).exec(answer)?.[1];
  const read = (s) => {
    try {
      return s ? JSON.parse(s) : "";
    } catch {
      return "";
    }
  };
  const options = [...answer.matchAll(/"label"\s*:\s*("(?:[^"\\]|\\.)*")\s*,\s*"line"\s*:\s*("(?:[^"\\]|\\.)*")/g)].map((m) => ({ label: read(m[1]), line: read(m[2]) }));
  return { feeling: p.feeling, mood: p.mood === void 0 ? void 0 : p.mood * 100, reply: p.reply, thought: read(one("thought")), coach: read(one("coach")), over: /"over"\s*:\s*true/.test(answer), options };
}
function readPartial(answer) {
  const feeling = /"feeling"\s*:\s*"(\w+)"/.exec(answer)?.[1], mood = /"mood"\s*:\s*(-?\d+)\s*[,}]/.exec(answer)?.[1];
  const m = /"reply"\s*:\s*"((?:[^"\\]|\\.)*)("?)/s.exec(answer);
  let reply = "";
  for (let raw = (m?.[1] ?? "").replace(/\\u[0-9a-fA-F]{0,3}$/, ""); raw; raw = raw.slice(0, -1)) {
    try {
      reply = JSON.parse(`"${raw.replace(/\n/g, "\\n")}"`);
      break;
    } catch {
    }
  }
  return { ...mood !== void 0 && { mood: clamp(Number(mood) / 100, -1, 1) }, ...FEELINGS.find((f) => f === feeling) && { feeling }, reply, said: m?.[2] === '"' };
}
var running = null;
var stopping = false;
var kept = null;
var OFF = /switched off/;
async function ask(req, onText, after) {
  let answer = "", message = -1, finish, taskId = "";
  const done = new Promise((r) => finish = r);
  stopping = false;
  const hear = (e) => {
    if (e.type === "text") {
      const n = e.message ?? 0;
      if (n > message) [answer, message] = ["", n];
      if (n === message) onText(answer += e.text);
    } else {
      running = null;
      finish(e.outcome === "completed" ? { ok: true, answer, taskId } : { ok: false, reason: e.reason ?? "Your agent stopped before it finished.", stopped: e.outcome === "cancelled" });
    }
  };
  const started = after ? await window.lobby.agent.followUp(after, { prompt: req.prompt, data: req.data }, hear) : await window.lobby.agent.run(req, hear);
  if (!started.ok) return { ok: false, reason: started.reason, off: OFF.test(started.reason) };
  taskId = running = started.taskId;
  if (stopping) void window.lobby.agent.cancel(taskId);
  return done;
}
async function askIn(language, req, onText, after) {
  const last2 = `Keep the keys and the feeling in English. Write every other value in ${language ?? "the language the person rehearses in"}.`;
  const data = JSON.stringify({ ...req.data, ...language && { languageOfTheAnswer: language } }), hear = (t) => {
    if (!strays(t, language)) onText(t);
  };
  const a = await ask({ ...req, prompt: `${req.prompt}

${last2}`, data }, hear, after);
  if (!a.ok || stopping || !strays(a.answer, language)) return a;
  const again = { ...req, prompt: `${req.prompt}

Your last answer was in the wrong language. Answer again, in ${language} only. ${last2}`, data };
  return ask(again, hear, req.keep || after ? a.taskId : void 0);
}
function stop() {
  stopping = true;
  if (running) void window.lobby.agent.cancel(running);
}
function letGo() {
  if (kept) void window.lobby.agent.end(kept.taskId);
  kept = null;
}
var LOST = "Your agent's answer could not be read. Try again.";
async function castScene(base, again = false) {
  const { who, ...rest } = base;
  const a = await askIn(languageFor(base.situation, who), { prompt: SCENE_PROMPT(base.toughness), data: { conversation: base.situation, otherPerson: who } }, () => {
  });
  if (!a.ok) return a;
  const scene2 = sceneFrom(readObject(a.answer, "opener"), rest);
  if (!scene2 && !again) return castScene(base, true);
  return scene2 ? { ok: true, scene: scene2 } : { ok: false, reason: LOST };
}
async function sayLine(s, line, onPartial) {
  const at = s.at, from = here(s), language = languageFor(line, from.reply, s.situation), hear = (t) => onPartial(readPartial(t));
  let a = null;
  if (kept && kept.scene === s.id && kept.at === at) {
    const after = kept.taskId;
    kept = null;
    a = await askIn(language, { prompt: NEXT_PROMPT, data: { personSays: line } }, hear, after);
    if (!a.ok && !a.off && !a.stopped) a = null;
    else if (a.ok && !readTurn(a.answer)) {
      void window.lobby.agent.end(a.taskId);
      a = null;
    }
    if (!a && stopping) return { ok: false, reason: "", stopped: true };
  } else letGo();
  if (!a) {
    const { name, role, goal, situation, secret } = s;
    const conversation = pathTo(s, at).slice(-30).map((m) => ({ ...m.line && { person: m.line }, [name]: m.reply, mood: Math.round(m.mood * 100) }));
    const start = () => askIn(language, { prompt: TURN_PROMPT(s.toughness), data: { scene: { name, role, personsGoal: goal, secret }, notToldYet: situation, conversation, personSays: line }, keep: true }, hear);
    a = await start();
    if (a.ok && !readTurn(a.answer)) {
      void window.lobby.agent.end(a.taskId);
      if (!stopping) a = await start();
    }
  }
  if (!a.ok) return a;
  const o = readTurn(a.answer), reply = text(o?.reply, 1200), taskId = a.taskId;
  if (!o || !reply) {
    void window.lobby.agent.end(taskId);
    return { ok: false, reason: LOST };
  }
  const mood = readMood(o.mood, from.mood), over = o.over === true;
  return {
    ok: true,
    moment: { label: "", line, reply, thought: text(o.thought, 200), coach: text(o.coach, 400), mood, feeling: readFeeling(o.feeling, mood), options: over ? [] : readOptions(o.options), over },
    keep: (now) => {
      letGo();
      kept = { taskId, scene: s.id, at: now };
    }
  };
}
async function reviewScene(s, again = false) {
  const { name, role, goal, situation, secret } = s;
  const all = tries(s).slice(-10).map((end) => pathTo(s, end.id).slice(-16).map((m) => ({ id: m.id, ...m.line && { person: m.line }, [name]: m.reply, mood: Math.round(m.mood * 100) })));
  const a = await askIn(languageFor(s.moments.map((m) => m.line).join(" "), situation), { prompt: REVIEW_PROMPT, data: { scene: { name, role, personsGoal: goal, situation, secret }, tries: Object.fromEntries(all.map((t2, i) => [`try ${i + 1}, ${all.length > 1 ? "a separate conversation" : "the only one"}`, t2])) } }, () => {
  });
  if (!a.ok) return a;
  const o = readObject(a.answer, "headline"), headline = text(o?.headline, 160), list = (v, n) => Array.isArray(v) ? v.map((x) => text(x, 300)).filter(Boolean).slice(0, n) : [];
  if ((!o || !headline) && !again) return reviewScene(s, true);
  if (!o || !headline) return { ok: false, reason: LOST };
  const t = o.turn, on = s.moments.find((m) => m.id === t?.id && m.parent >= 0);
  const turn2 = on && text(t.better, 400) ? { at: on.id, why: text(t.why, 300), better: text(t.better, 400) } : null;
  return { ok: true, review: { headline, worked: list(o.worked, 3), turn: turn2, say: list(o.say, 3), secret } };
}

// src/page.ts
serveTools((s) => {
  scenes = [s, ...scenes.filter((x) => x.id !== s.id)];
  if (scene || busy || setup.open) drawScenes();
  else void open(s);
});
var $ = (id) => document.getElementById(id);
function h(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
var scenes = [];
var scene;
var busy = "";
var turn = 0;
var mindOpen = false;
var reviewOpen = false;
var voiceOn = false;
var face = new Face();
$("face").append(face.el);
face.onMood = (m) => document.documentElement.style.setProperty("--room", tone(m));
function drawScenes() {
  $("scenes").replaceChildren(...scenes.map((s) => {
    const b = h("button", { type: "button", className: "chip", textContent: s.title, onclick: () => void open(s) });
    if (s === scene && busy !== "cast") b.setAttribute("aria-current", "true");
    return b;
  }));
  $("scenes").querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
var meter = (mood) => {
  $("moodText").textContent = moodWords(scene, mood);
  $("moodBar").style.setProperty("--m", `${(mood + 1) * 50}%`);
};
var lower = (s) => /^[A-Z][a-z]/.test(s) || /^[A-Z] /.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
function drawEmpty() {
  face.look(NOBODY, "Someone to practise with");
  face.feel("calm", 0.2);
  for (const id of ["talk", "review", "casting", "treeBox", "mind", "thought"]) $(id).hidden = true;
  $("empty").hidden = false;
  drawScenes();
}
function draw() {
  if (!scene && busy !== "cast") return drawEmpty();
  const casting = busy === "cast";
  $("empty").hidden = true;
  $("talk").hidden = casting || reviewOpen;
  $("review").hidden = casting || !reviewOpen;
  $("casting").hidden = !casting;
  $("treeBox").hidden = casting;
  $("mind").hidden = casting;
  if (casting) return drawScenes();
  const m = here(scene), said = m.line;
  $("mind").hidden = !m.thought;
  $("goal").textContent = scene.goal ? `Your goal: ${lower(scene.goal)}` : scene.title;
  $("edit").textContent = "Change the scene";
  $("mind").textContent = mindOpen ? "Stop reading" : `Read ${scene.name}'s mind`;
  $("mind").setAttribute("aria-pressed", String(mindOpen));
  $("thought").hidden = !mindOpen || !m.thought || busy === "answer";
  $("thought").textContent = m.thought;
  $("you").hidden = !said;
  $("you").textContent = $("you").title = said;
  $("say").textContent = m.reply;
  $("coach").textContent = m.coach;
  $("line").setAttribute("placeholder", m.options.length ? "Or say it your way" : m.parent < 0 ? `What do you say to ${scene.name}?` : "Keep going in your own words");
  $("own").hidden = m.over;
  meter(m.mood);
  drawOptions(m);
  drawScenes();
  drawTree();
  fit();
  $("talk").scrollTop = 0;
  if (reviewOpen) drawReview();
}
function drawOptions(m) {
  const quiet = (textContent, onclick) => h("button", { type: "button", className: "quiet", textContent, onclick });
  const lines = m.options.map((o) => {
    const been = childWith(scene, m.id, o.line);
    const label = h("small", { textContent: o.label });
    if (been) label.append(h("span", { className: "been", textContent: `${o.label ? ", " : ""}already tried` }));
    return h("button", { type: "button", onclick: () => void say(o) }, label, " ", o.line);
  });
  $("opts").replaceChildren(...lines, ...!lines.length && m.parent >= 0 ? [quiet("Go back one step", () => goTo(m.parent)), quiet("Start over and keep this try", () => goTo(0))] : []);
}
function drawTree() {
  const kids = (id) => scene.moments.filter((m) => m.parent === id), row = {}, depth = {};
  let rows = 0, deep = 1;
  const walk = [[scene.moments[0].id, 0]], order = [];
  while (walk.length) {
    const [id, d] = walk.pop(), k = kids(id);
    depth[id] = d;
    deep = Math.max(deep, d);
    order.push(id);
    if (!k.length) row[id] = rows++;
    for (const c of [...k].reverse()) walk.push([c.id, d + 1]);
  }
  for (const id of order.reverse()) {
    const k = kids(id);
    if (k.length) row[id] = Math.floor((row[k[0].id] + row[k.at(-1).id]) / 2);
  }
  const box = $("tree"), gap = Math.max(168, Math.min(250, (box.clientWidth - 200) / Math.max(deep, 3))), H = 34;
  const X = (id) => 16 + depth[id] * gap, Y = (id) => 19 + row[id] * H, on = new Set(pathTo(scene, scene.at).map((m) => m.id));
  const lines = [], dots = [];
  for (const m of scene.moments) {
    const x2 = X(m.id), y2 = Y(m.id), lit = on.has(m.id);
    if (m.parent >= 0) {
      const px = X(m.parent), py = Y(m.parent), mid = x2 - 34;
      lines.push(svg("path", { d: `M${px + 11} ${py}H${mid - 12}C${mid} ${py} ${mid} ${y2} ${mid + 12} ${y2}H${x2 - 11}`, fill: "none", stroke: lit ? "#fff" : "#57535f", "stroke-width": lit ? 3 : 2 }));
    }
    const name = m.parent < 0 ? "Start" : m.label || m.line, max = Math.floor((gap - 74) / 7.2);
    const g = svg(
      "g",
      { role: "button", tabindex: 0, "aria-label": `Go back to ${m.parent < 0 ? "the start" : `\u201C${m.line}\u201D`}. ${moodWords(scene, m.mood)}.`, class: `${lit ? "on" : ""} ${m.id === scene.at ? "here" : ""}` },
      svg("rect", { x: x2 - 14, y: y2 - 16, width: gap - 42, height: 32, fill: "transparent" }),
      svg("circle", { cx: x2, cy: y2, r: 10.5, fill: tone(m.mood) }),
      svg("circle", { class: "ring", cx: x2, cy: y2, r: 14 }),
      svg("circle", { cx: x2 - 3.6, cy: y2 - 2, r: 1.5, fill: "#14131a" }),
      svg("circle", { cx: x2 + 3.6, cy: y2 - 2, r: 1.5, fill: "#14131a" }),
      svg("path", { d: `M${x2 - 4.5} ${y2 + 4 - m.mood * 1.5}Q${x2} ${y2 + 4 + m.mood * 5} ${x2 + 4.5} ${y2 + 4 - m.mood * 1.5}`, fill: "none", stroke: "#14131a", "stroke-width": 1.8, "stroke-linecap": "round" })
    );
    const t = svg("text", { x: x2 + 19, y: y2 + 5 }), title = svg("title");
    t.textContent = name.length > max ? `${name.slice(0, max - 1).trimEnd()}\u2026` : name;
    title.textContent = m.line || m.reply;
    g.prepend(svg("rect", { x: x2 + 8, y: y2 - 9, height: 18, fill: "#14131a", width: Math.min(gap - 44, t.textContent.length * 7.9 + 17) }));
    g.append(t, title);
    const go = () => goTo(m.id);
    g.addEventListener("click", go);
    g.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      go();
      $("tree").querySelector(".here")?.focus();
    });
    dots.push(g);
  }
  box.replaceChildren(svg("svg", { width: Math.max(16 + (deep + 1) * gap, 200), height: Math.max(1, rows) * H + 6 }, ...lines, ...dots));
  const n = tries(scene).length, x = X(scene.at), y = Y(scene.at);
  if (x + gap > box.scrollLeft + box.clientWidth || x < box.scrollLeft + 30) box.scrollLeft = x - box.clientWidth + gap + 20;
  const ys = [...on].map(Y), top = Math.min(...ys), low = Math.max(...ys), whole = low - top + H <= box.clientHeight;
  const [a, b] = whole ? [top, low] : [y, y];
  if (b + 20 > box.scrollTop + box.clientHeight || a - 19 < box.scrollTop) box.scrollTop = whole ? a - 19 : Math.round((y - box.clientHeight / 2) / H) * H;
  $("treeText").textContent = n ? `${n} so far. Tap any moment to go back there and say something else.${box.scrollHeight > box.clientHeight + 4 ? " Scroll for more." : ""}` : "Each line you say lands here, so you can always go back.";
  const score = $("score");
  score.disabled = !n || busy === "answer";
  score.textContent = busy === "review" ? "Stop the review" : reviewOpen ? "Back to the conversation" : scene.review ? "See the review" : "How did I do?";
}
function drawReview() {
  const r = scene.review;
  const box = $("review");
  if (busy === "review" || !r) {
    box.replaceChildren(h("h1", { textContent: `Going over what you and ${scene.name} said` }), h("div", { className: "dots" }, h("i"), h("i"), h("i")));
    return;
  }
  const list = (title, items, className = "") => items.length ? [h("div", {}, h("h2", { textContent: title }), h("ul", { className }, ...items.map((textContent) => h("li", { textContent }))))] : [];
  const t = r.turn && scene.moments.find((m) => m.id === r.turn.at), copied = h("span", { role: "status" });
  box.replaceChildren(
    h("h1", { textContent: r.headline }),
    ...list("What worked", r.worked),
    ...t ? [h(
      "div",
      { className: "turn" },
      h("h2", { textContent: `The moment that mattered: \u201C${t.line}\u201D` }),
      h("p", { textContent: r.turn.why }),
      h("p", { className: "better", textContent: `Try: \u201C${r.turn.better}\u201D` }),
      h("button", { type: "button", className: "chip", textContent: "Go back and say it", onclick: () => {
        goTo(t.parent);
        $("line").value = r.turn.better;
        $("line").focus();
      } })
    )] : [],
    ...list("Take these with you", r.say, "lines"),
    ...r.secret ? [h("div", {}, h("h2", { textContent: `What ${scene.name} wasn't saying` }), h("p", { textContent: r.secret }))] : [],
    h(
      "div",
      { className: "row" },
      h("button", { type: "button", className: "chip dark", textContent: "Copy for the real conversation", onclick: () => {
        copied.textContent = copy(notes()) ? "Copied" : "Lobby could not copy it.";
      } }),
      h("button", { type: "button", className: "chip", textContent: "Review again", onclick: () => void review() }),
      copied
    )
  );
}
function notes() {
  const r = scene.review;
  return [scene.title, ...scene.goal ? [`Goal: ${scene.goal}`] : [], "", "Say:", ...r.say.map((l) => `- ${l}`), ...r.turn ? ["", "Watch out:", `- ${r.turn.why}`] : [], ...r.worked.length ? ["", "Keep doing:", ...r.worked.map((l) => `- ${l}`)] : []].join("\n");
}
function copy(words) {
  const box = $("clip"), back2 = document.activeElement;
  box.value = words;
  box.select();
  const done = document.execCommand("copy");
  back2?.focus();
  return done;
}
function fit() {
  const t = $("talk");
  t.classList.remove("tight", "tighter");
  for (const c of ["tight", "tighter"]) if (t.scrollHeight > t.clientHeight + 1) t.classList.add(c);
}
var more = () => $("talk").classList.toggle("more", $("talk").scrollHeight - $("talk").scrollTop - $("talk").clientHeight > 4);
$("talk").addEventListener("scroll", more);
new ResizeObserver(more).observe($("opts"));
var save = (s) => {
  if (!scenes.includes(s)) return;
  void Promise.all([saveScene(s), window.lobby.state.set("last", s.id)]).catch((e) => problem(e instanceof Error ? e.message : "This could not be saved."));
};
function settleFace() {
  face.talk(false);
  face.think(false);
  $("halo").classList.remove("on");
}
function settle(atOnce = false) {
  const m = here(scene);
  settleFace();
  face.feel(m.feeling, m.mood, atOnce);
}
function leave() {
  turn++;
  if (busy) stop();
  busy = "";
  clearInterval(shuffle);
  $("problem").hidden = true;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}
async function open(s) {
  leave();
  scene = s;
  reviewOpen = mindOpen = false;
  $("line").value = "";
  face.look(s.look, `${s.name}, ${s.role}`);
  settle(true);
  draw();
  await window.lobby.state.set("last", s.id).catch(() => {
  });
}
function goTo(id) {
  leave();
  scene.at = id;
  reviewOpen = false;
  settle();
  draw();
  save(scene);
}
function problem(words, action, act) {
  $("problem").hidden = false;
  $("problemText").textContent = words;
  $("again").hidden = !action;
  $("again").textContent = action ?? "";
  $("again").onclick = () => {
    $("problem").hidden = true;
    act?.();
  };
  $("problem").scrollIntoView({ block: "center" });
}
function failed(f, again) {
  if (f.stopped) return;
  if (f.off)
    problem(`${scene.name} is played by your agent, and that switch is off.`, "Let my agent play", async () => {
      if (await window.lobby.permissions.request(["agent-read"])) again();
    });
  else problem(f.reason, "Try again", again);
}
async function say(o) {
  if (busy) leave();
  const gap = o.label ? /\[[^\]]+\]/.exec(o.line) : null;
  if (gap) {
    const box = $("line");
    box.value = o.line;
    box.focus();
    return box.setSelectionRange(gap.index, gap.index + gap[0].length);
  }
  const line = o.line.trim(), s = scene, been = line && childWith(s, s.at, line);
  if (!line) return void $("line").focus();
  if (been) return goTo(been.id);
  $("line").value = "";
  $("problem").hidden = true;
  busy = "answer";
  const mine = ++turn;
  $("you").hidden = false;
  $("you").textContent = line;
  $("say").replaceChildren(h("span", { className: "dots", ariaLabel: `${s.name} is thinking` }, h("i"), h("i"), h("i")));
  $("coach").textContent = "";
  $("thought").hidden = true;
  $("own").hidden = true;
  $("opts").replaceChildren(h("button", { type: "button", className: "quiet", textContent: "Take it back", onclick: () => {
    back(line);
  } }));
  $("score").disabled = true;
  $("halo").classList.add("on");
  face.think(true);
  $("talk").scrollTop = $("talk").scrollHeight;
  const from = here(s).mood;
  const r = await sayLine(s, line, (p) => {
    if (mine !== turn) return;
    const mood = p.mood ?? from;
    if (p.feeling && p.mood !== void 0) {
      face.think(false);
      face.feel(p.feeling, mood);
      meter(mood);
    }
    if (p.reply) $("say").textContent = quotes(p.reply);
    face.talk(!!p.reply && !p.said);
  });
  if (mine !== turn) return;
  busy = "";
  if (!r.ok) {
    settle();
    draw();
    $("line").value = line;
    return failed(r, () => void say(o));
  }
  const m = addMoment(s, { ...r.moment, label: o.label });
  r.keep(m.id);
  s.review = null;
  settle();
  draw();
  aloud(m.reply);
  save(s);
  if (!m.over) $("line").focus({ preventScroll: true });
}
function back(line) {
  leave();
  settle();
  draw();
  $("line").value = line;
  $("line").focus();
}
async function review() {
  leave();
  const s = scene, mine = ++turn;
  reviewOpen = true;
  busy = "review";
  draw();
  $("review").focus({ preventScroll: true });
  const r = await reviewScene(s);
  if (mine !== turn) return;
  busy = "";
  if (r.ok) {
    s.review = r.review;
    draw();
    return save(s);
  }
  reviewOpen = false;
  draw();
  failed(r, () => void review());
}
$("score").addEventListener("click", () => {
  if (busy === "review" || reviewOpen) {
    leave();
    reviewOpen = false;
    draw();
  } else if (scene.review) {
    reviewOpen = true;
    draw();
    $("review").focus({ preventScroll: true });
    $("review").scrollTop = 0;
  } else void review();
});
var own = () => void say({ label: "", line: $("line").value });
$("sayIt").addEventListener("click", own);
$("line").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) own();
});
var mind = () => {
  if (!scene || busy === "cast" || !here(scene).thought) return;
  mindOpen = !mindOpen;
  $("thought").hidden = !mindOpen || busy === "answer";
  $("mind").textContent = mindOpen ? "Stop reading" : `Read ${scene.name}'s mind`;
  $("mind").setAttribute("aria-pressed", String(mindOpen));
};
$("mind").addEventListener("click", mind);
$("face").addEventListener("click", mind);
function aloud(words) {
  if (!voiceOn) return;
  const u = new SpeechSynthesisUtterance(words), mine = turn;
  u.lang = scene.lang;
  u.pitch = 0.85 + scene.look.top % 4 * 0.12;
  u.onstart = () => mine === turn && face.talk(true);
  u.onend = () => mine === turn && face.talk(false);
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
function drawVoice() {
  $("voice").hidden = !("speechSynthesis" in window) || !speechSynthesis.getVoices().length;
  $("voice").textContent = voiceOn ? "Stop voice" : "Read aloud";
  $("voice").setAttribute("aria-pressed", String(voiceOn));
}
$("voice").addEventListener("click", () => {
  voiceOn = !voiceOn;
  drawVoice();
  if (voiceOn) aloud(here(scene).reply);
  else {
    speechSynthesis.cancel();
    face.talk(false);
  }
  void window.lobby.state.set("voice", voiceOn);
});
if ("speechSynthesis" in window) speechSynthesis.addEventListener("voiceschanged", drawVoice);
var IDEAS = [
  ["Let someone go", "I have to tell someone on my team that we are letting them go. They have worked here for six years and don't see it coming."],
  ["An unpaid invoice", "A client is two months late paying a large invoice. I want the money and I want to keep the client."],
  ["Worried parents", "I'm a teacher and I need to tell two parents that their child is falling behind. They tend to blame the school."],
  ["Say no to a deadline", "I have to tell my boss that a promised deadline can't be met without cutting something."],
  ["A job interview", "I have an interview for a job I really want, and there is a one-year gap in my CV they will ask about."],
  ["Honest feedback", "A colleague I like keeps doing sloppy work and I end up fixing it. I need to tell them."]
];
var TOUGHNESS = [["gentle", "Gentle"], ["realistic", "Realistic"], ["tough", "Tough"]];
var toughness = "realistic";
var editing = null;
var shuffle = 0;
var sure = false;
var setup = $("setup");
var about = $("about");
var withWho = $("with");
$("ideas").append(...IDEAS.map(([name, words]) => h("button", { type: "button", className: "chip", textContent: name, onclick: () => {
  about.value = words;
  about.focus();
} })));
function drawTough() {
  $("tough").replaceChildren(...TOUGHNESS.map(([t, name]) => {
    const b = h("button", { type: "button", className: "chip", textContent: name, onclick: () => {
      toughness = t;
      drawTough();
      $("tough").querySelector("[aria-pressed=true]").focus();
    } });
    b.setAttribute("aria-pressed", String(t === toughness));
    return b;
  }));
}
function ask2(from) {
  editing = from;
  about.value = from?.situation ?? "";
  withWho.value = from ? [from.name, from.role].filter(Boolean).join(", ") : "";
  toughness = from?.toughness ?? "realistic";
  sure = false;
  $("setupTitle").textContent = editing ? "Change the scene" : "Which conversation do you want to practise?";
  $("start").textContent = editing ? "Set the scene again" : "Set the scene";
  $("remove").hidden = !editing;
  $("remove").textContent = "Delete this rehearsal";
  $("ideas").hidden = !!from;
  $("setupProblem").textContent = editing && editing.moments.length > 1 ? "Setting it again starts a new rehearsal. This one stays." : "";
  drawTough();
  setup.showModal();
  about.focus();
}
$("new").addEventListener("click", () => ask2(null));
$("first").addEventListener("click", () => ask2(null));
$("edit").addEventListener("click", () => ask2(scene));
$("cancel").addEventListener("click", () => setup.close());
setup.addEventListener("click", (e) => {
  if (e.target === setup) setup.close();
});
$("remove").addEventListener("click", async () => {
  if (!sure) {
    sure = true;
    $("remove").textContent = "Press again to delete it and every try";
    return;
  }
  const gone = editing;
  setup.close();
  scenes = scenes.filter((s) => s !== gone);
  letGo();
  if (scenes[0]) await open(scenes[0]);
  else nobody();
  await removeScene(gone.id);
});
$("start").addEventListener("click", async () => {
  const situation = about.value.replace(/\s+/g, " ").trim();
  if (situation.length < 10) {
    $("setupProblem").textContent = "Say in a sentence what the conversation is about.";
    return about.focus();
  }
  const replace = editing && editing.moments.length === 1 ? editing : null;
  if (!replace && scenes.length >= MAX_SCENES) {
    $("setupProblem").textContent = `You have ${MAX_SCENES} rehearsals. Delete one first.`;
    return;
  }
  if (!await window.lobby.permissions.request(["agent-read"]).catch(() => true)) {
    $("setupProblem").textContent = "Your agent plays the other person, so it has to be allowed first.";
    return;
  }
  if (!setup.open) return;
  setup.close();
  void cast({ situation, who: withWho.value.trim(), toughness }, replace);
});
async function cast(b, replace) {
  leave();
  const mine = ++turn, before = scene;
  busy = "cast";
  reviewOpen = mindOpen = false;
  $("thought").hidden = true;
  const next = () => face.look(randomLook(), "Choosing a character");
  next();
  face.feel("calm", 0);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) shuffle = window.setInterval(next, 650);
  draw();
  $("castStop").focus();
  const r = await castScene({ id: replace?.id ?? newId(), ...b });
  if (mine !== turn) return;
  if (!r.ok) {
    if (!before) {
      nobody();
      if (r.stopped) return;
      setup.showModal();
      $("setupProblem").textContent = r.reason;
      return;
    }
    await open(before);
    return failed(r, () => void cast(b, replace));
  }
  scenes = [r.scene, ...scenes.filter((s) => s !== replace)];
  await open(r.scene);
  aloud(here(r.scene).reply);
  save(r.scene);
  $("line").focus({ preventScroll: true });
}
$("castStop").addEventListener("click", () => {
  if (scene) void open(scene);
  else nobody();
});
function nobody() {
  leave();
  scene = void 0;
  reviewOpen = mindOpen = false;
  settleFace();
  draw();
  void window.lobby.state.remove("last").catch(() => {
  });
}
addEventListener("pagehide", () => {
  stop();
  letGo();
});
addEventListener("resize", () => {
  fit();
  more();
  if (scene && !busy) drawTree();
});
await clearSamples().catch(() => {
});
var known = scenes;
scenes = await readScenes().catch(() => []);
scenes = [...known.filter((s) => !scenes.some((x) => x.id === s.id)), ...scenes];
var last = await window.lobby.state.get("last").catch(() => void 0);
voiceOn = await window.lobby.state.get("voice").catch(() => false) === true;
drawVoice();
var first = scenes.find((s) => s.id === last) ?? scenes[0];
if (first) await open(first);
else draw();
