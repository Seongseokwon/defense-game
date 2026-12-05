// M1 검증: 배치 계획 × 업그레이드 전략(싼 순 / 다음 웨이브 카운터 우선). node --experimental-strip-types tools/m1_plans.ts [stage-1|stage-2]
import { readFileSync } from 'node:fs';
import { playBot, COUNTER_PLAN, ARROW_PLAN, type Plan } from '../src/sim/bot.ts';
import { STAGE_MAPS } from '../src/sim/maps.ts';

const name = process.argv[2] ?? 'stage-1';
const stage = JSON.parse(readFileSync(new URL(`../docs/data/${name}.json`, import.meta.url), 'utf8'));
// 구역: y 7~9, x 3~26. 타워 12기.
const plans: Record<string, Plan> = {
  '화살12 (스폰 쪽)': ARROW_PLAN,
  '혼합: 화살5 철갑3 대포2 대공1 빙결1 (스폰 쪽)': COUNTER_PLAN,
  '철갑 중심: 화살3 철갑6 대포2 대공1': [
    ['arrow', 22, 7], ['arrow', 23, 7], ['arrow', 22, 9], ['pierce', 23, 9], ['cannon', 18, 7], ['pierce', 21, 7],
    ['pierce', 21, 9], ['pierce', 24, 7], ['antiair', 20, 7], ['pierce', 24, 9], ['cannon', 16, 7], ['pierce', 20, 9],
  ],
  '대공 2기: 화살4 철갑4 대포2 대공2': [
    ['arrow', 22, 7], ['arrow', 23, 7], ['arrow', 22, 9], ['arrow', 23, 9], ['cannon', 18, 7], ['pierce', 21, 7],
    ['pierce', 21, 9], ['antiair', 20, 7], ['pierce', 24, 7], ['pierce', 24, 9], ['cannon', 16, 7], ['antiair', 25, 7],
  ],
  '혼합 구성을 맵 전체에 분산': [
    ['arrow', 25, 7], ['arrow', 19, 9], ['arrow', 13, 7], ['arrow', 7, 9], ['frost', 22, 8], ['cannon', 16, 7],
    ['pierce', 24, 9], ['pierce', 10, 7], ['antiair', 20, 7], ['arrow', 4, 7], ['pierce', 14, 9], ['cannon', 5, 8],
  ],
};
for (const [label, plan] of Object.entries(plans)) for (const adaptive of [false, true]) {
  const { run, log } = playBot(stage, STAGE_MAPS[name], plan, adaptive);
  console.log(`${label} ${adaptive ? '적응' : '싼순'}: ${run.phase === 'won' ? '클리어 ♥' + run.lives : 'w' + (run.wave + 1) + ' 패배'}  ${log.filter((l) => l.leaked).map((l) => 'w' + l.wave + ':-' + l.leaked).join(' ')}`);
}
