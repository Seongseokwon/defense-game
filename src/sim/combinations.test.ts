import test from 'node:test';
import assert from 'node:assert/strict';
import { COMBOS, comboProgress, comboVisibility } from './combinations.ts';
import { createRun, pick } from './run.ts';
import { parseMap } from './map.ts';
import type { Effect } from './cards.ts';

const freeze = COMBOS[0];
const runForTest = () => createRun({ start_gold: 100, waves: [] } as Parameters<typeof createRun>[0], parseMap({ rows: ['C..S'] }));
function choose(run: ReturnType<typeof runForTest>, effect: Effect, wave: number) {
  run.pending.push({ kind: 'draft', wave: wave - 1, cards: [{ options: [{ key: 'gold.now', value: 25 }, effect] }] });
  assert.equal(pick(run, 0, 1), null);
}

test('codex hints require a strict majority and never imply permanent discovery', () => {
  assert.equal(comboVisibility(freeze, { 'common.slow': 1 }, false), 'locked');
  assert.equal(comboVisibility(freeze, { 'common.slow': 2 }, false), 'hint');
  assert.equal(comboVisibility(freeze, {}, true), 'discovered');
  assert.equal(comboVisibility(COMBOS[4], { 'tower.range': 1 }, false), 'locked');
  assert.deepEqual(comboProgress(freeze, { 'common.slow': 8 }), { matched: 3, total: 3 });
});

test('only the chosen class-specific effect counts and a recipe completes once per run', () => {
  const run = runForTest();
  choose(run, { key: 'tower.pierce', value: 5 }, 1);
  choose(run, { key: 'tower.pierce', value: 5 }, 2);
  choose(run, { key: 'unit.range', value: 0.25 }, 3);
  assert.deepEqual(run.completions, []);
  choose(run, { key: 'unit.pierce', value: 5 }, 4);
  choose(run, { key: 'tower.range', value: 0.25 }, 5);
  choose(run, { key: 'tower.range', value: 0.25 }, 6);
  choose(run, { key: 'tower.range', value: 0.25 }, 7);
  assert.deepEqual(run.completions, [
    { id: 'resonance', wave: 4 }, { id: 'piercer', wave: 5 }, { id: 'pursuit', wave: 6 },
  ]);
  assert.equal(run.gold, 100);
  assert.equal(run.mods['tower.range'], 0.5);
});

test('one draft can complete multiple recipes using the same ingredient', () => {
  const run = runForTest();
  choose(run, { key: 'tower.damage', value: 5 }, 1);
  choose(run, { key: 'tower.damage', value: 5 }, 2);
  choose(run, { key: 'tower.rate', value: 4 }, 3);
  choose(run, { key: 'tower.crit', value: 4 }, 4);
  choose(run, { key: 'tower.crit', value: 4 }, 5);
  assert.deepEqual(run.completions, [{ id: 'execute', wave: 4 }, { id: 'overload', wave: 5 }]);

  choose(run, { key: 'common.gold', value: 2 }, 6);
  choose(run, { key: 'common.gold', value: 2 }, 7);
  choose(run, { key: 'tower.pierce', value: 5 }, 8);
  choose(run, { key: 'tower.pierce', value: 5 }, 9);
  choose(run, { key: 'tower.range', value: 0.25 }, 10);
  assert.deepEqual(run.completions.slice(-2), [{ id: 'piercer', wave: 10 }, { id: 'redeploy', wave: 10 }]);
});
