// M1 검증용 자동 플레이어. 고정 배치 계획 → 남는 골드는 업그레이드. 매 틱 골드가 되면 바로 쓴다.
// 카운터 빌드는 다음 웨이브 미리보기(wave-economy rule 9)에서 HP 비중이 가장 큰 적의 카운터를 먼저 올린다.
import type { StageData } from './stage.ts';
import { parseMap, type MapDef } from './map.ts';
import { createRun, step, startWave, type Run } from './run.ts';
import { place, upgrade, upgradeCost, TOWERS, MAX_TIER, type TowerKind } from './towers.ts';

export type Plan = [TowerKind, number, number][]; // [타워, x, y] 앵커(왼쪽 위) 타일 좌표

// 1스테이지 맵(구역 y 7~9, x 3~26) 기준. 타워 12기(TOWER_CAP). 등장 순서대로 카운터를 준비한다 (러너 3 · 스웜 7 · 장갑 11 · 비행 16).
// 카운터는 그 적이 나오기 직전에 산다 — 빙결(DPS 6)·대공을 일찍 사면 초반 화력이 빈다.
export const COUNTER_PLAN: Plan = [
  ['arrow', 22, 7], ['arrow', 23, 7], ['arrow', 22, 9], ['arrow', 23, 9], ['arrow', 24, 7],
  ['cannon', 18, 7], ['pierce', 21, 7], ['pierce', 21, 9], ['frost', 24, 8],
  ['antiair', 20, 7], ['pierce', 24, 9], ['cannon', 16, 7],
];
// 이전 3×4 섬 자리(x 21~24)에 화살탑 12기 — 체커의 화살탑만 커브와 비교용
export const ARROW_PLAN: Plan = Array.from({ length: 12 }, (_, k) => ['arrow', 21 + (k % 4), 7 + Math.floor(k / 4)] as [TowerKind, number, number]);
const COUNTER: Record<string, TowerKind> = { grunt: 'arrow', runner: 'arrow', boss: 'arrow', swarm: 'cannon', armored: 'pierce', flying: 'antiair' };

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
      const [kind, x, y] = plan[next.i];
      if (run.gold < TOWERS[kind].cost) return;
      const err = place(run, kind, y * run.grid.w + x);
      if (err === '적이 지나는 중') return; // 다음 틱에 재시도
      if (err) throw new Error(`plan step ${next.i} ${kind}@${x},${y}: ${err}`); // 계획 오류를 조용히 넘기지 않는다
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

// 미로 기준 빌드: 스폰 쪽부터 지그재그 벽(레인 5줄 중 4칸, 틈은 위·아래 번갈아). 타워 12기.
// 벽 x=25(틈 y10) → x=23(틈 y6) → x=21(틈 y10) → x=19 일부. 카운터는 벽 재료로 섞는다.
// 건설 순서는 COUNTER_PLAN과 같은 원칙(카운터는 등장 직전). 최종 형태:
// 벽 x=23 y6~9 · x=21 y7~10(대공 1×2가 y9~10) · x=19 y6~9(대포 2×2가 x18~19 y6~7) · x=17 일부.
// 첫 벽을 스폰(x=29)에서 6칸 떨어뜨린다 — 붙이면 사거리 절반이 스폰 너머로 낭비된다.
export const MAZE_PLAN: Plan = [
  ['arrow', 23, 6], ['arrow', 23, 7], ['arrow', 23, 8], ['arrow', 23, 9], ['arrow', 21, 7],
  ['cannon', 18, 6], ['pierce', 19, 8], ['pierce', 19, 9], ['frost', 21, 8],
  ['antiair', 21, 9], ['pierce', 17, 9], ['arrow', 17, 10],
];

// 시뮬레이션 기반 pressure: 웨이브 n 직전 상태에서 적 HP를 m배로 올려 첫 리크가 나는 m*를 이분 탐색, pressure = 1/m*.
// 커브 체커(킬존 상수 하나)가 표현 못 하는 미로·타겟팅·사거리 겹침을 그대로 포함한다.
export function simPressure(stage: StageData, map: MapDef, plan: Plan, adaptive = false): number[] {
  const run = createRun(stage, parseMap(map));
  const next = { i: 0 };
  const out: number[] = [];
  const playWave = (r: Run, nx: { i: number }) => {
    const wave = r.wave, before = r.leaked;
    startWave(r);
    while (r.wave === wave && r.phase === 'wave') { spend(r, plan, nx, adaptive); step(r); }
    return r.leaked === before && r.phase !== 'lost';
  };
  while (run.phase === 'build') {
    spend(run, plan, next, adaptive);
    const n = run.wave;
    let lo = 0.05, hi = 8;
    for (let k = 0; k < 12; k++) {
      const m = Math.sqrt(lo * hi);
      const r = structuredClone(run);
      r.stage = { ...r.stage, waves: r.stage.waves.map((w, i) => (i !== n ? w : { ...w, groups: w.groups.map((g) => scaleHp(g, m)) })) };
      r.lives = Infinity; // 측정은 리크 여부만 본다
      if (playWave(r, { ...next })) lo = m; else hi = m;
    }
    out.push(1 / lo);
    playWave(run, next);
  }
  return out;
}

function scaleHp<G extends { hp: number }>(g: G, m: number): G {
  const real = (g as G & { real?: { hp: number; armor: number } }).real;
  return { ...g, hp: g.hp * m, ...(real ? { real: { ...real, hp: real.hp * m } } : {}) };
}
