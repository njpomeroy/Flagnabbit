/** The buttons that move the camera, and the small map that shows up when you are close to the board. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { ARENAS, BASES } from '../engine/board';
import { FACTIONS } from '../engine/factions';
import type { State } from '../engine/types';
import type { Sight } from '../view/camera';
import { sound } from '../view/sound';
import type { Stage } from '../view/stage';

const PICS = {
  whole: 'M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15M9 9H15V15H9Z',
  near: 'M9 4V9H4M20 9H15V4M15 20V15H20M4 15H9V20',
  turn: 'M19 12A7 7 0 1 1 15.5 5.9M16 2V6.5H11.5',
  flat: 'M4 4H20V20H4ZM4 12H20M12 4V20',
  tilt: 'M7 6H17L22 19H2ZM4.5 12.5H19.5M12 6V19',
  more: 'M12 5V19M5 12H19',
  less: 'M5 12H19',
};
function Pad({ pic, label, onClick }: { pic: keyof typeof PICS; label: string; onClick: () => void }) {
  return <button type="button" class="tool pad" aria-label={label} title={label} onClick={() => { sound.click(); onClick(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={PICS[pic]} /></svg></button>;
}

export function ViewTools({ stage, s, sel, seat, map: shown }: { stage: Stage; s: State; sel: number; seat: number; map: boolean }) {
  const { rig } = stage;
  const [sight, setSight] = useState<Sight>({ whole: true, flat: false, az: 0, quad: [] });
  const map = useRef<SVGGElement>(null);
  useEffect(() => { rig.hear(setSight); return () => rig.hear(() => {}); }, [rig]);
  const quarter = Math.round(sight.az / (Math.PI / 2)) * 90;
  const go = (e: PointerEvent) => {
    const m = map.current?.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    rig.centerOn(Math.min(10, Math.max(0, p.x)) - 5, Math.min(12, Math.max(0, p.y)) - 6);
  };
  const close = () => { const own = s.heroes.find((h) => h.id === sel && h.state === 'in') ?? s.heroes.find((h) => h.seat === seat && h.state === 'in'); if (own) stage.goToHero(own.id, true); else rig.zoomBy(0.5); };
  return (
    <>
      <div class="pads" role="group" aria-label="View">
        {sight.whole ? <Pad pic="near" label="Zoom to my hero" onClick={close} /> : <Pad pic="whole" label="See the whole board" onClick={() => rig.showAll(true)} />}
        <Pad pic="turn" label="Turn the board" onClick={() => rig.turnBy(Math.PI / 2)} />
        <Pad pic={sight.flat ? 'tilt' : 'flat'} label={sight.flat ? 'Look from the side' : 'Look from above'} onClick={() => rig.flatten()} />
        <Pad pic="more" label="Zoom in" onClick={() => rig.zoomBy(0.72)} />
        <Pad pic="less" label="Zoom out" onClick={() => rig.zoomBy(1.38)} />
      </div>
      {!sight.whole && shown && (
        <svg class="radar" viewBox="-1.5 -0.5 13 13" role="img" aria-label="Map of the board"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={(e) => { if (e.buttons) go(e); }}>
          <g transform={`rotate(${quarter} 5 6)`} ref={map}>
            <rect x="-0.25" y="-0.25" width="10.5" height="12.5" rx="0.4" class="slab" />
            {[...ARENAS[s.cfg.arena]!.pillars].map((p) => <rect key={p} x={p % 10} y={Math.floor(p / 10)} width="1" height="1" class="wall" />)}
            {s.seats.map((x) => { const b = BASES[x.faction]; return b === undefined ? null : <rect key={x.faction} x={(b % 10) + 0.05} y={Math.floor(b / 10) + 0.05} width="0.9" height="0.9" fill="none" stroke={FACTIONS[x.faction]!.color} stroke-width="0.22" />; })}
            {sight.quad.length === 4 && <polygon class="eye" points={sight.quad.map(([x, z]) => `${x + 5},${z + 6}`).join(' ')} />}
            {s.items.filter((i) => i.kind === 'flag' && i.holder < 0).map((i) => <path key={i.uid} transform={`translate(${(i.sq % 10) + 0.5} ${Math.floor(i.sq / 10) + 0.5}) rotate(${-quarter})`} d="M-.35 .6V-.75L.65 -.35 -.35 .05" fill={FACTIONS[i.team]!.color} class="pennant" />)}
            {s.heroes.filter((h) => h.state === 'in').map((h) => (
              <g key={h.id} transform={`translate(${(h.sq % 10) + 0.5} ${Math.floor(h.sq / 10) + 0.5}) rotate(${-quarter}) scale(${h.id === sel ? 1.35 : 1})`} class={h.id === sel ? 'one sel' : 'one'} fill={FACTIONS[s.seats[h.seat]!.faction]!.color}>
                {h.idx === 0 ? <circle r="0.44" /> : h.idx === 1 ? <rect x="-0.4" y="-0.4" width="0.8" height="0.8" /> : <path d="M0 -.52.52 .42H-.52Z" />}
              </g>
            ))}
          </g>
        </svg>
      )}
    </>
  );
}
