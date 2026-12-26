/** Tools for building toy models out of simple shapes: toon paint, ink outlines, one draw call per part. */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const INK = '#0B0D1C';
export const BONE = '#FFF6E3';
export const GOLD = '#FFC42E';

const ramp = new T.DataTexture(new Uint8Array([105, 105, 105, 255, 175, 175, 175, 255, 238, 238, 238, 255, 255, 255, 255, 255]), 4, 1, T.RGBAFormat);
ramp.minFilter = ramp.magFilter = T.NearestFilter;
ramp.needsUpdate = true;

export const paint = new T.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
export const ghostPaint = new T.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, transparent: true, opacity: 0.55 });
export const toon = (color: string, more: T.MeshToonMaterialParameters = {}) => new T.MeshToonMaterial({ color, gradientMap: ramp, ...more });
/** Bright enough to bloom when k is above 1. */
export const glow = (color: string, k = 1.6, more: T.MeshBasicMaterialParameters = {}) =>
  new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), ...more });

/** Back faces pushed outward along smoothed normals: the comic ink line. */
export const inkLine = (width: number, color = INK) => new T.ShaderMaterial({
  side: T.BackSide,
  uniforms: { w: { value: width }, c: { value: new T.Color(color) } },
  vertexShader: `attribute vec3 hull; uniform float w;
    void main(){ vec4 p = modelViewMatrix * vec4(position + hull * w, 1.0); gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform vec3 c; void main(){ gl_FragColor = vec4(c, 1.0);
#include <colorspace_fragment>
}`,
});
const line = inkLine(0.018);

type V3 = [number, number, number];
export interface Put { at?: V3; turn?: V3; size?: V3 | number }

/** Collects shapes, each with its own color and place, and fuses them into one mesh. */
export class Kit {
  private parts: T.BufferGeometry[] = [];
  add(geo: T.BufferGeometry, color: string, put: Put = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
    const s = put.size ?? 1;
    g.applyMatrix4(new T.Matrix4().compose(
      new T.Vector3(...(put.at ?? [0, 0, 0])),
      new T.Quaternion().setFromEuler(new T.Euler(...(put.turn ?? [0, 0, 0]))),
      typeof s === 'number' ? new T.Vector3(s, s, s) : new T.Vector3(...s),
    ));
    const c = new T.Color(color);
    const n = g.attributes.position!.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new T.BufferAttribute(colors, 3));
    // Smooth the outline normals across each part so corners stay closed.
    const sums = new Map<string, T.Vector3>();
    const p = g.attributes.position!, q = g.attributes.normal!;
    const key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    for (let i = 0; i < n; i++) {
      const k = key(i);
      const v = sums.get(k) ?? new T.Vector3();
      v.x += q.getX(i); v.y += q.getY(i); v.z += q.getZ(i);
      sums.set(k, v);
    }
    const hull = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) sums.get(key(i))!.clone().normalize().toArray(hull, i * 3);
    g.setAttribute('hull', new T.BufferAttribute(hull, 3));
    this.parts.push(g);
    return this;
  }
  ball(r: number, color: string, put: Put = {}) { return this.add(new T.SphereGeometry(r, 24, 18), color, put); }
  box(w: number, h: number, d: number, color: string, put: Put = {}, round = 0.05) {
    return this.add(new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2.1, h / 2.1, d / 2.1)), color, put);
  }
  tube(top: number, bottom: number, h: number, color: string, put: Put = {}, sides = 28) { return this.add(new T.CylinderGeometry(top, bottom, h, sides), color, put); }
  cone(r: number, h: number, color: string, put: Put = {}, sides = 20) { return this.add(new T.ConeGeometry(r, h, sides), color, put); }
  ringOf(r: number, thick: number, color: string, put: Put = {}, arc = Math.PI * 2) { return this.add(new T.TorusGeometry(r, thick, 12, 32, arc), color, put); }
  pill(r: number, h: number, color: string, put: Put = {}) { return this.add(new T.CapsuleGeometry(r, h, 8, 20), color, put); }
  lathe(points: [number, number][], color: string, put: Put = {}) { return this.add(new T.LatheGeometry(points.map(([x, y]) => new T.Vector2(x, y)), 28), color, put); }
  shape(draw: (s: T.Shape) => void, depth: number, color: string, put: Put = {}) {
    const s = new T.Shape();
    draw(s);
    const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 16 });
    g.translate(0, 0, -depth / 2);
    return this.add(g, color, put);
  }
  fuse(outline = true, material: T.Material = paint): T.Group {
    const g = mergeGeometries(this.parts)!;
    const out = new T.Group();
    const body = new T.Mesh(g, material);
    body.castShadow = true;
    body.receiveShadow = true;
    out.add(body);
    if (outline) out.add(new T.Mesh(g, line));
    return out;
  }
}

/** A gear outline with the given number of teeth. */
export function gearShape(r: number, teeth: number, hole = r * 0.35) {
  return (s: T.Shape) => {
    const n = teeth * 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = i % 4 < 2 ? r : r * 0.78;
      s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k);
    }
    s.closePath();
    const h = new T.Path();
    h.absarc(0, 0, hole, 0, Math.PI * 2, true);
    s.holes.push(h);
  };
}

export const ease = {
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t * t,
  both: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  bounce: (t: number) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
  line: (t: number) => t,
};
