// Reads deck.yaml and gathers the card pictures it names. Used by the build and by icons.mjs.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse } from 'yaml';
const require = createRequire(import.meta.url);
export const DECK_PATH = new URL('../src/deck/deck.yaml', import.meta.url);
export const iconSet = require('@iconify-json/game-icons/icons.json');
export const readDeckRaw = () => parse(readFileSync(DECK_PATH, 'utf8'));
