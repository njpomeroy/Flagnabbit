/** The buttons for watching computers play each other: like the ones on a video player. */
import { PACES, type Director, type Pace } from './director';
import { Button } from './parts';
import { sound } from '../view/sound';

export function WatchBar({ d }: { d: Director }) {
  return (
    <div class="watchbar">
      <Button look="main" icon={d.paused ? 'play-button' : 'pause-button'} title="Space bar" onClick={() => d.pause(!d.paused)}>{d.paused ? 'Play' : 'Pause'}</Button>
      <Button icon="next-button" title="Go to the next card, roll or move (N)" onClick={() => d.next()}>Next</Button>
      <div class="paces" role="group" aria-label="Speed">
        {(Object.keys(PACES) as Pace[]).map((p) => <button type="button" key={p} aria-pressed={d.pace === p} onClick={() => { sound.click(); d.setPace(p); }}>{PACES[p].name}</button>)}
      </div>
    </div>
  );
}
