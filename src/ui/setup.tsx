import { useMemo, useState } from 'preact/hooks';
import { BASES, sqName } from '../engine/board';
import { botSetup } from '../engine/bot';
import { FACTIONS } from '../engine/factions';
import { deal, setupProblem } from '../engine/game';
import { cardOf } from '../engine/rules';
import type { GameConfig, Setup } from '../engine/types';
import { Button, CardFace, Shape, teamStyle } from './parts';

export function SetupScreen({ cfg, seat, onDone, onLeave }: { cfg: GameConfig; seat: number; onDone: (s: Setup) => void; onLeave: () => void }) {
  const me = cfg.seats[seat]!;
  const f = FACTIONS[me.faction]!;
  const hand = useMemo(() => deal(cfg).hands[seat]!, [cfg, seat]);
  const [assign, setAssign] = useState<number[]>(() => hand.cards.map(() => -1));
  const [goal, setGoal] = useState(-1);
  const [bearer, setBearer] = useState(-1);
  const kind = (n: number) => cardOf(hand.cards[n]!).kind;
  const room = { power: f.powers, gadget: f.gadgets };
  const has = (hero: number, k: 'power' | 'gadget') => assign.filter((a, n) => a === hero && kind(n) === k).length;

  const give = (n: number, hero: number) => {
    const next = [...assign];
    if (next[n] === hero) next[n] = -1;
    else {
      // A full hero trades: its first card of the same kind goes where this one was.
      if (has(hero, kind(n)) >= room[kind(n)]) next[next.findIndex((a, m) => a === hero && kind(m) === kind(n))] = next[n]!;
      next[n] = hero;
    }
    setAssign(next);
  };
  const left = assign.filter((a) => a < 0).length;
  const todo = left ? `${left} ${left === 1 ? 'card' : 'cards'} to give out` : goal < 0 ? 'Pick a flag to steal' : bearer < 0 ? 'Pick who holds the flag' : null;
  const setup = { assign, goal, bearer };
  const bad = todo ?? setupProblem(cfg, seat, setup);
  return (
    <section class="page setup" style={teamStyle(me.faction)}>
      <header><h1>{me.name === 'You' ? 'Your' : `${me.name}’s`} {f.name}</h1><p class="perk">{f.perk}</p></header>
      <h2>Give each hero {room.power} {room.power === 1 ? 'power' : 'powers'}{room.gadget ? ` and ${room.gadget} ${room.gadget === 1 ? 'gadget' : 'gadgets'}` : ''}</h2>
      <div class="crew">
        {f.heroes.map((name, h) => (
          <div class="mate" key={name}><Shape idx={h} /><b>{name}</b>
            <span>{Array.from({ length: room.power }, (_, i) => <i class={i < has(h, 'power') ? 'dot power on' : 'dot power'} key={'p' + i} />)}{Array.from({ length: room.gadget }, (_, i) => <i class={i < has(h, 'gadget') ? 'dot gadget on' : 'dot gadget'} key={'g' + i} />)}</span>
          </div>
        ))}
        <Button small icon="dice-six-faces-four" onClick={() => setAssign(botSetup(cfg, seat).assign)}>Do it for me</Button>
      </div>
      <div class="deal">
        {hand.cards.map((id, n) => (
          <div class={`dealt ${assign[n]! >= 0 ? 'given' : ''}`} key={id + n}>
            <CardFace card={cardOf(id)} />
            <div class="pick" role="group" aria-label={`Who gets ${cardOf(id).name}`}>
              {f.heroes.map((name, h) => <button type="button" key={name} aria-pressed={assign[n] === h} aria-label={name} title={name} onClick={() => give(n, h)}><Shape idx={h} /></button>)}
            </div>
          </div>
        ))}
      </div>
      <div class="two">
        <div>
          <h2>Whose flag will you steal?</h2>
          <p class="hint">Keep it secret. You win when your own flag and this one are both on your base, {sqName(BASES[me.faction]!)}.</p>
          <div class="chips">
            {cfg.seats.filter((x) => x.faction !== me.faction).map((x) => (
              <button type="button" class="chip" key={x.faction} style={teamStyle(x.faction)} aria-pressed={goal === x.faction} onClick={() => setGoal(x.faction)}><span class="flag" />{FACTIONS[x.faction]!.name}</button>
            ))}
          </div>
        </div>
        <div>
          <h2>Who holds the {FACTIONS[hand.flag]!.name} flag?</h2>
          <p class="hint">Flags were dealt at random. You start with {hand.flag === me.faction ? 'your own' : 'this one'}. Its holder starts on your base.</p>
          <div class="chips">
            {f.heroes.map((name, h) => <button type="button" class="chip" key={name} aria-pressed={bearer === h} onClick={() => setBearer(h)}><Shape idx={h} />{name}</button>)}
          </div>
        </div>
      </div>
      <footer class="row">
        <Button look="quiet" onClick={onLeave}>Leave</Button>
        <p class="hint">{bad ?? 'Ready.'}</p>
        <Button look="main" disabled={!!bad} onClick={() => onDone(setup)}>Send them in</Button>
      </footer>
    </section>
  );
}
