import { cards, icons } from 'virtual:deck';
import { useEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { botAction, botSetup } from '../engine/bot';
import { BASES, sqName } from '../engine/board';
import { decode, replay, type GameFile } from '../engine/codec';
import { FACTIONS } from '../engine/factions';
import { apply, createGame } from '../engine/game';
import { basicStrike, canAct, cardOf, footprint, goalsHome, heroAt, living, neighbors, reachable, itemsAt, rollNeeded, setBook, sources, targets } from '../engine/rules';
import type { Action, GameConfig, Item, Sq, State } from '../engine/types';
import { Session, cleanCode, fetchByCode, forget, savedGames, type Saved } from '../net/session';
import { canGoLive } from '../net/wire';
import { isMuted, setMuted, sound, wakeSound } from '../view/sound';
import { Stage, type CardShow, type Hooks } from '../view/stage';
import type { Tint } from '../view/props';
import { DiceReadout, useRoll } from './dice';
import { Director } from './director';
import { Guide, toured } from './guide';
import { NONE, Panel, Roster, useSmall, type Mode } from './hud';
import { LookPicker } from './lookpicker';
import { NewGame, rollSeed } from './newgame';
import { Button, CardFace, Dialog, Icon, Shape, Tool, teamStyle } from './parts';
import { CardList, Credits, RuleBook } from './rules';
import { SetupScreen } from './setup';
import { WatchBar } from './watch';
import { hasLink, readLink } from './share';
import { LivePanel, ShareBox } from './sharebox';
import { ViewTools } from './viewtools';

setBook(cards);

type Screen = 'title' | 'new' | 'game';
type Box = null | 'share' | 'rules' | 'cards' | 'credits' | 'menu' | 'log' | 'join' | 'paste' | 'looks';

const MOVE: Tint = [0.12, 0.52, 1, 1];
const HIT: Tint = [1, 0.24, 0.32, 1];
const BLAST: Tint = [1, 0.6, 0.12, 1];
const HELP: Tint = [0.32, 0.9, 0.5, 1];
const noHover = () => matchMedia('(hover: none)').matches;

export function App() {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const hub = useRef<Hooks>({ tap: () => false, hover() {}, show() {}, told() {}, roll() {} });
  const stage = useRef<Stage | null>(null);
  const director = useRef<Director | null>(null);
  const [screen, setScreen] = useState<Screen>('title');
  const [broken, setBroken] = useState('');
  const [box, setBox] = useState<Box>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [claim, setClaim] = useState<{ s: Session; to: number; live: boolean } | null>(null);
  const [notes, setNotes] = useState<{ id: number; text: string }[]>([]);
  const [show, setShow] = useState<CardShow | null>(null);
  const [mute, setMute] = useState(isMuted());

  const toast = (text: string) => {
    const id = Math.random();
    setNotes((l) => [...l.slice(-2), { id, text }]);
    setTimeout(() => setNotes((l) => l.filter((n) => n.id !== id)), 4600);
  };

  // The stage lives as long as the page.
  useEffect(() => {
    let st: Stage;
    try {
      st = new Stage(canvas.current!, tags.current!, icons, {
        tap: (a, b) => hub.current.tap(a, b), hover: (a, b) => hub.current.hover(a, b), show: (c) => hub.current.show(c), told: (e) => hub.current.told(e), roll: (x) => hub.current.roll(x),
      });
    } catch { setBroken('This browser can’t show 3D graphics. Turn on hardware acceleration, or try another browser.'); return; }
    stage.current = st;
    const d = new Director(st);
    d.onChange = () => redraw(0);
    director.current = d;
    hub.current.show = setShow;
    hub.current.told = (e) => d.heard(e);
    const wake = () => wakeSound();
    addEventListener('pointerdown', wake); addEventListener('keydown', wake);
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { stage: st, director: d, auto: () => d.session!.act(botAction(d.session!.state!)) });
    redraw(0);
    return () => { st.dispose(); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); };
  }, []);

  // Behind the title, computer teams play against each other.
  const idle = screen !== 'game' && !session;
  useEffect(() => {
    const st = stage.current;
    if (!idle || !st) return;
    let on = true;
    st.attract(true);
    void (async () => {
      while (on) {
        const seed = rollSeed();
        const cfg: GameConfig = { seed, arena: seed % 3, crashRound: 4, crates: true, openHands: true, seats: [0, 1, 2, 3].map((faction) => ({ name: FACTIONS[faction]!.name, faction, bot: true })) };
        let s = createGame(cfg, cfg.seats.map((_, i) => botSetup(cfg, i))).state;
        st.setGame(s, []);
        while (on && s.winner === -1 && s.round < 30) {
          const r = apply(s, botAction(s));
          s = r.state;
          await st.play(r.events, s);
        }
        if (on) await st.clock.wait(4);
      }
    })();
    return () => { on = false; st.clock.rush = true; st.attract(false); setShow(null); };
  }, [idle, stage.current]);

  // On the title, the board sits next to the text, or above it on a phone.
  useEffect(() => {
    const st = stage.current;
    if (screen !== 'title' || !st) return;
    const fit = () => (innerWidth > 760 ? st.setInsets({ left: Math.min(620, innerWidth * 0.42), right: 0, top: 0, bottom: 0 }) : st.setInsets({ left: 0, right: 0, top: 0, bottom: innerHeight * 0.5 }));
    fit();
    addEventListener('resize', fit);
    return () => { removeEventListener('resize', fit); st.setInsets({ left: 0, right: 0, top: 0, bottom: 0 }); };
  }, [screen, stage.current]);

  // ------------------------------------------------------------ opening games
  const enter = (s: Session, fresh = false, live = false) => {
    session?.close();
    s.onNews = toast;
    s.onChange = () => { void director.current?.pump(); redraw(0); };
    s.save();
    setSession(s);
    setClaim(null);
    setBox(null);
    setScreen('game');
    director.current?.open(s, s.mine, !fresh);
    if (live) s.goLive();
  };
  const leave = () => {
    session?.close();
    director.current?.close();
    setSession(null);
    setBox(null);
    setScreen('title');
  };
  const take = (f: GameFile, to: number, live = false) => {
    if (session?.file.id === f.id) {
      const r = session.absorb(f);
      toast(r === 'new' ? 'Turn received.' : r === 'older' ? 'You already have a newer copy of this game.' : 'You already have this turn.');
      setBox(null);
      return;
    }
    const old = savedGames().find((g) => g.id === f.id);
    if (old) {
      const s = Session.open(old);
      const r = s.absorb(f);
      enter(s, false, live || old.live);
      if (r === 'older') toast('You already have a newer copy of this game.');
      return;
    }
    setBox(null);
    setClaim({ s: new Session(f), to, live });
  };
  const openText = (text: string): string | null => {
    const got = readLink(text);
    if (!got) return 'There is no turn in that text.';
    try { take(decode(got.token), got.to); return null; } catch (e) { return (e as Error).message; }
  };
  useEffect(() => {
    const read = () => {
      if (!/turn=/.test(location.hash)) return;
      const bad = openText(location.hash);
      history.replaceState(null, '', location.pathname + location.search);
      if (bad) toast(bad);
    };
    read();
    addEventListener('hashchange', read);
    const drag = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      const f = e.dataTransfer?.files[0];
      if (!f) return;
      e.preventDefault();
      void f.text().then((t) => { const bad = openText(t); if (bad) toast(bad); });
    };
    addEventListener('dragover', drag); addEventListener('drop', drop);
    return () => { removeEventListener('hashchange', read); removeEventListener('dragover', drag); removeEventListener('drop', drop); };
  }, [session]);

  const quick = () => enter(Session.create({
    seed: rollSeed(), arena: rollSeed() % 3, crashRound: 5, crates: true, openHands: false,
    seats: [0, 1, 2, 3].map((faction) => ({ faction, bot: faction !== 0, name: faction ? FACTIONS[faction]!.name : 'You' })),
  }, [0]), true);
  const watch = () => enter(Session.create({
    seed: rollSeed(), arena: rollSeed() % 3, crashRound: 5, crates: true, openHands: false,
    seats: [0, 1, 2, 3].map((faction) => ({ faction, bot: true, name: FACTIONS[faction]!.name })),
  }, []), true);

  return (
    <div class={`app ${screen} ${screen === 'game' && !director.current?.state ? 'empty' : ''} ${director.current?.busy ? 'busy' : ''}`}>
      <div class="stage" aria-hidden="true"><canvas ref={canvas} /><div class="tags" ref={tags} /></div>
      {broken && <div class="page"><h1>Flagnabbit</h1><p class="problem">{broken}</p></div>}
      {!broken && screen === 'title' && (
        <Title onQuick={quick} onWatch={watch} onNew={() => setScreen('new')} setBox={setBox} onOpen={(g) => { try { enter(Session.open(g), false, g.live); } catch (e) { toast((e as Error).message); } }} />
      )}
      {!broken && screen === 'new' && <NewGame onBack={() => setScreen('title')} onStart={(cfg, mine) => enter(Session.create(cfg, mine), true)} />}
      {!broken && session && director.current && stage.current && (
        <Game key={session.file.id} session={session} director={director.current} stage={stage.current} hub={hub.current} box={box} setBox={setBox} toast={toast} show={show} onLeave={leave}
          onRematch={() => enter(Session.create({ ...session.file.cfg, seed: rollSeed() }, session.mine), true)} />
      )}
      {screen === 'title' && <div class="corner"><Tool n={mute ? 'speaker-off' : 'speaker'} label={mute ? 'Sound on' : 'Sound off'} onClick={() => { setMuted(!mute); setMute(!mute); }} /></div>}
      {claim && <Claim {...claim} onPick={(mine) => { claim.s.mine = mine; enter(claim.s, false, claim.live); }} onClose={() => setClaim(null)} />}
      {box === 'rules' && <Dialog title="How to play" wide onClose={() => setBox(null)}><RuleBook /></Dialog>}
      {box === 'cards' && <Dialog title={`All ${cards.length} cards`} wide onClose={() => setBox(null)}><CardList /></Dialog>}
      {box === 'credits' && <Dialog title="Credits" onClose={() => setBox(null)}><Credits /></Dialog>}
      {box === 'looks' && stage.current && <LookPicker stage={stage.current} onClose={() => setBox(null)} />}
      {box === 'join' && <Join onClose={() => setBox(null)} onFound={(f) => take(f, -1, true)} />}
      {box === 'paste' && <Paste onClose={() => setBox(null)} onText={openText} />}
      <div class="toasts" role="status" aria-live="polite">{notes.map((n) => <p key={n.id}>{n.text}</p>)}</div>
    </div>
  );
}

function Title({ onQuick, onWatch, onNew, setBox, onOpen }: { onQuick: () => void; onWatch: () => void; onNew: () => void; setBox: (b: Box) => void; onOpen: (g: Saved) => void }) {
  const [games, setGames] = useState(savedGames);
  const about = (g: Saved) => {
    try {
      const f = decode(g.turn);
      const s = new Session(f, g.mine, g.seen);
      // The whole game is already worked out. Only tell what has been watched.
      if (s.watchOnly) { const at = replay(f, g.seen).state; return { names: f.cfg.seats.map((x) => x.name).join(', '), turn: at.winner === -1 ? 'Computers only, keep watching' : 'Finished', round: at.round }; }
      const names = f.cfg.seats.filter((_, i) => !g.mine.includes(i)).map((x) => x.name).join(', ');
      const turn = !s.started ? (g.mine.some((i) => !f.setups[i]) ? 'Pick your powers' : 'Waiting for the others to set up') : s.state!.winner !== -1 ? 'Finished' : g.mine.includes(s.state!.turn) ? 'Your turn' : `Waiting for ${f.cfg.seats[s.state!.turn]?.name ?? 'the others'}`;
      return { names, turn, round: s.state?.round ?? 0 };
    } catch { return null; }
  };
  const list = useMemo(() => games.slice(0, 6).map((g) => ({ g, a: about(g) })), [games]);
  return (
    <main class="title">
      <div class="mast">
        <h1>Flagnabbit</h1>
        <p>Three heroes each, a fistful of silly powers, and somebody else’s flag to steal. For 2 to 4 players, live or one turn at a time.</p>
        <div class="menu">
          <Button look="main" onClick={onNew}>Play with friends</Button>
          <Button onClick={onQuick}>Play the computer</Button>
          <Button onClick={() => setBox('paste')}>Open a turn</Button>
          {canGoLive() ? <Button onClick={() => setBox('join')}>Join with a code</Button> : <Button onClick={() => setBox('rules')}>How to play</Button>}
        </div>
        {list.length > 0 && (
          <div class="saved">
            <h2>Your games</h2>
            <ul>{list.map(({ g, a }) => (
              <li key={g.id}>
                <button type="button" onClick={() => onOpen(g)}><b>{a ? a.turn : 'Made with an older deck'}</b><small>{a ? `${a.names || 'Solo'}${a.round ? `, round ${a.round}` : ''}` : g.id}</small></button>
                <button type="button" class="x" aria-label={`Delete game ${g.id}`} title="Delete" onClick={() => { forget(g.id); setGames(savedGames()); }}>×</button>
              </li>
            ))}</ul>
          </div>
        )}
        <nav><button type="button" onClick={onWatch}>Watch the computers play</button>{canGoLive() && <button type="button" onClick={() => setBox('rules')}>How to play</button>}<button type="button" onClick={() => setBox('looks')}>Change the look</button><button type="button" onClick={() => setBox('cards')}>See the cards</button><button type="button" onClick={() => setBox('credits')}>Credits</button></nav>
      </div>
    </main>
  );
}

function Claim({ s, to, onPick, onClose }: { s: Session; to: number; onPick: (mine: number[]) => void; onClose: () => void }) {
  const { seats } = s.file.cfg;
  const open = seats.flatMap((x, i) => (x.bot ? [] : [i]));
  return (
    <Dialog title="Which team are you?" onClose={onClose}>
      <p>{s.started ? `This game is in round ${s.state!.round}.` : 'This game is about to start.'}</p>
      <div class="ways">
        {open.sort((a, b) => Number(b === to) - Number(a === to)).map((i) => (
          <button type="button" class={`btn team ${i === to ? 'main' : 'plain'}`} style={teamStyle(seats[i]!.faction)} key={i} onClick={() => onPick([i])}><span>{seats[i]!.name}, {FACTIONS[seats[i]!.faction]!.name}</span></button>
        ))}
        <Button look="quiet" onClick={() => onPick([])}>Just watch</Button>
      </div>
    </Dialog>
  );
}
function Join({ onClose, onFound }: { onClose: () => void; onFound: (f: GameFile) => void }) {
  const [code, setCode] = useState('');
  const [state, setState] = useState<'ask' | 'looking'>('ask');
  const [bad, setBad] = useState('');
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);
  const go = () => {
    const c = cleanCode(code);
    if (c.length !== 6) { setBad('A game code has six letters.'); return; }
    setBad(''); setState('looking');
    stop.current();
    stop.current = fetchByCode(c, onFound, setBad);
  };
  return (
    <Dialog title="Join with a code" onClose={onClose}>
      <p>Ask someone in the game for the six-letter code. They need to have the game open with live play turned on.</p>
      <form class="line" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <input class="big" aria-label="Game code" autoFocus autoCapitalize="characters" autoComplete="off" maxLength={8} value={code} onInput={(e) => setCode(e.currentTarget.value.toUpperCase())} />
        <Button look="main" onClick={go}>Join</Button>
      </form>
      {state === 'looking' && !bad && <p class="hint" role="status">Looking for the game. This can take a few seconds.</p>}
      {bad && <p class="problem" role="alert">{bad}</p>}
    </Dialog>
  );
}
function Paste({ onClose, onText }: { onClose: () => void; onText: (t: string) => string | null }) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState<string | null>(null);
  return (
    <Dialog title="Open a turn" onClose={onClose}>
      <p>Paste the link, the code, or the whole message you were sent. A turn file works too.</p>
      <textarea aria-label="Link, code or message" rows={6} autoFocus value={text} onInput={(e) => { setText(e.currentTarget.value); setBad(null); }} />
      {bad && <p class="problem" role="alert">{bad}</p>}
      <div class="ways">
        <Button look="main" disabled={!text.trim()} onClick={() => setBad(onText(text))}>Open</Button>
        <label class="btn plain"><span>Choose a file</span><input class="sr" type="file" accept=".txt,text/plain" onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void f.text().then((t) => setBad(onText(t))); }} /></label>
      </div>
    </Dialog>
  );
}

// ----------------------------------------------------------------- the game

function Game({ session: ss, director: d, stage, hub, box, setBox, toast, show, onLeave, onRematch }: {
  session: Session; director: Director; stage: Stage; hub: Hooks; box: Box; setBox: (b: Box) => void; toast: (t: string) => void; show: CardShow | null; onLeave: () => void; onRematch: () => void;
}) {
  const [sel, setSel] = useState(-1);
  const [mode, setMode] = useState<Mode>(NONE);
  const [hover, setHover] = useState<Sq>(-1);
  const [aimed, setAimed] = useState<Sq>(-1);
  /** The square whose things are being looked at. */
  const [looking, setLooking] = useState<Sq>(-1);
  const [passed, setPassed] = useState(-1);
  const [viewer, setViewer] = useState(ss.mine[0] ?? -1);
  const [mute, setMute] = useState(isMuted());
  const [fast, setFast] = useState(stage.clock.speed > 1);
  const [closing, setClosing] = useState(true);
  const acted = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const small = useSmall();
  const [roll, setRoll] = useRoll();
  hub.roll = setRoll;
  const [tour, setTour] = useState(!toured() && (ss.state?.round ?? 0) < 2);
  const [follow, setFollow] = useState(stage.rig.follow);

  const s = d.state;
  const { mine } = ss;
  const watching = ss.watchOnly;
  const unset = ss.started ? -1 : mine.find((i) => !ss.file.setups[i]) ?? -1;
  const idle = !d.busy && !d.held && d.pending === 0;
  const turnSeat = s ? s.turn : -1;
  const human = !!s && s.winner === -1 && mine.includes(turnSeat) && !s.seats[turnSeat]!.bot;
  const actor = unset >= 0 ? unset : human && idle ? turnSeat : viewer;
  const needPass = mine.length > 1 && actor >= 0 && passed !== actor && (unset >= 0 || (human && idle));
  const myTurn = human && idle && !needPass;
  const nextSeat = !ss.started ? ss.file.setups.findIndex((x) => !x) : ss.state!.winner !== -1 ? -1 : ss.state!.turn;
  const online = new Set([...ss.peers.values()].flat());

  useEffect(() => { if (actor >= 0 && actor !== viewer) setViewer(actor); }, [actor]);
  const seat = viewer;
  useEffect(() => {
    stage.setViewers(mine);
    stage.viewFrom(seat >= 0 ? ss.file.cfg.seats[seat]!.faction : 2);
  }, [seat, !!s]);
  // A new turn starts with the first hero who can do something.
  useEffect(() => {
    setMode(NONE); setAimed(-1);
    if (myTurn && s) {
      const team = living(s, s.turn).filter((x) => canAct(s, x));
      const first = (team.find((x) => x.id === s.active) ?? team.find((x) => x.id === sel) ?? team[0])?.id ?? -1;
      setSel(first);
      if (stage.rig.small) stage.goToHero(first);
    } else if (!human && !watching) setSel(-1);
  }, [myTurn, turnSeat]);
  // Offer to send the turn as soon as it is somebody else's.
  useEffect(() => {
    if (!acted.current || !idle || nextSeat < 0) return;
    const local = mine.includes(nextSeat);
    if (local || ss.file.cfg.seats[nextSeat]?.bot) return;
    acted.current = false;
    if (!online.has(nextSeat)) setBox('share');
  }, [idle, nextSeat, ss.file]);

  /** Selects a hero and makes sure the player can see it. */
  const pick = (h: number, go = false) => { sound.click(); setLooking(-1); setMode(NONE); setAimed(-1); setSel(h); if (go || stage.rig.small) stage.goToHero(h, go); };

  // Labels on the board for what this player has to do.
  useEffect(() => {
    const me = s && seat >= 0 && !needPass && s.winner === -1 ? s.seats[seat]! : null;
    const base = me ? BASES[me.faction] : undefined;
    if (!s || !me || me.out || base === undefined) { stage.showGoals([]); return; }
    const done = goalsHome(s, seat);
    const list = [{ item: -1, sq: base, text: 'Home', color: FACTIONS[me.faction]!.color }];
    for (const [team, ok, text] of [[me.goal, done.goal, 'Steal this'], [me.faction, done.own, 'Get this back']] as const) {
      const f = s.items.find((i) => i.kind === 'flag' && i.team === team);
      if (f && !ok && !(f.holder >= 0 && s.heroes[f.holder]!.seat === seat)) list.push({ item: f.uid, sq: f.sq, text, color: FACTIONS[team]!.color });
    }
    stage.showGoals(list);
  }, [s, seat, needPass]);

  const act = (a: Action) => {
    setLooking(-1); setMode(NONE); setAimed(-1);
    if (a.a === 'end') acted.current = true;
    try { ss.act(a); } catch (e) { toast((e as Error).message); }
  };

  const hero = s && sel >= 0 ? s.heroes[sel] ?? null : null;
  const live = !!s && !!hero && myTurn && canAct(s, hero);
  const reach = useMemo(() => (s && hero && live ? reachable(s, hero) : new Map<Sq, Sq[]>()), [s, hero, live]);
  const src = s && hero && live && mode.k === 'card' ? sources(s, hero).find((x) => x.uid === mode.uid) ?? null : null;
  const goals = useMemo(() => (s && hero && src ? targets(s, hero, src) : []), [s, hero, src]);
  const fists = useMemo(() => (s && hero && live && mode.k === 'none' ? targets(s, hero, basicStrike(s, hero)) : []), [s, hero, live, mode]);
  useEffect(() => { if (hero && src && stage.rig.small) stage.goToAll([hero.sq, ...goals]); }, [src?.uid, hero?.id]);
  // Touch screens cannot hover, so the first tap aims and the second one fires.
  const only = src && goals.length === 1 && src.strike.aim === 'around-me' ? goals[0]! : -1;
  const focus = aimed >= 0 ? aimed : only >= 0 ? only : hover;

  useEffect(() => {
    const squares = new Map<Sq, Tint>();
    const note = new Map<number, string>();
    let aim: Sq[] = [];
    if (s && hero && live) {
      if (src) {
        const kind = src.strike.aim === 'ally' ? HELP : src.strike.aim === 'open-square' ? MOVE : HIT;
        for (const q of goals) squares.set(q, kind);
        if (goals.includes(focus)) for (const q of footprint(s, hero, src.strike, focus)) if (q !== hero.sq || src.strike.aim !== 'around-me') squares.set(q, BLAST);
        if (kind === HIT && src.strike.aim !== 'throw') aim = goals.filter((q) => q !== hero.sq);
        for (const v of living(s)) {
          const inReach = goals.includes(v.sq) || (goals.includes(focus) && footprint(s, hero, src.strike, focus).includes(v.sq));
          if (v.id !== hero.id && inReach && kind === HIT && src.strike.toHit > 1) note.set(v.id, `${Math.max(1, rollNeeded(s, hero, v, src.strike))}+`);
        }
      } else if (mode.k === 'give') for (const v of neighbors(s, hero)) squares.set(v.sq, HELP);
      else {
        for (const q of reach.keys()) squares.set(q, MOVE);
        const path = reach.get(focus);
        if (path) for (const q of path) squares.set(q, [0.75, 0.88, 1, 1]);
        for (const q of fists) { squares.set(q, HIT); const v = heroAt(s, q)!; note.set(v.id, `${Math.max(1, rollNeeded(s, hero, v, basicStrike(s, hero).strike))}+`); }
        aim = fists;
      }
    }
    stage.mark({ aiming: !!src, targeting: !!src || mode.k === 'give', squares, aim, prefer: squares.keys(), selected: d.busy ? s?.active ?? -1 : sel, notes: note });
  }, [s, hero, live, src, goals, focus, reach, fists, mode, sel, d.busy]);

  const fire = (q: Sq) => { if (hero && src) act({ a: 'strike', h: hero.id, c: src.uid, t: q }); };
  hub.hover = (q) => { if (q !== hover) setHover(q); };
  /** The things that lie in a square, unless a hero stands on them. */
  const lying = (q: Sq) => (s && q >= 0 && !heroAt(s, q) ? itemsAt(s, q) : []);
  const found = src || mode.k === 'give' ? [] : lying(looking);
  /** Opens a hero’s cards while the computers play. Pressing the same hero again closes them. */
  const peek = (h: number, go = false) => { if (h === sel) { sound.click(); setSel(-1); } else pick(h, go); };
  // A card or a roll goes first, unless the game is paused. Then there is time to look around.
  const reading = found.length > 0 && ((!show && !roll) || d.still);
  hub.tap = (q, h) => {
    // The first tap on a square with things in it shows what they are. The second one goes there.
    if (h < 0 && !src && mode.k !== 'give' && q !== looking && lying(q).length) { sound.click(); setLooking(q); return true; }
    const shut = found.length > 0;
    setLooking(-1);
    return play(q, h) || shut;
  };
  const play = (q: Sq, h: number): boolean => {
    if (watching) { if (h >= 0) peek(h); return h >= 0; }
    if (d.busy) return false;
    if (!live || !hero || !s) { if (h >= 0) pick(h); return h >= 0; }
    if (src) {
      if (goals.includes(q)) {
        if (noHover() && aimed !== q && (src.strike.area > 1 || src.strike.wall || src.strike.fog)) setAimed(q);
        else fire(q);
      } else if (h >= 0 && s.heroes[h]!.seat === s.turn) pick(h); else { setMode(NONE); setAimed(-1); }
      return true;
    }
    if (mode.k === 'give') {
      const v = heroAt(s, q);
      if (v && neighbors(s, hero).includes(v)) act({ a: 'give', h: hero.id, i: mode.item, to: v.id }); else setMode(NONE);
      return true;
    }
    if (fists.includes(q)) { act({ a: 'strike', h: hero.id, c: -1, t: q }); return true; }
    const path = reach.get(q);
    if (path) { act({ a: 'move', h: hero.id, path }); return true; }
    if (h >= 0) pick(h);
    return h >= 0;
  };

  useEffect(() => {
    const { rig } = stage;
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const team = s && seat >= 0 ? s.heroes.filter((h) => h.seat === seat) : [];
      const n = Number(e.key);
      if (n >= 1 && n <= 3 && team[n - 1]?.state === 'in') pick(team[n - 1]!.id);
      else if (e.key === 'Escape') { setLooking(-1); setMode(NONE); setAimed(-1); if (watching) setSel(-1); }
      // A focused button already answers to the space bar.
      else if (e.key === ' ' && d.watching && !(e.target instanceof HTMLElement && e.target.closest('button'))) d.pause(!d.paused);
      else if (e.key === 'n' && d.watching) d.next();
      else if (e.key === 'ArrowLeft') rig.slideBy(-0.3, 0);
      else if (e.key === 'ArrowRight') rig.slideBy(0.3, 0);
      else if (e.key === 'ArrowUp') rig.slideBy(0, -0.3);
      else if (e.key === 'ArrowDown') rig.slideBy(0, 0.3);
      else if (e.key === '[') rig.turnBy(-Math.PI / 8);
      else if (e.key === ']') rig.turnBy(Math.PI / 8);
      else if (e.key === '+' || e.key === '=') rig.zoomBy(0.86);
      else if (e.key === '-') rig.zoomBy(1.16);
      else if (e.key === '0') rig.showAll(true);
      else if (e.key === 'u') ss.undo();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [s, seat]);

  // Keep the board in the part of the screen the panels leave open.
  useEffect(() => {
    const fit = () => {
      // Upright, the panel is at the bottom. On a phone on its side, it stands on the right.
      const side = small && innerWidth > innerHeight;
      const bottom = side ? 0 : panel.current?.offsetHeight ?? 0;
      const right = side ? panel.current?.offsetWidth ?? 0 : small ? 0 : 56;
      const bar = (small ? top.current : top.current?.firstElementChild) as HTMLElement | null;
      // Rolls show up right above the panel. Leave them some room.
      stage.setInsets({ top: (bar?.offsetHeight ?? 0) + (small ? 12 : 22), right, bottom: bottom + (d.busy ? (small ? 96 : 80) : 0) });
      document.documentElement.style.setProperty('--panel', `${bottom}px`);
    };
    const ro = new ResizeObserver(fit);
    if (top.current) ro.observe(top.current);
    if (panel.current) ro.observe(panel.current);
    fit();
    return () => { ro.disconnect(); stage.setInsets({ top: 0, bottom: 0, right: 0 }); };
  }, [!!s, needPass, unset, small, d.busy]);

  if (needPass) {
    const x = ss.file.cfg.seats[actor]!;
    return <section class="page pass" style={teamStyle(x.faction)}><h1>Pass it to {x.name}</h1><p>{FACTIONS[x.faction]!.name}, it’s your turn. Everyone else, look away.</p><div class="row"><Button look="main" onClick={() => { setPassed(actor); setViewer(actor); }}>I’m {x.name}</Button><Button look="quiet" onClick={onLeave}>Leave</Button></div></section>;
  }
  if (unset >= 0) {
    return <SetupScreen key={unset} cfg={ss.file.cfg} seat={unset} onLeave={onLeave} onDone={(x) => { acted.current = true; try { ss.setUp(unset, x); } catch (e) { toast((e as Error).message); } }} />;
  }
  const waitName = nextSeat >= 0 ? ss.file.cfg.seats[nextSeat]?.name ?? '' : '';
  const shareNow = nextSeat >= 0 && !mine.includes(nextSeat) && !ss.file.cfg.seats[nextSeat]?.bot && !online.has(nextSeat) && idle;
  const over = !!s && s.winner !== -1 && idle;
  const allowed = src ? goals : mode.k === 'none' ? [...reach.keys()] : [];
  return (
    <>
      <div class="hud-top" ref={top}>
        {s && <Roster s={s} sel={sel} online={online} mine={mine} onPick={(h) => { if (watching) peek(h, true); else if (d.busy) stage.goToHero(h, true); else pick(h, true); }} />}
        <div class="bar">
          <div class="tools">
            {ss.live !== 'off' && <button type="button" class={`live-dot ${ss.live}`} onClick={() => setBox('menu')}>{ss.live === 'on' ? 'Live' : 'Waiting'}</button>}
            {d.busy && !watching && <Tool n="fast-forward-button" label="Skip ahead" onClick={() => d.skip()} />}
            <Tool n="scroll-unfurled" label="What happened" onClick={() => setBox(box === 'log' ? null : 'log')} on={box === 'log'} />
            {!small && <Tool n="rule-book" label="How to play" onClick={() => setBox('rules')} />}
            <Tool n="hamburger-menu" label="Menu" onClick={() => setBox('menu')} />
          </div>
          {s && <ViewTools stage={stage} s={s} sel={sel} seat={seat} map={!(small && src)} />}
        </div>
      </div>
      {!s && (
        <section class="page wait"><h1>{ss.file.cfg.seats.filter((_, i) => !ss.file.setups[i]).map((x) => x.name).join(' and ')} still {ss.file.setups.filter((x) => !x).length > 1 ? 'need' : 'needs'} to set up</h1>
          <p>Your team is ready. The game starts when everyone has picked their powers.</p>
          <div class="row"><Button look="main" icon="envelope" onClick={() => setBox('share')}>Invite them</Button><Button look="quiet" onClick={onLeave}>Back to the title</Button></div>
          <LivePanel s={ss} toast={toast} />
        </section>
      )}
      {s && (show || roll || found.length > 0) && (
        <div class="above">
          {reading && <Found items={found} sq={looking} go={hero && live && reach.has(looking) ? hero.name : ''} onGo={() => act({ a: 'move', h: hero!.id, path: reach.get(looking)! })} onClose={() => setLooking(-1)} />}
          {show && !reading && <div class={`cardshow ${show.how}`} key={show.card + show.hero + show.how} style={teamStyle(s.seats[(s.heroes[show.hero] ?? s.heroes[0]!).seat]?.faction ?? 4)}>
            <span class="by">{s.heroes[show.hero]?.name ?? ''} {{ used: 'uses', revealed: 'turns over', gained: 'learns' }[show.how]}</span><CardFace card={cardOf(show.card)} />
          </div>}
          {roll && <DiceReadout roll={roll} s={s} still={d.still} />}
        </div>
      )}
      {d.held && s && (
        <section class="recap"><h2>While you were away</h2><p>{d.pending} {d.pending === 1 ? 'thing' : 'things'} happened since you last looked.</p>
          {ss.file.notes.filter((n) => n.at >= ss.seen && !mine.includes(n.seat)).map((n, i) => <blockquote key={i}>{n.text}</blockquote>)}
          <div class="row"><Button look="main" onClick={() => d.release()}>Watch it</Button><Button look="quiet" onClick={() => d.skip()}>Skip to now</Button></div></section>
      )}
      {box === 'log' && <aside class="log" aria-label="What happened"><ol ref={(el) => { if (el) el.scrollTop = el.scrollHeight; }}>{d.log.slice(-160).map((l, i) => <li key={i} class={l.kind} style={l.seat >= 0 && s?.seats[l.seat] ? teamStyle(s.seats[l.seat]!.faction) : undefined}>{l.text}</li>)}</ol></aside>}
      {s && !d.held && (
        <div class="hud-bottom" ref={panel}>
          {tour && !over && seat >= 0 && <Guide s={s} seat={seat} sel={sel} stage={stage} myTurn={myTurn} onDone={() => setTour(false)} />}
          {over && closing ? <Ending s={s} onClose={() => setClosing(false)} onRematch={onRematch} onShare={ss.file.cfg.seats.some((x, i) => !x.bot && !mine.includes(i)) ? () => setBox('share') : null} onLeave={onLeave} /> : (
            <Panel s={s} hero={d.busy && !watching ? null : hero} seat={seat} myTurn={myTurn} mode={mode} setMode={(m) => { setMode(m); setAimed(-1); }} act={act} undo={() => ss.undo()} canUndo={myTurn && ss.canUndo} pick={(h) => pick(h)} small={small}
              watch={watching ? { bar: d.watching && !over && <WatchBar d={d} />, close: () => setSel(-1), text: d.now.map((l) => l.text).join(' ') } : null}
              show={(at) => { if (at.hero !== undefined) stage.goToHero(at.hero, true); else stage.goToSquare(at.sq); }}
              waiting={over ? 'The game is over' : watching ? `Round ${s.round}, ${s.seats[s.turn]!.name}` : d.busy ? (s.seats[s.turn]!.name === 'You' ? 'Your turn' : `${s.seats[s.turn]!.name}, playing now`) : myTurn ? 'Pick a hero' : waitName ? `Waiting for ${waitName}` : ''}
              confirm={src && (only >= 0 || aimed >= 0) ? 'Do it' : null} onConfirm={() => fire(only >= 0 ? only : aimed)} onSend={shareNow ? () => setBox('share') : null} />
          )}
          {live && allowed.length > 0 && (
            <ul class="keys" aria-label="Squares you can choose">{allowed.map((q) => { const v = heroAt(s, q); return <li key={q}><button type="button" onFocus={() => setHover(q)} onClick={() => (src ? fire(q) : act({ a: 'move', h: hero!.id, path: reach.get(q)! }))}>{src ? 'Aim at' : 'Move to'} {v ? `${v.name} on ` : ''}{sqName(q)}</button></li>; })}</ul>
          )}
        </div>
      )}
      {box === 'share' && <ShareBox s={ss} next={nextSeat} toast={toast} onClose={() => setBox(null)} />}
      {box === 'menu' && (
        <Dialog title="Menu" onClose={() => setBox(null)}>
          <div class="ways">
            <Button icon={mute ? 'speaker-off' : 'speaker'} pressed={!mute} onClick={() => { setMuted(!mute); setMute(!mute); }}>{mute ? 'Sound is off' : 'Sound is on'}</Button>
            {d.watching && !over && <Button icon="fast-forward-button" onClick={() => { setBox(null); d.finish(); }}>Skip to the end</Button>}
            {!watching && <Button icon="fast-forward-button" pressed={fast} onClick={() => { stage.clock.speed = fast ? 1 : 2; setFast(!fast); }}>{fast ? 'Fast animation' : 'Normal animation'}</Button>}
            <Button icon="video-camera" pressed={follow} onClick={() => { stage.rig.follow = !follow; setFollow(!follow); }}>{follow ? 'Camera follows the action' : 'Camera stays put'}</Button>
            <Button icon="jester-hat" onClick={() => setBox('looks')}>Change the look</Button>
            <Button icon="rule-book" onClick={() => setBox('rules')}>How to play</Button>
            {s && seat >= 0 && !over && <Button icon="hand" onClick={() => { setTour(false); setTimeout(() => setTour(true)); setBox(null); }}>Show me how</Button>}
            <Button icon="card-pick" onClick={() => setBox('cards')}>See all cards</Button>
            {!watching && <Button icon="envelope" onClick={() => setBox('share')}>Send the game</Button>}
          </div>
          {!watching && <><h3>Play it live</h3><LivePanel s={ss} toast={toast} /></>}
          {s && s.winner === -1 && !watching && <>
            <h3>Somebody missing?</h3><p>Let the computer play for them. They can take over again later.</p>
            <div class="ways">{s.seats.slice(0, ss.file.cfg.seats.length).map((x, i) => (ss.file.cfg.seats[i]!.bot ? null : <Button small key={i} disabled={!idle} onClick={() => { act({ a: 'bot', s: i, on: !x.bot }); setBox(null); }}>{x.name === 'You' ? (x.bot ? 'Let me play again' : 'Play for me') : x.bot ? `Give ${x.name} back` : `Play for ${x.name}`}</Button>))}</div>
          </>}
          <h3>Leave</h3><p>The game is saved on this device{hasLink() ? '' : ' while your browser keeps it'}.</p><Button look="quiet" icon="house" onClick={onLeave}>Back to the title</Button>
        </Dialog>
      )}
    </>
  );
}

/** What lies in a square of the board. */
function Found({ items, sq, go, onGo, onClose }: { items: Item[]; sq: Sq; go: string; onGo: () => void; onClose: () => void }) {
  return (
    <section class="found" aria-label={`On ${sqName(sq)}`}>
      <header><b>On {sqName(sq)}</b>{items.length > 1 && <small>{items.length} things</small>}</header>
      <ul>{items.map((i) => (
        <li key={i.uid}>{i.kind === 'gadget' ? <CardFace card={cardOf(i.card)} uses={i.uses} /> : (
          <span class="face flagface" style={teamStyle(i.team)}><span class="art"><span class="flag" /></span><span class="name">{FACTIONS[i.team]!.name} flag</span></span>
        )}</li>
      ))}</ul>
      <div class="row">{go && <Button small look="main" onClick={onGo}>Move {go} here</Button>}<Button small onClick={onClose}>Close</Button></div>
    </section>
  );
}

function Ending({ s, onClose, onRematch, onShare, onLeave }: { s: State; onClose: () => void; onRematch: () => void; onShare: (() => void) | null; onLeave: () => void }) {
  const w = s.winner >= 0 ? s.seats[s.winner]! : null;
  const a = s.awards;
  const tricky = Object.entries(a.tricks).sort(([, x], [, y]) => y.length - x.length)[0];
  const who = (id: number) => { const h = s.heroes[id]!; return { name: h.name, f: s.seats[h.seat]!.faction }; };
  const list = [
    a.firstKill >= 0 && { t: 'First knockout', ...who(a.firstKill), d: '' },
    a.firstDeath >= 0 && { t: 'First one out', ...who(a.firstDeath), d: '' },
    a.topHero >= 0 && { t: 'Biggest hit', ...who(a.topHero), d: `${a.topDamage} damage${a.topCard ? ` with ${cardOf(a.topCard).name}` : ''}` },
    tricky && tricky[1].length > 1 && { t: 'Bag of tricks', ...who(Number(tricky[0])), d: `${tricky[1].length} different cards used` },
  ].filter((x) => !!x);
  return (
    <section class="ending panel" style={w ? teamStyle(w.faction) : undefined}>
      <h1>{w ? (w.name === 'You' || w.name === FACTIONS[w.faction]!.name ? `${w.name} win!` : `${w.name} wins!`) : 'It’s a draw'}</h1>
      <p>{s.winWhy === 'flags' && w ? `${FACTIONS[w.faction]!.name} got their own flag and the ${FACTIONS[w.goal]!.name} flag home in round ${s.round}.` : s.winWhy === 'last' ? `Last team standing, in round ${s.round}.` : 'Nobody made it.'}</p>
      <ul class="awards">{list.map((x) => <li key={x.t} style={teamStyle(x.f)}><Icon n="trophy" /><span><small>{x.t}</small><b>{x.name}</b>{x.d && <small>{x.d}</small>}</span></li>)}</ul>
      <p class="secrets">{s.seats.filter((x) => x.faction !== 4).map((x) => <span key={x.faction} style={teamStyle(x.faction)}><Shape idx={0} />{x.name} wanted the <b>{FACTIONS[x.goal]!.name}</b> flag.</span>)}</p>
      <div class="row"><Button look="main" onClick={onRematch}>Play again</Button>{onShare && <Button icon="envelope" onClick={onShare}>Show the others</Button>}<Button onClick={onClose}>Look at the board</Button><Button look="quiet" onClick={onLeave}>Title</Button></div>
    </section>
  );
}

