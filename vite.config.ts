import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import type { Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';
import { DECK_PATH, iconSet } from './scripts/read-deck.mjs';
import { parseDeck } from './src/deck/schema';
import { UI_ICONS } from './src/ui/icon-names';

/**
 * Makes `virtual:deck` from deck.yaml: the cards, plus the pictures they name.
 * A mistake in the deck stops the build with the card and field that is wrong.
 */
function deck(): Plugin {
  const file = fileURLToPath(DECK_PATH);
  return {
    name: 'flagnabbit-deck',
    resolveId: (id) => (id === 'virtual:deck' ? '\0deck' : undefined),
    load(id) {
      if (id !== '\0deck') return;
      this.addWatchFile(file);
      const { cards, errors } = parseDeck(parse(readFileSync(file, 'utf8')), new Set(Object.keys(iconSet.icons)));
      if (errors.length) this.error('deck.yaml needs fixing:\n  - ' + errors.join('\n  - '));
      const icons: Record<string, string> = {};
      for (const n of [...cards.map((c) => c.icon), ...UI_ICONS]) {
        const icon = iconSet.icons[n];
        if (!icon) this.error(`There is no icon called "${n}".`);
        else icons[n] = icon.body;
      }
      return `export const cards = ${JSON.stringify(cards)};\nexport const icons = ${JSON.stringify(icons)};`;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [deck(), viteSingleFile()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { target: 'es2022', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 3000 },
  test: { include: ['tests/*.test.ts'], testTimeout: 120_000 },
});
