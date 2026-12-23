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

// src/samples.ts
var s = (label, line, shift, feeling, reply, thought, coach) => ({ label, line, shift, feeling, reply, thought, coach });
var SAMPLES = [
  {
    id: "sample-raise",
    title: "Ask for a raise",
    name: "Dana",
    role: "your manager",
    goal: "Leave with a date and a number",
    situation: "I want to ask my manager Dana for a raise. I ran the Lisbon project alone and it shipped two weeks early. Dana is fair but busy, and avoids promises about money.",
    secret: "Dana has a small budget left this quarter and wants to use it on someone they can defend to finance, but nobody has given them the argument.",
    look: { skin: 3, hair: 1, cut: "bob", top: 0, beard: false, glasses: false },
    mood: -0.15,
    feeling: "calm",
    opener: "You wanted to talk? I have about ten minutes before the budget call.",
    thought: "Please let this not be a resignation.",
    turns: [
      [
        s("Lead with proof", "I took on the Lisbon project alone, and it shipped two weeks early. I'd like my pay to match that.", 0.35, "warm", "You did. I noticed that, and so did my boss. What did you have in mind?", "Good. That's something I can repeat upstairs.", "A concrete result gave Dana something to repeat to others."),
        s("Share the feeling", "I feel like I'm not paid enough for what I do.", -0.2, "doubtful", "I think a lot of us feel that way this year, honestly.", "I hear this every week. What am I meant to do with it?", "\u201CI feel\u201D is easy to agree with and easy to set aside."),
        s("Apply pressure", "I have another offer, so I need an answer.", -0.5, "annoyed", "I see. Then I suppose you should think about which one you want.", "So you've already half left.", "A threat this early makes it about loyalty, not your work.")
      ],
      [
        s("Name a number", "Based on what similar roles pay, 12% more. I can show you where that comes from.", 0.3, "surprised", "Twelve is a lot in one step. But send me the comparison, I can work with that.", "Bold. If the numbers hold, I can argue for ten.", "A number with a source moves the talk from \u201Cif\u201D to \u201Chow much\u201D."),
        s("Leave it to Dana", "Whatever you think is fair.", -0.15, "calm", "Well, the standard rise is three percent. We could do that in spring.", "Easy. Three percent it is.", "With no number from you, the standard one fills the gap."),
        s("Ask a question", "What would you need to see to say yes?", 0.25, "calm", "Good question. I'd need to show finance that losing you costs more than this does.", "Finally someone asks what I'm up against.", "You now know the real obstacle, and it isn't Dana.")
      ],
      [
        s("Fix the next step", "Can we agree to decide by 15 January? I'll send you one page tomorrow.", 0.35, "warm", "Yes. Send it tomorrow and I'll put it in front of finance this week.", "One page I can forward. That I can do.", "A date and a small job for you make it hard to forget."),
        s("Close politely", "Okay, thanks for listening.", -0.1, "calm", "Of course. Let's come back to it sometime.", "That was easier than I feared.", "\u201CSometime\u201D usually means never. Ask for a date."),
        s("Offer another route", "If the money is stuck, could we start with the title?", 0.2, "warm", "The title I can approve myself. Let's do that now and the money in the new budget.", "Oh, that one I don't need anyone for.", "A second option gave Dana something to say yes to today.")
      ]
    ],
    ends: ["You got a date, and Dana is on your side.", "Not a no, but nothing is fixed. Go back and push for a date.", "Dana has closed up. Go back to the first turn that went cold."]
  },
  {
    id: "sample-discount",
    title: "A client wants a discount",
    name: "Omar",
    role: "your biggest client",
    goal: "Keep the client without cutting your price",
    situation: "Omar, my biggest client, wants 25% off to renew the contract. I can't afford to work for that, and I can't afford to lose the client.",
    secret: "Omar's whole budget was cut by a fifth and Omar has to show savings on every supplier, but would hate to start over with someone new.",
    look: { skin: 2, hair: 2, cut: "short", top: 1, beard: true, glasses: false },
    mood: -0.3,
    feeling: "doubtful",
    opener: "I'll be direct. We like the work, but I need 25% off to renew.",
    thought: "I don't enjoy this. Let's get it over with.",
    turns: [
      [
        s("Ask why", "Thanks for being direct. What changed on your side?", 0.35, "worried", "Our whole budget got cut by a fifth. Every supplier is having this chat.", "You're the first one to ask.", "It was never about your work. Now you can solve the real problem."),
        s("Meet halfway", "I can do 10% off.", -0.1, "doubtful", "Good start. Can you find a bit more?", "That was quick. There must be more in there.", "You paid before learning anything, so the asking goes on."),
        s("Stand firm", "Our price is our price.", -0.35, "annoyed", "Then I may need to look around.", "I didn't want to say that, but what's left?", "Firm is fine, but it left Omar with nowhere to go.")
      ],
      [
        s("Trade the scope", "Then let's fit the budget by doing less. Which part matters least to you?", 0.4, "surprised", "Honestly? The monthly report. Nobody reads it.", "I get my saving and keep the good part.", "The price per hour stays and the bill gets smaller."),
        s("Trade for time", "If you sign for two years, I can hold today's price.", 0.2, "calm", "Two years is long, but a fixed price would help me upstairs.", "No increase for two years. I can sell that as a saving.", "You gave something, and you got something back."),
        s("Remind them", "We've always been good to you.", -0.2, "doubtful", "You have. It doesn't change my spreadsheet.", "True, and useless to me.", "The past doesn't help Omar defend the cost.")
      ],
      [
        s("Make it easy", "I'll send both versions today. You pick, and we start on the first.", 0.35, "warm", "Perfect. Send them over and I'll sign one this week.", "One less thing on my list.", "Two good choices beat a yes or no."),
        s("Buy time", "Let me think about it and come back to you.", -0.1, "calm", "Sure, but I need this settled by Friday.", "I'd better line up someone else, just in case.", "Fine if you must, though the energy drops."),
        s("Ask for something back", "Can you put in a word for us with your other teams?", 0.15, "calm", "If the smaller version works, gladly.", "Fair. It costs me nothing.", "A saving for Omar became new work for you.")
      ]
    ],
    ends: ["Omar stays, and your price held.", "Omar might stay. Go back and give a clearer choice.", "Omar is shopping around. Go back and ask what changed first."]
  },
  {
    id: "sample-news",
    title: "Give a patient hard news",
    name: "In\xEAs",
    role: "your patient",
    goal: "Be clear, and let In\xEAs feel heard",
    situation: "I'm a doctor and I have to tell my patient In\xEAs that the biopsy shows breast cancer. It was found early. In\xEAs came alone and has two children.",
    secret: "In\xEAs already suspects it and is less afraid of the treatment than of telling the children.",
    look: { skin: 4, hair: 0, cut: "bun", top: 2, beard: false, glasses: false },
    mood: -0.05,
    feeling: "worried",
    opener: "So, doctor. Did the results come back?",
    thought: "You're not smiling. Why aren't you smiling?",
    turns: [
      [
        s("Warn, then ask", "They did, and I'm afraid it isn't the news we hoped for. Is now okay to go through it?", 0.25, "worried", "Okay. Yes. Please just tell me.", "I knew it. Breathe.", "A short warning gives someone a moment to brace."),
        s("Give the facts", "The biopsy shows a grade two ductal carcinoma.", -0.45, "surprised", "I don't know what that means. Is that cancer?", "Why won't you say the word?", "Accurate, but the words hid the meaning."),
        s("Reassure first", "Don't worry, these things are very treatable.", -0.25, "worried", "Treatable? So something is wrong?", "What are you not telling me?", "Comfort before the news sounds like something is being hidden.")
      ],
      [
        s("Say it, then pause", "It is cancer. We found it early. I'll stop there for a moment.", 0.25, "sad", "Early. Okay. I need a second.", "Early. Hold on to early.", "Plain words and then silence. The pause is the kindest part."),
        s("Go to the plan", "Let me walk you through the treatment plan.", -0.25, "worried", "Sorry, I stopped listening. Can you say that again?", "Your mouth is moving and I hear nothing.", "Few people can take in a plan just after the news."),
        s("Ask what they fear", "What are you most worried about right now?", 0.3, "sad", "My kids. I have to tell my kids.", "Someone asked. I can say it out loud.", "Now you know what matters most, and it isn't the treatment.")
      ],
      [
        s("Next step, not alone", "We'll go one step at a time. Who could be with you when we talk on Thursday?", 0.35, "warm", "My sister. Thursday is good. Thank you for not rushing.", "Thursday. One thing at a time. I can do Thursday.", "One date, one person, one step."),
        s("Hand over information", "Here is a leaflet with everything in it.", -0.2, "sad", "Right. Okay.", "So that's it. I'm on my own with a leaflet.", "Useful later. Right now it ends the conversation."),
        s("Leave a door open", "You can call this number with any question, even a small one.", 0.25, "calm", "I'll have a hundred by tonight. Thank you.", "I'm allowed to not understand yet.", "Permission for small questions keeps people from worrying alone.")
      ]
    ],
    ends: ["In\xEAs knows what's next and doesn't feel alone.", "In\xEAs understood some of it. Go back and leave more room.", "In\xEAs left confused. Go back and use plainer words."]
  }
];

// src/scenes.ts
var MAX_SCENES = 60;
var MAX_MOMENTS = 150;
var quotes = (s2) => s2.replace(/(^|[\s([{—–-])"/g, "$1\u201C").replace(/"/g, "\u201D").replace(/(^|[\s([{—–-])'([^']*(?:\w'\w[^']*)*)'(?=[\s.,;:!?)”]|$)/g, "$1\u2018$2\u2019");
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
var moment = (s2, id) => s2.moments.find((m) => m.id === id) ?? s2.moments[0];
var here = (s2) => moment(s2, s2.at);
function pathTo(s2, id) {
  const out = [];
  for (let m = moment(s2, id); m; m = m.parent < 0 ? void 0 : s2.moments.find((x) => x.id === m.parent)) out.unshift(m);
  return out;
}
var tries = (s2) => s2.moments.filter((m) => m.parent >= 0 && !s2.moments.some((x) => x.parent === m.id));
function addMoment(s2, m) {
  if (s2.moments.length >= MAX_MOMENTS) {
    const keep = new Set(pathTo(s2, s2.at).map((x) => x.id)), old = tries(s2).find((x) => !keep.has(x.id));
    if (old) s2.moments = s2.moments.filter((x) => x !== old);
  }
  const added = { ...m, id: Math.max(...s2.moments.map((x) => x.id)) + 1, parent: s2.at };
  s2.moments.push(added);
  s2.at = added.id;
  return added;
}
var scripted = (p, turn) => (p.turns[turn] ?? []).map((l, i) => ({ label: l.label, line: l.line, script: [turn, i] }));
function playScript(s2, o) {
  const p = SAMPLES.find((x) => x.id === s2.id), l = o.script && p?.turns[o.script[0]]?.[o.script[1]];
  if (!p || !l) return false;
  const turn = o.script[0], mood = clamp(here(s2).mood + l.shift, -1, 1), last = turn === p.turns.length - 1;
  const coach = last ? `${l.coach} ${p.ends[mood > 0.45 ? 0 : mood > -0.1 ? 1 : 2]}` : l.coach;
  addMoment(s2, { label: l.label, line: l.line, reply: l.reply, thought: l.thought, coach, mood, feeling: l.feeling, options: scripted(p, turn + 1), over: false });
  return true;
}
function sampleScene(p) {
  const s2 = {
    id: p.id,
    title: p.title,
    name: p.name,
    role: p.role,
    goal: p.goal,
    situation: p.situation,
    secret: p.secret,
    toughness: "realistic",
    lang: "en",
    look: p.look,
    at: 0,
    review: null,
    changed: 0,
    moments: [{ id: 0, parent: -1, label: "", line: "", reply: p.opener, thought: p.thought, coach: "Pick a line, or say it your way.", mood: p.mood, feeling: p.feeling, options: scripted(p, 0), over: false }]
  };
  playScript(s2, here(s2).options[1]);
  playScript(s2, here(s2).options[1]);
  s2.at = 0;
  playScript(s2, here(s2).options[0]);
  return s2;
}
var isSample = (id) => SAMPLES.some((p) => p.id === id);
var KEY = "scene.";
var ok = (v) => !!v && typeof v === "object" && Array.isArray(v.moments) && v.moments.length > 0 && typeof v.name === "string";
async function readScene(id) {
  const v = await window.lobby.state.get(KEY + id);
  if (ok(v)) return v;
  const p = SAMPLES.find((x) => x.id === id);
  return p ? sampleScene(p) : null;
}
async function readScenes() {
  const ids = (await window.lobby.state.keys()).filter((k) => k.startsWith(KEY)).map((k) => k.slice(KEY.length)).filter((id) => !isSample(id));
  const own = (await Promise.all(ids.map(readScene))).filter((s2) => s2 !== null).sort((a, b) => b.changed - a.changed);
  return [...own, ...await Promise.all(SAMPLES.map(async (p) => await readScene(p.id)))];
}
async function saveScene(s2) {
  s2.changed = Date.now();
  await window.lobby.state.set(KEY + s2.id, s2);
}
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
var moodWords = (s2, mood) => `${s2.name} ${mood < -0.4 ? "is closing up" : mood < 0 ? "is guarded" : mood < 0.4 ? "is listening" : "is with you"}`;
function serveTools(changed) {
  const serve = (name, execute) => document.modelContext.registerTool({ name, execute });
  serve("create_rehearsal", async (i) => {
    if ((await window.lobby.state.keys()).filter((k) => k.startsWith(KEY)).length >= MAX_SCENES) return { ok: false, reason: `There are already ${MAX_SCENES} rehearsals. The person can delete some in Rehearsal.` };
    const s2 = sceneFrom({ ...i, secret: i.hidden_motive, options: i.suggested_lines, coach: "" }, { id: newId(), situation: text(i.situation, 2e3), toughness: i.toughness ?? "realistic" });
    if (!s2) return { ok: false, reason: "A rehearsal needs a name and an opener that are not empty." };
    await saveScene(s2);
    await window.lobby.state.set("last", s2.id);
    changed(s2);
    return { ok: true, id: s2.id, title: s2.title, note: "Saved. The person opens Rehearsal in Lobby to practise it." };
  });
  serve("list_rehearsals", async () => ({
    rehearsals: (await readScenes()).filter((s2) => !isSample(s2.id)).map((s2) => ({ id: s2.id, title: s2.title, with: `${s2.name}, ${s2.role}`, goal: s2.goal, tries: tries(s2).length, reviewed: !!s2.review }))
  }));
  serve("get_rehearsal", async ({ id }) => {
    const s2 = await readScene(id);
    if (!s2) return { ok: false, reason: "There is no rehearsal with that id. list_rehearsals gives the ids." };
    const talk = pathTo(s2, s2.at).slice(-40).map((m) => ({ ...m.line && { person: m.line }, [s2.name]: m.reply, mood: Math.round(m.mood * 100) }));
    return { ok: true, id: s2.id, title: s2.title, with: `${s2.name}, ${s2.role}`, goal: s2.goal, situation: s2.situation, tries: tries(s2).length, conversation: talk, review: s2.review };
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
    const id = await window.lobby.state.get("last"), s2 = await readScene(typeof id === "string" ? id : "sample-raise") ?? await readScene("sample-raise"), m = here(s2), n = tries(s2).length;
    face.look(s2.look, `${s2.name}, ${s2.role}`);
    face.feel(m.feeling, m.mood, true);
    $("title").textContent = s2.title;
    $("status").textContent = typeof id === "string" ? `${moodWords(s2, m.mood)}. ${n === 1 ? "1 try" : `${n} tries`} so far.` : "Practise a hard conversation.";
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
