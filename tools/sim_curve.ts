// 시뮬레이션 기반 커브: node --experimental-strip-types tools/sim_curve.ts [stage-1|stage-2] [data-dir]
// 기준 빌드별 웨이브 pressure(= 1 / 첫 리크가 나는 HP 배율). 목표 밴드 0.6~0.95, 1 이상이면 벽.
import { readFileSync } from 'node:fs';
import { simPressure, MAZE_PLAN, COUNTER_PLAN, ARROW_PLAN } from '../src/sim/bot.ts';
import { STAGE1_MAP } from '../src/sim/maps.ts';

const name = process.argv[2] ?? 'stage-1';
const dir = process.argv[3] ?? new URL('../docs/data/', import.meta.url).pathname;
const stage = JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8'));
const builds = { '미로(기준)': [MAZE_PLAN, false], '미로 없음 혼합': [COUNTER_PLAN, false], '화살탑만': [ARROW_PLAN, false] } as const;
const curves = Object.entries(builds).map(([label, [plan, ad]]) => [label, simPressure(stage, STAGE1_MAP, plan, ad)] as const);
console.log(`${name}  wave  ` + curves.map(([l]) => l.padEnd(10)).join(''));
for (let n = 0; n < 30; n++) console.log(`      ${String(n + 1).padStart(4)}  ` + curves.map(([, c]) => (c[n] === undefined ? '-' : c[n].toFixed(2) + (c[n] >= 1 ? '!' : c[n] < 0.6 ? '·' : ' ')).padEnd(10)).join(''));
for (const [l, c] of curves) {
  const wall = c.findIndex((p) => p >= 1);
  console.log(`${l}: ${c.length < 30 ? `${c.length}웨이브에서 런 종료` : '30웨이브 완주'}, 첫 벽 ${wall < 0 ? '없음' : 'w' + (wall + 1)}, 밴드 밖 ${c.filter((p) => p < 0.6 || p > 0.95).length}개`);
}
