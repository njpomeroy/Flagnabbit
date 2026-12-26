/** The 3D scene: keeps the toys in step with the game state and acts out what happened. */
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ARENAS, BASES } from '../engine/board';
import { FACTIONS } from '../engine/factions';
import { cardOf } from '../engine/rules';
import { COLS, ROWS, type Ev, type Field, type Item, type Sq, type State } from '../engine/types';
import { Clock, Fx, TYPE_COLOR, wordFor } from './fx';
import { makeHero, type HeroModel } from './heroes';
import { BONE, GOLD, INK, Kit, ease, glow } from './kit';
import { Board, dieUp, iconTexture, makeCrate, makeDie, makeFlag, makeFog, makeGadget, makeHedge, makePillar, makeSky, makeSkull, makeTrap, place, type Prop, type Tint } from './props';
import { sound } from './sound';

export interface CardShow { hero: number; card: string; how: 'used' | 'revealed' | 'gained' }
export interface Hooks {
  tap(sq: Sq, hero: number): void;
  hover(sq: Sq, hero: number): void;
  show(card: CardShow | null): void;
  /** Called after each event has been acted out. */
  told(ev: Ev): void;
}
interface Actor extends HeroModel { id: number; color: string; seat: number; sq: Sq; face: number; tag: HTMLElement; gone: boolean; hp: number }
interface Loose { prop: Prop; item: Item; holder: number; sq: Sq; pos: T.Vector3; hop: number }

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const SIDE = new T.Vector3();

export class Stage {
  clock = new Clock();
  private renderer: T.WebGLRenderer;
  private scene = new T.Scene();
  private camera = new T.PerspectiveCamera(34, 1, 0.5, 300);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private sky = makeSky();
  private env: T.Texture;
  private board: Board | null = null;
  private world = new T.Group();
  private fx = new Fx(this.clock);
  private actors = new Map<number, Actor>();
  private items = new Map<number, Loose>();
  private fields = new Map<number, Prop & { f: Field }>();
  private skulls = new T.Group();
  private die = makeDie();
  private pointer = new T.Group();
  private reticles: T.Group[] = [];
  private tags: HTMLElement;
  private icons: Record<string, string>;
  private prefer = new Set<Sq>();
  private frame = 0;
  private last = 0;
  private time = 0;
  private slow = 1;
  private shake = 0;
  private bounds = { w: 1, h: 1 };
  private inset = { top: 0, bottom: 0, left: 0, right: 0 };
  private fit = { dist: 30, ahead: 0, right: 0 };
  private look = { az: 0.35, el: 0.86, zoom: 1, pan: new T.Vector3() };
  private now = { az: 0.35, el: 0.86, zoom: 1.5, pan: new T.Vector3(), focus: new T.Vector3(), close: 1 };
  private aim = { focus: new T.Vector3(), close: 1 };
  private lastDrag = -99;
  private attractOn = false;
  private slowFrames = 0;
  /** 2 = everything, 1 = softer edges, 0 = no bloom, -1 = no shadows. Drops by itself on slow machines; ?quality=low starts at the bottom. */
  private quality = new URLSearchParams(location.search).get('quality') === 'low' ? -1 : 2;
  private dead = false;
  private selected = -1;
  private viewers: number[] = [];
  private ro: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, tagLayer: HTMLElement, icons: Record<string, string>, private hooks: Hooks) {
    this.tags = tagLayer;
    this.icons = icons;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = T.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = this.quality >= 0;
    this.renderer.shadowMap.type = T.PCFShadowMap;

    const envScene = new T.Scene();
    envScene.add(makeSky().group);
    const pm = new T.PMREMGenerator(this.renderer);
    this.env = pm.fromScene(envScene, 0.02, 0.5, 300).texture;
    pm.dispose();

    const sun = new T.DirectionalLight('#FFF1D8', 2.25);
    sun.position.set(6, 14, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -8.5, right: 8.5, top: 8.5, bottom: -8.5, near: 2, far: 32 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    this.scene.add(this.sky.group, sun, new T.HemisphereLight('#E2ECFF', '#7C82C4', 1.55), this.world, this.fx.group, this.skulls);

    this.die.visible = false;
    this.fx.group.add(this.die);
    const arrow = new Kit().cone(0.13, 0.24, GOLD, { turn: [Math.PI, 0, 0] }).fuse();
    const ring = new T.Mesh(new T.RingGeometry(0.5, 0.56, 40), glow(GOLD, 1.7, { side: T.DoubleSide, transparent: true, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.pointer.add(arrow, ring);
    this.pointer.visible = false;
    this.scene.add(this.pointer);

    this.buildComposer();
    this.listen();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement!);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }
  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.clock.rush = true;
    this.renderer.dispose();
  }

  // ------------------------------------------------------------------- drawing

  private buildComposer() {
    this.composer?.dispose();
    this.composer = null;
    if (this.quality < 1) return;
    const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: this.quality > 1 ? 4 : 0 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new T.Vector2(4, 4), 0.5, 0.5, 1.25);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }
  private resize() {
    const box = this.canvas.parentElement!.getBoundingClientRect();
    const w = Math.max(2, box.width), h = Math.max(2, box.height);
    this.bounds = { w, h };
    const dpr = Math.min(devicePixelRatio || 1, this.quality > 1 ? 2 : this.quality > 0 ? 1.25 : this.quality < 0 ? 0.75 : 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(dpr);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  /** Space covered by panels, so the board stays in the open part of the screen. */
  setInsets(i: Partial<Stage['inset']>) { this.inset = { ...this.inset, ...i }; }

  /** Slow machine: give up sharpness first, then bloom, then shadows. */
  private watchSpeed(dt: number) {
    if (document.hidden || dt > 0.4) return;
    this.slowFrames = dt > 0.034 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.5);
    if (this.slowFrames < 45 || this.quality < 0) return;
    this.slowFrames = 0;
    this.quality--;
    if (this.quality < 0) this.renderer.shadowMap.autoUpdate = this.renderer.shadowMap.enabled = false;
    this.buildComposer();
    this.resize();
  }

  private tick = (ms: number) => {
    if (this.dead) return;
    this.frame = requestAnimationFrame(this.tick);
    const real = Math.min(0.5, (ms - this.last) / 1000 || 0.016);
    this.last = ms;
    this.watchSpeed(real);
    const dt = Math.min(0.05, real) * this.slow;
    this.time += dt;
    const t = this.time;
    this.clock.tick(dt);
    this.fx.tick(dt);
    this.sky.tick(t);
    this.board?.tick(t, dt);
    this.moveItems(dt, t);
    for (const f of this.fields.values()) f.tick(t, this.camera);
    for (const a of this.actors.values()) {
      a.tick(t);
      const turn = Math.atan2(Math.sin(a.face - a.body.rotation.y), Math.cos(a.face - a.body.rotation.y));
      a.body.rotation.y += turn * Math.min(1, dt * 12);
    }
    const chosen = this.actors.get(this.selected);
    this.pointer.visible = !!chosen && !chosen.gone && chosen.root.visible;
    if (chosen) {
      this.pointer.position.copy(chosen.root.position);
      this.pointer.children[0]!.position.y = chosen.tall + 0.62 + Math.sin(t * 4) * 0.07;
      this.pointer.children[0]!.rotation.y = t * 2;
      this.pointer.children[1]!.scale.setScalar(1 + Math.sin(t * 4) * 0.03);
    }
    for (const r of this.reticles) { r.rotation.y = t * 0.9; r.scale.setScalar(1 + Math.sin(t * 5) * 0.06); }
    this.moveCamera(dt);
    this.moveTags();
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  };

  // -------------------------------------------------------------------- camera

  private moveCamera(dt: number) {
    const { now, look, aim } = this;
    if (this.attractOn) look.az += dt * 0.09;
    const k = 1 - Math.exp(-dt * 6), slow = 1 - Math.exp(-dt * 3.2);
    now.az += (look.az - now.az) * k;
    now.el += (look.el - now.el) * k;
    now.zoom += (look.zoom - now.zoom) * k;
    now.pan.lerp(look.pan, k);
    now.focus.lerp(aim.focus, slow);
    now.close += (aim.close - now.close) * slow;

    // Pull back until every corner of the board fits in the part of the screen no panel covers.
    const { w, h } = this.bounds;
    const open = { w: Math.max(200, w - this.inset.left - this.inset.right), h: Math.max(180, h - this.inset.top - this.inset.bottom) };
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const back = new T.Vector3(Math.sin(now.az) * Math.cos(now.el), Math.sin(now.el), Math.cos(now.az) * Math.cos(now.el));
    const right = new T.Vector3(Math.cos(now.az), 0, -Math.sin(now.az));
    const up = back.clone().cross(right);
    // Perspective makes the near edge bigger, so the board is also slid until the gaps around it are even.
    const ahead = new T.Vector3(-Math.sin(now.az), 0, -Math.cos(now.az));
    const f = this.fit;
    for (let n = 0; n < 3; n++) {
      let [x0, x1, y0, y1] = [9, -9, 9, -9];
      for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, 1.5]) {
        const c = new T.Vector3((x * (COLS + 1)) / 2, y, (z * (ROWS + 1)) / 2);
        if (y) { c.x *= 0.86; c.z *= 0.86; }
        c.addScaledVector(ahead, -f.ahead).addScaledVector(right, -f.right);
        const deep = Math.max(1, f.dist - c.dot(back));
        const u = c.dot(right) / deep / (half * (open.w / h)), v = c.dot(up) / deep / (half * (open.h / h));
        x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
      }
      f.ahead += ((y0 + y1) / 2) * f.dist * half * (open.h / h) / Math.max(0.35, Math.sin(now.el));
      f.right += ((x0 + x1) / 2) * f.dist * half * (open.w / h);
      f.ahead = Math.min(6, Math.max(-6, f.ahead)); f.right = Math.min(6, Math.max(-6, f.right));
      f.dist = Math.min(120, Math.max(8, f.dist * Math.max((x1 - x0) / 2, (y1 - y0) / 2) * 1.035));
    }
    const dist = f.dist * now.zoom * now.close;
    const target = now.pan.clone().add(now.focus).addScaledVector(ahead, f.ahead * Math.min(1, now.close * now.zoom)).addScaledVector(right, f.right * Math.min(1, now.close * now.zoom));
    this.camera.position.copy(target).addScaledVector(back, dist);
    if (this.shake > 0.001 && !calm()) {
      const s = this.shake * 0.16;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.shake *= Math.exp(-dt * 7);
    }
    this.camera.lookAt(target);
    this.camera.setViewOffset(w, h, (this.inset.right - this.inset.left) / 2, (this.inset.bottom - this.inset.top) / 2, w, h);
    this.camera.updateMatrixWorld();
  }
  /** Sits behind the given team's base. */
  viewFrom(faction: number, snap = false) {
    const p = BASES[faction] === undefined ? new T.Vector3(0, 0, 1) : place(BASES[faction]!);
    this.look.az = Math.atan2(p.x * 0.2, p.z);
    this.look.el = this.bounds.w > this.bounds.h ? 0.72 : 0.92; this.look.zoom = 1; this.look.pan.set(0, 0, 0);
    // Take the short way round.
    while (this.now.az - this.look.az > Math.PI) this.now.az -= Math.PI * 2;
    while (this.now.az - this.look.az < -Math.PI) this.now.az += Math.PI * 2;
    if (snap) { this.now.az = this.look.az; this.now.el = this.look.el; }
  }
  attract(on: boolean) {
    this.attractOn = on;
    if (on) { this.look.el = 0.5; this.look.zoom = 0.94; }
  }
  private closeUp(at: T.Vector3 | null, zoom = 0.72) {
    if (!at || calm() || this.time - this.lastDrag < 3) { this.aim.focus.set(0, 0, 0); this.aim.close = 1; return; }
    this.aim.focus.copy(at).multiplyScalar(0.62);
    this.aim.close = this.attractOn ? 0.5 + zoom * 0.5 : zoom;
  }

  // --------------------------------------------------------------------- input

  private listen() {
    const c = this.canvas;
    const held = new Map<number, { x: number; y: number }>();
    let start = { x: 0, y: 0, t: 0 };
    let moved = false;
    let spread = 0;
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      held.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (held.size === 1) { start = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = false; } else moved = true;
      spread = 0;
    });
    c.addEventListener('pointermove', (e) => {
      const p = held.get(e.pointerId);
      if (!p) { if (e.pointerType === 'mouse') { const at = this.pick(e); this.hooks.hover(at.sq, at.hero); } return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 7) moved = true;
      if (!moved) return;
      this.lastDrag = this.time;
      if (held.size === 2) {
        const [a, b] = [...held.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (spread) this.zoomBy(spread / d);
        spread = d;
        this.panBy(dx / 2, dy / 2);
      } else if (e.buttons & 2 || e.shiftKey) this.panBy(dx, dy);
      else {
        this.look.az -= dx * 0.006;
        this.look.el = Math.min(1.5, Math.max(0.22, this.look.el + dy * 0.005));
      }
    });
    const up = (e: PointerEvent) => {
      if (!held.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && !moved && performance.now() - start.t < 700) { const at = this.pick(e); this.hooks.tap(at.sq, at.hero); }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => this.hooks.hover(-1, -1));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.lastDrag = this.time; this.zoomBy(Math.exp(e.deltaY * 0.0011)); }, { passive: false });
  }
  zoomBy(k: number) { this.look.zoom = Math.min(1.7, Math.max(0.3, this.look.zoom * k)); }
  turnBy(a: number) { this.look.az += a; this.lastDrag = this.time; }
  tiltBy(a: number) { this.look.el = Math.min(1.5, Math.max(0.22, this.look.el + a)); }
  private panBy(dx: number, dy: number) {
    const s = 0.017 * this.look.zoom;
    const { az } = this.look;
    this.look.pan.x += (-dx * Math.cos(az) - dy * Math.sin(az)) * s;
    this.look.pan.z += (dx * Math.sin(az) - dy * Math.cos(az)) * s;
    this.look.pan.clampLength(0, 7);
  }
  private ray = new T.Raycaster();
  private pick(e: { clientX: number; clientY: number }): { sq: Sq; hero: number } {
    const box = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new T.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1), this.camera);
    // The nearest hero whose outline (a capsule) the ray passes through.
    let hero: Actor | null = null;
    let best = Infinity;
    for (const a of this.actors.values()) {
      if (a.gone) continue;
      const lo = a.root.position.clone(); lo.y += 0.15;
      const hi = lo.clone(); hi.y += a.tall - 0.1;
      const on = new T.Vector3();
      const gap = Math.sqrt(this.ray.ray.distanceSqToSegment(lo, hi, on));
      const d = on.distanceTo(this.ray.ray.origin);
      if (gap < 0.36 && d < best) { best = d; hero = a; }
    }
    const hit = this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
    let sq = -1;
    if (hit) {
      const c = Math.floor(hit.x + COLS / 2), r = Math.floor(hit.z + ROWS / 2);
      if (c >= 0 && c < COLS && r >= 0 && r < ROWS) sq = r * COLS + c;
    }
    if (hero && this.prefer.has(hero.sq)) return { sq: hero.sq, hero: hero.id };
    if (sq >= 0 && this.prefer.has(sq)) return { sq, hero: [...this.actors.values()].find((a) => !a.gone && a.sq === sq)?.id ?? -1 };
    if (hero) return { sq: hero.sq, hero: hero.id };
    return { sq, hero: -1 };
  }

  // --------------------------------------------------------------- highlighting

  /** Lights up squares. `aim` squares also get spinning brackets; notes appear above heroes. */
  mark(o: { squares?: Map<Sq, Tint>; aim?: Sq[]; prefer?: Iterable<Sq>; selected?: number; notes?: Map<number, string> }) {
    this.board?.paintSquares(o.squares ?? new Map());
    this.prefer = new Set(o.prefer ?? []);
    this.selected = o.selected ?? -1;
    for (const r of this.reticles) this.scene.remove(r);
    this.reticles = (o.aim ?? []).map((s) => {
      const g = this.reticle();
      g.position.copy(place(s, 0.05));
      this.scene.add(g);
      return g;
    });
    for (const a of this.actors.values()) {
      const n = a.tag.querySelector('i')!;
      n.textContent = o.notes?.get(a.id) ?? '';
      a.tag.classList.toggle('picked', a.id === this.selected);
    }
  }
  private aimGeo: T.BufferGeometry | null = null;
  private aimMat = glow('#FF4D5E', 1.9);
  private reticle(): T.Group {
    if (!this.aimGeo) {
      const s = new T.Shape();
      s.absarc(0, 0, 0.6, 0.25, 1.32, false);
      s.absarc(0, 0, 0.51, 1.32, 0.25, true);
      s.closePath();
      this.aimGeo = new T.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false });
    }
    const g = new T.Group();
    for (let i = 0; i < 4; i++) { const m = new T.Mesh(this.aimGeo, this.aimMat); m.rotation.set(-Math.PI / 2, 0, (i * Math.PI) / 2); g.add(m); }
    return g;
  }

  // ------------------------------------------------------------------ the state

  /** Clears the table and sets out a game exactly as it stands. */
  setGame(s: State, viewers: number[]) {
    this.clock.rush = false;
    this.viewers = viewers;
    this.scene.remove(this.world);
    this.world.traverse((o) => { if (o instanceof T.Mesh) o.geometry.dispose(); });
    this.world = new T.Group();
    this.scene.add(this.world);
    for (const a of this.actors.values()) a.tag.remove();
    this.actors.clear();
    for (const i of this.items.values()) this.scene.remove(i.prop.root);
    this.items.clear();
    for (const f of this.fields.values()) this.scene.remove(f.root);
    this.fields.clear();
    this.skulls.clear();
    this.board = new Board(this.env, s.cfg.seats.map((x) => x.faction));
    this.world.add(this.board.group);
    let n = s.cfg.arena * 3;
    for (const p of ARENAS[s.cfg.arena]!.pillars) { const g = makePillar(n++); g.position.copy(place(p)); this.world.add(g); }
    this.selected = -1;
    this.mark({});
    this.sync(s);
  }
  setViewers(v: number[]) { this.viewers = v; }

  sync(s: State) {
    for (const h of s.heroes) {
      let a = this.actors.get(h.id);
      if (!a) {
        const faction = s.seats[h.seat]!.faction;
        const m = makeHero(h.name, h.idx, faction);
        const tag = document.createElement('div');
        tag.className = 'tag';
        tag.style.setProperty('--team', FACTIONS[faction]!.color);
        tag.innerHTML = '<i></i><b></b><span></span>';
        tag.querySelector('span')!.textContent = h.name;
        this.tags.append(tag);
        a = Object.assign(m, { id: h.id, color: FACTIONS[faction]!.color, seat: h.seat, sq: h.sq, face: 0, tag, gone: false, hp: h.hp });
        const p = place(h.sq);
        a.face = Math.atan2(-p.x, -p.z);
        a.body.rotation.y = a.face;
        this.actors.set(h.id, a);
        this.world.add(a.root);
      }
      a.sq = h.sq;
      a.gone = h.state !== 'in';
      a.root.visible = !a.gone;
      a.root.position.copy(place(h.sq));
      a.root.rotation.set(0, 0, 0);
      a.root.scale.setScalar(1);
      a.body.position.set(0, 0.09, 0);
      a.body.scale.setScalar(1);
      a.body.rotation.x = a.body.rotation.z = 0;
      this.showHp(a, h.hp, h.maxHp);
      a.setLook({ stunned: h.stunBy >= 0, done: h.done, bleeding: h.bleed > 0, weak: h.weak > 0, angry: h.rage > 0 });
    }
    // A shorter history (undo) can leave heroes that have not arrived yet.
    for (const [id, a] of this.actors) if (!s.heroes[id]) { this.world.remove(a.root); a.tag.remove(); this.actors.delete(id); }
    this.skulls.clear();
    for (const h of s.heroes) if (h.state === 'dead') this.addSkull(h.sq, FACTIONS[s.seats[h.seat]!.faction]!.color);
    for (const i of s.items) this.putItem(i);
    for (const [uid, l] of this.items) if (!s.items.some((i) => i.uid === uid)) { this.scene.remove(l.prop.root); this.items.delete(uid); }
    for (const f of s.fields) if (!this.fields.has(f.uid)) this.addField(f, s);
    for (const [uid, f] of this.fields) if (!s.fields.some((x) => x.uid === uid)) { this.scene.remove(f.root); this.fields.delete(uid); }
  }
  private showHp(a: Actor, hp: number, max: number) {
    a.hp = hp;
    a.setHp(hp, max);
    a.tag.querySelector('b')!.textContent = String(hp);
    a.tag.classList.toggle('low', hp <= 2);
  }
  private addSkull(sq: Sq, color: string) {
    const g = makeSkull(color);
    g.position.copy(place(sq));
    g.position.x -= 0.27; g.position.z += 0.27;
    g.rotation.y = 0.5;
    g.scale.setScalar(0.6);
    this.skulls.add(g);
  }
  private icon(card: string, color: string) { const c = cardOf(card); return iconTexture(c.icon, this.icons[c.icon] ?? '', color); }
  private putItem(i: Item) {
    let l = this.items.get(i.uid);
    if (!l) {
      const prop = i.kind === 'flag' ? makeFlag(i.team) : makeGadget(this.icon(i.card, BONE));
      const pos = i.holder >= 0 ? this.actors.get(i.holder)?.root.position.clone() ?? new T.Vector3() : place(i.sq);
      l = { prop, item: i, holder: i.holder, sq: i.sq, pos, hop: 0 };
      prop.root.position.copy(pos);
      prop.root.scale.setScalar(0.01);
      this.scene.add(prop.root);
      this.items.set(i.uid, l);
    }
    l.item = i; l.holder = i.holder; l.sq = i.sq;
  }
  private moveItems(dt: number, t: number) {
    const stacks = new Map<Sq, number>();
    const hands = new Map<number, number>();
    for (const l of this.items.values()) {
      const r = l.prop.root;
      l.prop.tick(t, this.camera);
      let size = 1;
      let stiff = 9;
      const goal = SIDE;
      const flag = l.item.kind === 'flag';
      if (l.holder >= 0) {
        const a = this.actors.get(l.holder);
        if (!a) continue;
        const n = hands.get(l.holder) ?? 0;
        hands.set(l.holder, n + 1);
        if (flag) {
          goal.set(-0.12 + n * 0.12, 0.22, -0.27).applyAxisAngle(T.Object3D.DEFAULT_UP, a.body.rotation.y);
          size = 0.95;
        } else {
          const turn = t * 0.5 + n * 2.1 + l.holder;
          goal.set(Math.cos(turn) * 0.5, 0.02, Math.sin(turn) * 0.5);
          size = 0.42;
        }
        goal.add(a.root.position).add(new T.Vector3(0, a.body.position.y - 0.09, 0));
        stiff = l.hop > 0 ? 7 : 30;
        r.visible = a.root.visible;
      } else {
        const n = stacks.get(l.sq) ?? 0;
        stacks.set(l.sq, n + 1);
        const crowded = [...this.actors.values()].some((a) => !a.gone && a.sq === l.sq);
        const many = [...this.items.values()].filter((o) => o.holder < 0 && o.sq === l.sq).length;
        goal.copy(place(l.sq));
        if (crowded || many > 1) {
          const c = [[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]][n % 4]!;
          goal.x += c[0]!; goal.z += c[1]!;
          size = flag ? 0.85 : 0.6;
        }
        r.visible = true;
      }
      l.hop = Math.max(0, l.hop - dt * this.clock.speed * 2);
      l.pos.lerp(goal, this.clock.rush ? 1 : 1 - Math.exp(-dt * stiff * this.clock.speed));
      r.position.copy(l.pos);
      r.position.y += Math.sin(l.hop * Math.PI) * 0.9;
      r.rotation.y = l.hop * 9;
      r.scale.setScalar(r.scale.x + (size - r.scale.x) * Math.min(1, dt * 9));
    }
  }
  private addField(f: Field, s: State): Prop & { f: Field } {
    const color = f.seat >= 0 && s.seats[f.seat] ? FACTIONS[s.seats[f.seat]!.faction]!.color : GOLD;
    const p = f.kind === 'wall' ? makeHedge() : f.kind === 'fog' ? makeFog() : f.kind === 'trap' ? makeTrap(color) : makeCrate();
    p.root.position.copy(place(f.sq));
    this.scene.add(p.root);
    const made = Object.assign(p, { f });
    this.fields.set(f.uid, made);
    return made;
  }

  private moveTags() {
    const v = new T.Vector3();
    const { w, h } = this.bounds;
    for (const a of this.actors.values()) {
      const off = a.gone || !a.root.visible;
      a.tag.style.display = off ? 'none' : '';
      if (off) continue;
      v.copy(a.root.position); v.y += a.body.position.y + a.tall + 0.1;
      v.project(this.camera);
      a.tag.style.transform = `translate(${(((v.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - v.y) / 2) * h).toFixed(1)}px)`;
      a.tag.style.zIndex = String(Math.round((1 - v.z) * 10000));
    }
  }

  // ------------------------------------------------------------------ the acting

  /** Acts out one action. The scene matches `after` when it finishes. */
  async play(events: Ev[], after: State): Promise<void> {
    let shot: { h: number; card: string | null; from: Sq; to: Sq; type: keyof typeof TYPE_COLOR } | null = null;
    const launch = async (hit: boolean, victim?: Actor) => {
      if (!shot) return;
      const s = shot;
      shot = null;
      await this.shoot(s, hit, victim);
    };
    for (const ev of events) {
      if (this.dead) return;
      if (shot && ev.e !== 'roll' && ev.e !== 'reveal' && ev.e !== 'slide') await launch(true);
      switch (ev.e) {
        case 'turn': {
          this.closeUp(null);
          const seat = after.seats[ev.seat]!;
          const f = FACTIONS[seat.faction]!;
          const at = BASES[seat.faction] === undefined ? new T.Vector3() : place(BASES[seat.faction]!);
          this.board?.wave(at, f.color, 1.2);
          for (const h of after.heroes) this.actors.get(h.id)?.setLook({ stunned: h.stunBy >= 0, done: h.done, bleeding: h.bleed > 0, weak: h.weak > 0, angry: h.rage > 0 });
          if (this.viewers.includes(ev.seat)) sound.turn();
          await this.clock.wait(0.45);
          break;
        }
        case 'move': await this.walk(ev.h, ev.path, ev.hop, ev.ghost); break;
        case 'strike': {
          const a = this.actors.get(ev.h)!;
          shot = { ...ev };
          const to = place(ev.to);
          if (ev.to !== a.sq) a.face = Math.atan2(to.x - a.root.position.x, to.z - a.root.position.z);
          this.closeUp(a.root.position.clone().lerp(to, 0.5), 0.62);
          if (ev.card) this.hooks.show({ hero: ev.h, card: ev.card, how: 'used' });
          sound.windup();
          await this.clock.run(ev.card ? 0.42 : 0.24, (k) => { const c = Math.sin(k * Math.PI * 0.5); a.body.scale.set(1 + c * 0.13, 1 - c * 0.17, 1 + c * 0.13); });
          break;
        }
        case 'roll': {
          const v = this.actors.get(ev.v)!;
          await this.throwDie(ev.h, v, ev.die, ev.need, ev.hit);
          if (shot) await launch(ev.hit, v);
          else if (!ev.hit) this.dodge(v);
          break;
        }
        case 'dmg': {
          const v = this.actors.get(ev.v)!;
          this.hurt(v, ev.n, ev.hp, ev.type, after.heroes[ev.v]!.maxHp);
          await this.clock.wait(0.3);
          break;
        }
        case 'heal': {
          const v = this.actors.get(ev.v)!;
          sound.heal();
          this.showHp(v, ev.hp, after.heroes[ev.v]!.maxHp);
          const p = this.above(v, 0.4);
          this.fx.word(p, ev.n ? `+${ev.n}` : 'Not today!', '#7CF29A', { burst: !ev.n, size: 0.6 });
          this.fx.sparks.burst(this.mid(v), ['#7CF29A', '#ffffff'], 16, { speed: 1.2, up: 1.5, pull: -1, size: 0.05 });
          await this.clock.wait(0.35);
          break;
        }
        case 'block': {
          const v = this.actors.get(ev.v)!;
          sound.block();
          this.fx.ring(v.root.position.clone().setY(0.5), '#BFD4FF', 0.9, 0.35);
          const say = { immune: 'Immune', armor: 'Blocked', dodge: 'Dodged!', reflect: 'Right back!', anchored: 'Won’t budge', absorb: 'Yum!' }[ev.why];
          this.fx.word(this.above(v), say, '#6D8BFF', { size: 0.62 });
          await this.clock.wait(0.4);
          break;
        }
        case 'stun': {
          const v = this.actors.get(ev.v)!;
          v.setLook({ stunned: true, done: false, bleeding: false, weak: false, angry: false });
          sound.stun();
          this.fx.word(this.above(v), wordFor('stun'), '#F2B21F');
          this.fx.sparks.burst(this.above(v, -0.1), ['#FFE27A'], 12, { speed: 1.6, up: 1, bright: 1.6 });
          await this.clock.wait(0.4);
          break;
        }
        case 'wake': case 'status': {
          const h = after.heroes[ev.v]!;
          this.actors.get(ev.v)!.setLook({ stunned: h.stunBy >= 0, done: h.done, bleeding: h.bleed > 0, weak: h.weak > 0, angry: h.rage > 0 });
          if (ev.e === 'status') { this.fx.word(this.above(this.actors.get(ev.v)!), { bleed: 'Bleeding!', weak: 'Weakened!', rage: 'Grrr!' }[ev.kind], ev.kind === 'weak' ? '#8CC63F' : '#E2354A', { size: 0.58 }); await this.clock.wait(0.25); }
          break;
        }
        case 'slide': await this.slide(ev); break;
        case 'reveal':
          sound.reveal();
          this.hooks.show({ hero: ev.h, card: ev.card, how: 'revealed' });
          this.fx.ring(this.actors.get(ev.h)!.root.position.clone(), GOLD, 1.2, 0.5);
          await this.clock.wait(0.85);
          break;
        case 'gain':
          sound.pick();
          this.hooks.show({ hero: ev.h, card: ev.card, how: 'gained' });
          await this.clock.wait(0.8);
          break;
        case 'die': await this.fall(this.actors.get(ev.v)!, ev.sq); break;
        case 'explode': {
          const p = place(ev.sq, 0.3);
          this.hooks.show({ hero: ev.v, card: ev.card, how: 'revealed' });
          await this.clock.wait(0.35);
          this.explode(p, ev.area);
          await this.clock.wait(0.35);
          break;
        }
        case 'leap': await this.leap(this.actors.get(ev.h)!); break;
        case 'item': {
          const item = after.items.find((i) => i.uid === ev.i);
          if (!item) break;
          const known = this.items.has(ev.i);
          this.putItem({ ...item, holder: ev.h, sq: ev.sq });
          const l = this.items.get(ev.i)!;
          if (!known) { l.pos.copy(place(ev.sq)).y = 3; }
          l.hop = 1;
          if (ev.how === 'pick' || ev.how === 'steal' || ev.how === 'give') {
            if (item.kind === 'flag') { sound.flag(); this.board?.wave(this.actors.get(ev.h)!.root.position, FACTIONS[item.team]!.color, 1); } else sound.pick();
            if (ev.how === 'steal') this.fx.word(this.above(this.actors.get(ev.h)!), 'Yoink!', '#8B4DE0');
          } else if (ev.how !== 'spill') sound.drop();
          await this.clock.wait(ev.how === 'spill' ? 0.12 : 0.42);
          break;
        }
        case 'field': {
          if (ev.add) {
            const f = this.addField(ev.f, after);
            sound.poof();
            await this.clock.run(0.28, (k) => f.root.scale.set(k, k, k), ease.back);
          } else {
            const f = this.fields.get(ev.f.uid);
            this.fields.delete(ev.f.uid);
            if (!f) break;
            if (ev.why === 'sprung') { sound.miss(); this.fx.word(place(ev.f.sq, 1), 'Whoops!', '#F2B21F'); }
            const g = f.root;
            void this.clock.run(0.25, (k) => g.scale.setScalar(1 - k)).then(() => this.scene.remove(g));
          }
          break;
        }
        case 'crate': {
          const p = place(ev.sq, 0.4);
          sound.crate();
          this.fx.sparks.burst(p, ['#F0A63A', '#B8691C', GOLD], 34, { speed: 3.4, up: 3.4, size: 0.09 });
          this.fx.word(p.clone().setY(1.5), { boom: 'It’s a bomb!', warp: 'Whoosh!', heal: 'Snacks!', gadget: 'A gadget!', power: 'New power!' }[ev.result], '#E8881A');
          if (ev.result === 'boom') this.explode(p, 1);
          await this.clock.wait(0.55);
          break;
        }
        case 'refresh': {
          const v = this.actors.get(ev.v)!;
          sound.heal();
          this.fx.word(this.above(v), 'Go again!', '#2FB457');
          this.fx.ring(v.root.position.clone(), '#7CF29A', 1.1);
          await this.clock.wait(0.35);
          break;
        }
        case 'arrive': await this.arrive(ev.heroes, after); break;
        case 'win': await this.win(ev.seat, after); break;
        case 'out': await this.clock.wait(0.2); break;
        default: break;
      }
      this.hooks.told(ev);
    }
    await launch(true);
    for (const a of this.actors.values()) { a.body.scale.setScalar(1); a.body.position.set(0, 0.09, 0); }
    this.sync(after);
  }
  rest() { this.closeUp(null); this.hooks.show(null); }

  private mid(a: Actor) { return a.root.position.clone().add(new T.Vector3(0, 0.6, 0)); }
  private above(a: Actor, more = 0.25) { return a.root.position.clone().add(new T.Vector3(0, a.tall + more, 0)); }

  private async walk(id: number, path: Sq[], hop: boolean, ghost: boolean) {
    const a = this.actors.get(id)!;
    for (const to of path) {
      const from = a.root.position.clone(), goal = place(to);
      a.face = Math.atan2(goal.x - from.x, goal.z - from.z);
      this.closeUp(goal, 0.82);
      sound.hop();
      const high = hop ? 1.7 : 0.38;
      await this.clock.run(hop ? 0.34 : 0.22, (k) => {
        a.root.position.lerpVectors(from, goal, k);
        const up = Math.sin(k * Math.PI);
        a.body.position.y = 0.09 + up * (ghost ? 0.12 : high);
        a.body.scale.set(1 - up * 0.07, 1 + up * 0.11, 1 - up * 0.07);
        a.body.rotation.x = Math.sin(k * Math.PI) * 0.16;
        if (ghost) a.body.position.x = Math.sin(k * 20) * 0.04;
      });
      a.sq = to;
      a.body.rotation.x = 0; a.body.position.x = 0;
      sound.land();
      this.fx.sparks.burst(goal, ['#9FB4F0'], 4, { speed: 1, up: 0.7, size: 0.04, life: 0.35 });
    }
    await this.clock.run(0.1, (k) => { const s = Math.sin(k * Math.PI) * 0.12; a.body.scale.set(1 + s, 1 - s, 1 + s); });
  }

  private async throwDie(by: number, v: Actor, n: number, need: number, hit: boolean) {
    const a = this.actors.get(by)!;
    const from = this.mid(a);
    const side = new T.Vector3(Math.cos(this.now.az), 0, -Math.sin(this.now.az));
    const to = v.root.position.clone().addScaledVector(side, 0.95).add(new T.Vector3(Math.sin(this.now.az), 0, Math.cos(this.now.az)).multiplyScalar(0.55));
    to.x = Math.max(-5, Math.min(5, to.x)); to.z = Math.max(-6, Math.min(6, to.z)); to.y = 0.3;
    const d = this.die;
    const last = dieUp(n, this.now.az + 0.25);
    const wild = new T.Quaternion();
    const axis = new T.Vector3(0.7, 0.3, 0.6).normalize();
    d.visible = !this.clock.rush;
    sound.dice();
    await this.clock.run(0.62, (k) => {
      d.position.lerpVectors(from, to, ease.out(k));
      d.position.y = 0.3 + (1 - ease.bounce(k)) * 1.5;
      wild.setFromAxisAngle(axis, (1 - k) ** 2 * 15);
      d.quaternion.copy(last).multiply(wild);
      d.scale.setScalar(Math.min(1, k * 5));
    });
    this.fx.word(to.clone().setY(1.05), need > 1 ? `${n} ${hit ? 'hits' : 'misses'}` : String(n), hit ? '#7CF29A' : '#FF8B8B', { burst: false, size: 0.42, life: 0.9, rise: 0.25 });
    await this.clock.wait(0.3);
    void this.clock.wait(0.45).then(() => this.clock.run(0.15, (k) => d.scale.setScalar(1 - k))).then(() => { d.visible = false; });
  }

  private async shoot(s: { h: number; card: string | null; from: Sq; to: Sq; type: keyof typeof TYPE_COLOR }, hit: boolean, victim?: Actor) {
    const a = this.actors.get(s.h)!;
    const st = s.card ? cardOf(s.card).strike : undefined;
    const color = TYPE_COLOR[s.type];
    const from = this.mid(a);
    const end = victim ? this.mid(victim) : place(s.to, 0.55);
    if (!hit) end.add(new T.Vector3(Math.cos(this.now.az) * 0.7, 0.75, 0)).add(end.clone().sub(from).setY(0).multiplyScalar(0.3));
    const settle = () => void this.clock.run(0.16, (k) => { const c = 1 - k; a.body.scale.set(1 + c * 0.1, 1 - c * 0.1, 1 + c * 0.1); });
    const aim = st?.aim ?? 'touch';
    if (aim === 'ally' || aim === 'open-square') { settle(); if (!st?.heal) this.fx.ring(place(s.to), color, 1); return; }
    if (aim === 'around-me') {
      const size = (st!.area - 1) / 2 + 0.6;
      const hue = s.type === 'mental' ? color : GOLD;
      sound[s.type]();
      this.shake = Math.max(this.shake, 0.6);
      for (let i = 0; i < 3; i++) { this.fx.ring(a.root.position.clone().setY(0.25 + i * 0.3), hue, size, 0.5 + i * 0.08); await this.clock.wait(0.07); }
      this.board?.wave(a.root.position, hue, 1.2);
      settle();
      return;
    }
    const near = aim === 'touch' || (victim && from.distanceTo(end) < 1.5 && !s.card);
    if (near || st?.dash) {
      const dir = end.clone().sub(from).setY(0);
      const reach = Math.min(0.55, dir.length() * 0.5);
      dir.normalize();
      const local = dir.clone().multiplyScalar(reach);
      await this.clock.run(0.1, (k) => { a.body.position.set(local.x * k, 0.09 + 0.08 * k, local.z * k); a.body.scale.set(0.93, 1.09, 0.93); }, ease.in);
      if (hit) this.impact(end, s.type); else sound.whoosh();
      void this.clock.run(0.22, (k) => { a.body.position.set(local.x * (1 - k), 0.09, local.z * (1 - k)); a.body.scale.setScalar(1); }, ease.out);
      if (!hit && victim) this.dodge(victim);
      return;
    }
    settle();
    if (s.type === 'energy' && aim !== 'throw') {
      sound.energy();
      this.fx.flash(from, color, 0.4);
      const bolt = this.fx.beam(from, end, color);
      await this.clock.wait(0.12);
      if (hit) this.impact(end, s.type, false);
      else if (victim) this.dodge(victim);
      await bolt;
      return;
    }
    const thing = this.missile(s.type, s.card);
    const far = from.distanceTo(end);
    sound.whoosh();
    await this.fx.fly(thing, from, end, { arc: aim === 'throw' ? 1.6 + far * 0.18 : s.type === 'hard' ? 0.3 : 0.05, len: 0.13 + far * 0.055, spin: s.type === 'mental' ? 0 : 0.35, trail: color, bright: 1.3 });
    if (hit) { this.impact(end, s.type); if (st && st.area > 1) { this.fx.ring(place(s.to), color, st.area / 2 + 0.3, 0.5); this.board?.wave(place(s.to), color, 1.2); } }
    else if (victim) this.dodge(victim);
  }
  private missile(type: keyof typeof TYPE_COLOR, card: string | null): T.Object3D {
    const g = new T.Group();
    if (type === 'mental') {
      for (let i = 0; i < 3; i++) { const m = new T.Mesh(new T.TorusGeometry(0.16 + i * 0.07, 0.025, 8, 28), glow('#FF7AE0', 1.7)); m.position.z = -i * 0.16; g.add(m); }
      const h = new T.Group();
      g.rotation.y = this.now.az;
      h.add(g);
      return h;
    }
    if (type === 'sharp') {
      g.add(new Kit().shape((s) => { for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, r = i % 2 ? 0.08 : 0.24; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); }, 0.03, '#E4ECFF').fuse());
      return g;
    }
    const icon = card ? cardOf(card).icon : null;
    g.add(new Kit().ball(0.17, type === 'stun' ? '#FFD83B' : '#39406B').fuse());
    if (icon && card) {
      const s = new T.Sprite(new T.SpriteMaterial({ map: this.icon(card, BONE), depthTest: false }));
      s.scale.setScalar(0.3);
      g.add(s);
    }
    return g;
  }
  private impact(at: T.Vector3, type: keyof typeof TYPE_COLOR, noise = true) {
    if (noise) sound[type]();
    const c = TYPE_COLOR[type];
    this.fx.flash(at, c, 0.75);
    this.fx.sparks.burst(at, [c, '#ffffff', GOLD], 26, { speed: 3.4, up: 2.8, bright: 1.4 });
    this.fx.word(at.clone().add(new T.Vector3(0, 0.85, 0)), wordFor(type), { hard: '#E9573F', sharp: '#3C6CF0', energy: '#1597D6', mental: '#C43FC0', stun: '#E39B12' }[type]);
    this.shake = Math.max(this.shake, 0.9);
  }
  private dodge(v: Actor) {
    sound.miss();
    this.fx.word(this.above(v), wordFor('miss'), '#7A86B8', { size: 0.58 });
    const side = v.id % 2 ? 1 : -1;
    void this.clock.run(0.32, (k) => { const b = Math.sin(k * Math.PI); v.body.position.set(b * 0.24 * side, 0.09 + b * 0.1, 0); v.body.rotation.z = -b * 0.35 * side; });
  }
  private hurt(v: Actor, n: number, hp: number, type: keyof typeof TYPE_COLOR, max: number) {
    this.showHp(v, hp, max);
    this.fx.word(this.above(v, 0.45), `-${n}`, '#FF5B5B', { burst: false, size: 0.5 + Math.min(4, n) * 0.09, life: 1.05, rise: 0.8 });
    this.fx.sparks.burst(this.mid(v), [TYPE_COLOR[type], '#FF5B5B'], 6 + n * 5, { speed: 2.4 });
    this.shake = Math.max(this.shake, 0.4 + n * 0.25);
    v.tag.classList.remove('hit');
    void v.tag.offsetWidth;
    v.tag.classList.add('hit');
    void this.clock.run(0.34, (k) => { const b = Math.sin(k * Math.PI * 4) * (1 - k); v.body.rotation.z = b * 0.3; v.body.scale.set(1 + b * 0.16, 1 - b * 0.16, 1 + b * 0.16); });
  }
  private async slide(ev: Extract<Ev, { e: 'slide' }>) {
    const v = this.actors.get(ev.v)!;
    const from = place(ev.from), to = place(ev.to);
    v.sq = ev.to;
    this.closeUp(to, 0.76);
    if (ev.kind === 'teleport' || ev.kind === 'home') {
      sound.poof();
      this.fx.sparks.burst(from.clone().setY(0.5), ['#FF7AE0', '#5CF0FF', '#ffffff'], 24, { speed: 1.6, up: 2.4, pull: 1, bright: 1.4 });
      await this.clock.run(0.2, (k) => { v.root.scale.set(1 - k, 1 + k * 1.6, 1 - k); }, ease.in);
      v.root.position.copy(to);
      this.fx.ring(to, '#FF7AE0', 1.1);
      this.fx.sparks.burst(to.clone().setY(0.4), ['#FF7AE0', '#5CF0FF', '#ffffff'], 24, { speed: 1.6, up: 2.4, pull: 1, bright: 1.4 });
      await this.clock.run(0.26, (k) => { v.root.scale.set(k, 2.4 - k * 1.4, k); }, ease.back);
      v.root.scale.setScalar(1);
      return;
    }
    const far = from.distanceTo(to);
    const swap = ev.kind === 'swap';
    if (ev.kind === 'dash') { v.face = Math.atan2(to.x - from.x, to.z - from.z); sound.whoosh(); }
    const high = ev.kind === 'toss' ? 1.7 : swap ? 1.2 : ev.kind === 'dash' ? 0.05 : 0.25;
    const run = this.clock.run(0.14 + far * (ev.kind === 'dash' ? 0.05 : 0.085), (k) => {
      v.root.position.lerpVectors(from, to, k).y += Math.sin(k * Math.PI) * high;
      if (ev.kind === 'toss') v.body.rotation.x = k * Math.PI * 2;
      else if (ev.kind !== 'dash' && !swap) v.body.rotation.z = Math.sin(k * Math.PI) * 0.4;
      if (ev.kind === 'dash' || ev.kind === 'push') this.fx.sparks.burst(v.root.position, ['#C9D6FF'], 1, { speed: 0.6, up: 0.5, size: 0.05, life: 0.35 });
    }, ev.kind === 'dash' ? ease.in : ease.out);
    if (swap) { sound.poof(); void run; await this.clock.wait(0.05); return; }
    await run;
    v.body.rotation.x = v.body.rotation.z = 0;
    if (ev.kind === 'toss') { sound.slam(); this.shake = Math.max(this.shake, 1); this.fx.ring(to, BONE, 0.9, 0.35, 1); }
    if (ev.crash) {
      sound.hard();
      this.shake = Math.max(this.shake, 1);
      this.fx.word(this.above(v), 'Splat!', '#E9573F', { size: 0.66 });
      this.fx.sparks.burst(this.mid(v), [BONE, GOLD], 14, { speed: 2.4 });
    }
  }
  private explode(p: T.Vector3, area: number) {
    sound.boom();
    this.fx.flash(p.clone().setY(0.6), '#FFB21F', 1 + area * 0.45);
    this.fx.sparks.burst(p, ['#FF6A1F', '#FFD83B', '#39406B', '#ffffff'], 80, { speed: 4.6, up: 5, size: 0.12, life: 1, bright: 1.3 });
    this.fx.ring(p, '#FFB21F', area / 2 + 0.6, 0.6, 2);
    this.board?.wave(p, '#FF6A1F', 2);
    this.fx.word(p.clone().setY(1.5), wordFor('boom'), '#E9573F', { size: 1.05, life: 1.2 });
    this.shake = 2.4;
  }
  private async fall(v: Actor, sq: Sq) {
    const { color } = v;
    this.closeUp(v.root.position.clone(), 0.55);
    if (!this.clock.rush && !calm()) { this.slow = 0.35; setTimeout(() => { this.slow = 1; }, 420); }
    sound.die();
    await this.clock.run(0.3, (k) => { v.root.position.y = Math.sin(k * Math.PI * 0.5) * 0.7; v.body.rotation.y += 0.25; v.body.scale.set(1 + k * 0.2, 1 + k * 0.2, 1 + k * 0.2); }, ease.out);
    this.fx.flash(this.mid(v), color, 0.9);
    this.fx.sparks.burst(this.mid(v), [color, color, BONE, INK], 60, { speed: 4, up: 4.2, size: 0.11, life: 1.1 });
    this.board?.wave(v.root.position, color, 1.6);
    this.shake = 1.5;
    v.gone = true;
    v.root.visible = false;
    v.root.position.y = 0;
    this.addSkull(sq, color);
    const skull = this.skulls.children.at(-1)!;
    await this.clock.run(0.4, (k) => { skull.position.y = (1 - ease.bounce(k)) * 1.6; });
    await this.clock.wait(0.2);
  }
  private async leap(v: Actor) {
    const p = v.root.position.clone();
    const out = new T.Vector3(Math.abs(p.x) > 4.4 ? Math.sign(p.x) : 0, 0, Math.abs(p.z) > 5.4 ? Math.sign(p.z) : 0).normalize();
    v.face = Math.atan2(out.x, out.z);
    this.closeUp(p, 0.75);
    this.fx.word(this.above(v), 'So long!', '#3C6CF0', { life: 1.2 });
    sound.hop();
    await this.clock.run(1.1, (k) => {
      v.root.position.copy(p).addScaledVector(out, k * 3.4).y = 1.5 * Math.sin(Math.min(1, k * 2.2) * Math.PI) - Math.max(0, k - 0.35) ** 2 * 30;
      v.body.rotation.x = k * 7;
    });
    sound.miss();
    v.gone = true; v.root.visible = false; v.body.rotation.x = 0;
  }
  private async arrive(ids: number[], after: State) {
    this.closeUp(new T.Vector3(), 0.7);
    // The new heroes are in `after` but not in the scene yet. Bring them in from above.
    const only = { ...after, items: [...this.items.values()].map((l) => ({ ...l.item, holder: l.holder, sq: l.sq })), fields: [...this.fields.values()].map((f) => f.f) };
    this.sync({ ...only, heroes: after.heroes });
    await Promise.all(ids.map(async (id, n) => {
      const a = this.actors.get(id)!;
      const p = a.root.position.clone();
      a.root.position.y = 14;
      await this.clock.wait(n * 0.35);
      await this.clock.run(0.5, (k) => { a.root.position.y = 14 * (1 - k); }, ease.in);
      a.root.position.copy(p);
      sound.slam();
      this.shake = 2.6;
      this.fx.ring(p, '#FF8A1F', 2.4, 0.7, 2);
      this.board?.wave(p, '#FF8A1F', 2.4);
      this.fx.sparks.burst(p, ['#FF8A1F', BONE, INK], 50, { speed: 5, up: 3 });
      this.fx.word(this.above(a), n ? 'Plus one!' : 'Crash!', '#FF8A1F', { size: 0.95, life: 1.3 });
    }));
    await this.clock.wait(0.9);
  }
  private async win(seat: number, s: State) {
    this.closeUp(null);
    const colors = seat >= 0 ? [FACTIONS[s.seats[seat]!.faction]!.color, GOLD, BONE] : [BONE, '#5B8DEF'];
    sound.win();
    for (const h of s.heroes) if (h.state === 'in' && h.seat === seat) {
      const a = this.actors.get(h.id)!;
      void (async () => { for (let i = 0; i < 6; i++) await this.clock.run(0.42, (k) => { a.body.position.y = 0.09 + Math.sin(k * Math.PI) * 0.7; a.body.rotation.y += 0.12; }); })();
    }
    for (let i = 0; i < 9; i++) {
      const p = new T.Vector3((Math.random() - 0.5) * 9, 2.4 + Math.random() * 2, (Math.random() - 0.5) * 10);
      this.fx.flash(p, colors[i % colors.length]!, 0.6);
      this.fx.sparks.burst(p, colors, 46, { speed: 4, up: 3, size: 0.1, life: 1.6, pull: 4, bright: 1.3 });
      this.board?.wave(p.clone().setY(0), colors[0]!, 1.3);
      await this.clock.wait(0.24);
    }
  }
}
