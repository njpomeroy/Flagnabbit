/** Links, codes, mail and files for handing a turn to the next player. */
import type { Session } from '../net/session';
import { inClaude } from '../net/where';

/** Links only make sense when the page has a web address of its own. */
export const hasLink = () => location.protocol.startsWith('http') && !inClaude();
export const turnLink = (token: string, to: number) => `${location.origin}${location.pathname}#to=${to}&turn=${token}`;

export function readLink(text: string): { token: string; to: number } | null {
  const flat = text.replace(/\s+/g, '');
  const m = /[#?&]turn=([A-Za-z0-9_-]+)/.exec(flat);
  const to = Number(/[#?&]to=(\d)/.exec(flat)?.[1] ?? -1);
  if (m) return { token: m[1]!, to };
  // A bare code, perhaps with a sentence around it.
  const best = (text.match(/[A-Za-z0-9_-]{40,}/g) ?? [flat]).sort((a, b) => b.length - a.length)[0]!;
  return best.length >= 12 ? { token: best, to } : null;
}

export function message(s: Session, to: number, note: string): { subject: string; body: string } {
  const who = s.file.cfg.seats[to]!.name;
  const setup = !s.started;
  const link = hasLink();
  const body = [
    setup ? `${who}, you’re invited to a game of Flagnabbit. Pick your team’s powers here:` : `${who}, it’s your turn in Flagnabbit. See what happened, then take your turn:`,
    '',
    link ? turnLink(s.token, to) : s.token,
    '',
    ...(link ? [] : ['Open Flagnabbit, choose “Open a turn”, and paste the code above.', '']),
    ...(note ? [note, ''] : []),
    `Game code for live play: ${s.file.id}`,
  ].join('\n');
  return { subject: setup ? `Flagnabbit: join the game (${s.file.id})` : `Flagnabbit: your turn (${s.file.id}, round ${s.state?.round ?? 1})`, body };
}
export const mailLink = (s: Session, to: number, note: string) => {
  const { subject, body } = message(s, to, note);
  return `mailto:${encodeURIComponent(s.file.cfg.seats[to]!.email ?? '').replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
};
export async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older browsers, or no permission */ }
  const box = document.createElement('textarea');
  box.value = text;
  box.style.cssText = 'position:fixed;opacity:0';
  (document.querySelector('dialog[open]') ?? document.body).append(box);
  box.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* say so below */ }
  box.remove();
  return ok;
}
export function saveFile(s: Session, to: number) {
  const name = `flagnabbit-${s.file.id}-round-${s.state?.round ?? 0}-${s.file.cfg.seats[to]!.name.replace(/[^\w-]+/g, '-')}.txt`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([message(s, to, '').body], { type: 'text/plain' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
