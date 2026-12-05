import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import stage2 from '../../docs/data/stage-2.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { STAGE_MAPS } from './maps.ts';
import { playBot, MAZE_PLAN, COUNTER_PLAN } from './bot.ts';

// 커브는 미로 없는 빌드로 튜닝한다 (D-026). 수치를 바꾸면 tools/sim_curve.ts로 밴드를 다시 확인할 것.
for (const [name, stage] of [['stage-1', stage1], ['stage-2', stage2]] as const) {
  test(`${name}: 미로 없는 빌드(업그레이드)로 30웨이브 완주`, () => {
    assert.equal(playBot(stage as StageData, STAGE_MAPS[name], COUNTER_PLAN, true).run.phase, 'won');
  });
}

test('stage-1: 미로를 짜면 더 여유 있게 완주 (라이프가 더 남는다)', () => {
  const maze = playBot(stage1 as StageData, STAGE_MAPS['stage-1'], MAZE_PLAN, true).run;
  const flat = playBot(stage1 as StageData, STAGE_MAPS['stage-1'], COUNTER_PLAN, true).run;
  assert.equal(maze.phase, 'won');
  assert.ok(maze.lives >= flat.lives, `미로 ♥${maze.lives} vs 평지 ♥${flat.lives}`);
});

// GDD M3: 한 타워만으로 25웨이브 이상 불가 (D-028). 비행·장갑이 화살탑을 막아야 한다.
test('화살탑만으로는 25웨이브 전에 진다', async () => {
  const { ARROW_PLAN } = await import('./bot.ts');
  for (const [name, stage] of [['stage-1', stage1], ['stage-2', stage2]] as const) {
    const { run, log } = playBot(stage as StageData, STAGE_MAPS[name], ARROW_PLAN);
    assert.equal(run.phase, 'lost', name);
    assert.ok(log.length < 25, `${name} ${log.length}웨이브까지 버팀`);
  }
});
