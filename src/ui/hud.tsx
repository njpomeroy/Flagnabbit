import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Card } from '../deck/schema';
import { FACTIONS } from '../engine/factions';
import {
  affordable, canCarry, canLeap, canPick, cardOf, factionOf, goalsHome, heldBy, living, neighbors, sources, stepsLeft, targets, canAct, type Source,
} from '../engine/rules';
import { BASES } from '../engine/board';
import type { Action, Hero, Item, State } from '../engine/types';
import { sound } from '../view/sound';
import { CardBack, CardFace, Facts, Icon, Shape, cardLook, damageText, teamStyle, Button } from './parts';

export type Mode = { k: 'none' } | { k: 'card'; uid: number } | { k: 'give'; item: number };
export const NONE: Mode = { k: 'none' };
/** Something on the board that the camera can go to. */
export type Spot = { sq: number; hero?: number };

const SMALL = '(max-width: 760px), (max-height: 480px)';
/** True on phones. The style sheet uses the same rule. */
export function useSmall() {
  const [small, set] = useState(() => matchMedia(SMALL).matches);
  useEffect(() => { const q = matchMedia(SMALL); const on = () => set(q.matches); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, []);
  return small;
}

export function Roster({ s, sel, online, mine, onPick }: { s: State; sel: number; online: Set<number>; mine: number[]; onPick: (h: number) => void }) {
  return (
    <ol class={`roster of${s.seats.length}`} aria-label="Teams">
      {s.seats.map((x, i) => (
        <li key={i} class={`${s.turn === i && s.winner === -1 ? 'now' : ''} ${x.out ? 'out' : ''}`} style={teamStyle(x.faction)} aria-current={s.turn === i ? 'step' : undefined}>
          <span class="who"><span title={x.name}>{x.name}</span>{x.bot && x.faction !== 4 && <Icon n="robot-golem" title="Computer" />}{online.has(i) && <em title="Online now">live</em>}{mine.includes(i) && x.name !== 'You' && <em>you</em>}</span>
          <span class="squad">
            {s.heroes.filter((h) => h.seat === i).map((h) => (
              <button type="button" key={h.id} class={`${sel === h.id ? 'sel' : ''} ${h.state}`} aria-label={`${h.name}, ${h.state === 'in' ? `${h.hp} hit points` : 'out'}`} title={h.name} onClick={() => onPick(h.id)}>
                <Shape idx={h.idx} /><b>{h.state === 'in' ? h.hp : <Icon n="skull-crossed-bones" />}</b>
              </button>
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** What to bring home. Pressing a part shows it on the board. */
function Goal({ s, seat, show }: { s: State; seat: number; show: (at: Spot) => void }) {
  const me = s.seats[seat]!;
  const base = BASES[me.faction];
  if (base === undefined) return null;
  const home = goalsHome(s, seat);
  const chip = (team: number, ok: boolean) => {
    const f = s.items.find((i) => i.kind === 'flag' && i.team === team);
    if (!f) return null;
    const h = f.holder >= 0 ? s.heroes[f.holder]! : null;
    const where = ok ? 'home' : h ? (h.seat === seat ? `with ${h.name}` : `${h.name} has it`) : f.sq === BASES[team] ? 'at their base' : 'lying around';
    return (
      <button type="button" key={team} style={teamStyle(team)} class={ok ? 'ok' : ''} title={`${FACTIONS[team]!.name} flag, ${where}. Show it on the board`} onClick={() => { sound.click(); show(h ? { sq: h.sq, hero: h.id } : { sq: f.sq }); }}>
        <span class="flag" /><span><i>{FACTIONS[team]!.name} flag: </i>{where}</span>
      </button>
    );
  };
  return (
    <div class="goal">
      <button type="button" style={teamStyle(me.faction)} title="Show your base on the board" onClick={() => { sound.click(); show({ sq: base }); }}>Bring home</button>
      {chip(me.goal, home.goal)}{chip(me.faction, home.own)}
    </div>
  );
}

const usable = (s: State, h: Hero, src: Source) => affordable(h, src) && targets(s, h, src).length > 0;
/** Why a card cannot be used at the moment. */
function whyNot(s: State, h: Hero, src: Source): string {
  if (src.own?.uses === 0) return 'Used up';
  if (!canAct(s, h)) return s.turn === h.seat ? 'Finished' : 'Not their turn';
  if (src.strike.cost === 'move' && (h.moveOver || h.steps > 0)) return 'Already moved';
  if (src.strike.cost === 'strike' && h.strikesLeft < 1) return 'No strike left';
  return usable(s, h, src) ? 'Ready' : 'Nobody in reach';
}

export interface PanelProps {
  s: State; hero: Hero | null; seat: number; myTurn: boolean; mode: Mode; waiting: string; canUndo: boolean; confirm: string | null;
  setMode: (m: Mode) => void; act: (a: Action) => void; undo: () => void; onSend: (() => void) | null; onConfirm: () => void; pick: (h: number) => void;
  small: boolean; show: (at: Spot) => void;
  /** The buttons for somebody who only watches, and what is happening. Whoever watches sees every card. */
  watch?: { bar: ComponentChildren; text: string; close: () => void } | null;
}
export function Panel(p: PanelProps) {
  const { s, hero: h, mode, myTurn } = p;
  const own = !!h && h.seat === p.seat;
  const live = !!h && myTurn && canAct(s, h);
  const cards = h ? [...h.powers.map((o) => ({ o, item: null as Item | null })), ...heldBy(s, h.id).filter((i) => i.kind === 'gadget').map((i) => ({ o: i as Hero['powers'][number], item: i }))] : [];
  const src = h ? sources(s, h) : [];
  const picks = h && live ? canPick(s, h) : [];
  const [taking, setTaking] = useState(-1);
  const takes = h && live && h.strikesLeft > 0 && canCarry(s, h) ? neighbors(s, h).flatMap((v) => heldBy(s, v.id).map((i) => [v, i] as const)) : [];
  const ready = myTurn ? living(s, s.turn).filter((x) => canAct(s, x) && (stepsLeft(s, x) > 0 || x.strikesLeft > 0)).length : 0;
  const label = (i: Item) => (i.kind === 'flag' ? `${FACTIONS[i.team]!.name} flag` : cardOf(i.card).name);
  const other = h && s.active >= 0 && s.active !== h.id && live ? s.heroes[s.active]! : null;
  const chosen = mode.k === 'card' ? src.find((x) => x.uid === mode.uid) : null;
  // On a phone, a card that cannot be used opens to be read.
  const [peek, setPeek] = useState<number | null>(null);
  useEffect(() => setPeek(null), [h?.id, mode, s]);
  const mates = h && mode.k === 'give' ? neighbors(s, h).filter((v) => canCarry(s, v)) : [];
  return (
    <section class="panel" style={h ? teamStyle(s.seats[h.seat]!.faction) : undefined} aria-label="Hero">
      <div class="top">
        {h ? (
          <div class="hero">
            <Shape idx={h.idx} />
            <h2>{h.name}</h2>
            <span class="hp" title="Hit points"><Icon n="hearts" />{h.hp}<small>/{h.maxHp}</small></span>
            {live && <span title="Squares left to move"><Icon n="footsteps" />{stepsLeft(s, h)}</span>}
            {live && <span title="Strikes left"><Icon n="punch" />{h.strikesLeft}</span>}
            {h.stunBy >= 0 && <em>Stunned</em>}{h.bleed > 0 && <em>Bleeding</em>}{h.weak > 0 && <em>Weakened</em>}{h.rage > 0 && <em>Furious</em>}
            {h.state !== 'in' && <em>Out</em>}{own && myTurn && h.done && h.state === 'in' && <em class="dim">Finished</em>}
            {p.watch && <Button small onClick={p.watch.close}>Close</Button>}
          </div>
        ) : <div class="hero"><h2 class="wait">{p.waiting}</h2></div>}
        {p.seat >= 0 && <Goal s={s} seat={p.seat} show={p.show} />}
        <div class={p.watch ? 'turn watched' : 'turn'}>
          {p.watch?.bar}
          {myTurn && p.canUndo && <Button small look="quiet" icon="anticlockwise-rotation" onClick={p.undo}>Undo</Button>}
          {p.onSend && <Button look="main" icon="envelope" onClick={p.onSend}>Send the turn</Button>}
          {myTurn && <Button look={ready ? 'plain' : 'main'} onClick={() => p.act({ a: 'end' })}>End turn{ready > 0 && <span class="long">, {ready} still ready</span>}</Button>}
        </div>
      </div>
      {p.watch && !h && <p class="happening">{p.watch.text}</p>}

      {h && p.small && (chosen || peek !== null) && mode.k !== 'give' ? (
        <Reading p={p} h={h} src={src} uid={chosen ? chosen.uid : peek!} aiming={!!chosen} live={live} onClose={() => { setPeek(null); p.setMode(NONE); }} />
      ) : h && (chosen || mode.k === 'give') ? (
        <div class="aim">
          <div>
            <b>{chosen ? chosen.card?.name ?? 'Bare hands' : 'Pass it on'}</b>
            <span>{chosen ? chosen.card?.rules ?? `${damageText(chosen.strike)} hard damage on ${chosen.strike.toHit}+ to someone next to you.` : 'Pick a teammate next to you.'}</span>
          </div>
          {mode.k === 'give' && mates.map((v) => <Button key={v.id} onClick={() => p.act({ a: 'give', h: h.id, i: mode.item, to: v.id })}>{v.name}</Button>)}
          {p.confirm && <Button look="main" icon="punch" onClick={p.onConfirm}>{p.confirm}</Button>}
          {chosen && !p.confirm && <span class="hint">Pick a glowing square.</span>}
          <Button look="quiet" onClick={() => p.setMode(NONE)}>Cancel</Button>
        </div>
      ) : h && h.state === 'in' && (
        <div class="play">
          {p.small ? (
            <div class="tiles" role="group" aria-label="Cards">
              {src.slice(0, 1).map((x) => <Tile key="fist" look="strike" icon="punch" name="Bare hands" can={live && usable(s, h, x)} onClick={() => (live && usable(s, h, x) ? p.setMode({ k: 'card', uid: -1 }) : setPeek(-1))} />)}
              {cards.map(({ o }) => {
                const card = (own || o.revealed || s.cfg.openHands || !!p.watch) && o.card ? cardOf(o.card) : null;
                const use = src.find((x) => x.uid === o.uid);
                const can = !!use && live && usable(s, h, use);
                return <Tile key={o.uid} look={card ? cardLook(card) : 'secret'} icon={card?.icon ?? 'uncertainty'} name={card?.name ?? 'Face down'} can={can} spent={o.spent || o.uses === 0} onClick={() => (can ? p.setMode({ k: 'card', uid: o.uid }) : setPeek(o.uid))} />;
              })}
              {heldBy(s, h.id).filter((i) => i.kind === 'flag').map((i) => <Tile key={i.uid} look="flagtile" team={i.team} name={label(i)} can={false} onClick={() => setPeek(i.uid)} />)}
              {live && canLeap(s, h) && <Tile look="leap" icon="falling" name="Jump off" can={false} onClick={() => setPeek(LEAP)} />}
            </div>
          ) : <div class="hand" role="list">
            {src.slice(0, 1).map((x) => {
              const can = live && usable(s, h, x);
              return (
                <div role="listitem" key="fist" class={`card ${can ? 'can' : ''}`}>
                  <span class="state">{can ? 'Ready' : whyNot(s, h, x)}</span>
                  <button type="button" disabled={!can} onClick={() => p.setMode({ k: 'card', uid: -1 })}>
                    <span class="face strike"><span class="art"><Icon n="punch" /></span><span class="name">Bare hands</span>
                      <span class="rules">{damageText(x.strike)} hard damage to someone next to you.</span>
                      <span class="facts"><b>{x.strike.toHit}+</b><b class="hard">{damageText(x.strike)} hard</b><i>{x.strike.range > 1 ? `Touch, ${x.strike.range}` : 'Touch'}</i></span></span>
                  </button>
                </div>
              );
            })}
            {cards.map(({ o, item }) => {
              const seen = own || o.revealed || s.cfg.openHands || !!p.watch;
              const card: Card | null = seen && o.card ? cardOf(o.card) : null;
              const use = src.find((x) => x.uid === o.uid);
              const can = !!use && live && usable(s, h, use);
              return (
                <div role="listitem" class={`card ${can ? 'can' : ''} ${o.spent ? 'spent' : ''}`} key={o.uid}>
                  <span class="state">{!card ? 'Secret' : can ? 'Ready' : card.secret && !o.revealed && !s.cfg.openHands ? 'Face down for the others' : use ? whyNot(s, h, use) : card.secret ? (o.spent ? 'Already used' : 'Waiting to happen') : 'Always on'}</span>
                  {!card ? <CardBack /> : use && live
                    ? <button type="button" disabled={!can} onClick={() => p.setMode({ k: 'card', uid: o.uid })}><CardFace card={card} uses={o.uses} /></button>
                    : <CardFace card={card} uses={o.uses} />}
                  {item && live && <Carry item={item} h={h} p={p} />}
                </div>
              );
            })}
            {heldBy(s, h.id).filter((i) => i.kind === 'flag').map((i) => (
              <div role="listitem" class="card flagcard" style={teamStyle(i.team)} key={i.uid}>
                <span class="state">Carrying</span>
                <span class="face"><span class="art"><span class="flag" /></span><span class="name">{label(i)}</span></span>
                {live && <Carry item={i} h={h} p={p} />}
              </div>
            ))}
          </div>}
          {live && (
            <div class="more">
              {other && <span class="hint">Acting with {h.name} finishes {other.name}.</span>}
              {picks.map((i) => <Button small look="main" key={i.uid} onClick={() => p.act({ a: 'pick', h: h.id, i: i.uid })}>Pick up {label(i)}</Button>)}
              {takes.length > 0 && (taking === h.id
                ? takes.map(([v, i]) => <Button small key={'t' + i.uid} onClick={() => p.act({ a: 'take', h: h.id, i: i.uid })}>{label(i)} from {v.name}</Button>)
                : <Button small icon="hand" onClick={() => setTaking(h.id)}>Take from a teammate</Button>)}
              {!picks.length && s.items.some((i) => i.holder < 0 && i.sq === h.sq) && <span class="hint">{canCarry(s, h) ? 'Picking up takes a strike.' : `${h.name} can carry ${factionOf(s, h).carry} things. Drop one first.`}</span>}
              {!p.small && canLeap(s, h) && <Button small look="danger" icon="falling" onClick={() => p.act({ a: 'leap', h: h.id })}>Jump off the board</Button>}
            </div>
          )}
        </div>
      )}
      {!h && <div class="more">{p.seat >= 0 && living(s, p.seat).map((x) => <Button small key={x.id} onClick={() => p.pick(x.id)}><Shape idx={x.idx} /> {x.name}</Button>)}</div>}
    </section>
  );
}
/** Stands in for a card number: the way off the board. */
const LEAP = -2;
/** A card on a phone: only its picture and name. */
function Tile({ look, icon, name, can, spent, team, onClick }: { look: string; icon?: string; name: string; can: boolean; spent?: boolean; team?: number; onClick: () => void }) {
  return (
    <button type="button" class={`tile ${look} ${can ? 'can' : ''} ${spent ? 'spent' : ''}`} style={team === undefined ? undefined : teamStyle(team)} aria-label={can ? `${name}, ready` : name} onClick={() => { sound.click(); onClick(); }}>
      <span class="art">{icon ? <Icon n={icon} /> : <span class="flag" />}</span><span class="name">{name}</span>
    </button>
  );
}
/** A phone's close look at one card: what it does, and what to press next. */
function Reading({ p, h, src, uid, aiming, live, onClose }: { p: PanelProps; h: Hero; src: Source[]; uid: number; aiming: boolean; live: boolean; onClose: () => void }) {
  const { s } = p;
  const use = src.find((x) => x.uid === uid);
  const item = heldBy(s, h.id).find((i) => i.uid === uid) ?? null;
  const o = h.powers.find((x) => x.uid === uid);
  const id = o?.card ?? (item?.kind === 'gadget' ? item.card : undefined);
  const seen = h.seat === p.seat || s.cfg.openHands || !!p.watch || !o || o.revealed;
  const card = seen && id ? cardOf(id) : null;
  const flag = item?.kind === 'flag' ? item : null;
  const name = uid === LEAP ? 'Jump off the board' : uid === -1 ? 'Bare hands' : flag ? `${FACTIONS[flag.team]!.name} flag` : card?.name ?? 'Face-down card';
  const text = uid === LEAP ? `${h.name} does not come back. What they carry stays here.` : uid === -1 && use ? `${damageText(use.strike)} hard damage to someone next to you.` : flag ? `${h.name} is carrying it.` : card?.rules ?? 'It turns over the first time it matters.';
  const why = aiming ? '' : flag ? '' : use ? (live && usable(s, h, use) ? '' : whyNot(s, h, use)) : card?.secret ? (o?.spent ? 'Already used' : 'Waiting to happen') : card ? 'Always on' : '';
  return (
    <div class="aim reading">
      <div>
        <b>{name}{why && <small>{why}</small>}</b>
        <span>{text}</span>
        {use && <span class="facts"><Facts st={use.strike} /></span>}
      </div>
      <div class="row">
        {p.confirm && <Button look="main" icon="punch" onClick={p.onConfirm}>{p.confirm}</Button>}
        {aiming && !p.confirm && <span class="hint">Tap a {use?.strike.aim === 'ally' ? 'green' : use?.strike.aim === 'open-square' ? 'blue' : 'red'} square.</span>}
        {uid === LEAP && live && <Button small look="danger" icon="falling" onClick={() => p.act({ a: 'leap', h: h.id })}>Jump</Button>}
        {item && live && <Carry item={item} h={h} p={p} />}
        <Button small onClick={onClose}>{aiming ? 'Cancel' : 'Close'}</Button>
      </div>
    </div>
  );
}
function Carry({ item, h, p }: { item: Item; h: Hero; p: PanelProps }) {
  const mates = neighbors(p.s, h).some((v) => canCarry(p.s, v)) && h.strikesLeft > 0;
  return (
    <span class="carry">
      {mates && <button type="button" onClick={() => p.setMode({ k: 'give', item: item.uid })}>Pass</button>}
      <button type="button" onClick={() => p.act({ a: 'drop', h: h.id, i: item.uid })}>Drop</button>
    </span>
  );
}
