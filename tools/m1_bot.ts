// M1 검증 요약: node --experimental-strip-types tools/m1_bot.ts [stage-1|stage-2]. 계획별 상세는 tools/m1_plans.ts
import { readFileSync } from 'node:fs';
import { playBot, COUNTER_PLAN, ARROW_PLAN } from '../src/sim/bot.ts';
import { STAGE_MAPS } from '../src/sim/maps.ts';

const name = process.argv[2] ?? 'stage-1';
const stage = JSON.parse(readFileSync(new URL(`../docs/data/${name}.json`, import.meta.url), 'utf8'));
for (const [label, plan, adaptive] of [['카운터 빌드', COUNTER_PLAN, true], ['화살탑만', ARROW_PLAN, false]] as const) {
  const { run, log } = playBot(stage, STAGE_MAPS[name], plan, adaptive);
  console.log(`\n${name} ${label}: ${run.phase === 'won' ? '30웨이브 클리어' : `${run.wave + 1}웨이브 패배`}, 라이프 ${run.lives}, 총 리크 ${run.leaked}`);
  console.log(log.filter((l) => l.leaked > 0).map((l) => `w${l.wave}:-${l.leaked}`).join(' ') || '리크 없음');
}
