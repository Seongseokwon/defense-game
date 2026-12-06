import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { parseMap } from './map.ts';
import { STAGE1_MAP } from './maps.ts';
import { createRun, step, startWave } from './run.ts';
import { summon, summonCost, UNITS } from './units.ts';
import { place } from './towers.ts';
import { drawCards, emptyMods, streamFor, DRAFT_TAG } from './cards.ts';
import type { UnitKind } from './units.ts';

const newRun = (roster: UnitKind[] = ['hero', 'shield', 'archer']) => createRun(stage1 as StageData, parseMap(STAGE1_MAP), 1, { roster });
const LANE = (r: ReturnType<typeof newRun>, x: number) => 8 * r.grid.w + x; // 레인 가운데 줄

test('소환: 골드를 쓰고, 편성한 유닛만, 레인 칸에만, 한 기씩', () => {
  const r = newRun();
  const g = r.gold;
  assert.equal(summon(r, 'mage', LANE(r, 10)), '편성하지 않은 유닛');
  assert.equal(summon(r, 'hero', 0), '레인 칸이 아님');
  assert.equal(summon(r, 'hero', LANE(r, 10)), null);
  assert.equal(r.gold, g - UNITS.hero.cost);
  assert.equal(summon(r, 'hero', LANE(r, 11)), '이미 소환됨');
  assert.equal(summon(r, 'shield', LANE(r, 10)), '다른 유닛이 있음');
  assert.equal(place(r, 'arrow', LANE(r, 10)), '유닛이 있음');
});

test('블로킹: 방패병은 지상 적을 3마리까지 세운다, 막힌 적은 유닛을 때린다', () => {
  const r = newRun();
  r.gold = 99999;
  summon(r, 'shield', LANE(r, 15));
  startWave(r);
  let maxHeld = 0, hit = false;
  for (let t = 0; t < 60 * 20 && r.phase === 'wave'; t++) {
    step(r);
    const held = r.enemies.filter((e) => e.blockedBy === 0).length;
    maxHeld = Math.max(maxHeld, held);
    if (r.units[0].hp < UNITS.shield.hp) hit = true;
  }
  assert.equal(maxHeld, 3);
  assert.ok(hit);
});

test('비행은 막지 못한다', () => {
  const r = newRun();
  r.gold = 99999;
  summon(r, 'shield', LANE(r, 15));
  r.wave = 15; // 16웨이브: 비행 30%
  startWave(r);
  let flyingHeld = false;
  for (let t = 0; t < 60 * 40 && r.phase === 'wave'; t++) { step(r); if (r.enemies.some((e) => e.type === 'flying' && e.blockedBy >= 0)) flyingHeld = true; }
  assert.equal(flyingHeld, false);
});

test('사망과 부활: 후반 웨이브에선 유닛이 죽고, 부활 비용은 60% → 90% (rule 6d)', () => {
  const r = newRun();
  r.gold = 99999; r.lives = Infinity;
  summon(r, 'hero', LANE(r, 20));
  r.wave = 24;
  startWave(r);
  for (let t = 0; t < 60 * 60 && r.units[0].alive; t++) step(r);
  assert.equal(r.units[0].alive, false, '25웨이브 적에게 죽는다');
  assert.equal(summonCost(r, 'hero'), UNITS.hero.cost * 0.6);
  assert.equal(summon(r, 'hero', LANE(r, 5)), null);
  r.units[0].hp = 0; r.units[0].alive = false; r.units[0].deaths++;
  assert.equal(summonCost(r, 'hero'), Math.round(UNITS.hero.cost * 0.6 * 1.5));
});

test('유닛 카드는 편성했을 때만 풀에 들어온다', () => {
  const keys = (units: boolean) => new Set(Array.from({ length: 60 }, (_, w) => drawCards(emptyMods(), streamFor(3, w, DRAFT_TAG), units)).flat().flatMap((c) => c.options.map((o) => o.key)));
  assert.ok(![...keys(false)].some((k) => k.startsWith('unit.')));
  assert.ok([...keys(true)].some((k) => k.startsWith('unit.')));
});
