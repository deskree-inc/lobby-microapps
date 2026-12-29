// One read-only agent task at a time, with the JSON objects in its answer handed over as they are written.

/** Finds whole JSON objects in text that arrives in pieces, whatever stands around or between them. One that is not valid
 *  is given up at the end of its line, so it takes none of the next with it. */
export class Objects {
  #text = ""; #depth = 0; #quoted = false; #escaped = false;
  readonly #on: (o: Record<string, unknown>) => void;
  constructor(on: (o: Record<string, unknown>) => void) { this.#on = on; }
  push(piece: string): void {
    for (const c of piece) {
      if (this.#depth === 0) { if (c === "{") { this.#depth = 1; this.#text = c; } continue; }
      if (this.#quoted && c === "\n") { this.cut(); continue; }
      this.#text += c;
      if (this.#escaped) this.#escaped = false;
      else if (this.#quoted) { if (c === "\\") this.#escaped = true; else if (c === '"') this.#quoted = false; }
      else if (c === '"') this.#quoted = true;
      else if (c === "{") this.#depth++;
      else if (c === "}" && --this.#depth === 0) {
        const whole = this.#text;
        this.#text = "";
        try { const o: unknown = JSON.parse(whole); if (o && typeof o === "object" && !Array.isArray(o)) this.#on(o as Record<string, unknown>); } catch { /* not JSON: nothing to use */ }
      }
    }
  }
  /** A new message starts: half an object from the last one is not continued. */
  cut(): void { this.#depth = 0; this.#text = ""; this.#quoted = this.#escaped = false; }
}

export type Outcome = { ok: true } | { ok: false; reason: string; stopped?: true };
export class Agent {
  #task: string | undefined;
  #stopping = false;
  busy = false;

  /** Runs one task. `on` gets each object, `again` is called when a later message starts, which is the answer instead. */
  async run(req: { prompt: string; data: string; project?: string }, on: (o: Record<string, unknown>) => void, again: () => void = () => undefined): Promise<Outcome> {
    if (this.busy) return { ok: false, reason: "Your agent is still busy with the last thing you asked here." };
    this.busy = true;
    this.#stopping = false;
    const objects = new Objects(on);
    let message = 0, end!: (o: Outcome) => void;
    const done = new Promise<Outcome>((r) => { end = r; });
    try {
      const started = await window.lobby.agent.run(req, (e) => {
        if (e.type === "text") {
          if ((e.message ?? 0) !== message) { message = e.message ?? 0; objects.cut(); again(); }
          objects.push(e.text);
        } else if (e.outcome === "completed") end({ ok: true });
        else if (e.outcome === "cancelled") end({ ok: false, reason: "Stopped.", stopped: true });
        else end({ ok: false, reason: e.reason ?? "Your agent stopped before it finished. Try again." });
      });
      if (!started.ok) return started;
      this.#task = started.taskId;
      if (this.#stopping) void window.lobby.agent.cancel(started.taskId);
      return await done;
    } catch {
      return { ok: false, reason: "Lobby could not start your agent. Try again." };
    } finally {
      this.busy = false;
      this.#task = undefined;
    }
  }
  stop(): void {
    this.#stopping = true;
    if (this.#task) void window.lobby.agent.cancel(this.#task);
  }
}
