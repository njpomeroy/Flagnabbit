import { describe, expect, test } from 'vitest';
import { apply, createGame, deal, setupProblem } from '../src/engine/game';
import { ARENAS, BASES, sqName } from '../src/engine/board';
import { FACTIONS } from '../src/engine/factions';
import { cardOf, heldBy, moveBudget, reachable, sources, targets } from '../src/engine/rules';
import { botSetup } from '../src/engine/bot';
import { config, lab, move, parseSq, play, start, strike, uidOf } from './helpers';

describe('setup', () => {
  test('each team gets its own mix of nine cards', () => {
    const { hands } = deal(config());
    const mix = hands.map((h) => h.cards.map((c) => cardOf(c).kind[0]).join(''));
    expect(mix).toEqual(['ppppppggg', 'ppppppggg', 'pppgggggg', 'ppppppppp']);
    expect(new Set(hands.flatMap((h) => h.cards)).size).toBe(36);
    expect(hands.map((h) => h.flag).sort()).toEqual([0, 1, 2, 3]);
  });
  test('setups that break the rules are refused', () => {
    const cfg = config();
    const ok = botSetup(cfg, 0);
    expect(setupProblem(cfg, 0, ok)).toBeNull();
    expect(setupProblem(cfg, 0, { ...ok, goal: 0 })).toMatch(/another team/);
    expect(setupProblem(cfg, 0, { ...ok, assign: ok.assign.map(() => 0) })).toMatch(/2 powers and 1 gadget/);
  });
  test('teams start with their own hit points, near their base, and red goes first', () => {
    const cfg = config();
    const s = lab({});
    expect(s.turn).toBe(0);
    const real = start(cfg);
    for (const h of real.heroes) {
      const bonus = h.powers.concat(heldBy(real, h.id)).reduce((n, o) => n + (o.card ? cardOf(o.card).passive?.hp ?? 0 : 0), 0);
      expect(h.hp - bonus).toBe(FACTIONS[cfg.seats[h.seat]!.faction]!.hp);
    }
    expect(BASES.map(sqName)).toEqual(['B2', 'B9', 'K2', 'K9']);
  });
  test('every arena connects all four bases', () => {
    for (const a of ARENAS) {
      const seen = new Set([BASES[0]!]);
      const todo = [BASES[0]!];
      while (todo.length) {
        const q = todo.pop()!;
        for (const n of [q - 10, q + 10, q % 10 ? q - 1 : -1, q % 10 < 9 ? q + 1 : -1]) {
          if (n >= 0 && n < 120 && !a.pillars.has(n) && !seen.has(n)) { seen.add(n); todo.push(n); }
        }
      }
      expect(seen.size, a.name).toBe(120 - a.pillars.size);
      expect(a.pillars.size, a.name).toBe(10);
    }
  });
});

describe('moving', () => {
  test('two squares, no diagonals, walls block', () => {
    const s = lab({ 0: 'E5' }); // wall at D5, E8
    const names = [...reachable(s, s.heroes[0]!).keys()].map(sqName).sort();
    expect(names).toEqual(['D4', 'D6', 'E3', 'E4', 'E6', 'E7', 'F4', 'F5', 'F6', 'G5'].sort());
    expect(() => apply(s, move(0, 'D5'))).toThrow();
    expect(() => apply(s, move(0, 'E6', 'E7', 'F7'))).toThrow(/too far/);
  });
  test('yellow moves 3, minus one per gadget, flags not counted', () => {
    const s = lab({ 9: 'E5' }, { 9: ['lucky-penny'] });
    s.turn = 3;
    expect(moveBudget(s, s.heroes[9]!)).toBe(2);
    s.items = s.items.filter((i) => i.kind === 'flag');
    expect(moveBudget(s, s.heroes[9]!)).toBe(3);
    s.items[0]!.holder = 9;
    expect(moveBudget(s, s.heroes[9]!)).toBe(3);
  });
  test('two heroes touching at a corner leave no gap', () => {
    const s = lab({ 0: 'G4', 1: 'F4', 2: 'G5' }, { 0: ['corner-cutter'] });
    expect(() => apply(s, move(0, 'F5'))).toThrow();
    const open = lab({ 0: 'G4', 1: 'F4' }, { 0: ['corner-cutter'] });
    expect(apply(open, move(0, 'F5')).state.heroes[0]!.sq).toBe(parseSq('F5'));
  });
  test('strike then move is fine; move then strike ends the move', () => {
    let s = lab({ 0: 'E5', 3: 'E6' });
    s = play(s, strike(s, 0, 'E6'), [1]).state;
    s = apply(s, move(0, 'E4')).state;
    expect(s.heroes[0]!.sq).toBe(parseSq('E4'));
    let t = lab({ 0: 'E4', 3: 'E6' });
    t = apply(t, move(0, 'E5')).state;
    t = play(t, strike(t, 0, 'E6'), [1]).state;
    expect(() => apply(t, move(0, 'E4'))).toThrow(/too far/);
  });
  test('one hero finishes before the next one starts', () => {
    let s = lab({ 0: 'E5', 1: 'G5' });
    s = apply(s, move(0, 'E4')).state;
    s = apply(s, move(1, 'G4')).state;
    expect(() => apply(s, move(0, 'E3'))).toThrow(/finished/);
  });
  test('leaping off the edge is final, and the things stay behind', () => {
    const s = lab({ 0: 'A4', 1: 'E5' }, { 0: ['lucky-penny'] });
    s.items[0]!.holder = 0;
    const t = apply(s, { a: 'leap', h: 0 }).state;
    expect(t.heroes[0]!.state).toBe('leapt');
    expect(t.items.filter((i) => i.sq === parseSq('A4')).length).toBe(2);
    expect(() => apply(lab({ 0: 'E5' }), { a: 'leap', h: 0 })).toThrow(/edge/);
  });
});

describe('striking', () => {
  test('basic strike needs 4+; red does 2, others 1', () => {
    const s = lab({ 0: 'E5', 3: 'E6' });
    expect(play(s, strike(s, 0, 'E6'), [3]).state.heroes[3]!.hp).toBe(7);
    expect(play(s, strike(s, 0, 'E6'), [4]).state.heroes[3]!.hp).toBe(5);
    const g = lab({ 0: 'E5', 3: 'E6' }); g.turn = 1;
    expect(play(g, strike(g, 3, 'E5'), [4]).state.heroes[0]!.hp).toBe(5);
  });
  test('one strike a turn, next to you only, never your own team', () => {
    let s = lab({ 0: 'E5', 1: 'E4', 3: 'E6', 4: 'F6' });
    expect(targets(s, s.heroes[0]!, sources(s, s.heroes[0]!)[0]!).map(sqName)).toEqual(['E6']);
    s = play(s, strike(s, 0, 'E6'), [2]).state;
    expect(() => apply(s, strike(s, 0, 'E6'))).toThrow(/no strike/);
  });
  test('lines stop at the first hero or wall', () => {
    const s = lab({ 0: 'G2', 3: 'G5', 4: 'G7', 5: 'B5' }, { 0: ['laser-pointer'] });
    const src = sources(s, s.heroes[0]!)[1]!;
    expect(targets(s, s.heroes[0]!, src).map(sqName)).toEqual(['G5']);
    s.heroes[0]!.sq = parseSq('F5'); // walls at C5 and D5 hide B5
    s.heroes[3]!.sq = -99;
    expect(targets(s, s.heroes[0]!, src)).toEqual([]);
  });
  test('fog hides heroes from lines', () => {
    let s = lab({ 0: 'G2', 3: 'G5' }, { 0: ['laser-pointer'] });
    s.fields.push({ uid: 900, kind: 'fog', sq: parseSq('G4'), seat: 1, by: 3, ttl: 1, dmg: 0 });
    expect(targets(s, s.heroes[0]!, sources(s, s.heroes[0]!)[1]!)).toEqual([]);
  });
  test('add first, then multiply; bonuses stack', () => {
    const s = lab({ 0: 'E5', 3: 'E6' }, { 0: ['knuckle-sandwich', 'rubber-chicken'] });
    expect(play(s, strike(s, 0, 'E6'), [4]).state.heroes[3]!.hp).toBe(3);
  });
  test('armor, immunity and absorbing', () => {
    let s = lab({ 0: 'E5', 3: 'E6' }, { 3: ['calloused'] });
    expect(play(s, strike(s, 0, 'E6'), [4]).state.heroes[3]!.hp).toBe(6);
    s = lab({ 0: 'E5', 3: 'E6' }, { 0: ['withering-look'], 3: ['thick-skull'] });
    expect(apply(s, strike(s, 0, 'E6', 'withering-look')).state.heroes[3]!.stunBy).toBe(-1);
    s = lab({ 0: 'E5', 3: 'E6' }, { 0: ['hot-take'], 3: ['spicy-food-champion'] });
    s.heroes[3]!.hp = 4;
    expect(play(s, strike(s, 0, 'E6', 'hot-take'), [6]).state.heroes[3]!.hp).toBe(5);
  });
  test('a stun lasts until the attacker’s next turn', () => {
    let s = lab({ 0: 'E5', 3: 'E7', 4: 'A1' }, { 0: ['withering-look'] });
    s = play(s, strike(s, 0, 'E7', 'withering-look'), [4]).state;
    expect(s.heroes[3]!.stunBy).toBe(0);
    s.heroes.forEach((h) => { if (h.sq < 0) h.sq = 110 + (h.id % 10); });
    s = apply(s, { a: 'end' }).state;
    expect(s.turn).toBe(1);
    expect(() => apply(s, move(3, 'F7'))).toThrow(/stunned/);
    s = apply(apply(apply(s, { a: 'end' }).state, { a: 'end' }).state, { a: 'end' }).state;
    expect(s.turn).toBe(0);
    expect(s.heroes[3]!.stunBy).toBe(-1);
  });
  test('knockback: straight or diagonal, walls hurt, heroes do not, the edge holds', () => {
    const push = (from: string, at: string, other?: string) => {
      const spots: Record<number, string> = { 0: from, 3: at };
      if (other) spots[4] = other;
      const s = lab(spots, { 0: ['applause-break'] });
      return play(s, strike(s, 0, from, 'applause-break'), [6]).state.heroes[3]!;
    };
    expect(sqName(push('F6', 'F7').sq)).toBe('F8');
    expect(sqName(push('F6', 'G7').sq)).toBe('H8');
    expect(push('F6', 'F7').hp).toBe(6);
    const wall = push('E6', 'E7'); // wall at E8
    expect([sqName(wall.sq), wall.hp]).toEqual(['E7', 5]);
    const edge = push('A9', 'A10');
    expect([sqName(edge.sq), edge.hp]).toEqual(['A10', 5]);
    const mate = push('F6', 'F7', 'F8');
    expect([sqName(mate.sq), mate.hp]).toEqual(['F7', 6]);
  });
  test('death drops everything and frees the square', () => {
    const s = lab({ 0: 'E5', 3: 'E6', 4: 'A1' }, { 3: ['tinfoil-hat'] });
    s.items[1]!.holder = 3;
    s.heroes[3]!.hp = 2;
    const { state } = play(s, strike(s, 0, 'E6'), [5]);
    expect(state.heroes[3]!.state).toBe('dead');
    expect(state.items.filter((i) => i.sq === parseSq('E6')).length).toBe(2);
    expect(state.awards.firstDeath).toBe(3);
    expect(state.awards.firstKill).toBe(0);
    expect(apply(state, move(0, 'E6')).state.heroes[0]!.sq).toBe(parseSq('E6'));
  });
  test('losing borrowed hit points can be fatal', () => {
    const s = lab({ 0: 'E5', 1: 'A1' }, { 0: ['participation-trophy'] });
    s.heroes[0]!.hp = 2;
    const { state } = apply(s, { a: 'drop', h: 0, i: uidOf(s, 0, 'participation-trophy') });
    expect(state.heroes[0]!.state).toBe('dead');
  });
});

describe('secret cards', () => {
  test('nope cancels one strike, then is spent', () => {
    const s = lab({ 0: 'E5', 3: 'E6' }, { 3: ['nope'] });
    const { state, events } = play(s, strike(s, 0, 'E6'), [6]);
    expect(state.heroes[3]!.hp).toBe(7);
    expect(events.some((e) => e.e === 'reveal' && e.card === 'nope')).toBe(true);
    state.heroes[0]!.strikesLeft = 1; state.heroes[0]!.done = false;
    expect(play(state, strike(state, 0, 'E6'), [6]).state.heroes[3]!.hp).toBe(5);
  });
  test('possum, clapback, sore loser, grudge, main character', () => {
    let s = lab({ 0: 'E5', 3: 'E6' }, { 3: ['playing-possum'] });
    s.heroes[3]!.hp = 1;
    expect(play(s, strike(s, 0, 'E6'), [6]).state.heroes[3]!.hp).toBe(1);
    s = lab({ 0: 'E5', 3: 'E6' }, { 3: ['clapback'] });
    expect(play(s, strike(s, 0, 'E6'), [6, 6]).state.heroes[0]!.hp).toBe(5);
    s = lab({ 0: 'E5', 3: 'E6', 4: 'A1' }, { 3: ['sore-loser'] });
    s.heroes[3]!.hp = 1;
    expect(play(s, strike(s, 0, 'E6'), [6]).state.heroes[0]!.hp).toBe(3);
    s = lab({ 0: 'E5', 3: 'E6' }, { 3: ['holding-a-grudge'] });
    expect(play(s, strike(s, 0, 'E6'), [6]).state.heroes[3]!.rage).toBe(2);
    s = lab({ 0: 'E5', 3: 'E6' }, { 0: ['main-character'] });
    expect(play(s, strike(s, 0, 'E6'), [1]).state.heroes[3]!.hp).toBe(5);
  });
});

describe('special strikes', () => {
  const go = (card: string, place: Record<number, string>, at: string, dice?: number[], more: Record<number, string[]> = {}) => {
    const s = lab(place, { 0: [card], ...more });
    return play(s, strike(s, 0, at, card), dice);
  };
  const where = (r: ReturnType<typeof go>, h: number) => sqName(r.state.heroes[h]!.sq);
  test('pull, toss, dash, swap, teleport, recoil', () => {
    expect(where(go('static-cling', { 0: 'G2', 3: 'G6' }, 'G6', [6]), 3)).toBe('G3');
    expect(where(go('backyard-wrestler', { 0: 'G3', 3: 'G4' }, 'G4', [6]), 3)).toBe('G2');
    const dash = go('running-start', { 0: 'G2', 3: 'G5' }, 'G5', [6]);
    expect([where(dash, 0), where(dash, 3)]).toEqual(['G4', 'G7']);
    const swap = go('trading-places', { 0: 'G2', 3: 'E5' }, 'E5', [6]);
    expect([where(swap, 0), where(swap, 3)]).toEqual(['E5', 'G2']);
    expect(where(go('blink-twice', { 0: 'F1', 3: 'L9' }, 'F4'), 0)).toBe('F4');
    expect(where(go('novelty-cannon', { 0: 'G3', 3: 'G4' }, 'G4', [6]), 0)).toBe('G2');
  });
  test('steal takes the flag first', () => {
    const s = lab({ 0: 'G2', 3: 'G4' }, { 0: ['yoink'], 3: ['lucky-penny'] });
    s.items[2]!.holder = 3;
    const { state } = play(s, strike(s, 0, 'G4', 'yoink'), [6]);
    expect(heldBy(state, 0).map((i) => i.kind)).toEqual(['flag']);
  });
  test('area strikes hit friends but not the hero in the middle', () => {
    const r = go('terrible-singing', { 0: 'G4', 1: 'G5', 3: 'F4' }, 'G4', [6, 6]);
    expect(r.state.heroes[0]!.hp).toBe(6);
    expect(r.state.heroes[1]!.hp).toBe(5);
    expect(r.state.heroes[3]!.hp).toBe(6);
  });
  test('reflect sends energy lines back', () => {
    const r = go('hot-take', { 0: 'G2', 3: 'G4' }, 'G4', [6], { 3: ['disco-ball'] });
    expect(r.state.heroes[0]!.hp).toBe(4);
    expect(r.state.heroes[3]!.hp).toBe(7);
  });
  test('gossip spreads, turncoat, bleed, weaken, pep talk', () => {
    const g = go('gossip', { 0: 'G2', 3: 'G4', 4: 'F5', 5: 'E6' }, 'G4', [6, 6, 6]);
    expect([3, 4, 5].map((i) => g.state.heroes[i]!.hp)).toEqual([6, 6, 6]);
    expect(go('stop-hitting-yourself', { 0: 'G2', 3: 'G4' }, 'G4', [6]).state.heroes[3]!.hp).toBe(6);
    expect(go('paper-cut', { 0: 'G3', 3: 'G4' }, 'G4', [6]).state.heroes[3]!.bleed).toBe(2);
    expect(go('acid-reflux', { 0: 'G3', 3: 'G4' }, 'G4', [6]).state.heroes[3]!.weak).toBe(1);
    const s = lab({ 0: 'G3', 1: 'G4', 3: 'A1' }, { 1: ['pep-talk'] });
    let t = apply(s, move(0, 'G2')).state;
    t = apply(t, strike(t, 1, 'G2', 'pep-talk')).state;
    expect(apply(t, move(0, 'H2')).state.heroes[0]!.sq).toBe(parseSq('H2'));
  });
  test('hedges stop movement and fade on time; a peel stops a walker', () => {
    const r = go('instant-hedge', { 0: 'G3', 3: 'G7' }, 'G5');
    expect(r.state.fields.map((f) => sqName(f.sq)).sort()).toEqual(['F5', 'G5', 'H5']);
    let s = r.state;
    s.heroes.forEach((h) => { if (h.sq < 0) h.sq = 110 + (h.id % 10); });
    for (let i = 0; i < 4; i++) s = apply(s, { a: 'end' }).state;
    expect(s.fields.length).toBe(0);
    const p = go('banana-peel', { 0: 'G3', 3: 'G7' }, 'G5').state;
    p.turn = 1;
    const w = apply(p, move(3, 'G6', 'G5')).state;
    expect(w.heroes[3]!.hp).toBe(6);
    expect(w.fields.length).toBe(0);
  });
});

describe('carrying and winning', () => {
  test('two things at most, except blue', () => {
    const s = lab({ 0: 'E5', 6: 'F5' }, { 0: ['lucky-penny', 'tinfoil-hat'], 6: ['folding-chair', 'laser-pointer', 'disco-ball'] });
    s.items[0]!.sq = parseSq('E5');
    s.items[1]!.sq = parseSq('F5');
    expect(() => apply(s, { a: 'pick', h: 0, i: s.items[0]!.uid })).toThrow();
    const free = apply(s, { a: 'drop', h: 0, i: uidOf(s, 0, 'lucky-penny') }).state;
    expect(free.heroes[0]!.strikesLeft).toBe(1);
    const got = apply(free, { a: 'pick', h: 0, i: s.items[0]!.uid }).state;
    expect(got.heroes[0]!.strikesLeft).toBe(0);
    s.turn = 2;
    expect(heldBy(apply(s, { a: 'pick', h: 6, i: s.items[1]!.uid }).state, 6).length).toBe(4);
  });
  test('passing costs a strike and needs a neighbor', () => {
    const s = lab({ 0: 'E5', 1: 'E6', 2: 'G9' }, { 0: ['lucky-penny'] });
    const i = uidOf(s, 0, 'lucky-penny');
    expect(() => apply(s, { a: 'give', h: 0, i, to: 2 })).toThrow();
    const t = apply(s, { a: 'give', h: 0, i, to: 1 }).state;
    expect([t.heroes[0]!.strikesLeft, heldBy(t, 1).length]).toEqual([0, 1]);
    expect(heldBy(apply(s, { a: 'take', h: 1, i }).state, 1).length).toBe(1);
  });
  test('win with your flag and the secret one on your base', () => {
    const s = lab({ 0: 'B3', 3: 'G9', 6: 'H9', 9: 'I9' });
    s.seats[0]!.goal = 2;
    const flag = (t: number) => s.items.find((i) => i.kind === 'flag' && i.team === t)!;
    flag(0).sq = parseSq('B2');
    flag(1).holder = 0;
    expect(apply(s, move(0, 'B2')).state.winner).toBe(-1); // wrong flag
    flag(1).holder = -1; flag(1).sq = parseSq('L1');
    flag(2).holder = 0;
    const t = apply(s, move(0, 'B2')).state;
    expect([t.winner, t.winWhy]).toEqual([0, 'flags']);
  });
  test('last team standing wins', () => {
    const s = lab({ 0: 'E5', 3: 'E6' }, {}, [0, 1]);
    for (const h of s.heroes) if (![0, 3].includes(h.id)) h.state = 'dead';
    s.heroes[3]!.hp = 1;
    const t = play(s, strike(s, 0, 'E6'), [6]).state;
    expect([t.winner, t.winWhy]).toEqual([0, 'last']);
  });
  test('the uninvited team arrives on time', () => {
    const cfg = config({ crashRound: 2 });
    let s = createGame(cfg, cfg.seats.map((_, i) => botSetup(cfg, i))).state;
    while (s.round < 2) s = apply(s, { a: 'end' }).state;
    expect(s.seats.length).toBe(5);
    expect(s.heroes.slice(12).map((h) => h.maxHp - h.powers.reduce((n, p) => n + (cardOf(p.card).passive?.hp ?? 0), 0))).toEqual([12, 8]);
  });
});
