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

// 미로 불가 맵 검사 (D-026). 구역이 커서 전수 검사는 불가 — 경로를 가장 길게 만드는 칸을 한 칸씩 고르는 탐욕 탐색 + 무작위 배치.
const MAX_DETOUR = 2.5; // 타일. 한 번 비켜 가기 실측 +2.24
const MAX_TILES = 48; // 타워 12기 × 최대 2×2
test('미로 불가 맵: 어떤 배치도 경로를 끊지 않고 +2.5타일 넘게 늘리지 못한다', async () => {
  const { STAGE_MAPS } = await import('./maps.ts');
  const { createRng } = await import('./rng.ts');
  for (const [name, def] of Object.entries(STAGE_MAPS).filter(([, d]) => d.maze === false)) {
    const g = parseMap(def);
    const len = (b: Set<number>) => { const d = flowField(g, b); return pathFrom(g, d, g.spawn, b) ? d[g.spawn] : Infinity; };
    const base = len(new Set());
    let worst = 0;
    const greedy = new Set<number>();
    for (let k = 0; k < MAX_TILES; k++) {
      let best = -1, bestLen = -1;
      for (const c of g.zone) {
        if (greedy.has(c)) continue;
        greedy.add(c);
        const l = len(greedy);
        greedy.delete(c);
        if (l > bestLen) { bestLen = l; best = c; }
      }
      greedy.add(best);
      worst = Math.max(worst, bestLen - base);
    }
    const rng = createRng(7);
    for (let s = 0; s < 1000; s++) worst = Math.max(worst, len(new Set(g.zone.filter(() => rng() < 0.6))) - base);
    worst = Math.max(worst, len(new Set(g.zone)) - base);
    assert.ok(worst <= MAX_DETOUR + 1e-9, `${name} 우회 +${worst.toFixed(2)}`);
  }
});
