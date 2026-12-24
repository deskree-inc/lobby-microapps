// What is said in the call, written down on the host's Mac. The host's page already hears everyone: its own
// microphone, and each other person's voice arriving straight from their Mac. Each of those goes to Lobby's speech to
// text as a stream of its own, so every line is known to be one person's. Nobody else's Mac does any of this, and no
// audio goes anywhere new.

type Speech = NonNullable<LobbyLibrary['speech']>;
type Tap = { media: MediaStream; stream?: number; stop?: () => void };

const RATE = 16000;
const CHUNK = RATE / 10;
const EARLY = 18;         // chunks kept while Lobby opens a stream: 1.8 seconds
const REST_MS = 5000;
const TRIES = 3;          // how often one person's stream is opened again after Lobby closed it

export class Scribe {
  private ctx: AudioContext | undefined;
  private module: Promise<boolean> | undefined;
  private taps = new Map<number, Tap>();
  private whose = new Map<number, number>();     // Lobby's stream number -> the person
  private tries = new Map<number, number>();
  private terms: string[] = [];
  private off: (() => void)[] = [];
  private resting = 0;
  /** Why nothing is being written down, when Lobby said so. */
  problem = '';

  constructor(
    private speech: Speech | undefined,
    private heard: (p: number, id: string, text: string, live: boolean) => void,
    private changed: () => void,
    // Whether a person's voice is not to be written down just now. Lobby is given silence in its place.
    private deaf: (p: number) => boolean = () => false,
  ) {}

  get listening(): boolean { return [...this.taps.values()].some((t) => t.stream !== undefined); }

  /** Whose voices to write down now: each person's number and their audio. An empty map stops it all. */
  set(voices: Map<number, MediaStream>) {
    if (!this.speech) return;
    // A voice that changed (another microphone, someone back in the call) starts afresh, with its tries.
    for (const [p, tap] of [...this.taps]) if (voices.get(p) !== tap.media) { this.end(p); this.tries.delete(p); }
    if (voices.size === 0) return this.rest();
    if (this.off.length === 0) {
      this.off.push(
        this.speech.onLine((l) => {
          const p = this.whose.get(l.stream);
          if (p !== undefined && l.text) this.heard(p, `${l.stream}-${l.line}`, l.text, !l.final);
        }),
        this.speech.onClosed((c) => {
          const p = this.whose.get(c.stream);
          if (p === undefined || this.taps.get(p)?.stream !== c.stream) return;
          this.problem = c.reason;
          this.end(p, false);
          this.changed();
        }),
      );
    }
    for (const [p, media] of voices) if (!this.taps.has(p) && (this.tries.get(p) ?? 0) < TRIES) void this.begin(p, media);
  }

  /** Names and words to spell right: the people here, the note taker's own name, and words often said in a standup. */
  setTerms(terms: string[]) {
    const next = [...new Set(terms.map((t) => t.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()).filter((t) => t !== '' && t.length <= 40))].slice(0, 100);
    if (next.join('\n') === this.terms.join('\n')) return;
    this.terms = next;
    if (this.listening) void this.speech?.terms(next).catch(() => undefined);
  }

  stop() {
    for (const p of [...this.taps.keys()]) this.end(p);
    this.tries.clear();
    this.problem = '';
    this.rest();
  }

  // The last line of a voice still arrives after its stream is closed, and the next voice may come at once (someone
  // asking again), so what listens to Lobby is let go a little after the last voice.
  private rest() {
    if (this.taps.size > 0) return;
    clearTimeout(this.resting);
    this.resting = window.setTimeout(() => {
      if (this.taps.size > 0) return;
      for (const off of this.off.splice(0)) off();
      void this.ctx?.close().catch(() => undefined);
      this.ctx = this.module = undefined;
    }, REST_MS);
  }

  private async begin(p: number, media: MediaStream) {
    const speech = this.speech!;
    const tap: Tap = { media };
    this.taps.set(p, tap);
    this.tries.set(p, (this.tries.get(p) ?? 0) + 1);
    const mine = () => this.taps.get(p) === tap;
    // The voice is taken from this moment, so what is said while Lobby opens the stream is not lost: the last
    // EARLY chunks wait for it. Lobby takes a stream's audio no more than two seconds ahead of the clock.
    const early: Float32Array[] = [];
    let to: number | undefined;
    const listening = this.listen(media, (chunk) => {
      const c = this.deaf(p) ? new Float32Array(chunk.length) : chunk;
      if (to !== undefined) return void speech.send(to, c);
      early.push(c);
      if (early.length > EARLY) early.shift();
    }).then((stop) => { if (mine()) tap.stop = stop; else stop(); return true; }, () => false);
    const opened = await speech.open({ terms: this.terms }).catch(() => ({ ok: false as const, reason: 'Lobby could not open speech to text.' }));
    if (!opened.ok) {
      if (mine()) { this.end(p); this.problem = opened.reason; this.changed(); }
      return;
    }
    if (!mine()) return void speech.close(opened.stream).catch(() => undefined);
    tap.stream = opened.stream;
    this.whose.set(opened.stream, p);
    for (const c of early.splice(0)) void speech.send(opened.stream, c);
    to = opened.stream;
    // Said now, before a line can come from this stream: whoever is told it listens must know before the first line.
    this.problem = '';
    this.changed();
    if (!(await listening) && mine()) { this.end(p); this.changed(); }
  }

  private end(p: number, tell = true) {
    const tap = this.taps.get(p);
    if (!tap) return;
    this.taps.delete(p);
    tap.stop?.();
    const stream = tap.stream;
    if (stream === undefined) return;
    if (tell) void this.speech?.close(stream).catch(() => undefined);
    // The line being said still arrives after a close, so the stream's owner is remembered a little longer.
    window.setTimeout(() => this.whose.delete(stream), 5000);
  }

  // Passes one voice on as 16 kHz samples, a tenth of a second at a time. Returns what stops it.
  private async listen(media: MediaStream, give: (chunk: Float32Array) => void): Promise<() => void> {
    const ctx = this.ctx ??= new AudioContext({ sampleRate: RATE });
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    const source = ctx.createMediaStreamSource(media);
    this.module ??= ctx.audioWorklet.addModule('tap.js').then(() => true, () => false);
    if (await this.module) {
      const node = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0 });
      node.port.onmessage = (e) => give(e.data as Float32Array);
      source.connect(node);
      return () => { node.port.onmessage = null; source.disconnect(); };
    }
    // Where the page may not load the small audio program, the older way does the same on the page's own thread.
    const node = ctx.createScriptProcessor(2048, 1, 1);
    const buf = new Float32Array(CHUNK);
    let n = 0;
    node.onaudioprocess = (e) => {
      const ch = e.inputBuffer.getChannelData(0);
      for (let i = 0; i < ch.length; i++) {
        buf[n++] = ch[i]!;
        if (n === CHUNK) { give(buf.slice()); n = 0; }
      }
    };
    const silent = ctx.createGain();
    silent.gain.value = 0;
    source.connect(node);
    node.connect(silent);
    silent.connect(ctx.destination);
    return () => { node.onaudioprocess = null; source.disconnect(); node.disconnect(); silent.disconnect(); };
  }
}
