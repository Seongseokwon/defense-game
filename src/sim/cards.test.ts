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
    const a = drawCards(emptyMods(), streamFor(7, w, DRAFT_TAG)), b = drawCards(emptyMods(), streamFor(7, w, DRAFT_TAG));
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

test('상한: 화력(공격력·공속·치명타) 공동 상한, 상한 도달 타입은 풀에서 빠진다 (rule 3, 4c)', () => {
  const m = emptyMods();
  for (let i = 0; i < 10; i++) apply(m, { key: 'tower.damage', value: 15 });
  assert.equal(m['tower.damage'], JOINT.cap);
  assert.equal(available(m, 'tower.damage'), false);
  assert.equal(available(m, 'tower.rate'), false, '공동 상한으로 공속도 빠진다');
  for (let w = 0; w < 50; w++) {
    const ks = keysOf(drawCards(m, streamFor(1, w, DRAFT_TAG)));
    assert.ok(!ks.includes('tower.damage') && !ks.includes('tower.rate'));
  }
});

test('풀 소진: 남은 타입이 모자라면 작은 골드 카드, 전부 소진이면 큰 골드 카드 (Edge cases)', () => {
  const m = emptyMods();
  const fill = (k: StatKey) => { while (available(m, k)) apply(m, { key: k, value: 100 }); };
  STAT_KEYS.filter((k) => k !== 'common.gold').forEach(fill);
  const one = drawCards(m, streamFor(1, 0, DRAFT_TAG));
  assert.deepEqual(keysOf(one).sort(), ['common.gold', 'gold.now', 'gold.now']);
  assert.ok(one.filter((c) => c.options[0].key === 'gold.now').every((c) => c.options[0].value === FILL.partial));
  fill('common.gold');
  assert.ok(drawCards(m, streamFor(1, 0, DRAFT_TAG)).every((c) => c.options[0].key === 'gold.now' && c.options[0].value === FILL.empty));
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
