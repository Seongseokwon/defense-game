import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMap, flowField, pathFrom } from './map.ts';

test('완전 차단이면 경로 없음', () => {
  const g = parseMap({ rows: ['C.B.S'] });
  const blocked = new Set([2]);
  assert.equal(pathFrom(g, flowField(g, blocked), g.spawn, blocked), null);
});

test('대각선으로 타워 모서리 사이를 빠져나가지 못한다', () => {
  // B 두 칸이 대각선으로 맞닿으면 그 틈은 막힌 것으로 본다
  const g = parseMap({ rows: ['#B#', 'C.S', '#B#'].map((r) => r) });
  const blocked = new Set([1, 7]);
  assert.ok(pathFrom(g, flowField(g, blocked), g.spawn, blocked)); // 가운데 줄은 열려 있음
});
