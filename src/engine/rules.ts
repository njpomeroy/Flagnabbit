/**
 * Questions about a game: who is where, what a hero can do, where it can go.
 * Nothing in this file changes the state.
 */
import type { Card, DamageType, Passive, Strike } from '../deck/schema';
import { ARENAS, BASES, area, colOf, isEdge, ring, rowOf, sq, step, steps, inside } from './board';
import { CRASHERS, FACTIONS } from './factions';
import { COLS, ROWS, type Hero, type Item, type OwnedCard, type Sq, type State } from './types';

let book: ReadonlyMap<string, Card> = new Map();
/** Loads the deck. Call once before any game is created. */
export function setBook(cards: readonly Card[]) { book = new Map(cards.map((c) => [c.id, c])); }
export const getBook = () => book;
export function cardOf(id: string): Card {
  const c = book.get(id);
  if (!c) throw new Error(`The deck has no card "${id}"`);
  return c;
}

export const living = (s: State, seat?: number) => s.heroes.filter((h) => h.state === 'in' && (seat === undefined || h.seat === seat));
export const heroAt = (s: State, at: Sq) => s.heroes.find((h) => h.state === 'in' && h.sq === at);
export const itemsAt = (s: State, at: Sq) => s.items.filter((i) => i.holder < 0 && i.sq === at);
export const heldBy = (s: State, h: number) => s.items.filter((i) => i.holder === h);
export const fieldAt = (s: State, at: Sq, kind: 'wall' | 'fog' | 'trap' | 'crate') => s.fields.find((f) => f.sq === at && f.kind === kind);
export const isWall = (s: State, at: Sq) => ARENAS[s.cfg.arena]!.pillars.has(at) || !!fieldAt(s, at, 'wall');
export const isOpen = (s: State, at: Sq) => !isWall(s, at) && !heroAt(s, at);
const blocks = (s: State, at: Sq) => at >= 0 && !isOpen(s, at);
export const factionOf = (s: State, h: Hero) => FACTIONS[s.seats[h.seat]!.faction]!;
export const baseOf = (s: State, seat: number): Sq => BASES[s.seats[seat]!.faction] ?? -1;
export const isCrasher = (s: State, seat: number) => s.seats[seat]!.faction === CRASHERS;

export type Mods = Omit<Passive, 'armor'> & { armor: Record<DamageType, number> };

/** Everything the hero's always-on cards add up to. */
export function mods(s: State, h: Hero): Mods {
  const m: Mods = {
    move: 0, hp: 0, toHit: 0, damage: 0, touchDamage: 0, damageTimes: 1, strikes: 0, dodge: 0, rangedDodge: 0,
    reach: 0, regen: 0, thorns: 0, allyArmor: 0, flagMove: 0, flagDodge: 0, extraPowers: 0,
    diagonal: false, walkThroughWalls: false, jumpOver: false, anchored: false, freePickup: false,
    armor: { hard: 0, sharp: 0, energy: 0, mental: 0, stun: 0 }, immune: [], absorb: [], reflect: [],
  };
  for (const o of owned(s, h)) {
    const p = cardOf(o.card).passive;
    if (!p) continue;
    for (const [k, v] of Object.entries(p)) {
      if (k === 'armor') for (const [t, n] of Object.entries(v as Record<DamageType, number>)) m.armor[t as DamageType] += n;
      else if (k === 'immune' || k === 'absorb' || k === 'reflect') m[k] = m[k].concat(v as DamageType[]);
      else if (k === 'damageTimes') m.damageTimes *= Math.max(1, v as number);
      else if (typeof v === 'number') (m as unknown as Record<string, number>)[k]! += v;
      else if (v === true) (m as unknown as Record<string, boolean>)[k] = true;
    }
  }
  return m;
}
/** Every card working for the hero: built-in powers, then gadgets it holds. */
export const owned = (s: State, h: Hero): OwnedCard[] => [...h.powers, ...heldBy(s, h.id).filter((i) => i.kind === 'gadget')];
export const carriesFlag = (s: State, h: Hero) => s.items.some((i) => i.holder === h.id && i.kind === 'flag');
export const canCarry = (s: State, h: Hero) => heldBy(s, h.id).length < factionOf(s, h).carry;

/** Squares the hero may move this turn, before counting steps already taken. */
export function moveBudget(s: State, h: Hero): number {
  const f = factionOf(s, h);
  const m = mods(s, h);
  const load = s.seats[h.seat]!.faction === 3 ? heldBy(s, h.id).filter((i) => i.kind === 'gadget').length : 0;
  return Math.max(1, f.move - load + m.move + (carriesFlag(s, h) ? m.flagMove : 0));
}
export const stepsLeft = (s: State, h: Hero) => (h.moveOver ? 0 : Math.max(0, moveBudget(s, h) - h.steps));

/** Two walls or heroes that touch at a corner leave no gap between them. */
export function squeezed(s: State, from: Sq, to: Sq): boolean {
  if (rowOf(from) === rowOf(to) || colOf(from) === colOf(to)) return false;
  return blocks(s, sq(rowOf(from), colOf(to))) && blocks(s, sq(rowOf(to), colOf(from)));
}
export function canStep(s: State, h: Hero, m: Mods, from: Sq, to: Sq): boolean {
  if (to < 0 || ring(from, to) !== 1) return false;
  if (steps(from, to) === 2 && !m.diagonal) return false;
  if (m.walkThroughWalls || m.jumpOver) return true;
  const there = heroAt(s, to);
  return !isWall(s, to) && (!there || there.id === h.id) && !squeezed(s, from, to);
}

/** Every square the hero can walk to right now, with the shortest path to it. */
export function reachable(s: State, h: Hero): Map<Sq, Sq[]> {
  const out = new Map<Sq, Sq[]>();
  const left = stepsLeft(s, h);
  if (!canAct(s, h) || left < 1) return out;
  const m = mods(s, h);
  const seen = new Map<Sq, Sq[]>([[h.sq, []]]);
  let edge: Sq[] = [h.sq];
  for (let n = 0; n < left; n++) {
    const next: Sq[] = [];
    for (const from of edge) {
      for (let d = 0; d < (m.diagonal ? 8 : 4); d++) {
        const to = step(from, d);
        if (to < 0 || seen.has(to) || !canStep(s, h, m, from, to)) continue;
        const path = [...seen.get(from)!, to];
        seen.set(to, path);
        if (isOpen(s, to)) out.set(to, path);
        // Traps and crates stop a walk, so no path goes past one.
        if (!fieldAt(s, to, 'trap') && !fieldAt(s, to, 'crate')) next.push(to);
      }
    }
    edge = next;
  }
  return out;
}

/** True when it is this hero's turn and it can still do things. */
export const canAct = (s: State, h: Hero) =>
  s.winner === -1 && h.state === 'in' && s.turn === h.seat && !h.done && h.stunBy < 0;

export interface Source {
  uid: number;
  card: Card | null;
  own: OwnedCard | null;
  strike: Strike;
}
/** The basic strike has uid -1. */
export function basicStrike(s: State, h: Hero): Source {
  const f = factionOf(s, h);
  return {
    uid: -1, card: null, own: null,
    strike: {
      cost: 'strike', aim: 'touch', range: 1 + mods(s, h).reach, area: 1, type: 'hard', toHit: 4, damage: [f.fist, f.fist],
      push: 0, pull: false, stun: false, bleed: 0, weaken: 0, steal: false, swap: false, turncoat: false, chain: 0,
      toss: false, dash: false, recoil: 0, wander: false, throughWalls: false, heal: 0, refresh: false, wall: 0, fog: 0,
      trap: 0, lasts: 0, teleport: false, goHome: false,
    },
  };
}
/** Basic strike first, then every card the hero can use on its turn. */
export function sources(s: State, h: Hero): Source[] {
  const out = [basicStrike(s, h)];
  for (const own of owned(s, h)) {
    const card = cardOf(own.card);
    if (card.strike) out.push({ uid: own.uid, card, own, strike: card.strike });
  }
  return out;
}
export const affordable = (h: Hero, src: Source) =>
  src.own?.uses !== 0 && (src.strike.cost === 'move' ? !h.moveOver && h.steps === 0 : h.strikesLeft > 0);

/** Heroes a line can hit, nearest first in each direction. */
function lineTargets(s: State, h: Hero, m: Mods, range: number, through: boolean, touch: boolean): Hero[] {
  const out: Hero[] = [];
  const foggy = (at: Sq) => !touch && !!fieldAt(s, at, 'fog');
  if (!through && range > 1 && foggy(h.sq)) range = 1;
  for (let d = 0; d < (m.diagonal ? 8 : 4); d++) {
    let at = h.sq;
    for (let n = 1; n <= range; n++) {
      const to = step(at, d);
      if (to < 0) break;
      if (!through && (isWall(s, to) || squeezed(s, at, to) || (n > 1 && foggy(to)))) break;
      const v = heroAt(s, to);
      if (v && v.seat !== h.seat) out.push(v);
      if (v && !through) break;
      at = to;
    }
  }
  return out;
}

/** Squares the player may click for this strike. Empty when it cannot be used now. */
export function targets(s: State, h: Hero, src: Source): Sq[] {
  if (!canAct(s, h) || !affordable(h, src)) return [];
  return aimAt(s, h, src);
}
/** Same as targets, but ignores whether the hero has a strike left. */
export function aimAt(s: State, h: Hero, src: Source): Sq[] {
  const st = src.strike;
  const m = mods(s, h);
  const all = Array.from({ length: ROWS * COLS }, (_, i) => i);
  switch (st.aim) {
    case 'touch':
    case 'line': {
      let list = lineTargets(s, h, m, st.range, st.throughWalls, st.aim === 'touch');
      if (st.steal) list = list.filter((v) => heldBy(s, v.id).length > 0);
      return list.map((v) => v.sq);
    }
    case 'anyone':
      return living(s).filter((v) => v.seat !== h.seat && ring(v.sq, h.sq) <= st.range).map((v) => v.sq);
    case 'around-me':
      return area(h.sq, st.area).some((q) => q !== h.sq && heroAt(s, q)) ? [h.sq] : [];
    case 'throw':
      return all.filter((q) => steps(q, h.sq) <= st.range && !isWall(s, q)
        && area(q, st.area).some((a) => { const v = heroAt(s, a); return v && v.seat !== h.seat; }));
    case 'ally':
      return living(s, h.seat).filter((v) => {
        if (ring(v.sq, h.sq) > st.range) return false;
        if (st.heal && v.hp < v.maxHp) return true;
        if (st.refresh && v.id !== h.id && v.stunBy < 0 && (v.done || v.steps > 0 || v.moveOver || v.strikesLeft < 1)) return true;
        if (st.goHome && v.sq !== baseOf(s, h.seat) && baseOf(s, h.seat) >= 0) return true;
        return st.swap && v.id !== h.id;
      }).map((v) => v.sq);
    case 'open-square':
      return all.filter((q) => q !== h.sq && ring(q, h.sq) <= st.range && isOpen(s, q)
        && !(st.trap && (fieldAt(s, q, 'trap') || fieldAt(s, q, 'crate'))));
  }
}

/** Squares a strike would touch if aimed here. Used for the target preview. */
export function footprint(s: State, h: Hero, st: Strike, at: Sq): Sq[] {
  if (st.wall) return hedge(s, h.sq, at, st.wall);
  if (st.fog) return area(at, st.fog).filter((q) => !isWall(s, q));
  return st.area > 1 ? area(st.aim === 'around-me' ? h.sq : at, st.area) : [at];
}
/** A wall stands across the line from the maker to the chosen square. */
export function hedge(s: State, from: Sq, at: Sq, length: number): Sq[] {
  const down = Math.abs(rowOf(at) - rowOf(from)) >= Math.abs(colOf(at) - colOf(from));
  const [dr, dc] = down ? [0, 1] : [1, 0];
  const out: Sq[] = [];
  for (let k = 0, n = 0; n < length; k++, n++) {
    // 0, +1, -1, +2, -2 ...
    const off = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
    const r = rowOf(at) + dr! * off;
    const c = colOf(at) + dc! * off;
    if (inside(r, c) && isOpen(s, sq(r, c)) && !fieldAt(s, sq(r, c), 'crate')) out.push(sq(r, c));
  }
  return out;
}

/** Lowest roll that hits this target. 1 or less means it cannot miss. */
export function rollNeeded(s: State, h: Hero, v: Hero, st: Strike): number {
  const vm = mods(s, v);
  const touch = st.aim === 'touch';
  const need = st.toHit - mods(s, h).toHit + vm.dodge + (touch ? 0 : vm.rangedDodge) + (carriesFlag(s, v) ? vm.flagDodge : 0);
  return Math.min(6, need);
}

export const canLeap = (s: State, h: Hero) => canAct(s, h) && isEdge(h.sq);
export const canPick = (s: State, h: Hero): Item[] =>
  canAct(s, h) && canCarry(s, h) && (h.strikesLeft > 0 || mods(s, h).freePickup) ? itemsAt(s, h.sq) : [];
/** Teammates next to the hero, for passing things. */
export const neighbors = (s: State, h: Hero) => living(s, h.seat).filter((v) => v.id !== h.id && steps(v.sq, h.sq) === 1);
export const hasMovesLeft = (s: State, h: Hero) =>
  canAct(s, h) && (stepsLeft(s, h) > 0 || h.strikesLeft > 0);
export const goalsHome = (s: State, seat: number) => {
  const { faction, goal } = s.seats[seat]!;
  const home = baseOf(s, seat);
  const squatter = heroAt(s, home);
  if (home < 0 || (squatter && squatter.seat !== seat)) return { own: false, goal: false };
  const isHome = (team: number) => {
    const f = s.items.find((i) => i.kind === 'flag' && i.team === team);
    if (!f) return false;
    return f.holder < 0 ? f.sq === home : squatter?.id === f.holder;
  };
  return { own: isHome(faction), goal: isHome(goal) };
};

