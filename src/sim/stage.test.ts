import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import stage2 from '../../docs/data/stage-2.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { createRng } from './rng.ts';

test('스테이지 데이터: 30웨이브, 적 1110마리 (GDD Session)', () => {
  for (const s of [stage1, stage2] as StageData[]) {
    assert.equal(s.waves.length, 30);
    const total = s.waves.flatMap((w) => w.groups).reduce((n, g) => n + g.count, 0);
    assert.equal(total, 1110);
  }
});

test('RNG: 같은 시드면 같은 수열, 범위 [0,1)', () => {
  const a = createRng(42), b = createRng(42);
  for (let i = 0; i < 1000; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
  assert.notEqual(createRng(1)(), createRng(2)());
});
