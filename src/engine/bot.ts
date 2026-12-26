/**
 * The computer player. It looks one hero ahead: where to stand, what to do
 * there. It uses no randomness, so every device picks the same action.
 * It never looks at another team's secret goal or face-down cards.
 */
import type { Strike } from '../deck/schema';
import { ARENAS, area, ring, step, steps } from './board';
import { FACTIONS } from './factions';
import { deal } from './game';
import { pickInt } from './rng';
import {
  aimAt, affordable, baseOf, canAct, canCarry, canPick, cardOf, fieldAt, heldBy, heroAt, isCrasher, itemsAt, living, mods, neighbors,
  reachable, sources, stepsLeft, type Source,
} from './rules';
import { COLS, ROWS, type Action, type GameConfig, type Hero, type Setup, type Sq, type State } from './types';

/** Deals the cards out so every hero gets something to hit with. */
export function botSetup(cfg: GameConfig, seat: number): Setup {
  const me = cfg.seats[seat]!;
  const f = FACTIONS[me.faction]!;
  const { cards } = deal(cfg).hands[seat]!;
  const assign: number[] = Array(cards.length).fill(-1);
  const room = { power: [f.powers, f.powers, f.powers], gadget: [f.gadgets, f.gadgets, f.gadgets] };
  const hits = [0, 0, 0];
  const isHit = (id: string) => (cardOf(id).strike?.damage[1] ? 1 : 0);
  const order = cards.map((_, i) => i).sort((a, b) => isHit(cards[b]!) - isHit(cards[a]!) || a - b);
  for (const n of order) {
    const { kind } = cardOf(cards[n]!);
    const who = [0, 1, 2].filter((i) => room[kind][i]! > 0).sort((a, b) => hits[a]! - hits[b]! || room[kind][b]! - room[kind][a]! || a - b)[0]!;
    assign[n] = who;
    room[kind][who]!--;
    hits[who]! += isHit(cards[n]!);
  }
  const others = cfg.seats.filter((x) => x.faction !== me.faction);
  return {
    assign,
    goal: others[pickInt(cfg.seed ^ 0xb07, seat, others.length)]!.faction,
    bearer: pickInt(cfg.seed ^ 0xb08, seat, 3),
  };
}

/** Walking distance to a square around the permanent walls. */
function distances(s: State, to: Sq): number[] {
  const d: number[] = Array(ROWS * COLS).fill(99);
  if (to < 0) return d;
  const walls = ARENAS[s.cfg.arena]!.pillars;
  d[to] = 0;
  const queue = [to];
  while (queue.length) {
    const at = queue.shift()!;
    for (let k = 0; k < 4; k++) {
      const n = step(at, k);
      if (n >= 0 && !walls.has(n) && d[n] === 99) { d[n] = d[at]! + 1; queue.push(n); }
    }
  }
  return d;
}

interface Errand { map: number[]; pull: number }

/** What each hero on the team should be walking toward. */
function errands(s: State, seat: number): Map<number, Errand[]> {
  const team = living(s, seat);
  const jobs = new Map<number, Errand[]>(team.map((h) => [h.id, []]));
  const foes = living(s).filter((h) => h.seat !== seat);
  const hunt = (h: Hero, pull: number) => {
    const near = foes.slice().sort((a, b) => steps(a.sq, h.sq) - steps(b.sq, h.sq) || a.id - b.id)[0];
    if (near) jobs.get(h.id)!.push({ map: distances(s, near.sq), pull });
  };
  if (isCrasher(s, seat)) {
    for (const h of team) hunt(h, 3);
    return jobs;
  }
  const me = s.seats[seat]!;
  const home = baseOf(s, seat);
  const homeMap = distances(s, home);
  const free = new Set(team);
  const wanted: Sq[] = [];
  for (const team_ of [me.faction, me.goal]) {
    const flag = s.items.find((i) => i.kind === 'flag' && i.team === team_);
    if (!flag) continue;
    const holder = flag.holder >= 0 ? s.heroes[flag.holder]! : null;
    if (holder && holder.seat === seat) {
      jobs.get(holder.id)!.push({ map: homeMap, pull: 6 });
      free.delete(holder);
    } else if (!holder && flag.sq === home) continue;
    else wanted.push(holder ? holder.sq : flag.sq);
  }
  // Nobody left to fetch the missing flag: the guard has to go.
  if (wanted.length && !free.size) {
    for (const h of team) {
      if (h.sq !== home) continue;
      jobs.set(h.id, []);
      free.add(h);
    }
  }
  for (const at of wanted) {
    const map = distances(s, at);
    const who = [...free].sort((a, b) => map[a.sq]! - map[b.sq]! || a.id - b.id)[0];
    if (!who) break;
    jobs.get(who.id)!.push({ map, pull: 5 });
    if (free.size > 1) free.delete(who);
  }
  for (const h of free) {
    if (jobs.get(h.id)!.length) continue;
    const loot = s.items.filter((i) => i.holder < 0 && i.kind === 'gadget').sort((a, b) => steps(a.sq, h.sq) - steps(b.sq, h.sq))[0];
    if (loot && canCarry(s, h) && steps(loot.sq, h.sq) <= 5) jobs.get(h.id)!.push({ map: distances(s, loot.sq), pull: 3 });
    else hunt(h, 2.5);
  }
  return jobs;
}

function standValue(s: State, h: Hero, at: Sq, jobs: Errand[]): number {
  let v = 0;
  for (const j of jobs) v -= j.map[at]! * j.pull;
  // Long games make bots restless, which breaks up traffic jams. Same on every device.
  if (s.round > 15) v += (pickInt(s.cfg.seed + s.round * 131 + h.id, at, 100) / 100) * Math.min(12, (s.round - 15) * 0.8);
  if (fieldAt(s, at, 'crate')) v += 5;
  const trap = fieldAt(s, at, 'trap');
  if (trap) v -= 14;
  if (!isCrasher(s, h.seat)) {
    const flagged = heldBy(s, h.id).some((i) => i.kind === 'flag');
    if (at === baseOf(s, h.seat) && !flagged) v -= 9;
    // Hurt heroes and flag carriers keep their distance.
    if (h.hp <= 2 || flagged) for (const f of living(s)) if (f.seat !== h.seat && steps(f.sq, at) === 1) v -= 3;
  }
  return v;
}

/** Expected worth of hitting one hero. */
function hitValue(s: State, h: Hero, v: Hero, st: Strike, center: Sq): number {
  const vm = mods(s, v);
  const hm = mods(s, h);
  // Only judge what the attacker can see.
  if (vm.immune.includes(st.type) || vm.absorb.includes(st.type)) return v.seat === h.seat ? 0 : -1;
  const touch = st.aim === 'touch' || st.dash;
  const need = Math.min(6, st.toHit - hm.toHit + vm.dodge + (st.aim === 'touch' ? 0 : vm.rangedDodge));
  const chance = need <= 1 ? 1 : (7 - need) / 6;
  let dmg = 0;
  if (st.damage[1]) dmg = Math.max(0, ((st.damage[0] + st.damage[1]) / 2 + hm.damage + (touch ? hm.touchDamage : 0) + h.rage) * hm.damageTimes + v.weak - vm.armor[st.type]);
  if (st.turncoat) dmg += FACTIONS[s.seats[v.seat]!.faction]!.fist + vm.touchDamage;
  let worth = Math.min(dmg, v.hp) * 10;
  if (dmg >= v.hp) worth += 22;
  if ((st.stun || st.type === 'stun') && v.stunBy < 0 && !vm.immune.includes('stun')) worth += 14;
  if (st.bleed && !v.bleed) worth += st.bleed * 6;
  if (st.weaken) worth += 5;
  const loot = heldBy(s, v.id);
  const me = s.seats[h.seat]!;
  const prized = loot.some((i) => i.kind === 'flag' && (i.team === me.faction || i.team === me.goal));
  if (st.steal) worth += loot.some((i) => i.kind === 'flag') ? (prized ? 45 : 6) : 12;
  if (st.push || st.wander || st.toss) worth += 2;
  if (st.pull && steps(h.sq, v.sq) > 1) worth += 6;
  if (st.stun && st.damage[1] === 0) worth += 1;
  if (prized) worth *= 1.5;
  if (v.seat === h.seat) worth *= -1.2;
  if (touch && vm.thorns && v.seat !== h.seat) worth -= h.hp <= vm.thorns ? 40 : 7;
  void center;
  return worth * chance;
}

function strikeValue(s: State, h: Hero, src: Source, at: Sq): number {
  const st = src.strike;
  const save = src.own && src.own.uses > 0 ? 6 : 0;
  if (st.aim === 'ally') {
    const v = heroAt(s, at)!;
    if (st.heal) return Math.min(st.heal, v.maxHp - v.hp) * 7 - save;
    if (st.refresh) return v.strikesLeft < 1 && !v.moveOver ? 9 : v.done ? 12 : 4;
    return 0;
  }
  const foes = living(s).filter((v) => v.seat !== h.seat);
  if (st.aim === 'open-square') {
    const near = Math.min(...foes.map((v) => steps(v.sq, at)));
    if (st.trap) return near <= 2 ? 6 - near : 0;
    if (st.wall) return near === 1 && ring(at, h.sq) > 1 ? 3 : 0;
    return 0;
  }
  if (st.area > 1) {
    const c = st.aim === 'around-me' ? h.sq : at;
    let sum = 0;
    for (const q of area(c, st.area)) {
      const v = heroAt(s, q);
      if (v && !(st.aim === 'around-me' && v.id === h.id)) sum += hitValue(s, h, v, st, c);
    }
    return sum - save;
  }
  const v = heroAt(s, at)!;
  if (st.swap) return 0;
  let worth = hitValue(s, h, v, st, h.sq);
  if (st.chain) worth *= 1.3;
  return worth - save;
}

function bestStrike(s: State, h: Hero): { worth: number; act: Action } | null {
  let best: { worth: number; act: Action } | null = null;
  for (const src of sources(s, h)) {
    if (!affordable(h, src) || src.strike.cost === 'move') continue;
    for (const t of aimAt(s, h, src)) {
      const worth = strikeValue(s, h, src, t);
      if (worth > 0.5 && (!best || worth > best.worth + 0.001)) best = { worth, act: { a: 'strike', h: h.id, c: src.uid, t } };
    }
  }
  return best;
}
/** Worth of using the strike to pick something up or hand it over. */
function chore(s: State, h: Hero): { worth: number; act: Action } | null {
  if (isCrasher(s, h.seat)) return null;
  const me = s.seats[h.seat]!;
  const home = baseOf(s, h.seat);
  const mine = (team: number) => team === me.faction || team === me.goal;
  const here = canPick(s, h);
  const prize = h.sq !== home && here.find((i) => i.kind === 'flag' && mine(i.team));
  if (prize) return { worth: 60, act: { a: 'pick', h: h.id, i: prize.uid } };
  // Keep a hand free while guarding the base or heading for a flag.
  const guarding = h.sq === home || heldBy(s, h.id).some((i) => i.kind === 'flag');
  const tool = !guarding && here.find((i) => i.kind === 'gadget');
  if (tool) return { worth: 13, act: { a: 'pick', h: h.id, i: tool.uid } };
  if (h.strikesLeft > 0 && h.sq !== home) {
    const flag = heldBy(s, h.id).find((i) => i.kind === 'flag' && mine(i.team));
    const keeper = heroAt(s, home);
    if (flag && keeper && neighbors(s, h).includes(keeper) && canCarry(s, keeper)) {
      return { worth: 70, act: { a: 'give', h: h.id, i: flag.uid, to: keeper.id } };
    }
  }
  return null;
}

interface Plan { worth: number; act: Action | null }

function plan(s: State, h: Hero, jobs: Errand[]): Plan {
  const me = s.seats[h.seat]!;
  const home = baseOf(s, h.seat);
  // Free up a hand for a flag: on the base for a teammate, or on top of a flag we want.
  const held = heldBy(s, h.id);
  const wantsRoom = !isCrasher(s, h.seat) && !canCarry(s, h) && h.strikesLeft > 0 && (
    (h.sq === home && held.some((i) => i.kind === 'flag'))
    || (h.sq !== home && itemsAt(s, h.sq).some((i) => i.kind === 'flag' && (i.team === me.faction || i.team === me.goal))));
  if (wantsRoom) {
    const junk = held.filter((i) => i.kind === 'gadget' && h.hp > (cardOf(i.card).passive?.hp ?? 0))
      .sort((a, b) => (cardOf(a.card).passive?.hp ?? 0) - (cardOf(b.card).passive?.hp ?? 0))[0];
    const other = held.find((i) => i.kind === 'flag' && i.team !== me.faction && i.team !== me.goal);
    const dropped = other ?? junk;
    if (dropped) return { worth: 80, act: { a: 'drop', h: h.id, i: dropped.uid } };
  }

  // The last guard leaves the flag on the base and goes to get the other one.
  if (h.sq === home && living(s, h.seat).length === 1 && jobs.some((j) => j.map[home] !== 0)) {
    const flag = held.find((i) => i.kind === 'flag' && (i.team === me.faction || i.team === me.goal));
    if (flag) return { worth: 50, act: { a: 'drop', h: h.id, i: flag.uid } };
  }

  const here = standValue(s, h, h.sq, jobs);
  const top = (at: State, who: Hero) => {
    const a = bestStrike(at, who);
    const b = chore(at, who);
    return a && (!b || a.worth >= b.worth) ? a : b;
  };
  const now = top(s, h);
  let bestStand: Plan = { worth: here, act: null };
  let combo: Plan = { worth: -Infinity, act: null };

  const trial = structuredClone(s);
  const ghost = trial.heroes[h.id]!;
  for (const [q, path] of reachable(s, h)) {
    const act: Action = { a: 'move', h: h.id, path };
    const stand = standValue(s, h, q, jobs) - path.length * 0.01;
    if (stand > bestStand.worth + 0.001) bestStand = { worth: stand, act };
    if (h.strikesLeft > 0) {
      ghost.sq = q;
      const then = fieldAt(s, q, 'crate') ? null : top(trial, ghost);
      if (then && stand + then.worth > combo.worth) combo = { worth: stand + then.worth, act };
    }
  }
  for (const src of sources(s, h)) {
    if (src.strike.cost !== 'move' || !src.strike.teleport || !affordable(h, src)) continue;
    for (const t of aimAt(s, h, src)) {
      const stand = standValue(s, h, t, jobs) - 0.5;
      const act: Action = { a: 'strike', h: h.id, c: src.uid, t };
      if (stand > bestStand.worth) bestStand = { worth: stand, act };
      if (h.strikesLeft > 0) {
        ghost.sq = t;
        const then = top(trial, ghost);
        if (then && stand + then.worth > combo.worth) combo = { worth: stand + then.worth, act };
      }
    }
  }
  const strikeFirst = now ? now.worth + (stepsLeft(s, h) > 0 && h.steps === 0 ? bestStand.worth : here) : -Infinity;
  if (now && strikeFirst >= combo.worth - 0.001) return { worth: strikeFirst - here, act: now.act };
  if (combo.act && combo.worth > bestStand.worth) return { worth: combo.worth - here, act: combo.act };
  return { worth: bestStand.worth - here, act: bestStand.act };
}

/** The next thing the computer does for the team whose turn it is. */
export function botAction(s: State): Action {
  const jobs = errands(s, s.turn);
  const ready = living(s, s.turn).filter((h) => canAct(s, h));
  const current = ready.find((h) => h.id === s.active);
  if (current) {
    const p = plan(s, current, jobs.get(current.id)!);
    if (p.act && p.worth > 0.05) return p.act;
  }
  let best: Plan = { worth: 0.05, act: null };
  for (const h of ready) {
    if (h === current) continue;
    const p = plan(s, h, jobs.get(h.id)!);
    if (p.act && p.worth > best.worth) best = p;
  }
  return best.act ?? { a: 'end' };
}


