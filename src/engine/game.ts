/**
 * The rules in motion: createGame builds the opening position, apply plays one
 * action. Both are pure. The same settings and actions give the same game on
 * every device, which is what lets a whole game travel inside a link.
 */
import type { Card, DamageType, Strike } from '../deck/schema';
import { BASES, CRASH_SITE, area, colOf, dirTo, inside, isEdge, ring, rowOf, sq, step, steps } from './board';
import { CRASHERS, FACTIONS } from './factions';
import {
  affordable, aimAt, baseOf, canAct, canCarry, canPick, canStep, cardOf, fieldAt, getBook, goalsHome, hedge, heldBy, heroAt, isCrasher,
  isOpen, isWall, living, mods, neighbors, rollNeeded, sources, squeezed, stepsLeft, basicStrike, type Source,
} from './rules';
import { pickInt, shuffled } from './rng';
import {
  COLS, ROWS,
  type Action, type Ev, type Field, type GameConfig, type Hero, type Item, type OwnedCard, type Setup, type SlideKind, type Sq, type State,
} from './types';

export interface Hand { cards: string[]; flag: number }

const pile = (kind: Card['kind'], seed: number): string[] => {
  const ids: string[] = [];
  for (const c of getBook().values()) if (c.kind === kind) for (let n = 0; n < c.copies; n++) ids.push(c.id);
  return shuffled(ids, seed);
};

/** The nine cards and the flag each player draws, plus what is left. */
export function deal(cfg: GameConfig): { hands: Hand[]; powers: string[]; gadgets: string[] } {
  let powers = pile('power', cfg.seed ^ 0x11);
  let gadgets = pile('gadget', cfg.seed ^ 0x22);
  const take = (from: string[], n: number, kind: Card['kind'], salt: number) => {
    while (from.length < n) from.push(...pile(kind, cfg.seed ^ salt ^ from.length));
    return from.splice(0, n);
  };
  const flags = shuffled(cfg.seats.map((x) => x.faction), cfg.seed ^ 0x33);
  const hands = cfg.seats.map((x, i) => {
    const f = FACTIONS[x.faction]!;
    return {
      cards: [...take(powers, f.powers * 3, 'power', 0x44), ...take(gadgets, f.gadgets * 3, 'gadget', 0x55)],
      flag: flags[i]!,
    };
  });
  return { hands, powers, gadgets };
}

/** Why a setup is not allowed, or null when it is fine. */
export function setupProblem(cfg: GameConfig, seat: number, x: Setup): string | null {
  const me = cfg.seats[seat]!;
  const f = FACTIONS[me.faction]!;
  const hand = deal(cfg).hands[seat]!.cards;
  if (x.assign.length !== hand.length) return 'Give every card to a hero.';
  for (let i = 0; i < 3; i++) {
    const mine = hand.filter((_, n) => x.assign[n] === i).map((id) => cardOf(id).kind);
    const p = mine.filter((k) => k === 'power').length;
    if (p !== f.powers || mine.length - p !== f.gadgets) {
      return `Each hero needs ${f.powers} ${f.powers === 1 ? 'power' : 'powers'}${f.gadgets ? ` and ${f.gadgets} ${f.gadgets === 1 ? 'gadget' : 'gadgets'}` : ''}.`;
    }
  }
  if (x.goal === me.faction || !cfg.seats.some((o) => o.faction === x.goal)) return 'Pick another team’s flag to steal.';
  if (![0, 1, 2].includes(x.bearer)) return 'Pick a hero to hold your flag.';
  return null;
}

class Run {
  ev: Ev[] = [];
  constructor(public s: State) {}
  emit(e: Ev) { this.ev.push(e); }

  die(): number { return pickInt(this.s.cfg.seed ^ 0x77, this.s.rolls++, 6) + 1; }
  pickOne<T>(list: readonly T[]): T { return list[pickInt(this.s.cfg.seed ^ 0x88, this.s.rolls++, list.length)]!; }
  hero(id: number): Hero {
    const h = this.s.heroes[id];
    if (!h) throw new Error('No such hero.');
    return h;
  }

  own(card: string): OwnedCard {
    const c = cardOf(card);
    return { uid: this.s.nextUid++, card, revealed: !c.secret || this.s.cfg.openHands, uses: c.uses || -1, spent: false };
  }
  draw(kind: Card['kind']): string {
    const from = kind === 'power' ? this.s.powerPile : this.s.gadgetPile;
    if (!from.length) from.push(...pile(kind, this.s.cfg.seed ^ this.s.rolls ^ 0x99));
    return from.shift()!;
  }
  reveal(h: Hero, o: OwnedCard) {
    if (o.revealed) return;
    o.revealed = true;
    this.emit({ e: 'reveal', h: h.id, card: o.card });
  }
  /** The hero's unspent card with this reaction, if any. */
  reaction(h: Hero, when: string): OwnedCard | undefined {
    return [...h.powers, ...heldBy(this.s, h.id).filter((i) => i.kind === 'gadget')]
      .find((o) => !o.spent && cardOf(o.card).reaction?.when === when);
  }
  useReaction(h: Hero, o: OwnedCard) {
    this.reveal(h, o);
    if (cardOf(o.card).reaction!.once) o.spent = true;
    this.trick(h, o.card);
  }
  trick(h: Hero, card: string) {
    const list = (this.s.awards.tricks[h.id] ??= []);
    if (!list.includes(card)) list.push(card);
  }

  // ---------------------------------------------------------------- things

  hpOf(i: Item) { return i.kind === 'gadget' ? cardOf(i.card).passive?.hp ?? 0 : 0; }
  hand(i: Item, h: Hero, how: 'pick' | 'give' | 'steal', from = -1) {
    i.holder = h.id;
    i.sq = -1;
    const hp = this.hpOf(i);
    h.maxHp += hp;
    h.hp += hp;
    this.emit({ e: 'item', i: i.uid, how, h: h.id, from, sq: h.sq });
  }
  /** Takes a thing off its holder. Losing extra hit points can be fatal. */
  strip(i: Item): Hero | null {
    const h = i.holder >= 0 ? this.hero(i.holder) : null;
    i.holder = -1;
    if (!h) return null;
    const hp = this.hpOf(i);
    h.maxHp -= hp;
    h.hp -= hp;
    return h;
  }
  lay(i: Item, at: Sq, how: 'drop' | 'spill' | 'spawn', from = -1) {
    i.holder = -1;
    i.sq = at;
    this.emit({ e: 'item', i: i.uid, how, h: -1, from, sq: at });
  }
  spill(h: Hero) { for (const i of heldBy(this.s, h.id)) this.lay(i, h.sq, 'spill', h.id); }
  checkLoss(h: Hero | null, by: number) { if (h && h.state === 'in' && h.hp <= 0) this.kill(h, by); }

  addField(f: Omit<Field, 'uid'>) {
    const made = { ...f, uid: this.s.nextUid++ };
    this.s.fields.push(made);
    this.emit({ e: 'field', add: true, f: made, why: 'made' });
  }
  removeField(f: Field, why: 'faded' | 'sprung' | 'opened') {
    this.s.fields = this.s.fields.filter((x) => x.uid !== f.uid);
    this.emit({ e: 'field', add: false, f, why });
  }

  // ---------------------------------------------------------------- damage

  /** Returns the damage that got through. */
  hurt(v: Hero, n: number, type: DamageType, by: number, card = ''): number {
    if (v.state !== 'in' || n <= 0) return 0;
    const s = this.s;
    const m = mods(s, v);
    const blame = (want: (c: Card) => boolean) =>
      [...v.powers, ...heldBy(s, v.id)].find((o) => o.card && want(cardOf(o.card)));
    if (m.absorb.includes(type)) {
      const o = blame((c) => !!c.passive?.absorb?.includes(type));
      if (o) { this.reveal(v, o); this.emit({ e: 'block', v: v.id, card: o.card, why: 'absorb' }); }
      this.heal(v, 1);
      return 0;
    }
    if (m.immune.includes(type)) return this.immune(v, type), 0;
    let shield = m.armor[type];
    for (const a of living(s, v.seat)) if (a.id !== v.id && steps(a.sq, v.sq) === 1) shield += mods(s, a).allyArmor;
    const total = Math.max(0, n + v.weak - shield);
    if (!total) {
      const o = blame((c) => !!c.passive?.armor?.[type]);
      if (o) this.reveal(v, o);
      this.emit({ e: 'block', v: v.id, card: o?.card ?? '', why: 'armor' });
      return 0;
    }
    v.hp -= total;
    this.emit({ e: 'dmg', v: v.id, n: total, type, hp: Math.max(0, v.hp), by });
    const aw = s.awards;
    if (by >= 0 && s.heroes[by]!.seat !== v.seat && !isCrasher(s, s.heroes[by]!.seat) && total > aw.topDamage) {
      aw.topDamage = total; aw.topHero = by; aw.topCard = card;
    }
    if (v.hp <= 0) this.kill(v, by);
    return total;
  }
  immune(v: Hero, type: DamageType) {
    const o = [...v.powers, ...heldBy(this.s, v.id)].find((x) => x.card && cardOf(x.card).passive?.immune?.includes(type));
    if (o) this.reveal(v, o);
    this.emit({ e: 'block', v: v.id, card: o?.card ?? '', why: 'immune' });
  }
  heal(v: Hero, n: number) {
    const got = Math.min(n, v.maxHp - v.hp);
    if (got <= 0) return;
    v.hp += got;
    this.emit({ e: 'heal', v: v.id, n: got, hp: v.hp });
  }
  kill(v: Hero, by: number) {
    if (v.state !== 'in') return;
    const save = this.reaction(v, 'dying');
    if (save) {
      this.useReaction(v, save);
      v.hp = 1;
      this.emit({ e: 'heal', v: v.id, n: 0, hp: 1 });
      return;
    }
    const s = this.s;
    const at = v.sq;
    v.state = 'dead';
    v.hp = 0;
    this.emit({ e: 'die', v: v.id, by, sq: at });
    if (!isCrasher(s, v.seat) && s.awards.firstDeath < 0) s.awards.firstDeath = v.id;
    if (by >= 0 && s.heroes[by]!.seat !== v.seat && !isCrasher(s, s.heroes[by]!.seat) && s.awards.firstKill < 0) s.awards.firstKill = by;
    this.spill(v);
    for (const f of s.fields.filter((x) => x.by === v.id && (x.kind === 'wall' || x.kind === 'fog'))) this.removeField(f, 'faded');
    const boom = v.powers.find((o) => !o.spent && cardOf(o.card).reaction?.when === 'dead');
    if (boom) {
      const r = cardOf(boom.card).reaction!;
      this.useReaction(v, boom);
      this.emit({ e: 'explode', v: v.id, card: boom.card, sq: at, area: r.area });
      for (const o of living(s).filter((x) => ring(x.sq, at) <= (r.area - 1) / 2)) this.hurt(o, r.amount, r.type, v.id, boom.card);
    }
  }

  // ---------------------------------------------------------------- forced movement

  held(v: Hero): boolean {
    if (!mods(this.s, v).anchored) return false;
    const o = [...v.powers, ...heldBy(this.s, v.id)].find((x) => x.card && cardOf(x.card).passive?.anchored);
    if (o) this.reveal(v, o);
    this.emit({ e: 'block', v: v.id, card: o?.card ?? '', why: 'anchored' });
    return true;
  }
  place(v: Hero, to: Sq, kind: SlideKind, crash = false) {
    const from = v.sq;
    v.sq = to;
    this.emit({ e: 'slide', v: v.id, from, to, kind, crash });
  }
  /**
   * Slides a hero along. Walls and the edge of the board stop it and hurt.
   * Another hero stops it and does not hurt. Nobody is pushed off the board.
   */
  slide(v: Hero, d: number, n: number, kind: SlideKind, by: number) {
    if (v.state !== 'in' || d < 0 || n < 1) return;
    let at = v.sq;
    let crash = false;
    for (let k = 0; k < n; k++) {
      const to = step(at, d);
      if (to < 0 || isWall(this.s, to) || squeezed(this.s, at, to)) { crash = true; break; }
      if (heroAt(this.s, to)) break;
      at = to;
      if (fieldAt(this.s, at, 'trap') || fieldAt(this.s, at, 'crate')) break;
    }
    if (at !== v.sq || crash) this.place(v, at, kind, crash);
    if (crash) this.hurt(v, 1, 'hard', by);
    this.land(v);
  }
  /** Direction away from a point: straight or diagonal, whichever is closest. */
  away(from: Sq, v: Hero): number {
    const dr = rowOf(v.sq) - rowOf(from);
    const dc = colOf(v.sq) - colOf(from);
    if (!dr && !dc) return this.die() % 4;
    if (Math.abs(dr) === Math.abs(dc)) return dirTo(from, v.sq);
    return Math.abs(dr) > Math.abs(dc) ? (dr > 0 ? 2 : 0) : dc > 0 ? 1 : 3;
  }
  /** Whatever is waiting on the square a hero has just reached. */
  land(v: Hero): boolean {
    if (v.state !== 'in') return true;
    const s = this.s;
    const trap = fieldAt(s, v.sq, 'trap');
    if (trap) {
      this.removeField(trap, 'sprung');
      v.moveOver = true;
      this.hurt(v, trap.dmg, 'hard', trap.by);
      return true;
    }
    const crate = fieldAt(s, v.sq, 'crate');
    if (!crate) return false;
    this.removeField(crate, 'opened');
    v.moveOver = true;
    const at = v.sq;
    const say = (result: 'boom' | 'warp' | 'heal' | 'gadget' | 'power') => this.emit({ e: 'crate', h: v.id, result, sq: at });
    switch (this.die()) {
      case 1: say('boom'); this.hurt(v, 1, 'energy', -1); break;
      case 2: {
        say('warp');
        const free = Array.from({ length: ROWS * COLS }, (_, q) => q)
          .filter((q) => isOpen(s, q) && !s.fields.some((f) => f.sq === q));
        this.place(v, this.pickOne(free), 'teleport');
        break;
      }
      case 3: case 4: say('heal'); this.heal(v, 2); break;
      case 5: {
        say('gadget');
        const i = this.makeGadget(this.draw('gadget'), at);
        if (canCarry(s, v)) this.hand(i, v, 'pick');
        else this.lay(i, at, 'spawn');
        break;
      }
      default: {
        say('power');
        const o = this.own(this.draw('power'));
        o.revealed = true;
        v.powers.push(o);
        const hp = cardOf(o.card).passive?.hp ?? 0;
        v.maxHp += hp; v.hp += hp;
        this.emit({ e: 'gain', h: v.id, card: o.card });
      }
    }
    return true;
  }
  makeGadget(card: string, at: Sq): Item {
    const i: Item = { ...this.own(card), kind: 'gadget', team: -1, holder: -1, sq: at };
    this.s.items.push(i);
    return i;
  }

  // ---------------------------------------------------------------- strikes

  strike(h: Hero, src: Source, at: Sq) {
    const s = this.s;
    const st = src.strike;
    const card = src.card?.id ?? '';
    if (src.own) {
      if (src.own.uses > 0) src.own.uses--;
      this.reveal(h, src.own);
      this.trick(h, card);
    }
    if (st.cost === 'move') h.moveOver = true;
    else {
      h.strikesLeft--;
      if (h.steps > 0) h.moveOver = true;
    }
    this.emit({ e: 'strike', h: h.id, card: src.card?.id ?? null, from: h.sq, to: at, type: st.type });

    if (st.teleport) { this.place(h, at, 'teleport'); this.land(h); return; }
    if (st.wall) { for (const q of hedge(s, h.sq, at, st.wall)) this.addField({ kind: 'wall', sq: q, seat: h.seat, by: h.id, ttl: st.lasts, dmg: 0 }); return; }
    if (st.fog) { for (const q of area(at, st.fog)) if (!isWall(s, q)) this.addField({ kind: 'fog', sq: q, seat: h.seat, by: h.id, ttl: st.lasts, dmg: 0 }); return; }
    if (st.trap) { this.addField({ kind: 'trap', sq: at, seat: h.seat, by: h.id, ttl: st.lasts, dmg: st.trap }); return; }

    if (st.aim === 'ally') {
      const v = heroAt(s, at)!;
      if (st.heal) this.heal(v, st.heal);
      if (st.refresh) {
        v.steps = 0; v.moveOver = false; v.done = false;
        v.strikesLeft = 1 + mods(s, v).strikes;
        this.emit({ e: 'refresh', v: v.id });
      }
      if (st.swap && v.id !== h.id) this.swap(h, v);
      if (st.goHome) this.goHome(v);
      return;
    }

    const wide = st.area > 1;
    const center = st.aim === 'around-me' ? h.sq : at;
    let victims: Hero[];
    if (wide) {
      // Farthest first, so nobody is pushed into someone who is about to move too.
      victims = living(s).filter((v) => ring(v.sq, center) <= (st.area - 1) / 2 && !(st.aim === 'around-me' && v.id === h.id))
        .sort((a, b) => ring(b.sq, center) - ring(a.sq, center) || a.id - b.id);
    } else victims = [heroAt(s, at)!].filter(Boolean);

    if (st.dash && victims[0]) {
      const d = dirTo(h.sq, victims[0].sq);
      const beside = step(victims[0].sq, d, -1);
      if (beside !== h.sq) this.place(h, beside, 'dash');
    }
    const boost = h.rage;
    let landed = false;
    const hitIds: number[] = [];
    for (const v of victims) {
      landed = this.hitOne(h, v, st, wide ? center : h.sq, card, boost, false) || landed;
      hitIds.push(v.id);
    }
    let last = victims[0];
    for (let n = 0; landed && last && n < st.chain; n++) {
      const from: Hero = last;
      const next = living(s).filter((v) => v.seat !== h.seat && !hitIds.includes(v.id) && ring(v.sq, from.sq) <= 2)
        .sort((a, b) => ring(a.sq, from.sq) - ring(b.sq, from.sq) || a.id - b.id)[0];
      if (!next) break;
      this.emit({ e: 'strike', h: h.id, card, from: from.sq, to: next.sq, type: st.type });
      hitIds.push(next.id);
      if (!this.hitOne(h, next, { ...st, chain: 0 }, from.sq, card, boost, false)) break;
      last = next;
    }
    if (boost) h.rage = 0;
    if (st.recoil && h.state === 'in') this.slide(h, dirTo(at, h.sq), st.recoil, 'recoil', -1);
    if (st.dash) this.land(h);
  }

  /** One attacker, one target. Returns true when the strike landed. */
  hitOne(h: Hero, v: Hero, st: Strike, from: Sq, card: string, boost: number, echo: boolean): boolean {
    const s = this.s;
    if (v.state !== 'in') return false;
    const touch = st.aim === 'touch' || st.dash;
    const vm = mods(s, v);
    if (st.aim === 'line' && !echo && vm.reflect.includes(st.type)) {
      const o = [...v.powers, ...heldBy(s, v.id)].find((x) => x.card && cardOf(x.card).passive?.reflect?.includes(st.type))!;
      this.reveal(v, o);
      this.trick(v, o.card);
      this.emit({ e: 'block', v: v.id, card: o.card, why: 'reflect' });
      this.emit({ e: 'strike', h: v.id, card: card || null, from: v.sq, to: h.sq, type: st.type });
      this.hitOne(h, h, { ...st, pull: false, push: 0, steal: false }, v.sq, card, boost, true);
      return false;
    }
    if (vm.immune.includes(st.type)) { this.immune(v, st.type); return false; }

    const need = v.id === h.id ? st.toHit : rollNeeded(s, h, v, st);
    if (need > 1) {
      const die = this.die();
      let hit = die >= need;
      this.emit({ e: 'roll', h: h.id, v: v.id, die, need, hit });
      if (!hit && !echo) {
        const luck = this.reaction(h, 'miss');
        if (luck) { this.useReaction(h, luck); hit = true; }
      }
      if (!hit) return false;
    }
    if (!echo && v.seat !== h.seat) {
      const nope = this.reaction(v, 'targeted');
      if (nope) {
        this.useReaction(v, nope);
        this.emit({ e: 'block', v: v.id, card: nope.card, why: 'dodge' });
        return false;
      }
    }

    let dealt = 0;
    const [lo, hi] = st.damage;
    if (hi > 0) {
      const base = lo === hi ? lo : lo + Math.floor(((this.die() - 1) * (hi - lo + 1)) / 6);
      const hm = mods(s, h);
      const total = (base + hm.damage + (touch ? hm.touchDamage : 0) + boost) * hm.damageTimes;
      dealt = this.hurt(v, total, st.type, h.id, card);
    }
    if (st.turncoat) {
      const b = basicStrike(s, v).strike;
      this.emit({ e: 'strike', h: v.id, card: null, from: v.sq, to: v.sq, type: 'hard' });
      dealt += this.hurt(v, b.damage[0] + vm.touchDamage + vm.damage, 'hard', h.id, card);
    }
    if (v.state === 'in') this.afflict(h, v, st, from);
    if (touch && !echo && vm.thorns && h.state === 'in') this.hurt(h, vm.thorns, 'sharp', v.id);
    if (dealt && !echo && v.state === 'in' && v.seat !== h.seat) this.answer(v, h);
    return true;
  }
  /** Everything a strike does besides damage. */
  afflict(h: Hero, v: Hero, st: Strike, from: Sq) {
    const s = this.s;
    if (st.stun || st.type === 'stun') {
      if (mods(s, v).immune.includes('stun')) this.immune(v, 'stun');
      else { v.stunBy = h.seat; this.emit({ e: 'stun', v: v.id }); }
    }
    if (st.bleed) { v.bleed = Math.max(v.bleed, st.bleed); this.emit({ e: 'status', v: v.id, kind: 'bleed' }); }
    if (st.weaken) { v.weak = st.weaken; v.weakBy = h.seat; this.emit({ e: 'status', v: v.id, kind: 'weak' }); }
    if (st.steal && v.id !== h.id) {
      const things = heldBy(s, v.id).sort((a, b) => Number(b.kind === 'flag') - Number(a.kind === 'flag'));
      const loot = things[0];
      if (loot) {
        const loser = this.strip(loot);
        if (canCarry(s, h)) this.hand(loot, h, 'steal', v.id);
        else this.lay(loot, v.sq, 'spill', v.id);
        this.checkLoss(loser, h.id);
      }
    }
    if (v.state !== 'in' || v.id === h.id) return;
    if (st.swap) { if (!this.held(v)) this.swap(h, v); return; }
    if (st.toss) {
      const to = step(h.sq, dirTo(v.sq, h.sq));
      if (to >= 0 && isOpen(s, to) && !this.held(v)) { this.place(v, to, 'toss'); this.land(v); }
      return;
    }
    if (st.pull) {
      const to = step(h.sq, dirTo(h.sq, v.sq));
      if (to >= 0 && to !== v.sq && isOpen(s, to) && !this.held(v)) { this.place(v, to, 'pull'); this.land(v); }
      return;
    }
    if (st.push && !this.held(v)) this.slide(v, this.away(from, v), st.push, 'push', h.id);
    if (st.wander && v.state === 'in' && !this.held(v)) {
      // Random movement: 1 stay, 2-5 a direction, 6 roll again and go farther.
      let far = 1;
      let roll = this.die();
      while (roll === 6 && far < 5) { far++; roll = this.die(); }
      if (roll >= 2 && roll <= 5) this.slide(v, roll - 2, far, 'wander', h.id);
    }
  }
  /** What the target does about it. */
  answer(v: Hero, h: Hero) {
    const o = this.reaction(v, 'hurt');
    if (!o) return;
    const r = cardOf(o.card).reaction!;
    if (r.do === 'rage') {
      this.useReaction(v, o);
      v.rage = Math.max(v.rage, r.amount);
      this.emit({ e: 'status', v: v.id, kind: 'rage' });
    } else if (h.state === 'in' && v.stunBy < 0 && steps(v.sq, h.sq) === 1) {
      this.useReaction(v, o);
      const b = basicStrike(this.s, v).strike;
      this.emit({ e: 'strike', h: v.id, card: null, from: v.sq, to: h.sq, type: b.type });
      this.hitOne(v, h, b, v.sq, o.card, 0, true);
    }
  }
  swap(a: Hero, b: Hero) {
    const [x, y] = [a.sq, b.sq];
    a.sq = y; b.sq = x;
    this.emit({ e: 'slide', v: a.id, from: x, to: y, kind: 'swap', crash: false });
    this.emit({ e: 'slide', v: b.id, from: y, to: x, kind: 'swap', crash: false });
  }
  goHome(v: Hero) {
    const s = this.s;
    for (const i of heldBy(s, v.id)) if (i.kind === 'flag') this.lay(i, v.sq, 'drop', v.id);
    const home = baseOf(s, v.seat);
    const spot = this.nearestOpen(home);
    this.place(v, spot, 'home');
    this.land(v);
  }
  nearestOpen(at: Sq): Sq {
    const all = Array.from({ length: ROWS * COLS }, (_, q) => q).filter((q) => isOpen(this.s, q));
    return all.sort((a, b) => steps(a, at) - steps(b, at) || a - b)[0]!;
  }

  // ---------------------------------------------------------------- turns

  startTurn(seat: number): boolean {
    const s = this.s;
    for (const v of s.heroes) {
      if (v.stunBy === seat) { v.stunBy = -1; if (v.state === 'in') this.emit({ e: 'wake', v: v.id }); }
      if (v.weakBy === seat) { v.weakBy = -1; v.weak = 0; }
    }
    for (const f of s.fields.filter((x) => x.seat === seat && x.kind !== 'crate')) if (--f.ttl <= 0) this.removeField(f, 'faded');
    if (s.seats[seat]!.out) return false;
    this.emit({ e: 'turn', seat, round: s.round });
    for (const h of living(s, seat)) {
      if (h.bleed > 0) {
        h.bleed--;
        h.hp--;
        this.emit({ e: 'dmg', v: h.id, n: 1, type: 'sharp', hp: h.hp, by: -1 });
        if (h.hp <= 0) { this.kill(h, -1); continue; }
      }
      const m = mods(s, h);
      if (m.regen) this.heal(h, m.regen);
      h.steps = 0; h.moveOver = false; h.done = false;
      h.strikesLeft = 1 + m.strikes;
    }
    s.active = -1;
    this.settle();
    if (s.winner !== -1) return true;
    if (s.seats[seat]!.out) return false;
    const mine = living(s, seat);
    const me = s.seats[seat]!;
    if (mine.length && mine.every((h) => h.stunBy >= 0)) {
      me.frozenTurns++;
      this.emit({ e: 'skip', seat });
      if (me.frozenTurns >= 3 && !isCrasher(s, seat)) {
        me.out = true;
        this.emit({ e: 'out', seat, why: 'frozen' });
        for (const h of mine) {
          h.state = 'dead';
          h.hp = 0;
          this.emit({ e: 'die', v: h.id, by: -1, sq: h.sq });
          this.spill(h);
        }
        this.settle();
        if (s.winner !== -1) return true;
      }
      return false;
    }
    if (!mine.length) return false;
    me.frozenTurns = 0;
    return true;
  }
  nextTurn() {
    const s = this.s;
    for (let guard = 0; guard < 60; guard++) {
      s.turn++;
      if (s.turn >= s.seats.length) {
        s.turn = 0;
        s.round++;
        this.startRound();
      }
      if (this.startTurn(s.turn)) return;
    }
  }
  startRound() {
    const s = this.s;
    if (s.cfg.crates && s.round % 3 === 0 && s.fields.filter((f) => f.kind === 'crate').length < 2) this.dropCrate();
    if (s.cfg.crashRound && s.round === s.cfg.crashRound) this.crash();
  }
  dropCrate() {
    const s = this.s;
    const free: Sq[] = [];
    for (let r = 4; r <= 7; r++) for (let c = 2; c <= 7; c++) {
      const q = sq(r, c);
      if (isOpen(s, q) && !s.fields.some((f) => f.sq === q) && !s.items.some((i) => i.holder < 0 && i.sq === q)) free.push(q);
    }
    if (free.length) this.addField({ kind: 'crate', sq: this.pickOne(free), seat: -1, by: -1, ttl: 0, dmg: 0 });
  }
  /** The fifth team turns up. */
  crash() {
    const s = this.s;
    const seat = s.seats.length;
    s.seats.push({ name: 'Gatecrashers', faction: CRASHERS, bot: true, goal: -1, out: false, frozenTurns: 0 });
    const ids: number[] = [];
    [{ hp: 12, n: 4 }, { hp: 8, n: 3 }].forEach((spec, idx) => {
      const h = this.makeHero(seat, idx, this.nearestOpen(CRASH_SITE[idx]!), spec.hp);
      for (let tries = 0; h.powers.length < spec.n && tries < 200; tries++) {
        const id = this.draw('power');
        const c = cardOf(id);
        if (c.strike?.aim === 'ally' || c.passive?.extraPowers || c.passive?.allyArmor) continue;
        this.learn(h, id);
      }
      ids.push(h.id);
    });
    this.emit({ e: 'arrive', heroes: ids });
  }
  makeHero(seat: number, idx: number, at: Sq, hp: number): Hero {
    const h: Hero = {
      id: this.s.heroes.length, seat, idx, name: FACTIONS[this.s.seats[seat]!.faction]!.heroes[idx]!, sq: at, hp, maxHp: hp, state: 'in',
      powers: [], stunBy: -1, bleed: 0, weakBy: -1, weak: 0, rage: 0, steps: 0, moveOver: false, strikesLeft: 1, done: false,
    };
    this.s.heroes.push(h);
    return h;
  }
  learn(h: Hero, card: string) {
    h.powers.push(this.own(card));
    const hp = cardOf(card).passive?.hp ?? 0;
    h.maxHp += hp;
    h.hp += hp;
  }

  /** Knocks out beaten teams and looks for a winner. */
  settle() {
    const s = this.s;
    if (s.winner !== -1) return;
    const real = s.seats.map((_, i) => i).filter((i) => !isCrasher(s, i));
    for (const i of real) {
      if (!s.seats[i]!.out && !living(s, i).length) {
        s.seats[i]!.out = true;
        this.emit({ e: 'out', seat: i, why: 'dead' });
      }
    }
    const left = real.filter((i) => !s.seats[i]!.out);
    const end = (seat: number, why: State['winWhy']) => {
      s.winner = seat; s.winWhy = why;
      this.emit({ e: 'win', seat, why });
    };
    if (!left.length) return end(-2, 'draw');
    if (left.length === 1) return end(left[0]!, 'last');
    for (const i of left.sort((a, b) => Number(b === s.turn) - Number(a === s.turn) || a - b)) {
      const g = goalsHome(s, i);
      if (g.own && g.goal) return end(i, 'flags');
    }
  }
}

/** Builds the opening position from the settings and every player's setup. */
export function createGame(cfg: GameConfig, setups: readonly Setup[]): { state: State; events: Ev[] } {
  const { hands, powers, gadgets } = deal(cfg);
  const s: State = {
    cfg,
    seats: cfg.seats.map((x, i) => ({ name: x.name, faction: x.faction, bot: x.bot, goal: setups[i]!.goal, out: false, frozenTurns: 0 })),
    heroes: [], items: [], fields: [], powerPile: powers, gadgetPile: gadgets,
    turn: -1, round: 1, active: -1, rolls: 0, nextUid: 1, winner: -1, winWhy: '',
    awards: { firstKill: -1, firstDeath: -1, topDamage: 0, topHero: -1, topCard: '', tricks: {} },
  };
  const run = new Run(s);
  cfg.seats.forEach((x, seat) => {
    const f = FACTIONS[x.faction]!;
    const setup = setups[seat]!;
    const bad = setupProblem(cfg, seat, setup);
    if (bad) throw new Error(`${x.name}: ${bad}`);
    const home = BASES[x.faction]!;
    const inR = rowOf(home) < ROWS / 2 ? 1 : -1;
    const inC = colOf(home) < COLS / 2 ? 1 : -1;
    // The flag holder starts on the base, the other two on the sides facing the middle.
    const beside = [sq(rowOf(home) + inR, colOf(home)), sq(rowOf(home), colOf(home) + inC)];
    for (let i = 0; i < 3; i++) run.makeHero(seat, i, i === setup.bearer ? home : beside.shift()!, f.hp);
  });
  cfg.seats.forEach((_, seat) => {
    const mine = s.heroes.filter((h) => h.seat === seat);
    hands[seat]!.cards.forEach((id, n) => {
      const h = mine[setups[seat]!.assign[n]!]!;
      if (cardOf(id).kind === 'power') run.learn(h, id);
      else {
        const g = run.makeGadget(id, h.sq);
        g.holder = h.id;
        g.sq = -1;
        const hp = cardOf(id).passive?.hp ?? 0;
        h.maxHp += hp; h.hp += hp;
      }
    });
    const bearer = mine[setups[seat]!.bearer]!;
    s.items.push({
      uid: s.nextUid++, card: '', revealed: true, uses: -1, spent: false, kind: 'flag', team: hands[seat]!.flag, holder: bearer.id, sq: -1,
    });
  });
  // Cards that draw more cards, after everyone has been dealt.
  for (const h of s.heroes.slice()) {
    let extra = mods(s, h).extraPowers;
    while (extra-- > 0) run.learn(h, run.draw('power'));
  }
  for (const at of [sq(5, 3), sq(6, 6)]) run.makeGadget(run.draw('gadget'), at);
  if (cfg.crates) run.dropCrate();
  run.ev = [];
  run.nextTurn();
  return { state: s, events: run.ev };
}

/** Plays one action. Throws an Error with a readable message if it is not allowed. */
export function apply(before: State, act: Action): { state: State; events: Ev[] } {
  const s = structuredClone(before);
  const run = new Run(s);
  if (act.a === 'bot') {
    const seat = s.seats[act.s];
    if (!seat || isCrasher(s, act.s)) throw new Error('No such player.');
    seat.bot = act.on;
    run.emit({ e: 'bot', seat: act.s, on: act.on });
    return { state: s, events: run.ev };
  }
  if (s.winner !== -1) throw new Error('The game is over.');
  if (act.a === 'end') {
    for (const h of living(s, s.turn)) h.done = true;
    run.nextTurn();
    return { state: s, events: run.ev };
  }

  const h = run.hero(act.h);
  if (h.seat !== s.turn) throw new Error('It is not that team’s turn.');
  if (h.stunBy >= 0) throw new Error(`${h.name} is stunned.`);
  if (!canAct(s, h)) throw new Error(`${h.name} has finished for this turn.`);
  const item = 'i' in act ? s.items.find((i) => i.uid === act.i) : undefined;
  if (act.a !== 'drop' && s.active !== h.id) {
    // One hero finishes before the next one starts.
    if (s.active >= 0) s.heroes[s.active]!.done = true;
    s.active = h.id;
  }

  switch (act.a) {
    case 'move': {
      if (!act.path.length || act.path.length > stepsLeft(s, h)) throw new Error('That is too far.');
      const m = mods(s, h);
      const walked: Sq[] = [];
      let at = h.sq;
      let stop = false;
      for (const to of act.path) {
        if (stop) break;
        if (!inside(rowOf(to), colOf(to)) || !canStep(s, h, m, at, to)) throw new Error('Something is in the way.');
        walked.push(to);
        at = to;
        stop = !!(fieldAt(s, to, 'trap') || fieldAt(s, to, 'crate'));
      }
      if (!isOpen(s, at) && at !== h.sq) throw new Error('That square is taken.');
      h.sq = at;
      h.steps += walked.length;
      run.emit({ e: 'move', h: h.id, path: walked, hop: m.jumpOver, ghost: m.walkThroughWalls });
      run.land(h);
      break;
    }
    case 'strike': {
      const src = sources(s, h).find((x) => x.uid === act.c);
      if (!src) throw new Error(`${h.name} does not have that card.`);
      if (!affordable(h, src)) throw new Error(src.own?.uses === 0 ? 'That card is used up.' : src.strike.cost === 'move' ? `${h.name} has already moved.` : `${h.name} has no strike left.`);
      if (!aimAt(s, h, src).includes(act.t)) throw new Error('That is not a target.');
      run.strike(h, src, act.t);
      break;
    }
    case 'pick': {
      if (!item || !canPick(s, h).includes(item)) throw new Error('There is nothing there to pick up, or no free hand.');
      if (!mods(s, h).freePickup) { h.strikesLeft--; if (h.steps > 0) h.moveOver = true; }
      run.hand(item, h, 'pick');
      break;
    }
    case 'drop': {
      if (!item || item.holder !== h.id) throw new Error(`${h.name} is not carrying that.`);
      run.strip(item);
      run.lay(item, h.sq, 'drop', h.id);
      run.checkLoss(h, -1);
      break;
    }
    case 'give':
    case 'take': {
      const mate = act.a === 'give' ? s.heroes[act.to] : item && item.holder >= 0 ? s.heroes[item.holder] : undefined;
      const [from, to] = act.a === 'give' ? [h, mate] : [mate, h];
      if (!item || !mate || !from || !to || item.holder !== from.id || !neighbors(s, h).includes(mate)) throw new Error('That needs a teammate next to you.');
      if (h.strikesLeft < 1) throw new Error(`${h.name} has no strike left.`);
      if (!canCarry(s, to)) throw new Error(`${to.name} has no free hand.`);
      h.strikesLeft--;
      if (h.steps > 0) h.moveOver = true;
      run.strip(item);
      run.hand(item, to, 'give', from.id);
      run.checkLoss(from, -1);
      break;
    }
    case 'leap': {
      if (!isEdge(h.sq)) throw new Error('Only a hero at the edge can leap.');
      run.spill(h);
      run.emit({ e: 'leap', h: h.id, from: h.sq });
      h.state = 'leapt';
      h.hp = 0;
      break;
    }
  }
  run.settle();
  // If the acting team was wiped out by its own strike, play passes on.
  if (s.winner === -1 && !living(s, s.turn).length) run.nextTurn();
  return { state: s, events: run.ev };
}
