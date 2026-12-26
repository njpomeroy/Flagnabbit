/** Lets a player pick how the heroes look. It changes only this device. */
import { useEffect, useState } from 'preact/hooks';
import { LOOKS, chooseLook, lookNow } from '../view/looks';
import type { Stage } from '../view/stage';
import { sound } from '../view/sound';
import { Dialog } from './parts';

const shots = new Map<string, string>();
export function LookPicker({ stage, onClose }: { stage: Stage; onClose: () => void }) {
  const [now, setNow] = useState(lookNow().id);
  const [, more] = useState(0);
  useEffect(() => {
    // One picture at a time, so the dialog opens at once.
    let on = true;
    void (async () => {
      for (const l of LOOKS) {
        if (shots.has(l.id)) continue;
        await new Promise((ok) => setTimeout(ok, 30));
        if (!on) return;
        shots.set(l.id, stage.portrait(l));
        more((n) => n + 1);
      }
    })();
    return () => { on = false; };
  }, []);
  return (
    <Dialog title="Choose a look" wide onClose={onClose}>
      <p>The heroes, their powers and the rules stay the same. Only you see the change, so everybody can pick their own.</p>
      <div class="looks" role="radiogroup" aria-label="Look of the heroes">
        {LOOKS.map((l) => (
          <button type="button" role="radio" aria-checked={now === l.id} class="look" key={l.id} onClick={() => { sound.click(); chooseLook(l.id); setNow(l.id); stage.dress(); }}>
            <span class="shot">{shots.has(l.id) && <img src={shots.get(l.id)} alt="" />}</span><b>{l.name}</b><small>{l.about}</small>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
