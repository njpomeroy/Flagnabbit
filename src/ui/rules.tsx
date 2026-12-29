import { cards } from 'virtual:deck';
import { useState } from 'preact/hooks';
import { FACTIONS } from '../engine/factions';
import { CardFace, teamStyle } from './parts';

export function RuleBook() {
  return (
    <div class="book">
      <p class="lead">Get two flags onto your base: your own, and one you secretly picked. Or be the last team standing.</p>
      <h3>Looking around</h3>
      {matchMedia('(hover: none)').matches ? (
        <ul>
          <li><b>Drag</b> with one finger to move the board. What you touch stays under your finger.</li>
          <li><b>Pinch</b> to zoom, <b>twist</b> two fingers to turn, and slide two fingers up or down to tilt.</li>
          <li><b>Double tap</b> the floor to go close, and again to see the whole board.</li>
          <li>Tap a hero in the bar at the top to find them. Tap the small map to go somewhere else.</li>
          <li>Tap a square with <b>things lying in it</b> to see what they are. Tap it again to go there.</li>
        </ul>
      ) : (
        <ul>
          <li><b>Drag</b> to move the board, <b>scroll</b> to zoom to the pointer, and drag with the right button to turn and tilt.</li>
          <li><b>Double click</b> the floor to go close, and again to see the whole board.</li>
          <li>Click a square with <b>things lying in it</b> to see what they are. Click it again to go there.</li>
          <li>Keys: 1, 2 and 3 pick a hero. The arrows move the board, [ and ] turn it, + and - zoom, and 0 shows all of it.</li>
        </ul>
      )}
      <h3>Your turn</h3>
      <p>Each of your three heroes gets one move and one strike, in either order. Finish with one hero before you start the next.</p>
      <ul>
        <li><b>Move</b> up to 2 squares, to any blue one. No diagonals. Walls and heroes are in the way.</li>
        <li><b>Strike</b> with a card or your bare hands. Bare hands need a roll of 4 or more and hit someone next to you for 1 damage.</li>
        <li><b>Pick up, pass or take</b> something instead of striking. Dropping things is free.</li>
        <li>If you move and then strike, the move is over. If you strike first, you can still move after.</li>
      </ul>
      <h3>Carrying</h3>
      <ul>
        <li>A hero can carry 2 things. Flags count.</li>
        <li>You can pass to, or take from, a teammate right next to you.</li>
        <li>A hero that is knocked out drops everything where it stood.</li>
      </ul>
      <h3>Getting hurt</h3>
      <ul>
        <li>Heroes have 6 hit points: the lit pieces around their base, and the number over their head. From straight above, the number is in the corner of the square.</li>
        <li>Damage is hard, sharp, energy or mental. Some cards stop some kinds.</li>
        <li>Bonuses add up first. Doubling comes after.</li>
        <li>Knocked into a wall or the edge of the board: lose 1. Knocked into a hero: nothing happens. Nobody can be pushed off the board.</li>
        <li>You can jump off the edge yourself. You do not come back, but what you carried stays.</li>
        <li>A stunned hero loses its next turn and wakes when the attacker’s turn comes round again.</li>
        <li>If a whole team is stunned for three of its turns in a row, it is out.</li>
      </ul>
      <h3>Tight spots</h3>
      <p>When two walls or heroes touch at a corner, there is no gap between them. Nothing gets through, not even a line strike.</p>
      <h3>Winning with flags</h3>
      <p>Both flags have to be on your base square at once, lying there or held by your hero on it. It does not count while an enemy stands there.</p>
      <h3>Cards</h3>
      <ul>
        <li><b>Powers</b> belong to the hero for good. <b>Gadgets</b> are things: they can be dropped, passed, stolen and picked up.</li>
        <li>Some powers start face down. They turn over by themselves the first time they matter.</li>
      </ul>
      <h3>The teams</h3>
      <div class="teams">{FACTIONS.map((f, i) => <div class="teamline" style={teamStyle(i)} key={f.name}><b>{f.name}</b><span>{i === 4 ? 'Not invited. They show up later and hit everybody.' : `${f.perk}. ${f.powers} ${f.powers === 1 ? 'power' : 'powers'} and ${f.gadgets || 'no'} ${f.gadgets === 1 ? 'gadget' : 'gadgets'} for each hero.`}</span></div>)}</div>
      <h3>Playing apart</h3>
      <p>A game is one link. When your turn ends, send the link to the next player. When they open it, they see what you did and take their turn. If you are both on the page, turns arrive by themselves.</p>
      <p>There is no server keeping score, so face-down cards and secret picks are inside the link for anyone who goes digging. Play with people you trust.</p>
    </div>
  );
}
const GROUPS: [string, (c: (typeof cards)[number]) => boolean][] = [
  ['All', () => true], ['Strikes', (c) => c.kind === 'power' && !!c.strike], ['Always on', (c) => c.kind === 'power' && !!c.passive && !c.strike], ['Face down', (c) => c.secret], ['Gadgets', (c) => c.kind === 'gadget'],
];
export function CardList() {
  const [g, setG] = useState(0);
  const list = cards.filter(GROUPS[g]![1]);
  return (
    <div>
      <div class="chips">{GROUPS.map(([n], i) => <button type="button" class="chip" aria-pressed={g === i} key={n} onClick={() => setG(i)}>{n}</button>)}</div>
      <div class="deal">{list.map((c) => <CardFace card={c} key={c.id} />)}</div>
    </div>
  );
}
export function Credits() {
  return (
    <div class="book">
      <p>Card pictures are from <a href="https://game-icons.net" target="_blank" rel="noopener">game-icons.net</a> by Lorc, Delapouite and contributors, under <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>. Colors were changed.</p>
      <p>Lettering is Bowlby One and Barlow Semi Condensed, under the SIL Open Font License.</p>
      <p>Built with Three.js, Preact, Trystero and fflate. The heroes, board and sounds are made by code as you play.</p>
    </div>
  );
}
