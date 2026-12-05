import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { parseMap } from './map.ts';
import { STAGE1_MAP } from './maps.ts';
import { createRun, step, startWave, resolveDice, useBomb, pick } from './run.ts';
import { sumCombos, enemySums, ways, roll, DICE_WAVES } from './dice.ts';
import { place, upgrade } from './towers.ts';

const newRun = (seed = 7) => createRun(stage1 as StageData, parseMap(STAGE1_MAP), seed, { draft: true, dice: true });
// 주사위 웨이브 직전으로: 웨이브 n(0부터)을 부를 차례
const at = (n: number, seed = 7) => { const r = newRun(seed); r.wave = n; return r; };
// 지정 합계가 나오는 시드 찾기 (주사위 결과는 시드로만 정해진다)
const seedFor = (n: number, sum: number) => { for (let s = 1; ; s++) { const [a, b] = roll(s, n); if (a + b === sum) return s; } };

test('적군 강화 합계: 조합 284가지, 4~5개, 합산 확률 11~14/36 (dice-wave rule 2b)', () => {
  assert.equal(sumCombos().length, 284);
  for (let seed = 1; seed < 200; seed++) {
    const sums = Object.keys(enemySums(seed)).map(Number);
    const p = sums.reduce((a, s) => a + ways(s), 0);
    assert.ok(sums.length >= 4 && sums.length <= 5 && p >= 11 && p <= 14, `seed ${seed}: ${sums}`);
  }
  assert.deepEqual(enemySums(42), enemySums(42));
});

test('주사위: 5웨이브를 부를 때만 굴리고, 확인 전까지 클럭 정지', () => {
  const r = at(3);
  startWave(r);
  assert.equal(r.pending.length, 0, '4웨이브엔 주사위 없음');
  const d = at(DICE_WAVES[0]);
  startWave(d);
  assert.equal(d.pending[0]?.kind, 'dice');
  const tick = d.tick;
  step(d);
  assert.equal(d.tick, tick);
  while (d.pending.length) { if (d.pending[0].kind === 'dice') resolveDice(d); else pick(d, 0); }
  step(d);
  assert.equal(d.tick, tick + 1);
  const last = at(29);
  startWave(last);
  assert.ok(!last.pending.some((p) => p.kind === 'dice'), '30웨이브엔 주사위 없음 (rule 1b)');
});

test('적군 강화: 이번 웨이브 적 HP +20% / 적 수 +20%(올림), 보상은 골드 또는 카드', () => {
  const n = DICE_WAVES[4], seed = seedFor(n, 7);
  const base = stage1.waves[n].groups;
  for (const buff of ['hp', 'count'] as const) {
    for (const choice of ['gold', 'card'] as const) {
      const r = at(n, seed);
      r.enemySums = { 7: buff };
      const gold = r.gold;
      startWave(r);
      const p = r.pending[0];
      assert.ok(p.kind === 'dice' && p.buff === buff);
      resolveDice(r, choice);
      if (choice === 'gold') assert.equal(r.gold, gold + 150, '흔한 합계 7 → 150');
      else assert.equal(r.pending[0]?.kind, 'draft', '카드 보상 → 드래프트');
      const spawns = r.active[0].spawns;
      if (buff === 'count') assert.equal(spawns.length, base.reduce((a, g) => a + Math.ceil(g.count * 1.2 - 1e-9), 0));
      else assert.equal((spawns[0].g as { real: { hp: number } }).real.hp, base[0].real.hp * 1.2);
    }
  }
});

test('내 쪽 결과: 7은 드래프트 추가, 11 폭탄은 현재 HP 30%, 9 무료 업그레이드', () => {
  const n = DICE_WAVES[0];
  const r7 = at(n, seedFor(n, 7));
  r7.enemySums = {};
  startWave(r7);
  assert.deepEqual(r7.pending.map((p) => p.kind), ['dice', 'draft']);

  const r11 = at(n, seedFor(n, 11));
  r11.enemySums = {};
  startWave(r11);
  resolveDice(r11);
  assert.equal(r11.bombs, 1);
  while (!r11.enemies.length) step(r11);
  const hp = r11.enemies[0].hp;
  assert.equal(useBomb(r11), null);
  assert.ok(Math.abs(r11.enemies[0].hp - hp * 0.7) < 1e-9);
  assert.equal(r11.bombs, 0);

  const r9 = at(n, seedFor(n, 9));
  r9.enemySums = {};
  place(r9, 'arrow', 8 * r9.grid.w + 15);
  startWave(r9);
  assert.equal(r9.freeUpgrades, 1);
  const gold = r9.gold;
  assert.equal(upgrade(r9, r9.towers[0].id), null);
  assert.equal(r9.gold, gold, '무료');
  assert.equal(r9.towers[0].tier, 2);
});
