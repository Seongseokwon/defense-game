import { test } from 'node:test';
import assert from 'node:assert/strict';
import stage1 from '../../docs/data/stage-1.json' with { type: 'json' };
import stage2 from '../../docs/data/stage-2.json' with { type: 'json' };
import type { StageData } from './stage.ts';
import { STAGE_MAPS } from './maps.ts';
import { playBot, MAZE_PLAN, COUNTER_PLAN, MIXED_PICK } from './bot.ts';
import { emptyMods } from './cards.ts';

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

// 드래프트·주사위·유닛을 켠 M2 규칙에서 기준 타워 빌드가 카드 정책(타워 / 유닛 / 혼합)과 유닛 추가에 관계없이 30웨이브를 깬다.
// 세 빌드 모두 같은 타워 12기 계획이다. 타워를 줄이고 유닛에 기대는 빌드는 아래 테스트 (D-031)
test('M2 규칙: 기준 타워 빌드 + 카드 정책 3종(유닛 유무) 30웨이브 클리어', async () => {
  const { TOWER_PICK, UNIT_PICK, MIXED_PICK, UNIT_PLAN } = await import('./bot.ts');
  for (const [name, stage] of [['stage-1', stage1], ['stage-2', stage2]] as const) {
    for (const [label, pol, units] of [['타워', TOWER_PICK, []], ['유닛', UNIT_PICK, UNIT_PLAN], ['혼합', MIXED_PICK, UNIT_PLAN.slice(0, 2)]] as const) {
      assert.equal(playBot(stage as StageData, STAGE_MAPS[name], COUNTER_PLAN, true, pol, [...units]).run.phase, 'won', `${name} ${label}`);
    }
  }
});

test('드래프트 정책은 주요 전투 수치를 먼저 올리고 모은 조합을 이어 간다', () => {
  const mods = emptyMods();
  const ingredients = { 'tower.range': 4 } as const;
  const cards = [
    { options: [{ key: 'tower.range', value: 0.25 }] },
    { options: [{ key: 'tower.damage', value: 5 }] },
    { options: [{ key: 'common.shield', value: 1 }] },
  ] as const;
  const options = cards.map(card => ({ options: [...card.options] }));
  mods['tower.range'] = 0.5;
  assert.deepEqual(MIXED_PICK(options, mods, ingredients), [1, 0]);
  mods['tower.damage'] = 20;
  assert.deepEqual(MIXED_PICK(options, mods, ingredients), [0, 0]);
  assert.deepEqual(MIXED_PICK(options, mods), [2, 0]);
});

// D-031: 동일한 6기 배치·시드·타워 카드 정책에서 유닛 3기의 생존 기여를 비교한다.
test('D-031: 유닛 3기를 더하면 두 스테이지를 완주하고 평균 라이프가 더 많이 남는다', async () => {
  const { TOWER_PICK, UNIT_PICK, UNIT_PLAN, UNIT_BUILD_PLAN } = await import('./bot.ts');
  const seeds = [1, 2, 3, 4, 5];
  for (const [name, stage] of [['stage-1', stage1], ['stage-2', stage2]] as const) {
    const results = (pol: typeof TOWER_PICK, units: typeof UNIT_PLAN) => seeds.map((seed) => {
      const { run } = playBot(stage as StageData, STAGE_MAPS[name], UNIT_BUILD_PLAN, true, pol, units, seed);
      if (units.length) assert.equal(run.phase, 'won', `${name} seed ${seed} 유닛`);
      return { unitLives: run.lives, won: run.phase === 'won' };
    });
    const withUnits = results(TOWER_PICK, UNIT_PLAN), towersOnly = results(TOWER_PICK, []);
    const lifeDelta = (wonOnly: boolean) => towersOnly.reduce((sum, control, i) =>
      sum + (wonOnly && !control.won ? 0 : withUnits[i].unitLives - control.unitLives), 0);
    assert.ok(lifeDelta(false) > 0, `${name} 평균 라이프 우위`);
    assert.ok(lifeDelta(true) > 0, `${name} 양쪽 완주 시드에서도 평균 라이프 우위`);
    results(UNIT_PICK, UNIT_PLAN); // 유닛 카드 우선 빌드도 전 시드 완주
  }
});
