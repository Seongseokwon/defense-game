import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { parseMap } from './map.ts';
import { STAGE1_MAP } from './maps.ts';
import { createRun, step, startWave, TICK, BUILD_TIME, START_LIVES } from './run.ts';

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
  assert.equal(run.gold, 400 + 30);
  assert.equal(run.wave, 1);
  assert.equal(run.phase, 'build');
});

test('이동 시간이 경로길이/속도와 1틱 이내 (wave-economy Edge cases)', () => {
  const run = newRun();
  startWave(run);
  const pathLen = run.dist[run.grid.spawn]; // 스폰→목표 거리장 값 = 경로 길이
  let ticks = 0;
  while (run.leaked === 0) { step(run); ticks++; }
  const expect = pathLen / 2.0 / TICK;
  assert.ok(Math.abs(ticks - expect) <= 1.5, `${ticks} vs ${expect}`);
});

test('라이프 0이면 패배, 아래로 내려가지 않음', () => {
  const run = newRun();
  let guard = 0;
  while (run.phase !== 'lost' && guard++ < 60 * 60 * 10) { if (run.phase === 'build') startWave(run); step(run); }
  assert.equal(run.phase, 'lost');
  assert.equal(run.lives, 0);
});
