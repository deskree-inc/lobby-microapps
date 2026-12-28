// The live quiz: the same questions, answered together. Every page asks host.js and draws what it answers; the host's
// page also picks the questions and moves the quiz along.
import { $, announce, button, h, many, passage } from "./dom";
import { SECONDS, type Ask, type Asked, type Mine, type View } from "./protocol";
import { shuffled, type StudySet } from "./sets";

type Deps = {
  sets(): StudySet[];
  /** The host answered one of their own questions wrong. */
  missed(set: string, id: string): void;
  /** Keeps questions someone missed in a quiz of another person's. */
  keep(title: string, qs: Asked[]): Promise<boolean>;
  /** The person joined from Lobby's own settings, with another view in front. */
  joined(): void;
  leave(): void;
};
const LETTERS = "ABCD";
/** Under the 60,000 bytes a session message may hold, with room for what goes around it. */
const MAX_SENT = 55_000;
/** How this person is doing in one quiz. Saved, so a page that is closed and opened again goes on with it. */
type Tally = {
  id: string; title: string; guest: boolean;
  /** The host's own: which question of which set stands at each place. */
  ids: { set: string; id: string }[];
  seen: number[]; right: number;
  missed: (Asked & { blank: boolean })[];
  kept: boolean;
};

export class Live {
  now: SharedNow | undefined;
  #view: View | undefined;
  #mine: Mine | undefined;
  #ends = 0;
  #asking = 0;
  #drawn = "";
  #problem = "";
  #set = "";
  #count = 10;
  #seconds = 20;
  #starting = false;
  /** The questions a quiz is being started with, until host.js says it runs. */
  #ids: Tally["ids"] = [];
  #tally: Tally | undefined;
  /** Kept just now, so it is still worth saying. */
  #keptHere = false;
  /** Nothing is heard before the saved tally is read. */
  readonly #ready: Promise<void>;
  #plays = false;
  readonly #d: Deps;
  #open = false;

  constructor(d: Deps) {
    this.#d = d;
    this.#ready = this.#wake().catch(() => undefined);
  }
  async #wake(): Promise<void> {
    const { shared, surface, state } = window.lobby;
    // Lobby keeps a second copy of the page running unseen during a session. Only the one on show plays and keeps the tally.
    if (!shared || (typeof surface === "function" && (await surface().catch(() => "page")) === "background")) return;
    const t = await state.get("live").catch(() => undefined) as Tally | undefined;
    if (t && typeof t.id === "string" && Array.isArray(t.missed) && Array.isArray(t.seen) && Array.isArray(t.ids)) this.#tally = t;
    this.#plays = true;
    shared.onChange((n) => this.#session(n));
    shared.onMessage((m) => this.#hear(m));
    setInterval(() => this.#tick(), 200);
  }
  async start(): Promise<boolean> {
    await this.#ready;
    if (!this.#plays) return false;
    this.#session(await window.lobby.shared?.current().catch(() => undefined));
    return this.now !== undefined;
  }
  get #runs(): boolean { return this.now?.role === "host"; }

  #session(n: SharedNow | undefined): void {
    const joined = n !== undefined && this.now === undefined, left = n === undefined && this.now !== undefined;
    this.now = n;
    if (joined) { this.#problem = ""; this.#askUntilAnswered(); }
    if (left) { this.#view = this.#mine = undefined; this.#starting = false; this.#problem = "The quiz session has ended."; }
    this.#drawn = "";
    if (joined && !this.#open) this.#d.joined(); else this.draw();
  }
  // The first ask can go before host.js counts this person in, so ask again every second until it answers.
  #askUntilAnswered(): void {
    clearInterval(this.#asking);
    void this.#send({ t: "ask" });
    this.#asking = window.setInterval(() => { if (this.#view || !this.now) clearInterval(this.#asking); else void this.#send({ t: "ask" }); }, 1000);
  }
  async #send(m: Ask): Promise<boolean> {
    const r = await window.lobby.shared.send(m as never).catch(() => ({ ok: false as const, reason: "The session could not be reached." }));
    if (!r.ok) { this.#problem = r.reason; this.#drawn = ""; this.draw(); }
    return r.ok;
  }
  #hear(data: unknown): void {
    if (typeof data !== "object" || data === null) return;
    const m = data as View | Mine;
    if (m.t === "mine" && typeof m.n === "number") { this.#mine = m; this.#note(); this.draw(); return; }
    if (m.t !== "quiz" || !Array.isArray(m.players) || !Array.isArray(m.options)) return;
    // A quiz that starts gets a tally of its own; until then the last one stays, for what is still to be kept.
    if (m.phase !== "lobby" && m.id !== this.#tally?.id) {
      this.#keptHere = false;
      this.#tally = { id: m.id, title: m.title, guest: !this.#runs, ids: this.#runs ? this.#ids : [], seen: [], right: 0, missed: [], kept: false };
      this.#save();
    }
    if (m.n !== this.#view?.n) this.#problem = "";
    this.#view = m;
    this.#ends = Date.now() + m.left;
    if (m.phase !== "lobby") this.#starting = false;
    this.#note();
    this.draw();
  }
  get #me() { return this.#view?.players.find((p) => p.p === this.now?.you); }
  // Once an answer is shown, remembers how this person did on it, as host.js counted it.
  #note(): void {
    const v = this.#view, t = this.#tally, me = this.#me;
    if (!v || !t || !me || v.phase !== "shown" || v.answer === null || t.seen.includes(v.n)) return;
    t.seen.push(v.n);
    if (me.gained) { t.right++; announce(`Right. ${v.options[v.answer]}`); }
    else {
      announce(`The answer was ${v.options[v.answer]}`);
      t.missed.push({ q: v.q, options: v.options, answer: v.answer, why: v.why, quote: v.quote, from: v.from, blank: me.gained === null });
      const own = t.ids[v.n];
      if (own && me.gained !== null) this.#d.missed(own.set, own.id);
    }
    this.#save();
  }
  #save(): void { void window.lobby.state.set("live", this.#tally as never).catch(() => undefined); }
  /** What a guest missed, to keep as a set, for as long as no other quiz has started. */
  #keep(): HTMLElement | null {
    const t = this.#tally, n = t?.missed.length ?? 0;
    if (!t?.guest || !n || this.#runs) return null;
    if (t.kept) return !this.#keptHere ? null : h("p", { className: "small" }, "What you missed is in your sets now, and comes up today.");
    return button(`Keep the ${n === 1 ? "one" : n} I missed`, () => {
      if (t.kept) return;
      t.kept = this.#keptHere = true;
      this.draw();
      void this.#d.keep(t.title, t.missed).then((ok) => { t.kept = ok; if (!ok) this.#problem = "They could not be saved. Try again."; this.#save(); this.draw(); });
    }, "btn main");
  }
  #pick(): number | null { const v = this.#view, m = this.#mine; return v && m && m.n === v.n && m.id === v.id ? m.pick : null; }

  /** The live quiz takes the page. */
  show(): void { this.#open = true; this.#drawn = ""; this.draw(); }
  hide(): void { this.#open = false; }

  draw(): void {
    if (!this.#open) return;
    const v = this.#view, pick = this.#pick();
    // Drawn again only when something other than the people changed, so a button being pressed is never pulled away.
    const key = [this.now?.role, v?.phase, v?.id, v?.n, pick, this.#problem, this.#set, this.#count, this.#seconds, this.#tally?.kept, this.#me?.gained, this.#starting, this.#d.sets().length].join("|");
    if (key !== this.#drawn) {
      this.#drawn = key;
      const body = !this.now ? this.#door() : !v ? this.#wait("Joining the quiz") : v.phase === "lobby" ? this.#lobby() : v.phase === "end" ? this.#end(v) : this.#question(v, pick);
      $("view").className = "live";
      $("view").replaceChildren(this.#top(), body);
      $("view").querySelector<HTMLElement>("[data-first]")?.focus();
    }
    this.#people();
    this.#tick();
  }
  #top(): HTMLElement {
    const down = this.now?.state === "reconnecting";
    return h("header", { className: "bar" },
      button(this.now ? (this.#runs ? "End session" : "Leave") : "Back", () => { if (this.now) void window.lobby.shared.leave(); this.hide(); this.#problem = ""; this.#d.leave(); }, "btn quiet"),
      h("span", { className: "net" }, down ? "Reconnecting" : this.now ? many(this.now.people.length, "person here", "people here") : ""),
      this.#runs && button("Copy invitation", () => void this.#copy(), "btn quiet", { id: "copy" }));
  }
  async #copy(): Promise<void> {
    const r = await window.lobby.shared.copyInvitation(), b = $("copy");
    if (!r.ok) { this.#problem = r.reason; this.#drawn = ""; this.draw(); return; }
    b.textContent = "Copied";
    setTimeout(() => { b.textContent = "Copy invitation"; }, 1600);
  }
  #say = () => (this.#problem ? h("p", { className: "problem", role: "alert" }, this.#problem) : null);
  #wait = (text: string) => h("section", { className: "middle" }, h("h1", {}, text), this.#say());

  // Not in a session: host one, or join one.
  #door(): HTMLElement {
    const go = async (what: "open" | "join") => {
      const r = await window.lobby.shared[what]();
      if (!r.ok && r.reason !== "The person did not join.") this.#problem = r.reason; else this.#problem = "";
      this.#drawn = "";
      this.draw();
    };
    const own = this.#d.sets().length > 0;
    return h("section", { className: "middle" }, h("h1", {}, "Quiz each other"),
      h("p", {}, "Host a session and send classmates the invitation. Everyone answers the same questions from your notes at the same time. They need Lobby; it gives them this app when they join."),
      !own && h("p", {}, "To host one, choose your notes first, so there are questions to ask."),
      h("div", { className: "acts" }, own && button("Host a quiz", () => void go("open"), "btn main", { "data-first": "" }), button("Join a quiz", () => void go("join"), own ? "btn" : "btn main", own ? {} : { "data-first": "" })), this.#say(), this.#keep());
  }

  #lobby(): HTMLElement {
    if (!this.#runs) return h("section", { className: "middle" }, h("h1", {}, "You're in"), h("p", {}, "The quiz starts when the host is ready."), h("ol", { className: "people" }), this.#keep(), this.#say());
    const sets = this.#d.sets(), set = sets.find((s) => s.id === this.#set) ?? sets[0];
    const again = () => { this.#drawn = ""; this.draw(); };
    const chips = <T,>(label: string, list: readonly T[], on: T | undefined, name: (t: T) => string, pick: (t: T) => void) => h("fieldset", {}, h("legend", {}, label), h("div", { className: "chips" },
      ...list.map((x) => button(name(x), () => { pick(x); again(); }, "chip", { "aria-pressed": x === on }))));
    return h("section", { className: "setup" }, h("div", { className: "choices" }, h("h1", {}, "Set up the quiz"),
      set ? chips("Questions from", sets, set, (s) => s.name, (s) => { this.#set = s.id; }) : h("p", {}, "You have no questions to ask yet. End the session, choose your notes, then host again."),
      chips("How many", [5, 10, 20], this.#count, String, (n) => { this.#count = n; }),
      chips("Time for each", [...SECONDS], this.#seconds, (n) => `${n} seconds`, (n) => { this.#seconds = n; }),
      h("div", { className: "acts" }, button(this.#starting ? "Starting" : "Start the quiz", () => set && void this.#begin(set), "btn main", { disabled: this.#starting || !set, "data-first": "" })),
      set && set.qs.length < this.#count ? h("p", { className: "small" }, `This set has ${many(set.qs.length, "question")}, so the quiz has ${set.qs.length}.`) : null,
      h("p", { className: "small" }, "Everyone gets the set's name, and each question with its answers and the line of your notes behind it, with the file's name. Nothing else of your notes is sent."), this.#say()),
      h("div", { className: "side" }, h("h2", {}, "Who is here"), h("ol", { className: "people" }), h("p", { className: "small" }, "Send the invitation to add more.")));
  }
  async #begin(set: StudySet): Promise<void> {
    this.#starting = true;
    this.#problem = "";
    this.draw();
    const qs = shuffled(set.qs).slice(0, this.#count);
    this.#ids = qs.map((q) => ({ set: set.id, id: q.id }));
    const questions: Asked[] = qs.map((q) => { const options = shuffled([q.right, ...q.wrong]); return { q: q.q, options, answer: options.indexOf(q.right), why: q.why, quote: q.quote.slice(0, 400), from: q.from.slice(q.from.lastIndexOf("/") + 1) }; });
    // (a long quiz in a script that takes three bytes a letter can pass what one message may hold)
    while (questions.length > 1 && new TextEncoder().encode(JSON.stringify(questions)).length > MAX_SENT) { questions.pop(); this.#ids.pop(); }
    const ok = (await this.#send({ t: "set", title: set.name, seconds: this.#seconds, questions })) && (await this.#send({ t: "start" }));
    if (!ok) { this.#starting = false; this.#drawn = ""; this.draw(); }
  }

  #question(v: View, pick: number | null): HTMLElement {
    const shown = v.phase === "shown", most = Math.max(1, ...v.counts);
    const options = h("div", { className: "opts four" }, ...v.options.map((o, i) => {
      const state = !shown ? (pick === i ? "picked" : "") : i === v.answer ? "right" : pick === i ? "wrong" : "off";
      return h("button", { type: "button", className: `opt ${state}`, disabled: shown || pick !== null, onclick: () => this.pick(i) },
        h("kbd", {}, LETTERS[i]!), h("span", {}, o), shown && h("em", { "--w": `${(v.counts[i]! / most) * 100}%`, "aria-label": many(v.counts[i]!, "answer") }, String(v.counts[i])));
    }));
    const gained = this.#me?.gained ?? null, verdict = !shown ? null : gained === null ? (pick === null ? "No answer from you this time." : "Your answer came too late.") : gained ? `Right. ${gained} points.` : "Not this time.";
    return h("section", { className: "asking" }, h("div", { className: "stage" },
      h("div", { className: "count" }, h("span", {}, `Question ${v.n + 1} of ${v.total}`), !shown && h("b", { id: "left", "aria-hidden": "true" })),
      !shown && h("div", { className: "clock", "aria-hidden": "true" }, h("i", { id: "clock" })),
      h("h1", { className: "q" }, v.q), options,
      shown ? h("div", { className: "after" }, h("p", { className: "verdict" }, h("b", {}, verdict!), " ", v.why), v.quote ? passage(["", ""], v.quote, v.from) : null)
        : h("p", { className: "small", id: "waiting" }),
      this.#runs && h("div", { className: "acts" }, shown ? button(v.n + 1 < v.total ? "Next question" : "See the result", () => void this.#send({ t: "next" }), "btn main", { "data-first": "" }) : button("Show the answer now", () => void this.#send({ t: "show" }), "btn quiet")),
      shown && !this.#runs && h("p", { className: "small" }, "The host moves on."), this.#say()),
      h("div", { className: "side" }, h("ol", { className: "people scores" })));
  }
  #end(v: View): HTMLElement {
    const t = this.#tally, missed = t?.missed ?? [], wrong = missed.filter((m) => !m.blank).length, first = v.players[0], tie = v.players.filter((p) => p.score === first?.score).length > 1;
    return h("section", { className: "asking" }, h("div", { className: "stage" },
      h("h1", {}, !first || first.score === 0 ? "That was a hard one" : tie ? "It's a tie" : first.p === this.now?.you ? "You won" : `${first.name} won`),
      h("p", {}, t?.seen.length ? `You got ${t.right} of ${t.seen.length} right.` : "", this.#runs && wrong ? ` The ${wrong === 1 ? "one you got wrong comes" : "ones you got wrong come"} back tomorrow.` : ""),
      h("div", { className: "acts" },
        this.#runs && button("Another quiz", () => void this.#send({ t: "clear" }), "btn main", { "data-first": "" }),
        this.#keep()),
      missed.length ? h("div", {}, h("h2", {}, "Look at these again"), h("ul", { className: "missed" }, ...missed.map((m) => h("li", {}, h("p", {}, m.q), h("b", {}, m.options[m.answer]!), m.quote ? h("div", {}, h("q", {}, m.quote)) : null)))) : null, this.#say()),
      h("div", { className: "side" }, h("ol", { className: "people scores" })));
  }

  #people(): void {
    const list = $("view").querySelector(".people"), v = this.#view;
    if (!list || !this.now) return;
    const scores = list.classList.contains("scores");
    const rows = v?.players.length ? v.players : this.now.people.map((p) => ({ p: p.participant, name: p.name, score: 0, answered: false, gained: null }));
    list.replaceChildren(...rows.map((p) => h("li", { className: `${p.p === this.now?.you ? "me" : ""} ${v?.phase === "question" && p.answered ? "in" : ""}` },
      h("span", {}, p.p === this.now?.you ? `${p.name} (you)` : p.name), scores && p.gained ? h("small", {}, `+${p.gained}`) : null,
      scores ? h("b", {}, p.score.toLocaleString()) : null)));
    const w = document.getElementById("waiting");
    if (w && v) { const inNow = v.players.filter((p) => p.answered).length; w.textContent = this.#pick() === null ? "" : inNow === v.players.length ? "Everyone has answered." : `${inNow} of ${v.players.length} have answered.`; }
  }
  #tick(): void {
    const v = this.#view, bar = document.getElementById("clock"), left = document.getElementById("left");
    if (!this.#open || !v || v.phase !== "question" || !bar || !left) return;
    const ms = Math.max(0, this.#ends - Date.now());
    bar.style.transform = `scaleX(${ms / (v.seconds * 1000)})`;
    left.textContent = String(Math.ceil(ms / 1000));
  }
  pick(i: number): void {
    const v = this.#view;
    if (!v || v.phase !== "question" || this.#pick() !== null || i >= v.options.length) return;
    // Shown at once; host.js's answer confirms it.
    this.#mine = { t: "mine", id: v.id, n: v.n, pick: i };
    this.draw();
    // An answer that never left is given back, so it can be sent again.
    void this.#send({ t: "pick", n: v.n, pick: i }).then((ok) => { if (!ok && this.#mine?.n === v.n && this.#mine.id === v.id) { this.#mine.pick = null; this.#drawn = ""; this.draw(); } });
  }
  key(e: KeyboardEvent): void {
    const i = LETTERS.indexOf(e.key.toUpperCase()), n = Number(e.key) - 1;
    if (e.key.length === 1 && i >= 0) this.pick(i); else if (n >= 0 && n < 4) this.pick(n);
  }
}
