import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { parseMap } from './map.ts';
import { STAGE1_MAP } from './maps.ts';
import { createRun, step, startWave, type Enemy } from './run.ts';
import { place, placeError, upgrade, sell, upgradeCost, fireTowers } from './towers.ts';

const newRun = () => createRun(stage1 as StageData, parseMap(STAGE1_MAP));
const zone = (run: ReturnType<typeof newRun>, k: number) => run.grid.zone[k]; // 섬 3×4: 행마다 4칸

test('설치 거부 이유', () => {
  const run = newRun();
  assert.equal(placeError(run, 'arrow', 0), '건설 구역 밖');
  assert.equal(placeError(run, 'cannon', zone(run, 3)), '건설 구역 밖'); // 섬 오른쪽 끝에서 2×2는 삐져나감
  run.gold = 50;
  assert.equal(placeError(run, 'arrow', zone(run, 0)), '골드 부족');
  run.gold = 1e6;
  for (let k = 0; k < 12; k++) assert.equal(place(run, 'arrow', zone(run, k)), null);
  assert.equal(run.blocked.size, 12);
});

test('3티어 누적 3100골드(화살탑), 매각 70%', () => {
  const run = newRun();
  run.gold = 1e6;
  place(run, 'arrow', zone(run, 0));
  const t = run.towers[0];
  assert.equal(upgradeCost(t), 500);
  upgrade(run, t.id); upgrade(run, t.id);
  assert.equal(t.spent, 3100);
  assert.equal(upgrade(run, t.id), '최대 티어');
  const before = run.gold;
  sell(run, t.id);
  assert.equal(run.gold - before, 2170);
  assert.equal(run.blocked.size, 0);
});

test('피해: 방어력 감쇄, 철갑탄 방어 무시, 지상 타워→비행 50%', () => {
  const run = newRun();
  run.gold = 1e6;
  place(run, 'arrow', zone(run, 0));
  place(run, 'pierce', zone(run, 1));
  const t = run.towers;
  const mk = (type: string, armor: number): Enemy => ({ id: 0, type, hp: 1000, maxHp: 1000, armor, speed: 0, bounty: 0, x: t[0].x, y: t[0].y + 1, cell: zone(run, 4), slowLeft: 0 });
  const hit = (e: Enemy, towerIdx: number) => {
    run.enemies = [e];
    const keep = run.towers;
    run.towers = [keep[towerIdx]];
    run.towers[0].cooldown = 0;
    fireTowers(run, () => 0);
    run.towers = keep;
    return 1000 - e.hp;
  };
  assert.equal(hit(mk('grunt', 0), 0), 10);
  assert.equal(hit(mk('armored', 0.4), 0), 6);
  assert.equal(hit(mk('armored', 0.4), 1), 40);
  assert.equal(hit(mk('flying', 0), 0), 5);
});

test('화살탑 4기면 1웨이브를 리크 없이 막는다', () => {
  const run = newRun();
  for (let k = 0; k < 4; k++) assert.equal(place(run, 'arrow', zone(run, 4 + k)), null);
  startWave(run);
  while (run.phase === 'wave') step(run);
  assert.equal(run.leaked, 0);
  assert.equal(run.wave, 1);
});
