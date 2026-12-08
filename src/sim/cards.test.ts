import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { parseMap } from './map.ts';
import { STAGE1_MAP } from './maps.ts';
import { createRun, step, startWave, pick, canStart } from './run.ts';
import { drawCards, emptyMods, apply, available, streamFor, DRAFT_TAG, STAT_KEYS, JOINT, FILL, STATS, type StatKey } from './cards.ts';

const newRun = (seed = 7) => createRun(stage1 as StageData, parseMap(STAGE1_MAP), seed, { draft: true });
const keysOf = (cards: ReturnType<typeof drawCards>) => cards.flatMap((c) => c.options.map((o) => o.key));

test('드래프트: 3장 모두 다른 타입, 같은 시드·웨이브면 같은 제시 (card-draft rule 7, 10)', () => {
  for (let w = 0; w < 29; w++) {
    const a = drawCards({}, streamFor(7, w, DRAFT_TAG)), b = drawCards({}, streamFor(7, w, DRAFT_TAG));
    assert.deepEqual(a, b);
    assert.equal(a.length, 3);
    assert.equal(new Set(keysOf(a)).size, keysOf(a).length, `w${w} 타입 중복`);
  }
});

test('드래프트: 웨이브 클리어 → 클럭 정지 → 선택 후 재개, 스폰 RNG와 무관하게 같은 카드', () => {
  const offers: unknown[] = [];
  for (const extraRolls of [0, 5]) {
    const run = newRun();
    run.rng += extraRolls; // 스폰 스트림을 바꿔도 제시 카드는 같아야 한다
    startWave(run);
    while (!run.pending.length) step(run);
    const tick = run.tick;
    step(run); step(run);
    assert.equal(run.tick, tick, '드래프트 중 클럭 정지');
    assert.equal(canStart(run), false, '드래프트 중 START 불가');
    offers.push(run.pending[0].cards);
    assert.equal(pick(run, 0), null);
    assert.equal(run.pending.length, 0);
    assert.equal(run.picks, 1);
  }
  assert.deepEqual(offers[0], offers[1]);
});

test('D-035: 수치 상한 뒤에도 5★까지 제시하고 택1은 양쪽 모두 미완성일 때만 나온다', () => {
  const m = emptyMods();
  apply(m, { key: 'tower.damage', value: 100 });
  const stars = { 'tower.damage': 4, 'tower.rate': 5 } as const;
  assert.equal(m['tower.damage'], JOINT.cap);
  assert.equal(available(stars, 'tower.damage'), true);
  assert.equal(available(stars, 'tower.rate'), false);
  for (let w = 0; w < 50; w++) {
    assert.ok(!keysOf(drawCards(stars, streamFor(1, w, DRAFT_TAG), true)).includes('tower.rate'));
  }
  const run = newRun();
  run.mods = m;
  run.ingredients = { 'tower.damage': 4 };
  run.pending.push({ kind: 'draft', wave: 1, cards: [{ options: [{ key: 'tower.damage', value: 5 }] }] });
  pick(run, 0);
  assert.equal(run.ingredients['tower.damage'], 5);
  assert.equal(run.mods['tower.damage'], JOINT.cap);
});

test('풀 소진: ★ 기준으로 남은 타입과 골드 대체 카드를 제시한다', () => {
  const stars = Object.fromEntries(STAT_KEYS.map((k) => [k, 5]));
  stars['common.gold'] = 4;
  const one = drawCards(stars, streamFor(1, 0, DRAFT_TAG));
  assert.deepEqual(keysOf(one).sort(), ['common.gold', 'gold.now', 'gold.now']);
  assert.ok(one.filter((c) => c.options[0].key === 'gold.now').every((c) => c.options[0].value === FILL.partial));
  stars['common.gold'] = 5;
  assert.ok(drawCards(stars, streamFor(1, 0, DRAFT_TAG)).every((c) => c.options[0].value === FILL.empty));
});

test('같은 틱에 겹친 웨이브가 끝나면 다음 드래프트는 직전 픽의 5★를 반영한다', () => {
  const run = newRun();
  run.phase = 'wave';
  run.wave = 2;
  run.active = [0, 1].map((n) => ({ n, time: 10, spawns: [], spawnIdx: 0 }));
  run.ingredients = Object.fromEntries(STAT_KEYS.map((key) => [key, 5]));
  run.ingredients['common.shield'] = 4;
  run.mods['common.shield'] = 4;

  step(run);
  assert.equal(run.pending.length, 2);
  const first = run.pending[0];
  assert.equal(first.kind, 'draft');
  assert.ok(keysOf(first.cards).includes('common.shield'));
  const lives = run.lives;
  assert.equal(pick(run, 0), null);
  assert.equal(run.lives, lives + 1);
  assert.equal(run.ingredients['common.shield'], 5);

  const second = run.pending[0];
  assert.equal(second.kind, 'draft');
  assert.ok(second.cards.every((card) => card.options[0].key === 'gold.now' && card.options[0].value === FILL.empty));
  assert.equal(pick(run, 0), null);
  assert.equal(run.lives, lives + 1);
});

test('효과: 골드 획득%가 클리어 보너스에, 실드가 라이프에 더해진다', () => {
  const run = newRun();
  apply(run.mods, { key: 'common.gold', value: 999 }); // 상한까지 잘린다
  const before = run.gold;
  startWave(run);
  while (!run.pending.length) step(run);
  assert.equal(run.gold - before, Math.round(stage1.waves[0].clear_bonus * (1 + STATS['common.gold'].cap / 100))); // 방어 없음 → 바운티 0, 보너스만
  run.pending[0].cards = [{ options: [{ key: 'common.shield', value: 1 }] }];
  const lives = run.lives;
  pick(run, 0);
  assert.equal(run.lives, lives + 1);
});
