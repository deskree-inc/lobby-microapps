// Asks the advisers. Each question is an agent task of its own, all five side by side, so no adviser hears another
// before they answer. One piece of work runs at a time; facts put on the table meanwhile wait their turn.
import { Ask, factAsk, Fields, openAsk, reachAsk, readFields, readLean, readSeats, roundAsk, seatsAsk, talkAsk } from "./prompts";
import { strays } from "./language";
import { addFact, answered, Fact, lean, missing, Role, Seat, Table, tidy, took } from "./table";

export interface Work { kind: "open" | "fact" | "talk" | "reach"; table: Table; fact?: Fact; asked: string[]; waiting: Set<string> }
export type Result = "done" | "stopped" | "failed";

const NO_FORM = "The answer did not come back in the expected form.";
const STOPPED = "Stopped.";

export class Advisers {
  work: Work | null = null;
  /** Why the last piece of work is not complete, in words for the person; null when it is. */
  problem: string | null = null;
  private running = new Set<{ id: string | null }>();
  private stopping = false;

  constructor(private changed: (t: Table) => void) {}

  /** One question to the agent, asked once more when the answer came in another language than the decision. */
  private async ask(a: Ask, live?: (f: Fields) => void): Promise<string> {
    const said = (text: string) => text.replace(/^[\s>*_#-]*[A-Z]+[\s*_]*:/gm, "");
    const first = await this.once(a, live && ((f) => { if (!strays(Object.values(f).join(" "), a.language)) live(f); }));
    if (!strays(said(first), a.language) || this.stopping) return first;
    return this.once({ ...a, prompt: `${a.prompt}\n\nYour last answer was in the wrong language. Answer again, in ${a.language} only.` });
  }

  /** One agent task. `live` gets the lines read so far; resolves with all of them, or rejects with a sentence. */
  private once(a: Ask, live?: (f: Fields) => void): Promise<string> {
    return new Promise((resolve, reject) => {
      const me: { id: string | null } = { id: null };
      let message = -1, text = "", over = false;
      const end = (f: () => void) => { if (!over) { over = true; this.running.delete(me); f(); } };
      this.running.add(me);
      window.lobby.agent.run({ prompt: a.prompt, data: a.data }, (e) => {
        if (over) return;
        if (e.type === "text") {
          const n = e.message ?? 0;
          if (n > message) { message = n; text = ""; }
          text += e.text;
          live?.(readFields(text, false));
        } else if (e.outcome === "completed") end(() => resolve(text));
        else end(() => reject(new Error(e.outcome === "cancelled" ? STOPPED : e.reason ?? "The agent stopped before it answered.")));
      }).then((r) => {
        if (!r.ok) end(() => reject(new Error(r.reason)));
        else {
          me.id = r.taskId;
          // (stopped while Lobby was still starting it)
          if (this.stopping) void window.lobby.agent.cancel(r.taskId);
        }
      }, (e) => end(() => reject(e instanceof Error ? e : new Error(String(e)))));
    });
  }

  stop(): void {
    this.stopping = true;
    for (const r of this.running) if (r.id !== null) void window.lobby.agent.cancel(r.id);
  }

  private async run(work: Work, one: (s: Seat) => Promise<void>): Promise<Result> {
    if (this.work) return "failed";
    this.work = work;
    this.problem = null;
    this.stopping = false;
    this.changed(work.table);
    const why: string[] = [];
    await Promise.all(work.table.seats.filter((s) => work.waiting.has(s.id)).map(async (s) => {
      try { await one(s); }
      catch (e) { why.push(e instanceof Error ? e.message : String(e)); }
      work.waiting.delete(s.id);
      this.changed(work.table);
    }));
    const stopped = this.stopping;
    this.work = null;
    this.stopping = false;
    // (the first reason that is not a stop: five advisers fail the same way)
    this.problem = why.length ? why.find((w) => w !== STOPPED) ?? STOPPED : null;
    this.changed(work.table);
    return !why.length ? "done" : stopped ? "stopped" : "failed";
  }

  private start(kind: Work["kind"], table: Table, seats: Seat[], fact?: Fact): Work {
    const ids = seats.map((s) => s.id);
    return { kind, table, fact, asked: ids, waiting: new Set(ids) };
  }

  /** The opening positions of everyone who has none. Each walks to their place as soon as their lean arrives. */
  open(t: Table): Promise<Result> {
    return this.run(this.start("open", t, missing(t)), async (s) => {
      const before = { base: s.base, say: s.say };
      try {
        const f = readFields(await this.ask(openAsk(t, s), (p) => {
          const v = readLean(p.LEAN);
          if (v !== undefined && s.base === null) { s.base = v; this.changed(t); }
          if (p.SAY && !s.say) { s.say = p.SAY; this.changed(t); }
        }), true), v = readLean(f.LEAN);
        if (v === undefined || !f.SAY) throw new Error(NO_FORM);
        s.base = v;
        s.say = f.SAY;
        s.why = f.WHY ?? "";
        this.wish(t, s, f);
      } catch (e) { Object.assign(s, before); throw e; }
    });
  }

  /** Keeps what an adviser said would move them as a fact nobody knows yet. */
  private wish(t: Table, s: Seat, f: Fields): Fact | undefined {
    const then = readLean(f.THEN), text = f.ASK?.replace(/[?.]+$/, "").replace(/^whether\s+(\S)/i, (_, c: string) => c.toUpperCase());
    if (!text || then === undefined || !f.THENSAY) return undefined;
    const was = t.facts.length;
    try {
      const fact = addFact(t, { text, by: s.id });
      if (t.facts.length > was) fact.forecast = { seat: s.id, shift: then - lean(t, s), say: f.THENSAY };
      return fact;
    } catch { return undefined; }
  }

  /** Everyone who has not yet answered this fact (or this round of hearing each other). */
  hear(t: Table, fact: Fact): Promise<Result> {
    return this.run(this.start("fact", t, missing(t, fact), fact), async (s) => {
      const f = readFields(await this.ask(fact.by === "round" ? roundAsk(t, s, fact) : factAsk(t, s, fact)), true), v = readLean(f.LEAN);
      if (v === undefined || !f.SAY) throw new Error(NO_FORM);
      took(t, s, fact, v, f.SAY);
    });
  }

  talk(t: Table, s: Seat, you: string): Promise<Result> {
    return this.run(this.start("talk", t, [s]), async () => {
      const f = readFields(await this.ask(talkAsk(t, s, you)), true), v = readLean(f.LEAN);
      if (v === undefined || !f.SAY) throw new Error(NO_FORM);
      answered(t, s, you, v, f.SAY);
    });
  }

  /** What would get this adviser to a place on the line. Resolves with the fact they named. */
  async reach(t: Table, s: Seat, target: number): Promise<Fact | undefined> {
    let found: Fact | undefined;
    await this.run(this.start("reach", t, [s]), async () => {
      found = this.wish(t, s, readFields(await this.ask(reachAsk(t, s, target)), true));
      if (!found) throw new Error(NO_FORM);
    });
    return found;
  }

  /** Five seats that fit a decision; rejects with a sentence when the agent could not say. */
  async seats(question: string, details: string): Promise<Role[]> {
    this.stopping = false;
    const roles = readSeats(await this.ask(seatsAsk(question, details))).map((r) => ({ name: tidy(r.name, 24), cares: tidy(r.cares, 200) })).filter((r) => r.name);
    if (roles.length < 3) throw new Error(NO_FORM);
    return roles;
  }
}
