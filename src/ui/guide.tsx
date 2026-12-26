/** Walks a new player through one turn. It watches the game and moves on when the player has done the thing. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { FACTIONS } from '../engine/factions';
import { basicStrike, canAct, living, sources, targets } from '../engine/rules';
import type { Item, State } from '../engine/types';
import type { Stage } from '../view/stage';
import { Button } from './parts';

const KEY = 'flagnabbit:toured';
export const toured = () => { try { return localStorage.getItem(KEY) === 'yes'; } catch { return false; } };
const done = () => { try { localStorage.setItem(KEY, 'yes'); } catch { /* it will offer again next time */ } };

type Step = 'goal' | 'look' | 'move' | 'strike' | 'next' | 'end';
const ORDER: Step[] = ['goal', 'look', 'move', 'strike', 'next', 'end'];

export function Guide({ s, seat, sel, stage, myTurn, onDone }: { s: State; seat: number; sel: number; stage: Stage; myTurn: boolean; onDone: () => void }) {
  const [step, setStep] = useState<Step>('goal');
  const start = useRef({ moves: 0, hero: sel, turn: s.round });
  const finish = () => { done(); onDone(); };
  const on = () => { const n = ORDER[ORDER.indexOf(step) + 1]; start.current = { moves: stage.rig.moves, hero: sel, turn: s.round }; if (n) setStep(n); else finish(); };
  const me = s.seats[seat]!;
  const team = living(s, seat);
  const h = s.heroes[sel];
  const own = !!h && h.seat === seat;

  // Things the player does carry the tour along.
  useEffect(() => {
    if (step === 'look') { const t = setInterval(() => { if (stage.rig.moves - start.current.moves > 1) on(); }, 400); return () => clearInterval(t); }
    if (step === 'move' && team.some((x) => x.steps > 0 || x.moveOver)) on();
    else if (step === 'strike' && team.some((x) => x.strikesLeft < 1 || x.done)) on();
    else if (step === 'next' && myTurn && own && sel !== start.current.hero) on();
    else if (step === 'end' && s.turn !== seat) finish();
  }, [step, s, sel, myTurn]);

  if (!myTurn) return null;
  const touch = matchMedia('(hover: none)').matches;
  const press = touch ? 'Tap' : 'Click';
  const reach = own && canAct(s, h) && [basicStrike(s, h), ...sources(s, h)].some((x) => targets(s, h, x).length > 0);
  const flag = s.items.find((i) => i.kind === 'flag' && i.team === me.goal);
  const ours = (f?: Item) => !!f && f.holder >= 0 && s.heroes[f.holder]!.seat === seat;
  const mineFlag = s.items.find((i) => i.kind === 'flag' && i.team === me.faction);
  // Teams start out carrying somebody's flag, so the first job is not the same for everybody.
  const next = !ours(flag) ? flag : mineFlag;
  const text: Record<Step, [string, string]> = {
    goal: [ours(flag) ? (ours(mineFlag) ? 'You have both flags' : 'Get your own flag back') : `Steal the ${FACTIONS[me.goal]!.name} flag`,
      ours(flag) && ours(mineFlag) ? 'Have them on your home square at the same time and you win. Home is the column of light.' : `${ours(flag) ? `You already carry the ${FACTIONS[me.goal]!.name} flag, the one you picked. ` : ours(mineFlag) ? 'You already carry your own. ' : ''}You win when that flag and your own are both on your home square. Home is the column of light.`],
    look: ['Look around', touch ? 'Drag with one finger to move the board. Pinch to zoom. Twist two fingers to turn it.' : 'Drag to move the board. Scroll to zoom. Drag with the right button to turn it.'],
    move: [`Move ${own ? h.name : 'a hero'}`, `${press} a blue square to go there. Every hero has one move and one strike each turn.`],
    strike: ['Now strike', reach ? `Enemies you can reach have a red mark. ${press} one, or pick a card first.` : `Nobody is in reach yet, and that is fine. ${press} a card to read it. A gold edge means you can use it now.`],
    next: ['Next hero', `${press} another of your heroes, on the board or in the bar at the top. Starting with one finishes the one before.`],
    end: ['End your turn', 'When your heroes are done, press End turn. Then watch the others, or skip ahead.'],
  };
  const n = ORDER.indexOf(step) + 1;
  return (
    <section class="guide" aria-label="Your first turn">
      <div><b>{text[step][0]}</b><p>{text[step][1]}</p></div>
      <footer>
        <small>{n} of {ORDER.length}</small>
        <Button small look="quiet" onClick={finish}>Skip the tour</Button>
        {step === 'goal' && <Button small onClick={() => { if (next) { if (next.holder >= 0) stage.goToHero(next.holder, true); else stage.goToSquare(next.sq); } }}>Show me</Button>}
        <Button small look="main" onClick={on}>{step === 'end' ? 'Got it' : step === 'goal' || step === 'look' ? 'Next' : 'Skip this'}</Button>
      </footer>
    </section>
  );
}
