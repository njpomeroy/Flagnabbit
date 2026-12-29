/**
 * One game on this device: its log, which teams are played here, how much of
 * it has been watched, and the link to other players who are online right now.
 */
import { botAction, botSetup } from '../engine/bot';
import { decode, deckPrint, encode, merge, ready, replay, type GameFile } from '../engine/codec';
import { apply, setupProblem } from '../engine/game';
import type { Action, GameConfig, Setup, State } from '../engine/types';
import { canGoLive, peerWire, tabWire, type Hello, type Wire } from './wire';

export interface Saved { id: string; turn: string; mine: number[]; seen: number; live: boolean; when: number }
const KEY = 'flagnabbit:games';

export function savedGames(): Saved[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Saved[]).sort((a, b) => b.when - a.when); } catch { return []; }
}
function writeGames(list: Saved[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30))); } catch { /* private window: play on without saving */ }
}
export const forget = (id: string) => writeGames(savedGames().filter((g) => g.id !== id));

/** Easy to read out loud: no letters that look alike. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export function newCode(): string {
  const n = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(n, (x) => LETTERS[x % LETTERS.length]).join('');
}
export const cleanCode = (t: string) => t.toUpperCase().replace(/[^A-Z]/g, '');

export type LiveStatus = 'off' | 'waiting' | 'on';

export class Session {
  file: GameFile;
  mine: number[];
  seen: number;
  live: LiveStatus = 'off';
  trouble = '';
  /** Seats played by each person who is online now. */
  peers = new Map<string, number[]>();
  state: State | null = null;
  /** Goes up when history was replaced, so the view must start over. */
  epoch = 0;
  onChange: () => void = () => {};
  onNews: (text: string) => void = () => {};
  private wires: Wire[] = [];

  constructor(file: GameFile, mine: number[] = [], seen = 0) {
    this.file = file;
    this.mine = mine;
    this.seen = Math.min(seen, file.actions.length);
    this.refresh();
  }
  static create(cfg: GameConfig, mine: number[]): Session {
    const setups = cfg.seats.map((x, i) => (x.bot ? botSetup(cfg, i) : null));
    const s = new Session({ id: newCode(), deck: deckPrint(), cfg, setups, actions: [], notes: [] }, mine);
    s.advance();
    return s;
  }
  static open(saved: Saved): Session { return new Session(decode(saved.turn), saved.mine, saved.seen); }

  get started() { return ready(this.file); }
  /** Nobody plays: every team is a computer. */
  get watchOnly() { return this.file.cfg.seats.every((x) => x.bot); }
  get token() { return encode(this.file); }
  private refresh() {
    this.state = this.started ? replay(this.file).state : null;
  }
  save() {
    const me: Saved = { id: this.file.id, turn: this.token, mine: this.mine, seen: this.seen, live: this.live !== 'off', when: Date.now() };
    writeGames([me, ...savedGames().filter((g) => g.id !== me.id)]);
  }
  /** Plays every computer turn that is due. All devices work out the same moves. */
  private advance() {
    if (!this.started) return;
    if (!this.state) this.refresh();
    let s = this.state!;
    for (let n = 0; n < 4000 && s.winner === -1 && s.seats[s.turn]!.bot; n++) {
      const a = botAction(s);
      s = apply(s, a).state;
      this.file.actions.push(a);
    }
    this.state = s;
  }
  private changed(tell = true) {
    this.save();
    if (tell) this.tell();
    this.onChange();
  }

  claim(seats: number[]) { this.mine = seats; this.changed(); }
  setUp(seat: number, x: Setup) {
    const bad = setupProblem(this.file.cfg, seat, x);
    if (bad) throw new Error(bad);
    this.file = { ...this.file, setups: this.file.setups.map((y, i) => (i === seat ? x : y)) };
    this.refresh();
    this.advance();
    this.changed();
  }
  act(a: Action) {
    this.state = apply(this.state!, a).state;
    this.file = { ...this.file, actions: [...this.file.actions, a] };
    this.advance();
    this.changed();
  }
  say(seat: number, text: string) {
    this.file = { ...this.file, notes: [...this.file.notes, { seat, at: this.file.actions.length, text: text.slice(0, 280) }] };
    this.changed();
  }
  /** Takes back the last action when it gave nothing away: no dice, no reveals, nobody watching live. */
  get canUndo(): boolean {
    const n = this.file.actions.length;
    const last = this.file.actions[n - 1];
    if (!last || !this.started || last.a === 'end' || last.a === 'bot' || this.peers.size) return false;
    const { state, events } = replay(this.file, n);
    if (state.winner !== -1 || !this.mine.includes(state.turn)) return false;
    const quiet = new Set(['move', 'item', 'strike', 'slide', 'heal', 'refresh', 'field']);
    return events.at(-1)!.every((e) => quiet.has(e.e) && !(e.e === 'field' && !e.add));
  }
  undo() {
    if (!this.canUndo) return;
    this.file = { ...this.file, actions: this.file.actions.slice(0, -1) };
    this.seen = Math.min(this.seen, this.file.actions.length);
    this.epoch++;
    this.refresh();
    this.changed(false);
  }
  watched(n: number) { if (n > this.seen) { this.seen = n; this.save(); } }

  /** Joins another copy of this game into this one. */
  absorb(other: GameFile): 'new' | 'same' | 'older' {
    const before = this.token;
    const { file, split } = merge(this.file, other);
    const longer = file.actions.length > this.file.actions.length;
    this.file = file;
    const now = this.token;
    if (now === before) return other.actions.length < file.actions.length ? 'older' : 'same';
    if (split) { this.epoch++; this.seen = 0; }
    this.refresh();
    this.advance();
    this.changed(false);
    return longer || split || before !== now ? 'new' : 'same';
  }

  goLive() {
    if (this.live !== 'off') return;
    this.live = 'waiting';
    this.trouble = '';
    const on = {
      join: (peer: string) => { this.peers.set(peer, []); this.live = 'on'; this.send(peer); this.onChange(); },
      leave: (peer: string) => {
        const seats = this.peers.get(peer) ?? [];
        this.peers.delete(peer);
        if (this.live !== 'off') this.live = this.peers.size ? 'on' : 'waiting';
        if (seats.length) this.onNews(`${this.names(seats)} left. They can catch up later.`);
        this.onChange();
      },
      message: (msg: Hello, from: string) => {
        if (!Array.isArray(msg.seats) || typeof msg.turn !== 'string') return;
        const seats = msg.seats.filter((n) => Number.isInteger(n) && this.file.cfg.seats[n]);
        const known = this.peers.get(from);
        this.peers.set(from, seats);
        this.live = 'on';
        if (seats.length && !known?.length) this.onNews(`${this.names(seats)} joined.`);
        try {
          this.absorb(decode(msg.turn));
          // Their copy is behind or different: send back the joined one.
          if (this.token !== msg.turn) this.send(from);
        } catch (e) { this.onNews((e as Error).message); }
        this.onChange();
      },
      trouble: (text: string) => { this.trouble = text; this.onChange(); },
    };
    this.wires = [tabWire(this.file.id, on)];
    if (canGoLive()) this.wires.push(peerWire(this.file.id, on));
    this.save();
    this.onChange();
  }
  stopLive() {
    for (const w of this.wires) w.close();
    this.wires = [];
    this.peers.clear();
    this.live = 'off';
    this.save();
    this.onChange();
  }
  close() { for (const w of this.wires) w.close(); this.wires = []; this.onChange = () => {}; this.onNews = () => {}; }
  private send(to?: string) { for (const w of this.wires) w.send({ turn: this.token, seats: this.mine }, to); }
  private tell() { if (this.peers.size) this.send(); }
  names(seats: number[]) { return seats.map((i) => this.file.cfg.seats[i]!.name).join(' and '); }
}

/** Finds a live game by its code and brings back a copy of it. */
export function fetchByCode(code: string, done: (f: GameFile) => void, trouble: (t: string) => void): () => void {
  let over = false;
  const wires: Wire[] = [];
  const stop = () => { over = true; for (const w of wires) w.close(); };
  const on = {
    join: () => {}, leave: () => {}, trouble,
    message: (msg: Hello) => {
      if (over) return;
      try { const f = decode(msg.turn); stop(); done(f); } catch (e) { trouble((e as Error).message); }
    },
  };
  wires.push(tabWire(code, on));
  if (canGoLive()) wires.push(peerWire(code, on));
  return stop;
}
