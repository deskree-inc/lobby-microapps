// The character: a face drawn as SVG that is built once and then moves. It blinks, breathes, follows the pointer with
// its eyes, talks while a reply is written, and shows what the character feels. Shared by the page and the widget.

export const SKINS = ["#f6d7bd", "#f0c7a2", "#e6b48c", "#c98d63", "#8d5a3b", "#5f3b28"];
const SHADES = ["#e0b896", "#d9a57b", "#c98f66", "#a86f49", "#6f4429", "#452a1c"];
export const HAIRS = ["#17110f", "#2a1a16", "#5b3a24", "#a4501f", "#d9a94e", "#8d8d92", "#e4e2de"];
export const TOPS = ["#1f4fd8", "#17643f", "#b8234a", "#5a3fc0", "#2b2b30", "#b4530f", "#0f6b78"];
export const CUTS = ["short", "bob", "long", "bun", "curly", "bald", "scarf"] as const;
export const FEELINGS = ["calm", "warm", "surprised", "worried", "sad", "annoyed", "doubtful"] as const;
export type Cut = (typeof CUTS)[number];
export type Feeling = (typeof FEELINGS)[number];
export type Look = { skin: number; hair: number; cut: Cut; top: number; beard: boolean; glasses: boolean };

const NS = "http://www.w3.org/2000/svg";
export function svg(tag: string, attrs: Record<string, string | number> = {}, ...kids: Element[]): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
}
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The face that waits before there is a character. */
export const NOBODY: Look = { skin: 3, hair: 1, cut: "bob", top: 0, beard: false, glasses: false };
export function randomLook(): Look {
  const n = (k: number) => Math.floor(Math.random() * k);
  const cut = CUTS[n(CUTS.length)], canBeard = cut === "short" || cut === "bald" || cut === "curly";
  return { skin: n(SKINS.length), hair: n(HAIRS.length), cut, top: n(TOPS.length), beard: canBeard && n(3) === 0, glasses: n(3) === 0 };
}

const mix = (a: string, b: string, t: number) =>
  "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
/** The colour of the room at a mood from -1 to 1: cold blue, lilac, pink, warm amber. */
export const tone = (m: number) =>
  m < 0 ? mix("#b9aee8", "#7391e0", clamp(-m * 1.6, 0, 1)) : m < 0.35 ? mix("#b9aee8", "#f7afb4", m / 0.35) : mix("#f7afb4", "#ffb05c", clamp((m - 0.35) / 0.3, 0, 1));

// mouth: curve from -1 to 1. open: 0 to 1. inner, outer: how far each end of the brows is raised. skew: one brow up.
type Pose = { mouth: number; open: number; inner: number; outer: number; eyes: number; skew: number; down: number };
const POSES: Record<Feeling, Pose> = {
  calm: { mouth: 0.12, open: 0, inner: 0, outer: 0, eyes: 1, skew: 0, down: 0 },
  warm: { mouth: 0.7, open: 0.42, inner: 1, outer: 3, eyes: 0.92, skew: 0, down: 0 },
  surprised: { mouth: 0, open: 0.55, inner: 8, outer: 9, eyes: 1.3, skew: 0, down: 0 },
  worried: { mouth: -0.35, open: 0, inner: 9, outer: -2, eyes: 1.08, skew: 0, down: 0.5 },
  sad: { mouth: -0.7, open: 0, inner: 8, outer: -4, eyes: 0.72, skew: 0, down: 2.5 },
  annoyed: { mouth: -0.55, open: 0, inner: -7, outer: 3, eyes: 0.78, skew: 0, down: 0 },
  doubtful: { mouth: -0.2, open: 0, inner: -2, outer: 0, eyes: 0.88, skew: 9, down: 0 },
};
/** The feeling a mood alone suggests, for a reply that names none. */
export const feelingOf = (mood: number): Feeling => (mood > 0.4 ? "warm" : mood < -0.45 ? "annoyed" : mood < -0.15 ? "doubtful" : "calm");

const calm = matchMedia("(prefers-reduced-motion: reduce)");

export class Face {
  readonly el: SVGSVGElement;
  /** Called with the mood as it moves, to colour the room with it. */
  onMood: (mood: number) => void = () => {};
  private body = svg("g");
  private head = svg("g");
  private parts: Record<string, SVGElement> = {};
  private now: Pose = { ...POSES.calm };
  private to: Pose = { ...POSES.calm };
  private mood = 0;
  private moodTo = 0;
  private gaze = { x: 0, y: 0 };
  private gazeTo = { x: 0, y: 0 };
  private talking = false;
  private thinking = false;
  private nextBlink = -1e9;
  private raf = 0;
  private last = 0;

  constructor(private alive = true) {
    this.el = svg("svg", { viewBox: "0 0 200 200", preserveAspectRatio: "xMidYMax meet", role: "img" }) as SVGSVGElement;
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

  look(p: Look, label: string): void {
    this.el.setAttribute("aria-label", label);
    const skin = SKINS[p.skin]!, dark = SHADES[p.skin]!, hair = HAIRS[p.hair]!, top = TOPS[p.top]!;
    const back: Element[] = [], front: Element[] = [];
    const path = (d: string, fill: string) => svg("path", { d, fill });
    const dot = (cx: number, cy: number, r: number) => svg("circle", { cx, cy, r, fill: hair });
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
      back.push(...([[52, 70, 17], [58, 48, 18], [78, 32, 19], [102, 27, 19], [125, 34, 18], [143, 50, 18], [149, 72, 16]] as const).map(([x, y, r]) => dot(x, y, r)));
      front.push(...([[64, 56, 12], [82, 47, 13], [102, 44, 13], [121, 48, 13], [137, 58, 11]] as const).map(([x, y, r]) => dot(x, y, r)));
    } else if (p.cut === "scarf") {
      back.push(path("M40 98C34 34 72 18 100 18s66 16 60 80c-2 32 6 48 14 66-30 18-118 18-148 0 8-18 16-34 14-66z", hair));
      front.push(path("M47 100C42 46 70 28 100 28s58 18 53 72c-3 34-20 58-40 66h-26c-20-8-37-32-40-66zM100 48c-26 0-40 16-39 44 1 34 16 60 39 60s38-26 39-60c1-28-13-44-39-44z", hair));
      front.at(-1)!.setAttribute("fill-rule", "evenodd");
    } else if (p.cut === "bald") front.push(path("M50 96c-4-12-3-24 2-32 2 10 3 20 2 32zM150 96c4-12 3-24-2-32-2 10-3 20-2 32z", hair));
    else front.push(path(crop, hair));

    const ears = p.cut === "scarf" ? [] : [svg("circle", { cx: 51, cy: 102, r: 9, fill: dark }), svg("circle", { cx: 149, cy: 102, r: 9, fill: dark })];
    const brow = p.cut === "scarf" ? "#2a1a16" : p.hair >= 5 ? "#6e6e74" : hair;
    const line = (stroke: string, width: number) => svg("path", { fill: "none", stroke, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" });
    const q = (this.parts = {
      eyeL: svg("ellipse", { cx: 79, cy: 103, rx: 9, fill: "#fff" }),
      eyeR: svg("ellipse", { cx: 121, cy: 103, rx: 9, fill: "#fff" }),
      pupL: svg("ellipse", { rx: 4.6, fill: "#17120f" }),
      pupR: svg("ellipse", { rx: 4.6, fill: "#17120f" }),
      browL: line(brow, 5),
      browR: line(brow, 5),
      mouth: line(p.beard && p.hair < 5 ? "#f3d9cf" : "#5b2320", 4.5),
    });
    const beard = p.beard ? [path("M53 104c4 40 22 58 47 58s43-18 47-58c-6 16-14 22-24 22-8-4-38-4-46 0-10 0-18-6-24-22z", hair)] : [];
    const glasses = p.glasses
      ? [svg("g", { fill: "none", stroke: "#17120f", "stroke-width": 3 }, svg("circle", { cx: 79, cy: 104, r: 15 }), svg("circle", { cx: 121, cy: 104, r: 15 }), svg("path", { d: "M94 102q6-4 12 0" }))]
      : [];
    this.head.replaceChildren(
      ...ears, path("M52 86c0-34 20-52 48-52s48 18 48 52c0 44-20 74-48 74S52 130 52 86z", skin), ...beard, ...front,
      q.eyeL!, q.eyeR!, q.pupL!, q.pupR!, q.browL!, q.browR!, ...glasses,
      svg("path", { d: "M100 106q-6 14 2 16", fill: "none", stroke: dark, "stroke-width": 4, "stroke-linecap": "round" }), q.mouth!,
    );
    const behind = svg("g", {}, ...back);
    this.parts.behind = behind;
    this.body.replaceChildren(behind, path("M10 204c4-38 40-44 90-44s86 6 90 44z", top), path("M82 138h36v28c-8 12-28 12-36 0z", dark), this.head);
    this.draw(0);
  }

  /** What the character feels, and how open it is, from -1 to 1. at once: with no movement, for a new scene. */
  feel(feeling: Feeling, mood: number, atOnce = false): void {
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
  talk(on: boolean): void { this.talking = on; }
  /** Listening to what was just said: the eyes come to the person and a brow lifts. */
  think(on: boolean): void { this.thinking = on; }

  private step = (t: number): void => {
    this.raf = 0;
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (calm.matches) return void this.draw(0);
    const k = 1 - Math.exp(-dt * 7);
    for (const key of Object.keys(this.now) as (keyof Pose)[]) this.now[key] += (this.to[key] - this.now[key]) * k;
    if (Math.abs(this.moodTo - this.mood) > 0.001) {
      this.mood += (this.moodTo - this.mood) * (1 - Math.exp(-dt * 4));
      this.onMood(this.mood);
    }
    const g = this.thinking ? { x: 0.05, y: -0.25 } : this.gazeTo;
    this.gaze.x += (g.x - this.gaze.x) * k;
    this.gaze.y += (g.y - this.gaze.y) * k;
    this.draw(t);
    if (document.visibilityState === "visible" && this.alive) this.raf = requestAnimationFrame(this.step);
  };

  private draw(t: number): void {
    const q = this.parts, p = this.now;
    if (!q.mouth) return;
    if (t > this.nextBlink + 150) this.nextBlink = t + 2200 + Math.random() * 3200;
    const blink = t > 0 && t > this.nextBlink ? 0.12 : 1, ry = 7 * p.eyes * blink;
    const gx = this.gaze.x * 3.4, gy = this.gaze.y * 2 + p.down;
    for (const [eye, pupil, cx] of [[q.eyeL!, q.pupL!, 79], [q.eyeR!, q.pupR!, 121]] as const) {
      eye.setAttribute("ry", ry.toFixed(2));
      pupil.setAttribute("cx", (cx + gx).toFixed(2));
      pupil.setAttribute("cy", (104 + gy).toFixed(2));
      pupil.setAttribute("ry", Math.min(4.6, ry * 0.8).toFixed(2));
    }
    const by = 88, lift = this.thinking ? 3 : 0, i = by - p.inner - lift, o = by - p.outer - lift;
    q.browL!.setAttribute("d", `M66 ${o.toFixed(1)}Q78 ${(Math.min(i, o) - 5).toFixed(1)} 91 ${i.toFixed(1)}`);
    q.browR!.setAttribute("d", `M134 ${(o - p.skew).toFixed(1)}Q122 ${(Math.min(i, o) - 5 - p.skew).toFixed(1)} 109 ${(i - p.skew * 0.4).toFixed(1)}`);
    const say = this.talking && t ? 0.16 + 0.34 * Math.abs(Math.sin(t / 88) * Math.sin(t / 231)) : 0;
    const open = Math.max(p.open, say), m = p.mouth, w = 18 - open * 5, my = 142 - m * 3;
    const upper = my + m * 15 - open * 7, lower = my + m * 15 + open * 30;
    q.mouth!.setAttribute("d", `M${100 - w} ${my.toFixed(1)}Q100 ${upper.toFixed(1)} ${100 + w} ${my.toFixed(1)}Q100 ${lower.toFixed(1)} ${100 - w} ${my.toFixed(1)}z`);
    q.mouth!.setAttribute("fill", open < 0.08 ? "none" : m > 0.4 ? "#fff" : "#5b2320");
    const breath = t ? Math.sin(t / 1100) : 0, tilt = this.thinking ? 2.5 : this.gaze.x * 1.6 - (p.skew > 4 ? 2 : 0);
    const move = `translate(${(this.gaze.x * 1.5).toFixed(2)} ${(breath * 0.9 + p.down).toFixed(2)}) rotate(${tilt.toFixed(2)} 100 160)`;
    this.head.setAttribute("transform", move);
    q.behind!.setAttribute("transform", move);
  }
}
