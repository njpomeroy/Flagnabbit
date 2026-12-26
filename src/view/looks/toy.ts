/** Wind-up toys: the first look the game had. Simple shapes and an ink line. */
import * as T from 'three';
import { BONE, GOLD, INK, Kit, gearShape, glow } from '../kit';
import type { Figure, Look } from './look';

const SKINS = ['#FFD2A8', '#B9764A', '#F2B27E', '#8A5636', '#E8A06B'];
const dark = (c: string, k = 0.55) => '#' + new T.Color(c).multiplyScalar(k).getHexString();
const light = (c: string, k = 0.45) => '#' + new T.Color(c).lerp(new T.Color('#ffffff'), k).getHexString();

/** Heroes face +z. Feet at y = 0. */
type Build = (k: Kit, c: string) => { eyes: [number, number]; tall: number; gap?: number; size?: number };

const legs = (k: Kit, color: string, w = 0.12) => {
  k.pill(0.075, 0.12, color, { at: [-w, 0.13, 0] }).pill(0.075, 0.12, color, { at: [w, 0.13, 0] });
  k.ball(0.1, INK, { at: [-w, 0.06, 0.04], size: [1, 0.6, 1.4] }).ball(0.1, INK, { at: [w, 0.06, 0.04], size: [1, 0.6, 1.4] });
};
const arms = (k: Kit, color: string, hand: string, y = 0.48, x = 0.27) => {
  k.pill(0.06, 0.16, color, { at: [-x, y, 0.03], turn: [0.3, 0, -0.5] }).pill(0.06, 0.16, color, { at: [x, y, 0.03], turn: [0.3, 0, 0.5] });
  k.ball(0.08, hand, { at: [-x - 0.09, y - 0.13, 0.07] }).ball(0.08, hand, { at: [x + 0.09, y - 0.13, 0.07] });
};
const smile = (k: Kit, y: number, z: number, w = 0.07) => k.ringOf(w, 0.014, INK, { at: [0, y, z], turn: [0, 0, Math.PI] }, Math.PI);

const HEROES: Record<string, Build> = {
  // Cinders
  Stoke: (k, c) => {
    legs(k, dark(c)); arms(k, c, SKINS[0]!);
    k.lathe([[0, 0.22], [0.2, 0.24], [0.25, 0.4], [0.17, 0.62], [0, 0.66]], c).box(0.44, 0.07, 0.4, GOLD, { at: [0, 0.32, 0] });
    k.ball(0.25, SKINS[0]!, { at: [0, 0.82, 0] }); smile(k, 0.77, 0.24);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      k.cone(0.1, 0.32, i % 2 ? '#FFB21F' : '#FF6A1F', { at: [Math.cos(a) * 0.14, 1.06, Math.sin(a) * 0.14 - 0.03], turn: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5] });
    }
    k.cone(0.13, 0.45, '#FFE36B', { at: [0, 1.17, -0.03] });
    return { eyes: [0.86, 0.225], tall: 1.4 };
  },
  'Auntie Ash': (k, c) => {
    k.lathe([[0, 0], [0.3, 0.01], [0.32, 0.06], [0.2, 0.42], [0.15, 0.62], [0, 0.65]], c);
    k.ringOf(0.27, 0.025, GOLD, { at: [0, 0.13, 0], turn: [Math.PI / 2, 0, 0] });
    arms(k, c, SKINS[1]!, 0.47, 0.24);
    k.box(0.2, 0.15, 0.1, dark(c, 0.4), { at: [0.36, 0.24, 0.1] }).ringOf(0.06, 0.013, GOLD, { at: [0.36, 0.33, 0.1] });
    k.ball(0.23, SKINS[1]!, { at: [0, 0.82, 0] }); smile(k, 0.76, 0.215);
    k.ball(0.25, '#C9CCD8', { at: [0, 0.9, -0.05], size: [1, 0.85, 1] }).ball(0.15, '#C9CCD8', { at: [0, 1.16, -0.05] });
    k.tube(0.013, 0.013, 0.42, GOLD, { at: [0, 1.16, -0.05], turn: [0, 0, 1.2] });
    k.ringOf(0.08, 0.016, INK, { at: [-0.09, 0.85, 0.21] }).ringOf(0.08, 0.016, INK, { at: [0.09, 0.85, 0.21] });
    return { eyes: [0.85, 0.2], tall: 1.32 };
  },
  Clinker: (k, c) => {
    legs(k, '#4B4F66', 0.14);
    k.box(0.52, 0.4, 0.38, '#5A5F7C', { at: [0, 0.43, 0] }, 0.1).box(0.26, 0.18, 0.04, '#FF8A1F', { at: [0, 0.42, 0.19] });
    for (const x of [-0.07, 0, 0.07]) k.box(0.025, 0.2, 0.03, INK, { at: [x, 0.42, 0.215] }, 0.01);
    k.pill(0.1, 0.14, '#5A5F7C', { at: [-0.35, 0.44, 0.04], turn: [0.3, 0, -0.35] }).pill(0.1, 0.14, '#5A5F7C', { at: [0.35, 0.44, 0.04], turn: [0.3, 0, 0.35] });
    k.ball(0.13, c, { at: [-0.41, 0.28, 0.1] }).ball(0.13, c, { at: [0.41, 0.28, 0.1] });
    k.box(0.44, 0.34, 0.36, c, { at: [0, 0.82, 0] }, 0.08).box(0.5, 0.07, 0.42, dark(c), { at: [0, 0.99, 0] });
    k.tube(0.08, 0.1, 0.2, '#5A5F7C', { at: [0.1, 1.12, -0.03] }).ringOf(0.08, 0.022, INK, { at: [0.1, 1.22, -0.03], turn: [Math.PI / 2, 0, 0] });
    for (let i = -2; i <= 2; i++) k.box(0.045, 0.05, 0.03, BONE, { at: [i * 0.058, 0.73, 0.18] }, 0.01);
    return { eyes: [0.86, 0.17], tall: 1.3, gap: 0.1 };
  },
  // Mossbacks
  Burl: (k, c) => {
    legs(k, '#6B4326', 0.13);
    k.tube(0.26, 0.29, 0.5, '#8A5A34', { at: [0, 0.46, 0] }).ringOf(0.27, 0.022, '#6B4326', { at: [0, 0.34, 0], turn: [Math.PI / 2, 0, 0] });
    k.pill(0.09, 0.2, '#8A5A34', { at: [-0.35, 0.47, 0.03], turn: [0.3, 0, -0.45] }).pill(0.09, 0.2, '#8A5A34', { at: [0.35, 0.47, 0.03], turn: [0.3, 0, 0.45] });
    k.ball(0.12, c, { at: [-0.44, 0.31, 0.08] }).ball(0.12, c, { at: [0.44, 0.31, 0.08] });
    k.tube(0.25, 0.26, 0.34, '#A46E42', { at: [0, 0.86, 0] }).tube(0.21, 0.21, 0.02, '#E2BC8A', { at: [0, 1.035, 0] }).ringOf(0.12, 0.012, '#A46E42', { at: [0, 1.045, 0], turn: [Math.PI / 2, 0, 0] });
    for (const [x, y, z, r] of [[0, 0.7, 0.2, 0.15], [-0.13, 0.75, 0.16, 0.11], [0.13, 0.75, 0.16, 0.11], [0, 0.57, 0.22, 0.1]] as const) k.ball(r, c, { at: [x, y, z] });
    k.pill(0.03, 0.18, '#8A5A34', { at: [0.23, 1.14, 0], turn: [0, 0, -0.6] }).ball(0.08, light(c, 0.2), { at: [0.33, 1.25, 0] });
    return { eyes: [0.93, 0.235], tall: 1.32 };
  },
  Dollop: (k, c) => {
    legs(k, BONE, 0.1);
    k.lathe([[0, 0.2], [0.22, 0.22], [0.24, 0.4], [0.18, 0.7], [0.17, 0.85], [0, 0.86]], BONE);
    arms(k, BONE, BONE, 0.46, 0.25); smile(k, 0.58, 0.19, 0.055);
    k.lathe([[0, 0.83], [0.38, 0.8], [0.43, 0.84], [0.37, 1.04], [0.2, 1.2], [0, 1.24]], c);
    for (const [a, y, r, q] of [[0.4, 1.06, 0.075, 0.33], [1.9, 1.0, 0.09, 0.36], [3.3, 1.08, 0.07, 0.32], [4.6, 0.98, 0.085, 0.37], [5.6, 1.17, 0.06, 0.21], [2.6, 1.18, 0.06, 0.2]] as const) k.ball(r, BONE, { at: [Math.cos(a) * q, y, Math.sin(a) * q], size: [1, 0.7, 1] });
    return { eyes: [0.68, 0.17], tall: 1.28 };
  },
  Fenwick: (k, c) => {
    k.lathe([[0, 0], [0.24, 0.02], [0.27, 0.1], [0.17, 0.32], [0.14, 0.62], [0, 0.66]], light(c, 0.35));
    k.add(new T.TorusKnotGeometry(0.1, 0.07, 60, 10, 1, 3), '#D98B3A', { at: [0, 0.42, -0.24] }).ball(0.22, '#D98B3A', { at: [0, 0.42, -0.26] }).ringOf(0.14, 0.03, BONE, { at: [0.13, 0.42, -0.26], turn: [0, Math.PI / 2, 0] });
    arms(k, light(c, 0.35), c, 0.44, 0.2);
    k.ball(0.21, light(c, 0.35), { at: [0, 0.78, 0] }); smile(k, 0.72, 0.2);
    k.pill(0.025, 0.2, light(c, 0.35), { at: [-0.1, 1.02, 0.05], turn: [0, 0, 0.25] }).pill(0.025, 0.2, light(c, 0.35), { at: [0.1, 1.02, 0.05], turn: [0, 0, -0.25] });
    for (let i = 0; i < 5; i++) k.add(new T.SphereGeometry(0.09, 12, 8), c, { at: [Math.cos(i * 0.8 - 1.6) * 0.02, 0.98, -0.1 - i * 0.03], turn: [-0.7 - i * 0.15, i * 0.5 - 1, 0], size: [0.6, 2.2, 0.3] });
    return { eyes: [1.16, 0.08], tall: 1.34, gap: 0.13 };
  },
  // Tinkers
  'Professor Oops': (k, c) => {
    legs(k, INK, 0.1);
    k.lathe([[0, 0.16], [0.26, 0.17], [0.22, 0.4], [0.17, 0.64], [0, 0.67]], BONE).box(0.1, 0.36, 0.05, c, { at: [0, 0.43, 0.18], turn: [-0.15, 0, 0] });
    arms(k, BONE, c); k.ball(0.24, SKINS[2]!, { at: [0, 0.83, 0] }); smile(k, 0.75, 0.225, 0.06);
    for (const [x, y, z, r] of [[-0.24, 0.92, -0.02, 0.13], [0.24, 0.92, -0.02, 0.13], [-0.17, 1.05, -0.08, 0.12], [0.18, 1.06, -0.08, 0.13], [0, 0.98, -0.18, 0.16]] as const) k.ball(r, '#E6E9F5', { at: [x, y, z] });
    k.ringOf(0.095, 0.03, c, { at: [-0.1, 0.88, 0.21] }).ringOf(0.095, 0.03, c, { at: [0.1, 0.88, 0.21] }).ringOf(0.24, 0.02, INK, { at: [0, 0.9, 0], turn: [Math.PI / 2, 0, 0] });
    k.shape(gearShape(0.12, 8), 0.04, GOLD, { at: [0.36, 0.42, 0.15] });
    return { eyes: [0.88, 0.195], tall: 1.25 };
  },
  Flask: (k, c) => {
    legs(k, dark(c), 0.1); arms(k, light(c, 0.2), BONE, 0.42, 0.29);
    k.lathe([[0, 0.2], [0.3, 0.21], [0.33, 0.28], [0.12, 0.72], [0.11, 0.98], [0.16, 1.0], [0.16, 1.05], [0, 1.05]], '#CFE4FF');
    k.lathe([[0.305, 0.2], [0.345, 0.28], [0.25, 0.49], [0, 0.49]], c); smile(k, 0.42, 0.29, 0.07);
    k.tube(0.09, 0.075, 0.13, '#B98045', { at: [0, 1.11, 0] });
    for (const [x, y, z, r] of [[0.1, 1.27, 0, 0.05], [-0.04, 1.37, 0.03, 0.035], [0.05, 1.46, -0.02, 0.025]] as const) k.ball(r, light(c, 0.5), { at: [x, y, z] });
    return { eyes: [0.57, 0.19], tall: 1.45, gap: 0.075 };
  },
  Bit: (k, c) => {
    k.tube(0.09, 0.09, 0.34, INK, { at: [-0.2, 0.1, 0], turn: [Math.PI / 2, 0, 0] }).tube(0.09, 0.09, 0.34, INK, { at: [0.2, 0.1, 0], turn: [Math.PI / 2, 0, 0] });
    k.box(0.4, 0.34, 0.32, c, { at: [0, 0.37, 0] }, 0.07).box(0.2, 0.12, 0.03, GOLD, { at: [0, 0.4, 0.16] }, 0.01);
    k.pill(0.045, 0.18, '#9AA3C7', { at: [-0.27, 0.4, 0.05], turn: [0.6, 0, -0.4] }).pill(0.045, 0.18, '#9AA3C7', { at: [0.27, 0.4, 0.05], turn: [0.6, 0, 0.4] });
    k.ringOf(0.06, 0.025, '#9AA3C7', { at: [-0.34, 0.27, 0.13] }, 4.5).ringOf(0.06, 0.025, '#9AA3C7', { at: [0.34, 0.27, 0.13] }, 4.5);
    k.tube(0.06, 0.06, 0.1, '#9AA3C7', { at: [0, 0.58, 0] }).box(0.52, 0.38, 0.36, BONE, { at: [0, 0.82, 0] }, 0.09).box(0.42, 0.27, 0.04, INK, { at: [0, 0.82, 0.17] }, 0.03);
    k.tube(0.012, 0.012, 0.2, INK, { at: [0.12, 1.1, 0], turn: [0, 0, -0.2] }).ball(0.055, c, { at: [0.14, 1.22, 0] });
    k.box(0.07, 0.17, 0.17, c, { at: [-0.28, 0.82, 0] }).box(0.07, 0.17, 0.17, c, { at: [0.28, 0.82, 0] });
    return { eyes: [0.84, 0.185], tall: 1.3, gap: 0.1 };
  },
  // Jolts
  Zip: (k, c) => {
    legs(k, INK, 0.1); arms(k, c, INK, 0.47, 0.22);
    k.lathe([[0, 0.2], [0.17, 0.22], [0.2, 0.42], [0.15, 0.63], [0, 0.66]], c);
    const bolt = (s: T.Shape) => { s.moveTo(0.02, 0.13); s.lineTo(-0.07, -0.02); s.lineTo(-0.005, -0.02); s.lineTo(-0.03, -0.13); s.lineTo(0.07, 0.03); s.lineTo(0.005, 0.03); s.closePath(); };
    k.shape(bolt, 0.03, INK, { at: [0, 0.45, 0.2], turn: [-0.1, 0, 0] });
    k.ball(0.24, SKINS[3]!, { at: [0, 0.81, 0] }); smile(k, 0.74, 0.225);
    k.ball(0.25, c, { at: [0, 0.86, -0.03], size: [1.02, 0.92, 1] }).box(0.4, 0.13, 0.12, INK, { at: [0, 0.86, 0.19] }, 0.05);
    k.shape(bolt, 0.05, BONE, { at: [0, 1.18, -0.05], size: 1.9, turn: [0, Math.PI / 2, 0.25] });
    return { eyes: [0.86, 0.225], tall: 1.42, gap: 0.085 };
  },
  Tizzy: (k, c) => {
    for (let i = 0; i < 6; i++) k.ringOf(0.19 - i * 0.006, 0.032, i % 2 ? '#C9CCD8' : '#8E95B5', { at: [0, 0.06 + i * 0.085, 0], turn: [Math.PI / 2 + 0.12, 0, i * 0.7] });
    k.ball(0.2, c, { at: [0, 0.62, 0], size: [1, 0.8, 1] }); arms(k, c, SKINS[4]!, 0.62, 0.23);
    k.ball(0.25, SKINS[4]!, { at: [0, 0.92, 0] }).ball(0.05, '#E9573F', { at: [0, 0.83, 0.23], size: [1.2, 1, 0.6] });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; k.ringOf(0.07, 0.028, i % 2 ? c : dark(c, 0.8), { at: [Math.cos(a) * 0.17, 1.12 + (i % 3) * 0.05, Math.sin(a) * 0.17 - 0.04], turn: [a, a * 2, 0] }); }
    return { eyes: [0.96, 0.225], tall: 1.38 };
  },
  Volta: (k, c) => {
    legs(k, INK, 0.12);
    k.tube(0.24, 0.24, 0.24, INK, { at: [0, 0.34, 0] }).tube(0.24, 0.24, 0.46, c, { at: [0, 0.68, 0] }).tube(0.1, 0.1, 0.1, '#C9CCD8', { at: [0, 0.96, 0] });
    k.box(0.13, 0.035, 0.03, INK, { at: [0, 0.54, 0.24] }, 0.01).box(0.035, 0.13, 0.03, INK, { at: [0, 0.54, 0.24] }, 0.01);
    arms(k, INK, BONE, 0.55, 0.29);
    k.pill(0.02, 0.18, INK, { at: [-0.14, 1.03, 0], turn: [0, 0, 0.5] }).pill(0.02, 0.18, INK, { at: [0.14, 1.03, 0], turn: [0, 0, -0.5] });
    k.ball(0.07, '#7FE7FF', { at: [-0.2, 1.15, 0] }).ball(0.07, '#7FE7FF', { at: [0.2, 1.15, 0] });
    return { eyes: [0.77, 0.215], tall: 1.26 };
  },
  // The uninvited
  'The Gatecrasher': (k, c) => {
    legs(k, INK, 0.17);
    k.lathe([[0, 0.2], [0.32, 0.22], [0.4, 0.52], [0.34, 0.82], [0, 0.88]], c).box(0.62, 0.09, 0.56, INK, { at: [0, 0.32, 0] }).box(0.15, 0.12, 0.05, GOLD, { at: [0, 0.32, 0.28] });
    k.pill(0.13, 0.2, SKINS[4]!, { at: [-0.45, 0.6, 0.05], turn: [0.4, 0, -0.5] }).pill(0.13, 0.2, SKINS[4]!, { at: [0.45, 0.6, 0.05], turn: [0.4, 0, 0.5] });
    k.box(0.5, 0.86, 0.06, '#9A5B2E', { at: [0.56, 0.52, 0.27], turn: [0, -0.35, 0.08] }).box(0.15, 0.25, 0.03, '#7A4522', { at: [0.46, 0.74, 0.29], turn: [0, -0.35, 0.08] }).box(0.15, 0.25, 0.03, '#7A4522', { at: [0.64, 0.74, 0.35], turn: [0, -0.35, 0.08] }).ball(0.04, GOLD, { at: [0.38, 0.48, 0.26] });
    k.ball(0.27, SKINS[4]!, { at: [0, 1.05, 0.02] }).box(0.3, 0.06, 0.05, INK, { at: [0, 0.93, 0.27] }, 0.02);
    for (const x of [-0.06, 0.06]) k.box(0.05, 0.05, 0.03, BONE, { at: [x, 0.925, 0.295] }, 0.01);
    k.tube(0.3, 0.33, 0.05, INK, { at: [0, 1.2, 0] }).tube(0.2, 0.22, 0.24, INK, { at: [0, 1.33, 0] }).tube(0.225, 0.225, 0.05, c, { at: [0, 1.25, 0] });
    return { eyes: [1.08, 0.275], tall: 1.6, size: 1.12 };
  },
  'Plus One': (k, c) => {
    legs(k, INK, 0.11); k.lathe([[0, 0.2], [0.2, 0.22], [0.24, 0.42], [0.17, 0.64], [0, 0.67]], c); arms(k, c, SKINS[1]!);
    k.box(0.15, 0.44, 0.14, BONE, { at: [-0.4, 0.82, 0.08] }, 0.06).box(0.44, 0.15, 0.14, BONE, { at: [-0.4, 0.84, 0.08] }, 0.06);
    k.ball(0.24, SKINS[1]!, { at: [0, 0.83, 0] }); smile(k, 0.77, 0.225, 0.09);
    k.cone(0.16, 0.36, '#8B4DE0', { at: [0.03, 1.2, 0], turn: [0, 0, -0.12] }).ball(0.055, GOLD, { at: [0.055, 1.4, 0] }).ringOf(0.11, 0.022, GOLD, { at: [0.02, 1.12, 0], turn: [Math.PI / 2, 0.12, 0] });
    return { eyes: [0.88, 0.215], tall: 1.45, size: 1.05 };
  },
};

const eyeWhite = new T.MeshBasicMaterial({ color: '#ffffff' });
const eyeInk = new T.MeshBasicMaterial({ color: INK });
const eyeGlow = glow('#7FE7FF', 1.8);
const ball = new T.SphereGeometry(1, 16, 12);

function make(name: string, color: string): Figure {
  const kit = new Kit();
  const info = (HEROES[name] ?? HEROES.Stoke!)(kit, color);
  const node = kit.fuse();
  const eyes = new T.Group();
  const robot = name === 'Bit';
  const gap = info.gap ?? 0.09;
  for (const x of [-gap, gap]) {
    const white = new T.Mesh(ball, robot ? eyeGlow : eyeWhite);
    white.scale.set(0.052, 0.066, 0.03);
    white.position.x = x;
    eyes.add(white);
    if (!robot) {
      const dot = new T.Mesh(ball, eyeInk);
      dot.scale.set(0.027, 0.036, 0.018);
      dot.position.set(x * 0.92, -0.004, 0.024);
      eyes.add(dot);
    }
  }
  eyes.position.set(0, info.eyes[0], info.eyes[1]);
  node.add(eyes);
  return { node, tall: info.tall, eyes(mood) { eyes.scale.y = mood === 'open' ? 1 : 0.15; } };
}
export const toy: Look = { id: 'toy', name: 'Wind-up toys', about: 'The first look. Round shapes and an ink line.', make };
