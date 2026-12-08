// Deterministic 29-draft completion audit: node --experimental-strip-types tools/combo_rate.ts
import { pathToFileURL } from 'node:url';
import { drawCards, emptyMods, apply, streamFor, DRAFT_TAG } from '../src/sim/cards.ts';
import { comboPickValue, recordIngredient, type Ingredients, type Completion } from '../src/sim/combinations.ts';
import { TOWER_PICK, MIXED_PICK, UNIT_PICK, type DraftPolicy } from '../src/sim/bot.ts';

const COMBO_PICK: DraftPolicy = (cards, _mods, ingredients = {}, units = true) => {
  let best: [number, number] = [0, 0], score = -Infinity;
  cards.forEach((card, i) => card.options.forEach((effect, j) => {
    if (effect.key === 'gold.now') return;
    const value = comboPickValue(ingredients, effect.key, 0, units);
    if (value > score) { score = value; best = [i, j]; }
  }));
  return best;
};

function audit(policy: DraftPolicy, { units = true, followRecipes = true } = {}) {
  const distribution: Record<number, number> = {};
  let total = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const mods = emptyMods(), stars: Ingredients = {}, completed: Completion[] = [];
    for (let wave = 0; wave < 29; wave++) {
      const cards = drawCards(stars, streamFor(seed, wave, DRAFT_TAG), units);
      const [card, option] = policy(cards, mods, followRecipes ? stars : undefined, units);
      const effect = cards[card].options[option];
      apply(mods, effect);
      if (effect.key !== 'gold.now') recordIngredient(stars, completed, effect.key, wave + 1);
    }
    const count = completed.length;
    total += count;
    distribution[count] = (distribution[count] ?? 0) + 1;
  }
  return { mean: total / 300, distribution };
}

export function completionRates() {
  return {
    TOWER_PICK: audit(TOWER_PICK),
    TOWER_ONLY: audit(TOWER_PICK, { units: false }),
    MIXED_PICK: audit(MIXED_PICK),
    UNIT_PICK: audit(UNIT_PICK),
    COMBO_PICK: audit(COMBO_PICK),
    COMBAT_ONLY: {
      TOWER_PICK: audit(TOWER_PICK, { followRecipes: false }),
      MIXED_PICK: audit(MIXED_PICK, { followRecipes: false }),
      UNIT_PICK: audit(UNIT_PICK, { followRecipes: false }),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(completionRates(), null, 2));
