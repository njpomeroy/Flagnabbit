import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { icons } from 'virtual:deck';
import type { Card, Strike } from '../deck/schema';
import { FACTIONS } from '../engine/factions';
import { sound } from '../view/sound';
import type { UI_ICONS } from './icon-names';

export type IconName = (typeof UI_ICONS)[number];
export function Icon({ n, title }: { n: IconName | (string & {}); title?: string }) {
  return <svg class="icon" viewBox="0 0 512 512" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'} dangerouslySetInnerHTML={{ __html: icons[n] ?? '' }} />;
}
/** The shape of a hero's base: circle, square, triangle. */
export function Shape({ idx, color }: { idx: number; color?: string }) {
  return (
    <svg class="shape" viewBox="0 0 20 20" aria-hidden="true" style={color ? { color } : undefined}>
      {idx === 0 ? <circle cx="10" cy="10" r="8" /> : idx === 1 ? <rect x="2.5" y="2.5" width="15" height="15" rx="2" /> : <path d="M10 2.2 18.6 17.4H1.4Z" stroke-linejoin="round" />}
    </svg>
  );
}
export const teamStyle = (faction: number) => ({ '--team': FACTIONS[faction]!.color }) as Record<string, string>;

export function Button(p: {
  children: ComponentChildren; onClick: () => void; look?: 'main' | 'plain' | 'quiet' | 'danger'; disabled?: boolean; icon?: IconName; title?: string; small?: boolean; pressed?: boolean; label?: string;
}) {
  return (
    <button type="button" class={`btn ${p.look ?? 'plain'} ${p.small ? 'small' : ''}`} disabled={p.disabled} title={p.title} aria-pressed={p.pressed} aria-label={p.label}
      onClick={() => { sound.click(); p.onClick(); }}>
      {p.icon && <Icon n={p.icon} />}<span>{p.children}</span>
    </button>
  );
}
export function Tool({ n, label, onClick, on }: { n: IconName; label: string; onClick: () => void; on?: boolean }) {
  return <button type="button" class={`tool ${on ? 'on' : ''}`} aria-label={label} title={label} onClick={() => { sound.click(); onClick(); }}><Icon n={n} /></button>;
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} class={wide ? 'wide' : ''} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div class="sheet">
        <header><h2>{title}</h2><button type="button" class="tool shut" aria-label="Close" title="Close" onClick={onClose}>×</button></header>
        <div class="body">{children}</div>
      </div>
    </dialog>
  );
}

const squares = (n: number) => `${n} ${n === 1 ? 'square' : 'squares'}`;
export function reachText(st: Strike): string {
  switch (st.aim) {
    case 'touch': return st.range > 1 ? `Touch, ${st.range}` : 'Touch';
    case 'line': return `Line, ${st.range}`;
    case 'throw': return `Throw, ${st.range}`;
    case 'around-me': return `All within ${(st.area - 1) / 2}`;
    case 'anyone': return `Within ${st.range}`;
    case 'ally': return `Friend, ${st.range}`;
    case 'open-square': return squares(st.range);
  }
}
export const damageText = (st: Strike) => (st.damage[0] === st.damage[1] ? String(st.damage[0]) : `${st.damage[0]}-${st.damage[1]}`);

/** What a card is mostly for. Sets its color. */
export const cardLook = (c: Card) => (c.secret ? 'secret' : c.kind === 'gadget' ? 'gadget' : c.strike ? (c.strike.damage[1] || c.strike.stun ? 'strike' : 'trick') : 'always');

/** What a strike needs, does and reaches. */
export function Facts({ st }: { st: Strike }) {
  return <>
    {st.toHit > 1 && <b title="Roll this or more to hit">{st.toHit}+</b>}
    {st.damage[1] > 0 && <b class={st.type} title={`${st.type} damage`}>{damageText(st)} {st.type}</b>}
    <i>{reachText(st)}</i>
  </>;
}
export function CardFace({ card, uses, small }: { card: Card; uses?: number; small?: boolean }) {
  const st = card.strike;
  return (
    <span class={`face ${cardLook(card)} ${small ? 'mini' : ''}`}>
      <span class="art"><Icon n={card.icon} /></span>
      <span class="name">{card.name}</span>
      {!small && <span class="rules">{card.rules}</span>}
      {st && <span class="facts"><Facts st={st} /></span>}
      {uses !== undefined && uses >= 0 && <span class="uses">{uses === 0 ? 'Used up' : `${uses} left`}</span>}
    </span>
  );
}
export function CardBack() { return <span class="face back"><Icon n="uncertainty" /><span class="name">Face-down card</span></span>; }

export function MiniMap({ pillars, bases }: { pillars: ReadonlySet<number>; bases: { sq: number; color: string }[] }) {
  return (
    <svg class="minimap" viewBox="-0.2 -0.2 10.4 12.4" aria-hidden="true">
      <rect x="-0.2" y="-0.2" width="10.4" height="12.4" rx="0.5" class="slab" />
      {Array.from({ length: 11 }, (_, i) => <path key={'v' + i} d={`M${i} 0V12`} />)}
      {Array.from({ length: 13 }, (_, i) => <path key={'h' + i} d={`M0 ${i}H10`} />)}
      {bases.map((b) => <rect key={b.sq} x={(b.sq % 10) + 0.12} y={Math.floor(b.sq / 10) + 0.12} width="0.76" height="0.76" rx="0.15" fill={b.color} />)}
      {[...pillars].map((p) => <rect key={p} x={(p % 10) + 0.08} y={Math.floor(p / 10) + 0.08} width="0.84" height="0.84" rx="0.18" class="wall" />)}
    </svg>
  );
}
