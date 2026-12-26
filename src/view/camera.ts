/**
 * The camera. One rule for every finger and mouse: the spot you grab stays under your finger.
 *   one finger or left button    slides the board
 *   two fingers                  pinch to zoom, twist to turn, both up or down to tilt
 *   right button or Shift        turns and tilts
 *   wheel                        zooms to the pointer
 *   double tap                   goes close, or back to the whole board
 */
import * as T from 'three';
import { COLS, ROWS } from '../engine/types';

export interface View { at: T.Vector3; dist: number; az: number; el: number }
type Spot = { x: number; y: number };
export interface Sight {
  /** True while the whole board is in view and stays that way by itself. */
  whole: boolean;
  /** True when looking straight down. */
  flat: boolean;
  az: number;
  /** The corners of the open part of the screen, on the table: x and z. */
  quad: [number, number][];
}

const LOW = 0.4, HIGH = 1.53;
/** Low enough to see faces when the camera goes close. */
const CLOSE = 0.68;
const FLOOR = new T.Plane(new T.Vector3(0, 1, 0), 0);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const copy = (v: View): View => ({ ...v, at: v.at.clone() });

/** The outer corners of the board, and lower ones for the heads of heroes near the edge. */
const BOARD = [-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [
  new T.Vector3((x * (COLS + 0.9)) / 2, 0, (z * (ROWS + 0.9)) / 2), new T.Vector3(x * (COLS / 2 - 0.5), 1.1, z * (ROWS / 2 - 0.5)),
]));
/** Points that keep a patch of floor, and whoever stands on it, in the picture. */
export const patch = (p: T.Vector3, r: number) => [-1, 1].flatMap((x) => [-1, 1].map((z) => new T.Vector3(p.x + x * r, 0, p.z + z * r))).concat(new T.Vector3(p.x, 1.2, p.z));

export class Rig {
  camera = new T.PerspectiveCamera(34, 1, 0.5, 300);
  /** Set when the player wants the camera to go where things happen. */
  follow = true;
  attract = false;
  /** Called with a tap. Returns true if the tap did something, so it is not half of a double tap. */
  onTap: (x: number, y: number) => boolean = () => false;
  onHover: (x: number, y: number, away: boolean) => void = () => {};
  onSight: (s: Sight) => void = () => {};
  /** Counts what the player has tried, for the tour. */
  moves = 0;

  private scratch = new T.PerspectiveCamera(34, 1, 0.5, 300);
  private view: View = { at: new T.Vector3(), dist: 24, az: 0.35, el: 0.86 };
  private now: View = { at: new T.Vector3(), dist: 34, az: 0.35, el: 0.86 };
  private home = { az: 0.35, el: 0.86 };
  private whole = true;
  private stay = false;
  private shot: { at: T.Vector3; dist: number; el: number } | null = null;
  private bounds = { w: 1, h: 1 };
  private inset = { top: 0, bottom: 0, left: 0, right: 0 };
  private pad = { top: 0, bottom: 0, left: 0, right: 0 };
  private held = new Map<number, Spot>();
  private glide = new T.Vector3();
  private rested = -99;
  private time = 0;
  private shaking = 0;
  private told = '';

  resize(w: number, h: number) {
    this.bounds = { w, h };
    for (const c of [this.camera, this.scratch]) { c.aspect = w / h; c.updateProjectionMatrix(); }
  }
  setInsets(i: Partial<Rig['inset']>) { this.inset = { ...this.inset, ...i }; }
  /** Phones and other narrow screens: the whole board is too small to play on, so the camera does more of the work. */
  get small() { return this.bounds.w < 760 || this.bounds.h < 480; }
  get az() { return this.now.az; }
  get el() { return this.now.el; }
  /** The part of the screen that no panel covers. */
  get room() { const i = this.inset; return { left: i.left, top: i.top, right: this.bounds.w - i.right, bottom: this.bounds.h - i.bottom }; }
  /** How wide a square in the middle of the picture is on the screen. */
  get square() { return this.bounds.h / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.now.dist); }
  shake(k: number) { this.shaking = Math.max(this.shaking, k); }

  /** Who wants to know what is in view. Tells them right away, too. */
  hear(fn: (s: Sight) => void) { this.onSight = fn; this.told = ''; }

  // ------------------------------------------------------------------ framing

  private open() {
    const { w, h } = this.bounds, i = this.inset;
    return { w: Math.max(160, w - i.left - i.right), h: Math.max(150, h - i.top - i.bottom) };
  }
  /** Where to stand so that all the points fit in the part of the screen no panel covers. */
  private frame(points: T.Vector3[], az: number, el: number, room = 1.03): { at: T.Vector3; dist: number } {
    const back = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const right = new T.Vector3(Math.cos(az), 0, -Math.sin(az));
    const up = back.clone().cross(right);
    const ahead = new T.Vector3(-Math.sin(az), 0, -Math.cos(az));
    const o = this.open();
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const hx = (half * o.w) / this.bounds.h, hy = (half * o.h) / this.bounds.h;
    const at = points.reduce((a, p) => a.add(p), new T.Vector3()).divideScalar(points.length).setY(0);
    let dist = 24;
    const c = new T.Vector3();
    // Perspective makes near things bigger, so slide and step back until the gaps on all sides are even.
    for (let n = 0; n < 9; n++) {
      let [x0, x1, y0, y1] = [9, -9, 9, -9];
      for (const p of points) {
        c.copy(p).sub(at);
        const deep = Math.max(1, dist - c.dot(back));
        const u = c.dot(right) / deep / hx, v = c.dot(up) / deep / hy;
        x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
      }
      at.addScaledVector(ahead, (((y0 + y1) / 2) * dist * hy) / Math.max(0.35, Math.sin(el))).addScaledVector(right, ((x0 + x1) / 2) * dist * hx);
      dist = clamp(dist * Math.max((x1 - x0) / 2, (y1 - y0) / 2) * room, 5, 120);
    }
    return { at, dist };
  }
  private pose(cam: T.PerspectiveCamera, v: View) {
    const { w, h } = this.bounds, p = this.pad;
    cam.position.set(Math.sin(v.az) * Math.cos(v.el), Math.sin(v.el), Math.cos(v.az) * Math.cos(v.el)).multiplyScalar(v.dist).add(v.at);
    cam.lookAt(v.at);
    cam.setViewOffset(w, h, (p.right - p.left) / 2, (p.bottom - p.top) / 2, w, h);
    cam.updateMatrixWorld();
  }
  private ray = new T.Raycaster();
  /** The point of the table under a spot on the screen. */
  private floor(s: Spot, v: View): T.Vector3 | null {
    this.pose(this.scratch, v);
    this.ray.setFromCamera(new T.Vector2((s.x / this.bounds.w) * 2 - 1, 1 - (s.y / this.bounds.h) * 2), this.scratch);
    return this.ray.ray.intersectPlane(FLOOR, new T.Vector3());
  }
  private boardDist() { return this.frame(BOARD, this.view.az, this.view.el).dist; }
  private near() { return this.frame(patch(new T.Vector3(), this.small ? 2.3 : 3), this.view.az, this.view.el).dist; }

  // -------------------------------------------------------------- the player

  /** The player takes over from wherever the camera is at this moment. */
  private take() {
    const watching = !!this.shot;
    this.moves++;
    this.shot = null;
    this.rested = this.time;
    this.glide.set(0, 0, 0);
    if (this.whole || watching || this.held.size) this.view = copy(this.now);
    this.whole = this.stay = false;
  }
  private settle() {
    const { at } = this.view;
    at.set(clamp(at.x, -COLS / 2, COLS / 2), 0, clamp(at.z, -ROWS / 2, ROWS / 2));
    const far = this.boardDist();
    this.view.dist = clamp(this.view.dist, Math.min(5.5, far), far * 1.12);
    this.view.el = clamp(this.view.el, LOW, HIGH);
  }
  /** Moves the view so that what was under `a` is now under `b`. */
  private drag(a: Spot, b: Spot, change: () => void = () => {}) {
    const from = this.floor(a, this.view);
    change();
    this.settle();
    const to = this.floor(b, this.view);
    if (from && to && from.distanceTo(this.view.at) < 40 && to.distanceTo(this.view.at) < 40) this.view.at.add(from.sub(to));
    this.settle();
    this.rested = this.time;
  }
  private relax() {
    // Zoomed out as far as it goes: keep the whole board in view from here on.
    if (this.view.dist > this.boardDist() * 0.97) this.whole = this.stay = true;
  }

  zoomBy(k: number, at?: Spot) {
    this.take();
    const { w, h } = this.bounds, i = this.inset;
    const mid = at ?? { x: (w + i.left - i.right) / 2, y: (h + i.top - i.bottom) / 2 };
    this.drag(mid, mid, () => { this.view.dist *= k; });
    if (k > 1) this.relax();
  }
  turnBy(a: number) { this.moves++; this.shot = null; this.rested = this.time; this.view.az += a; }
  tiltBy(a: number) { this.moves++; this.shot = null; this.rested = this.time; this.view.el = clamp(this.view.el + a, LOW, HIGH); }
  /** Straight down like a map, or back to the usual angle. */
  flatten() {
    const flat = this.view.el > 1.35;
    // A map is easier to read when its lines run straight across the screen. Going back restores the old angle.
    if (!flat) this.slant = this.view.az;
    this.tiltBy(flat ? this.home.el - this.view.el : HIGH - this.view.el);
    const square = Math.round(this.view.az / (Math.PI / 2)) * (Math.PI / 2);
    this.view.az = flat ? this.view.az + (Math.abs(this.slant - square) < 0.8 ? this.slant - square : 0) : square;
  }
  private slant = 0;
  /** Slides by a share of what is in view: 1 is about half a screen. */
  slideBy(x: number, y: number) {
    this.take();
    const s = this.view.dist * 0.22, { az } = this.view;
    this.view.at.x += (Math.cos(az) * x + Math.sin(az) * y) * s;
    this.view.at.z += (-Math.sin(az) * x + Math.cos(az) * y) * s;
    this.settle();
  }
  /** `stay` is set when the player asked for it. Then the camera does not go close again by itself. */
  showAll(stay = false) { this.stay = stay; this.shot = null; this.whole = true; this.rested = -99; this.glide.set(0, 0, 0); this.view.az = this.home.az; this.view.el = this.home.el; this.shortWay(); }
  /** The tilt for a close look, unless the player likes it flat. */
  private get low() { return this.view.el > 1.35 ? this.view.el : Math.min(this.view.el, CLOSE); }
  /** Goes to a place. Without `force` it stays put when the place is already easy to see. */
  goTo(points: T.Vector3[], force = false) {
    if (!force && (this.stay || this.clear(points, 1.5))) return;
    this.stay = false;
    this.glide.set(0, 0, 0);
    this.view.el = this.low;
    const f = this.frame(points, this.view.az, this.view.el);
    this.whole = false;
    this.shot = null;
    this.view.at.copy(f.at);
    this.view.dist = f.dist;
    this.settle();
  }
  /** Puts a point of the board in the middle, as the small map does. */
  centerOn(x: number, z: number) {
    this.take();
    this.view.el = this.low;
    this.view.at.set(x, 0, z);
    this.view.dist = Math.min(this.view.dist, this.near() * 1.25);
    this.settle();
  }
  /** Sets the usual side to look from. */
  sitAt(az: number, el: number, snap: boolean) {
    this.home = { az, el };
    this.showAll();
    if (snap) { this.now.az = az; this.now.el = el; }
  }
  private shortWay() {
    const turns = Math.round((this.now.az - this.view.az) / (Math.PI * 2)) * Math.PI * 2;
    this.now.az -= turns;
  }

  // ------------------------------------------------------------- the action

  /** True when the points are well inside the open part of the screen and not too far off. */
  private clear(points: T.Vector3[], slack: number) {
    const o = this.open(), { w, h } = this.bounds, i = this.inset;
    this.pose(this.scratch, this.shot ? { ...this.view, ...this.shot } : this.whole ? { ...this.view, ...this.frame(BOARD, this.view.az, this.view.el) } : this.view);
    const v = new T.Vector3();
    for (const p of points) {
      v.copy(p).project(this.scratch);
      const x = ((v.x + 1) / 2) * w - i.left, y = ((1 - v.y) / 2) * h - i.top;
      if (x < o.w * 0.02 || x > o.w * 0.98 || y < o.h * 0.02 || y > o.h * 0.98) return false;
    }
    const dist = this.shot?.dist ?? (this.whole ? this.boardDist() : this.view.dist);
    return dist < this.frame(points, this.view.az, this.view.el).dist * slack;
  }
  /** Shows the players what is happening at these points. Null goes back to where the player was looking. */
  watch(points: T.Vector3[] | null) {
    if (!points || !this.follow || this.held.size || this.time - this.rested < 2.5) { if (!points) this.shot = null; return; }
    if (this.clear(points, this.small ? 1.7 : 2.4)) return;
    const el = this.attract ? this.view.el : this.low;
    const f = this.frame(points, this.view.az, el, 1.05);
    const base = this.whole ? this.frame(BOARD, this.view.az, this.view.el) : this.view;
    const pull = this.attract ? 0.35 : this.small ? 1 : 0.6;
    this.shot = { at: base.at.clone().lerp(f.at, pull), dist: base.dist + (f.dist - base.dist) * pull, el: this.view.el + (el - this.view.el) * pull };
  }

  tick(dt: number) {
    this.time += dt;
    const { now, view } = this;
    const quick = this.held.size > 0;
    if (this.attract) { view.az += dt * 0.09; view.el = 0.5; }
    if (this.glide.lengthSq() > 0.0004) {
      view.at.addScaledVector(this.glide, dt);
      this.glide.multiplyScalar(Math.exp(-dt * 5.5));
      this.settle();
    }
    for (const k of ['top', 'bottom', 'left', 'right'] as const) this.pad[k] += (this.inset[k] - this.pad[k]) * (1 - Math.exp(-dt * 12));
    if (this.whole) Object.assign(view, this.frame(BOARD, view.az, view.el, this.attract ? 0.98 : 1.03));
    const goal = this.shot ?? view;
    const cut = quick || calm();
    const ease = (rate: number) => (cut ? 1 : 1 - Math.exp(-dt * rate));
    const k = ease(this.shot ? 4 : 8), t = ease(8);
    now.at.lerp(goal.at, k);
    now.dist += (goal.dist - now.dist) * k;
    now.az += (view.az - now.az) * t;
    now.el += ((this.shot?.el ?? view.el) - now.el) * t;
    this.pose(this.camera, now);
    if (this.shaking > 0.001 && !calm()) {
      const s = this.shaking * now.dist * 0.0055;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.shaking *= Math.exp(-dt * 7);
      this.camera.updateMatrixWorld();
    }
    this.tell();
  }
  private tell() {
    const { now } = this, { w, h } = this.bounds, p = this.pad;
    const key = [now.at.x, now.at.z, now.dist, now.az, now.el, p.top, p.bottom, w, h].map((x) => x.toFixed(2)).join() + this.whole;
    if (key === this.told) return;
    this.told = key;
    const quad: [number, number][] = [];
    for (const [x, y] of [[p.left, p.top], [w - p.right, p.top], [w - p.right, h - p.bottom], [p.left, h - p.bottom]] as const) {
      const q = this.floor({ x, y }, now);
      if (q) quad.push([q.x, q.z]);
    }
    this.onSight({ whole: this.whole, flat: this.view.el > 1.35, az: now.az, quad });
  }

  // ------------------------------------------------------------------- input

  listen(c: HTMLElement) {
    const { held } = this;
    const here = (e: MouseEvent): Spot => { const b = c.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    let start = { x: 0, y: 0, t: 0 };
    let moved = false;
    let many = false;
    let last = { x: 0, y: 0, t: -9999, idle: false };
    let speed = { v: new T.Vector3(), t: 0 };
    /** What two fingers are doing. It is decided once they have moved a little. */
    let duo: { kind: 'wait' | 'map' | 'tilt'; a: Spot; b: Spot; mid: Spot; gap: number; turn: number; twist: boolean; spun: number } | null = null;
    const pair = () => {
      const [a, b] = [...held.values()] as [Spot, Spot];
      return { a: { ...a }, b: { ...b }, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, gap: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), turn: Math.atan2(b.y - a.y, b.x - a.x) };
    };
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

    c.addEventListener('pointerdown', (e) => {
      try { c.setPointerCapture(e.pointerId); } catch { /* a pointer that is already gone */ }
      const p = here(e);
      if (held.size >= 2) return;
      held.set(e.pointerId, p);
      if (held.size === 1) { start = { ...p, t: performance.now() }; moved = many = false; this.glide.set(0, 0, 0); speed = { v: new T.Vector3(), t: 0 }; }
      else { if (!moved) this.take(); moved = many = true; duo = { kind: 'wait', ...pair(), twist: false, spun: 0 }; }
    });
    c.addEventListener('pointermove', (e) => {
      const p = here(e);
      const old = held.get(e.pointerId);
      if (!old) { if (e.pointerType === 'mouse') this.onHover(p.x, p.y, false); return; }
      if (held.size === 1) {
        // Fingers wobble more than a mouse does.
        if (!moved && Math.hypot(p.x - start.x, p.y - start.y) < (e.pointerType === 'mouse' ? 5 : 11)) return;
        if (!moved) { moved = true; this.take(); held.set(e.pointerId, p); return; }
        held.set(e.pointerId, p);
        if (e.buttons & 2 || e.shiftKey) { this.rested = this.time; this.view.az -= (p.x - old.x) * 0.007; this.view.el = clamp(this.view.el + (p.y - old.y) * 0.006, LOW, HIGH); return; }
        const was = this.view.at.clone();
        this.drag(old, p);
        const t = performance.now(), dt = Math.max(0.004, (t - speed.t) / 1000);
        if (speed.t) speed.v.lerp(this.view.at.clone().sub(was).divideScalar(dt), Math.min(1, dt * 18));
        speed.t = t;
        return;
      }
      held.set(e.pointerId, p);
      if (!duo) return;
      const n = pair();
      const g = duo;
      if (g.kind === 'wait') {
        const da = { x: n.a.x - g.a.x, y: n.a.y - g.a.y }, db = { x: n.b.x - g.b.x, y: n.b.y - g.b.y };
        // Fingers report one after the other, so wait until both have moved, or one clearly rests.
        const near = Math.min(Math.hypot(da.x, da.y), Math.hypot(db.x, db.y)), far = Math.max(Math.hypot(da.x, da.y), Math.hypot(db.x, db.y));
        if (near < 7 && far < 26) return;
        const upright = (d: Spot) => Math.abs(d.y) > 4 && Math.abs(d.y) > Math.abs(d.x) * 1.6;
        const level = Math.abs(Math.sin(n.turn)) < 0.6;
        g.kind = level && upright(da) && upright(db) && Math.sign(da.y) === Math.sign(db.y) ? 'tilt' : 'map';
        Object.assign(g, n);
        return;
      }
      if (g.kind === 'tilt') {
        this.rested = this.time;
        this.view.el = clamp(this.view.el + (n.mid.y - g.mid.y) * 0.0065, LOW, HIGH);
      } else {
        // A small twist is just how hands pinch. Past that, the board turns with the fingers.
        let turn = wrap(n.turn - g.turn);
        g.spun += turn;
        if (!g.twist) { if (Math.abs(g.spun) > 0.17) g.twist = true; turn = 0; }
        this.drag(g.mid, n.mid, () => { this.view.dist *= g.gap / n.gap; this.view.az += turn; });
      }
      Object.assign(g, n);
    });
    const up = (e: PointerEvent) => {
      if (!held.delete(e.pointerId)) return;
      duo = null;
      if (held.size === 1) return;
      if (moved) {
        this.shortWay();
        if (many) this.relax();
        else if (e.type === 'pointerup' && performance.now() - speed.t < 50 && speed.v.length() > 1.5 && !calm()) this.glide.copy(speed.v).clampLength(0, 14);
        return;
      }
      if (e.type !== 'pointerup' || e.button > 0 || performance.now() - start.t > 700) return;
      const p = here(e), t = performance.now();
      const twice = t - last.t < 330 && Math.hypot(p.x - last.x, p.y - last.y) < 30 && last.idle;
      const idle = !this.onTap(p.x, p.y);
      last = { ...p, t, idle };
      if (!twice || !idle) return;
      last.t = -9999;
      const spot = this.floor(p, this.now);
      if (!spot) return;
      if (this.whole || this.view.dist > this.near() * 1.45) this.centerOn(spot.x, spot.z); else this.showAll(true);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => this.onHover(0, 0, true));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(clamp(e.deltaY, -90, 90) * (e.ctrlKey ? 0.009 : 0.0022)), here(e)); }, { passive: false });
    // Older iPhones zoom the whole page on a pinch unless told not to.
    for (const n of ['gesturestart', 'gesturechange', 'touchmove']) c.addEventListener(n, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  }
}
