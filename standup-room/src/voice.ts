// The voice call: this Mac's microphone goes straight to every other person in the call, one connection each, and
// theirs come straight back. host.js only carries the short set-up messages that let two Macs find each other; no
// audio passes through it or through Lobby's relay. Works only on the full page, with "Use the microphone" on.

export type VoiceState = { on: boolean; quiet: boolean; problem: string; links: Map<number, RTCPeerConnectionState>; talking: Set<number> };
type Sig = Record<string, unknown>;
type Link = { pc: RTCPeerConnection; audio: HTMLAudioElement; early: RTCIceCandidateInit[]; meter?: () => number; stream?: MediaStream };

// Finds each Mac's public address so two of them can connect. The same public service Lobby's own direct
// connections use by default. It sees an address, never the audio.
const ICE: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const LOUD = 0.02;       // how loud counts as talking, 0 to 1
const RETRY_MS = 2500;

export class Voice {
  private mic: MediaStream | undefined;
  private ctx: AudioContext | undefined;
  private own: (() => number) | undefined;
  private links = new Map<number, Link>();
  private want = new Set<number>();
  private timer = 0;
  state: VoiceState = { on: false, quiet: false, problem: '', links: new Map(), talking: new Set() };

  constructor(private me: () => number, private send: (to: number, d: Sig) => void, private changed: () => void) {}

  /** Asks for the microphone and joins. Call it right after a click. */
  async join(): Promise<boolean> {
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
    try { this.ctx = new AudioContext(); this.own = meterOf(this.ctx, this.mic); } catch { /* no level meter: the call still works */ }
    this.state.on = true;
    this.state.quiet = false;
    this.timer = window.setInterval(() => this.listen(), 150);
    this.changed();
    return true;
  }

  leave() {
    clearInterval(this.timer);
    for (const p of [...this.links.keys()]) this.drop(p);
    this.want.clear();
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = undefined;
    void this.ctx?.close().catch(() => undefined);
    this.ctx = this.own = undefined;
    this.state = { on: false, quiet: false, problem: this.state.problem, links: new Map(), talking: new Set() };
    this.changed();
  }

  setQuiet(quiet: boolean) {
    if (!this.mic) return;
    this.mic.getAudioTracks().forEach((t) => { t.enabled = !quiet; });
    this.state.quiet = quiet;
    this.changed();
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
    for (const t of this.mic!.getAudioTracks()) pc.addTrack(t, this.mic!);
    pc.onicecandidate = (e) => { if (e.candidate) this.send(p, { ice: e.candidate.toJSON() as Sig }); };
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      link.stream = stream;
      audio.srcObject = stream;
      void audio.play().catch(() => undefined);
      if (this.ctx) try { link.meter = meterOf(this.ctx, stream); } catch { /* no meter for them */ }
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
    this.state.links.set(p, pc.connectionState);
    return link;
  }

  private async call(p: number) {
    const link = this.open(p);
    try {
      await link.pc.setLocalDescription(await link.pc.createOffer());
      this.send(p, { sdp: { type: 'offer', sdp: link.pc.localDescription!.sdp } });
    } catch { this.drop(p); }
  }

  private drop(p: number) {
    const link = this.links.get(p);
    if (!link) return;
    this.links.delete(p);
    link.pc.onicecandidate = link.pc.ontrack = link.pc.onconnectionstatechange = null;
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

// How loud a stream is right now, 0 to 1.
function meterOf(ctx: AudioContext, stream: MediaStream): () => number {
  const node = ctx.createAnalyser();
  node.fftSize = 512;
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
