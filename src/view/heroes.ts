/** A hero on the board: a base that shows team, teammate and hit points, and a figure in the chosen art style. */
import * as T from 'three';
import { FACTIONS } from '../engine/factions';
import { Kit, TALL, glow } from './kit';
import { SIZE, type Figure } from './looks/look';
import { lookNow } from './looks';

const light = (c: string, k = 0.45) => '#' + new T.Color(c).lerp(new T.Color('#ffffff'), k).getHexString();
const ball = new T.SphereGeometry(1, 12, 9);

/**
 * Bases are nearly as wide as a square, so their shape shows all around the figure, even from straight above.
 * `r` is how far the straight sides are from the middle. A triangle sits a little low, or its tip would leave the square.
 */
const BASES = [{ r: 0.425, low: 0 }, { r: 0.39, low: 0 }, { r: 0.25, low: 0.055 }];
const SIDES = [[], [0, 1, 2, 3].map((n) => (n * Math.PI) / 2), [-90, 30, 150].map((d) => (d * Math.PI) / 180)];
/** How far the edge of a base is from its middle, in a direction. */
const edge = (idx: number, a: number) => BASES[idx]!.r / (idx ? Math.max(...SIDES[idx]!.map((n) => Math.cos(a - n))) : 1);
/** Directions from a to b, close together, with the corners of the shape among them. */
function around(idx: number, a: number, b: number): number[] {
  const n = Math.max(3, Math.ceil((b - a) * (idx ? 5 : 11)));
  const list = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const half = idx ? Math.PI / SIDES[idx]!.length : 0;
  for (const s of idx ? SIDES[idx]! : []) for (const turn of [-1, 0, 1, 2]) { const c = s + half + turn * Math.PI * 2; if (c > a + 0.01 && c < b - 0.01) list.push(c); }
  return list.sort((x, y) => x - y);
}
/** The outline of a base, moved in by `inset`. */
const outline = (idx: number, inset: number) => (s: T.Shape) => {
  const k = 1 - inset / BASES[idx]!.r;
  const pts = around(idx, 0, Math.PI * 2).slice(0, -1).map((a) => new T.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(edge(idx, a) * k));
  s.setFromPoints(pts);
  s.closePath();
};
/** A flat band that follows the outline, from direction a to b. Negative insets are outside the base. */
function band(idx: number, from: number, to: number, a = 0, b = Math.PI * 2): T.BufferGeometry {
  const pos: number[] = [], index: number[] = [];
  const { r, low } = BASES[idx]!;
  around(idx, a, b).forEach((d, i) => {
    for (const inset of [from, to]) { const k = edge(idx, d) * (1 - inset / r); pos.push(Math.cos(d) * k, 0, low - Math.sin(d) * k); }
    if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}
/** A glowing line just outside a base, for the hero who is chosen. */
export const halo = (idx: number) => band(idx, -0.055, -0.018);

export interface HeroModel {
  /** Moves with the board position. */
  root: T.Group;
  /** Bounces, leans and squashes. */
  body: T.Group;
  /** The stand. It turns with the view, so a triangle always points up on the screen. */
  base: T.Group;
  idx: number;
  /** Height above the floor. */
  tall: number;
  /** Puts on the art style that is chosen now. */
  dress(): void;
  setHp(hp: number, max: number): void;
  setLook(o: { stunned: boolean; done: boolean; bleeding: boolean; weak: boolean; angry: boolean }): void;
  /** `quarter` is the side of the board the camera is on, in quarter turns. */
  tick(t: number, dt: number, az: number, el: number, quarter: number): void;
}
/** From 0 to 1 as the camera goes to straight above. */
export const overhead = (el: number) => T.MathUtils.smoothstep(el, 1.12, 1.45);
/** How far the figure stands above the floor. */
export const FOOT = 0.05;

const toss = (o: T.Object3D) => o.traverse((m) => { if (m instanceof T.Mesh) m.geometry.dispose(); });

/** The base tells teammates apart: circle, square or triangle. The lit segments are hit points. */
export function makeHero(name: string, idx: number, faction: number): HeroModel {
  const color = FACTIONS[faction]!.color;
  const root = new T.Group();
  const body = new T.Group();
  body.position.y = FOOT;
  const high = TALL * (SIZE[name] ?? 1);

  const { low } = BASES[idx]!;
  const flat: [number, number, number] = [-Math.PI / 2, 0, 0];
  const base = new T.Group();
  base.add(new Kit()
    .shape(outline(idx, 0.015), 0.02, color, { at: [0, 0.025, low], turn: flat })
    .shape(outline(idx, 0.085), 0.002, '#12172F', { at: [0, 0.038, low], turn: flat }).fuse(0.016));
  root.add(base, body);

  const pips = new T.Group();
  pips.position.y = 0.0565;
  base.add(pips);
  const lit = glow(faction === 3 ? '#FFE27A' : light(color, 0.25), 1.5);
  const unlit = new T.MeshBasicMaterial({ color: '#39406B' });
  let shown = '';

  // Things that show a condition.
  const stars = new T.Group();
  const star = new T.Shape();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2; const r = i % 2 ? 0.028 : 0.064; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const starGeo = new T.ExtrudeGeometry(star, { depth: 0.016, bevelEnabled: false });
  const starMat = glow('#FFE27A', 1.5);
  for (let i = 0; i < 4; i++) { const m = new T.Mesh(starGeo, starMat); const a = (i / 4) * Math.PI * 2; m.position.set(Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22); stars.add(m); }
  stars.position.y = high + 0.02;
  stars.visible = false;
  const drips = new T.Group();
  const dripMat = glow('#FF3B4E', 1.1);
  for (let i = 0; i < 3; i++) drips.add(new T.Mesh(ball, dripMat));
  drips.visible = false;
  const slime = new T.Mesh(new T.TorusGeometry(0.22, 0.022, 8, 24), glow('#B6F23C', 1.1));
  slime.rotation.x = Math.PI / 2;
  slime.position.y = 0.12;
  slime.visible = false;
  const temper = new T.Mesh(ball, glow('#FF5A2E', 1.5));
  temper.visible = false;
  body.add(stars, drips, slime, temper);
  const phase = (name.length * 1.7 + idx * 2.1) % 6;
  let asleep = false;
  let fig: Figure | null = null;
  const hold = new T.Group();
  body.add(hold);
  const dress = () => {
    if (fig) { hold.remove(fig.node); toss(fig.node); }
    fig = lookNow().make(name, color);
    hold.add(fig.node);
    fig.eyes?.(asleep ? 'dizzy' : 'open');
  };
  dress();

  return {
    root, body, base, idx, tall: high + FOOT, dress,
    setHp(hp, max) {
      const key = hp + '/' + max;
      if (key === shown) return;
      shown = key;
      toss(pips);
      pips.clear();
      const gap = 0.13, full = (Math.PI * 2) / max;
      for (let i = 0; i < max; i++) {
        const from = i * full + Math.PI / 2;
        const seg = new T.Mesh(band(idx, 0.095, 0.15, from + gap / 2, from + full - gap / 2), i < hp ? lit : unlit);
        pips.add(seg);
      }
    },
    setLook(o) {
      asleep = o.stunned;
      stars.visible = o.stunned;
      drips.visible = o.bleeding;
      slime.visible = o.weak;
      temper.visible = o.angry;
      fig?.eyes?.(o.stunned ? 'dizzy' : 'open');
    },
    tick(t, dt, az, el, quarter) {
      const to = (quarter * Math.PI) / 2 - base.rotation.y;
      base.rotation.y += Math.atan2(Math.sin(to), Math.cos(to)) * (1 - Math.exp(-dt * 10));
      const p = t + phase;
      const f = fig!;
      const s = high / f.tall, breath = Math.sin(p * 2.2);
      hold.scale.set(s * (1 - breath * 0.01), s * (1 + breath * 0.018), s * (1 - breath * 0.01));
      hold.rotation.z = asleep ? Math.sin(t * 1.7) * 0.09 : 0;
      if (!asleep) f.eyes?.((p * 0.31) % 1 > 0.965 ? 'shut' : 'open');
      // From high up, all you get is hair. So they lean back a little and look up at the player.
      // From straight above they stand up again, or they would hide the shape of their base.
      const facing = Math.cos(body.rotation.y - az);
      const lean = f.flat || asleep ? 0 : Math.max(0, facing) * Math.min(0.42, Math.max(0, el - 0.3) * 0.6) * (1 - overhead(el));
      hold.rotation.x += (-lean - hold.rotation.x) * (1 - Math.exp(-dt * 7));
      f.tick?.(t, dt, { face: body.rotation.y, az, el });
      if (stars.visible) { stars.rotation.y = t * 2.4; for (const m of stars.children) m.rotation.y = -t * 2.4; }
      if (drips.visible) drips.children.forEach((m, i) => { const k = (t * 0.7 + i / 3) % 1; m.position.set(Math.cos(i * 2.1) * 0.2, 0.42 - k * 0.4, Math.sin(i * 2.1) * 0.2 + 0.04); m.scale.set(0.022, 0.036, 0.022).multiplyScalar(1 - k * 0.5); });
      if (temper.visible) { temper.position.set(0.14, high - 0.04, 0.08); temper.scale.setScalar(0.04 + Math.abs(Math.sin(t * 5)) * 0.02); }
    },
  };
}
