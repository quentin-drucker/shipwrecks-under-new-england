// All sound is made here, nothing is sampled. Kept quiet on purpose.
let ctx, master, sea, wind, drain, drainGain, volume = .7, lastTick = 0;

function loop(seconds = 4) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0); let brown = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; brown = (brown + .03 * w) / 1.03; d[i] = brown * 2.4 + w * .12; }
  for (let i = 0; i < 4000; i++) d[i] = d[i] * (i / 4000) + d[d.length - 4000 + i] * (1 - i / 4000); // no click at the seam
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = seconds - 4000 / ctx.sampleRate; s.start(); return s;
}
function bed(type, freq, q, wobble, rate) {
  const s = loop(), f = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
  f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; l.frequency.value = rate; lg.gain.value = wobble; l.connect(lg).connect(f.frequency); l.start();
  s.connect(f).connect(g).connect(master); return g;
}
/** Browsers only allow sound after a click, so the first gesture calls this. */
export function wake() {
  if (ctx) { ctx.resume(); return; }
  ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination);
  sea = bed('lowpass', 420, .3, 190, .11); wind = bed('bandpass', 520, .9, 260, .07);
  drain = bed('bandpass', 300, 2.2, 120, 5.3); drainGain = bed('lowpass', 900, .5, 500, 2.1);
}
export function setVolume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, .05); }

/** full: 1 with the sea in, 0 bone dry. flow: how fast the water is moving, 0 to 1. */
export function ambience(full, flow, hidden) {
  if (!ctx) return; const t = ctx.currentTime, m = hidden ? 0 : 1;
  sea.gain.setTargetAtTime(m * .11 * full, t, .4); wind.gain.setTargetAtTime(m * .05 * (1 - full), t, .8);
  drain.gain.setTargetAtTime(m * .3 * flow, t, .12); drainGain.gain.setTargetAtTime(m * .07 * flow, t, .12);
}
function ring(freq, partials, gain, dur, when = 0) {
  if (!ctx) return; const t = ctx.currentTime + when;
  for (const [ratio, level, life] of partials) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = freq * ratio;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * level, t + .004); g.gain.exponentialRampToValueAtTime(1e-4, t + dur * life);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur * life + .05);
  }
}
/** A ship's bell: deeper wrecks ring lower. */
export const bell = depth => ring(880 / (1 + depth / 110), [[.5, .5, 1], [1, 1, .9], [1.19, .55, .7], [1.56, .3, .5], [2, .5, .45], [2.74, .28, .3], [4.1, .12, .15]], .1, 3.2);
export function tick() { if (!ctx || ctx.currentTime - lastTick < .045) return; lastTick = ctx.currentTime; ring(1300 + Math.random() * 1500, [[1, 1, 1], [2.7, .3, .4]], .012, .09); }
export const tap = () => ring(420, [[1, 1, 1], [2.4, .4, .5]], .035, .12);
export function thud() { if (!ctx) return; ring(58, [[1, 1, 1], [1.6, .5, .6]], .3, .9); }
export const horn = () => { ring(98, [[1, 1, 1], [2, .5, .9], [3, .25, .8]], .06, 2.4); ring(82, [[1, 1, 1], [2, .5, .9]], .06, 2.2, .5); };
