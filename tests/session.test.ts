import { afterEach, beforeEach, expect, test } from 'vitest';
import './setup';
import { botAction, botSetup } from '../src/engine/bot';
import { decode } from '../src/engine/codec';
import type { GameConfig } from '../src/engine/types';
import { Session, cleanCode, newCode, savedGames } from '../src/net/session';

const cfg = (bots: boolean[]): GameConfig => ({ seed: 77, arena: 0, crashRound: 5, crates: true, openHands: false, seats: bots.map((bot, faction) => ({ name: `P${faction}`, faction, bot })) });
const copy = (s: Session, mine: number[]) => new Session(decode(s.token), mine);
const soon = () => new Promise((ok) => setTimeout(ok, 60));

beforeEach(() => {
  const store = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  g.addEventListener ??= () => {};
  g.removeEventListener ??= () => {};
  g.RTCPeerConnection = undefined;
});
const open: Session[] = [];
afterEach(() => { for (const s of open.splice(0)) s.stopLive(); });

test('teams that set up at the same time end up in one game', () => {
  const a = Session.create(cfg([false, false, false]), [0]);
  const b = copy(a, [1]), c = copy(a, [2]);
  a.setUp(0, botSetup(a.file.cfg, 0));
  b.setUp(1, botSetup(a.file.cfg, 1));
  c.setUp(2, botSetup(a.file.cfg, 2));
  expect(a.started).toBe(false);
  expect(b.absorb(decode(a.token))).toBe('new');
  expect(b.started).toBe(false);
  expect(b.absorb(decode(c.token))).toBe('new');
  expect(b.started).toBe(true);
  a.absorb(decode(b.token));
  expect(a.token).toBe(b.token);
});

test('an old or repeated turn never takes anything back', () => {
  const a = Session.create(cfg([false, true]), [0]);
  a.setUp(0, botSetup(a.file.cfg, 0));
  const old = decode(a.token);
  a.act({ a: 'end' });
  const now = a.token;
  expect(a.absorb(old)).toBe('older');
  expect(a.absorb(decode(now))).toBe('same');
  expect(a.token).toBe(now);
  expect(a.state!.round).toBe(2);
});

test('a move can be taken back until dice are rolled or the turn ends', () => {
  const a = Session.create(cfg([false, false]), [0, 1]);
  a.setUp(0, botSetup(a.file.cfg, 0));
  a.setUp(1, botSetup(a.file.cfg, 1));
  const before = a.token;
  for (let i = 0; i < 30; i++) {
    const act = botAction(a.state!);
    a.act(act);
    if (act.a === 'end') break;
    if (act.a === 'move' && a.canUndo) break;
  }
  if (a.file.actions.at(-1)!.a === 'move') { while (a.canUndo) a.undo(); expect(a.file.actions.length).toBeLessThan(30); }
  a.act({ a: 'end' });
  expect(a.canUndo).toBe(false);
  expect(a.token).not.toBe(before);
});

test('illegal actions are refused and change nothing', () => {
  const a = Session.create(cfg([false, false]), [0]);
  a.setUp(0, botSetup(a.file.cfg, 0));
  a.setUp(1, botSetup(a.file.cfg, 1));
  const before = a.token;
  expect(() => a.act({ a: 'move', h: 3, path: [0] })).toThrow();
  expect(() => a.act({ a: 'move', h: 0, path: [119] })).toThrow();
  expect(a.token).toBe(before);
});

test('games are saved and come back where they were', () => {
  const a = Session.create(cfg([false, true, true]), [0]);
  a.setUp(0, botSetup(a.file.cfg, 0));
  a.act({ a: 'end' });
  const [g] = savedGames();
  const b = Session.open(g!);
  expect(b.token).toBe(a.token);
  expect(b.mine).toEqual([0]);
});

test('a game without people is worked out at once and watched from the start', () => {
  const a = Session.create(cfg([true, true, true, true]), []);
  expect(a.watchOnly).toBe(true);
  expect(a.state!.winner).not.toBe(-1);
  expect(a.seen).toBe(0);
  a.watched(5);
  const b = Session.open(savedGames()[0]!);
  expect(b.seen).toBe(5);
  expect(b.token).toBe(a.token);
  expect(Session.create(cfg([false, true]), [0]).watchOnly).toBe(false);
});

test('two tabs with the same game keep each other up to date', async () => {
  const a = Session.create(cfg([false, false]), [0]);
  const b = copy(a, [1]);
  open.push(a, b);
  a.goLive();
  b.goLive();
  await soon();
  expect(a.live).toBe('on');
  expect([...a.peers.values()]).toEqual([[1]]);
  a.setUp(0, botSetup(a.file.cfg, 0));
  b.setUp(1, botSetup(a.file.cfg, 1));
  await soon();
  expect(a.started && b.started).toBe(true);
  a.act({ a: 'end' });
  await soon();
  expect(b.state!.turn).toBe(1);
  expect(b.token).toBe(a.token);
  b.stopLive();
  await soon();
  expect(a.live).toBe('waiting');
});

test('game codes survive being typed by hand', () => {
  const c = newCode();
  expect(c).toMatch(/^[A-Z]{6}$/);
  expect(cleanCode(` ${c.slice(0, 3).toLowerCase()}-${c.slice(3)} `)).toBe(c);
});
