/** A hero on the board: a base that shows team, teammate and hit points, and a figure in the chosen art style. */
import * as T from 'three';
import { FACTIONS } from '../engine/factions';
import { Kit, TALL, glow } from './kit';
import { SIZE, type Figure } from './looks/look';
import { lookNow } from './looks';

const light = (c: string, k = 0.45) => '#' + new T.Color(c).lerp(new T.Color('#ffffff'), k).getHexString();
const ball = new T.SphereGeometry(1, 12, 9);
/** The base is this wide. A square is 1 wide, so there is plenty of floor around every hero. */
const BASE = 0.27;

export interface HeroModel {
  /** Moves with the board position. */
  root: T.Group;
  /** Bounces, leans and squashes. */
  body: T.Group;
  /** Height above the floor. */
  tall: number;
  /** Puts on the art style that is chosen now. */
  dress(): void;
  setHp(hp: number, max: number): void;
  setLook(o: { stunned: boolean; done: boolean; bleeding: boolean; weak: boolean; angry: boolean }): void;
  tick(t: number, dt: number, az: number, el: number): void;
}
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

  const base = new Kit();
  const top = '#12172F';
  const B = BASE;
  if (idx === 0) base.tube(B, B + 0.02, 0.05, color, { at: [0, 0.025, 0] }).tube(B * 0.82, B * 0.82, 0.008, top, { at: [0, 0.051, 0] });
  else if (idx === 1) base.box(B * 1.84, 0.05, B * 1.84, color, { at: [0, 0.025, 0] }, 0.02).box(B * 1.54, 0.012, B * 1.54, top, { at: [0, 0.049, 0] }, 0.005);
  else base.tube(B * 1.16, B * 1.22, 0.05, color, { at: [0, 0.025, 0.02], turn: [0, Math.PI, 0] }, 3).tube(B * 0.92, B * 0.92, 0.008, top, { at: [0, 0.051, 0.02], turn: [0, Math.PI, 0] }, 3);
  root.add(base.fuse(0.012), body);

  const pips = new T.Group();
  pips.position.y = 0.058;
  if (idx === 2) { pips.position.z = 0.02; pips.scale.setScalar(0.74); }
  root.add(pips);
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
    root, body, tall: high + FOOT, dress,
    setHp(hp, max) {
      const key = hp + '/' + max;
      if (key === shown) return;
      shown = key;
      toss(pips);
      pips.clear();
      const gap = 0.13;
      for (let i = 0; i < max; i++) {
        const a = (i / max) * Math.PI * 2 + Math.PI / 2;
        const seg = new T.Mesh(new T.RingGeometry(B * 0.56, B * 0.78, 8, 1, a + gap / 2, (Math.PI * 2) / max - gap), i < hp ? lit : unlit);
        seg.rotation.x = -Math.PI / 2;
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
    tick(t, dt, az, el) {
      const p = t + phase;
      const f = fig!;
      const s = high / f.tall, breath = Math.sin(p * 2.2);
      hold.scale.set(s * (1 - breath * 0.01), s * (1 + breath * 0.018), s * (1 - breath * 0.01));
      hold.rotation.z = asleep ? Math.sin(t * 1.7) * 0.09 : 0;
      if (!asleep) f.eyes?.((p * 0.31) % 1 > 0.965 ? 'shut' : 'open');
      // Seen from above, all you get is hair. So they lean back a little and look up at the player.
      const facing = Math.cos(body.rotation.y - az);
      const lean = f.flat || asleep ? 0 : Math.max(0, facing) * Math.min(0.42, Math.max(0, el - 0.3) * 0.6);
      hold.rotation.x += (-lean - hold.rotation.x) * (1 - Math.exp(-dt * 7));
      f.tick?.(t, dt, { face: body.rotation.y, az, el });
      if (stars.visible) { stars.rotation.y = t * 2.4; for (const m of stars.children) m.rotation.y = -t * 2.4; }
      if (drips.visible) drips.children.forEach((m, i) => { const k = (t * 0.7 + i / 3) % 1; m.position.set(Math.cos(i * 2.1) * 0.2, 0.42 - k * 0.4, Math.sin(i * 2.1) * 0.2 + 0.04); m.scale.set(0.022, 0.036, 0.022).multiplyScalar(1 - k * 0.5); });
      if (temper.visible) { temper.position.set(0.14, high - 0.04, 0.08); temper.scale.setScalar(0.04 + Math.abs(Math.sin(t * 5)) * 0.02); }
    },
  };
}
