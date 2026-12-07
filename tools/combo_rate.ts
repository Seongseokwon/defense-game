// Deterministic 29-draft completion audit: node --experimental-strip-types tools/combo_rate.ts
import { pathToFileURL } from 'node:url';
import { drawCards, emptyMods, apply, streamFor, DRAFT_TAG } from '../src/sim/cards.ts';
import { COMBOS, comboProgress, recordIngredient, type Ingredients, type Completion } from '../src/sim/combinations.ts';
import { TOWER_PICK, MIXED_PICK, UNIT_PICK } from '../src/sim/bot.ts';

export function completionRates() {
  return Object.fromEntries(['TOWER_PICK', 'MIXED_PICK', 'UNIT_PICK', 'COMBO_PICK'].map((name) => {
    const counts: number[] = [];
    for (let seed = 1; seed <= 300; seed++) {
      const mods = emptyMods(), stars: Ingredients = {}, completed: Completion[] = [];
      for (let wave = 0; wave < 29; wave++) {
        const cards = drawCards(mods, streamFor(seed, wave, DRAFT_TAG), true, 3, stars);
        let [ci, oi] = (name === 'TOWER_PICK' ? TOWER_PICK : name === 'UNIT_PICK' ? UNIT_PICK : MIXED_PICK)(cards);
        if (name === 'COMBO_PICK') {
          let best = -Infinity;
          cards.forEach((card, i) => card.options.forEach((effect, j) => {
            if (effect.key === 'gold.now') return;
            const next = { ...stars, [effect.key]: (stars[effect.key] ?? 0) + 1 };
            // Greedy combo-seeking policy: prioritize completions, then nearby recipes.
            const value = COMBOS.reduce((sum, combo) => {
              if (completed.some(({ id }) => id === combo.id)) return sum;
              const before = comboProgress(combo, stars), after = comboProgress(combo, next);
              return sum + (after.matched === after.total ? 100 : 0)
                + (after.matched > before.matched ? (after.matched / after.total) ** 2 : 0);
            }, 0);
            if (value > best) { best = value; ci = i; oi = j; }
          }));
        }
        const effect = cards[ci].options[oi];
        apply(mods, effect);
        if (effect.key !== 'gold.now') recordIngredient(stars, completed, effect.key, wave + 1);
      }
      counts.push(completed.length);
    }
    return [name, { mean: counts.reduce((sum, n) => sum + n, 0) / counts.length,
      distribution: counts.reduce<Record<number, number>>((out, n) => { out[n] = (out[n] ?? 0) + 1; return out; }, {}) }];
  }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(completionRates(), null, 2));
