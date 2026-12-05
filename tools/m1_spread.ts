// 분산 배치 실험: 같은 타워 구성을 섬 하나에 몰기 vs 섬 3개에 나누기. node --experimental-strip-types tools/m1_spread.ts
import { readFileSync } from 'node:fs';
import { playBot, type Plan } from '../src/sim/bot.ts';
import { STAGE1_MAP, TEST_MAP } from '../src/sim/maps.ts';
import { parseMap, flowField, pathFrom, killZoneLength } from '../src/sim/map.ts';
import type { MapDef } from '../src/sim/map.ts';
import type { TowerKind } from '../src/sim/towers.ts';

const stage = JSON.parse(readFileSync(new URL('../docs/data/stage-1.json', import.meta.url), 'utf8'));
const g = parseMap(TEST_MAP);
// 샌드박스 구역 인덱스를 (섬, 섬 안 행·열)로 찾는다. 섬 0=수정 근처, 1=중간, 2=스폰 근처.
const ISLAND_X = [4, 13, 23];
const z = (island: number, row: number, col: number) => g.zone.indexOf((7 + row) * g.w + ISLAND_X[island] + col);
const k = (kind: TowerKind, i: number, r: number, c: number): [TowerKind, number] => [kind, z(i, r, c)];

// 1스테이지 최고 기록 구성(철갑6 대포 대공)을 그대로 옮긴다
const layouts: Record<string, [MapDef, Plan]> = {
  '1스테이지 맵 (섬 1개)': [STAGE1_MAP, [['pierce', 8], ['pierce', 9], ['pierce', 10], ['pierce', 11], ['cannon', 0], ['pierce', 7], ['pierce', 3], ['antiair', 2]]],
  '샌드박스: 스폰 섬에 몰기': [TEST_MAP, [k('pierce', 2, 2, 0), k('pierce', 2, 2, 1), k('pierce', 2, 2, 2), k('pierce', 2, 2, 3), k('cannon', 2, 0, 0), k('pierce', 2, 1, 3), k('pierce', 2, 0, 3), k('antiair', 2, 0, 2)]],
  '샌드박스: 수정 섬에 몰기': [TEST_MAP, [k('pierce', 0, 2, 0), k('pierce', 0, 2, 1), k('pierce', 0, 2, 2), k('pierce', 0, 2, 3), k('cannon', 0, 0, 0), k('pierce', 0, 1, 3), k('pierce', 0, 0, 3), k('antiair', 0, 0, 2)]],
  '샌드박스: 섬 3개에 나누기': [TEST_MAP, [k('pierce', 2, 1, 1), k('pierce', 1, 1, 1), k('pierce', 0, 1, 1), k('pierce', 2, 1, 2), k('cannon', 1, 0, 2), k('pierce', 1, 2, 1), k('pierce', 0, 2, 1), k('antiair', 2, 0, 0)]],
};
for (const [name, [map, plan]] of Object.entries(layouts)) {
  for (const adaptive of [false, true]) {
    const { run, log } = playBot(stage, map, plan, adaptive);
    const gg = parseMap(map), b = new Set(run.towers.flatMap((t) => t.cells));
    const kz = killZoneLength(gg, pathFrom(gg, flowField(gg, b), gg.spawn, b)!);
    console.log(`${name} ${adaptive ? '적응' : '싼순'}: ${run.phase === 'won' ? '클리어 ♥' + run.lives : 'w' + (run.wave + 1) + ' 패배'}  킬존(구역 기준) ${kz.toFixed(1)}  ${log.filter((l) => l.leaked).map((l) => 'w' + l.wave + ':-' + l.leaked).join(' ')}`);
  }
}
