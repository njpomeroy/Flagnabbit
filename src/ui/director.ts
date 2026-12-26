/** Shows the game one action at a time, at the pace of the animation. */
import { apply, createGame } from '../engine/game';
import type { Ev, State } from '../engine/types';
import type { Session } from '../net/session';
import type { Setup } from '../engine/types';
import type { Stage } from '../view/stage';
import { tell, type Line } from './log';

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
  private epoch = -1;
  private run = 0;

  constructor(private stage: Stage) {}

  /** Starts showing a game from the point this device last saw. */
  open(session: Session, viewers: number[], hold: boolean) {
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
    this.held = hold && this.pending > 0;
    this.stage.setGame(state, viewers);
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
      this.write(r.events, r.state);
      this.onChange();
      await this.stage.play(r.events, r.state);
      if (run !== this.run) return;
      this.state = r.state;
      this.shown++;
      s.watched(this.shown);
      this.onChange();
    }
    if (run !== this.run) return;
    this.stage.clock.rush = false;
    this.busy = false;
    this.stage.rest();
    this.onChange();
    if (this.epoch !== s.epoch) void this.pump();
  }
  close() { this.run++; this.session = null; this.state = null; this.busy = false; this.held = false; this.log = []; this.stage.clock.rush = false; }
}
