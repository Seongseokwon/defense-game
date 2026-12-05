import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { parseMap } from './map.ts';
import { STAGE1_MAP } from './maps.ts';
import { createRun, step, startWave, canStart, TICK, BUILD_TIME, START_LIVES, START_COOLDOWN } from './run.ts';

const newRun = () => createRun(stage1 as StageData, parseMap(STAGE1_MAP));

test('빌드 페이즈 10초가 지나면 웨이브가 자동 시작', () => {
  const run = newRun();
  for (let i = 0; i < Math.ceil(BUILD_TIME / TICK) + 1; i++) step(run);
  assert.equal(run.phase, 'wave');
});

test('방어 없이 1웨이브: 8마리 전부 리크, 바운티 없음, 클리어 보너스 지급', () => {
  const run = newRun();
  startWave(run);
  let t = 0;
  while (run.phase === 'wave' && t++ < 60 * 60) step(run);
  assert.equal(run.lives, START_LIVES - 8);
  assert.equal(run.gold, stage1.start_gold + stage1.waves[0].clear_bonus);
  assert.equal(run.wave, 1);
  assert.equal(run.phase, 'build');
});

test('이동 시간: 최단 경로 이상, 최단 + 3타일 이하 (적마다 경로가 달라도 크게 돌지 않는다, 실측 최대 +2.8)', () => {
  const run = newRun();
  startWave(run);
  const shortest = run.dist[run.grid.spawn]; // 스폰→목표 최단 거리
  const spawnT = new Map<number, number>(), times: number[] = [];
  let prev = new Set<number>();
  while (run.phase === 'wave') {
    step(run);
    const now = new Set(run.enemies.map((e) => e.id));
    for (const id of now) if (!spawnT.has(id)) spawnT.set(id, run.tick);
    for (const id of prev) if (!now.has(id)) times.push((run.tick - spawnT.get(id)! + 1) * TICK);
    prev = now;
  }
  assert.equal(times.length, 8);
  for (const t of times) assert.ok(t * 2.0 >= shortest - 0.05 && t * 2.0 <= shortest + 3, `${(t * 2).toFixed(2)} vs ${shortest.toFixed(2)}`);
});

test('적마다 다른 줄로 간다', () => {
  const run = newRun();
  startWave(run);
  const rows = new Set<number>();
  while (run.phase === 'wave') { step(run); for (const e of run.enemies) if (e.x > 10 && e.x < 20) rows.add(Math.floor(e.y)); }
  assert.ok(rows.size >= 3, `줄 ${[...rows]}`);
});

test('라이프 0이면 패배, 아래로 내려가지 않음', () => {
  const run = newRun();
  let guard = 0;
  while (run.phase !== 'lost' && guard++ < 60 * 60 * 10) { if (run.phase === 'build') startWave(run); step(run); }
  assert.equal(run.phase, 'lost');
  assert.equal(run.lives, 0);
});

// 웨이브 중첩 (wave-economy rule 1b·1c, D-027)
const ticks = (run: ReturnType<typeof newRun>, sec: number) => { for (let i = 0; i < Math.round(sec / TICK); i++) step(run); };

test('중첩: START는 웨이브 시작 5초 뒤 다시 가능, 동시 진행은 최대 2개', () => {
  const run = newRun();
  assert.ok(startWave(run));
  assert.equal(canStart(run), false);
  ticks(run, START_COOLDOWN - 0.5);
  assert.equal(startWave(run), false, '5초 전');
  ticks(run, 0.6);
  assert.ok(startWave(run), '5초 후');
  assert.equal(run.active.length, 2);
  ticks(run, START_COOLDOWN + 1);
  assert.equal(canStart(run), false, '2개 진행 중');
  assert.equal(run.wave, 2);
});

test('중첩: 웨이브별 정산 — 두 웨이브 보너스를 모두 받고, 둘 다 끝나야 빌드 페이즈', () => {
  const run = newRun();
  startWave(run);
  ticks(run, START_COOLDOWN);
  startWave(run);
  let t = 0, sawOne = false;
  while (run.phase === 'wave' && t++ < 60 * 120) { step(run); if (run.active.length === 1) sawOne = true; }
  assert.ok(sawOne, '앞 웨이브가 먼저 정산된다');
  assert.equal(run.phase, 'build');
  assert.equal(run.gold, stage1.start_gold + stage1.waves[0].clear_bonus + stage1.waves[1].clear_bonus);
  assert.equal(run.lives, START_LIVES - stage1.waves[0].groups[0].count - stage1.waves[1].groups[0].count);
});

test('중첩: 마지막 웨이브를 부른 뒤엔 START 없음, 남은 웨이브가 다 정리돼야 클리어', () => {
  const run = newRun();
  run.lives = Infinity;
  run.wave = run.stage.waves.length - 2;
  startWave(run);
  ticks(run, START_COOLDOWN);
  startWave(run);
  assert.equal(canStart(run), false);
  let t = 0;
  while (run.phase === 'wave' && t++ < 60 * 300) { step(run); if (run.active.length) assert.notEqual(run.phase, 'won'); }
  assert.equal(run.phase, 'won');
});
