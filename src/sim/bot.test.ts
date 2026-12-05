import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { STAGE1_MAP } from './maps.ts';
import { playBot, ARROW_PLAN } from './bot.ts';

// 커브 체커와 같은 방향인지 (GDD M1 done): 화살탑만 빌드는 체커의 첫 WALL(1스테이지 21웨이브, D-022 이후)에서 무너진다.
test('화살탑만: 체커 첫 벽(21웨이브)에서 패배', () => {
  const { run } = playBot(stage1 as StageData, STAGE1_MAP, ARROW_PLAN);
  assert.equal(run.phase, 'lost');
  assert.equal(run.wave + 1, 21);
});
