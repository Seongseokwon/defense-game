// M1 검증용 자동 플레이어. 고정 배치 계획 → 남는 골드는 업그레이드. 매 틱 골드가 되면 바로 쓴다.
// 카운터 빌드는 다음 웨이브 미리보기(wave-economy rule 9)에서 HP 비중이 가장 큰 적의 카운터를 먼저 올린다.
import type { StageData } from './stage.ts';
import { parseMap, type MapDef } from './map.ts';
import { createRun, step, startWave, type Run } from './run.ts';
import { place, upgrade, upgradeCost, TOWERS, MAX_TIER, type TowerKind } from './towers.ts';

export type Plan = [TowerKind, number][]; // [타워, 건설 구역 인덱스(행 우선)]

// 섬 3×4: 0-3 / 4-7 / 8-11. 대포 2×2(0,1,4,5) + 대공 1×2(2,6) + 1×1 여섯 칸 = 12.
// 등장 순서대로 카운터를 준비한다 (러너 3 · 스웜 7 · 장갑 11 · 비행 16).
export const COUNTER_PLAN: Plan = [['arrow', 8], ['arrow', 9], ['arrow', 10], ['frost', 3], ['cannon', 0], ['pierce', 11], ['pierce', 7], ['antiair', 2]];
const COUNTER: Record<string, TowerKind> = { grunt: 'arrow', runner: 'arrow', boss: 'arrow', swarm: 'cannon', armored: 'pierce', flying: 'antiair' };
export const ARROW_PLAN: Plan = Array.from({ length: 12 }, (_, k) => ['arrow', k] as [TowerKind, number]);

export interface WaveLog { wave: number; leaked: number; lives: number; gold: number }

// 다음에 올 웨이브에서 HP 합이 가장 큰 적 타입의 카운터
function focus(run: Run): TowerKind {
  const w = run.stage.waves[run.phase === 'build' ? run.wave : Math.min(run.wave + 1, run.stage.waves.length - 1)];
  const hp: Record<string, number> = {};
  for (const g of w.groups) hp[g.type] = (hp[g.type] ?? 0) + g.hp * g.count;
  const top = Object.entries(hp).sort((a, b) => b[1] - a[1])[0][0];
  return COUNTER[top] ?? 'arrow';
}

function spend(run: Run, plan: Plan, next: { i: number }, adaptive: boolean) {
  for (;;) {
    if (next.i < plan.length) {
      const [kind, z] = plan[next.i];
      if (run.gold < TOWERS[kind].cost) return;
      if (place(run, kind, run.grid.zone[z])) return; // 적이 지나는 중 등: 다음 틱에 재시도
      next.i++;
      continue;
    }
    const open = run.towers.filter((t) => t.tier < MAX_TIER).sort((a, b) => upgradeCost(a) - upgradeCost(b));
    const f = adaptive ? focus(run) : null;
    const t = open.find((t) => t.kind === f) ?? open[0];
    if (!t || upgrade(run, t.id)) return;
  }
}

export function playBot(stage: StageData, map: MapDef, plan: Plan, adaptive = false): { run: Run; log: WaveLog[] } {
  const run = createRun(stage, parseMap(map));
  const next = { i: 0 };
  const log: WaveLog[] = [];
  let leakedBefore = 0;
  while (run.phase !== 'won' && run.phase !== 'lost') {
    spend(run, plan, next, adaptive);
    if (run.phase === 'build') startWave(run);
    const wave = run.wave;
    step(run);
    if (run.wave !== wave || (run.phase as string) === 'lost') { // step()이 phase를 바꾸는 걸 TS가 모른다
      log.push({ wave: wave + 1, leaked: run.leaked - leakedBefore, lives: run.lives, gold: run.gold });
      leakedBefore = run.leaked;
    }
  }
  return { run, log };
}
