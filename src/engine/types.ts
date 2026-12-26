import type { Card, DamageType } from '../deck/schema';

/** Board squares are numbered row by row: row * COLS + col. */
export type Sq = number;
export const COLS = 10;
export const ROWS = 12;

export interface SeatConfig {
  name: string;
  /** Index into FACTIONS. */
  faction: number;
  bot: boolean;
  email?: string;
}
export interface GameConfig {
  seed: number;
  arena: number;
  seats: SeatConfig[];
  /** Round when the gatecrashers arrive. 0 = never. */
  crashRound: number;
  /** Mystery crates appear on the board. */
  crates: boolean;
  /** Beginner option: play with no face-down cards. */
  openHands: boolean;
}

/** One player's choices before the first turn. */
export interface Setup {
  /** Hero (0-2) that gets each dealt card, in deal order. */
  assign: number[];
  /** Faction whose flag this player secretly wants. */
  goal: number;
  /** Hero (0-2) that starts with the flag this player drew. */
  bearer: number;
}

export interface OwnedCard {
  uid: number;
  card: string;
  revealed: boolean;
  /** Uses left, or -1 for no limit. */
  uses: number;
  spent: boolean;
}

export interface Item extends OwnedCard {
  kind: 'gadget' | 'flag';
  /** Flags only: which faction it belongs to. */
  team: number;
  /** Hero id carrying it, or -1 when it lies on the board. */
  holder: number;
  sq: Sq;
}

export interface Hero {
  id: number;
  seat: number;
  idx: number;
  name: string;
  sq: Sq;
  hp: number;
  maxHp: number;
  state: 'in' | 'dead' | 'leapt';
  powers: OwnedCard[];
  /** Seat whose next turn ends the stun, or -1. */
  stunBy: number;
  bleed: number;
  weakBy: number;
  weak: number;
  rage: number;
  /** Used this turn. */
  steps: number;
  moveOver: boolean;
  strikesLeft: number;
  done: boolean;
}

export interface Field {
  uid: number;
  kind: 'wall' | 'fog' | 'trap' | 'crate';
  sq: Sq;
  seat: number;
  /** Hero that made it, or -1. */
  by: number;
  /** Turns of the owner left. */
  ttl: number;
  dmg: number;
}

export interface Seat {
  name: string;
  faction: number;
  bot: boolean;
  goal: number;
  out: boolean;
  frozenTurns: number;
}

export interface Awards {
  firstKill: number;
  firstDeath: number;
  topDamage: number;
  topHero: number;
  topCard: string;
  /** Different cards used, per hero id. */
  tricks: Record<number, string[]>;
}

export interface State {
  cfg: GameConfig;
  seats: Seat[];
  heroes: Hero[];
  items: Item[];
  fields: Field[];
  /** Cards still to be drawn. */
  powerPile: string[];
  gadgetPile: string[];
  turn: number;
  round: number;
  /** Hero whose turn is under way, or -1. */
  active: number;
  rolls: number;
  nextUid: number;
  /** -1 while playing, seat index when won, -2 for a draw. */
  winner: number;
  winWhy: '' | 'flags' | 'last' | 'draw';
  awards: Awards;
}

export type Action =
  | { a: 'move'; h: number; path: Sq[] }
  | { a: 'strike'; h: number; c: number; t: Sq }
  | { a: 'pick'; h: number; i: number }
  | { a: 'drop'; h: number; i: number }
  | { a: 'give'; h: number; i: number; to: number }
  | { a: 'take'; h: number; i: number }
  | { a: 'leap'; h: number }
  | { a: 'end' }
  | { a: 'bot'; s: number; on: boolean };

export type SlideKind = 'push' | 'pull' | 'swap' | 'teleport' | 'dash' | 'toss' | 'wander' | 'home' | 'recoil';
export type CrateResult = 'boom' | 'warp' | 'heal' | 'gadget' | 'power';

export type Ev =
  | { e: 'turn'; seat: number; round: number }
  | { e: 'skip'; seat: number }
  | { e: 'arrive'; heroes: number[] }
  | { e: 'move'; h: number; path: Sq[]; hop: boolean; ghost: boolean }
  | { e: 'strike'; h: number; card: string | null; from: Sq; to: Sq; type: DamageType }
  | { e: 'roll'; h: number; v: number; die: number; need: number; hit: boolean }
  | { e: 'dmg'; v: number; n: number; type: DamageType; hp: number; by: number }
  | { e: 'heal'; v: number; n: number; hp: number }
  | { e: 'block'; v: number; card: string; why: 'immune' | 'armor' | 'dodge' | 'reflect' | 'anchored' | 'absorb' }
  | { e: 'stun'; v: number }
  | { e: 'wake'; v: number }
  | { e: 'status'; v: number; kind: 'bleed' | 'weak' | 'rage' }
  | { e: 'slide'; v: number; from: Sq; to: Sq; kind: SlideKind; crash: boolean }
  | { e: 'reveal'; h: number; card: string }
  | { e: 'gain'; h: number; card: string }
  | { e: 'die'; v: number; by: number; sq: Sq }
  | { e: 'explode'; v: number; card: string; sq: Sq; area: number }
  | { e: 'leap'; h: number; from: Sq }
  | { e: 'item'; i: number; how: 'pick' | 'drop' | 'give' | 'steal' | 'spill' | 'spawn'; h: number; from: number; sq: Sq }
  | { e: 'field'; add: boolean; f: Field; why: 'made' | 'faded' | 'sprung' | 'opened' }
  | { e: 'crate'; h: number; result: CrateResult; sq: Sq }
  | { e: 'refresh'; v: number }
  | { e: 'bot'; seat: number; on: boolean }
  | { e: 'out'; seat: number; why: 'dead' | 'frozen' }
  | { e: 'win'; seat: number; why: State['winWhy'] };

export interface Faction {
  name: string;
  color: string;
  /** One line on what the team is good at. */
  perk: string;
  powers: number;
  gadgets: number;
  hp: number;
  move: number;
  /** Damage of the basic strike. */
  fist: number;
  /** Things one hero can carry. */
  carry: number;
  heroes: string[];
}

export type CardBook = ReadonlyMap<string, Card>;
