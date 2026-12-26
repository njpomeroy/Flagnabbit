/** Turns events into sentences for the log and the "while you were away" list. */
import { sqName } from '../engine/board';
import { FACTIONS } from '../engine/factions';
import { cardOf } from '../engine/rules';
import type { Ev, State } from '../engine/types';

export interface Line { text: string; seat: number; kind: 'turn' | 'plain' | 'big' }

export function tell(ev: Ev, s: State): Line | null {
  const hero = (id: number) => s.heroes[id]!.name;
  const seatOf = (id: number) => s.heroes[id]!.seat;
  const card = (id: string) => cardOf(id).name;
  const line = (text: string, seat: number, kind: Line['kind'] = 'plain'): Line => ({ text, seat, kind });
  switch (ev.e) {
    case 'turn': return line(`Round ${ev.round}, ${s.seats[ev.seat]!.name}`, ev.seat, 'turn');
    case 'skip': return line(`${s.seats[ev.seat]!.name} can’t do anything this turn.`, ev.seat);
    case 'arrive': return line('The Gatecrasher is here, and brought a plus one.', s.heroes[ev.heroes[0]!]!.seat, 'big');
    case 'move': return line(`${hero(ev.h)} moves to ${sqName(ev.path.at(-1)!)}.`, seatOf(ev.h));
    case 'strike': return ev.card ? line(`${hero(ev.h)} uses ${card(ev.card)}.`, seatOf(ev.h)) : ev.from === ev.to ? null : line(`${hero(ev.h)} takes a swing.`, seatOf(ev.h));
    case 'roll': return line(`${ev.die} against ${hero(ev.v)}: ${ev.hit ? 'hit' : 'miss'}${ev.need > 1 ? ` (needed ${ev.need}+)` : ''}.`, seatOf(ev.h));
    case 'dmg': return line(`${hero(ev.v)} loses ${ev.n}. ${ev.hp > 0 ? `${ev.hp} left.` : ''}`.trim(), seatOf(ev.v));
    case 'heal': return ev.n ? line(`${hero(ev.v)} gets ${ev.n} back.`, seatOf(ev.v)) : line(`${hero(ev.v)} hangs on with 1.`, seatOf(ev.v));
    case 'block': return line({
      immune: `${hero(ev.v)} doesn’t even notice.`, armor: `${hero(ev.v)} shrugs it off.`, dodge: `${hero(ev.v)} dodges.`,
      reflect: `It bounces off ${hero(ev.v)}.`, anchored: `${hero(ev.v)} won’t budge.`, absorb: `${hero(ev.v)} enjoys that.`,
    }[ev.why], seatOf(ev.v));
    case 'stun': return line(`${hero(ev.v)} is stunned.`, seatOf(ev.v));
    case 'status': return line({ bleed: `${hero(ev.v)} is bleeding.`, weak: `${hero(ev.v)} is weakened.`, rage: `${hero(ev.v)} is furious.` }[ev.kind], seatOf(ev.v));
    case 'slide': {
      const to = sqName(ev.to);
      const what = {
        push: `is knocked to ${to}`, pull: `is dragged to ${to}`, swap: `ends up on ${to}`, teleport: `appears on ${to}`, dash: `charges to ${to}`,
        toss: `is thrown to ${to}`, wander: `staggers to ${to}`, home: `goes back to ${to}`, recoil: `slides back to ${to}`,
      }[ev.kind];
      return line(`${hero(ev.v)} ${ev.from === ev.to ? 'has nowhere to go' : what}${ev.crash ? ' and hits something hard' : ''}.`, seatOf(ev.v));
    }
    case 'reveal': return line(`${hero(ev.h)} turns over ${card(ev.card)}!`, seatOf(ev.h), 'big');
    case 'gain': return line(`${hero(ev.h)} learns ${card(ev.card)}.`, seatOf(ev.h));
    case 'die': return line(`${hero(ev.v)} is out.`, seatOf(ev.v), 'big');
    case 'explode': return line(`${hero(ev.v)} explodes.`, seatOf(ev.v), 'big');
    case 'leap': return line(`${hero(ev.h)} jumps off the board.`, seatOf(ev.h), 'big');
    case 'item': {
      const i = s.items.find((x) => x.uid === ev.i);
      if (!i || ev.how === 'spill') return null;
      const what = i.kind === 'flag' ? `the ${FACTIONS[i.team]!.name} flag` : card(i.card);
      if (ev.how === 'spawn') return line(`${what} lands on ${sqName(ev.sq)}.`, -1);
      const who = ev.how === 'drop' ? ev.from : ev.h;
      const verb = { pick: 'picks up', drop: 'puts down', give: 'now has', steal: 'steals' }[ev.how];
      return line(`${who >= 0 ? hero(who) : 'Someone'} ${verb} ${what}.`, who >= 0 ? seatOf(who) : -1, i.kind === 'flag' ? 'big' : 'plain');
    }
    case 'field':
      if (ev.why === 'sprung') return line(`Something slippery on ${sqName(ev.f.sq)}.`, ev.f.seat);
      return ev.add && ev.f.kind === 'crate' ? line(`A mystery crate lands on ${sqName(ev.f.sq)}.`, -1) : null;
    case 'crate': return line(`${hero(ev.h)} opens the crate: ${{ boom: 'it’s a bomb', warp: 'it’s a teleporter', heal: 'it’s full of snacks', gadget: 'it’s a gadget', power: 'it’s a new power' }[ev.result]}.`, seatOf(ev.h), 'big');
    case 'refresh': return line(`${hero(ev.v)} gets to go again.`, seatOf(ev.v));
    case 'bot': return line(`${ev.on ? 'The computer takes over for' : 'A person takes over for'} ${s.seats[ev.seat]!.name}.`, ev.seat);
    case 'out': return line(`${s.seats[ev.seat]!.name} is out of the game.`, ev.seat, 'big');
    case 'win': return line(ev.seat < 0 ? 'Nobody is left. It’s a draw.' : `${s.seats[ev.seat]!.name} wins!`, ev.seat, 'big');
    default: return null;
  }
}
