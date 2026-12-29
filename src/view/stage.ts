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
import { Rig, calm, patch } from './camera';
import { Clock, Fx, TYPE_COLOR, wordFor } from './fx';
import { FOOT, halo, makeHero, overhead, type HeroModel } from './heroes';
import { setPrint } from './looks/comic';
import type { Look } from './looks/look';
import { BONE, GOLD, INK, Kit, ease, glow } from './kit';
import { Board, iconTexture, makeCrate, makeFlag, makeFog, makeGadget, makeHedge, makeBeam, makeSky, makeSkull, makeTrap, makeWall, place, type Prop, type Tint } from './props';
import { sound } from './sound';

export interface CardShow { hero: number; card: string; how: 'used' | 'revealed' | 'gained' }
/** One roll of the die. It is shown twice: while it rolls, and when it has landed. */
export interface Roll { by: number; at: number; die: number; need: number; hit: boolean; landed: boolean }
export interface Hooks {
  /** Returns true if the tap did something. */
  tap(sq: Sq, hero: number): boolean;
  hover(sq: Sq, hero: number): void;
  show(card: CardShow | null): void;
  roll(r: Roll | null): void;
  /** Called after each event has been acted out. */
  told(ev: Ev): void;
}
interface Actor extends HeroModel {
  id: number; color: string; seat: number; sq: Sq; tag: HTMLElement; gone: boolean; hp: number;
  /** Where it looks while it acts, and until when. The rest of the time it half turns to the camera. */
  face: number; busy: number;
  /** Where its badge is, next to where it wants to be. */
  off: { x: number; y: number };
}
interface Loose { prop: Prop; item: Item; holder: number; sq: Sq; pos: T.Vector3; hop: number }

const SIDE = new T.Vector3();
/** Where a finger can touch a thing that lies around: lines from one point to another, and how thick they are. */
const GEAR_SHAPE = [[new T.Vector3(0, 0.44, 0), new T.Vector3(0, 0.441, 0), 0.42]] as const;
const FLAG_SHAPE = [[new T.Vector3(0, 0, 0), new T.Vector3(0, 1.1, 0), 0.12], [new T.Vector3(0.12, 0.9, 0), new T.Vector3(0.46, 0.9, 0), 0.2]] as const;

/** The same shapes as the bases: circle, square, triangle. */
const SHAPES = ['<circle cx="5" cy="5" r="4.4"/>', '<path d="M1 1H9V9H1Z"/>', '<path d="M5 .6 9.8 9.4H.2Z"/>'].map((x) => `<svg viewBox="0 0 10 10">${x}</svg>`);
const LOW = new URLSearchParams(location.search).get('quality') === 'low';
const ORIGIN = new T.Vector3();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Stage {
  clock = new Clock();
  private renderer: T.WebGLRenderer;
  private scene = new T.Scene();
  rig = new Rig();
  private camera = this.rig.camera;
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
  private pointer = new T.Group();
  private reticles: T.Group[] = [];
  private tags: HTMLElement;
  private icons: Record<string, string>;
  private prefer = new Set<Sq>();
  private frame = 0;
  private last = 0;
  private time = 0;
  private slow = 1;
  private bounds = { w: 1, h: 1 };
  private slowFrames = 0;
  /** 2 = everything, 1 = softer edges, 0 = no bloom, -1 = no shadows. Drops by itself on slow machines; ?quality=low starts at the bottom, and blurry. */
  private quality = LOW ? -1 : 2;
  private dead = false;
  private selected = -1;
  /** Set while a tap picks a target. Then things on the floor are not in the way. */
  private targeting = false;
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

    const arrow = new Kit().cone(0.085, 0.16, GOLD, { turn: [Math.PI, 0, 0] }).fuse(0.012);
    const ring = new T.Group();
    const shine = glow(GOLD, 1.7, { side: T.DoubleSide, transparent: true, depthWrite: false });
    for (const i of [0, 1, 2]) ring.add(new T.Mesh(halo(i), shine));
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
    // Phones have fine screens, so a blurry picture is the last thing to accept there.
    const dpr = Math.min(devicePixelRatio || 1, LOW ? 0.75 : [1.25, 1.5, 1.75, 2][this.quality + 1]!);
    this.renderer.setPixelRatio(dpr);
    setPrint(dpr);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(dpr);
    this.composer?.setSize(w, h);
    this.rig.resize(w, h);
  }
  /** Space covered by panels, so the board stays in the open part of the screen. */
  setInsets(i: Parameters<Rig['setInsets']>[0]) { this.rig.setInsets(i); }

  /** Slow machine: give up sharpness first, then bloom, then shadows. */
  private watchSpeed(dt: number) {
    if (document.hidden || dt > 0.4) return;
    // A phone that saves power draws 30 frames a second on purpose. That is not slow.
    this.slowFrames = dt > 0.042 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.5);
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
    this.board?.face(this.rig.az);
    this.moveItems(dt, t);
    for (const f of this.fields.values()) f.tick(t, this.camera);
    for (const a of this.actors.values()) {
      a.tick(t, dt, this.rig.az, this.rig.el, this.board?.quarter ?? 0);
      // Facing means nothing in the rules, so resting heroes show their faces and not their backs.
      const past = wrap(a.face - this.rig.az);
      const want = t < a.busy ? a.face : this.rig.az + Math.max(-0.5, Math.min(0.5, past));
      const turn = wrap(want - a.body.rotation.y);
      a.body.rotation.y += turn * Math.min(1, dt * 12);
    }
    const chosen = this.actors.get(this.selected);
    this.pointer.visible = !!chosen && !chosen.gone && chosen.root.visible;
    if (chosen) {
      this.pointer.position.copy(chosen.root.position);
      // From straight above, the arrow would only hide the hero.
      this.pointer.children[0]!.visible = !this.topDown;
      this.pointer.children[0]!.position.y = chosen.tall + 0.36 + Math.sin(t * 4) * 0.05;
      this.pointer.children[0]!.rotation.y = t * 2;
      const ring = this.pointer.children[1]!;
      ring.scale.setScalar(1 + Math.sin(t * 4) * 0.02);
      ring.rotation.y = chosen.base.rotation.y;
      ring.children.forEach((m, i) => { m.visible = i === chosen.idx; });
    }
    for (const g of this.goals) if (g.beam) { g.beam.scale.set(1, 1 + Math.sin(t * 2) * 0.06, 1); g.beam.dim([...this.actors.values()].some((a) => !a.gone && a.sq === g.sq)); }
    for (const r of this.reticles) { r.rotation.y = t * 0.9; r.scale.setScalar(1 + Math.sin(t * 5) * 0.06); }
    this.rig.tick(dt);
    this.moveTags(dt);
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  };

  // -------------------------------------------------------------------- camera

  /** Sits behind the given team's base. */
  viewFrom(faction: number, snap = false) {
    const p = BASES[faction] === undefined ? new T.Vector3(0, 0, 1) : place(BASES[faction]!);
    // Upright phones look at the board squarely and from higher up, because that fills the screen best.
    if (this.bounds.h > this.bounds.w) this.rig.sitAt(p.z < 0 ? Math.PI : 0, 1.08, snap);
    else this.rig.sitAt(Math.atan2(p.x * 0.2, p.z), 0.8, snap);
  }
  attract(on: boolean) { this.rig.attract = on; }
  /** Called after a card is shown and after a die lands, so that a spectator gets time to read. Nothing goes on until it is done. */
  beat: ((what: 'card' | 'roll', card?: string) => Promise<void>) | null = null;
  /** Goes up with every new game, so that a scene from the game before stops. */
  private game = 0;
  /** Moves the camera to a hero and the squares around it. */
  goToHero(id: number, force = false) {
    const a = this.actors.get(id);
    if (a && !a.gone) this.rig.goTo(patch(a.root.position, 2.3), force);
  }
  /** Makes sure all of these squares are in the picture. */
  goToAll(list: Sq[]) { this.rig.goTo(list.flatMap((q) => patch(place(q), 0.6))); }
  goToSquare(s: Sq) { this.rig.goTo(patch(place(s), 2.3), true); }
  /** Shows the players where something happens. Null goes back to where they were looking. */
  private look(...at: T.Vector3[]) { this.rig.watch(at.length ? at.flatMap((p) => patch(p, 1.5)) : null); }

  // --------------------------------------------------------------------- input

  private listen() {
    this.rig.listen(this.canvas);
    this.rig.onTap = (x, y) => {
      const at = this.pick(x, y);
      return this.hooks.tap(at.sq, at.hero);
    };
    this.rig.onHover = (x, y, away) => { if (away) this.hooks.hover(-1, -1); else { const at = this.pick(x, y); this.hooks.hover(at.sq, at.hero); } };
  }
  private ray = new T.Raycaster();
  private pick(x: number, y: number): { sq: Sq; hero: number } {
    this.ray.setFromCamera(new T.Vector2((x / this.bounds.w) * 2 - 1, 1 - (y / this.bounds.h) * 2), this.camera);
    // The nearest hero whose outline (a capsule) the ray passes through.
    let hero: Actor | null = null;
    let best = Infinity;
    for (const a of this.actors.values()) {
      if (a.gone) continue;
      const lo = a.root.position.clone(); lo.y += 0.1;
      const hi = lo.clone(); hi.y += a.tall - 0.2;
      const on = new T.Vector3();
      const gap = Math.sqrt(this.ray.ray.distanceSqToSegment(lo, hi, on));
      const d = on.distanceTo(this.ray.ray.origin);
      if (gap < (this.rig.small ? 0.34 : 0.28) && d < best) { best = d; hero = a; }
    }
    const hit = this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
    // The nearest thing lying in a square without a hero. It stands above the floor, so on the screen it can cover the square behind.
    let lying = -1;
    if (!this.targeting) for (const l of this.items.values()) {
      if (l.holder >= 0 || [...this.actors.values()].some((a) => !a.gone && a.sq === l.sq)) continue;
      for (const [from, to, wide] of l.item.kind === 'flag' ? FLAG_SHAPE : GEAR_SHAPE) {
        const on = new T.Vector3();
        const gap = Math.sqrt(this.ray.ray.distanceSqToSegment(l.prop.root.localToWorld(from.clone()), l.prop.root.localToWorld(to.clone()), on));
        const d = on.distanceTo(this.ray.ray.origin);
        if (gap < wide * l.prop.root.scale.x && d < best) { best = d; lying = l.sq; }
      }
    }
    if (lying >= 0) return { sq: lying, hero: -1 };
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

  /** A small picture of some heroes in an art style, for the page where you pick one. */
  portrait(look: Look): string {
    const w = 420, h = 230;
    const scene = new T.Scene();
    scene.background = new T.Color('#22307a');
    const sun = new T.DirectionalLight('#FFF1D8', 2.25);
    sun.position.set(3, 7, 6);
    scene.add(sun, new T.HemisphereLight('#E2ECFF', '#7C82C4', 1.55));
    for (const [n, [name, team]] of ([['Dollop', 1], ['Stoke', 0], ['Volta', 3], ['Bit', 2]] as const).entries()) {
      const f = look.make(name, FACTIONS[team]!.color);
      const hold = new T.Group();
      hold.add(f.node);
      hold.scale.setScalar(1 / f.tall);
      hold.position.set((n - 1.5) * 0.78, 0, n === 1 || n === 2 ? 0.1 : -0.1);
      hold.rotation.y = 0.25;
      f.tick?.(0, 9, { face: 0.25, az: 0, el: 0.1 });
      scene.add(hold);
    }
    const cam = new T.PerspectiveCamera(20, w / h, 0.1, 30);
    cam.position.set(0, 0.85, 5.1);
    cam.lookAt(0, 0.52, 0);
    const rt = new T.WebGLRenderTarget(w, h, { samples: 4 });
    const px = new Uint8Array(w * h * 4);
    const { autoUpdate } = this.renderer.shadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    setPrint(1);
    this.renderer.setRenderTarget(rt);
    this.renderer.render(scene, cam);
    this.renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    this.renderer.setRenderTarget(null);
    this.renderer.shadowMap.autoUpdate = autoUpdate;
    setPrint(this.renderer.getPixelRatio());
    rt.dispose();
    scene.traverse((m) => { if (m instanceof T.Mesh) m.geometry.dispose(); });
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    const img = g.createImageData(w, h);
    // The picture comes out upside down and without screen gamma.
    for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) { const v = px[(h - 1 - y) * w * 4 + x]!; img.data[y * w * 4 + x] = x % 4 === 3 ? 255 : 255 * (v / 255) ** (1 / 2.2); }
    g.putImageData(img, 0, 0);
    return c.toDataURL('image/jpeg', 0.9);
  }

  // --------------------------------------------------------------- highlighting

  /** Lights up squares. `aim` squares also get spinning brackets; notes appear above heroes. */
  mark(o: { aiming?: boolean; targeting?: boolean; squares?: Map<Sq, Tint>; aim?: Sq[]; prefer?: Iterable<Sq>; selected?: number; notes?: Map<number, string> }) {
    this.aiming = !!o.aiming;
    this.targeting = !!o.targeting;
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
    this.game++;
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
    this.showGoals([]);
    this.board = new Board(this.env, s.cfg.seats.map((x) => x.faction));
    this.world.add(this.board.group);
    const { pillars } = ARENAS[s.cfg.arena]!;
    for (const p of pillars) { const g = makeWall(p, pillars); g.position.copy(place(p)); this.world.add(g); }
    this.selected = -1;
    this.mark({});
    this.sync(s);
  }
  setViewers(v: number[]) { this.viewers = v; }
  /** Puts every hero in the art style that is chosen now. Safe at any moment. */
  dress() { for (const a of this.actors.values()) a.dress(); }

  sync(s: State) {
    for (const h of s.heroes) {
      let a = this.actors.get(h.id);
      if (!a) {
        const faction = s.seats[h.seat]!.faction;
        const m = makeHero(h.name, h.idx, faction);
        const tag = document.createElement('div');
        tag.className = 'tag';
        tag.style.setProperty('--team', FACTIONS[faction]!.color);
        tag.innerHTML = `<i></i><b>${SHAPES[h.idx] ?? ''}<em></em></b><span></span><u></u>`;
        tag.querySelector('span')!.textContent = h.name;
        this.tags.append(tag);
        a = Object.assign(m, { id: h.id, color: FACTIONS[faction]!.color, seat: h.seat, sq: h.sq, face: 0, busy: 0, off: { x: 0, y: 0 }, tag, gone: false, hp: h.hp });
        const p = place(h.sq);
        a.face = Math.atan2(-p.x, -p.z);
        a.body.rotation.y = this.rig.az;
        this.actors.set(h.id, a);
        this.world.add(a.root);
      }
      a.sq = h.sq;
      a.gone = h.state !== 'in';
      a.root.visible = !a.gone;
      a.root.position.copy(place(h.sq));
      a.root.rotation.set(0, 0, 0);
      a.root.scale.setScalar(1);
      a.body.position.set(0, FOOT, 0);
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
    a.tag.querySelector('em')!.textContent = String(hp);
    a.tag.classList.toggle('low', hp <= 2);
  }
  private addSkull(sq: Sq, color: string) {
    const g = makeSkull(color);
    g.position.copy(place(sq));
    g.position.x -= 0.3; g.position.z += 0.3;
    g.rotation.y = 0.5;
    g.scale.setScalar(0.5);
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
    // From straight above, a flag on its pole is only a line. So flags lie back, with the cloth up.
    const up = overhead(this.rig.el), { az } = this.rig;
    const ahead = new T.Vector3(-Math.sin(az), 0, -Math.cos(az)), right = new T.Vector3(Math.cos(az), 0, -Math.sin(az));
    for (const l of this.items.values()) {
      const r = l.prop.root;
      l.prop.tick(t, this.camera);
      let size = 0.82;
      let stiff = 9;
      const goal = SIDE;
      const flag = l.item.kind === 'flag';
      if (l.holder >= 0) {
        const a = this.actors.get(l.holder);
        if (!a) continue;
        const n = hands.get(l.holder) ?? 0;
        hands.set(l.holder, n + 1);
        if (flag) {
          goal.set(-0.14 + n * 0.1, 0.12, -0.16).applyAxisAngle(T.Object3D.DEFAULT_UP, a.body.rotation.y);
          size = 0.84;
          if (up) { goal.lerp(new T.Vector3(0, a.tall, 0).addScaledVector(right, 0.12 + n * 0.08).addScaledVector(ahead, 0.02 - n * 0.2), up); size -= up * 0.36; }
        } else {
          const turn = t * 0.5 + n * 2.1 + l.holder;
          goal.set(Math.cos(turn) * 0.38, 0.02, Math.sin(turn) * 0.38);
          size = 0.32;
        }
        goal.add(a.root.position).add(new T.Vector3(0, a.body.position.y - FOOT, 0));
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
          size = flag ? 0.7 : 0.46;
        }
        if (flag && up) { const k = up * size; goal.addScaledVector(ahead, -0.42 * k).addScaledVector(right, -0.2 * k); size *= 1 - up * 0.12; }
        r.visible = true;
      }
      l.hop = Math.max(0, l.hop - dt * this.clock.speed * 2);
      l.pos.lerp(goal, this.clock.rush ? 1 : 1 - Math.exp(-dt * stiff * this.clock.speed));
      r.position.copy(l.pos);
      r.position.y += Math.sin(l.hop * Math.PI) * 0.9;
      r.rotation.set(flag ? -1.25 * up : 0, l.hop * 9 + (flag ? az : 0), 0, 'YXZ');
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

  /**
   * Puts the badges over the heads. Badges that would overlap move apart, and a stem shows whose they are.
   * From straight above, a badge would hide its hero. There, the number lies on the floor instead,
   * in the corner of the square that is at the bottom left of the screen.
   */
  private moveTags(dt: number) {
    const v = new T.Vector3();
    const { w, h } = this.bounds;
    const wide = this.rig.square;
    const size = Math.min(1.12, Math.max(0.74, wide / 52));
    if (Math.abs(size - this.tagSize) > 0.01) { this.tagSize = size; this.tags.style.setProperty('--s', size.toFixed(2)); }
    const above = this.rig.el > 1.3;
    if (above !== this.topDown) {
      this.topDown = above;
      this.tags.classList.toggle('topdown', above);
      for (const x of [...this.actors.values(), ...this.goals]) x.off.x = x.off.y = 0;
    }
    /** Where a point is on the screen. */
    const spot = (p: T.Vector3) => { v.copy(p).project(this.camera); return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, z: v.z }; };
    const seen = (el: HTMLElement, p: { x: number; y: number }) => { const on = p.x > -30 && p.x < w + 30 && p.y > -30 && p.y < h + 60; el.style.display = on ? '' : 'none'; return on; };
    const boxes: { el: HTMLElement; off: { x: number; y: number }; ax: number; ay: number; x: number; y: number; w: number; h: number; z: number; firm: boolean }[] = [];
    const put = (el: HTMLElement, off: { x: number; y: number }, at: { x: number; y: number; z: number }, wide: number, high: number) => {
      if (seen(el, at)) boxes.push({ el, off, ax: at.x, ay: at.y, x: 0, y: 0, w: wide + 4, h: high + 4, z: at.z, firm: false });
    };
    const q = ((this.board?.quarter ?? 0) * Math.PI) / 2;
    /** A point of the floor near `p`: to the right and down, as seen on the screen. */
    const floor = (p: T.Vector3, right: number, down: number) => new T.Vector3(p.x + Math.cos(q) * right + Math.sin(q) * down, 0, p.z - Math.sin(q) * right + Math.cos(q) * down);
    if (above) {
      const a = spot(floor(ORIGIN, -1, 0)), b = spot(floor(ORIGIN, 1, 0));
      this.tags.style.setProperty('--q', `${wide.toFixed(1)}px`);
      this.tags.style.setProperty('--tilt', `${Math.atan2(b.y - a.y, b.x - a.x).toFixed(3)}rad`);
    }
    for (const a of this.actors.values()) {
      if (a.gone || !a.root.visible) { a.tag.style.display = 'none'; continue; }
      if (!above) { put(a.tag, a.off, spot(v.copy(a.root.position).setY(a.root.position.y + a.body.position.y - FOOT + a.tall + 0.05)), 35 * size, 22 * size); continue; }
      const p = spot(floor(a.root.position, -0.48, 0.48));
      if (!seen(a.tag, p)) continue;
      a.tag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      a.tag.style.zIndex = '1';
      (a.tag.lastElementChild as HTMLElement).style.display = 'none';
      boxes.push({ el: a.tag, off: a.off, ax: p.x + wide * 0.48, ay: p.y, x: 0, y: 0, w: wide * 0.92, h: wide * 0.92, z: 0, firm: true });
    }
    const middle = spot(ORIGIN), { room } = this.rig;
    for (const g of this.goals) {
      // While somebody aims, only the targets matter.
      if (this.aiming) { g.el.style.display = 'none'; continue; }
      const l = g.item >= 0 ? this.items.get(g.item) : null;
      const holder = l && l.holder >= 0 ? this.actors.get(l.holder) : null;
      if (above) {
        // Next to the square, on the side with nobody in the way. The side where the board ends sooner goes first.
        const at = spot((holder?.root.position ?? place(g.sq)).clone().setY(0));
        if (!seen(g.el, at)) continue;
        const over = { x: at.x, y: at.y - wide / 2 - 3 }, under = { x: at.x, y: at.y + wide / 2 + 31 };
        const side = (d: number) => ({ x: at.x + d * (wide / 2 + g.wide / 2 + 6), y: at.y + 14 });
        const cost = (c: { x: number; y: number }) => {
          const out = c.x - g.wide / 2 < room.left || c.x + g.wide / 2 > room.right || c.y - 28 < room.top || c.y > room.bottom;
          const hits = boxes.filter((o) => Math.abs(o.ax - c.x) < (o.w + g.wide) / 2 && Math.abs(o.ay - o.h / 2 - c.y + 14) < (o.h + 28) / 2).length;
          return hits + (out ? 9 : 0);
        };
        const ways = [...(at.y > middle.y ? [under, over] : [over, under]), side(1), side(-1)];
        const best = ways.reduce((x, y) => (cost(y) < cost(x) ? y : x));
        g.el.style.transform = `translate(${best.x.toFixed(1)}px, ${best.y.toFixed(1)}px)`;
        g.el.style.zIndex = '2';
        (g.el.lastElementChild as HTMLElement).style.display = 'none';
        boxes.push({ el: g.el, off: g.off, ax: best.x, ay: best.y, x: 0, y: 0, w: g.wide, h: 28, z: 0, firm: true });
        continue;
      }
      const p = l ? l.prop.root.position.clone() : place(g.sq);
      if (l) p.y += holder ? holder.tall + 0.34 : 1.05;
      // The home label lies in front of the base, out of the way of whoever stands on it.
      else p.add(new T.Vector3(Math.sin(this.rig.az), 0, Math.cos(this.rig.az)).multiplyScalar(0.86));
      put(g.el, g.off, spot(p), g.wide, 26);
    }
    for (let n = 0; n < 14; n++) {
      let clean = true;
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!, b = boxes[j]!;
        const dx = b.ax + b.x - a.ax - a.x, dy = b.ay - b.h / 2 + b.y - (a.ay - a.h / 2 + a.y);
        const ox = (a.w + b.w) / 2 - Math.abs(dx), oy = (a.h + b.h) / 2 - Math.abs(dy);
        if (ox <= 0 || oy <= 0 || (a.firm && b.firm)) continue;
        clean = false;
        // Numbers on the floor stay where they are, so whatever meets them moves the whole way.
        const sa = b.firm ? 1 : a.firm ? 0 : 0.5, sb = 1 - sa;
        if (ox < oy * 1.4) { const k = (ox + 0.6) * (dx < 0 ? -1 : 1); a.x -= k * sa; b.x += k * sb; } else { const k = (oy + 0.6) * (dy < 0 ? -1 : 1); a.y -= k * sa; b.y += k * sb; }
      }
      if (clean) break;
    }
    const k = 1 - Math.exp(-dt * 14);
    for (const b of boxes) {
      if (b.firm) continue;
      b.off.x += (b.x - b.off.x) * k;
      b.off.y += (b.y - b.off.y) * k;
      const { x, y } = b.off;
      b.el.style.transform = `translate(${(b.ax + x).toFixed(1)}px, ${(b.ay + y).toFixed(1)}px)`;
      b.el.style.zIndex = String(Math.round((1 - b.z) * 10000));
      const stem = b.el.lastElementChild as HTMLElement;
      const far = Math.hypot(x, y);
      stem.style.display = far > 5 ? '' : 'none';
      if (far > 5) stem.style.transform = `rotate(${Math.atan2(x, -y).toFixed(3)}rad) scaleY(${far.toFixed(1)})`;
    }
  }
  private aiming = false;
  /** True while the camera looks straight down. */
  private topDown = false;
  private tagSize = 0;
  private goals: { item: number; sq: Sq; el: HTMLElement; off: { x: number; y: number }; wide: number; beam: ReturnType<typeof makeBeam> | null }[] = [];
  private goalKey = '';
  /** Shows the player what to bring where: labels that follow flags, and a column of light on the home base. */
  showGoals(list: { item: number; sq: Sq; text: string; color: string }[]) {
    const key = JSON.stringify(list);
    if (key === this.goalKey) return;
    this.goalKey = key;
    for (const g of this.goals) { g.el.remove(); if (g.beam) this.scene.remove(g.beam); }
    this.goals = list.map((g) => {
      const el = document.createElement('div');
      el.className = 'spot';
      el.style.setProperty('--team', g.color);
      el.innerHTML = '<b></b><u></u>';
      el.firstElementChild!.textContent = g.text;
      this.tags.append(el);
      let beam: ReturnType<typeof makeBeam> | null = null;
      if (g.item < 0) { beam = makeBeam(g.color); beam.position.copy(place(g.sq)); this.scene.add(beam); }
      return { item: g.item, sq: g.sq, el, off: { x: 0, y: 0 }, wide: g.text.length * 7.6 + 20, beam };
    });
  }

  // ------------------------------------------------------------------ the acting

  /** Acts out one action. The scene matches `after` when it finishes. */
  async play(events: Ev[], after: State): Promise<void> {
    const { game } = this;
    // Somebody who leaves in the middle of a scene takes its heroes away. What is left of it does not matter.
    try { await this.scenes(events, after, game); } catch (e) { if (game === this.game) throw e; }
  }
  private async scenes(events: Ev[], after: State, game: number): Promise<void> {
    let shot: { h: number; card: string | null; from: Sq; to: Sq; type: keyof typeof TYPE_COLOR } | null = null;
    const launch = async (hit: boolean, victim?: Actor) => {
      if (!shot || game !== this.game) return;
      const s = shot;
      shot = null;
      await this.shoot(s, hit, victim);
    };
    for (const ev of events) {
      if (this.dead || game !== this.game) return;
      if (shot && ev.e !== 'roll' && ev.e !== 'reveal' && ev.e !== 'slide') await launch(true);
      switch (ev.e) {
        case 'turn': {
          // On a small screen, going back to the whole board between turns would only be more to follow.
          if (!this.rig.small) this.look();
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
          if (ev.to !== a.sq) this.turn(a, a.root.position, to);
          this.look(a.root.position, to);
          if (ev.card) { this.hooks.show({ hero: ev.h, card: ev.card, how: 'used' }); await this.beat?.('card', ev.card); }
          sound.windup();
          await this.clock.run(ev.card ? 0.42 : 0.24, (k) => { const c = Math.sin(k * Math.PI * 0.5); a.body.scale.set(1 + c * 0.13, 1 - c * 0.17, 1 + c * 0.13); });
          break;
        }
        case 'roll': {
          const v = this.actors.get(ev.v)!;
          this.look(this.actors.get(ev.h)!.root.position, v.root.position);
          await this.rollDie(ev.h, ev.v, ev.die, ev.need, ev.hit);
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
          await this.beat?.('card', ev.card);
          break;
        case 'gain':
          sound.pick();
          this.hooks.show({ hero: ev.h, card: ev.card, how: 'gained' });
          await this.clock.wait(0.8);
          await this.beat?.('card', ev.card);
          break;
        case 'die': await this.fall(this.actors.get(ev.v)!, ev.sq); break;
        case 'explode': {
          const p = place(ev.sq, 0.3);
          this.hooks.show({ hero: ev.v, card: ev.card, how: 'revealed' });
          await this.clock.wait(0.35);
          await this.beat?.('card', ev.card);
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
    if (game !== this.game) return;
    for (const a of this.actors.values()) { a.body.scale.setScalar(1); a.body.position.set(0, FOOT, 0); }
    this.sync(after);
  }
  rest() { this.look(); this.tidy(); }
  /** Puts away the card and the die. */
  tidy() { this.hooks.show(null); this.hooks.roll(null); }

  private turn(a: Actor, from: T.Vector3, to: T.Vector3) { a.face = Math.atan2(to.x - from.x, to.z - from.z); a.busy = this.time + 1.1; }
  private mid(a: Actor) { return a.root.position.clone().add(new T.Vector3(0, a.tall * 0.52, 0)); }
  private above(a: Actor, more = 0.25) { return a.root.position.clone().add(new T.Vector3(0, a.tall + more, 0)); }

  private async walk(id: number, path: Sq[], hop: boolean, ghost: boolean) {
    const a = this.actors.get(id)!;
    for (const to of path) {
      const from = a.root.position.clone(), goal = place(to);
      this.turn(a, from, goal);
      this.look(from, goal);
      sound.hop();
      const high = hop ? 1.7 : 0.38;
      await this.clock.run(hop ? 0.34 : 0.22, (k) => {
        a.root.position.lerpVectors(from, goal, k);
        const up = Math.sin(k * Math.PI);
        a.body.position.y = FOOT + up * (ghost ? 0.12 : high);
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

  /** The die is rolled on the panel, not on the board, so nothing gets in its way. */
  private async rollDie(by: number, at: number, die: number, need: number, hit: boolean) {
    // A spectator who hurries still gets to see what was rolled.
    if (this.clock.rush && !this.beat) return;
    const { game } = this;
    const r = { by, at, die, need, hit };
    sound.dice();
    this.hooks.roll({ ...r, landed: false });
    await this.clock.wait(0.6);
    if (game !== this.game) return;
    this.hooks.roll({ ...r, landed: true });
    await this.clock.wait(0.42);
    await this.beat?.('roll');
  }

  private async shoot(s: { h: number; card: string | null; from: Sq; to: Sq; type: keyof typeof TYPE_COLOR }, hit: boolean, victim?: Actor) {
    const a = this.actors.get(s.h)!;
    const st = s.card ? cardOf(s.card).strike : undefined;
    const color = TYPE_COLOR[s.type];
    const from = this.mid(a);
    const end = victim ? this.mid(victim) : place(s.to, 0.55);
    if (!hit) end.add(new T.Vector3(Math.cos(this.rig.az) * 0.7, 0.75, 0)).add(end.clone().sub(from).setY(0).multiplyScalar(0.3));
    const settle = () => void this.clock.run(0.16, (k) => { const c = 1 - k; a.body.scale.set(1 + c * 0.1, 1 - c * 0.1, 1 + c * 0.1); });
    const aim = st?.aim ?? 'touch';
    if (aim === 'ally' || aim === 'open-square') { settle(); if (!st?.heal) this.fx.ring(place(s.to), color, 1); return; }
    if (aim === 'around-me') {
      const size = (st!.area - 1) / 2 + 0.6;
      const hue = s.type === 'mental' ? color : GOLD;
      sound[s.type]();
      this.rig.shake(0.6);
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
      await this.clock.run(0.1, (k) => { a.body.position.set(local.x * k, FOOT + 0.08 * k, local.z * k); a.body.scale.set(0.93, 1.09, 0.93); }, ease.in);
      if (hit) this.impact(end, s.type); else sound.whoosh();
      void this.clock.run(0.22, (k) => { a.body.position.set(local.x * (1 - k), FOOT, local.z * (1 - k)); a.body.scale.setScalar(1); }, ease.out);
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
      g.rotation.y = this.rig.az;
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
    this.rig.shake(0.9);
  }
  private dodge(v: Actor) {
    sound.miss();
    this.fx.word(this.above(v), wordFor('miss'), '#7A86B8', { size: 0.58 });
    const side = v.id % 2 ? 1 : -1;
    void this.clock.run(0.32, (k) => { const b = Math.sin(k * Math.PI); v.body.position.set(b * 0.24 * side, FOOT + b * 0.1, 0); v.body.rotation.z = -b * 0.35 * side; });
  }
  private hurt(v: Actor, n: number, hp: number, type: keyof typeof TYPE_COLOR, max: number) {
    this.showHp(v, hp, max);
    this.fx.word(this.above(v, 0.45), `-${n}`, '#FF5B5B', { burst: false, size: 0.5 + Math.min(4, n) * 0.09, life: 1.05, rise: 0.8 });
    this.fx.sparks.burst(this.mid(v), [TYPE_COLOR[type], '#FF5B5B'], 6 + n * 5, { speed: 2.4 });
    this.rig.shake(0.4 + n * 0.25);
    v.tag.classList.remove('hit');
    void v.tag.offsetWidth;
    v.tag.classList.add('hit');
    void this.clock.run(0.34, (k) => { const b = Math.sin(k * Math.PI * 4) * (1 - k); v.body.rotation.z = b * 0.3; v.body.scale.set(1 + b * 0.16, 1 - b * 0.16, 1 + b * 0.16); });
  }
  private async slide(ev: Extract<Ev, { e: 'slide' }>) {
    const v = this.actors.get(ev.v)!;
    const from = place(ev.from), to = place(ev.to);
    v.sq = ev.to;
    this.look(from, to);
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
    if (ev.kind === 'dash') { this.turn(v, from, to); sound.whoosh(); }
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
    if (ev.kind === 'toss') { sound.slam(); this.rig.shake(1); this.fx.ring(to, BONE, 0.9, 0.35, 1); }
    if (ev.crash) {
      sound.hard();
      this.rig.shake(1);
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
    this.rig.shake(2.4);
  }
  private async fall(v: Actor, sq: Sq) {
    const { color } = v;
    this.look(v.root.position);
    if (!this.clock.rush && !calm()) { this.slow = 0.35; setTimeout(() => { this.slow = 1; }, 420); }
    sound.die();
    await this.clock.run(0.3, (k) => { v.root.position.y = Math.sin(k * Math.PI * 0.5) * 0.7; v.body.rotation.y += 0.25; v.body.scale.set(1 + k * 0.2, 1 + k * 0.2, 1 + k * 0.2); }, ease.out);
    this.fx.flash(this.mid(v), color, 0.9);
    this.fx.sparks.burst(this.mid(v), [color, color, BONE, INK], 60, { speed: 4, up: 4.2, size: 0.11, life: 1.1 });
    this.board?.wave(v.root.position, color, 1.6);
    this.rig.shake(1.5);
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
    this.turn(v, new T.Vector3(), out);
    this.look(p);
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
    this.look(...ids.map((id) => place(after.heroes[id]!.sq)));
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
      this.rig.shake(2.6);
      this.fx.ring(p, '#FF8A1F', 2.4, 0.7, 2);
      this.board?.wave(p, '#FF8A1F', 2.4);
      this.fx.sparks.burst(p, ['#FF8A1F', BONE, INK], 50, { speed: 5, up: 3 });
      this.fx.word(this.above(a), n ? 'Plus one!' : 'Crash!', '#FF8A1F', { size: 0.95, life: 1.3 });
    }));
    await this.clock.wait(0.9);
  }
  private async win(seat: number, s: State) {
    this.look();
    const colors = seat >= 0 ? [FACTIONS[s.seats[seat]!.faction]!.color, GOLD, BONE] : [BONE, '#5B8DEF'];
    sound.win();
    for (const h of s.heroes) if (h.state === 'in' && h.seat === seat) {
      const a = this.actors.get(h.id)!;
      void (async () => { for (let i = 0; i < 6; i++) await this.clock.run(0.42, (k) => { a.body.position.y = FOOT + Math.sin(k * Math.PI) * 0.5; a.body.rotation.y += 0.12; }); })();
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
