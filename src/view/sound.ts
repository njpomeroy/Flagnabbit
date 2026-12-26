/** Every sound is made on the spot with oscillators and noise. There are no audio files. */
let ctx: AudioContext | null = null;
let out: GainNode;
let noise: AudioBuffer;
let muted = false;
try { muted = localStorage.getItem('flagnabbit:mute') === '1'; } catch { /* fine */ }

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem('flagnabbit:mute', m ? '1' : '0'); } catch { /* fine */ }
  if (ctx) out.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.02);
}
/** Browsers only allow sound after a click or a key press. */
export function wakeSound() {
  if (ctx) { if (ctx.state === 'suspended') void ctx.resume(); return; }
  try {
    ctx = new AudioContext();
  } catch { return; }
  out = ctx.createGain();
  out.gain.value = muted ? 0 : 0.5;
  const squash = ctx.createDynamicsCompressor();
  out.connect(squash).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function tone(type: OscillatorType, from: number, to: number, len: number, vol = 0.3, wait = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + wait;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + len + 0.02);
}
function hiss(freq: number, to: number, len: number, vol = 0.3, wait = 0, q = 1, type: BiquadFilterType = 'bandpass') {
  if (!ctx) return;
  const t = ctx.currentTime + wait;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + len);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.5); s.stop(t + len + 0.02);
}
const chord = (notes: number[], gap: number, len: number, vol = 0.16, type: OscillatorType = 'triangle') => notes.forEach((n, i) => tone(type, n, n, len, vol, i * gap));

export const sound = {
  click: () => tone('triangle', 520, 700, 0.06, 0.12),
  hop: () => tone('sine', 260, 520, 0.09, 0.16),
  land: () => hiss(300, 90, 0.07, 0.18, 0, 0.7, 'lowpass'),
  dice: () => { for (let i = 0; i < 6; i++) hiss(2200 - i * 150, 900, 0.035, 0.22, 0.05 + i * 0.075 + i * i * 0.006, 3); },
  windup: () => tone('sawtooth', 120, 340, 0.22, 0.05),
  whoosh: () => hiss(500, 2400, 0.25, 0.16, 0, 1.4),
  hard: () => { hiss(900, 80, 0.22, 0.6, 0, 0.7, 'lowpass'); tone('square', 170, 45, 0.18, 0.22); },
  sharp: () => { hiss(6500, 2500, 0.16, 0.35, 0, 4); tone('sawtooth', 1500, 500, 0.12, 0.09); },
  energy: () => { tone('sawtooth', 1400, 110, 0.32, 0.17); tone('square', 700, 60, 0.3, 0.09); hiss(3000, 400, 0.25, 0.14); },
  mental: () => { tone('sine', 440, 880, 0.4, 0.2); tone('sine', 447, 700, 0.42, 0.2); },
  stun: () => chord([880, 1108, 1318, 1760], 0.055, 0.2, 0.12, 'sine'),
  miss: () => { hiss(1800, 300, 0.22, 0.2, 0, 1.2); tone('sine', 420, 190, 0.22, 0.12); },
  block: () => { tone('triangle', 1250, 1180, 0.28, 0.2); tone('triangle', 1870, 1800, 0.2, 0.1); },
  heal: () => chord([523, 659, 784, 1046], 0.06, 0.22, 0.13),
  pick: () => chord([660, 990], 0.07, 0.14, 0.15),
  drop: () => tone('triangle', 440, 200, 0.14, 0.16),
  flag: () => chord([392, 523, 659, 784], 0.075, 0.24, 0.17, 'square'),
  reveal: () => chord([311, 370, 466, 622], 0.05, 0.3, 0.12, 'sawtooth'),
  boom: () => { hiss(700, 40, 0.7, 0.9, 0, 0.6, 'lowpass'); tone('sine', 140, 28, 0.6, 0.5); },
  die: () => { chord([392, 349, 311, 233], 0.11, 0.24, 0.16, 'square'); hiss(1200, 100, 0.3, 0.25, 0, 0.8, 'lowpass'); },
  crate: () => { hiss(1500, 300, 0.12, 0.35, 0, 1.5); chord([523, 784, 1046, 1318], 0.06, 0.2, 0.13, 'square'); },
  turn: () => chord([392, 587], 0.1, 0.24, 0.15),
  poof: () => { hiss(900, 3000, 0.22, 0.18); tone('sine', 300, 1100, 0.2, 0.13); },
  slam: () => { hiss(500, 40, 0.5, 0.8, 0, 0.6, 'lowpass'); tone('square', 90, 30, 0.4, 0.3); },
  win: () => { chord([523, 659, 784, 1046, 784, 1046, 1318], 0.13, 0.34, 0.17, 'square'); chord([262, 330, 392, 523, 392, 523, 659], 0.13, 0.34, 0.12); },
};
