// The page: a decision as hundreds of futures, with every guess a hand can move. Drag a doubt, the goal line or a
// surprise's flag and the odds follow. Every piece of text goes on the page as text, never as markup.
import { askAbout, askForModel, Asked, namedSoFar } from "./agent";
import { Chart, rangeOf } from "./chart";
import { readable } from "./formula";
import {
  clamp, Doubt, Future, futures, goalWords, held, Held, holdOne, length, mattersMost, middle, niceStep, odds, readSurprise, show, snap, span, startOf, stepOf, story, sways, swings,
} from "./model";
import * as store from "./store";
import type { Decision } from "./store";

const ME = `page-${Math.random().toString(36).slice(2)}`;
// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
store.serveTools(`tools-${ME}`);

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  if (e instanceof HTMLButtonElement) e.type = "button";
  return e;
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const lab = $(".lab"), askView = $(".ask-view"), tabs = $(".tabs");
const number = $(".number"), delta = $(".delta"), reset = $(".reset"), storyLine = $(".story"), plot = $(".plot"), goalLine = $(".goal"), flags = $(".flags");
const words = $<HTMLTextAreaElement>("#words"), tell = $<HTMLTextAreaElement>("#tell"), tellGo = $<HTMLButtonElement>(".tell-go"), said = $(".said");

let all: Decision[] = [];
let d: Decision | null = null;
let fs: Future[] = [];
let range: [number, number] = [0, 1];
/** The future the person tapped, whose story stays; and the one under the pointer. */
let kept = -1, over = -1;
/** The odds before the last thing the person did, so the change shown is what that did. */
let was: number | null = null;
let shown = 0;

const chart = new Chart($<HTMLCanvasElement>(".chart"));

// --- Working it out ---

type How = "grow" | "move" | "now";
let queued: How | null = null;
/** Works everything out again and shows it, once per frame however fast the hand is. */
function update(how: How): void {
  if (queued === null) requestAnimationFrame(() => { const h = queued!; queued = null; if (d) work(h); });
  if (queued === null || how !== "now") queued = how;
}
function work(how: How): void {
  const m = d!.model, now = d!.now;
  fs = futures(m, now);
  const fit = rangeOf(fs, now.goal);
  // While a hand drags, the scale only makes room: it settles when the hand lets go.
  range = how === "now" ? [Math.min(range[0], fit[0]), Math.max(range[1], fit[1])] : fit;
  chart.set(m, now.goal, fs, range, how);
  drawOdds();
  holdDoubts(how);
  drawStory();
  drawFlags();
}

function drawOdds(): void {
  const m = d!.model, now = d!.now, n = odds(m, now.goal, fs), mid = middle(fs), base = startOf(m);
  countTo(n);
  number.classList.toggle("likely", n >= 50);
  $(".says").textContent = `in 100 futures ${goalWords(m, now.goal)}`;
  $(".under").textContent = `Half of them end between ${show(mid.low, m.outcome)} and ${show(mid.high, m.outcome)}.`;
  if (was !== null) {
    const by = n - was, says = by === 0 ? "" : `${by > 0 ? "▲" : "▼"} ${Math.abs(by)}`;
    if (delta.textContent !== says) { delta.textContent = says; delta.title = says && `It was ${was} before that.`; delta.style.animation = "none"; void delta.offsetWidth; delta.style.animation = ""; }
  } else delta.textContent = "";
  reset.hidden = JSON.stringify({ ...now, on: now.on.length }) === JSON.stringify({ ...base, choice: now.choice, on: 0 });

  m.choices?.forEach((c, i) => {
    const b = $(".choices").children[i] as HTMLElement | undefined, o = i === now.choice ? n : odds(m, now.goal, futures(m, now, i));
    if (!b) return;
    b.setAttribute("aria-checked", String(i === now.choice));
    b.tabIndex = i === now.choice ? 0 : -1;
    b.querySelector("b")!.textContent = String(o);
    b.querySelector<HTMLElement>(".bar i")!.style.width = `${o}%`;
    b.setAttribute("aria-label", `${c.label}, ${o} in 100`);
  });
  drawSwings();
  const tab = tabs.querySelector(`[data-id="${d!.id}"] small`);
  if (tab) tab.textContent = String(n);
  announce(`${n} in 100 futures ${goalWords(m, now.goal)}.`);
}
/** What each doubt does to the odds. Working it out takes two runs a doubt, so while a hand drags it follows a moment
 *  behind the rest. */
let holds: Held | null = null, holding = 0;
function holdDoubts(how: How): void {
  if (how !== "now") {
    clearTimeout(holding); holding = 0;
    holds = held(d!.model, d!.now);
    return drawSwings();
  }
  if (holding) return;
  // A doubt at a time, between frames, so the hand never waits for it.
  const next: Held = [], of = d!, step = () => {
    holding = 0;
    if (d !== of) return;
    next.push(holdOne(of.model, of.now, next.length));
    if (next.length < of.model.doubts.length) holding = window.setTimeout(step, 24);
    else { holds = next; drawSwings(); }
  };
  holding = window.setTimeout(step, 60);
}
function drawSwings(): void {
  const { model: m, now } = d!;
  if (holds?.length !== m.doubts.length) return;
  const s = swings(m, now.goal, holds), most = mattersMost(s);
  document.querySelectorAll<HTMLElement>(".doubt").forEach((row, k) => {
    row.classList.toggle("most", k === most);
    const { low, high, moves } = s[k], x = m.doubts[k], [a, b] = now.ranges[x.id];
    row.querySelector(".swing")!.textContent = a === b ? "You're sure of this one."
      : moves === 0 ? (m.choices ? "It changes nothing for this way to go." : "It changes nothing.")
      : !sways(s[k]) ? `It moves the end by about ${show(moves, m.outcome)}, not enough to change the odds.`
      : `At ${show(a, x)}, ${low} in 100. At ${show(b, x)}, ${high}.`;
  });
}
let telling = 0;
function announce(s: string): void { clearTimeout(telling); telling = window.setTimeout(() => { $(".live").textContent = s; }, 700); }

let counting = 0;
function countTo(n: number): void {
  const from = Number(number.textContent) || 0, began = performance.now(), quick = Math.abs(n - from) < 4 || matchMedia("(prefers-reduced-motion: reduce)").matches;
  shown = n;
  cancelAnimationFrame(counting);
  const step = () => {
    const p = quick ? 1 : Math.min(1, (performance.now() - began) / 420);
    number.textContent = String(Math.round(from + (n - from) * (1 - (1 - p) ** 3)));
    if (p < 1) counting = requestAnimationFrame(step);
  };
  step();
}

function drawStory(): void {
  const j = over >= 0 ? over : kept;
  storyLine.classList.toggle("told", j >= 0);
  storyLine.textContent = j >= 0 && fs[j] ? story(d!.model, d!.now, fs[j]) : "Each line is one way it could go. Move over the lines to hear one's story, or drag the dashed goal line up and down.";
}

// --- The goal line, the lines, the flags ---

chart.onDraw = () => {
  if (!d || !chart.view) return;
  const { model: m, now } = d, v = chart.view;
  goalLine.style.top = `${clamp(chart.y(now.goal), v.top, v.bottom)}px`;
  goalLine.firstElementChild!.textContent = now.goal === m.goal.value ? m.goal.name : `Goal: ${show(now.goal, m.outcome)}`;
  goalLine.setAttribute("aria-valuemin", String(v.lo)); goalLine.setAttribute("aria-valuemax", String(v.hi));
  goalLine.setAttribute("aria-valuenow", String(now.goal)); goalLine.setAttribute("aria-valuetext", show(now.goal, m.outcome));
  placeFlags();
};

function setGoal(v: number): void {
  const m = d!.model, step = niceStep(range[1] - range[0], 120), at = snap(clamp(v, range[0], range[1]), step);
  // It catches on the decision's own goal, so that is easy to find again.
  d!.now.goal = Math.abs(at - m.goal.value) <= step * 1.2 ? m.goal.value : at;
  chart.setGoal(d!.now.goal);
  drawOdds();
  drawStory();
  keep();
}
goalLine.addEventListener("pointerdown", (e) => {
  if (!d || e.button !== 0) return;
  e.preventDefault();
  goalLine.setPointerCapture(e.pointerId); goalLine.focus({ focusVisible: false } as FocusOptions); goalLine.classList.add("drag");
  hold();
});
goalLine.addEventListener("pointermove", (e) => {
  if (goalLine.hasPointerCapture(e.pointerId)) setGoal(chart.valueAt(e.clientY - plot.getBoundingClientRect().top));
});
goalLine.addEventListener("lostpointercapture", () => { goalLine.classList.remove("drag"); });
goalLine.addEventListener("focus", hold);
goalLine.addEventListener("dblclick", () => { if (d) setGoal(d.model.goal.value); });
goalLine.addEventListener("keydown", (e) => {
  const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
  if (!by || !d) return;
  e.preventDefault();
  const step = niceStep(range[1] - range[0], 30), own = d.model.goal.value, at = d.now.goal;
  // (a step off the decision's own goal is always a real step, never caught back by it)
  setGoal(own !== at && Math.sign(own - at) === Math.sign(by) && Math.abs(own - at) < step ? own : at + by * step);
});

const chartCanvas = $<HTMLCanvasElement>(".chart");
const near = (e: PointerEvent | MouseEvent) => { const r = plot.getBoundingClientRect(); return chart.nearest(e.clientX - r.left, e.clientY - r.top); };
function lookAt(j: number): void { over = j; chart.hot = over >= 0 ? over : kept; chart.draw(); drawStory(); }
chartCanvas.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" && !e.buttons) { const j = near(e); if (j !== over) lookAt(j); } });
chartCanvas.addEventListener("pointerleave", () => lookAt(-1));
chartCanvas.addEventListener("click", (e) => { const j = near(e); kept = j === kept ? -1 : j; lookAt((e as PointerEvent).pointerType === "mouse" ? j : -1); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && kept >= 0) { kept = -1; lookAt(-1); } });

/** A flag per surprise thrown in, at the step it hits: dragging it makes it hit sooner or later. */
function drawFlags(): void {
  const on = d!.now.on, m = d!.model;
  if (flags.childElementCount === on.length && [...flags.children].every((f, k) => (f as HTMLElement).dataset.i === String(on[k].i))) return placeFlags();
  flags.replaceChildren(...on.map((o) => {
    const s = m.surprises[o.i], flag = el("div", "flag"), body = el("span"), pull = el("div", "pull", s.label), off = el("button", "off", "×");
    flag.dataset.i = String(o.i);
    pull.tabIndex = 0;
    pull.setAttribute("role", "slider"); pull.setAttribute("aria-label", `When: ${s.label}`);
    off.setAttribute("aria-label", `Take away: ${s.label}`);
    off.addEventListener("click", () => toss(o.i));
    let grab = 0;
    const moveTo = (step: number) => {
      const mine = d!.now.on.find((x) => x.i === o.i)!, first = firstOf(o.i), shift = clamp(Math.round(step), 1, m.time.steps) - first;
      if (shift === mine.shift) return;
      mine.shift = shift;
      update("now"); keep();
    };
    pull.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      pull.setPointerCapture(e.pointerId); pull.focus({ focusVisible: false } as FocusOptions); flag.classList.add("drag");
      grab = e.clientX - plot.getBoundingClientRect().left - chart.x(whenOf(o.i));
      hold();
    });
    pull.addEventListener("pointermove", (e) => { if (pull.hasPointerCapture(e.pointerId)) moveTo(chart.stepAt(e.clientX - plot.getBoundingClientRect().left - grab)); });
    pull.addEventListener("lostpointercapture", () => { flag.classList.remove("drag"); update("move"); });
    pull.addEventListener("focus", hold);
    pull.addEventListener("keydown", (e) => {
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (by) { e.preventDefault(); moveTo(whenOf(o.i) + by); }
      if (e.key === "Backspace" || e.key === "Delete") toss(o.i);
    });
    body.append(pull, off);
    flag.append(body);
    return flag;
  }));
  placeFlags();
}
const firstOf = (i: number) => Math.min(...d!.model.surprises[i].effects.map((e) => e.from));
const whenOf = (i: number) => clamp(firstOf(i) + (d!.now.on.find((o) => o.i === i)?.shift ?? 0), 1, d!.model.time.steps);
function placeFlags(): void {
  const v = chart.view;
  if (!v || !d) return;
  // Each flag takes the first row where its label meets no other.
  const rows: [number, number][][] = [];
  for (const f of flags.children as Iterable<HTMLElement> & HTMLCollection) {
    const i = Number((f as HTMLElement).dataset.i), when = whenOf(i), x = chart.x(when), label = f.firstElementChild as HTMLElement, w = label.offsetWidth, left = x + w > v.w && x - w > 0;
    const from = left ? x - w : x, to = left ? x : x + w;
    let row = rows.findIndex((r) => r.every(([a, b]) => to + 6 < a || from - 6 > b));
    if (row < 0) row = rows.push([]) - 1;
    rows[row].push([from, to]);
    (f as HTMLElement).style.left = `${x - 1}px`;
    (f as HTMLElement).style.top = `${row * 36}px`;
    f.classList.toggle("left", left);
    const pull = f.querySelector(".pull")!, m = d.model;
    pull.setAttribute("aria-valuemin", "1"); pull.setAttribute("aria-valuemax", String(m.time.steps)); pull.setAttribute("aria-valuenow", String(when));
    pull.setAttribute("aria-valuetext", `${m.time.unit} ${when}`);
    (pull as HTMLElement).title = `${m.time.unit[0].toUpperCase()}${m.time.unit.slice(1)} ${when}. Drag to change when it happens.`;
  }
  // The labels sit above the lines, clear of the goal line at its highest.
  const room = rows.length ? rows.length * 36 + 12 : 0;
  if (room !== chart.headroom) { chart.headroom = room; chart.draw(); }
}

// --- Doubts and surprises ---

/** Called before anything the person does that may move the odds. */
function hold(): void { was = shown; }

function drawDoubts(): void {
  $(".doubts").replaceChildren(...d!.model.doubts.map((x) => {
    const row = el("div", "doubt"), value = el("button", "value"), dual = el("div", "dual"), fill = el("i"), mid = el("div", "mid");
    const inputs = [0, 1].map((k) => {
      const i = el("input");
      i.type = "range"; i.min = String(x.min); i.max = String(x.max); i.step = "any";
      i.setAttribute("aria-label", `${x.label}, ${k ? "at most" : "at least"}`);
      return i;
    });
    const step = stepOf(x), r = () => d!.now.ranges[x.id], at = (v: number) => ((v - x.min) / (x.max - x.min)) * 100;
    const paint = () => {
      const [a, b] = r();
      value.textContent = a === b ? show(a, x) : `${show(a, x)} to ${show(b, x)}`;
      // The thumb is 24 px wide and stays inside the track, so its middle runs from 12 px to 12 px short of the end.
      const px = (v: number) => `calc(12px + ${at(v) / 100} * (100% - 24px))`;
      fill.style.left = mid.style.left = px(a);
      fill.style.right = mid.style.right = `calc(100% - (12px + ${at(b) / 100} * (100% - 24px)))`;
      inputs.forEach((i, k) => { if (Number(i.value) !== r()[k]) i.value = String(r()[k]); i.setAttribute("aria-valuetext", show(r()[k], x)); });
      // Both at the top end: the lower one has to stay within reach.
      inputs[0].style.zIndex = at(a) > 60 ? "3" : "2"; inputs[1].style.zIndex = "2"; mid.style.zIndex = "1";
    };
    const set = (a: number, b: number) => { d!.now.ranges = { ...d!.now.ranges, [x.id]: [a, b] }; paint(); update("now"); keep(); };
    inputs.forEach((i, k) => {
      i.addEventListener("pointerdown", hold);
      i.addEventListener("input", () => {
        const v = clamp(snap(Number(i.value), step), x.min, x.max), [a, b] = r();
        if (k) set(a, Math.max(a, v)); else set(Math.min(b, v), b);
        i.value = String(r()[k]);
      });
      i.addEventListener("change", () => update("move"));
      i.addEventListener("focus", hold);
      i.addEventListener("keydown", (e) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
        if (!by) return;
        e.preventDefault();
        const [a, b] = r(), v = clamp(snap(r()[k] + by * step, step), x.min, x.max);
        if (k) set(a, Math.max(a, v)); else set(Math.min(b, v), b);
      });
    });
    // The bar between the two ends moves both.
    let grab: { x: number; a: number; b: number } | null = null;
    mid.addEventListener("pointerdown", (e) => { if (e.button === 0) { e.preventDefault(); mid.setPointerCapture(e.pointerId); grab = { x: e.clientX, a: r()[0], b: r()[1] }; hold(); } });
    mid.addEventListener("pointermove", (e) => {
      if (!grab) return;
      const by = clamp(((e.clientX - grab.x) / (dual.clientWidth - 24)) * (x.max - x.min), x.min - grab.a, x.max - grab.b), a = snap(grab.a + by, step);
      set(clamp(a, x.min, x.max), clamp(snap(a + grab.b - grab.a, step), x.min, x.max));
    });
    mid.addEventListener("lostpointercapture", () => { grab = null; update("move"); });
    value.title = "Type the numbers you know";
    value.addEventListener("click", () => typeIn(x, value));
    dual.append(fill, mid, ...inputs);
    const name = el("span", "name", x.label);
    if (x.why) row.title = x.why;
    row.append(name, value, dual, el("small", "swing"));
    paint();
    return row;
  }));
}

/** The range as two numbers to type, for the person who knows. */
function typeIn(x: Doubt, value: HTMLElement): void {
  const box = el("span", "typed"), [a, b] = d!.now.ranges[x.id], of = d!;
  const fields = [a, b].map((v, k) => { const i = el("input"); i.inputMode = "decimal"; i.value = String(v); i.setAttribute("aria-label", `${x.label}, ${k ? "at most" : "at least"}`); return i; });
  box.append(fields[0], "to", fields[1]);
  value.replaceWith(box);
  fields[0].select();
  let over = false;
  const done = (use: boolean) => {
    if (over || d !== of) return;
    over = true;
    const [lo, hi] = fields.map((f) => numberIn(f.value));
    hold();
    if (use && lo !== null && hi !== null) { store.setRange(d, x.id, x.whole ? Math.round(lo) : lo, x.whole ? Math.round(hi) : hi); keep(); }
    drawDoubts();
    update("move");
  };
  box.addEventListener("keydown", (e) => { if (e.key === "Enter") done(true); if (e.key === "Escape") { e.stopPropagation(); done(false); } });
  box.addEventListener("focusout", (e) => { if (!box.contains(e.relatedTarget as Node | null)) done(true); });
}

function drawSurprises(): void {
  const m = d!.model;
  $(".surprises").replaceChildren(...m.surprises.map((s, i) => {
    const b = el("button", "chip", s.label);
    b.setAttribute("aria-pressed", String(d!.now.on.some((o) => o.i === i)));
    b.addEventListener("click", () => toss(i));
    return b;
  }));
  ($(".surprises").previousElementSibling as HTMLElement).hidden = m.surprises.length === 0;
}
/** Throws a surprise in, or takes it away. */
function toss(i: number): void {
  hold();
  const on = d!.now.on;
  d!.now.on = on.some((o) => o.i === i) ? on.filter((o) => o.i !== i) : [...on, { i, shift: 0 }];
  drawSurprises(); update("move"); keep();
}

function drawChoices(): void {
  const box = $(".choices"), cs = d!.model.choices;
  box.hidden = !cs;
  box.replaceChildren(...(cs ?? []).map((c, i) => {
    const b = el("button", "choice"), bar = el("span", "bar");
    b.setAttribute("role", "radio");
    b.title = c.set.map((s) => `${s.label}: ${show(s.value, s)}`).join("\n");
    bar.append(el("i"));
    b.append(el("span", "", c.label), bar, el("b"));
    const pick = (k: number) => { hold(); d!.now.choice = k; drawSettings(); update("move"); keep(); (box.children[k] as HTMLElement).focus(); };
    b.addEventListener("click", () => pick(i));
    b.addEventListener("keydown", (e) => {
      const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (by) { e.preventDefault(); pick((i + by + cs!.length) % cs!.length); }
    });
    return b;
  }));
}

/** What the chosen way to go takes for granted, each number open to typing. */
function drawSettings(): void {
  const box = $(".settings"), of = d!, choice = of.model.choices?.[of.now.choice];
  box.hidden = !choice;
  box.replaceChildren(...(choice?.set ?? []).map((s, k) => {
    const item = el("span", "setting"), b = el("button", "value", show(s.value, s));
    b.title = "Type another number"; b.setAttribute("aria-label", `${s.label}: ${show(s.value, s)}. Change it`);
    b.addEventListener("click", () => {
      const i = el("input");
      i.inputMode = "decimal"; i.value = String(s.value); i.setAttribute("aria-label", s.label);
      b.replaceWith(i); i.select();
      let over = false;
      const done = (use: boolean) => {
        if (over || d !== of) return;
        over = true;
        const v = numberIn(i.value);
        if (use && v !== null && v !== s.value) {
          hold();
          of.model = { ...of.model, choices: of.model.choices!.map((c) => (c === choice ? { ...c, set: c.set.map((x, j) => (j === k ? { ...x, value: v } : x)) } : c)) };
          update("move"); keep();
        }
        drawSettings();
      };
      i.addEventListener("keydown", (e) => { if (e.key === "Enter") done(true); if (e.key === "Escape") { e.stopPropagation(); done(false); } });
      i.addEventListener("blur", () => done(true));
    });
    item.append(`${s.label} `, b);
    return item;
  }));
}
/** A typed number, whatever money signs and spaces came with it; null when it is none. */
function numberIn(s: string): number | null {
  const n = s.replace(/[\s,$€£%]/g, "").replace("−", "-");
  return n !== "" && Number.isFinite(Number(n)) && Math.abs(Number(n)) <= 1e15 ? Number(n) : null;
}

function drawSums(): void {
  const m = d!.model, body = $(".sums-body"), names = new Map<string, string>([["outcome", `${m.outcome.label} (the ${m.time.unit} before)`], ["t", `${m.time.unit} number`], ["steps", `number of ${m.time.unit}s`], ["luck", "luck"]]);
  for (const x of [...m.doubts, ...(m.choices?.[0].set ?? []), ...(m.parts ?? [])]) names.set(x.id, x.label);
  const say = (s: string) => readable(s, (n) => names.get(n) ?? n);
  const terms = el("dl");
  const add = (a: string, b: string) => terms.append(el("dt", "", a), el("dd", "", b));
  for (const p of m.parts ?? []) if (say(p.formula) !== p.label) add(p.label, say(p.formula));
  add(m.outcome.label, `${say(m.outcome.formula)}. It starts at ${say(m.outcome.start)}.`);
  for (const x of m.doubts) if (x.why) add(x.label, x.why);
  for (const s of m.surprises) add(s.label, s.effects.map((e) => {
    const what = names.get(e.on) && e.on !== "outcome" ? names.get(e.on)! : m.outcome.label, [from, to] = span(m, e, d!.now.on.find((o) => o.i === m.surprises.indexOf(s))?.shift ?? 0);
    return `${what} ${[e.times !== undefined ? `× ${e.times}` : "", e.plus !== undefined ? `${e.plus < 0 ? "−" : "+"} ${Math.abs(e.plus).toLocaleString("en-US")}` : ""].filter(Boolean).join(" ")}, ${from === to ? `in ${m.time.unit} ${from}` : to === m.time.steps ? `from ${m.time.unit} ${from} on` : `${m.time.unit}s ${from} to ${to}`}`;
  }).join("; "));
  body.replaceChildren(
    el("p", "soft", `400 futures of ${length(m)}. In each, every doubt lands somewhere in its range, more often near the middle, and stays there. Luck then nudges each ${m.time.unit}. The odds are only as good as the guesses: this is a way to think, not a forecast.${d!.example ? " This example's numbers are made up." : ""}`),
    terms, ...(m.notes ?? []).map((n) => el("p", "soft", n)),
  );
}
$(".sums").addEventListener("toggle", () => { if (d && $<HTMLDetailsElement>(".sums").open) { drawSums(); $(".sums").scrollIntoView({ block: "end" }); } });

reset.addEventListener("click", () => {
  if (!d) return;
  hold();
  d.now = { ...startOf(d.model), choice: d.now.choice };
  drawDoubts(); drawSurprises(); update("move"); keep();
});
$(".copy").addEventListener("click", () => {
  if (!d) return;
  const box = $<HTMLTextAreaElement>(".copy-box");
  box.value = store.asText(d); box.select();
  const ok = document.execCommand("copy");
  flash($(".copy"), ok ? "Copied" : "Couldn't copy", "Copy");
});
const removeButton = $(".delete");
let sure = 0;
removeButton.addEventListener("click", async () => {
  if (!d) return;
  if (!sure) { removeButton.textContent = "Delete it?"; sure = window.setTimeout(() => { sure = 0; removeButton.textContent = "Delete"; }, 3000); return; }
  clearTimeout(sure); sure = 0; removeButton.textContent = "Delete";
  const gone = d.id;
  clearTimeout(saving); saving = 0; d = null;
  await store.remove(gone, ME);
  await refresh();
  if (all[0]) open(all[0].id); else compose();
});
function flash(b: HTMLElement, s: string, back: string): void { b.textContent = s; setTimeout(() => { b.textContent = back; }, 1600); }

// --- The shelf ---

function drawTabs(): void {
  tabs.replaceChildren(...all.map((x) => {
    const b = el("button", `tab${fresh.has(x.id) ? " fresh" : ""}`, x.model.title);
    b.dataset.id = x.id;
    b.title = x.example ? `${x.model.question} An example, with made-up numbers.` : x.model.question;
    if (x.id === d?.id && !lab.hidden) b.setAttribute("aria-current", "true");
    b.append(el("small", "", String(odds(x.model, x.now.goal, futures(x.model, x.now)))));
    b.addEventListener("click", () => open(x.id));
    return b;
  }));
}
/** Decisions that arrived while the person looked at another. */
const fresh = new Set<string>();

function open(id: string): void {
  const next = all.find((x) => x.id === id);
  if (!next) return;
  flush();
  d = next;
  fresh.delete(id);
  holds = null; kept = over = chart.hot = -1; was = null; number.textContent = "0";
  askView.hidden = true; lab.hidden = false; dream.stop();
  void store.setLast(id, ME).catch(() => undefined);
  drawAll("grow");
  drawTabs();
  tabs.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function drawAll(how: How): void {
  const m = d!.model;
  $(".question").textContent = m.question;
  chartCanvas.setAttribute("aria-label", `${m.outcome.label} in 400 possible futures over ${length(m)}`);
  tell.placeholder = "What did it get wrong or miss?";
  drawChoices(); drawSettings(); drawDoubts(); drawSurprises(); drawTalk();
  if ($<HTMLDetailsElement>(".sums").open) drawSums();
  flags.replaceChildren();
  update(how);
}

let saving = 0;
/** Saves soon after the last change. */
function keep(): void {
  clearTimeout(saving);
  const of = d!;
  saving = window.setTimeout(() => { saving = 0; void write(of); }, 350);
  if ($<HTMLDetailsElement>(".sums").open) drawSums();
}
async function write(x: Decision): Promise<void> { try { await store.save(x, ME); } catch (e) { note(message(e)); } }
function flush(): void { if (saving && d) { clearTimeout(saving); saving = 0; void write(d); } }
addEventListener("pagehide", flush);

async function refresh(): Promise<void> {
  all = await store.readAll();
  // The one on show stays the one on show, with what the hand did to it.
  if (d) { const i = all.findIndex((x) => x.id === d!.id); if (i >= 0) all[i] = d; }
  drawTabs();
}
/** Another frame, or an agent's tool, changed a decision. */
async function changed(id: string, from: string): Promise<void> {
  if (from === ME) return;
  const isNew = !all.some((x) => x.id === id), theirs = await store.read(id);
  if (d?.id === id && theirs && !saving && !talking.has(id)) {
    const same = JSON.stringify([theirs.model, theirs.now]) === JSON.stringify([d.model, d.now]);
    Object.assign(d, theirs);
    if (!same) { hold(); drawAll("move"); }
  }
  if (isNew && theirs && from.startsWith("tools-")) fresh.add(id);
  await refresh();
}
store.onChanged((id, from) => void changed(id, from));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !window.lobby.events) void refresh(); });

// --- Telling the agent about this decision ---

const PUT_BACK = "Put back as it was.";
/** The questions under way, by decision. */
const talking = new Map<string, { asked: Asked; words: string }>();
const notes = new Map<string, { text: string; allow: boolean; words: string }>();
const off = (reason: string) => /switched off/.test(reason);

function note(text: string): void { if (d) { notes.set(d.id, { text, allow: false, words: "" }); drawTalk(); } }
function drawTalk(): void {
  const busy = talking.get(d!.id), bad = notes.get(d!.id), last = d!.talk[d!.talk.length - 1], lines = last?.text === PUT_BACK ? [last] : d!.talk.slice(-2);
  let undoable = false;
  const out: HTMLElement[] = (busy ? [] : lines).map((l) => el("p", l.who, l.text));
  if (busy) {
    out.push(el("p", "you", busy.words), el("p", "soft thinking", "Your agent is on it"));
    const stop = el("button", "link", "Stop"), row = el("div");
    stop.addEventListener("click", () => busy.asked.cancel());
    row.append(stop); out.push(row);
  } else if (bad) {
    out.push(el("p", "bad", bad.text));
    if (bad.allow) out.push(allowButton(() => { notes.delete(d!.id); say(bad.words); }));
  } else if (d!.before && lines.length) {
    undoable = true;
  }
  $(".undo").hidden = !undoable;
  said.replaceChildren(...out);
  // A long answer is read from its start.
  said.scrollTop = busy || bad ? said.scrollHeight : (said.querySelector<HTMLElement>(".agent")?.offsetTop ?? 0);
  tellGo.disabled = !!busy;
}
$(".undo").addEventListener("click", () => {
  if (!d?.before) return;
  hold();
  const { model, now } = d.before, ranges = { ...now.ranges };
  // The ranges the person set since the agent's change stay as they set them.
  for (const x of d.model.doubts) { const r = d.now.ranges[x.id]; if (ranges[x.id] && (r[0] !== x.low || r[1] !== x.high)) ranges[x.id] = r; }
  Object.assign(d, { model, now: { ...now, ranges } });
  delete d.before;
  d.talk.push({ who: "agent", text: PUT_BACK, at: Date.now() });
  drawAll("move"); keep();
});
function allowButton(then: () => void): HTMLButtonElement {
  const b = el("button", "btn", "Allow");
  b.addEventListener("click", async () => { if (await window.lobby.permissions.request(["agent-read"])) then(); });
  return b;
}

function say(text: string): void {
  const of = d!, asked = askAbout(of, text, () => undefined);
  notes.delete(of.id);
  talking.set(of.id, { asked, words: text });
  drawTalk();
  void asked.done.then(async (a) => {
    talking.delete(of.id);
    if (!a.ok) {
      if (!a.cancelled) notes.set(of.id, { text: a.reason, allow: off(a.reason), words: text });
      if (d === of) { if (!tell.value) tell.value = text; drawTalk(); }
      return;
    }
    if (d === of) hold();
    const before = { model: of.model, now: structuredClone(of.now) };
    try {
      if (a.model) {
        // What the person had set stays set: the same way to go, and the same surprises, wherever they are now.
        const label = of.model.choices?.[of.now.choice]?.label, on = of.now.on.map((o) => ({ label: of.model.surprises[o.i].label, shift: o.shift }));
        of.model = a.model;
        // A way to go the agent just added is the one to look at.
        const added = !before.model.choices ? 0 : a.model.choices?.findIndex((c) => !before.model.choices?.some((x) => x.label === c.label)) ?? -1;
        of.now = { ...startOf(a.model), choice: added >= 0 ? added : Math.max(0, a.model.choices?.findIndex((c) => c.label === label) ?? 0), on: on.map((o) => ({ i: a.model!.surprises.findIndex((s) => s.label === o.label), shift: o.shift })).filter((o) => o.i >= 0) };
      } else if (a.surprise) store.putSurprise(of, readSurprise(a.surprise, of.model));
      if (a.model || a.surprise) of.before = before;
    } catch (e) { notes.set(of.id, { text: message(e), allow: false, words: text }); }
    of.talk.push({ who: "you", text, at: Date.now() }, { who: "agent", text: a.say || "Done.", at: Date.now() });
    if (d === of && !lab.hidden) { drawAll("move"); await write(of); }
    else { await write(of); fresh.add(of.id); }
    drawTabs();
  });
}
function sendTell(): void {
  const text = tell.value.trim();
  if (!text || !d || talking.has(d.id)) return;
  tell.value = "";
  say(text);
}
tellGo.addEventListener("click", sendTell);
tell.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendTell(); } });

// --- A new decision ---

const STARTERS: [string, string][] = [
  ["Rent or buy", "Should I buy a flat or keep renting? I pay  a month in rent, and I have  saved."],
  ["Leave my job", "Should I leave my job to work for myself? I earn  a month now, and I have  saved."],
  ["Launch on time", "Can we launch by the date we promised? We have  weeks left and about  things still to finish."],
  ["Raise the money", "Can our club raise  by summer? We have  members and usually hold a few events a year."],
];
$(".starters").replaceChildren(...STARTERS.map(([label, text]) => {
  const b = el("button", "chip", label);
  b.addEventListener("click", () => { words.value = text; words.focus(); const at = text.indexOf("  ") + 1; words.setSelectionRange(at, at); });
  return b;
}));

let making: { asked: Asked; began: number } | null = null;
const trouble = $(".trouble"), found = $(".found"), allow = $(".allow");
function compose(): void {
  flush();
  lab.hidden = true; askView.hidden = false;
  $(".telling").hidden = making !== null; $(".working").hidden = making === null;
  dream.start();
  drawTabs();
  if (!making) words.focus();
}
$(".new").addEventListener("click", compose);

function make(): void {
  const text = words.value.trim();
  if (making) return;
  if (!text) { words.focus(); return; }
  trouble.classList.remove("on");
  found.replaceChildren();
  $(".working-words").textContent = `“${text}”`;
  const asked = askForModel(text, (soFar) => {
    const names = namedSoFar(soFar);
    for (const n of names.slice(found.childElementCount, 14)) found.append(el("li", "", n));
  });
  const mine = making = { asked, began: Date.now() };
  const clock = setInterval(() => { $(".working-time").textContent = `${Math.round((Date.now() - mine.began) / 1000)} s. You can look at another decision meanwhile.`; }, 1000);
  $(".working-time").textContent = "This usually takes about a minute.";
  compose();
  void asked.done.then(async (a) => {
    clearInterval(clock);
    making = null;
    const looking = !askView.hidden;
    try {
      if (!a.ok) throw new Error(a.reason);
      const made = await store.add(a.model!, ME);
      words.value = "";
      if (!looking) fresh.add(made.id);
      await refresh();
      if (looking) open(made.id);
    } catch (e) {
      const stopped = !a.ok && a.cancelled;
      trouble.classList.toggle("on", !stopped);
      trouble.firstElementChild!.textContent = message(e);
      allow.hidden = !off(message(e));
      if (looking) compose();
    }
  });
}
$(".go").addEventListener("click", make);
$(".stop").addEventListener("click", () => making?.asked.cancel());
words.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); make(); } });
allow.addEventListener("click", async () => { if (await window.lobby.permissions.request(["agent-read"])) { trouble.classList.remove("on"); make(); } });
$(".share-go").addEventListener("click", async () => {
  const yes = await window.lobby.permissions.request(["outside-tools"]);
  if (yes) $(".share").textContent = "Shared. In a new agent session, say: put this decision in What-if lab.";
});

/** Faint lines wandering off behind the question, as futures do. */
const dream = (() => {
  const c = $<HTMLCanvasElement>(".dream");
  let frame = 0, on = false, began = 0;
  const L = 46, S = 90, walks = Array.from({ length: L }, () => { let y = 0, v = (Math.random() - 0.5) * 0.012; return Array.from({ length: S }, () => { v += (Math.random() - 0.5) * 0.0035; y += v; return y; }); });
  const draw = () => {
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1, g = c.getContext("2d")!, css = getComputedStyle(c), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    g.lineWidth = 1.4; g.globalAlpha = making ? 0.5 : 0.28;
    const s = (performance.now() - began) / 1000, grown = still ? 1 : Math.min(1, s / 3);
    walks.forEach((p, j) => {
      g.strokeStyle = css.getPropertyValue(p[S - 1] < 0 ? "--up" : "--down");
      g.beginPath();
      for (let k = 0; k < S * grown; k++) g.lineTo((k / (S - 1)) * w, h / 2 + (p[k] * h * 0.55 + (still ? 0 : Math.sin(s * (making ? 1.6 : 0.5) + j) * 9 * (k / S))));
      g.stroke();
    });
    if (on && !still) frame = requestAnimationFrame(draw);
  };
  return {
    start() { if (on) return; on = true; began = performance.now(); frame = requestAnimationFrame(draw); },
    stop() { on = false; cancelAnimationFrame(frame); },
  };
})();

// --- Opening ---

void (async () => {
  try {
    all = await store.readAll();
    const last = await store.lastOpened();
    if (all.length) open(all.some((x) => x.id === last) ? last! : all.find((x) => !x.example)?.id ?? all[0].id); else compose();
  } catch (e) {
    compose();
    trouble.classList.add("on");
    trouble.firstElementChild!.textContent = message(e);
  }
})();
