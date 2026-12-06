import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { parseMap } from './map.ts';
import { STAGE1_MAP } from './maps.ts';
import { createRun, step, startWave, type Enemy } from './run.ts';
import { place, placeError, upgrade, sell, upgradeCost, fireTowers, setTargeting, type Targeting } from './towers.ts';

const newRun = () => createRun(stage1 as StageData, parseMap(STAGE1_MAP));
const at = (run: ReturnType<typeof newRun>, x: number, y: number) => y * run.grid.w + x; // 구역: y 7~9, x 3~26

test('설치 거부 이유', () => {
  const run = newRun();
  assert.equal(placeError(run, 'arrow', 0), '건설 구역 밖');
  assert.equal(placeError(run, 'cannon', at(run, 10, 10)), '건설 구역 밖'); // 2×2가 y 11(벽)로 삐져나감
  run.gold = 50;
  assert.equal(placeError(run, 'arrow', at(run, 10, 8)), '골드 부족');
  run.gold = 1e6;
  for (let k = 0; k < 12; k++) assert.equal(place(run, 'cannon', at(run, 3 + 2 * k, 7)), null); // 큰 타워도 1기로 센다
  assert.equal(placeError(run, 'arrow', at(run, 3, 9)), '타워 수 상한');
});

test('3티어 누적 3100골드(화살탑), 매각 70%', () => {
  const run = newRun();
  run.gold = 1e6;
  place(run, 'arrow', at(run, 10, 7));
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

test('피해: 방어력 감쇄, 철갑탄 방어 무시, 지상 타워→비행 25%', () => {
  const run = newRun();
  run.gold = 1e6;
  place(run, 'arrow', at(run, 10, 7));
  place(run, 'pierce', at(run, 11, 7));
  const t = run.towers;
  const mk = (type: string, armor: number): Enemy => ({ id: 0, type, hp: 1000, maxHp: 1000, armor, speed: 0, bounty: 0, x: t[0].x, y: t[0].y + 1, cell: at(run, 10, 8), slowLeft: 0 });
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
  assert.equal(hit(mk('flying', 0), 0), 2.5);
});

test('화살탑 4기면 1웨이브를 리크 없이 막는다', () => {
  const run = newRun();
  for (let k = 0; k < 4; k++) assert.equal(place(run, 'arrow', at(run, 21 + k, 8)), null);
  startWave(run);
  while (run.phase === 'wave') step(run);
  assert.equal(run.leaked, 0);
  assert.equal(run.wave, 1);
});

test('일자 벽으로 길을 끊는 설치는 거부 (레인 5줄 → 다섯 번째에서 거부)', () => {
  const run = newRun();
  run.gold = 1e6;
  for (let y = 6; y <= 9; y++) assert.equal(place(run, 'arrow', at(run, 15, y)), null);
  assert.equal(placeError(run, 'arrow', at(run, 15, 10)), '경로를 막습니다');
  // 지그재그 미로는 허용: 다음 열은 반대쪽을 비워 둔다
  for (let y = 7; y <= 10; y++) assert.equal(place(run, 'arrow', at(run, 17, y)), null);
});

test('사격 기록: 쏜 틱에만 남고 다음 틱에 비워진다', () => {
  const run = newRun();
  run.gold = 1e6;
  place(run, 'arrow', at(run, 10, 8));
  startWave(run);
  let shot = null;
  for (let i = 0; i < 2000 && !shot; i++) { step(run); shot = run.shots[0]; }
  assert.ok(shot, '화살탑이 한 번은 쏜다');
  assert.equal(shot.from, 'arrow');
  assert.ok((shot.tx - shot.x) ** 2 + (shot.ty - shot.y) ** 2 <= 4 ** 2 + 1e-9);
  const before = run.shots.length;
  step(run);
  assert.ok(run.shots.length <= before && !run.shots.includes(shot));
});

test('타겟팅 5종 (rule 4): 같은 적 3마리 중 누구를 쏘는가', () => {
  const run = newRun();
  run.gold = 1e6;
  place(run, 'arrow', at(run, 10, 8));
  const t = run.towers[0];
  assert.equal(t.target, 'first');
  // a: 가장 앞섬(목표까지 남은 거리 1) · HP 중간 / b: 가장 뒤 · HP 최대 / c: 타워 바로 옆 · HP 최소
  const mk = (id: number, hp: number, x: number): Enemy => ({ id, type: 'grunt', hp, maxHp: 1000, armor: 0, speed: 0, bounty: 0, x, y: t.y, cell: 0, slowLeft: 0, prefY: 8, wave: 0, blockedBy: -1 });
  const rem: Record<number, number> = { 1: 1, 2: 3, 3: 2 };
  const shot = (mode: Targeting) => {
    assert.equal(setTargeting(run, t.id, mode), null);
    run.enemies = [mk(1, 500, t.x - 3), mk(2, 900, t.x + 3), mk(3, 100, t.x + 0.5)];
    t.cooldown = 0;
    fireTowers(run, (e) => rem[e.id]);
    return run.enemies.find((e) => e.hp < [0, 500, 900, 100][e.id])!.id;
  };
  assert.equal(shot('first'), 1);
  assert.equal(shot('last'), 2);
  assert.equal(shot('strongest'), 2);
  assert.equal(shot('weakest'), 3);
  assert.equal(shot('closest'), 3);
  assert.equal(setTargeting(run, 999, 'last'), '타워 없음');
});
