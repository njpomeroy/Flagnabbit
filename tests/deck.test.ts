import { expect, test } from 'vitest';
import { parseDeck } from '../src/deck/schema';
import { parsed } from './setup';

test('deck.yaml has no mistakes', () => {
  expect(parsed.errors, '\n' + parsed.errors.join('\n')).toEqual([]);
});
test('the deck is big enough for four players without repeats', () => {
  const count = (k: string) => parsed.cards.filter((c) => c.kind === k).reduce((n, c) => n + c.copies, 0);
  expect(count('power')).toBeGreaterThanOrEqual(24);
  expect(count('gadget')).toBeGreaterThanOrEqual(12);
});
test('mistakes are reported by card and field', () => {
  const base = { name: 'Zap', kind: 'power', icon: 'x', rules: 'r' };
  const msg = (extra: object) => parseDeck({ cards: [{ ...base, ...extra }] }).errors.join(' | ');
  expect(msg({ strike: { aim: 'lin' , type: 'hard' } })).toContain('"Zap", field "strike.aim": "lin" is not allowed. Did you mean "line"?');
  expect(msg({ strike: { aim: 'line', type: 'hard', rnage: 3 } })).toContain('Did you mean "range"?');
  expect(msg({ strike: { aim: 'line', type: 'hard', 'to-hit': '7+' } })).toContain('strike.to-hit');
  expect(msg({ strike: { aim: 'line', type: 'hard', damage: 'lots' } })).toContain('strike.damage');
  expect(msg({ reaction: { when: 'dying', do: 'explode' } })).toContain('does not work with');
  expect(msg({})).toContain('does nothing');
  expect(parseDeck({ cards: [{ ...base, passive: { hp: 1 } }, { ...base, passive: { hp: 1 } }] }).errors.join()).toContain('unique');
});

test('a deck with only one kind of card is refused, because every hero is dealt both', () => {
  const one = parseDeck({ cards: [{ name: 'Solo', kind: 'power', icon: 'punch', rules: 'One more hit point.', passive: { hp: 1 } }] }).errors.join();
  expect(one).toContain('kind: gadget');
});
