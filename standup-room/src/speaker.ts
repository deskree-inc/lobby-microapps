// The note taker's voice. Lobby on the host's Mac makes speech from text and gives this page the sound; this page
// plays it twice at once: out of the host's own speakers, and into the call, so everyone hears it as one more voice.
// Only the host's page does this, and only while it is in the call.

type Speech = NonNullable<LobbyLibrary['speech']>;
// Where the sound goes: the call's audio clock, and the node whose sound the others in the call hear.
export type Outlet = { ctx: AudioContext; out: AudioNode | undefined };

const LEAD = 0.06;        // seconds of room before the first piece plays, so it does not start mid-sample

export class Speaker {
  private mine = new Set<number>();                 // says this page asked for and has not heard the end of
  private playing = new Set<AudioBufferSourceNode>();
  private at = 0;                                   // when, on the call's clock, the sound given so far ends
  private turn = 0;                                 // goes up at every stop
  private off: (() => void)[] = [];
  private ask = Promise.resolve();                  // says are asked for one after another, so they stay in order
  private asking = 0;                               // says asked of Lobby that it has not yet taken or refused

  constructor(private speech: Speech | undefined, private outlet: () => Outlet | undefined) {}

  /** Whether its voice is sounding now. */
  get talking(): boolean {
    const o = this.outlet();
    return o !== undefined && this.at > o.ctx.currentTime;
  }

  /** Whether it has anything to say still: sounding, being made by Lobby, or waiting to be asked for. */
  get busy(): boolean {
    return this.talking || this.mine.size > 0 || this.asking > 0;
  }

  /** Whether its voice is in the room: sounding, or only just stopped and still ringing. */
  get heard(): boolean {
    const o = this.outlet();
    return o !== undefined && this.at + 0.4 > o.ctx.currentTime;
  }

  /** Says text after whatever is being said. Resolves false when Lobby did not take it. */
  say(text: string): Promise<boolean> {
    const speech = this.speech;
    if (!speech || typeof speech.say !== 'function' || !this.outlet()) return Promise.resolve(false);
    this.listen(speech);
    this.asking++;
    const turn = this.turn;
    const asked = this.ask.then(async () => {
      const r = await speech.say(text.slice(0, 2000)).catch(() => ({ ok: false as const, reason: '' }));
      this.asking--;
      // Stopped while it was being asked: its sound is not played.
      if (r.ok && turn === this.turn) this.mine.add(r.say);
      return r.ok && turn === this.turn;
    });
    this.ask = asked.then(() => undefined);
    return asked;
  }

  /** Stops talking now: what plays, what Lobby is still making, and what waits. */
  hush() {
    // A page that has nothing being said has nothing to stop in Lobby.
    const busy = this.mine.size > 0 || this.asking > 0;
    this.turn++;
    this.mine.clear();
    for (const s of this.playing) { try { s.stop(); } catch { /* already ended */ } }
    this.playing.clear();
    this.at = 0;
    if (busy) void this.speech?.hush?.().catch(() => undefined);
  }

  stop() {
    this.hush();
    for (const off of this.off.splice(0)) off();
  }

  private listen(speech: Speech) {
    if (this.off.length > 0) return;
    this.off.push(
      speech.onSound((s) => { if (this.mine.has(s.say)) this.play(s.samples, s.rate); }),
      speech.onSaid((s) => { this.mine.delete(s.say); }),
    );
  }

  // One piece of sound, straight after the piece before it.
  private play(samples: Float32Array, rate: number) {
    const o = this.outlet();
    if (!o || samples.length === 0) return;
    const buffer = o.ctx.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const source = o.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(o.ctx.destination);
    if (o.out) source.connect(o.out);
    this.at = Math.max(this.at, o.ctx.currentTime + LEAD);
    source.start(this.at);
    this.at += buffer.duration;
    this.playing.add(source);
    source.onended = () => { this.playing.delete(source); };
  }
}
