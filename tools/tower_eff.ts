// 타워 실효 효율 측정: 1티어 타워 1기 + 무한 HP 적 1종을 흘려 실제 피해/초/골드를 잰다(화살탑 vs 그런트 = 1.00).
// node --experimental-strip-types tools/tower_eff.ts
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseMap } from '../src/sim/map.ts';
import { STAGE_MAPS } from '../src/sim/maps.ts';
import { createRun, step, startWave, TICK } from '../src/sim/run.ts';
import { place, TOWERS, TOWER_KINDS, type TowerKind } from '../src/sim/towers.ts';

const stage = JSON.parse(readFileSync(new URL('../docs/data/stage-1.json', import.meta.url), 'utf8'));
const TYPES = ['grunt', 'runner', 'swarm', 'armored', 'flying'];
const ENEMY = Object.fromEntries(stage.waves.flatMap((w: any) => w.groups).map((g: any) => [g.type, g]));

export function efficiency(kind: TowerKind, type: string, seconds = 60): number {
  const g = ENEMY[type];
  const st = { ...stage, waves: [{ groups: [{ ...g, count: Math.round(seconds / 0.5), spacing: type === 'swarm' ? 0.45 : 0.5, real: { hp: 1e9, armor: g.real.armor } }], clear_bonus: 0 }] };
  const run = createRun(st, parseMap(STAGE_MAPS['stage-1']), 3);
  run.gold = 1e6;
  place(run, kind, 8 * run.grid.w + 15); // 레인 한가운데(x15, y8) — 앞뒤로 사거리가 다 쓰인다
  startWave(run);
  let dealt = 0, t = 0;
  while (run.phase === 'wave' && t < seconds + 30) {
    const before = run.enemies.reduce((s, e) => s + e.hp, 0), ids = run.enemies.length;
    step(run);
    if (run.enemies.length === ids) dealt += before - run.enemies.reduce((s, e) => s + e.hp, 0);
    else dealt += Math.max(0, before - run.enemies.reduce((s, e) => s + e.hp, 0) - 1e9 * (ids - run.enemies.length)); // 리크한 적 제외
    t += TICK;
  }
  return dealt / seconds / TOWERS[kind].cost;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = efficiency('arrow', 'grunt');
  console.log('타워 \\ 적      ' + TYPES.map((t) => t.padEnd(9)).join(''));
  for (const k of TOWER_KINDS) console.log(TOWERS[k].name.padEnd(8) + TYPES.map((t) => (efficiency(k, t) / base).toFixed(2).padEnd(9)).join(''));
}
