import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { STAGE1_MAP } from './maps.ts';
import { playBot, ARROW_PLAN } from './bot.ts';

// 커브 체커와 같은 방향인지 (GDD M1 done): 화살탑만 빌드는 장갑 첫 등장(11웨이브)에서 처음 샌다 (D-016 "화살탑만 11웨이브 벽").
test('화살탑만: 10웨이브까지 리크 0, 11웨이브에서 첫 리크', () => {
  const { log } = playBot(stage1 as StageData, STAGE1_MAP, ARROW_PLAN);
  assert.equal(log.find((l) => l.leaked > 0)?.wave, 11);
});
