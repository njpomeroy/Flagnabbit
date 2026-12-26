/** The art styles, and which one this device uses. */
import { chibi } from './chibi';
import { comic } from './comic';
import { paper } from './paper';
import { beasts } from './beasts';
import { toy } from './toy';
import type { Look } from './look';

export const LOOKS: readonly Look[] = [chibi, comic, paper, beasts, toy];
const KEY = 'flagnabbit:look';
let now: Look = LOOKS[0]!;
try { now = LOOKS.find((l) => l.id === localStorage.getItem(KEY)) ?? now; } catch { /* no storage here */ }
export const lookNow = () => now;
export function chooseLook(id: string) {
  now = LOOKS.find((l) => l.id === id) ?? now;
  try { localStorage.setItem(KEY, now.id); } catch { /* it lasts until the page closes */ }
}
