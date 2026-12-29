/** Everything on and around the board that is not a hero. */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BASES, colOf, rowOf } from '../engine/board';
import { FACTIONS } from '../engine/factions';
import { COLS, ROWS, type Sq } from '../engine/types';
import { BONE, GOLD, INK, Kit, TALL, gearShape, toon } from './kit';

/** Center of a square in the 3D world. Row A is at the back. */
export const place = (s: Sq, y = 0) => new T.Vector3(colOf(s) - (COLS - 1) / 2, y, rowOf(s) - (ROWS - 1) / 2);

// ------------------------------------------------------------------ pictures

export function drawIcon(body: string, color: string, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.scale(size / 512, size / 512);
  g.fillStyle = color;
  // Icon bodies are plain <path> elements.
  for (const m of body.matchAll(/<path[^>]*\sd="([^"]+)"/g)) g.fill(new Path2D(m[1]), 'evenodd');
  return c;
}
const textures = new Map<string, T.CanvasTexture>();
export function iconTexture(name: string, body: string, color: string): T.CanvasTexture {
  const key = name + color;
  let t = textures.get(key);
  if (!t) {
    t = new T.CanvasTexture(drawIcon(body, color, 128));
    t.colorSpace = T.SRGBColorSpace;
    textures.set(key, t);
  }
  return t;
}

// --------------------------------------------------------------------- board

export type Tint = [r: number, g: number, b: number, a: number];
export class Board {
  group = new T.Group();
  private data = new Uint8Array(COLS * ROWS * 4);
  private map = new T.DataTexture(this.data, COLS, ROWS, T.RGBAFormat);
  private waves = Array.from({ length: 5 }, () => new T.Vector4(0, 0, -99, 0));
  private waveColors = Array.from({ length: 5 }, () => new T.Color('#fff'));
  private nextWave = 0;
  private mat: T.ShaderMaterial;
  private gears: { mesh: T.Object3D; rate: number; axis: 'x' | 'y' }[] = [];

  constructor(env: T.Texture, seats: number[]) {
    this.map.minFilter = this.map.magFilter = T.NearestFilter;
    this.map.needsUpdate = true;
    const slab = new T.Mesh(new RoundedBoxGeometry(COLS + 0.9, 0.42, ROWS + 0.9, 4, 0.12),
      new T.MeshPhysicalMaterial({ color: '#0a1036', roughness: 0.75, metalness: 0, specularIntensity: 0.25, clearcoat: 0.45, clearcoatRoughness: 0.16, envMap: env, envMapIntensity: 0.2 }));
    slab.position.y = -0.215;
    // It must cast too, or the heroes' shadows fall through it onto the gears below.
    slab.castShadow = slab.receiveShadow = true;
    this.group.add(slab);

    const bases = seats.filter((f) => BASES[f] !== undefined);
    this.mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        t: { value: 0 }, tint: { value: this.map },
        line: { value: new T.Color(GOLD) },
        waves: { value: this.waves }, waveColors: { value: this.waveColors },
        homes: { value: Array.from({ length: 4 }, (_, i) => { const b = bases[i]; const p = b === undefined ? null : place(BASES[b]!); return new T.Vector3(p?.x ?? -99, p?.z ?? -99, 1); }) },
        homeColors: { value: Array.from({ length: 4 }, (_, i) => new T.Color(FACTIONS[bases[i] ?? 0]!.color)) },
      },
      vertexShader: 'varying vec2 p; void main(){ p = vec2(position.x, -position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec2 p; uniform float t; uniform sampler2D tint; uniform vec3 line;
        uniform vec4 waves[5]; uniform vec3 waveColors[5]; uniform vec3 homes[4]; uniform vec3 homeColors[4];
        float box(vec2 q, float r, float k){ vec2 d = abs(q) - vec2(r - k); return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - k; }
        void main(){
          vec2 g = p + vec2(${COLS / 2}.0, ${ROWS / 2}.0);
          vec2 cell = floor(g), f = fract(g) - 0.5;
          vec2 aa = fwidth(g);
          vec2 d = abs(fract(g + 0.5) - 0.5);
          vec2 l = 1.0 - smoothstep(vec2(0.018), vec2(0.018) + aa * 1.3, d);
          vec2 soft = exp(-d * 15.0) * 0.17;
          float lines = max(l.x, l.y), halo = max(soft.x, soft.y);
          float power = 1.05 + 0.18 * sin(t * 0.9 + (p.x + p.y) * 0.5);
          vec3 lc = line;
          for (int i = 0; i < 5; i++) {
            float age = t - waves[i].z;
            if (age < 0.0 || age > 3.0) continue;
            float r = distance(p, waves[i].xy);
            float w = exp(-pow((r - age * 7.0) * 1.1, 2.0)) * (1.0 - age / 3.0) * waves[i].w;
            lc = mix(lc, waveColors[i], min(1.0, w * 1.2)); power += w * 2.2; halo += w * 0.13;
          }
          vec3 col = lc * power * (lines + halo);
          float a = clamp(max(lines, halo * 1.4), 0.0, 1.0);
          float dark = mod(cell.x + cell.y, 2.0) * 0.05;
          col += vec3(0.35, 0.42, 0.9) * dark; a = max(a, dark);
          for (int i = 0; i < 4; i++) {
            vec2 q = p - homes[i].xy; float r = length(q);
            if (r > 0.75) continue;
            float sq = box(q, 0.46, 0.08);
            float ring = 1.0 - smoothstep(0.0, 0.03, abs(sq) - 0.03);
            float spin = step(0.5, fract((atan(q.y, q.x) / 6.2832) * 8.0 + t * 0.12));
            float dash = (1.0 - smoothstep(0.0, 0.02, abs(r - 0.33) - 0.025)) * spin;
            float inside = sq < 0.0 ? 0.42 : 0.0;
            float k = max(max(ring, dash), inside);
            col = mix(col, homeColors[i] * (0.55 + max(ring, dash) * 1.0), k); a = max(a, k);
          }
          vec4 c = texture2D(tint, (cell + 0.5) / vec2(${COLS}.0, ${ROWS}.0));
          if (c.a > 0.0) {
            float s = box(f, 0.44, 0.1);
            float edge = 1.0 - smoothstep(0.0, 0.02, abs(s) - 0.018);
            float fill = s < 0.0 ? 0.62 + 0.1 * sin(t * 4.0) : 0.0;
            float k = max(edge, fill) * c.a;
            col = mix(col, c.rgb * (0.9 + edge * 0.9), k); a = max(a, k);
          }
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
    const top = new T.Mesh(new T.PlaneGeometry(COLS + 0.06, ROWS + 0.06), this.mat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.004;
    top.renderOrder = 1;
    this.group.add(top);
    this.label();
    this.clockwork();
  }

  private letters = new T.CanvasTexture(Object.assign(document.createElement('canvas'), { width: (COLS + 0.9) * 128, height: (ROWS + 0.9) * 128 }));
  /** The side the camera is on, in quarter turns. */
  quarter = 0;
  /** A-L down the sides and 1-10 along the ends, like the original map. */
  private label() {
    const t = this.letters;
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    this.write();
    const m = new T.Mesh(new T.PlaneGeometry(COLS + 0.9, ROWS + 0.9), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.003;
    this.group.add(m);
  }
  private write() {
    const c = this.letters.image as HTMLCanvasElement, g = c.getContext('2d')!;
    const px = 128, m = 0.235;
    g.clearRect(0, 0, c.width, c.height);
    g.font = `600 ${px * 0.27}px "Barlow Semi Condensed", sans-serif`;
    g.fillStyle = GOLD;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const put = (text: string, x: number, y: number) => { g.save(); g.translate(x * px, y * px); g.rotate((-this.quarter * Math.PI) / 2); g.fillText(text, 0, 0); g.restore(); };
    for (let r = 0; r < ROWS; r++) for (const x of [m, COLS + 0.9 - m]) put('ABCDEFGHIJKL'[r]!, x, r + 0.95);
    for (let k = 0; k < COLS; k++) for (const y of [m, ROWS + 0.9 - m]) put(String(k + 1), k + 0.95, y);
    this.letters.needsUpdate = true;
  }
  /** Turns the letters so they read the right way up from where the camera is. */
  face(az: number) {
    const now = az / (Math.PI / 2);
    if (Math.abs(now - this.quarter) < 0.62) return;
    this.quarter = Math.round(now);
    this.write();
  }

  /** The arena is a wind-up toy: gears under the slab and a key on the side. */
  private clockwork() {
    const gear = (r: number, teeth: number, color: string, x: number, y: number, z: number, rate: number) => {
      const g = new Kit().shape(gearShape(r, teeth), 0.28, color).tube(r * 0.2, r * 0.2, 0.9, '#8E95B5', { turn: [Math.PI / 2, 0, 0] }).fuse();
      g.rotation.x = Math.PI / 2;
      const hold = new T.Group();
      hold.add(g);
      hold.position.set(x, y, z);
      this.group.add(hold);
      this.gears.push({ mesh: hold, rate, axis: 'y' });
    };
    gear(3.6, 28, '#D99A1C', 0, -0.85, 0.4, 0.12);
    gear(2, 16, '#E9573F', -3.6, -1.35, -3.2, -0.21);
    gear(2.2, 18, '#2F7DF6', 3.2, -1.4, 3.4, -0.187);
    gear(1.3, 11, '#2FB457', 3.5, -1.0, -3.6, 0.31);
    gear(1.2, 10, '#FFC51F', -3.5, -1.05, 4, 0.33);
    gear(2.6, 21, '#8E95B5', 0.2, -1.95, 0, -0.16);
    const hub = new Kit().lathe([[0, -3.9], [0.35, -3.8], [0.6, -3.1], [1.4, -2.5], [1.6, -2.2], [0, -2.1]], '#5A5F7C').ball(0.36, GOLD, { at: [0, -4.0, 0] }).fuse();
    this.group.add(hub);
    const key = new Kit().tube(0.16, 0.16, 1.2, '#D99A1C', { turn: [0, 0, Math.PI / 2] })
      .ringOf(0.55, 0.17, GOLD, { at: [1.0, 0.6, 0], turn: [0, 0, 0] }).ringOf(0.55, 0.17, GOLD, { at: [1.0, -0.6, 0] }).fuse();
    key.position.set(COLS / 2 + 1, -0.75, 0);
    this.group.add(key);
    this.gears.push({ mesh: key, rate: 0.9, axis: 'x' });
  }

  paintSquares(tints: Map<Sq, Tint>) {
    this.data.fill(0);
    // The shader looks rows up from the back, the same order as the squares.
    for (const [s, c] of tints) this.data.set(c.map((x) => Math.round(Math.min(1, x) * 255)), s * 4);
    this.map.needsUpdate = true;
  }
  wave(at: T.Vector3, color: string, strength = 1) {
    this.waves[this.nextWave]!.set(at.x, at.z, this.mat.uniforms.t!.value as number, strength);
    this.waveColors[this.nextWave]!.set(color);
    this.nextWave = (this.nextWave + 1) % 5;
  }
  tick(t: number, dt: number) {
    this.mat.uniforms.t!.value = t;
    for (const g of this.gears) g.mesh.rotation[g.axis] += g.rate * dt;
  }
}

// ----------------------------------------------------------------------- sky

export function makeSky(): { group: T.Group; tick(t: number): void } {
  const group = new T.Group();
  const dome = new T.Mesh(new T.SphereGeometry(120, 32, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d;
      vec3 hex(float r, float g, float b){ return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
      void main(){
        float h = d.y;
        vec3 low = hex(74.0, 120.0, 226.0), mid = hex(100.0, 149.0, 237.0), pale = hex(196.0, 222.0, 255.0), high = hex(58.0, 104.0, 214.0);
        vec3 c = h < 0.0 ? mix(pale, low, smoothstep(0.0, -0.6, h)) : mix(pale, mix(mid, high, smoothstep(0.2, 0.9, h)), smoothstep(0.0, 0.28, h));
        float a = atan(d.z, d.x) / 6.28318 * 18.0;
        c = mix(c, c * 1.09, step(0.25, abs(fract(a) - 0.5)) * smoothstep(-0.5, 0.0, h) * (1.0 - smoothstep(0.35, 0.8, h)));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  group.add(dome);
  const puff = toon('#F1F6FF', { emissive: '#7FA6FF', emissiveIntensity: 0.16 });
  const ball = new T.SphereGeometry(1, 20, 14);
  const clouds: { g: T.Object3D; a: number; r: number; v: number; y: number }[] = [];
  const spots: [number, number, number][] = [];
  for (let i = 0; i < 14; i++) spots.push([i * 2.399, 24 + ((i * 7) % 5) * 6, -8 + ((i * 11) % 7) * 2.6]);
  // More of them far below, for when the camera looks down.
  for (let i = 0; i < 16; i++) spots.push([i * 2.399 + 1, 7 + i * 1.7, -20 - ((i * 5) % 4) * 3]);
  for (const [n, [a, r, y]] of spots.entries()) {
    const g = new T.Group();
    const count = 4 + (n % 3);
    const many = new T.InstancedMesh(ball, puff, count + 1);
    const m = new T.Matrix4();
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * 1.5;
      const s = 1.05 + Math.sin(((i + 0.5) / count) * Math.PI) * 1.15 + ((n + i) % 2) * 0.25;
      m.makeScale(s, s * 0.86, s * 0.8).setPosition(x, s * 0.42, ((i * n) % 3) * 0.3);
      many.setMatrixAt(i, m);
    }
    m.makeScale(count * 0.95, 0.6, 1.2).setPosition(0, 0.05, 0);
    many.setMatrixAt(count, m);
    many.frustumCulled = false;
    g.add(many);
    g.scale.setScalar(0.8 + (n % 4) * 0.25);
    group.add(g);
    clouds.push({ g, a, r, v: 0.004 + (n % 3) * 0.003, y });
  }
  return {
    group,
    tick(t) {
      for (const c of clouds) {
        const a = c.a + t * c.v;
        c.g.position.set(Math.cos(a) * c.r, c.y + Math.sin(t * 0.2 + c.a) * 0.4, Math.sin(a) * c.r);
        c.g.lookAt(0, c.y, 0);
      }
    },
  };
}

// --------------------------------------------------------------------- props

const EMBLEMS: ((s: T.Shape) => void)[] = [
  // flame, leaf, gear, bolt: teams stay apart without relying on color
  (s) => { s.moveTo(0, 0.13); s.quadraticCurveTo(0.13, 0.0, 0.07, -0.1); s.quadraticCurveTo(0, -0.15, -0.07, -0.1); s.quadraticCurveTo(-0.12, -0.02, -0.04, 0.03); s.quadraticCurveTo(-0.02, 0.1, 0, 0.13); },
  (s) => { s.moveTo(-0.11, -0.11); s.quadraticCurveTo(-0.13, 0.1, 0.11, 0.12); s.quadraticCurveTo(0.12, -0.12, -0.11, -0.11); },
  gearShape(0.125, 7),
  (s) => { s.moveTo(0.03, 0.14); s.lineTo(-0.09, -0.02); s.lineTo(-0.01, -0.02); s.lineTo(-0.04, -0.14); s.lineTo(0.09, 0.03); s.lineTo(0.01, 0.03); s.closePath(); },
];

export interface Prop { root: T.Group; tick(t: number, eye: T.Camera): void }

export function makeFlag(team: number): Prop {
  const color = FACTIONS[team]!.color;
  const root = new T.Group();
  root.add(new Kit().tube(0.022, 0.026, 1.1, BONE, { at: [0, 0.55, 0] }).ball(0.05, GOLD, { at: [0, 1.12, 0] }).fuse());
  const geo = new T.PlaneGeometry(0.56, 0.36, 12, 4);
  geo.translate(0.3, 0, 0);
  const cloth = new T.Mesh(geo, toon(color, { side: T.DoubleSide }));
  const trim = new T.Mesh(new T.PlaneGeometry(0.6, 0.4, 12, 4).translate(0.3, 0, 0), new T.MeshBasicMaterial({ color: INK, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
  const sign = new T.Shape();
  EMBLEMS[team]?.(sign);
  const badge = new T.Mesh(new T.ShapeGeometry(sign), new T.MeshBasicMaterial({ color: BONE, side: T.DoubleSide }));
  const badge2 = badge.clone();
  const sheet = new T.Group();
  sheet.position.y = 0.9;
  sheet.add(cloth, trim, badge, badge2);
  cloth.castShadow = true;
  root.add(sheet);
  const wave = (m: T.Mesh, t: number, dz: number) => {
    const p = (m.geometry as T.BufferGeometry).attributes.position!;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x * 9 - t * 5) * 0.06 * Math.min(1, x * 3) + dz); }
    p.needsUpdate = true;
  };
  return {
    root,
    tick(t) {
      wave(cloth, t, 0);
      wave(trim, t, 0);
      const z = Math.sin(0.3 * 9 - t * 5) * 0.054;
      const lean = -Math.cos(0.3 * 9 - t * 5) * 0.45;
      badge.position.set(0.3, 0, z + 0.03); badge.rotation.y = lean;
      badge2.position.set(0.3, 0, z - 0.03); badge2.rotation.y = lean;
    },
  };
}

/** A loose gadget: a slowly turning gear that always shows its picture to the camera. */
export function makeGadget(icon: T.Texture): Prop {
  const root = new T.Group();
  const face = new T.Group();
  const gear = new Kit().shape(gearShape(0.37, 9, 0.02), 0.07, '#12A79A').fuse();
  const disc = new T.Mesh(new T.CircleGeometry(0.27, 32), new T.MeshBasicMaterial({ color: '#0B3B44' }));
  disc.position.z = 0.055;
  const pic = new T.Mesh(new T.PlaneGeometry(0.42, 0.42), new T.MeshBasicMaterial({ map: icon, transparent: true, depthWrite: false }));
  pic.position.z = 0.07;
  face.add(gear, disc, pic);
  const spot = new T.Mesh(new T.CircleGeometry(0.33, 28), new T.MeshBasicMaterial({ color: '#2BD4C4', transparent: true, opacity: 0.3, depthWrite: false }));
  spot.rotation.x = -Math.PI / 2;
  spot.position.y = 0.012;
  root.add(face, spot);
  return { root, tick(t, eye) {
    face.quaternion.copy(root.quaternion).invert().multiply(eye.quaternion);
    gear.rotation.z = t * 0.7;
    face.position.y = 0.44 + Math.sin(t * 2 + root.position.x) * 0.045;
  } };
}

const questionMark = (() => {
  let t: T.CanvasTexture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.font = '104px "Bowlby One", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = INK; g.strokeText('?', 64, 70);
    g.fillStyle = BONE; g.fillText('?', 64, 70);
    t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    return t;
  };
})();
export function makeCrate(): Prop {
  const root = new T.Group();
  const k = new Kit().box(0.6, 0.6, 0.6, '#F0A63A', {}, 0.06);
  for (const [x, z] of [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27]] as const) k.box(0.1, 0.64, 0.1, '#B8691C', { at: [x, 0, z] }, 0.02);
  for (const y of [-0.27, 0.27]) for (const s of [-1, 1]) k.box(0.62, 0.1, 0.1, '#B8691C', { at: [0, y, s * 0.27] }, 0.02).box(0.1, 0.1, 0.62, '#B8691C', { at: [s * 0.27, y, 0] }, 0.02);
  const box = k.fuse();
  const face = new T.MeshBasicMaterial({ map: questionMark(), transparent: true, depthWrite: false });
  for (let i = 0; i < 4; i++) { const m = new T.Mesh(new T.PlaneGeometry(0.52, 0.52), face); m.rotation.y = i * Math.PI / 2; m.position.set(Math.sin(i * Math.PI / 2) * 0.315, 0, Math.cos(i * Math.PI / 2) * 0.315); box.add(m); }
  root.add(box);
  return { root, tick(t) { const hop = Math.max(0, Math.sin(t * 3.1)) ** 3; box.position.y = 0.23 + hop * 0.14; box.rotation.y = 0.3 + Math.sin(t * 1.5) * 0.25; box.scale.set(1 + hop * 0.04, 1 - hop * 0.05, 1 + hop * 0.04).multiplyScalar(0.7); } };
}

/** Fine grain, so a block looks like one lump of something and not like painted plastic. */
function grain(base: string, marks: [color: string, count: number, size: number][]): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [color, count, size] of marks) {
    g.fillStyle = color;
    for (let i = 0; i < count; i++) { g.beginPath(); g.ellipse(next() * 256, next() * 256, size * (0.4 + next()), size * (0.3 + next() * 0.7), next() * 3, 0, 7); g.fill(); }
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
let stone: T.Material | null = null, leaves: T.Material | null = null;
/** Walls stand half as high as a hero. */
const WALL = TALL / 2;
/** One solid block. `open` says on which sides (left, right, back, front) it runs on into the next square. */
function block(material: T.Material, open: [boolean, boolean, boolean, boolean]): T.Mesh {
  const gap = 0.05, over = 0.1;
  const [x0, x1, z0, z1] = [open[0] ? -0.5 - over : -0.5 + gap, open[1] ? 0.5 + over : 0.5 - gap, open[2] ? -0.5 - over : -0.5 + gap, open[3] ? 0.5 + over : 0.5 - gap];
  const g = new RoundedBoxGeometry(x1 - x0, WALL + 0.1, z1 - z0, 2, 0.035);
  g.translate((x0 + x1) / 2, WALL / 2 - 0.05, (z0 + z1) / 2);
  const m = new T.Mesh(g, material);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** Permanent walls: plain gray stone, half as high as a hero. Walls side by side are one piece. */
export function makeWall(s: Sq, all: ReadonlySet<Sq>): T.Object3D {
  stone ??= new T.MeshStandardMaterial({ roughness: 0.92, map: grain('#9aa1b4', [['#8890a6', 260, 9], ['#a9b0c2', 200, 7], ['#7d859c', 380, 1.6], ['#bcc3d2', 380, 1.3]]) });
  const c = colOf(s), r = rowOf(s);
  return block(stone, [c > 0 && all.has(s - 1), c < COLS - 1 && all.has(s + 1), r > 0 && all.has(s - COLS), r < ROWS - 1 && all.has(s + COLS)]);
}
/** A wall that a card put up: a solid clipped hedge, the same size as the stone. */
export function makeHedge(): Prop {
  leaves ??= new T.MeshStandardMaterial({ roughness: 1, map: grain('#2f7d43', [['#256a37', 620, 7], ['#3f9a55', 620, 5], ['#1f5a2f', 500, 3], ['#58b56d', 260, 3]]) });
  const root = new T.Group();
  root.add(block(leaves, [false, false, false, false]));
  return { root, tick() {} };
}
/** A column of light over the base the flags have to reach. */
export function makeBeam(color: string): T.Object3D & { dim(on: boolean): void } {
  const c = new T.Color(color);
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { c: { value: c }, k: { value: 0.55 } },
    vertexShader: 'varying float h; void main(){ h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float h; uniform vec3 c; uniform float k; void main(){ gl_FragColor = vec4(c * 1.3, pow(1.0 - h, 1.7) * k); }',
  });
  const m = new T.Mesh(new T.CylinderGeometry(0.4, 0.44, 1.25, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.625, 0), mat);
  m.renderOrder = 3;
  // Fainter while somebody stands in it, so you can still see who.
  return Object.assign(m, { dim(on: boolean) { mat.uniforms.k!.value = on ? 0.2 : 0.55; } });
}
const fogMat = new T.MeshLambertMaterial({ color: '#ffffff', emissive: '#A9C2F5', emissiveIntensity: 0.5, transparent: true, opacity: 0.5, depthWrite: false });
const fogBall = new T.SphereGeometry(1, 14, 10);
export function makeFog(): Prop {
  const root = new T.Group();
  for (let i = 0; i < 5; i++) root.add(new T.Mesh(fogBall, fogMat));
  return { root, tick(t) { root.children.forEach((m, i) => { const a = t * 0.3 + i * 1.3 + root.position.x; m.position.set(Math.cos(a) * 0.28, 0.26 + (i % 3) * 0.15, Math.sin(a) * 0.28); m.scale.setScalar(0.34 + Math.sin(t + i) * 0.05); }); } };
}
export function makeTrap(color: string): Prop {
  const k = new Kit();
  for (let i = 0; i < 4; i++) k.add(new T.SphereGeometry(0.1, 12, 8), '#FFD83B', { at: [Math.cos(i * 1.57) * 0.16, 0.05, Math.sin(i * 1.57) * 0.16], turn: [0, -i * 1.57, 0], size: [2.1, 0.45, 0.9] });
  k.pill(0.045, 0.08, '#FFD83B', { at: [0, 0.14, 0] }).ball(0.03, '#6B4326', { at: [0, 0.23, 0] });
  k.ringOf(0.4, 0.014, color, { at: [0, 0.015, 0], turn: [Math.PI / 2, 0, 0] });
  const root = k.fuse();
  return { root, tick() {} };
}
/** Marks where a hero fell. */
export function makeSkull(color: string): T.Group {
  const k = new Kit().ball(0.17, BONE, { at: [0, 0.18, 0], size: [1, 0.9, 1] }).box(0.17, 0.12, 0.15, BONE, { at: [0, 0.07, 0.05] }, 0.03);
  k.ball(0.048, INK, { at: [-0.065, 0.18, 0.14] }).ball(0.048, INK, { at: [0.065, 0.18, 0.14] }).cone(0.02, 0.04, INK, { at: [0, 0.12, 0.165] }, 8);
  k.ringOf(0.27, 0.025, color, { at: [0, 0.02, 0], turn: [Math.PI / 2, 0, 0] });
  const g = k.fuse();
  g.scale.setScalar(0.85);
  return g;
}
