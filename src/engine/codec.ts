/**
 * Packs a whole game into a short piece of text for links and turn files,
 * and works out which of two copies of a game is further along.
 */
import { deflateSync, inflateSync } from 'fflate';
import { DIRS, dirTo, step } from './board';
import { createGame, apply } from './game';
import { getBook } from './rules';
import { hash } from './rng';
import type { Action, Ev, GameConfig, Setup, State } from './types';

export interface Note { seat: number; at: number; text: string }
export interface GameFile {
  id: string;
  deck: number;
  cfg: GameConfig;
  /** null until that player has finished their setup. */
  setups: (Setup | null)[];
  actions: Action[];
  notes: Note[];
}

const VERSION = 1;

/** A number that changes when any card in the deck changes. */
export function deckPrint(): number {
  let n = 7;
  for (const c of getBook().values()) for (const ch of JSON.stringify(c)) n = hash(n, ch.charCodeAt(0));
  return n & 0xffffff;
}

class Writer {
  out: number[] = [];
  byte(n: number) { this.out.push(n & 255); }
  num(n: number) { n >>>= 0; while (n > 127) { this.byte((n & 127) | 128); n >>>= 7; } this.byte(n); }
  text(t: string) { const b = new TextEncoder().encode(t); this.num(b.length); for (const x of b) this.byte(x); }
}
class Reader {
  at = 0;
  constructor(private b: Uint8Array) {}
  byte() { if (this.at >= this.b.length) throw new Error('short'); return this.b[this.at++]!; }
  num() { let n = 0, s = 0, x: number; do { x = this.byte(); n |= (x & 127) << s; s += 7; } while (x & 128 && s < 35); return n >>> 0; }
  text() { const n = this.num(); if (this.at + n > this.b.length) throw new Error('short'); const t = new TextDecoder().decode(this.b.subarray(this.at, this.at + n)); this.at += n; return t; }
}

const OPS = ['move', 'strike', 'pick', 'drop', 'give', 'take', 'other'] as const;

function writeAction(w: Writer, a: Action, heroSq: number) {
  const head = (op: (typeof OPS)[number], h: number) => w.byte((OPS.indexOf(op) << 5) | h);
  switch (a.a) {
    case 'move': {
      head('move', a.h);
      w.byte(a.path.length);
      let at = heroSq;
      const dirs = a.path.map((to) => { const d = dirTo(at, to); at = to; return d; });
      for (let i = 0; i < dirs.length; i += 2) w.byte(dirs[i]! | ((dirs[i + 1] ?? 0) << 4));
      break;
    }
    case 'strike': head('strike', a.h); w.num(a.c + 1); w.byte(a.t); break;
    case 'pick': case 'drop': case 'take': head(a.a, a.h); w.num(a.i); break;
    case 'give': head('give', a.h); w.num(a.i); w.byte(a.to); break;
    case 'leap': head('other', a.h); break;
    case 'end': head('other', 31); break;
    case 'bot': head('other', 30); w.byte(a.s | (a.on ? 128 : 0)); break;
  }
}
function readAction(r: Reader, sqOf: (h: number) => number): Action {
  const b = r.byte();
  const op = OPS[b >> 5];
  const h = b & 31;
  switch (op) {
    case 'move': {
      const n = r.byte();
      const path: number[] = [];
      let at = sqOf(h);
      let pack = 0;
      for (let i = 0; i < n; i++) {
        if (i % 2 === 0) pack = r.byte();
        const d = i % 2 === 0 ? pack & 15 : pack >> 4;
        if (d >= DIRS.length) throw new Error('bad');
        at = step(at, d);
        path.push(at);
      }
      return { a: 'move', h, path };
    }
    case 'strike': return { a: 'strike', h, c: r.num() - 1, t: r.byte() };
    case 'pick': case 'drop': case 'take': return { a: op, h, i: r.num() };
    case 'give': return { a: 'give', h, i: r.num(), to: r.byte() };
    case 'other': {
      if (h === 31) return { a: 'end' };
      if (h === 30) { const x = r.byte(); return { a: 'bot', s: x & 127, on: x > 127 }; }
      return { a: 'leap', h };
    }
    default: throw new Error('bad');
  }
}

const toText = (b: Uint8Array) => {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromText = (t: string) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sum = (b: Uint8Array | number[]) => { let n = 1; for (const x of b) n = hash(n, x); return n & 0xffff; };

export function encode(f: GameFile): string {
  const w = new Writer();
  w.text(f.id);
  w.num(f.deck);
  const c = f.cfg;
  w.num(c.seed); w.byte(c.arena); w.byte(c.crashRound); w.byte((c.crates ? 1 : 0) | (c.openHands ? 2 : 0));
  w.byte(c.seats.length);
  for (const x of c.seats) { w.byte(x.faction | (x.bot ? 128 : 0)); w.text(x.name); w.text(x.email ?? ''); }
  for (const x of f.setups) {
    if (!x) { w.byte(255); continue; }
    w.byte(x.goal | (x.bearer << 4));
    w.byte(x.assign.length);
    for (const n of x.assign) w.byte(n);
  }
  w.num(f.notes.length);
  for (const n of f.notes) { w.byte(n.seat); w.num(n.at); w.text(n.text); }
  w.num(f.actions.length);
  if (f.actions.length) {
    // Moves are stored as directions, so replay to know where each one starts.
    let { state } = createGame(c, f.setups as Setup[]);
    for (const a of f.actions) {
      writeAction(w, a, 'h' in a ? state.heroes[a.h]!.sq : 0);
      state = apply(state, a).state;
    }
  }
  const raw = Uint8Array.from(w.out);
  const zip = deflateSync(raw, { level: 9 });
  const small = zip.length < raw.length;
  const body = small ? zip : raw;
  const check = sum(raw);
  return toText(Uint8Array.from([VERSION | (small ? 128 : 0), check >> 8, check & 255, ...body]));
}

export class LinkError extends Error {}

export function decode(text: string): GameFile {
  const broken = new LinkError('That turn is incomplete. Copy the whole link or code and try again.');
  // Mail programs like to wrap long lines.
  const clean = text.replace(/\s+/g, '').replace(/^.*[#?&](?:turn|t)=/, '');
  let bytes: Uint8Array;
  try { bytes = fromText(clean); } catch { throw broken; }
  if (bytes.length < 8) throw broken;
  if ((bytes[0]! & 127) !== VERSION) throw new LinkError('That turn was made with a different version of the game.');
  let raw: Uint8Array;
  try { raw = bytes[0]! & 128 ? inflateSync(bytes.subarray(3)) : bytes.subarray(3); } catch { throw broken; }
  if (sum(raw) !== ((bytes[1]! << 8) | bytes[2]!)) throw broken;
  try {
    const r = new Reader(raw);
    const id = r.text();
    const deck = r.num();
    const cfg: GameConfig = { seed: r.num(), arena: r.byte(), crashRound: r.byte(), crates: false, openHands: false, seats: [] };
    const flags = r.byte();
    cfg.crates = !!(flags & 1); cfg.openHands = !!(flags & 2);
    const n = r.byte();
    for (let i = 0; i < n; i++) {
      const b = r.byte();
      const name = r.text();
      const email = r.text();
      cfg.seats.push({ faction: b & 127, bot: b > 127, name, ...(email ? { email } : {}) });
    }
    const setups = cfg.seats.map((): Setup | null => {
      const b = r.byte();
      if (b === 255) return null;
      return { goal: b & 15, bearer: b >> 4, assign: Array.from({ length: r.byte() }, () => r.byte()) };
    });
    const notes = Array.from({ length: r.num() }, () => ({ seat: r.byte(), at: r.num(), text: r.text() }));
    const file: GameFile = { id, deck, cfg, setups, actions: [], notes };
    if (deck !== deckPrint()) throw new LinkError('That game uses a different deck of cards, so it cannot be opened here.');
    const count = r.num();
    if (count) {
      let { state } = createGame(cfg, setups as Setup[]);
      for (let i = 0; i < count; i++) {
        const a = readAction(r, (h) => state.heroes[h]!.sq);
        state = apply(state, a).state;
        file.actions.push(a);
      }
    }
    return file;
  } catch (e) {
    throw e instanceof LinkError ? e : broken;
  }
}

export const ready = (f: GameFile): f is GameFile & { setups: Setup[] } => f.setups.every(Boolean);

/** Plays a game file from the start. */
export function replay(f: GameFile, upTo = f.actions.length): { state: State; events: Ev[][] } {
  const first = createGame(f.cfg, f.setups as Setup[]);
  let state = first.state;
  const events = [first.events];
  for (const a of f.actions.slice(0, upTo)) {
    const next = apply(state, a);
    state = next.state;
    events.push(next.events);
  }
  return { state, events };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Joins two copies of the same game. The copy with more turns played wins.
 * `split` is true when the copies disagree about something that already happened.
 */
export function merge(a: GameFile, b: GameFile): { file: GameFile; split: boolean } {
  if (a.id !== b.id) throw new Error('Those are two different games.');
  const setups = a.setups.map((x, i) => {
    const y = b.setups[i] ?? null;
    if (!x || !y) return x ?? y;
    return JSON.stringify(x) <= JSON.stringify(y) ? x : y;
  });
  const n = Math.min(a.actions.length, b.actions.length);
  const split = !same(a.actions.slice(0, n), b.actions.slice(0, n));
  let actions = a.actions.length >= b.actions.length ? a.actions : b.actions;
  if (split && a.actions.length === b.actions.length) actions = JSON.stringify(a.actions) <= JSON.stringify(b.actions) ? a.actions : b.actions;
  const notes = [...a.notes];
  for (const x of b.notes) if (!notes.some((y) => same(x, y))) notes.push(x);
  notes.sort((x, y) => x.at - y.at || x.seat - y.seat || (x.text < y.text ? -1 : 1));
  return { file: { ...a, setups, actions, notes }, split };
}
