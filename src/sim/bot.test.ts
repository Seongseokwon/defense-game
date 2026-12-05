import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import stage2 from '../../docs/data/stage-2.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { STAGE1_MAP } from './maps.ts';
import { playBot, MAZE_PLAN, COUNTER_PLAN } from './bot.ts';

// 커브는 미로 기준 빌드로 튜닝했다 (D-025). 수치를 바꾸면 tools/sim_curve.ts로 밴드를 다시 확인할 것.
for (const [name, stage] of [['stage-1', stage1], ['stage-2', stage2]] as const) {
  test(`${name}: 미로 기준 빌드는 30웨이브 완주, 미로 없는 혼합 빌드는 그 전에 무너진다`, () => {
    assert.equal(playBot(stage as StageData, STAGE1_MAP, MAZE_PLAN).run.phase, 'won');
    assert.equal(playBot(stage as StageData, STAGE1_MAP, COUNTER_PLAN).run.phase, 'lost');
  });
}
