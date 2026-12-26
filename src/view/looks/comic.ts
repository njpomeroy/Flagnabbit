/** Comic book heroes: broad shoulders, small heads, capes, and shadows printed in dots. */
import * as T from 'three';
import { BONE, GOLD, INK, Kit, gearShape } from '../kit';
import type { Figure, Look } from './look';

type V3 = [number, number, number];
const tone = (c: string, k: number) => '#' + (k < 0 ? new T.Color(c).multiplyScalar(1 + k) : new T.Color(c).lerp(new T.Color('#ffffff'), k)).getHexString();
const NIGHT = '#23264A';

interface Suit {
  suit: string; trunks: string; boots: string; gloves: string; skin: string;
  /** 1 is an athlete, 1.6 a brute. */
  bulk?: number;
  slim?: boolean;
  bare?: boolean;
  hands?: [V3, V3]; elbows?: [V3, V3]; feet?: [V3, V3]; fist?: number;
}
const HIPS: [V3, V3] = [[-0.17, 0.5, 0.05], [0.17, 0.5, 0.05]];
const OUT: [V3, V3] = [[-0.29, 0.62, -0.02], [0.29, 0.62, -0.02]];
const STAND: [V3, V3] = [[-0.115, 0.03, 0.01], [0.115, 0.03, 0.01]];

/** The body under every costume. Arms and legs run through elbows and knees, so poses are a few points. */
function body(k: Kit, o: Suit) {
  const b = o.bulk ?? 1, w = o.slim ? 0.84 : b;
  const { hands = HIPS, elbows = OUT, feet = STAND } = o;
  // Trunk: a wedge from the waist to the shoulders.
  const p: [number, number][] = o.slim
    ? [[0, 0.44], [0.085, 0.445], [0.1, 0.49], [0.072, 0.565], [0.09, 0.64], [0.115, 0.7], [0.115, 0.755], [0.05, 0.81], [0, 0.82]]
    : [[0, 0.44], [0.085 * b, 0.445], [0.092 * b, 0.49], [0.085 * b, 0.55], [0.115 * b, 0.62], [0.158 * b, 0.71], [0.155 * b, 0.765], [0.06, 0.825], [0, 0.83]];
  k.lathe(p, o.suit, { size: [1, 1, 0.66] });
  if (o.slim) k.ball(0.052, o.suit, { at: [-0.05, 0.695, 0.05], size: [1, 0.95, 0.8] }).ball(0.052, o.suit, { at: [0.05, 0.695, 0.05], size: [1, 0.95, 0.8] });
  else for (const s of [-1, 1]) k.ball(0.078 * b, o.suit, { at: [s * 0.072 * b, 0.715, 0.052 * b], size: [1.05, 0.8, 0.6] });
  k.lathe([[0, 0.4], [0.08 * w, 0.405], [0.106 * w, 0.46], [0.1 * w, 0.505], [0, 0.507]], o.trunks, { size: [1, 1, 0.74] });
  k.ringOf(0.094 * w, 0.017, GOLD, { at: [0, 0.505, 0], turn: [Math.PI / 2, 0, 0], size: [1, 0.72, 1] }).box(0.05, 0.045, 0.03, GOLD, { at: [0, 0.505, 0.071 * w] }, 0.01);
  for (const [i, s] of [-1, 1].entries()) {
    const sh: V3 = [s * (o.slim ? 0.125 : 0.172 * b), 0.752, 0], el = elbows[i]!, h = hands[i]!;
    const t = o.slim ? 0.8 : 0.72 + b * 0.32;
    k.ball(0.058 * t, o.suit, { at: sh });
    k.limb([sh, [(sh[0] + el[0]) / 2 + s * 0.012, (sh[1] + el[1]) / 2, (sh[2] + el[2]) / 2], el], [0.044 * t, 0.05 * t, 0.034 * t], o.bare ? o.skin : o.suit);
    const mid: V3 = [el[0] + (h[0] - el[0]) * 0.4, el[1] + (h[1] - el[1]) * 0.4, el[2] + (h[2] - el[2]) * 0.4];
    k.limb([el, mid, h], [0.034 * t, 0.044 * t, 0.032 * t], o.gloves).ringOf(0.045 * t, 0.012, tone(o.gloves, 0.3), { at: mid, turn: [Math.PI / 2, 0, s * 0.6] });
    k.ball(0.047 * t * (o.fist ?? 1), o.gloves, { at: h, size: [1, 1, 1.12] });
    const hip: V3 = [s * 0.052 * w, 0.43, 0], f = feet[i]!;
    const knee: V3 = [(hip[0] + f[0]) / 2 + s * 0.012, 0.245, (hip[2] + f[2]) / 2 + 0.035];
    const l = o.slim ? 0.9 : 0.8 + b * 0.22;
    k.limb([hip, [(hip[0] + knee[0]) / 2 + s * 0.008, 0.34, (hip[2] + knee[2]) / 2 + 0.012], knee], [0.05 * l, 0.056 * l, 0.038 * l], o.suit);
    k.limb([knee, [knee[0] + (f[0] - knee[0]) * 0.4, 0.17, knee[2] - 0.018], [f[0], 0.06, f[2] - 0.01]], [0.04 * l, 0.047 * l, 0.033 * l], o.boots).ringOf(0.045 * l, 0.012, tone(o.boots, 0.3), { at: [knee[0], 0.215, knee[2] - 0.005], turn: [Math.PI / 2, 0, 0] });
    k.ball(0.04 * l, o.boots, { at: [f[0] + s * 0.008, 0.026, f[2] + 0.03], size: [0.92, 0.66, 1.75] });
  }
  k.tube(0.036 * (o.slim ? 0.85 : 1), 0.044, 0.06, o.skin, { at: [0, 0.835, 0] });
}
const HY = 0.915;
/** A head with a chin. */
const head = (k: Kit, skin: string, jaw = 1) => k.ball(0.077, skin, { at: [0, HY + 0.01, 0], size: [0.94, 1.08, 1] }).ball(0.052 * jaw, skin, { at: [0, HY - 0.052, 0.018], size: [1, 0.72, 1] });
/** Eyes are white slits, the way masks are drawn. */
const eyes = (k: Kit, o: { y?: number; z?: number; gap?: number; tilt?: number; color?: string; size?: number } = {}) => {
  const { y = HY + 0.012, z = 0.071, gap = 0.031, tilt = 0.35, color = '#ffffff', size = 1 } = o;
  for (const s of [-1, 1]) k.ball(0.021 * size, color, { at: [s * gap, y, z], turn: [0, s * 0.42, s * tilt], size: [1.25, 0.62, 0.5] });
};
const mouth = (k: Kit, y = HY - 0.053, w = 0.022, z = 0.071) => k.limb([[-w, y + 0.004, z - 0.004], [0, y - 0.005, z], [w, y + 0.006, z - 0.004]], [0.004, 0.006, 0.004], '#5A1F2A');
const cowl = (k: Kit, color: string, low = 1.62) => k.add(new T.SphereGeometry(0.085, 26, 18, 0, Math.PI * 2, 0, low), color, { at: [0, HY + 0.014, -0.004], size: [0.95, 1.08, 1] }).add(new T.SphereGeometry(0.084, 26, 18, Math.PI - 0.35, Math.PI + 0.7, 1.4, 1.1), color, { at: [0, HY + 0.012, -0.006], size: [0.95, 1.08, 1] });
/** `flare` is how far it spreads, `blow` how far the wind lifts it. */
const cape = (k: Kit, color: string, o: { len?: number; flare?: number; blow?: number; side?: number } = {}) => {
  const { len = 0.68, flare = 0.26, blow = 0.2, side = 0.05 } = o;
  k.sheet((u, v) => {
    const a = (u - 0.5) * 2, w = 0.115 + (flare - 0.115) * v ** 0.8;
    return [a * w + side * v * v, 0.795 - len * v + Math.abs(a) * 0.02 * (1 - v) + a * a * v * 0.03, -0.055 - blow * v ** 1.4 + Math.cos(a * 7 + 1) * 0.026 * v + (1 - a * a) * -0.02];
  }, color, 0.013, 26, 14);
  for (const s of [-1, 1]) k.ball(0.022, GOLD, { at: [s * 0.105, 0.79, 0.045] });
  k.limb([[-0.11, 0.79, 0.04], [0, 0.81, 0.02], [0.11, 0.79, 0.04]], [0.016, 0.02, 0.016], color);
};
const lock = (k: Kit, color: string, a: V3, b: V3, c: V3, r = 0.03, flat = 0.7) => k.limb([a, b, c], [r * 0.7, r, 0.003], color, { flat, sides: 7, rings: 5 });
const badge = (k: Kit, draw: (s: T.Shape) => void, color: string, size: number, z = 0.112, y = 0.705) => k.shape(draw, 0.012, color, { at: [0, y, z], turn: [-0.1, 0, 0], size });
const bolt = (s: T.Shape) => { s.moveTo(0.02, 0.13); s.lineTo(-0.07, -0.02); s.lineTo(-0.005, -0.02); s.lineTo(-0.03, -0.13); s.lineTo(0.07, 0.03); s.lineTo(0.005, 0.03); s.closePath(); };
const flame = (s: T.Shape) => { s.moveTo(0, 0.13); s.quadraticCurveTo(0.13, 0, 0.07, -0.1); s.quadraticCurveTo(0, -0.15, -0.07, -0.1); s.quadraticCurveTo(-0.12, -0.02, -0.04, 0.03); s.quadraticCurveTo(-0.02, 0.1, 0, 0.13); };
const coil = (k: Kit, points: V3[], r: number, color: string, thick = 0.011) => {
  const c = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const n = Math.round(c.getLength() / 0.026), up = new T.Vector3(0, 0, 1), e = new T.Euler();
  for (let i = 0; i <= n; i++) { const p = c.getPointAt(i / n); e.setFromQuaternion(new T.Quaternion().setFromUnitVectors(up, c.getTangentAt(i / n))); k.ringOf(r, thick, i % 2 ? color : tone(color, -0.25), { at: [p.x, p.y, p.z], turn: [e.x, e.y, e.z] }); }
};

/** Each returns the height of its tallest point. */
const HEROES: Record<string, (k: Kit, c: string) => number> = {
  Stoke: (k, c) => {
    const skin = '#FFD2A8';
    body(k, { suit: c, trunks: GOLD, boots: GOLD, gloves: GOLD, skin, bulk: 1.05, hands: [[-0.18, 0.5, 0.05], [0.24, 1.06, 0.06]], elbows: [[-0.3, 0.62, -0.02], [0.27, 0.86, 0.03]], feet: [[-0.13, 0.03, 0.06], [0.12, 0.03, -0.06]] });
    cape(k, '#FF8A1F', { blow: 0.26, side: -0.07 }); badge(k, flame, GOLD, 0.62, 0.115);
    head(k, skin); eyes(k, { y: HY + 0.008 }); mouth(k); k.box(0.135, 0.036, 0.03, c, { at: [0, HY + 0.012, 0.058] }, 0.014);
    for (const [x, z, h] of [[-0.055, 0.02, 0.13], [0.055, 0.02, 0.14], [-0.035, -0.045, 0.16], [0.035, -0.045, 0.17], [0, 0.035, 0.17], [0, -0.01, 0.23]] as const) lock(k, h > 0.16 ? '#FFC533' : '#FF7A1A', [x, HY + 0.05, z], [x * 1.7, HY + 0.075 + h * 0.35, z - 0.012], [x * 0.9 + 0.018, HY + 0.08 + h, z - 0.045], 0.047, 0.95);
    lock(k, '#FF7A1A', [-0.06, HY + 0.05, -0.03], [-0.085, HY, -0.045], [-0.06, HY - 0.07, -0.05], 0.03); lock(k, '#FF7A1A', [0.06, HY + 0.05, -0.03], [0.085, HY, -0.045], [0.06, HY - 0.07, -0.05], 0.03);
    return 1.2;
  },
  'Auntie Ash': (k, c) => {
    const skin = '#B9764A', hair = '#D8DCEB';
    body(k, { suit: c, trunks: c, boots: INK, gloves: INK, skin, slim: true, hands: [[-0.17, 0.49, 0.05], [0.2, 0.56, 0.16]], elbows: [[-0.24, 0.62, -0.03], [0.2, 0.62, 0]] });
    // A coat that opens at the front, with a collar as high as her standards.
    k.sheet((u, v) => { const a = 0.42 + u * (Math.PI * 2 - 0.84), r = 0.092 + v ** 1.3 * 0.12; return [Math.sin(a) * r * 1.05, 0.53 - v * 0.48, Math.cos(a) * r * 0.86 - 0.01]; }, c, 0.013, 30, 9);
    k.sheet((u, v) => { const a = 0.9 + u * (Math.PI * 2 - 1.8), r = 0.062 + v * 0.075; return [Math.sin(a) * r, 0.8 + v * 0.17 - Math.abs(u - 0.5) * 0.09 * v, Math.cos(a) * r * 0.9 - 0.012]; }, tone(c, -0.4), 0.011, 22, 5);
    k.limb([[0.215, 0.62, 0.17], [0.215, 0.02, 0.17]], [0.013, 0.011], INK).ball(0.034, GOLD, { at: [0.215, 0.645, 0.17] });
    head(k, skin, 0.86); mouth(k); for (const s of [-1, 1]) k.ringOf(0.027, 0.0065, GOLD, { at: [s * 0.032, HY + 0.008, 0.077] }); eyes(k, { z: 0.068, tilt: 0.1 });
    k.ball(0.086, hair, { at: [0, HY + 0.045, -0.024], size: [1, 0.86, 1] }).ball(0.052, hair, { at: [0, HY + 0.145, -0.035] }).limb([[-0.085, HY + 0.18, -0.035], [0.085, HY + 0.115, -0.035]], [0.0065, 0.0065], GOLD);
    return 1.12;
  },
  Clinker: (k, c) => {
    const iron = '#69729A', deep = '#3E4463';
    body(k, { suit: iron, trunks: deep, boots: c, gloves: c, skin: deep, bulk: 1.42, fist: 1.6, hands: [[-0.35, 0.44, 0.1], [0.35, 0.44, 0.1]], elbows: [[-0.35, 0.6, -0.03], [0.35, 0.6, -0.03]], feet: [[-0.15, 0.03, 0], [0.15, 0.03, 0]] });
    k.box(0.2, 0.13, 0.06, INK, { at: [0, 0.68, 0.132] }, 0.02).box(0.165, 0.095, 0.05, '#FF9B2E', { at: [0, 0.68, 0.143] }, 0.012); for (const x of [-0.055, -0.018, 0.018, 0.055]) k.box(0.013, 0.12, 0.05, INK, { at: [x, 0.68, 0.151] }, 0.004);
    for (const s of [-1, 1]) k.ball(0.1, c, { at: [s * 0.255, 0.775, 0], size: [1, 0.82, 1] }).ringOf(0.092, 0.013, GOLD, { at: [s * 0.255, 0.755, 0], turn: [Math.PI / 2, 0, 0] }).tube(0.036, 0.04, 0.26, deep, { at: [s * 0.1, 0.87, -0.125], turn: [-0.22, 0, 0] }).ringOf(0.036, 0.013, INK, { at: [s * 0.1, 0.995, -0.153], turn: [Math.PI / 2 - 0.22, 0, 0] });
    k.box(0.15, 0.16, 0.15, iron, { at: [0, HY - 0.005, 0.01] }, 0.04).box(0.12, 0.034, 0.03, INK, { at: [0, HY + 0.005, 0.077] }, 0.01).box(0.1, 0.05, 0.03, deep, { at: [0, HY - 0.052, 0.078] }, 0.01); eyes(k, { y: HY + 0.005, z: 0.092, color: '#FFB02E', tilt: 0.25 });
    k.limb([[0, HY + 0.075, 0.075], [0, HY + 0.135, 0.02], [0, HY + 0.12, -0.06], [0, HY + 0.02, -0.12]], [0.018, 0.03, 0.034, 0.008], c, { flat: 0.5 });
    return 1.08;
  },
  Burl: (k, c) => {
    const bark = '#8A5A34', wood = '#C48D5C';
    body(k, { suit: bark, trunks: tone(c, -0.35), boots: '#5C381F', gloves: '#5C381F', skin: wood, bulk: 1.4, fist: 1.35, hands: [[-0.33, 0.47, 0.09], [0.36, 0.68, 0.17]], elbows: [[-0.34, 0.62, -0.03], [0.37, 0.6, 0.02]], feet: [[-0.15, 0.03, 0.02], [0.15, 0.03, -0.02]] });
    for (const [x, y, r] of [[-0.23, 0.79, 0.075], [0.23, 0.79, 0.075], [-0.15, 0.82, 0.065], [0.15, 0.82, 0.065], [-0.29, 0.74, 0.055], [0.29, 0.74, 0.055]] as const) k.ball(r, x * y > 0 ? c : tone(c, 0.14), { at: [x, y, -0.01] });
    k.limb([[0.33, 0.5, 0.2], [0.38, 0.8, 0.19], [0.45, 1.05, 0.15]], [0.035, 0.055, 0.085], '#A46E42').tube(0.07, 0.07, 0.012, '#E2BC8A', { at: [0.475, 1.115, 0.137], turn: [-0.2, 0, -0.35] }).ball(0.035, c, { at: [0.36, 0.93, 0.22] });
    head(k, wood, 1.2); eyes(k, { tilt: 0.5 }); k.ball(0.085, c, { at: [0, HY + 0.055, -0.025], size: [1.05, 0.8, 1] }).ball(0.05, tone(c, 0.14), { at: [0.03, HY + 0.12, -0.01] }).ball(0.05, c, { at: [-0.04, HY + 0.11, 0.01] });
    for (const x of [-0.055, 0, 0.055]) lock(k, x ? c : tone(c, 0.14), [x, HY - 0.035, 0.055], [x * 1.1, HY - 0.095, 0.085], [x * 0.5, HY - 0.185, 0.095], 0.042, 0.8);
    for (const s of [-1, 1]) k.limb([[s * 0.05, HY + 0.09, -0.02], [s * 0.11, HY + 0.17, -0.02], [s * 0.1, HY + 0.25, -0.03]], [0.017, 0.014, 0.005], '#5C381F').limb([[s * 0.108, HY + 0.17, -0.02], [s * 0.165, HY + 0.21, 0]], [0.011, 0.005], '#5C381F');
    return 1.13;
  },
  Dollop: (k, c) => {
    const skin = '#FFE0C6';
    body(k, { suit: BONE, trunks: c, boots: c, gloves: c, skin, slim: true, hands: [[-0.3, 0.72, 0.08], [0.16, 0.5, 0.05]], elbows: [[-0.24, 0.63, 0], [0.24, 0.62, -0.03]] });
    cape(k, tone(c, -0.3), { len: 0.5, flare: 0.21, blow: 0.12 });
    k.lathe([[0.07, 0.5], [0.13, 0.42], [0.17, 0.39], [0.15, 0.4], [0.08, 0.47]], BONE, { size: [1, 1, 0.8] });
    head(k, skin, 0.86); eyes(k, { tilt: 0.12, y: HY - 0.002 }); mouth(k); k.box(0.13, 0.034, 0.03, c, { at: [0, HY - 0.002, 0.056] }, 0.014);
    for (const s of [-1, 1]) lock(k, '#E0A46C', [s * 0.05, HY + 0.05, 0.01], [s * 0.095, HY - 0.02, 0.01], [s * 0.075, HY - 0.12, 0.02], 0.04);
    k.lathe([[0, 0.045], [0.12, 0.03], [0.19, 0.012], [0.198, 0.035], [0.17, 0.11], [0.1, 0.175], [0, 0.2]], c, { at: [0, HY + 0.01, -0.01], turn: [-0.1, 0, 0] });
    for (const [a, q, y, r] of [[1.5, 0.145, 0.15, 0.036], [0.5, 0.165, 0.12, 0.027], [2.6, 0.165, 0.118, 0.03], [3.7, 0.15, 0.14, 0.034], [4.9, 0.15, 0.14, 0.036], [0.2, 0.05, 0.205, 0.028]] as const) k.ball(r, BONE, { at: [Math.cos(a) * q, HY + y - Math.sin(a) * 0.013, Math.sin(a) * q - 0.01], size: [1, 0.55, 1] });
    return 1.13;
  },
  Fenwick: (k, c) => {
    const shell = '#D98B3A';
    body(k, { suit: c, trunks: '#6B4326', boots: '#6B4326', gloves: '#F5E6BE', skin: '#FFD9B0', slim: false, bulk: 0.88, hands: [[-0.24, 0.62, 0.17], [0.24, 0.76, 0.12]], elbows: [[-0.26, 0.6, 0], [0.28, 0.63, -0.03]], feet: [[-0.12, 0.03, 0.09], [0.13, 0.03, -0.08]] });
    const at = (i: number): V3 => { const a = i * 0.6 + 1, q = 0.165 * (1 - i / 17); return [0, 0.66 + Math.sin(a) * q, -0.19 + Math.cos(a) * q * 0.75]; };
    for (const s of [-1, 1]) k.limb(Array.from({ length: 15 }, (_, i) => { const [, y, z] = at(i); return [s * (0.035 + i * 0.005), y, z] as V3; }), [0.075, 0.07, 0.06, 0.044, 0.018], shell, { rings: 3 });
    head(k, '#FFD9B0'); cowl(k, c, 1.45); eyes(k, { tilt: 0.2, y: HY + 0.012, z: 0.08 }); mouth(k);
    for (const s of [-1, 1]) k.limb([[s * 0.035, HY + 0.085, 0.02], [s * 0.05, HY + 0.17, 0.045], [s * 0.085, HY + 0.225, 0.035]], [0.0085, 0.007, 0.006], tone(c, 0.35)).ball(0.023, GOLD, { at: [s * 0.09, HY + 0.235, 0.035] });
    k.limb([[0.05, 0.8, 0.06], [0, 0.785, 0.085], [-0.05, 0.8, 0.06]], [0.025, 0.03, 0.025], '#F5E6BE');
    return 1.17;
  },
  'Professor Oops': (k, c) => {
    const skin = '#F2B27E', hair = '#EEF1FB', white = '#FFFFFF';
    body(k, { suit: c, trunks: NIGHT, boots: NIGHT, gloves: '#F08A3C', skin, bulk: 0.86, hands: [[-0.17, 0.5, 0.05], [0.27, 0.72, 0.2]], elbows: [[-0.26, 0.62, -0.02], [0.26, 0.64, 0]] });
    k.sheet((u, v) => { const a = 0.5 + u * (Math.PI * 2 - 1), r = 0.142 - Math.sin(Math.min(1, v * 2.6) * Math.PI) * 0.026 + Math.max(0, v - 0.35) * 0.17; return [Math.sin(a) * r, 0.79 - v * 0.66, Math.cos(a) * r * 0.7 - 0.005 - Math.max(0, v - 0.4) * 0.12 * (Math.cos(a) < 0 ? 1 : 0.2)]; }, white, 0.014, 30, 14);
    for (const s of [-1, 1]) k.ball(0.058, white, { at: [s * 0.148, 0.755, 0] }).limb([[s * 0.15, 0.75, 0], s < 0 ? [-0.21, 0.685, -0.015] : [0.21, 0.69, 0.005], s < 0 ? [-0.26, 0.62, -0.02] : [0.26, 0.64, 0]], [0.052, 0.053, 0.048], white);
    k.shape(gearShape(0.055, 8), 0.02, GOLD, { at: [0, 0.69, 0.1] });
    k.tube(0.028, 0.034, 0.13, '#C9D0E6', { at: [0.27, 0.765, 0.29], turn: [Math.PI / 2, 0, 0] }).ball(0.045, '#7FD4FF', { at: [0.27, 0.765, 0.24] }).ball(0.024, '#FF6A5A', { at: [0.27, 0.765, 0.365] });
    head(k, skin); mouth(k); for (const s of [-1, 1]) k.tube(0.034, 0.036, 0.03, GOLD, { at: [s * 0.035, HY + 0.012, 0.075], turn: [Math.PI / 2, 0, -s * 0.25] }).tube(0.026, 0.026, 0.034, '#7FD4FF', { at: [s * 0.036, HY + 0.012, 0.077], turn: [Math.PI / 2, 0, -s * 0.25] }); k.ringOf(0.077, 0.009, NIGHT, { at: [0, HY + 0.012, 0], turn: [Math.PI / 2, 0, 0] });
    k.ball(0.06, hair, { at: [0, HY + 0.05, -0.045] }); for (const s of [-1, 1]) for (const [y, dx, dy] of [[0.0, 0.075, -0.03], [0.035, 0.1, 0.03], [0.07, 0.07, 0.09]] as const) lock(k, hair, [s * 0.05, HY + y, -0.02], [s * (0.06 + dx * 0.5), HY + y + dy * 0.3, -0.02], [s * (0.065 + dx), HY + y + dy, -0.035], 0.04, 0.9); lock(k, hair, [0, HY + 0.07, -0.02], [0, HY + 0.12, -0.02], [0.03, HY + 0.18, -0.03], 0.04, 0.9);
    return 1.09;
  },
  Flask: (k, c) => {
    const skin = '#FFD9C2', hair = tone(c, 0.3);
    body(k, { suit: NIGHT, trunks: c, boots: c, gloves: c, skin, slim: true, hands: [[-0.28, 0.6, 0.14], [0.27, 0.9, 0.1]], elbows: [[-0.24, 0.63, -0.01], [0.27, 0.72, 0]], feet: [[-0.11, 0.03, 0.05], [0.12, 0.03, -0.05]] });
    k.tube(0.075, 0.075, 0.2, '#CFE4FF', { at: [0, 0.68, -0.135] }).tube(0.0765, 0.0765, 0.1, c, { at: [0, 0.635, -0.135] }).ball(0.075, '#CFE4FF', { at: [0, 0.78, -0.135], size: [1, 0.5, 1] }).tube(0.025, 0.025, 0.045, '#B98045', { at: [0, 0.83, -0.135] });
    k.limb([[0.05, 0.6, -0.14], [0.2, 0.55, -0.1], [0.28, 0.68, -0.05], [0.285, 0.82, 0.06]], [0.014, 0.014, 0.014, 0.014], '#CFE4FF');
    for (const [x, y, z, r] of [[0.28, 1.0, 0.12, 0.05], [0.33, 1.08, 0.1, 0.03], [0.24, 1.09, 0.14, 0.022], [0.29, 1.15, 0.11, 0.016]] as const) k.ball(r, tone(c, 0.5), { at: [x, y, z] });
    head(k, skin, 0.86); eyes(k, { tilt: 0.15 }); mouth(k); k.ball(0.084, hair, { at: [0, HY + 0.04, -0.022], size: [1.02, 0.92, 1] });
    k.limb([[0, HY + 0.1, -0.06], [-0.05, HY + 0.09, -0.15], [-0.07, HY - 0.06, -0.21], [-0.14, HY - 0.2, -0.22]], [0.035, 0.055, 0.055, 0.008], hair, { flat: 0.8 }); lock(k, hair, [-0.03, HY + 0.1, 0.03], [-0.08, HY + 0.06, 0.055], [-0.085, HY - 0.07, 0.04], 0.034); lock(k, hair, [0.01, HY + 0.1, 0.04], [0.07, HY + 0.075, 0.055], [0.085, HY - 0.02, 0.03], 0.034);
    return 1.09;
  },
  Bit: (k, c) => {
    const steel = '#A9B4DA';
    body(k, { suit: BONE, trunks: NIGHT, boots: c, gloves: c, skin: steel, bulk: 1.16, fist: 1.25, hands: [[-0.25, 0.47, 0.06], [0.27, 0.66, 0.2]], elbows: [[-0.28, 0.61, -0.02], [0.29, 0.62, 0]] });
    for (const s of [-1, 1]) k.box(0.13, 0.11, 0.15, c, { at: [s * 0.21, 0.775, 0], turn: [0, 0, -s * 0.2] }, 0.025).box(0.07, 0.03, 0.155, GOLD, { at: [s * 0.215, 0.79, 0], turn: [0, 0, -s * 0.2] }, 0.008);
    k.box(0.13, 0.085, 0.03, '#141832', { at: [0, 0.705, 0.112] }, 0.015).box(0.03, 0.05, 0.02, '#4FE0FF', { at: [-0.032, 0.705, 0.125] }, 0.004).box(0.03, 0.03, 0.02, '#7CF29A', { at: [0.005, 0.695, 0.125] }, 0.004).box(0.03, 0.06, 0.02, GOLD, { at: [0.042, 0.71, 0.125] }, 0.004);
    k.box(0.18, 0.16, 0.16, BONE, { at: [0, HY + 0.015, 0.005] }, 0.045).box(0.155, 0.075, 0.03, '#141832', { at: [0, HY + 0.02, 0.082] }, 0.025); for (const s of [-1, 1]) k.box(0.036, 0.026, 0.02, '#4FE0FF', { at: [s * 0.036, HY + 0.02, 0.096], turn: [0, 0, s * 0.3] }, 0.008).tube(0.036, 0.036, 0.03, c, { at: [s * 0.1, HY + 0.015, 0], turn: [0, 0, Math.PI / 2] });
    k.box(0.05, 0.035, 0.17, c, { at: [0, HY + 0.1, 0] }, 0.012).limb([[0.08, HY + 0.06, -0.02], [0.105, HY + 0.2, -0.04]], [0.008, 0.006], steel).ball(0.02, '#FF6A5A', { at: [0.107, HY + 0.215, -0.043] });
    k.box(0.17, 0.2, 0.08, c, { at: [0, 0.7, -0.115] }, 0.025);
    return 1.14;
  },
  Zip: (k, c) => {
    const skin = '#8A5636';
    body(k, { suit: c, trunks: INK, boots: INK, gloves: INK, skin, bulk: 0.9, hands: [[-0.2, 0.7, 0.2], [0.24, 0.56, -0.17]], elbows: [[-0.26, 0.6, 0.03], [0.24, 0.66, -0.08]], feet: [[-0.075, 0.03, -0.17], [0.075, 0.03, 0.15]] });
    badge(k, bolt, INK, 0.62, 0.1);
    for (const s of [-1, 1]) k.limb([[s * 0.03, 0.82, -0.05], [s * 0.07, 0.83, -0.17], [s * 0.02, 0.79, -0.27], [s * 0.09, 0.8, -0.38]], [0.018, 0.028, 0.028, 0.006], INK, { flat: 0.35 });
    k.ringOf(0.055, 0.022, INK, { at: [0, 0.825, 0], turn: [Math.PI / 2, 0, 0] });
    head(k, skin); mouth(k, HY - 0.053, 0.027); cowl(k, c, 1.5); eyes(k, { y: HY + 0.012, z: 0.081, tilt: 0.45, size: 1.1 }); k.limb([[0, HY + 0.06, 0.082], [0, HY + 0.108, 0.02], [0, HY + 0.085, -0.06]], [0.012, 0.014, 0.012], INK, { flat: 0.6 });
    for (const s of [-1, 1]) k.shape(bolt, 0.014, BONE, { at: [s * 0.095, HY + 0.075, -0.03], turn: [0, s * 1.3, s * 0.12], size: 0.68 });
    return 1.07;
  },
  Tizzy: (k, c) => {
    const skin = '#E8A06B', hair = '#FF9A1F', red = '#E9573F';
    body(k, { suit: c, trunks: red, boots: red, gloves: c, skin, slim: true, hands: [[-0.22, 0.68, 0.05], [0.22, 0.68, 0.05]], elbows: [[-0.19, 0.7, 0.01], [0.19, 0.7, 0.01]], fist: 0.6 });
    coil(k, [[-0.2, 0.69, 0.04], [-0.33, 0.62, 0.1], [-0.37, 0.76, 0.14], [-0.3, 0.92, 0.14]], 0.028, '#C9D0E6'); coil(k, [[0.2, 0.69, 0.04], [0.34, 0.6, 0.06], [0.37, 0.48, 0.12], [0.31, 0.38, 0.17]], 0.028, '#C9D0E6');
    k.ball(0.07, red, { at: [-0.29, 0.96, 0.14] }).ringOf(0.05, 0.016, BONE, { at: [-0.3, 0.91, 0.14], turn: [Math.PI / 2, 0, 0.2] }).ball(0.07, red, { at: [0.3, 0.34, 0.19] }).ringOf(0.05, 0.016, BONE, { at: [0.305, 0.39, 0.175], turn: [Math.PI / 2 - 0.4, 0, 0.1] });
    k.ball(0.022, '#2FA6F6', { at: [0, 0.71, 0.085] }).ball(0.022, red, { at: [0, 0.65, 0.066] }).ball(0.022, '#2FA6F6', { at: [0, 0.59, 0.056] });
    head(k, skin, 0.86); eyes(k, { tilt: 0.05 }); k.ball(0.017, red, { at: [0, HY - 0.014, 0.083] }); mouth(k, HY - 0.05, 0.03);
    for (let i = 0; i < 13; i++) { const a = i * 2.4, y = 0.03 + (i / 13) * 0.115, q = 0.095 * Math.cos((i / 13) * 1.25); const z = Math.sin(a) * q - 0.02; if (z > 0.045 && y < 0.07) continue; k.ball(0.046, i % 2 ? hair : tone(hair, 0.25), { at: [Math.cos(a) * q * 1.12, HY + y, z] }); }
    return 1.1;
  },
  Volta: (k, c) => {
    const skin = '#FFD9B8', cyan = '#6FE9FF';
    body(k, { suit: NIGHT, trunks: c, boots: c, gloves: c, skin, slim: true, fist: 1.2, hands: [[-0.28, 0.5, 0.1], [0.25, 1.03, 0.06]], elbows: [[-0.25, 0.63, -0.02], [0.26, 0.84, 0.02]] });
    badge(k, bolt, c, 0.55, 0.098, 0.675); cape(k, c, { len: 0.56, flare: 0.2, blow: 0.24, side: 0.08 });
    k.shape(bolt, 0.02, cyan, { at: [0.25, 1.17, 0.07], turn: [0, 0.2, -0.25], size: 0.95 });
    for (const [x, y, z] of [[-0.27, 0.56, 0.05], [0.26, 0.93, 0.045]] as const) for (const d of [-0.02, 0.012]) k.ringOf(0.045, 0.01, cyan, { at: [x, y + d, z], turn: [Math.PI / 2, 0, x > 0 ? 0 : 0.2] });
    head(k, skin, 0.86); eyes(k, { tilt: 0.4, color: cyan }); mouth(k); k.ball(0.084, c, { at: [0, HY + 0.035, -0.024], size: [1.02, 0.95, 1] });
    for (const [x, h] of [[-0.075, 0.1], [-0.035, 0.14], [0, 0.18], [0.035, 0.14], [0.075, 0.1]] as const) lock(k, c, [x, HY + 0.05, 0.02], [x * 1.4 + 0.012, HY + 0.07 + h * 0.4, 0.015], [x * 1.3 - 0.012, HY + 0.075 + h, 0], 0.034, 0.5);
    for (const s of [-1, 1]) lock(k, c, [s * 0.06, HY + 0.02, -0.04], [s * 0.11, HY - 0.07, -0.06], [s * 0.085, HY - 0.2, -0.05], 0.045);
    return 1.17;
  },
  'The Gatecrasher': (k, c) => {
    const skin = '#E8A06B', dark = '#2A2236';
    body(k, { suit: c, trunks: dark, boots: dark, gloves: skin, skin, bulk: 1.55, bare: true, fist: 1.25, hands: [[-0.36, 0.48, 0.1], [0.36, 0.6, 0.2]], elbows: [[-0.39, 0.63, -0.03], [0.4, 0.62, 0]], feet: [[-0.16, 0.03, 0.02], [0.16, 0.03, 0]] });
    k.box(0.33, 0.6, 0.045, '#9A5B2E', { at: [0.36, 0.5, 0.27], turn: [0, -0.3, 0.08] }, 0.015); for (const [x, y] of [[0.29, 0.63], [0.42, 0.62], [0.305, 0.38], [0.435, 0.37]] as const) k.box(0.1, 0.19, 0.02, '#7A4522', { at: [x, y, 0.275 + (x - 0.36) * 0.3 + 0.012], turn: [0, -0.3, 0.08] }, 0.008); k.ball(0.022, GOLD, { at: [0.225, 0.51, 0.27] });
    k.lathe([[0.03, 0.8], [0.09, 0.72], [0.1, 0.56]], dark, { size: [0.7, 1, 1.35] });
    head(k, skin, 1.35); eyes(k, { tilt: 0.6 }); k.box(0.07, 0.022, 0.02, BONE, { at: [0, HY - 0.052, 0.073] }, 0.006).box(0.018, 0.018, 0.02, GOLD, { at: [0.02, HY - 0.052, 0.077] }, 0.004); for (const s of [-1, 1]) k.box(0.025, 0.09, 0.06, dark, { at: [s * 0.072, HY - 0.02, 0.01] }, 0.01); k.box(0.1, 0.02, 0.03, dark, { at: [0, HY + 0.034, 0.066] }, 0.006);
    k.tube(0.13, 0.137, 0.018, dark, { at: [0, HY + 0.07, -0.005], turn: [-0.1, 0, 0] }).tube(0.09, 0.083, 0.17, dark, { at: [0, HY + 0.155, -0.015], turn: [-0.1, 0, 0] }).tube(0.0875, 0.087, 0.035, c, { at: [0, HY + 0.095, -0.008], turn: [-0.1, 0, 0] });
    return 1.16;
  },
  'Plus One': (k, c) => {
    const skin = '#B9764A', plum = '#6B35B8';
    body(k, { suit: plum, trunks: plum, boots: INK, gloves: BONE, skin, bulk: 0.95, hands: [[-0.26, 0.6, 0.18], [0.28, 0.88, 0.08]], elbows: [[-0.27, 0.62, 0], [0.29, 0.7, -0.02]] });
    cape(k, c, { blow: 0.22, flare: 0.28 }); k.lathe([[0.02, 0.8], [0.06, 0.73], [0.055, 0.55]], BONE, { size: [0.75, 1, 1.62] }); for (const s of [-1, 1]) k.cone(0.022, 0.04, c, { at: [s * 0.022, 0.8, 0.075], turn: [0, 0, (s * Math.PI) / 2] });
    k.box(0.095, 0.3, 0.07, GOLD, { at: [-0.29, 0.68, 0.24], turn: [0, 0, 0.14] }, 0.03).box(0.3, 0.095, 0.07, GOLD, { at: [-0.29, 0.68, 0.24], turn: [0, 0, 0.14] }, 0.03);
    head(k, skin); mouth(k, HY - 0.05, 0.032); k.box(0.135, 0.038, 0.03, INK, { at: [0, HY + 0.012, 0.057] }, 0.014); eyes(k, { tilt: 0.1 }); k.ball(0.08, '#2A1640', { at: [0, HY + 0.035, -0.022], size: [1.02, 0.92, 1] });
    k.cone(0.07, 0.19, c, { at: [0.018, HY + 0.175, -0.015], turn: [0, 0, -0.12] }).ball(0.024, GOLD, { at: [0.03, HY + 0.275, -0.015] }).ringOf(0.058, 0.012, GOLD, { at: [0.008, HY + 0.1, -0.015], turn: [Math.PI / 2, 0.12, 0] });
    return 1.21;
  },
};

/** Shadows are dots that grow until they touch, like cheap four-color printing. */
const smooth = new T.DataTexture(new Uint8Array(Array.from({ length: 16 }, (_, i) => [i * 17, i * 17, i * 17, 255]).flat()), 16, 1, T.RGBAFormat);
smooth.minFilter = smooth.magFilter = T.LinearFilter;
smooth.needsUpdate = true;
const print = new T.MeshToonMaterial({ vertexColors: true, gradientMap: smooth });
const pitch = { value: 4 };
print.onBeforeCompile = (s) => {
  s.uniforms.pitch = pitch;
  s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float pitch;\nvoid main() {').replace('#include <opaque_fragment>', `
    vec3 gray = vec3(0.3, 0.6, 0.1);
    float lit = smoothstep(0.42, 1.02, dot(outgoingLight, gray) / max(0.001, dot(diffuseColor.rgb, gray)));
    vec2 grid = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / pitch;
    float spot = length(fract(grid) - 0.5) - (1.0 - lit) * 0.78;
    float ink = 1.0 - smoothstep(-0.12, 0.12, spot);
    outgoingLight = mix(diffuseColor.rgb * 1.06, diffuseColor.rgb * vec3(0.4, 0.36, 0.52), ink * step(lit, 0.985));
    #include <opaque_fragment>`);
};
/** Dots are measured in pixels, so sharper screens need more of them. */
export const setPrint = (dpr: number) => { pitch.value = 3.6 * dpr; };

function make(name: string, color: string): Figure {
  const k = new Kit();
  const tall = (HEROES[name] ?? HEROES.Stoke!)(k, color);
  return { node: k.fuse(0.009, print), tall };
}
export const comic: Look = { id: 'comic', name: 'Comic book heroes', about: 'Big shoulders, capes, and shadows printed in dots.', make };
