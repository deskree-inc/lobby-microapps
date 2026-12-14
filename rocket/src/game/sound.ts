// The way out for the game's sound (audio.ts): one audio context, made with the page's sound; everything through one gain, 4 times what the sounds are written at, and a
// limiter after it, so the loud ones, an explosion, don't crack; and two seconds of white noise for whoever wants it.
// Muted is everything: what's sounding stops with it, in a fiftieth of a second so it doesn't click, and what's still
// going when it's put back on is heard again. The page keeps the choice (page.ts).

let on = true;
let ctx: AudioContext | null = null, out: GainNode | null = null, master: GainNode | null = null, hiss: AudioBuffer | null = null;

export function setSound(v: boolean) {
  on = v;
  if (ctx && master) { master.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.02); if (v && ctx.state === 'suspended') void ctx.resume(); }
  // (muted, and faded out: the whole of it stopped, not run on at no volume, which kept a core and the Mac's sound
  // busy for nothing. A sound asked for meanwhile isn't made at all, so none is waiting to go off when it's back)
  if (!v) setTimeout(() => { if (!on && ctx) void ctx.suspend(); }, 150);
}
export const soundOn = () => on;

// (the context, the way out and the noise: made quiet if it's muted, to be heard if it's unmuted)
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

// (the page out of sight: everything that's sounding held where it is, and let go again once it's back)
export function hold(held: boolean) {
  if (!ctx) return;
  if (held) void ctx.suspend(); else if (on) void ctx.resume();
}
