import { readDeckRaw, iconSet } from '../scripts/read-deck.mjs';
import { parseDeck } from '../src/deck/schema';
import { setBook } from '../src/engine/rules';
export const parsed = parseDeck(readDeckRaw(), new Set(Object.keys(iconSet.icons)));
setBook(parsed.cards);
