// The page: a character who reacts to what the person says, and every try as a path they can go back along.
import { Face, NOBODY, randomLook, svg, tone } from "./face";
import { castScene, letGo, reviewScene, sayLine, stop, type Failure, type Partial } from "./actor";
import {
  MAX_SCENES, addMoment, childWith, clearSamples, here, moment, moodWords, newId, pathTo, quotes, readScenes, removeScene, saveScene, serveTools, tries,
  type Moment, type Option, type Scene, type Toughness,
} from "./scenes";

// The tools come first, so they are registered before anything waits (as `lobby check --tools` needs).
serveTools((s) => {
  scenes = [s, ...scenes.filter((x) => x.id !== s.id)];
  if (scene || busy || setup.open) drawScenes();
  else void open(s);
});

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

/** scene: the one on show, which there is from the first conversation on. */
let scenes: Scene[] = [], scene: Scene;
/** What the agent is doing: answering a line, casting a character, or writing a review. */
let busy: "" | "answer" | "cast" | "review" = "";
/** Counts what the person started, so an answer to something they left is dropped. */
let turn = 0;
let mindOpen = false, reviewOpen = false, voiceOn = false;

const face = new Face();
$("face").append(face.el);
face.onMood = (m) => document.documentElement.style.setProperty("--room", tone(m));

/* ---------- drawing ---------- */
function drawScenes(): void {
  $("scenes").replaceChildren(...scenes.map((s) => {
    const b = h("button", { type: "button", className: "chip", textContent: s.title, onclick: () => void open(s) });
    if (s === scene && busy !== "cast") b.setAttribute("aria-current", "true");
    return b;
  }));
  $("scenes").querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
const meter = (mood: number) => {
  $("moodText").textContent = moodWords(scene, mood);
  $("moodBar").style.setProperty("--m", `${(mood + 1) * 50}%`);
};
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) || /^[A-Z] /.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);

/** With no conversation yet: what this is, and the way to the first one. */
function drawEmpty(): void {
  face.look(NOBODY, "Someone to practise with");
  face.feel("calm", 0.2);
  for (const id of ["talk", "review", "casting", "treeBox", "mind", "thought"]) $(id).hidden = true;
  $("empty").hidden = false;
  drawScenes();
}
function draw(): void {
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
function drawOptions(m: Moment): void {
  const quiet = (textContent: string, onclick: () => void) => h("button", { type: "button", className: "quiet", textContent, onclick });
  const lines = m.options.map((o) => {
    const been = childWith(scene, m.id, o.line);
    const label = h("small", { textContent: o.label });
    if (been) label.append(h("span", { className: "been", textContent: `${o.label ? ", " : ""}already tried` }));
    return h("button", { type: "button", onclick: () => void say(o) }, label, " ", o.line);
  });
  $("opts").replaceChildren(...lines, ...(!lines.length && m.parent >= 0 ? [quiet("Go back one step", () => goTo(m.parent)), quiet("Start over and keep this try", () => goTo(0))] : []));
}

function drawTree(): void {
  const kids = (id: number) => scene.moments.filter((m) => m.parent === id), row: Record<number, number> = {}, depth: Record<number, number> = {};
  let rows = 0, deep = 1;
  // (a loop, not recursion, over a tree that can be 150 deep: children always come after their parent in the list)
  const walk: [number, number][] = [[scene.moments[0]!.id, 0]], order: number[] = [];
  while (walk.length) {
    const [id, d] = walk.pop()!, k = kids(id);
    depth[id] = d;
    deep = Math.max(deep, d);
    order.push(id);
    if (!k.length) row[id] = rows++;
    for (const c of [...k].reverse()) walk.push([c.id, d + 1]);
  }
  for (const id of order.reverse()) {
    const k = kids(id);
    if (k.length) row[id] = Math.floor((row[k[0]!.id]! + row[k.at(-1)!.id]!) / 2); // (a whole row, so none is cut in half when the box scrolls)
  }
  const box = $("tree"), gap = Math.max(168, Math.min(250, (box.clientWidth - 200) / Math.max(deep, 3))), H = 34;
  const X = (id: number) => 16 + depth[id]! * gap, Y = (id: number) => 19 + row[id]! * H, on = new Set(pathTo(scene, scene.at).map((m) => m.id));
  const lines: SVGElement[] = [], dots: SVGElement[] = [];
  for (const m of scene.moments) {
    const x = X(m.id), y = Y(m.id), lit = on.has(m.id);
    if (m.parent >= 0) {
      const px = X(m.parent), py = Y(m.parent), mid = x - 34;
      lines.push(svg("path", { d: `M${px + 11} ${py}H${mid - 12}C${mid} ${py} ${mid} ${y} ${mid + 12} ${y}H${x - 11}`, fill: "none", stroke: lit ? "#fff" : "#57535f", "stroke-width": lit ? 3 : 2 }));
    }
    const name = m.parent < 0 ? "Start" : m.label || m.line, max = Math.floor((gap - 74) / 7.2);
    const g = svg("g", { role: "button", tabindex: 0, "aria-label": `Go back to ${m.parent < 0 ? "the start" : `“${m.line}”`}. ${moodWords(scene, m.mood)}.`, class: `${lit ? "on" : ""} ${m.id === scene.at ? "here" : ""}` },
      svg("rect", { x: x - 14, y: y - 16, width: gap - 42, height: 32, fill: "transparent" }),
      svg("circle", { cx: x, cy: y, r: 10.5, fill: tone(m.mood) }), svg("circle", { class: "ring", cx: x, cy: y, r: 14 }),
      svg("circle", { cx: x - 3.6, cy: y - 2, r: 1.5, fill: "#14131a" }), svg("circle", { cx: x + 3.6, cy: y - 2, r: 1.5, fill: "#14131a" }),
      svg("path", { d: `M${x - 4.5} ${y + 4 - m.mood * 1.5}Q${x} ${y + 4 + m.mood * 5} ${x + 4.5} ${y + 4 - m.mood * 1.5}`, fill: "none", stroke: "#14131a", "stroke-width": 1.8, "stroke-linecap": "round" }));
    // (the label sits on a patch of the background, so the line to the next moment starts after it)
    const t = svg("text", { x: x + 19, y: y + 5 }), title = svg("title");
    t.textContent = name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name;
    title.textContent = m.line || m.reply;
    g.prepend(svg("rect", { x: x + 8, y: y - 9, height: 18, fill: "#14131a", width: Math.min(gap - 44, t.textContent.length * 7.9 + 17) }));
    g.append(t, title);
    const go = () => goTo(m.id);
    g.addEventListener("click", go);
    g.addEventListener("keydown", (e) => {
      if ((e as KeyboardEvent).key !== "Enter" && (e as KeyboardEvent).key !== " ") return;
      e.preventDefault();
      go();
      ($("tree").querySelector(".here") as SVGElement | null)?.focus();
    });
    dots.push(g);
  }
  box.replaceChildren(svg("svg", { width: Math.max(16 + (deep + 1) * gap, 200), height: Math.max(1, rows) * H + 6 }, ...lines, ...dots));
  const n = tries(scene).length, x = X(scene.at), y = Y(scene.at);
  if (x + gap > box.scrollLeft + box.clientWidth || x < box.scrollLeft + 30) box.scrollLeft = x - box.clientWidth + gap + 20;
  // The whole path in view when it can be, else the moment the person is at.
  const ys = [...on].map(Y), top = Math.min(...ys), low = Math.max(...ys), whole = low - top + H <= box.clientHeight;
  const [a, b] = whole ? [top, low] : [y, y];
  if (b + 20 > box.scrollTop + box.clientHeight || a - 19 < box.scrollTop) box.scrollTop = whole ? a - 19 : Math.round((y - box.clientHeight / 2) / H) * H;
  $("treeText").textContent = n ? `${n} so far. Tap any moment to go back there and say something else.${box.scrollHeight > box.clientHeight + 4 ? " Scroll for more." : ""}` : "Each line you say lands here, so you can always go back.";
  const score = $<HTMLButtonElement>("score");
  score.disabled = !n || busy === "answer";
  score.textContent = busy === "review" ? "Stop the review" : reviewOpen ? "Back to the conversation" : scene.review ? "See the review" : "How did I do?";
}

function drawReview(): void {
  const r = scene.review;
  const box = $("review");
  if (busy === "review" || !r) {
    box.replaceChildren(h("h1", { textContent: `Going over what you and ${scene.name} said` }), h("div", { className: "dots" }, h("i"), h("i"), h("i")));
    return;
  }
  const list = (title: string, items: string[], className = "") => (items.length ? [h("div", {}, h("h2", { textContent: title }), h("ul", { className }, ...items.map((textContent) => h("li", { textContent }))))] : []);
  const t = r.turn && scene.moments.find((m) => m.id === r.turn!.at), copied = h("span", { role: "status" });
  box.replaceChildren(
    h("h1", { textContent: r.headline }),
    ...list("What worked", r.worked),
    ...(t ? [h("div", { className: "turn" },
      h("h2", { textContent: `The moment that mattered: “${t.line}”` }), h("p", { textContent: r.turn!.why }),
      h("p", { className: "better", textContent: `Try: “${r.turn!.better}”` }),
      h("button", { type: "button", className: "chip", textContent: "Go back and say it", onclick: () => { goTo(t.parent); $<HTMLInputElement>("line").value = r.turn!.better; $("line").focus(); } }))] : []),
    ...list("Take these with you", r.say, "lines"),
    ...(r.secret ? [h("div", {}, h("h2", { textContent: `What ${scene.name} wasn't saying` }), h("p", { textContent: r.secret }))] : []),
    h("div", { className: "row" },
      h("button", { type: "button", className: "chip dark", textContent: "Copy for the real conversation", onclick: () => { copied.textContent = copy(notes()) ? "Copied" : "Lobby could not copy it."; } }),
      h("button", { type: "button", className: "chip", textContent: "Review again", onclick: () => void review() }), copied),
  );
}
function notes(): string {
  const r = scene.review!;
  return [scene.title, ...(scene.goal ? [`Goal: ${scene.goal}`] : []), "", "Say:", ...r.say.map((l) => `- ${l}`), ...(r.turn ? ["", "Watch out:", `- ${r.turn.why}`] : []), ...(r.worked.length ? ["", "Keep doing:", ...r.worked.map((l) => `- ${l}`)] : [])].join("\n");
}
function copy(words: string): boolean {
  const box = $<HTMLTextAreaElement>("clip"), back = document.activeElement as HTMLElement | null;
  box.value = words;
  box.select();
  const done = document.execCommand("copy");
  back?.focus();
  return done;
}

/** Takes the conversation a size down, twice at most, until it fits. */
function fit(): void {
  const t = $("talk");
  t.classList.remove("tight", "tighter");
  for (const c of ["tight", "tighter"]) if (t.scrollHeight > t.clientHeight + 1) t.classList.add(c);
}
/** Fades the last line shown while there is more below it. */
const more = () => $("talk").classList.toggle("more", $("talk").scrollHeight - $("talk").scrollTop - $("talk").clientHeight > 4);
$("talk").addEventListener("scroll", more);
new ResizeObserver(more).observe($("opts"));

/* ---------- playing ---------- */
const save = (s: Scene) => {
  // (a rehearsal deleted while its answer was on the way stays deleted)
  if (!scenes.includes(s)) return;
  void Promise.all([saveScene(s), window.lobby.state.set("last", s.id)]).catch((e) => problem(e instanceof Error ? e.message : "This could not be saved."));
};
function settleFace(): void {
  face.talk(false);
  face.think(false);
  $("halo").classList.remove("on");
}
function settle(atOnce = false): void {
  const m = here(scene);
  settleFace();
  face.feel(m.feeling, m.mood, atOnce);
}
/** Leaves what the agent is doing, if anything, and clears what went wrong. */
function leave(): void {
  turn++;
  if (busy) stop();
  busy = "";
  clearInterval(shuffle);
  $("problem").hidden = true;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
}
async function open(s: Scene): Promise<void> {
  leave();
  scene = s;
  reviewOpen = mindOpen = false;
  $<HTMLInputElement>("line").value = "";
  face.look(s.look, `${s.name}, ${s.role}`);
  settle(true);
  draw();
  await window.lobby.state.set("last", s.id).catch(() => {});
}
function goTo(id: number): void {
  leave();
  scene.at = id;
  reviewOpen = false;
  settle();
  draw();
  save(scene);
}

function problem(words: string, action?: string, act?: () => void): void {
  $("problem").hidden = false;
  $("problemText").textContent = words;
  $("again").hidden = !action;
  $("again").textContent = action ?? "";
  $("again").onclick = () => { $("problem").hidden = true; act?.(); };
  $("problem").scrollIntoView({ block: "center" });
}
/** Says what went wrong with a way on: the switch when that is what is off, else the same thing again. */
function failed(f: Failure, again: () => void): void {
  if (f.stopped) return;
  if (f.off)
    problem(`${scene.name} is played by your agent, and that switch is off.`, "Let my agent play", async () => {
      if (await window.lobby.permissions.request(["agent-read"])) again();
    });
  else problem(f.reason, "Try again", again);
}

async function say(o: Option): Promise<void> {
  if (busy) leave();
  // A gap the agent left, such as [the reason], is the person's to fill in before the line is said.
  const gap = o.label ? /\[[^\]]+\]/.exec(o.line) : null;
  if (gap) {
    const box = $<HTMLInputElement>("line");
    box.value = o.line;
    box.focus();
    return box.setSelectionRange(gap.index, gap.index + gap[0].length);
  }
  const line = o.line.trim(), s = scene, been = line && childWith(s, s.at, line);
  if (!line) return void $("line").focus();
  if (been) return goTo(been.id);
  $<HTMLInputElement>("line").value = "";
  $("problem").hidden = true;
  busy = "answer";
  const mine = ++turn;
  // The line is on stage at once, and the character is listening.
  $("you").hidden = false;
  $("you").textContent = line;
  $("say").replaceChildren(h("span", { className: "dots", ariaLabel: `${s.name} is thinking` }, h("i"), h("i"), h("i")));
  $("coach").textContent = "";
  $("thought").hidden = true;
  $("own").hidden = true;
  $("opts").replaceChildren(h("button", { type: "button", className: "quiet", textContent: "Take it back", onclick: () => { back(line); } }));
  $<HTMLButtonElement>("score").disabled = true;
  $("halo").classList.add("on");
  face.think(true);
  $("talk").scrollTop = $("talk").scrollHeight;
  const from = here(s).mood;
  const r = await sayLine(s, line, (p: Partial) => {
    if (mine !== turn) return;
    const mood = p.mood ?? from;
    if (p.feeling && p.mood !== undefined) {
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
    $<HTMLInputElement>("line").value = line;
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
/** Takes a line back while the character is still answering, to say it differently. */
function back(line: string): void {
  leave();
  settle();
  draw();
  $<HTMLInputElement>("line").value = line;
  $("line").focus();
}

async function review(): Promise<void> {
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

const own = () => void say({ label: "", line: $<HTMLInputElement>("line").value });
$("sayIt").addEventListener("click", own);
$("line").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) own();
});
const mind = () => {
  if (!scene || busy === "cast" || !here(scene).thought) return;
  mindOpen = !mindOpen;
  $("thought").hidden = !mindOpen || busy === "answer";
  $("mind").textContent = mindOpen ? "Stop reading" : `Read ${scene.name}'s mind`;
  $("mind").setAttribute("aria-pressed", String(mindOpen));
};
$("mind").addEventListener("click", mind);
$("face").addEventListener("click", mind);

/* ---------- the voice: the computer's own, for the character's replies ---------- */
function aloud(words: string): void {
  if (!voiceOn) return;
  const u = new SpeechSynthesisUtterance(words), mine = turn;
  u.lang = scene.lang;
  u.pitch = 0.85 + (scene.look.top % 4) * 0.12;
  u.onstart = () => mine === turn && face.talk(true);
  u.onend = () => mine === turn && face.talk(false);
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
function drawVoice(): void {
  // (with no voice installed there is nothing to switch on)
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

/* ---------- a conversation of the person's own ---------- */
const IDEAS: [string, string][] = [
  ["Let someone go", "I have to tell someone on my team that we are letting them go. They have worked here for six years and don't see it coming."],
  ["An unpaid invoice", "A client is two months late paying a large invoice. I want the money and I want to keep the client."],
  ["Worried parents", "I'm a teacher and I need to tell two parents that their child is falling behind. They tend to blame the school."],
  ["Say no to a deadline", "I have to tell my boss that a promised deadline can't be met without cutting something."],
  ["A job interview", "I have an interview for a job I really want, and there is a one-year gap in my CV they will ask about."],
  ["Honest feedback", "A colleague I like keeps doing sloppy work and I end up fixing it. I need to tell them."],
];
const TOUGHNESS: [Toughness, string][] = [["gentle", "Gentle"], ["realistic", "Realistic"], ["tough", "Tough"]];
let toughness: Toughness = "realistic", editing: Scene | null = null, shuffle = 0, sure = false;
const setup = $<HTMLDialogElement>("setup"), about = $<HTMLTextAreaElement>("about"), withWho = $<HTMLInputElement>("with");
$("ideas").append(...IDEAS.map(([name, words]) => h("button", { type: "button", className: "chip", textContent: name, onclick: () => { about.value = words; about.focus(); } })));
function drawTough(): void {
  $("tough").replaceChildren(...TOUGHNESS.map(([t, name]) => {
    const b = h("button", { type: "button", className: "chip", textContent: name, onclick: () => { toughness = t; drawTough(); ($("tough").querySelector("[aria-pressed=true]") as HTMLElement).focus(); } });
    b.setAttribute("aria-pressed", String(t === toughness));
    return b;
  }));
}
/** Opens the setup, empty or to set a scene again. */
function ask(from: Scene | null): void {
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
$("new").addEventListener("click", () => ask(null));
$("first").addEventListener("click", () => ask(null));
$("edit").addEventListener("click", () => ask(scene));
$("cancel").addEventListener("click", () => setup.close());
setup.addEventListener("click", (e) => { if (e.target === setup) setup.close(); });
$("remove").addEventListener("click", async () => {
  if (!sure) {
    sure = true;
    $("remove").textContent = "Press again to delete it and every try";
    return;
  }
  const gone = editing!;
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
  // (one never practised is replaced; one with tries stays, and this becomes a new one)
  const replace = editing && editing.moments.length === 1 ? editing : null;
  if (!replace && scenes.length >= MAX_SCENES) {
    $("setupProblem").textContent = `You have ${MAX_SCENES} rehearsals. Delete one first.`;
    return;
  }
  // Asked on this click, since Lobby shows its own question only right after one.
  if (!(await window.lobby.permissions.request(["agent-read"]).catch(() => true))) {
    $("setupProblem").textContent = "Your agent plays the other person, so it has to be allowed first.";
    return;
  }
  if (!setup.open) return;
  setup.close();
  void cast({ situation, who: withWho.value.trim(), toughness }, replace);
});
async function cast(b: { situation: string; who: string; toughness: Toughness }, replace: Scene | null): Promise<void> {
  leave();
  const mine = ++turn, before = scene;
  busy = "cast";
  reviewOpen = mindOpen = false;
  $("thought").hidden = true;
  // Faces come and go until the agent has chosen one.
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
      // (back in the setup, with their words still there)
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
/** Back to the start, with no conversation on show. */
function nobody(): void {
  leave();
  scene = undefined!;
  reviewOpen = mindOpen = false;
  settleFace();
  draw();
  void window.lobby.state.remove("last").catch(() => {});
}

addEventListener("pagehide", () => { stop(); letGo(); });
addEventListener("resize", () => { fit(); more(); if (scene && !busy) drawTree(); });

await clearSamples().catch(() => {});
const known = scenes; // (added by a tool call while the page was reading)
scenes = await readScenes().catch(() => []);
scenes = [...known.filter((s) => !scenes.some((x) => x.id === s.id)), ...scenes];
const last = await window.lobby.state.get("last").catch(() => undefined);
voiceOn = (await window.lobby.state.get("voice").catch(() => false)) === true;
drawVoice();
const first = scenes.find((s) => s.id === last) ?? scenes[0];
if (first) await open(first);
else draw();
