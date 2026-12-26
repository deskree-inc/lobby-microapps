// The voice call: this Mac's microphone goes straight to every other person in the call, one connection each, and
// theirs come straight back. host.js only carries the short set-up messages that let two Macs find each other; no
// audio passes through it or through Lobby's relay. Works only on the full page, with "Use the microphone" on.

export type VoiceState = { on: boolean; quiet: boolean; problem: string; links: Map<number, RTCPeerConnectionState>; talking: Set<number>; sharing: boolean; blocked: boolean };
type Sig = Record<string, unknown>;
// video: the link's one video slot, there from the start, so a screen can be shown and stopped without setting the
// link up again. screen: what arrives in it from them.
type Link = { pc: RTCPeerConnection; audio: HTMLAudioElement; early: RTCIceCandidateInit[]; meter?: () => number; stream?: MediaStream; video?: RTCRtpTransceiver; screen?: MediaStream };

// Finds each Mac's public address so two of them can connect. The same public service Lobby's own direct
// connections use by default. It sees an address, never the audio.
const ICE: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const LOUD = 0.02;       // how loud counts as talking, 0 to 1
const RETRY_MS = 2500;

export class Voice {
  private mic: MediaStream | undefined;
  private ctx: AudioContext | undefined;
  private own: (() => number) | undefined;
  private spread: ((n: number) => number[]) | undefined;      // the microphone's loudness in n bands, low to high
  private plain: MediaStream | undefined;                     // this microphone again, as speech to text wants it
  private mix: MediaStreamAudioDestinationNode | undefined;   // the microphone and anything else the others should hear
  private micIn: MediaStreamAudioSourceNode | undefined;      // the microphone's way into that mix
  private links = new Map<number, Link>();
  private shown: MediaStream | undefined;                     // this Mac's screen, while it is shown
  private want = new Set<number>();
  private timer = 0;
  state: VoiceState = { on: false, quiet: false, problem: '', links: new Map(), talking: new Set(), sharing: false, blocked: false };

  constructor(private me: () => number, private send: (to: number, d: Sig) => void, private changed: () => void) {}

  /** Asks for the microphone and joins. Call it right after a click. */
  async join(opts: { writeDown?: boolean } = {}): Promise<boolean> {
    if (this.mic) return true;
    this.state.problem = '';
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'SecurityError');
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    } catch (e) {
      this.state.problem = whyNot(e);
      this.changed();
      return false;
    }
    // The Mac that writes the call down takes its own voice a second time, without the noise suppression a call
    // wants: it costs speech to text words. Echo cancelling stays, so it does not write down
    // what comes out of the speakers. Without it, the call's own microphone is written down.
    // "exact" on all three: asked for less firmly, Chromium hands back the call's own stream, suppression and all,
    // or a raw one with no echo cancelling and no gain.
    if (opts.writeDown) {
      try {
        this.plain = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: { exact: true }, noiseSuppression: { exact: false }, autoGainControl: { exact: true } }, video: false });
      } catch { this.plain = undefined; }
    }
    try { this.ctx = new AudioContext(); this.own = meterOf(this.ctx, this.mic); this.spread = bandsOf(this.ctx, this.mic); } catch { /* no level meter: the call still works */ }
    this.state.on = true;
    this.state.quiet = false;
    this.timer = window.setInterval(() => this.listen(), 150);
    this.changed();
    return true;
  }

  leave() {
    clearInterval(this.timer);
    this.unshare(false);
    for (const p of [...this.links.keys()]) this.drop(p);
    this.want.clear();
    this.mic?.getTracks().forEach((t) => t.stop());
    this.plain?.getTracks().forEach((t) => t.stop());
    this.mic = this.plain = undefined;
    void this.ctx?.close().catch(() => undefined);
    this.ctx = this.own = this.spread = this.mix = this.micIn = undefined;
    this.state = { on: false, quiet: false, problem: this.state.problem, links: new Map(), talking: new Set(), sharing: false, blocked: false };
    this.changed();
  }

  /** The microphones this Mac has, with the one in use marked. Their names show only once the page may use one. */
  async mics(): Promise<{ id: string; name: string; on: boolean }[]> {
    const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? [];
    const track = this.mic?.getAudioTracks()[0];
    const used = track?.getSettings().deviceId ?? '';
    const mics = all.filter((d) => d.kind === 'audioinput' && d.deviceId && d.label && d.deviceId !== 'communications').map((d) => ({ id: d.deviceId, name: d.label, on: d.deviceId === used }));
    // Lobby hides the list's names from microapps (its permission check says no to everything), so there the
    // one in use is all there is to show.
    if (!mics.length && track) return [{ id: used, name: track.label.replace(/^Default - /, '') || 'Microphone', on: true }];
    return mics;
  }

  /** Changes the microphone during the call: the others hear the new one at once, and so does speech to text. */
  async setMic(id: string): Promise<boolean> {
    if (!this.mic) return false;
    const from = { deviceId: { exact: id } };
    let next: MediaStream;
    try {
      next = await navigator.mediaDevices.getUserMedia({ audio: { ...from, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    } catch (e) {
      this.state.problem = whyNot(e);
      this.changed();
      return false;
    }
    if (!this.mic) { next.getTracks().forEach((t) => t.stop()); return false; }
    let plain: MediaStream | undefined;
    if (this.plain) {
      try {
        plain = await navigator.mediaDevices.getUserMedia({ audio: { ...from, echoCancellation: { exact: true }, noiseSuppression: { exact: false }, autoGainControl: { exact: true } }, video: false });
      } catch { plain = undefined; }
    }
    const was = [this.mic, this.plain];
    this.mic = next;
    this.plain = plain;
    this.state.problem = '';
    if (this.ctx) {
      try { this.own = meterOf(this.ctx, next); this.spread = bandsOf(this.ctx, next); } catch { this.own = this.spread = undefined; }
      if (this.mix) {
        try { this.micIn?.disconnect(); this.micIn = this.ctx.createMediaStreamSource(next); this.micIn.connect(this.mix); } catch { /* the mix keeps what it had */ }
      }
    }
    const track = next.getAudioTracks()[0];
    if (!this.mix && track) for (const link of this.links.values()) for (const s of link.pc.getSenders()) if (s.track?.kind === 'audio') void s.replaceTrack(track).catch(() => undefined);
    for (const old of was) old?.getTracks().forEach((t) => t.stop());
    this.setQuiet(this.state.quiet);
    return true;
  }

  /** Each voice this Mac has now: its own microphone under its own number, and every other person's as it arrives. */
  voices(): Map<number, MediaStream> {
    const out = new Map<number, MediaStream>();
    if (this.mic) out.set(this.me(), this.plain ?? this.mic);
    for (const [p, link] of this.links) if (link.stream) out.set(p, link.stream);
    return out;
  }

  /**
   * Where another sound can be played into the call: the call's audio clock, and a node whose sound everyone else
   * hears along with this microphone. Made on first use: from then on the others are sent the mix in place of the
   * microphone alone. `out` is undefined where the mix could not be made, and the sound then plays here only.
   */
  outlet(): { ctx: AudioContext; out: AudioNode | undefined } | undefined {
    if (!this.mic || !this.ctx) return undefined;
    if (!this.mix) {
      try {
        const mix = this.ctx.createMediaStreamDestination();
        this.micIn = this.ctx.createMediaStreamSource(this.mic);
        this.micIn.connect(mix);
        const track = mix.stream.getAudioTracks()[0];
        if (track) {
          this.mix = mix;
          for (const link of this.links.values()) for (const s of link.pc.getSenders()) if (s.track?.kind === 'audio') void s.replaceTrack(track).catch(() => undefined);
        }
      } catch { /* the call goes on with the microphone alone */ }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    return { ctx: this.ctx, out: this.mix };
  }

  setQuiet(quiet: boolean) {
    if (!this.mic) return;
    this.mic.getAudioTracks().forEach((t) => { t.enabled = !quiet; });
    this.plain?.getAudioTracks().forEach((t) => { t.enabled = !quiet; });
    this.state.quiet = quiet;
    this.changed();
  }

  /** How loud this microphone is just now in n bands across a voice, low to high, each 0 to 1; zeros while muted, unless
   *  it is being heard for a question. */
  bands(n: number): number[] {
    return this.spread && (!this.state.quiet || this.askTo !== null) ? this.spread(n) : new Array<number>(n).fill(0);
  }

  // Muted, and asking: this microphone goes to the Mac that writes the call down, and to no one else.
  private askTo: number | null = null;
  private askTrack: MediaStreamTrack | undefined;
  /**
   * While muted, lets one Mac hear this microphone: p, the one that writes the call down (this Mac's own number when
   * it is this one), or null to stop. The others still hear nothing, and this Mac stays muted. False when it can't.
   */
  hearOnly(p: number | null): boolean {
    if (!this.mic) return false;
    if (this.askTo !== null) {
      const link = this.links.get(this.askTo);
      const back = this.mix?.stream.getAudioTracks()[0] ?? this.mic.getAudioTracks()[0] ?? null;
      if (link) for (const s of link.pc.getSenders()) if (s.track && s.track === this.askTrack) void s.replaceTrack(back).catch(() => undefined);
      this.askTrack?.stop();
      this.askTrack = undefined;
      this.plain?.getAudioTracks().forEach((t) => { t.enabled = !this.state.quiet; });
      this.askTo = null;
    }
    if (p === null) return true;
    if (p === this.me()) {
      // Written down here: the second copy speech to text takes, without turning the call's own microphone on.
      if (!this.plain) return false;
      this.plain.getAudioTracks().forEach((t) => { t.enabled = true; });
    } else {
      const link = this.links.get(p);
      const sender = link?.pc.getSenders().find((s) => s.track?.kind === 'audio');
      const src = this.mic.getAudioTracks()[0];
      if (!sender || !src) return false;
      this.askTrack = src.clone();
      this.askTrack.enabled = true;
      void sender.replaceTrack(this.askTrack).catch(() => undefined);
    }
    this.askTo = p;
    return true;
  }

  /** Plays someone's voice here, or not: someone muted is not played, even while their Mac sends a question. */
  hush(p: number, on: boolean) {
    const link = this.links.get(p);
    if (link) link.audio.muted = on;
  }

  /** Asks to show this Mac's screen to everyone in the call. Call it right after a click. '' when it is shown, closed or
   *  refused, which need no word; else why not. */
  async share(): Promise<string> {
    if (!this.mic) return 'Join the call to show your screen.';
    if (this.shown) return '';
    let screen: MediaStream;
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) throw new DOMException('', 'NotSupportedError');
      screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: false });
    } catch {
      // Closed the picker, or refused outright (Show your screen is off for Standup room): nothing to say.
      return '';
    }
    if (!this.mic) { screen.getTracks().forEach((t) => t.stop()); return ''; }
    const track = screen.getVideoTracks()[0]!;
    // Text and code: sharp beats smooth.
    track.contentHint = 'detail';
    // Stopped from macOS's own "Stop sharing", not from the page.
    track.onended = () => this.unshare();
    this.shown = screen;
    for (const link of this.links.values()) void this.sendScreen(link, track);
    this.state.sharing = true;
    this.changed();
    return '';
  }

  /** Stops showing this Mac's screen. */
  unshare(tell = true) {
    if (!this.shown) return;
    this.shown.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.shown = undefined;
    for (const link of this.links.values()) void link.video?.sender.replaceTrack(null).catch(() => undefined);
    this.state.sharing = false;
    if (tell) this.changed();
  }

  /** The screen a person shows, as it arrives here; this Mac's own while it is shown. */
  screen(p: number): MediaStream | undefined {
    return p === this.me() ? this.shown : this.links.get(p)?.screen;
  }

  // The screen goes into a link's video slot, capped so a few people showing at once still fit a home connection.
  private async sendScreen(link: Link, track: MediaStreamTrack) {
    const sender = link.video?.sender;
    if (!sender) return;
    await sender.replaceTrack(track).catch(() => undefined);
    const params = sender.getParameters();
    if (params.encodings?.[0]) { params.encodings[0].maxBitrate = 1_500_000; await sender.setParameters(params).catch(() => undefined); }
  }

  /** The other people in the call now, as host.js says. Of each pair, the lower number calls the higher. */
  setPeers(peers: number[]) {
    if (!this.mic) return;
    this.want = new Set(peers);
    for (const p of [...this.links.keys()]) if (!this.want.has(p)) this.drop(p);
    for (const p of peers) if (!this.links.has(p) && this.me() < p) void this.call(p);
    this.changed();
  }

  /** A set-up message from another person, passed on by host.js: other people's data, so every field is checked. */
  async signal(from: number, d: Sig) {
    if (!this.mic || from === this.me()) return;
    try {
      const sdp = d.sdp as { type?: unknown; sdp?: unknown } | undefined;
      if (sdp && typeof sdp === 'object' && typeof sdp.sdp === 'string' && (sdp.type === 'offer' || sdp.type === 'answer')) {
        if (sdp.type === 'offer') {
          // Only the lower number calls. A new offer from them replaces what was there.
          if (from > this.me()) return;
          this.drop(from);
          const link = this.open(from);
          await link.pc.setRemoteDescription({ type: 'offer', sdp: sdp.sdp });
          // Their offer brought the video slot: it goes both ways, and carries this screen if one is shown.
          link.video = link.pc.getTransceivers().find((t) => t.receiver.track.kind === 'video');
          if (link.video) link.video.direction = 'sendrecv';
          const track = this.shown?.getVideoTracks()[0];
          if (track) await this.sendScreen(link, track);
          await this.flush(link);
          await link.pc.setLocalDescription(await link.pc.createAnswer());
          this.send(from, { sdp: { type: 'answer', sdp: link.pc.localDescription!.sdp } });
        } else {
          const link = this.links.get(from);
          if (!link || link.pc.signalingState !== 'have-local-offer') return;
          await link.pc.setRemoteDescription({ type: 'answer', sdp: sdp.sdp });
          await this.flush(link);
        }
        return;
      }
      const c = d.ice as RTCIceCandidateInit | undefined;
      if (c && typeof c === 'object' && typeof c.candidate === 'string') {
        const link = this.links.get(from);
        if (!link) return;
        const ice: RTCIceCandidateInit = { candidate: c.candidate, sdpMid: typeof c.sdpMid === 'string' ? c.sdpMid : null, sdpMLineIndex: typeof c.sdpMLineIndex === 'number' ? c.sdpMLineIndex : null };
        if (link.pc.remoteDescription) await link.pc.addIceCandidate(ice);
        else link.early.push(ice);
      }
    } catch { /* a set-up message that does not fit is dropped; a failed link is called again below */ }
  }

  private async flush(link: Link) {
    for (const c of link.early.splice(0)) await link.pc.addIceCandidate(c).catch(() => undefined);
  }

  private open(p: number): Link {
    const pc = new RTCPeerConnection(ICE);
    const audio = new Audio();
    audio.autoplay = true;
    const link: Link = { pc, audio, early: [] };
    this.links.set(p, link);
    // What the others hear: the microphone, or once something else is to be heard with it, the two mixed.
    if (this.mix) for (const t of this.mix.stream.getAudioTracks()) pc.addTrack(t, this.mix.stream);
    else for (const t of this.mic!.getAudioTracks()) pc.addTrack(t, this.mic!);
    pc.onicecandidate = (e) => { if (e.candidate) this.send(p, { ice: e.candidate.toJSON() as Sig }); };
    pc.ontrack = (e) => {
      if (e.track.kind === 'video') { link.screen = new MediaStream([e.track]); this.changed(); return; }
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      link.stream = stream;
      audio.srcObject = stream;
      void audio.play().catch(() => undefined);
      if (this.ctx) try { link.meter = meterOf(this.ctx, stream); } catch { /* no meter for them */ }
      this.changed();
    };
    pc.onconnectionstatechange = () => {
      if (this.links.get(p) !== link) return;
      this.state.links.set(p, pc.connectionState);
      // A link that broke is called again by the side that calls, while both are still in the call.
      if (pc.connectionState === 'failed') {
        this.drop(p);
        if (this.me() < p) window.setTimeout(() => { if (this.mic && this.want.has(p) && !this.links.has(p)) void this.call(p); }, RETRY_MS);
      }
      this.changed();
    };
    // Lobby lets nothing out of a page whose "Connect directly to other people" switch is off, and does not say so: the
    // link gives up before it ever started, where one the network stops has been connecting first.
    pc.oniceconnectionstatechange = () => {
      if (this.links.get(p) !== link || pc.iceConnectionState !== 'failed' || pc.connectionState !== 'new') return;
      this.state.blocked = true;
      this.changed();
    };
    this.state.links.set(p, pc.connectionState);
    return link;
  }

  private async call(p: number) {
    const link = this.open(p);
    link.video = link.pc.addTransceiver('video', { direction: 'sendrecv' });
    const track = this.shown?.getVideoTracks()[0];
    if (track) await this.sendScreen(link, track);
    try {
      await link.pc.setLocalDescription(await link.pc.createOffer());
      this.send(p, { sdp: { type: 'offer', sdp: link.pc.localDescription!.sdp } });
    } catch { this.drop(p); }
  }

  private drop(p: number) {
    const link = this.links.get(p);
    if (!link) return;
    this.links.delete(p);
    link.pc.onicecandidate = link.pc.ontrack = link.pc.onconnectionstatechange = link.pc.oniceconnectionstatechange = null;
    link.pc.close();
    link.audio.srcObject = null;
    this.state.links.delete(p);
    this.state.talking.delete(p);
  }

  private listen() {
    const now = new Set<number>();
    if (this.own && !this.state.quiet && this.own() > LOUD) now.add(this.me());
    for (const [p, link] of this.links) if (link.meter && link.meter() > LOUD) now.add(p);
    const was = this.state.talking;
    if (now.size === was.size && [...now].every((p) => was.has(p))) return;
    this.state.talking = now;
    this.changed();
  }

  /** What arrived from each person so far, for tests: bytes of audio received. */
  async received(): Promise<Record<number, number>> {
    const out: Record<number, number> = {};
    for (const [p, link] of this.links) {
      let bytes = 0;
      (await link.pc.getStats()).forEach((r) => { if (r.type === 'inbound-rtp' && r.kind === 'audio') bytes += r.bytesReceived ?? 0; });
      out[p] = bytes;
    }
    return out;
  }
}

// A stream's loudness in n bands spread evenly (as the ear hears it) from 150 Hz to 4 kHz, where a voice is.
function bandsOf(ctx: AudioContext, stream: MediaStream): (n: number) => number[] {
  const node = ctx.createAnalyser();
  node.fftSize = 512;
  node.smoothingTimeConstant = 0.55;
  node.minDecibels = -85;
  node.maxDecibels = -25;
  ctx.createMediaStreamSource(stream).connect(node);
  const buf = new Uint8Array(node.frequencyBinCount);
  const hz = ctx.sampleRate / node.fftSize;
  return (n) => {
    node.getByteFrequencyData(buf);
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const lo = Math.max(1, Math.floor(150 * (4000 / 150) ** (i / n) / hz)), hi = Math.max(lo + 1, Math.floor(150 * (4000 / 150) ** ((i + 1) / n) / hz));
      let sum = 0;
      for (let b = lo; b < hi; b++) sum += buf[b]!;
      out.push(sum / (hi - lo) / 255);
    }
    return out;
  };
}

// How loud a stream is right now, 0 to 1: over the last 170 ms, a little more than the time between two readings, so a
// short sound between them is not missed.
function meterOf(ctx: AudioContext, stream: MediaStream): () => number {
  const node = ctx.createAnalyser();
  node.fftSize = 8192;
  ctx.createMediaStreamSource(stream).connect(node);
  const buf = new Float32Array(node.fftSize);
  return () => {
    node.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    return Math.sqrt(sum / buf.length);
  };
}

function whyNot(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found on this Mac.';
  if (name === 'SecurityError') return 'Voice needs this page opened fresh: close this tab and open Standup room again.';
  if (name === 'NotReadableError') return 'The microphone is in use or macOS did not let Lobby use it. Check System Settings › Privacy & Security › Microphone.';
  return 'The microphone is off for Standup room. Turn on “Use the microphone” and try again.';
}
