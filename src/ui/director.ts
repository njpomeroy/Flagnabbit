/** Shows the game one action at a time, at the pace of the animation. */
import { apply, createGame } from '../engine/game';
import { cardOf } from '../engine/rules';
import type { Ev, State } from '../engine/types';
import type { Session } from '../net/session';
import type { Setup } from '../engine/types';
import type { Stage } from '../view/stage';
import { tell, type Line } from './log';

/** How fast a game without people goes by. Times are in seconds: for each card, for each word on it, for a roll, and after each action. */
export const PACES = {
  slow: { name: 'Slow', speed: 0.75, card: 1.6, word: 0.28, roll: 2.4, after: 1.3 },
  normal: { name: 'Normal', speed: 1, card: 1, word: 0.05, roll: 0.7, after: 0.3 },
  fast: { name: 'Fast', speed: 3, card: 0, word: 0, roll: 0, after: 0 },
} as const;
export type Pace = keyof typeof PACES;
const PACE_KEY = 'flagnabbit:pace';
const lastPace = (): Pace => { try { const p = localStorage.getItem(PACE_KEY); return p && Object.hasOwn(PACES, p) ? (p as Pace) : 'normal'; } catch { return 'normal'; } };

export class Director {
  session: Session | null = null;
  /** The game as shown on screen. It can be behind the session while things play out. */
  state: State | null = null;
  shown = 0;
  busy = false;
  /** Set while waiting for a click before showing what happened. */
  held = false;
  log: Line[] = [];
  onChange: () => void = () => {};
  /** True while only computers play. Then the person has a play button instead of a turn. */
  watching = false;
  paused = false;
  pace: Pace = lastPace();
  /** What the action on screen has done so far. */
  now: Line[] = [];
  private after: State | null = null;
  private fresh = true;
  /** Paused, but on the way to the next thing to look at. */
  private stepping = false;
  /** In the reading time between two scenes. */
  private reading = false;
  private toEnd = false;
  /** Lets a paused game go on. */
  private gate: (() => void) | null = null;
  /** The animation speed for every other game. */
  private usual = 1;
  private epoch = -1;
  private run = 0;

  constructor(private stage: Stage) {}

  /** Starts showing a game from the point this device last saw. */
  open(session: Session, viewers: number[], hold: boolean) {
    this.unwatch();
    this.session = session;
    this.run++;
    this.busy = false;
    this.state = null;
    this.log = [];
    this.shown = 0;
    this.epoch = session.epoch;
    this.stage.clock.rush = false;
    if (!session.started) { this.onChange(); return; }
    const first = createGame(session.file.cfg, session.file.setups as Setup[]);
    this.write(first.events, first.state);
    let state = first.state;
    for (const a of session.file.actions.slice(0, session.seen)) {
      const r = apply(state, a);
      state = r.state;
      this.write(r.events, state);
    }
    this.state = state;
    this.shown = session.seen;
    this.watching = session.watchOnly && this.pending > 0;
    this.held = hold && this.pending > 0 && !this.watching;
    this.stage.setGame(state, viewers);
    if (this.watching) {
      this.usual = this.stage.clock.speed;
      this.stage.beat = (what, card) => { const p = PACES[this.pace]; return this.beat(what === 'roll' ? p.roll : p.card + p.word * cardOf(card!).rules.split(/\s+/).length); };
      this.setClock();
    }
    this.onChange();
    void this.pump();
  }
  get pending() { return this.session ? this.session.file.actions.length - this.shown : 0; }
  private write(events: Ev[], s: State) {
    for (const e of events) { const l = tell(e, s); if (l) this.log.push(l); }
  }
  release() { this.held = false; this.onChange(); void this.pump(); }
  /** Finish the current scenes at once. */
  skip() { if (this.busy || this.held) this.stage.clock.rush = true; if (this.held) this.release(); }

  // ------------------------------------------------- watching computers play
  /** Paused, and nothing moves. */
  get still() { return this.paused && !this.stepping; }
  private setClock() { this.stage.clock.speed = this.still ? 0 : PACES[this.pace].speed; }
  private letGo() { const go = this.gate; this.gate = null; go?.(); }
  setPace(p: Pace) {
    this.pace = p;
    try { localStorage.setItem(PACE_KEY, p); } catch { /* private window */ }
    if (this.watching) this.setClock();
    this.onChange();
  }
  pause(on: boolean) {
    if (!this.watching || this.toEnd) return;
    this.paused = on;
    this.stepping = false;
    this.setClock();
    if (!on) this.letGo();
    this.onChange();
  }
  /** Goes to the next card, roll or action right away. A paused game stops again there. */
  next() {
    if (!this.watching || this.toEnd) return;
    // Something is still moving: finish it. Otherwise set the next thing in motion.
    if (!this.still || this.reading) this.stage.clock.rush = true;
    if (this.paused) this.stepping = true;
    this.setClock();
    this.letGo();
    this.onChange();
  }
  finish() {
    if (!this.watching) return;
    this.toEnd = true;
    this.paused = this.stepping = false;
    this.stage.beat = null;
    this.setClock();
    this.stage.clock.rush = true;
    this.letGo();
    this.onChange();
  }
  /** Time to look, or a stop until the person goes on. */
  private async beat(seconds: number) {
    const { run } = this;
    const { clock } = this.stage;
    if (this.toEnd) return;
    clock.rush = false;
    if (this.paused) {
      this.stepping = false;
      this.setClock();
      this.onChange();
      await new Promise<void>((go) => { this.gate = go; });
      return;
    }
    this.reading = true;
    await clock.wait(seconds * PACES[this.pace].speed);
    if (run !== this.run) return;
    this.reading = false;
    if (!this.toEnd) clock.rush = false;
  }
  /** Part of an action has been shown. The log of a watched game never runs ahead of the board. */
  heard(e: Ev) {
    if (!this.watching || !this.after) return;
    if (this.fresh) { this.now = []; this.fresh = false; }
    const l = tell(e, this.after);
    if (l) { this.now.push(l); this.log.push(l); }
    if (!this.toEnd) this.onChange();
  }
  private unwatch() {
    if (this.watching) this.stage.clock.speed = this.usual;
    this.stage.beat = null;
    this.watching = this.paused = this.stepping = this.reading = this.toEnd = false;
    this.now = [];
    this.after = null;
    this.fresh = true;
    this.letGo();
  }

  async pump() {
    const s = this.session;
    if (!s?.started || this.busy || this.held) return;
    if (!this.state || this.epoch !== s.epoch) {
      const keep = this.held;
      this.open(s, s.mine, keep);
      return;
    }
    const run = this.run;
    this.busy = true;
    while (this.session === s && this.shown < s.file.actions.length && !this.held) {
      if (this.epoch !== s.epoch) break;
      const r = apply(this.state!, s.file.actions[this.shown]!);
      if (this.watching) { this.after = r.state; this.fresh = true; this.stage.tidy(); } else this.write(r.events, r.state);
      this.onChange();
      await this.stage.play(r.events, r.state);
      if (run !== this.run) return;
      this.state = r.state;
      this.shown++;
      s.watched(this.shown);
      this.onChange();
      if (this.watching && this.pending) { await this.beat(PACES[this.pace].after); if (run !== this.run) return; }
    }
    if (run !== this.run) return;
    this.stage.clock.rush = false;
    this.busy = false;
    this.stage.rest();
    this.onChange();
    if (this.epoch !== s.epoch) void this.pump();
  }
  close() { this.unwatch(); this.run++; this.session = null; this.state = null; this.busy = false; this.held = false; this.log = []; this.stage.clock.rush = false; }
}
