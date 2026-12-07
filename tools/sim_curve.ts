// 시뮬레이션 기반 커브: node --experimental-strip-types tools/sim_curve.ts [stage-1|stage-2] [data-dir]
// 기준 빌드별 웨이브 pressure(= 1 / 첫 리크가 나는 HP 배율). 목표 밴드 0.6~0.95, 1 이상이면 벽.
// 판정 기준은 '미로 없음'(D-026): 미로 없이 업그레이드로 30웨이브를 깰 수 있어야 한다. 미로는 더 쉽게 만드는 보너스.
import { readFileSync } from 'node:fs';
import { simPressure, MAZE_PLAN, COUNTER_PLAN, ARROW_PLAN, TOWER_PICK } from '../src/sim/bot.ts';
import { STAGE_MAPS } from '../src/sim/maps.ts';

const name = process.argv[2] ?? 'stage-1';
const file = process.argv[3]
  ? `${process.argv[3]}/${name}.json`
  : new URL(`../docs/data/${name}.json`, import.meta.url);
const stage = JSON.parse(readFileSync(file, 'utf8'));
const map = STAGE_MAPS[name];
// [계획, 적응형 업그레이드, 드래프트]. 기준 빌드는 적응형 — 다음 웨이브에 모자란 카운터부터 올린다. 카드 0장이 기준(커브는 드래프트 없이 통과)
// '+카드'는 타워 카드를 고른 같은 빌드 — 카드는 마진이라 후반 0.6 근처면 맞다 (D-029)
const builds = { '미로 없음(기준)': [COUNTER_PLAN, true, undefined], '+카드': [COUNTER_PLAN, true, TOWER_PICK], '화살탑만': [ARROW_PLAN, false, undefined], ...(map.maze === false ? {} : { '미로': [MAZE_PLAN, true, undefined] }) } as const;
const curves = Object.entries(builds).map(([label, [plan, ad, draft]]) => [label, simPressure(stage, map, plan, ad, draft)] as const);
console.log(`${name}  wave  ` + curves.map(([l]) => l.padEnd(10)).join(''));
for (let n = 0; n < 30; n++) console.log(`      ${String(n + 1).padStart(4)}  ` + curves.map(([, c]) => (c[n] === undefined ? '-' : c[n].toFixed(2) + (c[n] >= 1 ? '!' : c[n] < 0.6 ? '·' : ' ')).padEnd(10)).join(''));
for (const [l, c] of curves) {
  const wall = c.findIndex((p) => p >= 1);
  console.log(`${l}: ${c.length < 30 ? `${c.length}웨이브에서 런 종료` : '30웨이브 완주'}, 첫 벽 ${wall < 0 ? '없음' : 'w' + (wall + 1)}, 밴드 밖 ${c.filter((p) => p < 0.6 || p > 0.95).length}개`);
}
// 주사위 적군 버프 여유 (dice-wave rule 4b): 기준 빌드의 주사위 웨이브에 HP +20%를 걸어도 0.95 이하여야 한다.
// pressure = 1/(첫 리크 HP 배율)이라 HP ×1.2는 pressure ×1.2와 같다
{
  const base = curves[0][1];
  const worst = Math.max(...[4, 9, 14, 19, 24].map((n) => (base[n] ?? Infinity) * 1.2));
  console.log(`주사위 웨이브 + 적 HP 20%: 최대 ${worst.toFixed(2)} ${worst <= 0.95 ? 'ok' : '— 0.95 초과, 주사위 버프 상한이나 그 웨이브 HP를 낮출 것'}`);
}
