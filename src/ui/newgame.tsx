import { useState } from 'preact/hooks';
import { ARENAS, BASES } from '../engine/board';
import { FACTIONS } from '../engine/factions';
import type { GameConfig } from '../engine/types';
import { Button, MiniMap, teamStyle } from './parts';

export type Who = 'me' | 'friend' | 'bot' | 'none';
const remember = (k: string, v?: string) => {
  try { if (v !== undefined) localStorage.setItem('flagnabbit:' + k, v); return localStorage.getItem('flagnabbit:' + k) ?? ''; } catch { return ''; }
};
export const myName = () => remember('name') || 'You';
export const rollSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]! >>> 1;

export function NewGame({ onStart, onBack }: { onStart: (cfg: GameConfig, mine: number[]) => void; onBack: () => void }) {
  const [who, setWho] = useState<Who[]>(['me', 'friend', 'bot', 'bot']);
  const [names, setNames] = useState<string[]>([remember('name'), '', '', '']);
  const [mails, setMails] = useState(['', '', '', '']);
  const [arena, setArena] = useState(0);
  const [crash, setCrash] = useState(5);
  const [crates, setCrates] = useState(true);
  const [open, setOpen] = useState(false);
  const put = <T,>(list: T[], i: number, v: T) => list.map((x, n) => (n === i ? v : x));
  const teams = who.flatMap((w, i) => (w === 'none' ? [] : [i]));
  const watch = teams.every((i) => who[i] === 'bot');
  const problem = teams.length < 2 ? 'Pick at least two teams.' : !watch && !who.includes('me') ? 'Pick at least one team for yourself, or give them all to the computer.' : null;
  const start = () => {
    const first = who.indexOf('me');
    if (names[first]) remember('name', names[first]);
    const seats = teams.map((i) => ({
      faction: i, bot: who[i] === 'bot',
      name: ((who[i] !== 'bot' && names[i]) || (who[i] === 'me' ? (who.filter((w) => w === 'me').length > 1 ? FACTIONS[i]!.name : 'You') : FACTIONS[i]!.name)).trim().slice(0, 24),
      ...(who[i] === 'friend' && mails[i] ? { email: mails[i]!.trim() } : {}),
    }));
    onStart({ seed: rollSeed(), arena, crashRound: crash, crates, openHands: open && !watch, seats }, teams.flatMap((t, n) => (who[t] === 'me' ? [n] : [])));
  };
  return (
    <section class="page">
      <header><h1>New game</h1></header>
      <h2>Who is playing?</h2>
      <div class="seats">
        {FACTIONS.slice(0, 4).map((f, i) => (
          <div class={`seat ${who[i] === 'none' ? 'off' : ''}`} style={teamStyle(i)} key={f.name}>
            <div class="team"><b>{f.name}</b><small>{f.perk}</small></div>
            <select aria-label={`Who plays ${f.name}`} value={who[i]} onChange={(e) => setWho(put(who, i, e.currentTarget.value as Who))}>
              <option value="me">On this device</option><option value="friend">A friend elsewhere</option><option value="bot">Computer</option><option value="none">Nobody</option>
            </select>
            {(who[i] === 'me' || who[i] === 'friend') && <input aria-label={`Name for ${f.name}`} placeholder={who[i] === 'me' ? 'Your name' : 'Their name'} maxLength={24} value={names[i]} onInput={(e) => setNames(put(names, i, e.currentTarget.value))} />}
            {who[i] === 'friend' && <input type="email" aria-label={`Email for ${f.name}`} placeholder="Email (optional)" value={mails[i]} onInput={(e) => setMails(put(mails, i, e.currentTarget.value))} />}
          </div>
        ))}
      </div>
      <p class="hint">{watch ? 'Only computers: sit back and watch. You see every card, and you can pause, go step by step, or change the speed.' : 'Friends elsewhere can play live while you are both on the page, or take their turns later from a link. You can switch at any time in the same game. To just watch, give every team to the computer.'}</p>
      <h2>Which board?</h2>
      <div class="arenas" role="radiogroup" aria-label="Board">
        {ARENAS.map((a, i) => (
          <button type="button" role="radio" aria-checked={arena === i} class="arena" key={a.name} onClick={() => setArena(i)}>
            <MiniMap pillars={a.pillars} bases={teams.map((t) => ({ sq: BASES[t]!, color: FACTIONS[t]!.color }))} /><b>{a.name}</b>
          </button>
        ))}
      </div>
      <h2>Extras</h2>
      <div class="extras">
        <label><span><b>Uninvited guests</b><small>A fifth team crashes the game and picks fights with everyone.</small></span>
          <select value={crash} onChange={(e) => setCrash(Number(e.currentTarget.value))}><option value="0">Never</option><option value="3">Round 3</option><option value="5">Round 5</option><option value="8">Round 8</option></select></label>
        <label><span><b>Mystery crates</b><small>Could be a gadget, a power, snacks or a bomb.</small></span><input type="checkbox" checked={crates} onChange={(e) => setCrates(e.currentTarget.checked)} /></label>
        {!watch && <label><span><b>Open hands</b><small>Everyone sees every card. Good for a first game.</small></span><input type="checkbox" checked={open} onChange={(e) => setOpen(e.currentTarget.checked)} /></label>}
      </div>
      <footer class="row">
        <Button look="quiet" onClick={onBack}>Back</Button>
        {problem && <p class="problem" role="alert">{problem}</p>}
        <Button look="main" disabled={!!problem} onClick={start}>{watch && !problem ? 'Watch them play' : 'Deal the cards'}</Button>
      </footer>
    </section>
  );
}
