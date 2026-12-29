/** Shows a roll on the screen, so nothing rolls across the board. */
import { useEffect, useState } from 'preact/hooks';
import type { State } from '../engine/types';
import type { Roll } from '../view/stage';
import { teamStyle } from './parts';

const SPOTS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]],
  5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]],
};
export function DiceReadout({ roll, s, still }: { roll: Roll; s: State; still?: boolean }) {
  const [face, setFace] = useState(roll.die);
  useEffect(() => {
    if (roll.landed) { setFace(roll.die); return; }
    if (still) return;
    let n = roll.die;
    const step = () => { n = (n + 1 + Math.floor(Math.random() * 4)) % 6 || 6; setFace(n); };
    step();
    const t = setInterval(step, 75);
    return () => clearInterval(t);
  }, [roll, still]);
  const a = s.heroes[roll.by], v = s.heroes[roll.at];
  if (!a || !v) return null;
  return (
    <div class={`dice ${roll.landed ? (roll.hit ? 'hit' : 'miss') : still ? '' : 'rolling'}`} style={teamStyle(s.seats[a.seat]!.faction)} role="status">
      <svg viewBox="-12 -12 24 24" aria-hidden="true"><rect x="-10.5" y="-10.5" width="21" height="21" rx="4.5" />{SPOTS[face]!.map(([x, y]) => <circle key={`${x}${y}`} cx={x * 5.4} cy={y * 5.4} r={face === 1 ? 3 : 2.15} />)}</svg>
      <span>
        <b>{roll.landed ? `${a.name} ${roll.hit ? 'hits' : 'misses'}${a.id === v.id ? '' : ` ${v.name}`}` : a.id === v.id ? `${a.name} rolls` : `${a.name} against ${v.name}`}</b>
        <small>{roll.landed ? `Rolled ${roll.die}, needed ${roll.need} or more` : `Needs ${roll.need} or more`}</small>
      </span>
    </div>
  );
}
/** Keeps the last roll up a moment longer than the animation does. */
export function useRoll(): [Roll | null, (r: Roll | null) => void] {
  const [roll, setRoll] = useState<Roll | null>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(() => { setRoll(null); setGone(false); }, 1500);
    return () => clearTimeout(t);
  }, [gone]);
  return [roll, (r) => { if (r) { setGone(false); setRoll(r); } else setGone(true); }];
}
