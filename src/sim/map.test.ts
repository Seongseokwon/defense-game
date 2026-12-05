import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMap, flowField, pathFrom, killZoneLength } from './map.ts';
import { STAGE1_MAP } from './maps.ts';

// 맵 자동 검사 (GDD Risks: 경로 길이 허용폭 ±1). 건설 구역 칸을 점유하는 모든 부분집합에서 킬존이 11~13이어야 한다.
for (const [name, def] of [['stage-1', STAGE1_MAP]] as const) {
  test(`${name}: 모든 타워 배치에서 경로가 열려 있고 킬존 11~13타일`, () => {
    const g = parseMap(def);
    let min = Infinity, max = -Infinity;
    for (let mask = 0; mask < 1 << g.zone.length; mask++) {
      const blocked = new Set(g.zone.filter((_, b) => mask & (1 << b)));
      const path = pathFrom(g, flowField(g, blocked), g.spawn, blocked);
      assert.ok(path, `mask ${mask}: 경로 차단`);
      const kz = killZoneLength(g, path);
      min = Math.min(min, kz);
      max = Math.max(max, kz);
    }
    console.log(`${name} kill zone ${min.toFixed(2)}~${max.toFixed(2)}`);
    assert.ok(min >= 11 - 1e-6 && max <= 13 + 1e-6, `kill zone ${min.toFixed(2)}~${max.toFixed(2)}`);
  });
}

test('완전 차단이면 경로 없음', () => {
  const g = parseMap({ rows: ['C.B.S'] });
  const blocked = new Set([2]);
  assert.equal(pathFrom(g, flowField(g, blocked), g.spawn, blocked), null);
});

test('샌드박스 맵: 구역을 전부 채워도 경로가 열려 있다 (킬존 제약은 검사하지 않음)', async () => {
  const { TEST_MAP } = await import('./maps.ts');
  const g = parseMap(TEST_MAP);
  const all = new Set(g.zone);
  assert.ok(pathFrom(g, flowField(g, all), g.spawn, all));
});
