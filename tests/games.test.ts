import { expect, test } from 'vitest';
import { apply, createGame } from '../src/engine/game';
import { ARENAS } from '../src/engine/board';
import { botAction, botSetup } from '../src/engine/bot';
import { decode, deckPrint, encode, merge, replay, type GameFile } from '../src/engine/codec';
import { canCarry, cardOf, heldBy, isWall, living } from '../src/engine/rules';
import { FACTIONS } from '../src/engine/factions';
import type { Action, State } from '../src/engine/types';
import { config } from './helpers';

function check(s: State) {
  const spots = living(s).map((h) => h.sq);
  if (new Set(spots).size !== spots.length) throw new Error('two heroes on one square');
  for (const h of living(s)) {
    if (h.hp <= 0 || h.hp > h.maxHp) throw new Error(`${h.name} hp ${h.hp}/${h.maxHp}`);
    if (h.sq < 0 || h.sq > 119 || isWall(s, h.sq)) throw new Error(`${h.name} is inside a wall or off the board`);
    if (heldBy(s, h.id).length > FACTIONS[s.seats[h.seat]!.faction]!.carry) throw new Error('carrying too much');
    const bonus = [...h.powers, ...heldBy(s, h.id)].reduce((n, o) => n + (o.card ? cardOf(o.card).passive?.hp ?? 0 : 0), 0);
    const base = s.seats[h.seat]!.faction === 4 ? [12, 8][h.idx]! : FACTIONS[s.seats[h.seat]!.faction]!.hp;
    if (h.maxHp !== base + bonus) throw new Error(`${h.name} max hp ${h.maxHp}, expected ${base + bonus}`);
  }
  for (const i of s.items) {
    if (i.holder >= 0 && s.heroes[i.holder]!.state !== 'in') throw new Error('a dead hero holds something');
    if (i.holder < 0 && (i.sq < 0 || i.sq > 119)) throw new Error('something fell off the board');
  }
  if (s.items.filter((i) => i.kind === 'flag').length !== s.cfg.seats.length) throw new Error('flag count');
  void canCarry;
}

function botGame(seed: number, players: number, over = {}) {
  const pickFrom = [[0, 1], [2, 3], [0, 3], [1, 2]];
  const factions = players === 2 ? pickFrom[seed % 4]! : players === 3 ? [0, 1, 2, 3].filter((f) => f !== seed % 4) : [0, 1, 2, 3];
  const cfg = config({ seed, arena: seed % ARENAS.length, crates: seed % 2 === 0, crashRound: seed % 3 === 0 ? 5 : 0, ...over }, factions);
  const setups = cfg.seats.map((_, i) => botSetup(cfg, i));
  let state = createGame(cfg, setups).state;
  const actions: Action[] = [];
  while (state.winner === -1 && state.round <= 80) {
    if (actions.length > 5000) throw new Error('bot is stuck in a loop, seed ' + seed);
    const a = botAction(state);
    state = apply(state, a).state;
    actions.push(a);
    check(state);
  }
  const file: GameFile = { id: 'g' + seed, deck: deckPrint(), cfg, setups, actions, notes: [] };
  return { state, file };
}

test('bots finish legal games with 2, 3 and 4 players', () => {
  const tally = { flags: 0, last: 0, draw: 0, stuck: 0 };
  const rounds: number[] = [];
  const wins = [0, 0, 0, 0];
  const used = new Set<string>();
  const total = Number(process.env.GAMES ?? 90);
  const from = Number(process.env.FROM ?? 1);
  for (let seed = from; seed < from + total; seed++) {
    const { state } = botGame(seed, 2 + (seed % 3));
    tally[state.winner === -1 ? 'stuck' : (state.winWhy as 'flags')]++;
    rounds.push(state.round);
    if (state.winner >= 0) wins[state.seats[state.winner]!.faction]!++;
    for (const list of Object.values(state.awards.tricks)) list.forEach((c) => used.add(c));
  }
  rounds.sort((a, b) => a - b);
  process.stdout.write(JSON.stringify({ ...tally, medianRounds: rounds[rounds.length >> 1], longest: rounds.at(-1), wins, cardsUsed: used.size }) + '\n');
  expect(tally.stuck).toBeLessThanOrEqual(total * 0.03);
});

test('a whole game survives the trip through a link', () => {
  for (const seed of [3, 4, 6, 11]) {
    const { file, state } = botGame(seed, 4);
    file.notes.push({ seat: 0, at: 3, text: 'Sorry about your flag 🚩' });
    const link = encode(file);
    const back = decode(link);
    expect(back).toEqual(file);
    expect(replay(back).state).toEqual(state);
    process.stdout.write(`seed ${seed}: ${state.round} rounds, ${file.actions.length} actions, ${link.length} characters\n`);
  }
});
test('links survive line wrapping and refuse damage', () => {
  const { file } = botGame(4, 2);
  const link = encode(file);
  expect(decode('https://x.example/play.html#turn=' + link.replace(/(.{70})/g, '$1\r\n'))).toEqual(file);
  expect(() => decode(link.slice(0, -9))).toThrow(/incomplete/);
  expect(() => decode(link.slice(0, 40) + (link[40] === 'A' ? 'B' : 'A') + link.slice(41))).toThrow(/incomplete/);
  expect(() => decode('hello')).toThrow(/incomplete/);
});
test('copies join up: setups made at the same time, and the longer game wins', () => {
  const { file } = botGame(8, 4);
  const only = (n: number): GameFile => ({ ...file, actions: [], setups: file.setups.map((x, i) => (i === n ? x : null)) });
  const all = [0, 1, 2, 3].map(only).reduce((a, b) => merge(a, b).file);
  expect(all.setups).toEqual(file.setups);
  const half = { ...file, actions: file.actions.slice(0, 20) };
  expect(merge(half, file).file.actions.length).toBe(file.actions.length);
  expect(merge(file, half).split).toBe(false);
  const fork = { ...half, actions: [...half.actions.slice(0, 19), { a: 'end' } as Action] };
  if (half.actions[19]!.a !== 'end') {
    expect(merge(half, fork).split).toBe(true);
    expect(merge(half, fork).file).toEqual(merge(fork, half).file);
  }
});
