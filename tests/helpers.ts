import './setup';
import { botSetup } from '../src/engine/bot';
import { createGame, apply } from '../src/engine/game';
import { parseSq } from '../src/engine/board';
import { cardOf } from '../src/engine/rules';
import type { Action, Ev, GameConfig, State } from '../src/engine/types';

export const config = (over: Partial<GameConfig> = {}, factions = [0, 1, 2, 3]): GameConfig => ({
  seed: 42, arena: 0, crashRound: 0, crates: false, openHands: false,
  seats: factions.map((f) => ({ name: `P${f}`, faction: f, bot: true })), ...over,
});
export const start = (cfg = config()) => createGame(cfg, cfg.seats.map((_, i) => botSetup(cfg, i))).state;

/** An empty board with no cards. Heroes are parked out of the way in a corner row unless placed. */
export function lab(place: Record<number, string>, cards: Record<number, string[]> = {}, factions = [0, 1, 2, 3]): State {
  const s = start(config({}, factions));
  s.items = s.items.filter((i) => i.kind === 'flag');
  s.items.forEach((f, n) => { f.holder = -1; f.sq = parseSq('L' + (n + 1)); });
  for (const h of s.heroes) {
    h.powers = [];
    h.maxHp = h.hp = h.seat === 1 && factions[1] === 1 ? 7 : 6;
    h.sq = place[h.id] ? parseSq(place[h.id]!) : -100 - h.id * 50;
    h.strikesLeft = 1;
  }
  for (const [id, list] of Object.entries(cards)) {
    const h = s.heroes[Number(id)]!;
    for (const c of list) {
      const card = cardOf(c);
      const own = { uid: s.nextUid++, card: c, revealed: !card.secret, uses: card.uses || -1, spent: false };
      if (card.kind === 'power') h.powers.push(own);
      else s.items.push({ ...own, kind: 'gadget', team: -1, holder: h.id, sq: -1 });
      const hp = card.passive?.hp ?? 0;
      h.hp += hp; h.maxHp += hp;
    }
  }
  return s;
}
/** Plays an action with the dice fixed to the given rolls. */
export function play(s: State, a: Action, dice?: number[]): { state: State; events: Ev[] } {
  if (!dice) return apply(s, a);
  for (let n = 0; n < 200_000; n++) {
    s.rolls = n;
    const r = apply(s, a);
    const got = r.events.flatMap((e) => (e.e === 'roll' ? [e.die] : []));
    if (dice.every((d, i) => got[i] === d)) return r;
  }
  throw new Error('no such roll');
}
export const uidOf = (s: State, hero: number, card: string) =>
  s.heroes[hero]!.powers.find((p) => p.card === card)?.uid ?? s.items.find((i) => i.holder === hero && i.card === card)!.uid;
export const strike = (s: State, h: number, at: string, card?: string): Action => ({ a: 'strike', h, c: card ? uidOf(s, h, card) : -1, t: parseSq(at) });
export const move = (h: number, ...path: string[]): Action => ({ a: 'move', h, path: path.map(parseSq) });
export { parseSq };
