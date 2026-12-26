import { useState } from 'preact/hooks';
import { FACTIONS } from '../engine/factions';
import type { Session } from '../net/session';
import { canGoLive } from '../net/wire';
import { Button, Dialog, teamStyle } from './parts';
import { copy, hasLink, mailLink, message, saveFile, turnLink } from './share';

export function ShareBox({ s, next, toast, onClose }: { s: Session; next: number; toast: (t: string) => void; onClose: () => void }) {
  const others = s.file.cfg.seats.flatMap((x, i) => (s.mine.includes(i) || x.bot ? [] : [i]));
  const [to, setTo] = useState(others.includes(next) ? next : others[0] ?? -1);
  const [note, setNote] = useState('');
  if (to < 0) return <Dialog title="Send the game" onClose={onClose}><p>Everyone in this game plays on this device.</p></Dialog>;
  const who = s.file.cfg.seats[to]!;
  const online = [...s.peers.values()].some((p) => p.includes(to));
  const over = s.state && s.state.winner !== -1;
  const link = hasLink();
  const done = async (ok: Promise<boolean>, what: string) => toast((await ok) ? `${what} copied.` : 'Copying is blocked here. Select the text and copy it yourself.');
  const share = 'share' in navigator && link;
  return (
    <Dialog title={over ? 'Show them how it ended' : !s.started ? 'Invite the others' : `Send the turn to ${who.name}`} onClose={onClose}>
      {others.length > 1 && (
        <div class="chips" role="group" aria-label="Send to">
          {others.map((i) => <button type="button" class="chip" style={teamStyle(s.file.cfg.seats[i]!.faction)} aria-pressed={to === i} key={i} onClick={() => setTo(i)}>{s.file.cfg.seats[i]!.name}</button>)}
        </div>
      )}
      {online ? <p class="good">{who.name} is here now and already has this turn. No need to send anything.</p>
        : !s.started ? <p>Send this to {who.name} so they can set up {who.name === FACTIONS[who.faction]!.name ? 'their team' : FACTIONS[who.faction]!.name}. Everyone sets up once. Then the first team starts.</p>
          : <p>{who.name} opens it, watches what happened, and takes the next turn.</p>}
      <label class="field"><span>Add a note</span><input value={note} maxLength={200} placeholder="No hard feelings about the flag" onInput={(e) => setNote(e.currentTarget.value)} /></label>
      <div class="ways">
        {share && <Button look="main" icon="share" onClick={() => { const m = message(s, to, note); void navigator.share({ title: m.subject, text: m.body }).catch(() => {}); }}>Share</Button>}
        {!link && <Button look="main" onClick={() => { const m = message(s, to, note); void done(copy(m.body), 'Message'); }}>Copy the message</Button>}
        <a class={`btn ${share || !link ? 'plain' : 'main'}`} href={mailLink(s, to, note)}><span>Email {who.name}</span></a>
        {link && <Button onClick={() => void done(copy(turnLink(s.token, to)), 'Link')}>Copy link</Button>}
        <Button onClick={() => void done(copy(s.token), 'Code')}>Copy code</Button>
        {link && <Button onClick={() => saveFile(s, to)}>Save as a file</Button>}
      </div>
      <details><summary>Show the code</summary><textarea readOnly rows={5} value={s.token} onFocus={(e) => e.currentTarget.select()} /></details>
      <h3>Play it live</h3>
      <LivePanel s={s} toast={toast} />
    </Dialog>
  );
}

export function LivePanel({ s, toast }: { s: Session; toast: (t: string) => void }) {
  const here = [...s.peers.values()].flat();
  if (!canGoLive()) return <p>Live play needs a direct connection, and this page can’t make one. It works on the hosted site. Here, send turns instead.</p>;
  return (
    <div class="live">
      <p>Game code <button type="button" class="code" title="Copy the code" onClick={() => void copy(s.file.id).then((ok) => ok && toast('Game code copied.'))}>{s.file.id}</button></p>
      {s.live === 'off' ? <p>Turn on live play and turns go straight to anyone who has this game open.</p>
        : s.live === 'waiting' ? <p>Waiting for someone. They can open your link, or choose “Join with a code”.</p>
          : <p class="good">{here.length ? `${s.names([...new Set(here)])} ${new Set(here).size === 1 ? 'is' : 'are'} here.` : 'Someone is here.'}</p>}
      {s.trouble && s.live === 'waiting' && <p class="problem">{s.trouble}</p>}
      <Button small icon="wifi-router" pressed={s.live !== 'off'} onClick={() => (s.live === 'off' ? s.goLive() : s.stopLive())}>{s.live === 'off' ? 'Turn on live play' : 'Turn off live play'}</Button>
    </div>
  );
}
