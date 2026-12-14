// Audio output for audio.ts: one AudioContext, a ×4 gain into a limiter so loud sounds like explosions don't clip,
// then a master gain used for muting, plus a shared 2 s white-noise buffer.
// Muting fades out over 20 ms to avoid a click. page.ts persists the choice.

let on = true;
let ctx: AudioContext | null = null, out: GainNode | null = null, master: GainNode | null = null, hiss: AudioBuffer | null = null;

export function setSound(v: boolean) {
  on = v;
  if (ctx && master) { master.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.02); if (v && ctx.state === 'suspended') void ctx.resume(); }
  // Once faded, suspend the context so a silent graph doesn't keep the CPU and audio device busy.
  if (!v) setTimeout(() => { if (!on && ctx) void ctx.suspend(); }, 150);
}
export const soundOn = () => on;

// Builds the audio graph on first use, silent if muted. Returns null if Web Audio is unavailable.
export function mixer() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -6; limit.knee.value = 6; limit.ratio.value = 12; limit.attack.value = 0.001; limit.release.value = 0.15;
      master = ctx.createGain(); master.gain.value = on ? 1 : 0;
      limit.connect(master); master.connect(ctx.destination);
      out = ctx.createGain(); out.gain.value = 4; out.connect(limit);
      hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (on && ctx.state === 'suspended') void ctx.resume();
    return out && hiss ? { c: ctx, out, hiss } : null;
  } catch { return null; }
}

// Pauses all audio while the page is hidden and resumes it when shown, unless muted.
export function hold(held: boolean) {
  if (!ctx) return;
  if (held) void ctx.suspend(); else if (on) void ctx.resume();
}
