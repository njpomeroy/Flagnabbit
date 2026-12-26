/** Bursts, beams, comic words and the clock they all run on. */
import * as T from 'three';
import type { DamageType } from '../deck/schema';
import { BONE, INK, ease, glow } from './kit';

export const TYPE_COLOR: Record<DamageType, string> = { hard: '#FF8A3D', sharp: '#F1F5FF', energy: '#5CF0FF', mental: '#FF7AE0', stun: '#FFE27A' };
const WORDS: Record<DamageType | 'miss' | 'block' | 'boom', string[]> = {
  hard: ['Bonk!', 'Wham!', 'Kapow!', 'Thwack!'], sharp: ['Shink!', 'Snikt!', 'Slice!', 'Yeowch!'], energy: ['Zap!', 'Fzzt!', 'Sizzle!', 'Kzzrt!'],
  mental: ['Whuh?', 'Eeep!', 'Wobble!', 'Yikes!'], stun: ['Dizzy!', 'Whoa!', 'Bzoing!'], miss: ['Whiff!', 'Swish!', 'Nope!', 'Missed!'],
  block: ['Clang!', 'Tink!', 'Ha!'], boom: ['Kaboom!', 'Blammo!'],
};
let turnOfPhrase = 0;
export const wordFor = (k: keyof typeof WORDS) => WORDS[k][turnOfPhrase++ % WORDS[k].length]!;

/** Animation clock. Everything can be sped up or rushed to the end. */
export class Clock {
  speed = 1;
  rush = false;
  private jobs = new Set<(dt: number) => boolean>();
  tick(dt: number) { for (const j of [...this.jobs]) if (j(dt * this.speed)) this.jobs.delete(j); }
  run(len: number, fn: (k: number) => void, shape: (t: number) => number = ease.line): Promise<void> {
    if (this.rush || len <= 0) { fn(shape(1)); return Promise.resolve(); }
    return new Promise((done) => {
      let t = 0;
      fn(shape(0));
      this.jobs.add((dt) => {
        t = this.rush ? len : Math.min(len, t + dt);
        fn(shape(t / len));
        if (t >= len) { done(); return true; }
        return false;
      });
    });
  }
  wait(len: number) { return this.run(len, () => {}); }
}

interface Bit { p: T.Vector3; v: T.Vector3; life: number; age: number; size: number; pull: number; spin: number }
const POOL = 520;
export class Sparks {
  mesh: T.InstancedMesh;
  private bits: (Bit | null)[] = Array(POOL).fill(null);
  private next = 0;
  private m = new T.Matrix4();
  private q = new T.Quaternion();
  private s = new T.Vector3();
  private busy = false;
  constructor() {
    this.mesh = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshBasicMaterial({ color: '#ffffff' }), POOL);
    this.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(POOL * 3), 3);
    this.mesh.frustumCulled = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < POOL; i++) this.mesh.setMatrixAt(i, this.m);
  }
  burst(at: T.Vector3, colors: string[], n: number, o: { speed?: number; up?: number; size?: number; life?: number; pull?: number; bright?: number; spread?: number } = {}) {
    const { speed = 3, up = 2.4, size = 0.07, life = 0.7, pull = 9, bright = 1, spread = 0.1 } = o;
    const c = new T.Color();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      const v = new T.Vector3(Math.cos(a) * r * speed, up * (0.3 + Math.random()), Math.sin(a) * r * speed);
      this.bits[this.next] = { p: at.clone().add(new T.Vector3((Math.random() - 0.5) * spread * 2, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread * 2)), v, life: life * (0.6 + Math.random() * 0.6), age: 0, size: size * (0.5 + Math.random()), pull, spin: Math.random() * 10 };
      this.mesh.setColorAt(this.next, c.set(colors[i % colors.length]!).multiplyScalar(bright));
      this.next = (this.next + 1) % POOL;
    }
    this.mesh.instanceColor!.needsUpdate = true;
    this.busy = true;
  }
  tick(dt: number) {
    if (!this.busy) return;
    this.busy = false;
    for (let i = 0; i < POOL; i++) {
      const b = this.bits[i];
      if (!b) continue;
      this.busy = true;
      b.age += dt;
      if (b.age >= b.life) { this.bits[i] = null; this.m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this.m); continue; }
      b.v.y -= b.pull * dt;
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < 0.04 && b.v.y < 0 && Math.abs(b.p.x) < 5.4 && Math.abs(b.p.z) < 6.4) { b.p.y = 0.04; b.v.y *= -0.45; b.v.x *= 0.7; b.v.z *= 0.7; }
      const k = b.size * (1 - (b.age / b.life) ** 2);
      this.q.setFromAxisAngle(new T.Vector3(0.6, 0.8, 0), b.spin + b.age * 7);
      this.mesh.setMatrixAt(i, this.m.compose(b.p, this.q, this.s.setScalar(k)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const wordTextures = new Map<string, { t: T.CanvasTexture; ratio: number }>();
function wordTexture(text: string, color: string, burst: boolean) {
  const key = text + color + burst;
  const old = wordTextures.get(key);
  if (old) return old;
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = '84px "Bowlby One", Impact, sans-serif';
  g.font = font;
  const w = g.measureText(text).width;
  c.width = Math.ceil(w + (burst ? 190 : 40));
  c.height = burst ? 230 : 130;
  const cx = c.width / 2, cy = c.height / 2;
  g.lineJoin = 'round';
  if (burst) {
    g.beginPath();
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = i % 2 ? 0.74 : 0.95 + ((i * 7) % 5) * 0.012;
      g.lineTo(cx + Math.cos(a) * (c.width / 2 - 8) * k, cy + Math.sin(a) * (c.height / 2 - 8) * k);
    }
    g.closePath();
    g.fillStyle = color; g.strokeStyle = INK; g.lineWidth = 9;
    g.fill(); g.stroke();
  }
  g.font = font;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save();
  g.translate(cx, cy + 5);
  if (burst) g.rotate(-0.07);
  g.strokeStyle = INK; g.lineWidth = 17; g.strokeText(text, 0, 0);
  g.fillStyle = burst ? BONE : color; g.fillText(text, 0, 0);
  g.restore();
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  const made = { t, ratio: c.width / c.height };
  wordTextures.set(key, made);
  if (wordTextures.size > 80) { const [k, v] = wordTextures.entries().next().value!; v.t.dispose(); wordTextures.delete(k); }
  return made;
}

export class Fx {
  group = new T.Group();
  sparks = new Sparks();
  constructor(public clock: Clock) { this.group.add(this.sparks.mesh); }
  tick(dt: number) { this.sparks.tick(dt * this.clock.speed); }

  word(at: T.Vector3, text: string, color: string, o: { burst?: boolean; size?: number; life?: number; rise?: number } = {}) {
    // Leave room for the hit point badge that floats over every head.
    at = at.clone().add(new T.Vector3(0, 0.62, 0));
    if (this.clock.rush) return;
    const { burst = true, size = 0.72, life = 0.95, rise = 0.5 } = o;
    const { t, ratio } = wordTexture(text, color, burst);
    const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, toneMapped: false }));
    s.renderOrder = 20;
    const base = at.clone();
    this.group.add(s);
    void this.clock.run(life, (k) => {
      const pop = k < 0.22 ? ease.back(k / 0.22) : 1;
      s.scale.set(size * ratio * pop, size * pop, 1);
      s.position.copy(base).y += k * rise;
      s.material.opacity = k > 0.72 ? 1 - (k - 0.72) / 0.28 : 1;
    }).then(() => { this.group.remove(s); s.material.dispose(); });
  }
  ring(at: T.Vector3, color: string, to = 1.6, len = 0.5, bright = 1.6) {
    if (this.clock.rush) return;
    const m = new T.Mesh(new T.RingGeometry(0.82, 1, 48), glow(color, bright, { transparent: true, side: T.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.copy(at).y = Math.max(0.03, at.y);
    this.group.add(m);
    void this.clock.run(len, (k) => { m.scale.setScalar(0.1 + ease.out(k) * to); (m.material as T.MeshBasicMaterial).opacity = 1 - k * k; })
      .then(() => { this.group.remove(m); m.geometry.dispose(); (m.material as T.Material).dispose(); });
  }
  flash(at: T.Vector3, color: string, size = 0.8) {
    if (this.clock.rush) return;
    const m = new T.Mesh(new T.IcosahedronGeometry(1, 2), glow(color, 2.4, { transparent: true, depthWrite: false }));
    m.position.copy(at);
    this.group.add(m);
    void this.clock.run(0.24, (k) => { m.scale.setScalar(size * (0.35 + ease.out(k) * 0.65)); (m.material as T.MeshBasicMaterial).opacity = 1 - k; })
      .then(() => { this.group.remove(m); m.geometry.dispose(); (m.material as T.Material).dispose(); });
  }
  /** A bolt that joins two points, redrawn each frame so it crackles. */
  async beam(a: T.Vector3, b: T.Vector3, color: string, len = 0.34) {
    if (this.clock.rush) return;
    const far = a.distanceTo(b);
    const core = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1, 10), glow('#ffffff', 2.2));
    const halo = new T.Mesh(new T.CylinderGeometry(0.13, 0.13, 1, 12), glow(color, 1.7, { transparent: true, opacity: 0.55, depthWrite: false }));
    const g = new T.Group();
    g.add(core, halo);
    const zig = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: new T.Color(color).multiplyScalar(2.2) }));
    this.group.add(g, zig);
    const dir = b.clone().sub(a).normalize();
    g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
    await this.clock.run(len, (k) => {
      const reach = Math.min(1, k * 3.4), fade = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
      g.position.copy(a).addScaledVector(dir, (far * reach) / 2);
      const wob = fade * (0.8 + Math.random() * 0.45);
      core.scale.set(wob, far * reach, wob); halo.scale.set(wob * 1.1, far * reach, wob * 1.1);
      const pts: T.Vector3[] = [];
      const n = Math.max(3, Math.round(far * 4));
      for (let i = 0; i <= n; i++) { const p = a.clone().addScaledVector(dir, (far * reach * i) / n); if (i && i < n) p.add(new T.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4)); pts.push(p); }
      zig.geometry.setFromPoints(pts);
      zig.visible = fade > 0.4;
    });
    this.group.remove(g, zig);
    core.geometry.dispose(); halo.geometry.dispose(); zig.geometry.dispose();
  }
  /** Sends something flying. High arcs are for thrown things. */
  async fly(thing: T.Object3D, a: T.Vector3, b: T.Vector3, o: { arc: number; len: number; spin?: number; trail?: string; bright?: number }) {
    if (this.clock.rush) return;
    this.group.add(thing);
    let last = 0;
    await this.clock.run(o.len, (k) => {
      thing.position.lerpVectors(a, b, k).y += Math.sin(k * Math.PI) * o.arc;
      thing.rotation.x += o.spin ?? 0.3;
      thing.rotation.y += (o.spin ?? 0.3) * 0.6;
      if (o.trail && k - last > 0.05) { last = k; this.sparks.burst(thing.position, [o.trail], 2, { speed: 0.3, up: 0.2, size: 0.055, life: 0.4, pull: 0, bright: o.bright ?? 1 }); }
    });
    this.group.remove(thing);
  }
}
