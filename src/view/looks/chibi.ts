/** Chibi anime: huge heads, painted eyes, wild hair, small bodies. */
import * as T from 'three';
import { BONE, GOLD, INK, Kit, gearShape } from '../kit';
import type { Figure, Look, Mood } from './look';

type V3 = [number, number, number];
const tone = (c: string, k: number) => '#' + (k < 0 ? new T.Color(c).multiplyScalar(1 + k) : new T.Color(c).lerp(new T.Color('#ffffff'), k)).getHexString();

/** Middle and size of every head. Faces are painted for this size. */
const Y = 0.62, R = 0.3;

interface Face {
  iris: string;
  brow: string;
  /** Brow tilt: above 0 is fierce, below 0 is worried. */
  tilt?: number;
  lashes?: boolean;
  /** How far the lids are down: 0 is wide awake. */
  lid?: number;
  mouth: 'grin' | 'smile' | 'cat' | 'fang' | 'open' | 'calm' | 'teeth' | 'none';
  blush?: string | null;
  /** Eyes that shine out of a dark face, for machines. */
  glow?: boolean;
  extra?: (g: CanvasRenderingContext2D) => void;
}
interface Kid { face: Face; tall: number; /** Heads that are not balls: moves the face. */ at?: { flat: [w: number, h: number, y: number, z: number] } }
type Build = (k: Kit, c: string) => Kid;

// ------------------------------------------------------------------ the face

const W = 512, H = 320;
function drawFace(f: Face, mood: Mood): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.lineCap = g.lineJoin = 'round';
  const line = f.glow ? f.iris : '#231a2c';
  const w = 51, h = 70, ey = 150, ex = 97;
  if (f.blush !== null && !f.glow) for (const s of [-1, 1]) {
    g.fillStyle = f.blush ?? '#ff8f8f';
    g.globalAlpha = 0.5;
    g.beginPath(); g.ellipse(W / 2 + s * 150, 224, 36, 19, 0, 0, 7); g.fill();
    g.globalAlpha = 0.75;
    g.strokeStyle = tone(f.blush ?? '#ff8f8f', -0.25); g.lineWidth = 5;
    for (const x of [-13, 0, 13]) { g.beginPath(); g.moveTo(W / 2 + s * 150 + x + 4, 216); g.lineTo(W / 2 + s * 150 + x - 4, 232); g.stroke(); }
    g.globalAlpha = 1;
  }
  for (const s of [-1, 1]) {
    g.save();
    g.translate(W / 2 + s * ex, ey);
    g.scale(s, 1);
    if (mood === 'dizzy') {
      g.strokeStyle = line; g.lineWidth = 9; g.beginPath();
      for (let i = 0; i < 60; i++) { const a = i * 0.27, r = 5 + i * 0.72; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.stroke();
    } else if (mood === 'shut') {
      g.strokeStyle = line; g.lineWidth = 13; g.beginPath(); g.moveTo(-w * 0.9, 12); g.quadraticCurveTo(0, 48, w, 8); g.stroke();
    } else if (f.glow) {
      const v = g.createRadialGradient(0, 0, 6, 0, 0, h);
      v.addColorStop(0, '#ffffff'); v.addColorStop(0.35, tone(f.iris, 0.35)); v.addColorStop(1, f.iris);
      g.fillStyle = v;
      g.beginPath(); g.moveTo(-w * 0.8, -h * 0.35); g.quadraticCurveTo(0, -h * 0.75 + (f.tilt ?? 0) * 20, w * 0.9, -h * 0.65 - (f.tilt ?? 0) * 12); g.quadraticCurveTo(w * 1.05, h * 0.6, 0, h * 0.72); g.quadraticCurveTo(-w, h * 0.6, -w * 0.8, -h * 0.35); g.fill();
    } else {
      const lid = f.lid ?? 0;
      const top = -h + lid * h * 1.25;
      const eye = () => {
        g.beginPath();
        g.moveTo(-w * 0.95, -h * 0.28 + lid * 24);
        g.bezierCurveTo(-w * 0.7, top, w * 0.55, top - 4, w, -h * 0.3 + lid * 16);
        g.bezierCurveTo(w * 1.02, h * 0.45, w * 0.62, h * 0.98, 0, h);
        g.bezierCurveTo(-w * 0.66, h * 0.98, -w * 0.98, h * 0.4, -w * 0.95, -h * 0.28 + lid * 24);
        g.closePath();
      };
      g.save();
      eye(); g.fillStyle = '#ffffff'; g.fill(); g.clip();
      const v = g.createLinearGradient(0, -h * 0.75, 0, h);
      v.addColorStop(0, tone(f.iris, -0.72)); v.addColorStop(0.42, tone(f.iris, -0.25)); v.addColorStop(0.75, f.iris); v.addColorStop(1, tone(f.iris, 0.55));
      g.fillStyle = v; g.beginPath(); g.ellipse(-3, 8, 38, 58, 0, 0, 7); g.fill();
      g.strokeStyle = tone(f.iris, -0.75); g.lineWidth = 5; g.stroke();
      g.fillStyle = '#17111f'; g.beginPath(); g.ellipse(-3, 6, 16, 27, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(40,40,90,0.28)'; g.fillRect(-w, top - 6, w * 2, 26);
      g.restore();
      // Highlights sit on the same side in both eyes, as if lit by one lamp.
      g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(-3 - 15 * s, -20 + lid * 22, 15, 18, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(-3 + 15 * s, 34, 8, 9, 0, 0, 7); g.fill();
      // The upper lid: thin at the nose, heavy at the outside.
      const y0 = -h * 0.28 + lid * 24, y1 = -h * 0.3 + lid * 16;
      g.fillStyle = line; g.beginPath();
      g.moveTo(-w * 1.02, y0 + 6);
      g.bezierCurveTo(-w * 0.78, top - 6, w * 0.55, top - 16, w * 1.2, y1 - 8);
      g.lineTo(w * 1.08, y1 + 20);
      g.bezierCurveTo(w * 0.62, top + 14, -w * 0.62, top + 9, -w * 0.9, y0 + 8);
      g.closePath(); g.fill();
      if (f.lashes) for (const [x, y, a] of [[w * 0.92, y1 - 14, -0.75], [w * 1.12, y1 + 4, -0.25]] as const) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(-6, -7); g.quadraticCurveTo(18, -9, 30, -14); g.quadraticCurveTo(18, 4, -4, 9); g.fill(); g.restore(); }
      g.strokeStyle = line; g.lineWidth = 4.5; g.beginPath(); g.moveTo(w * 0.72, h * 0.74); g.quadraticCurveTo(w * 0.3, h * 1.04, -w * 0.2, h * 1.02); g.stroke();
    }
    if (!f.glow) {
      const t = (f.tilt ?? 0) * 17;
      g.strokeStyle = f.brow; g.lineWidth = f.lashes ? 9 : 14;
      g.beginPath(); g.moveTo(-w * 0.75, -h - 22 + t); g.quadraticCurveTo(w * 0.15, -h - 40 - t * 0.2, w * 0.95, -h - 18 - t); g.stroke();
    }
    g.restore();
  }
  const mx = W / 2, my = 252;
  g.strokeStyle = line; g.lineWidth = 7;
  const open = (ww: number, hh: number, top: number) => { g.beginPath(); g.moveTo(mx - ww, my); g.quadraticCurveTo(mx, my + top, mx + ww, my); g.quadraticCurveTo(mx + ww * 0.7, my + hh, mx, my + hh); g.quadraticCurveTo(mx - ww * 0.7, my + hh, mx - ww, my); g.closePath(); };
  if (mood === 'dizzy' && !f.glow) { g.beginPath(); for (let i = 0; i <= 6; i++) g.lineTo(mx - 36 + i * 12, my + 14 + (i % 2 ? -8 : 8)); g.stroke(); return c; }
  switch (f.mouth) {
    case 'grin': case 'open': case 'fang': {
      const [ww, hh] = f.mouth === 'open' ? [26, 46] : [44, 42];
      open(ww, hh, 8); g.fillStyle = '#7a1f33'; g.fill(); g.save(); g.clip();
      g.fillStyle = '#ff8b8b'; g.beginPath(); g.ellipse(mx, my + hh + 4, ww * 0.7, hh * 0.45, 0, 0, 7); g.fill();
      if (f.mouth === 'grin') { g.fillStyle = '#fff'; g.fillRect(mx - ww, my - 6, ww * 2, 17); }
      if (f.mouth === 'fang') { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(mx + 14, my - 2); g.lineTo(mx + 22, my + 20); g.lineTo(mx + 32, my - 4); g.fill(); }
      g.restore(); open(ww, hh, 8); g.stroke(); break;
    }
    case 'teeth': g.beginPath(); g.roundRect(mx - 52, my - 8, 104, 38, 12); g.fillStyle = '#fff'; g.fill(); g.stroke(); g.lineWidth = 4; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(mx + i * 19, my - 6); g.lineTo(mx + i * 19, my + 28); g.stroke(); } g.beginPath(); g.moveTo(mx - 50, my + 11); g.lineTo(mx + 50, my + 11); g.stroke(); g.fillStyle = GOLD; g.fillRect(mx + 21, my - 4, 15, 13); break;
    case 'cat': g.beginPath(); g.moveTo(mx - 30, my); g.quadraticCurveTo(mx - 15, my + 19, mx, my + 2); g.quadraticCurveTo(mx + 15, my + 19, mx + 30, my); g.stroke(); break;
    case 'smile': g.beginPath(); g.moveTo(mx - 30, my); g.quadraticCurveTo(mx, my + 27, mx + 30, my); g.stroke(); break;
    case 'calm': g.beginPath(); g.moveTo(mx - 17, my + 6); g.quadraticCurveTo(mx, my + 15, mx + 17, my + 6); g.stroke(); break;
    case 'none': break;
  }
  f.extra?.(g);
  return c;
}

// ------------------------------------------------------------- shared pieces

const head = (k: Kit, skin: string, ears = true) => {
  k.ball(R, skin, { at: [0, Y, 0], size: [1.02, 0.94, 0.96] });
  if (ears) for (const s of [-1, 1]) k.ball(0.055, skin, { at: [s * 0.3, Y - 0.045, -0.01], size: [0.6, 1.1, 1] });
};
interface Wear { top: string; legs: string; shoes: string; sleeve?: string; hand: string; /** Where the hands are: left, then right. */ hands?: [V3, V3]; wide?: number }
const HANG: [V3, V3] = [[-0.215, 0.2, 0.05], [0.215, 0.2, 0.05]];
const arms = (k: Kit, sleeve: string, hand: string, at: [V3, V3] = HANG, thick = 0.047, w = 0.115) => at.forEach(([x, y, z], i) => {
  const s = i ? 1 : -1;
  k.limb([[s * w, 0.335, 0], [s * w + (x - s * w) * 0.6, 0.335 + (y - 0.335) * 0.42, z * 0.35], [x, y, z]], [thick * 0.85, thick, thick * 1.2], sleeve);
  k.ball(thick * 1.12, hand, { at: [x + (x - s * w) * 0.16, y + (y - 0.335) * 0.16, z + 0.01] });
});
const kid = (k: Kit, o: Wear) => {
  const w = o.wide ?? 1;
  for (const s of [-1, 1]) {
    k.limb([[s * 0.062 * w, 0.17, 0], [s * 0.072 * w, 0.06, 0]], [0.06 * w, 0.055 * w], o.legs);
    k.ball(0.068, o.shoes, { at: [s * 0.075 * w, 0.045, 0.028], size: [1, 0.72, 1.4] });
  }
  k.lathe([[0, 0.12], [0.115 * w, 0.125], [0.135 * w, 0.17], [0.12 * w, 0.27], [0.085, 0.365], [0, 0.385]], o.top);
  arms(k, o.sleeve ?? o.top, o.hand, o.hands, 0.047 * (0.5 + w / 2), 0.1 * w);
};
const robe = (k: Kit, color: string, wide = 0.2) => k.lathe([[0, 0.01], [wide, 0.015], [wide + 0.012, 0.04], [wide * 0.72, 0.18], [0.115, 0.3], [0.08, 0.375], [0, 0.385]], color);
/** The back and top of a head of hair. The face stays free. */
const cap = (k: Kit, color: string, big = 1, back = 0.05) => k.ball(R * 1.07 * big, color, { at: [0, Y + 0.045, -back], size: [1.02, 0.98, 0.98] });
/** One strand on the head: starts at an angle round the face (0 is the middle) and a height, and ends at `to`. */
const strand = (k: Kit, color: string, from: V3, mid: V3, to: V3, r = 0.075, flat = 0.55) => k.limb([from, mid, to], [r * 0.75, r, 0.006], color, { flat, sides: 8, rings: 6 });
/** A fringe. Every number is where a tip ends, from left to right, and how low. */
const fringe = (k: Kit, color: string, tips: [x: number, drop: number][], r = 0.078) => {
  for (const [x, d] of tips) strand(k, color, [x * 0.45, Y + 0.3, 0.06], [x * 0.9, Y + 0.225, 0.235 - Math.abs(x) * 0.25], [x * 1.12, Y + 0.17 - d, 0.3 - x * x * 1.6], r, 0.42);
};
const sides = (k: Kit, color: string, drop: number, r = 0.07, z = 0.09) => { for (const s of [-1, 1]) strand(k, color, [s * 0.22, Y + 0.2, 0.08], [s * 0.315, Y + 0.02, z], [s * 0.285, Y - drop, z + 0.03], r, 0.6); };
const shine = (k: Kit, color: string, y = 0.19, r = 0.268) => k.ringOf(r, 0.012, color, { at: [0, Y + y, -0.035], turn: [Math.PI / 2 - 0.28, 0, 0], size: [1.02, 1, 0.8] }, Math.PI * 2);
const bow = (k: Kit, color: string, y = 0.35, z = 0.1) => { for (const s of [-1, 1]) k.cone(0.045, 0.085, color, { at: [s * 0.045, y, z], turn: [0, 0, s * Math.PI / 2], size: [1, 1, 0.6] }); k.ball(0.02, color, { at: [0, y, z + 0.01] }); };
const bolt = (s: T.Shape) => { s.moveTo(0.02, 0.13); s.lineTo(-0.07, -0.02); s.lineTo(-0.005, -0.02); s.lineTo(-0.03, -0.13); s.lineTo(0.07, 0.03); s.lineTo(0.005, 0.03); s.closePath(); };

// ---------------------------------------------------------------- the heroes

const KIDS: Record<string, Build> = {
  Stoke: (k, c) => {
    const skin = '#FFDCBD', hot = '#FF7A1A', tip = '#FFC533';
    kid(k, { top: c, legs: '#3A2233', shoes: BONE, hand: skin, hands: [[-0.2, 0.2, 0.08], [0.25, 0.42, 0.08]] });
    k.tube(0.135, 0.13, 0.035, GOLD, { at: [0, 0.17, 0] }).ringOf(0.09, 0.034, GOLD, { at: [0, 0.36, 0], turn: [Math.PI / 2, 0, 0] });
    k.limb([[0.05, 0.36, -0.08], [0.13, 0.3, -0.2], [0.08, 0.16, -0.3], [0.17, 0.1, -0.36]], [0.03, 0.045, 0.045, 0.012], GOLD, { flat: 0.4 });
    head(k, skin); cap(k, hot);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.3, x = Math.cos(a), z = Math.sin(a); strand(k, i % 3 === 1 ? tip : hot, [x * 0.16, Y + 0.22, z * 0.15 - 0.04], [x * 0.25, Y + 0.38, z * 0.22 - 0.05], [x * 0.19 + 0.03, Y + 0.56 + (i % 2) * 0.06, z * 0.17 - 0.09], 0.095, 0.8); }
    strand(k, tip, [0, Y + 0.24, -0.02], [-0.04, Y + 0.48, -0.03], [0.07, Y + 0.74, -0.07], 0.12, 0.9);
    fringe(k, hot, [[-0.2, 0.1], [-0.07, 0.07], [0.09, 0.12], [0.21, 0.06]]); sides(k, hot, 0.02, 0.055);
    return { face: { iris: '#E8791B', brow: '#A63A0C', tilt: 0.7, mouth: 'grin' }, tall: 1.34 };
  },
  'Auntie Ash': (k, c) => {
    const skin = '#C98A5E', hair = '#D8DCEB';
    robe(k, c, 0.215); k.tube(0.135, 0.15, 0.085, GOLD, { at: [0, 0.225, 0] }).box(0.1, 0.1, 0.06, tone(c, -0.45), { at: [0, 0.225, -0.15] });
    k.ringOf(0.2, 0.014, GOLD, { at: [0, 0.055, 0], turn: [Math.PI / 2, 0, 0] });
    arms(k, c, skin, [[-0.19, 0.2, 0.1], [0.2, 0.24, 0.11]], 0.056);
    k.box(0.13, 0.1, 0.07, '#5B2A3C', { at: [0.235, 0.13, 0.13] }, 0.03).ringOf(0.042, 0.01, GOLD, { at: [0.235, 0.195, 0.13] });
    head(k, skin); cap(k, hair); shine(k, '#ffffff');
    k.ball(0.145, hair, { at: [0, Y + 0.39, -0.06] }).ringOf(0.1, 0.03, c, { at: [0, Y + 0.3, -0.055], turn: [Math.PI / 2, 0, 0] });
    k.limb([[-0.24, Y + 0.46, -0.05], [0.24, Y + 0.33, -0.05]], [0.013, 0.013], GOLD).ball(0.036, c, { at: [-0.25, Y + 0.465, -0.05] });
    for (const s of [-1, 1]) strand(k, hair, [s * 0.02, Y + 0.31, 0.08], [s * 0.19, Y + 0.22, 0.2], [s * 0.3, Y + 0.02, 0.12], 0.085, 0.45);
    for (const s of [-1, 1]) k.ringOf(0.098, 0.011, GOLD, { at: [s * 0.107, Y - 0.018, 0.29], turn: [0, s * 0.36, 0] });
    k.limb([[-0.02, Y, 0.31], [0.02, Y, 0.31]], [0.009, 0.009], GOLD);
    return { face: { iris: '#B33A2E', brow: '#9BA0B8', tilt: -0.4, lid: 0.22, lashes: true, mouth: 'smile', extra: (g) => { g.strokeStyle = 'rgba(90,40,30,0.55)'; g.lineWidth = 4; for (const s of [-1, 1]) for (const d of [0, 12]) { g.beginPath(); g.moveTo(256 + s * 172, 168 + d); g.lineTo(256 + s * 196, 164 + d * 1.6); g.stroke(); } } }, tall: 1.2 };
  },
  Clinker: (k, c) => {
    const iron = '#626A8C', deep = '#3E4463';
    for (const s of [-1, 1]) k.tube(0.068, 0.085, 0.15, deep, { at: [s * 0.085, 0.08, 0] }).box(0.15, 0.075, 0.19, iron, { at: [s * 0.088, 0.04, 0.025] }, 0.03);
    k.lathe([[0, 0.11], [0.15, 0.115], [0.185, 0.18], [0.175, 0.3], [0.1, 0.38], [0, 0.39]], iron).box(0.17, 0.11, 0.05, '#FF9B2E', { at: [0, 0.235, 0.16] }, 0.02);
    for (const x of [-0.05, 0, 0.05]) k.box(0.02, 0.125, 0.03, INK, { at: [x, 0.235, 0.182] }, 0.006);
    arms(k, deep, c, [[-0.27, 0.2, 0.08], [0.27, 0.2, 0.08]], 0.06, 0.15);
    k.ball(0.085, c, { at: [-0.295, 0.17, 0.09] }).ball(0.085, c, { at: [0.295, 0.17, 0.09] });
    k.ball(R * 0.98, '#191526', { at: [0, Y, 0], size: [1, 0.95, 0.96] });
    k.add(new T.SphereGeometry(R * 1.12, 28, 16, 0, Math.PI * 2, 0, 1.18), iron, { at: [0, Y - 0.005, -0.015] }).ringOf(R * 1.045, 0.034, c, { at: [0, Y + 0.12, -0.015], turn: [Math.PI / 2, 0, 0] });
    k.add(new T.SphereGeometry(R * 1.1, 28, 16, Math.PI - 0.62, Math.PI + 1.24, 1.1, 1.35), iron, { at: [0, Y, -0.012] });
    for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + ((i - 3) / 3) * 1.15; k.ball(0.021, GOLD, { at: [Math.cos(a) * 0.335, Y + 0.12, -Math.sin(a) * 0.335 - 0.015] }); }
    k.limb([[0, Y + 0.32, 0.16], [0, Y + 0.44, 0.02], [0, Y + 0.4, -0.18], [0, Y + 0.18, -0.36]], [0.03, 0.075, 0.085, 0.02], c, { flat: 0.55 });
    k.tube(0.058, 0.07, 0.17, deep, { at: [0.2, Y + 0.31, -0.08], turn: [0, 0, -0.25] }).ringOf(0.06, 0.02, INK, { at: [0.222, Y + 0.395, -0.08], turn: [Math.PI / 2, 0.25, 0] });
    return { face: { iris: '#FFB02E', brow: INK, tilt: 0.9, mouth: 'none', glow: true }, tall: 1.18 };
  },
  Burl: (k, c) => {
    const wood = '#C48D5C', bark = '#7A4E2D';
    for (const s of [-1, 1]) k.tube(0.065, 0.085, 0.15, bark, { at: [s * 0.08, 0.075, 0] }).ball(0.075, bark, { at: [s * 0.085, 0.04, 0.035], size: [1, 0.65, 1.35] });
    k.tube(0.13, 0.165, 0.27, bark, { at: [0, 0.255, 0] }, 14); for (const y of [0.18, 0.26]) k.ringOf(0.152, 0.012, '#5C381F', { at: [0, y, 0], turn: [Math.PI / 2, 0, 0] });
    k.sheet((u, v) => { const a = (u - 0.5) * 5, r = 0.14 + v * 0.05; return [Math.sin(a) * r, 0.37 - v * 0.13 - (Math.round(u * 12) % 2) * 0.05 * v, Math.cos(a) * r]; }, c, 0.025, 12, 3);
    arms(k, bark, c, [[-0.26, 0.21, 0.08], [0.26, 0.21, 0.08]], 0.06, 0.13);
    head(k, wood);
    cap(k, c); for (const [x, y, z, r] of [[-0.2, 0.25, 0.09, 0.105], [0, 0.32, 0.1, 0.12], [0.2, 0.25, 0.09, 0.105], [-0.29, 0.1, 0, 0.1], [0.29, 0.1, 0, 0.1], [-0.12, 0.35, -0.1, 0.13], [0.14, 0.34, -0.1, 0.13], [0, 0.2, -0.27, 0.14]] as const) k.ball(r, r > 0.115 ? tone(c, 0.12) : c, { at: [x, Y + y, z] });
    for (const s of [-1, 1]) {
      k.limb([[s * 0.13, Y + 0.3, -0.03], [s * 0.25, Y + 0.45, -0.03], [s * 0.24, Y + 0.6, -0.04]], [0.034, 0.028, 0.014], bark).limb([[s * 0.24, Y + 0.43, -0.03], [s * 0.36, Y + 0.5, 0]], [0.024, 0.012], bark);
      k.ball(0.055, tone(c, 0.25), { at: [s * 0.375, Y + 0.53, 0], size: [1.2, 0.7, 0.8] });
      strand(k, c, [s * 0.24, Y - 0.04, 0.14], [s * 0.2, Y - 0.2, 0.2], [s * 0.07, Y - 0.32, 0.17], 0.09, 0.8);
    }
    strand(k, tone(c, 0.12), [0, Y - 0.2, 0.2], [0, Y - 0.29, 0.21], [0, Y - 0.39, 0.15], 0.1, 0.8);
    return { face: { iris: '#4E8E2F', brow: '#4C2F18', tilt: 0.45, mouth: 'smile', blush: '#e06a4a' }, tall: 1.22 };
  },
  Dollop: (k, c) => {
    const skin = '#FFE9D6', hair = '#F2C9A0';
    kid(k, { top: BONE, legs: skin, shoes: c, hand: skin, sleeve: BONE });
    k.lathe([[0.1, 0.25], [0.19, 0.12], [0.2, 0.1], [0.12, 0.14]], c); bow(k, c, 0.345, 0.095);
    head(k, skin); cap(k, hair);
    fringe(k, hair, [[-0.22, 0.12], [-0.12, 0.11], [0, 0.1], [0.12, 0.11], [0.22, 0.12]], 0.08); sides(k, hair, 0.22, 0.1, 0.05);
    k.lathe([[0, 0.2], [0.33, 0.17], [0.46, 0.13], [0.475, 0.17], [0.42, 0.32], [0.27, 0.46], [0, 0.52]], c, { at: [0, Y, -0.03], turn: [-0.1, 0, 0] });
    for (const [a, q, y, r] of [[1.57, 0.33, 0.43, 0.085], [0.6, 0.38, 0.36, 0.06], [2.55, 0.385, 0.35, 0.065], [3.6, 0.36, 0.38, 0.08], [4.7, 0.34, 0.4, 0.09], [5.7, 0.36, 0.38, 0.075], [1.2, 0.08, 0.525, 0.07]] as const) k.ball(r, BONE, { at: [Math.cos(a) * q, Y + y - Math.sin(a) * 0.035, Math.sin(a) * q - 0.03], size: [1, 0.5, 1] });
    return { face: { iris: '#3AA35A', brow: '#C08A5A', tilt: -0.5, lashes: true, mouth: 'cat' }, tall: 1.16 };
  },
  Fenwick: (k, c) => {
    const skin = '#FFE0BF', hair = '#2E8F57', shell = '#D98B3A';
    kid(k, { top: '#F5E6BE', legs: '#6B4326', shoes: '#6B4326', hand: skin, sleeve: tone(c, 0.1) });
    k.ringOf(0.095, 0.042, c, { at: [0, 0.36, 0], turn: [Math.PI / 2, 0, 0] }).limb([[0.05, 0.35, 0.09], [0.09, 0.25, 0.15], [0.07, 0.16, 0.16]], [0.032, 0.038, 0.03], c, { flat: 0.45 });
    // The shell: one coil that winds in on itself.
    const coil: V3[] = Array.from({ length: 15 }, (_, i) => { const a = i * 0.62, q = 0.15 * (1 - i / 17); return [Math.sin(i) * 0.004 + (i / 15) * 0.03, 0.265 + Math.sin(a) * q, -0.23 + Math.cos(a) * q]; });
    for (const s of [-1, 1]) k.limb(coil.map(([x, y, z]) => [s * (0.035 + x * 2), y, z]), [0.075, 0.07, 0.06, 0.045, 0.02], shell, { rings: 3 });
    k.limb([[-0.08, 0.35, 0.07], [-0.1, 0.25, -0.05]], [0.018, 0.018], '#6B4326').limb([[0.08, 0.35, 0.07], [0.1, 0.25, -0.05]], [0.018, 0.018], '#6B4326');
    head(k, skin); cap(k, hair); shine(k, tone(hair, 0.4));
    fringe(k, hair, [[-0.24, 0.12], [-0.13, 0.16], [0.01, 0.1], [0.2, 0.05]], 0.085); sides(k, hair, 0.05, 0.06);
    for (const [x, y, z] of [[-0.2, 0.02, -0.4], [0.02, -0.05, -0.45], [0.22, 0.03, -0.38]] as const) strand(k, hair, [x * 0.8, Y + 0.15, -0.22], [x, Y + 0.05, -0.33], [x * 1.1, Y - 0.12 + y, z], 0.1, 0.7);
    for (const s of [-1, 1]) k.limb([[s * 0.09, Y + 0.3, 0.05], [s * 0.13, Y + 0.46, 0.1], [s * 0.19, Y + 0.58, 0.09]], [0.019, 0.015, 0.013], tone(c, 0.35)).ball(0.05, GOLD, { at: [s * 0.195, Y + 0.6, 0.09] });
    return { face: { iris: '#9A6A1E', brow: '#1E6B3E', tilt: -0.2, lid: 0.3, mouth: 'calm' }, tall: 1.27 };
  },
  'Professor Oops': (k, c) => {
    const skin = '#FFD9B8', hair = '#EEF1FB';
    kid(k, { top: c, legs: '#2B2F52', shoes: '#2B2F52', hand: '#F08A3C', sleeve: '#FFFFFF', hands: [[-0.22, 0.19, 0.05], [0.24, 0.39, 0.1]] });
    k.sheet((u, v) => { const a = 0.55 + u * (Math.PI * 2 - 1.1), r = 0.1 + v * 0.105; return [Math.sin(a) * r, 0.37 - v * 0.29, Math.cos(a) * r]; }, '#FFFFFF', 0.022, 20, 5);
    k.box(0.045, 0.13, 0.02, GOLD, { at: [0, 0.29, 0.125], turn: [-0.18, 0, 0] }, 0.01);
    k.shape(gearShape(0.075, 8), 0.03, GOLD, { at: [0.29, 0.47, 0.12] });
    head(k, skin); cap(k, hair, 0.98, 0.07);
    for (const s of [-1, 1]) for (const [y, dx, dy, r] of [[0.02, 0.2, -0.08, 0.1], [0.1, 0.26, 0.06, 0.115], [0.2, 0.19, 0.19, 0.11]] as const) strand(k, hair, [s * 0.2, Y + y, -0.05], [s * (0.27 + dx * 0.4), Y + y + dy * 0.25, -0.04], [s * (0.27 + dx), Y + y + dy, -0.07], r, 0.8);
    for (const x of [-0.1, 0.02, 0.13]) strand(k, hair, [x, Y + 0.27, -0.03], [x * 1.3, Y + 0.42, -0.02], [x * 1.9 + 0.03, Y + 0.54, 0.02], 0.085, 0.8);
    fringe(k, hair, [[-0.17, 0.02], [0.16, 0]], 0.06);
    k.ringOf(0.29, 0.024, '#2B2F52', { at: [0, Y + 0.17, -0.01], turn: [Math.PI / 2 - 0.16, 0, 0] });
    for (const s of [-1, 1]) k.tube(0.085, 0.092, 0.06, GOLD, { at: [s * 0.098, Y + 0.2, 0.24], turn: [1.1, 0, -s * 0.3] }).tube(0.064, 0.064, 0.068, '#7FD4FF', { at: [s * 0.099, Y + 0.202, 0.243], turn: [1.1, 0, -s * 0.3] });
    return { face: { iris: '#2F7DF6', brow: '#C2C8DE', tilt: -0.9, mouth: 'open', extra: (g) => { g.fillStyle = 'rgba(40,36,60,0.4)'; g.beginPath(); g.ellipse(392, 196, 20, 11, 0.5, 0, 7); g.fill(); } }, tall: 1.2 };
  },
  Flask: (k, c) => {
    const skin = '#FFE6D8', hair = tone(c, 0.16);
    kid(k, { top: '#E9F4FF', legs: '#E9F4FF', shoes: c, hand: skin, sleeve: '#E9F4FF', hands: [[-0.22, 0.27, 0.09], [0.22, 0.27, 0.09]] });
    k.lathe([[0.085, 0.33], [0.13, 0.25], [0.235, 0.12], [0.235, 0.085], [0.14, 0.09]], c); bow(k, GOLD, 0.35, 0.09);
    for (const [x, y] of [[-0.09, 0.17], [0.05, 0.2], [0.11, 0.14]] as const) k.ball(0.02, '#CFE9FF', { at: [x, y, 0.2 - (y - 0.12) * 0.8] });
    head(k, skin); cap(k, hair); shine(k, '#E9F4FF');
    fringe(k, hair, [[-0.23, 0.14], [-0.11, 0.09], [0.02, 0.13], [0.14, 0.08], [0.24, 0.14]], 0.082);
    for (const s of [-1, 1]) {
      k.ringOf(0.055, 0.026, GOLD, { at: [s * 0.29, Y + 0.17, -0.08], turn: [0, 0.4 * s, 0.9 * s] });
      k.limb([[s * 0.3, Y + 0.17, -0.08], [s * 0.46, Y + 0.12, -0.1], [s * 0.48, Y - 0.14, -0.08], [s * 0.4, Y - 0.34, -0.02]], [0.05, 0.1, 0.115, 0.03], hair, { flat: 0.85 });
      k.ball(0.036, tone(c, 0.55), { at: [s * 0.37, Y - 0.42, 0] });
    }
    k.tube(0.1, 0.085, 0.13, '#C98F54', { at: [0.05, Y + 0.38, -0.03], turn: [0, 0, -0.16] }).ringOf(0.088, 0.018, '#A46E3A', { at: [0.042, Y + 0.325, -0.03], turn: [Math.PI / 2, 0.16, 0] });
    return { face: { iris: '#1F6BE0', brow: tone(c, -0.2), tilt: -0.3, lashes: true, mouth: 'open' }, tall: 1.14 };
  },
  Bit: (k, c) => {
    const steel = '#A9B4DA';
    for (const s of [-1, 1]) k.tube(0.045, 0.045, 0.12, steel, { at: [s * 0.075, 0.1, 0] }).box(0.12, 0.08, 0.18, c, { at: [s * 0.08, 0.042, 0.02] }, 0.035);
    k.box(0.27, 0.22, 0.21, c, { at: [0, 0.25, 0] }, 0.07).box(0.12, 0.07, 0.02, GOLD, { at: [0, 0.27, 0.105] }, 0.01).ball(0.016, '#FF6A5A', { at: [-0.03, 0.2, 0.108] }).ball(0.016, '#7CF29A', { at: [0.03, 0.2, 0.108] });
    arms(k, steel, BONE, [[-0.24, 0.21, 0.06], [0.24, 0.37, 0.09]], 0.036, 0.14);
    k.tube(0.05, 0.05, 0.06, steel, { at: [0, 0.375, 0] });
    k.box(0.66, 0.52, 0.5, BONE, { at: [0, Y + 0.03, 0] }, 0.15).box(0.54, 0.38, 0.06, '#141832', { at: [0, Y + 0.025, 0.235] }, 0.1);
    for (const s of [-1, 1]) k.tube(0.1, 0.1, 0.07, c, { at: [s * 0.35, Y + 0.03, 0], turn: [0, 0, Math.PI / 2] }).tube(0.05, 0.05, 0.09, GOLD, { at: [s * 0.36, Y + 0.03, 0], turn: [0, 0, Math.PI / 2] });
    k.box(0.36, 0.05, 0.3, c, { at: [0, Y + 0.29, 0] }, 0.02).limb([[0.08, Y + 0.3, 0], [0.1, Y + 0.42, 0], [0.16, Y + 0.5, 0]], [0.016, 0.014, 0.012], steel).ball(0.055, c, { at: [0.17, Y + 0.53, 0] });
    return { face: { iris: '#4FE0FF', brow: INK, mouth: 'cat', glow: true }, tall: 1.18, at: { flat: [0.56, 0.35, Y + 0.03, 0.272] } };
  },
  Zip: (k, c) => {
    const skin = '#9A6240';
    kid(k, { top: c, legs: INK, shoes: c, hand: INK, hands: [[-0.23, 0.29, 0.13], [0.23, 0.22, -0.1]] });
    k.shape(bolt, 0.02, INK, { at: [0, 0.255, 0.132], turn: [-0.12, 0, 0], size: 0.62 });
    k.ringOf(0.095, 0.036, INK, { at: [0, 0.36, 0], turn: [Math.PI / 2, 0, 0] });
    for (const s of [-1, 1]) k.limb([[s * 0.04, 0.36, -0.09], [s * 0.1, 0.33, -0.25], [s * 0.05, 0.27, -0.38], [s * 0.15, 0.25, -0.5]], [0.028, 0.045, 0.045, 0.012], INK, { flat: 0.35 });
    head(k, skin);
    k.add(new T.SphereGeometry(R * 1.13, 30, 16, 0, Math.PI * 2, 0, 1.2), c, { at: [0, Y - 0.005, -0.02] }).add(new T.SphereGeometry(R * 1.11, 30, 16, Math.PI - 0.42, Math.PI + 0.84, 1.1, 1.2), c, { at: [0, Y, -0.018] });
    k.ringOf(R * 1.075, 0.022, INK, { at: [0, Y + 0.108, -0.02], turn: [Math.PI / 2, 0, 0] });
    for (const x of [-0.05, 0.05]) k.limb([[x, Y + 0.24, 0.24], [x, Y + 0.34, 0.02], [x, Y + 0.26, -0.22], [x, Y + 0.02, -0.355]], [0.018, 0.02, 0.02, 0.016], INK, { flat: 0.6 });
    k.box(0.5, 0.15, 0.07, INK, { at: [0, Y + 0.2, 0.26], turn: [-0.62, 0, 0] }, 0.06).box(0.42, 0.095, 0.05, '#FF8A3D', { at: [0, Y + 0.21, 0.283], turn: [-0.62, 0, 0] }, 0.045);
    for (const s of [-1, 1]) k.shape(bolt, 0.03, BONE, { at: [s * 0.36, Y + 0.17, -0.09], turn: [0, s * 1.35, s * 0.1], size: 1.5 });
    return { face: { iris: '#E09A10', brow: '#3A2010', tilt: 0.6, mouth: 'fang', blush: '#c4553c' }, tall: 1.1 };
  },
  Tizzy: (k, c) => {
    const skin = '#FFD3AE', hair = '#FFAE1F';
    for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) k.ringOf(0.052, 0.014, i % 2 ? '#C9D0E6' : '#8E98BE', { at: [s * 0.075, 0.075 + i * 0.03, 0], turn: [Math.PI / 2 + 0.15, 0, 0] }); k.ball(0.07, '#E9573F', { at: [s * 0.078, 0.042, 0.03], size: [1, 0.7, 1.5] }); }
    k.lathe([[0, 0.16], [0.17, 0.165], [0.18, 0.2], [0.12, 0.29], [0.085, 0.365], [0, 0.385]], c); for (const [y, col] of [[0.31, '#E9573F'], [0.25, '#2FA6F6']] as const) k.ball(0.024, col, { at: [0, y, 0.115 + (0.31 - y) * 0.4] });
    k.sheet((u, v) => { const a = u * Math.PI * 2, r = 0.075 + v * 0.085; return [Math.sin(a) * r, 0.385 - v * 0.02 + Math.sin(a * 7) * 0.012 * v, Math.cos(a) * r]; }, BONE, 0.016, 42, 2);
    arms(k, c, skin, [[-0.25, 0.4, 0.07], [0.25, 0.4, 0.07]]);
    head(k, skin); cap(k, hair, 0.97);
    for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); if (z > 0.75) continue; k.ball(0.105, i % 2 ? hair : tone(hair, 0.22), { at: [x * 0.27, Y + 0.2 + (i % 2) * 0.05, z * 0.25 - 0.05] }); }
    for (const [x, y, z] of [[-0.14, 0.27, 0.17], [0, 0.3, 0.19], [0.14, 0.27, 0.17]] as const) k.ball(0.082, x ? hair : tone(hair, 0.22), { at: [x, Y + y, z] });
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.ringOf(0.075 - i * 0.007, 0.028, i % 2 ? c : hair, { at: [s * (0.33 + i * 0.03), Y + 0.27 - i * 0.075, -0.06], turn: [Math.PI / 2, s * 0.35, 0] });
    k.ball(0.036, '#E9573F', { at: [0, Y - 0.055, 0.3] });
    return { face: { iris: '#D6408F', brow: '#C2700E', tilt: -0.6, lashes: true, mouth: 'open' }, tall: 1.05 };
  },
  Volta: (k, c) => {
    const skin = '#FFE0C6', cyan = '#6FE9FF';
    kid(k, { top: '#23264A', legs: '#23264A', shoes: c, hand: c, sleeve: '#23264A', hands: [[-0.21, 0.19, 0.05], [0.25, 0.42, 0.06]] });
    for (const y of [0.17, 0.235]) k.tube(0.138 - (y - 0.17) * 0.2, 0.14 - (y - 0.17) * 0.2, 0.026, c, { at: [0, y, 0] });
    k.shape(bolt, 0.02, c, { at: [0, 0.31, 0.105], turn: [-0.3, 0, 0], size: 0.42 });
    head(k, skin); cap(k, c); shine(k, '#FFF3C2');
    fringe(k, c, [[-0.24, 0.16], [-0.14, 0.08], [-0.01, 0.15], [0.12, 0.07], [0.23, 0.15]], 0.084); sides(k, c, 0.16, 0.06);
    for (const s of [-1, 1]) {
      k.ball(0.062, cyan, { at: [s * 0.27, Y + 0.25, -0.08] }).ringOf(0.062, 0.018, '#23264A', { at: [s * 0.29, Y + 0.26, -0.08], turn: [0, 1.2 * s, 0] });
      // Tails that zigzag like lightning.
      const p: V3[] = [[0.31, 0.27, -0.09], [0.52, 0.24, -0.12], [0.42, 0.08, -0.13], [0.6, 0.0, -0.15], [0.47, -0.16, -0.15], [0.62, -0.34, -0.16]];
      for (let i = 0; i < 5; i++) k.limb([p[i]!, p[i + 1]!].map(([x, y, z]) => [s * x, Y + y, z] as V3), [[0.06, 0.1], [0.095, 0.085], [0.09, 0.07], [0.075, 0.055], [0.06, 0.006]][i]!, c, { flat: 0.55, sides: 6, rings: 3 });
    }
    return { face: { iris: '#19B4DC', brow: '#B98208', tilt: 0.5, lashes: true, mouth: 'fang' }, tall: 1.04 };
  },
  'The Gatecrasher': (k, c) => {
    const skin = '#E9A878', dark = '#2A2236';
    kid(k, { top: c, legs: dark, shoes: dark, hand: skin, sleeve: c, wide: 1.5, hands: [[-0.31, 0.19, 0.1], [0.3, 0.24, 0.13]] });
    k.lathe([[0.13, 0.36], [0.2, 0.3], [0.21, 0.2]], dark, { size: [0.6, 1, 1.02] }).tube(0.195, 0.2, 0.04, dark, { at: [0, 0.16, 0] }).box(0.09, 0.06, 0.03, GOLD, { at: [0, 0.16, 0.195] }, 0.01);
    k.box(0.36, 0.62, 0.05, '#9A5B2E', { at: [0.36, 0.33, 0.25], turn: [0, -0.4, 0.07] }, 0.02); for (const [x, y] of [[0.285, 0.47], [0.43, 0.46], [0.295, 0.2], [0.44, 0.19]] as const) k.box(0.115, 0.2, 0.025, '#7A4522', { at: [x, y, 0.255 + (x - 0.28) * 0.42], turn: [0, -0.4, 0.07] }, 0.01); k.ball(0.03, GOLD, { at: [0.23, 0.32, 0.24] });
    head(k, skin); cap(k, dark, 0.96); sides(k, dark, 0.14, 0.06, 0.12); k.box(0.25, 0.08, 0.1, dark, { at: [0, Y - 0.27, 0.17] }, 0.04);
    k.tube(0.36, 0.38, 0.035, dark, { at: [0, Y + 0.225, -0.03], turn: [-0.12, 0, 0] }).tube(0.25, 0.235, 0.3, dark, { at: [0, Y + 0.38, -0.05], turn: [-0.12, 0, 0] }).tube(0.245, 0.243, 0.07, c, { at: [0, Y + 0.275, -0.037], turn: [-0.12, 0, 0] }).box(0.12, 0.14, 0.02, BONE, { at: [0.12, Y + 0.33, 0.175], turn: [-0.12, 0.4, -0.2] }, 0.01);
    return { face: { iris: '#D2571A', brow: dark, tilt: 1.35, lid: 0.12, mouth: 'teeth', blush: null, extra: (g) => { g.strokeStyle = '#a34f38'; g.lineWidth = 6; g.beginPath(); g.moveTo(420, 96); g.lineTo(396, 212); g.moveTo(398, 130); g.lineTo(424, 138); g.moveTo(392, 176); g.lineTo(416, 184); g.stroke(); } }, tall: 1.19 };
  },
  'Plus One': (k, c) => {
    const skin = '#B97C50', hair = '#7A43C4';
    kid(k, { top: c, legs: '#3B2A5C', shoes: '#3B2A5C', hand: skin, sleeve: c, hands: [[-0.25, 0.32, 0.12], [0.24, 0.4, 0.05]] });
    k.lathe([[0.05, 0.37], [0.1, 0.3], [0.125, 0.19]], BONE, { size: [0.7, 1, 1.05] }); bow(k, '#8B4DE0', 0.35, 0.105);
    k.box(0.11, 0.34, 0.1, BONE, { at: [-0.32, 0.4, 0.17], turn: [0, 0, 0.15] }, 0.04).box(0.34, 0.11, 0.1, BONE, { at: [-0.32, 0.4, 0.17], turn: [0, 0, 0.15] }, 0.04);
    head(k, skin); cap(k, hair); shine(k, tone(hair, 0.4), 0.17);
    fringe(k, hair, [[-0.22, 0.13], [-0.1, 0.05], [0.04, 0.13], [0.2, 0.09]], 0.088); sides(k, hair, 0.06, 0.07); for (const s of [-1, 1]) strand(k, hair, [s * 0.2, Y + 0.05, -0.2], [s * 0.32, Y - 0.05, -0.22], [s * 0.42, Y - 0.04, -0.2], 0.09, 0.7);
    k.cone(0.15, 0.36, '#2FA6F6', { at: [0.07, Y + 0.45, -0.03], turn: [0, 0, -0.2] }).ball(0.052, GOLD, { at: [0.11, Y + 0.64, -0.03] }).ringOf(0.115, 0.022, GOLD, { at: [0.045, Y + 0.33, -0.03], turn: [Math.PI / 2, 0.2, 0] }); for (const [x, y] of [[0.02, 0.41], [0.12, 0.4], [0.08, 0.51]] as const) k.ball(0.024, BONE, { at: [x, Y + y, 0.1 - (y - 0.4) * 0.45] });
    return { face: { iris: '#7A35D6', brow: '#4C2585', tilt: -0.5, mouth: 'grin', extra: (g) => { g.fillStyle = GOLD; g.save(); g.translate(406, 214); g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 8 : 20; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.restore(); } }, tall: 1.31 };
  },
};

// Two flat tones, like cels.
const cel = new T.DataTexture(new Uint8Array([158, 150, 190, 255, 158, 150, 190, 255, 255, 255, 255, 255, 255, 255, 255, 255]), 4, 1, T.RGBAFormat);
cel.minFilter = cel.magFilter = T.NearestFilter;
cel.needsUpdate = true;
const skinMat = new T.MeshToonMaterial({ vertexColors: true, gradientMap: cel });

const faces = new Map<string, Record<Mood, T.MeshBasicMaterial>>();
function faceOf(name: string, f: Face): Record<Mood, T.MeshBasicMaterial> {
  let m = faces.get(name);
  if (!m) {
    const make = (mood: Mood) => {
      const t = new T.CanvasTexture(drawFace(f, mood));
      t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = 4;
      const mat = new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      if (f.glow) mat.color.setScalar(1.5);
      return mat;
    };
    faces.set(name, (m = { open: make('open'), shut: make('shut'), dizzy: make('dizzy') }));
  }
  return m;
}

function make(name: string, color: string): Figure {
  const k = new Kit();
  const info = (KIDS[name] ?? KIDS.Stoke!)(k, color);
  const node = k.fuse(0.0135, skinMat);
  const mats = faceOf(name, info.face);
  let mesh: T.Mesh;
  if (info.at) {
    const [w, h, y, z] = info.at.flat;
    mesh = new T.Mesh(new T.PlaneGeometry(w, h), mats.open);
    mesh.position.set(0, y, z);
  } else {
    const wide = 2.0;
    mesh = new T.Mesh(new T.SphereGeometry(R * 1.012, 24, 16, Math.PI / 2 - wide / 2, wide, 1.03, (wide * H) / W), mats.open);
    mesh.scale.set(1.02, 0.94, 0.96);
    mesh.position.set(0, Y, 0);
  }
  mesh.renderOrder = 2;
  node.add(mesh);
  let mood: Mood = 'open';
  return { node, tall: info.tall, eyes(m) { if (m !== mood) { mood = m; mesh.material = mats[m]; } } };
}
export const chibi: Look = { id: 'chibi', name: 'Chibi anime', about: 'Big heads, bigger eyes, wild hair.', make };
