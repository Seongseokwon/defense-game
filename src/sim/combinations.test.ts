import test from 'node:test';
import assert from 'node:assert/strict';
import { COMBOS, comboPickValue, comboProgress, comboVisibility } from './combinations.ts';
import { createRun, pick } from './run.ts';
import { parseMap } from './map.ts';
import type { Effect } from './cards.ts';

const freeze = COMBOS[0];
const runForTest = () => createRun({ start_gold: 100, waves: [] } as Parameters<typeof createRun>[0], parseMap({ rows: ['C..S'] }));
function choose(run: ReturnType<typeof runForTest>, effect: Effect, wave: number) {
  run.pending.push({ kind: 'draft', wave: wave - 1, cards: [{ options: [{ key: 'gold.now', value: 25 }, effect] }] });
  assert.equal(pick(run, 0, 1), null);
}

test('5★ recipes count only chosen effects and complete once, even after stat caps', () => {
  const run = runForTest();
  for (let i = 1; i <= 5; i++) choose(run, { key: 'tower.pierce', value: 5 }, i);
  assert.deepEqual(run.completions, []);
  for (let i = 6; i <= 10; i++) choose(run, { key: 'tower.range', value: 0.25 }, i);
  assert.deepEqual(run.completions, [{ id: 'piercer', wave: 10 }, { id: 'pursuit', wave: 10 }]);
  choose(run, { key: 'tower.range', value: 0.25 }, 11);
  assert.equal(run.ingredients['tower.range'], 5);
  assert.equal(run.completions.length, 2);
  assert.equal(run.mods['tower.range'], 0.5);
  assert.equal(run.mods['tower.pierce'], 10);
  assert.equal(run.gold, 100);
});

test('every recipe is individually reachable through legal draft picks', () => {
  for (const combo of COMBOS) {
    const run = runForTest();
    let wave = 0;
    for (const [key, count] of combo.recipe) {
      for (let i = 0; i < count; i++) choose(run, { key, value: 5 }, ++wave);
    }
    assert.ok(run.completions.some(({ id }) => id === combo.id), combo.id);
  }
});

test('draft policy ignores progress toward recipes excluded by the roster', () => {
  const ingredients = { 'common.shield': 4 };
  assert.ok(comboPickValue(ingredients, 'common.shield') > 0);
  assert.equal(comboPickValue(ingredients, 'common.shield', 0, false), 0);
});

test('D-035: combat-first policies average 2–3 completions, including tower-only runs', async () => {
  const { completionRates } = await import('../../tools/combo_rate.ts');
  const rates = completionRates();
  for (const name of ['TOWER_PICK', 'TOWER_ONLY', 'MIXED_PICK', 'UNIT_PICK'] as const) {
    assert.ok(rates[name].mean >= 2 && rates[name].mean <= 3, `${name}: ${rates[name].mean}`);
  }
  assert.ok(rates.COMBO_PICK.mean > Math.max(rates.TOWER_PICK.mean, rates.MIXED_PICK.mean, rates.UNIT_PICK.mean));
});

test('all 12 recipes have a hint interval before completion, with discovery taking precedence (#109)', () => {
  for (const combo of COMBOS) {
    const ingredients: import('./combinations.ts').Ingredients = {};
    const total = comboProgress(combo, ingredients).total;
    assert.equal(comboVisibility(combo, ingredients, false), 'locked', combo.id);
    assert.equal(comboVisibility(combo, ingredients, true), 'discovered', combo.id);
    let hint = false;
    for (const [key, count] of combo.recipe) {
      for (let n = 1; n <= count; n++) {
        ingredients[key] = n;
        const { matched } = comboProgress(combo, ingredients);
        const visibility = comboVisibility(combo, ingredients, false);
        if (matched < total && visibility === 'hint') hint = true;
        assert.equal(visibility, matched > total / 2 ? 'hint' : 'locked');
        assert.equal(comboVisibility(combo, ingredients, true), 'discovered');
      }
    }
    assert.ok(hint, `${combo.id} must hint before completion`);
  }
});
