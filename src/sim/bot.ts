// M1 검증용 자동 플레이어. 고정 배치 계획 → 남는 골드는 업그레이드. 매 틱 골드가 되면 바로 쓴다.
// 적응형(adaptive)은 다음 웨이브 미리보기(wave-economy rule 9)의 적 HP 비중과 보유 타워의 DPS 비중을 비교해
// 가장 모자란 카운터 종류부터 업그레이드한다 — 비행이 30%인데 대공 DPS가 5%면 대공을 올린다.
import type { StageData } from './stage.ts';
import { parseMap, type MapDef } from './map.ts';
import { createRun, step, startWave, pick, resolveDice, type Run } from './run.ts';
import { effectGain, type Card, type Effect, type Mods } from './cards.ts';
import { comboPickValue, type Ingredients } from './combinations.ts';
import { summon, summonCost, UNITS, type UnitKind } from './units.ts';
import { place, upgrade, upgradeCost, TOWERS, MAX_TIER, type TowerKind } from './towers.ts';

export type Plan = [TowerKind, number, number][]; // [타워, x, y] 앵커(왼쪽 위) 타일 좌표

// 1스테이지 맵(구역 y 7~9, x 3~26) 기준. 타워 12기(TOWER_CAP). 등장 순서대로 카운터를 준비한다 (러너 3 · 스웜 7 · 장갑 11 · 비행 16).
// 카운터는 그 적이 나오기 직전에 산다 — 빙결(DPS 6)·대공을 일찍 사면 초반 화력이 빈다.
// 구성: 화살 5 · 대포 1 · 철갑 2 · 빙결 1 · 대공 3 (비행이 후반 30~50%라 대공 3기)
export const COUNTER_PLAN: Plan = [
  ['arrow', 22, 7], ['arrow', 23, 7], ['arrow', 22, 9], ['arrow', 23, 9], ['arrow', 24, 7],
  ['cannon', 18, 7], ['pierce', 21, 7], ['pierce', 21, 9], ['frost', 24, 8],
  ['antiair', 20, 7], ['antiair', 16, 7], ['antiair', 25, 7],
];
// 이전 3×4 섬 자리(x 21~24)에 화살탑 12기 — 체커의 화살탑만 커브와 비교용
export const ARROW_PLAN: Plan = Array.from({ length: 12 }, (_, k) => ['arrow', 21 + (k % 4), 7 + Math.floor(k / 4)] as [TowerKind, number, number]);
const COUNTER: Record<string, TowerKind> = { grunt: 'arrow', runner: 'arrow', boss: 'arrow', swarm: 'cannon', armored: 'pierce', flying: 'antiair' };

// 주요 전투 수치 → 모아 둔 조합 → 나머지 수치 순으로 고른다. ★가 없으면 수치만 비교한다.
export type DraftPolicy = (cards: Card[], mods?: Mods, ingredients?: Ingredients, units?: boolean) => [number, number];
type EffectOrder = readonly Effect['key'][];
export const prefer = (primary: EffectOrder, secondary: EffectOrder = []): DraftPolicy => {
  const order = [...primary, ...secondary];
  return (cards, mods, ingredients, units = true) => {
    let best: [number, number] = [0, 0], bestPriority = -1, bestRecipe = 0, bestRank = Infinity;
    cards.forEach((card, i) => card.options.forEach((effect, j) => {
      const rank = order.indexOf(effect.key);
      if (rank < 0) return;
      const gain = !mods || effectGain(mods, effect) > 0;
      const isPrimary = gain && rank < primary.length;
      const recipe = !isPrimary && ingredients && effect.key !== 'gold.now' ? comboPickValue(ingredients, effect.key, 0.4, units) : 0;
      const priority = isPrimary ? 3 : recipe > 0 ? 2 : gain ? 1 : 0;
      if (priority < bestPriority) return;
      if (priority === bestPriority && (recipe < bestRecipe || (recipe === bestRecipe && rank >= bestRank))) return;
      best = [i, j];
      bestPriority = priority;
      bestRecipe = recipe;
      bestRank = rank;
    }));
    return best;
  };
};
const COMMON: EffectOrder = ['common.slow', 'common.gold', 'common.shield', 'gold.now'];
const TOWER: EffectOrder = ['tower.damage', 'tower.rate', 'tower.crit', 'tower.pierce', 'tower.range'];
export const TOWER_PICK = prefer([...TOWER, ...COMMON]);
export const UNIT_PICK = prefer(['unit.damage', 'unit.rate', 'unit.crit', 'unit.range', 'unit.pierce'], [...TOWER, ...COMMON]);
export const MIXED_PICK = prefer(
  ['tower.damage', 'unit.damage', 'tower.rate', 'unit.rate', 'tower.crit', 'unit.crit', 'tower.pierce', 'tower.range'],
  ['unit.range', 'unit.pierce', ...COMMON],
);
// 유닛 배치: COUNTER_PLAN 타워 사이 레인 가운데 줄(y8)의 빈 칸 — 타워 사거리 안에서 적을 세운다
export type UnitPlan = [UnitKind, number, number][];
export const UNIT_PLAN: UnitPlan = [['shield', 22, 8], ['hero', 21, 8], ['archer', 23, 8]];
// 유닛 특화 빌드의 타워 6기: 카운터를 하나씩 섞는다(화살 5 + 대포처럼 대공이 없으면 비행 웨이브에서 진다). 두 스테이지 공통 좌표
export const UNIT_BUILD_PLAN: Plan = [['arrow', 22, 7], ['arrow', 22, 9], ['cannon', 18, 7], ['pierce', 21, 7], ['antiair', 20, 7], ['antiair', 24, 7]];
// 대기 중인 선택을 전부 처리: 주사위 적군 강화 보상은 골드, 드래프트는 정책대로
function resolveAll(run: Run, draft: DraftPolicy | undefined) {
  for (let p = run.pending[0]; p; p = run.pending[0]) {
    if (p.kind === 'dice') resolveDice(run, 'gold');
    else pick(run, ...draft!(p.cards, run.mods, run.ingredients, run.roster.length > 0));
  }
}

export interface WaveLog { wave: number; leaked: number; lives: number; gold: number }

// 다음 웨이브의 (카운터 종류별 HP 비중 − 보유 DPS 비중)이 가장 큰 타워 종류
function focus(run: Run): TowerKind {
  const w = run.stage.waves[Math.min(run.wave, run.stage.waves.length - 1)]; // 다음에 부를 웨이브
  const need: Partial<Record<TowerKind, number>> = {};
  let hpSum = 0;
  for (const g of w.groups) { const k = COUNTER[g.type] ?? 'arrow'; need[k] = (need[k] ?? 0) + g.hp * g.count; hpSum += g.hp * g.count; }
  const dps = (t: Run['towers'][number]) => TOWERS[t.kind].damage * TOWERS[t.kind].rate * 5 ** (t.tier - 1);
  const have: Partial<Record<TowerKind, number>> = {};
  let dpsSum = 0;
  for (const t of run.towers) { have[t.kind] = (have[t.kind] ?? 0) + dps(t); dpsSum += dps(t); }
  let best: TowerKind = 'arrow', gap = -Infinity;
  for (const k of Object.keys(need) as TowerKind[]) {
    const d = need[k]! / hpSum - (have[k] ?? 0) / (dpsSum || 1);
    if (d > gap && run.towers.some((t) => t.kind === k)) { gap = d; best = k; }
  }
  return best;
}

function spend(run: Run, plan: Plan, next: { i: number }, adaptive: boolean, units: UnitPlan = []) {
  // 유닛 소환·부활이 먼저 (유닛 빌드는 유닛을 항상 세워 둔다). 부활 비용이 소환 비용의 2배를 넘으면 포기 — 무한 부활은 골드를 다 먹는다 (D-031)
  for (const [kind, x, y] of units) {
    const cost = summonCost(run, kind);
    if (run.units.find((u) => u.kind === kind)?.alive || run.gold < cost || cost > UNITS[kind].cost * 2) continue;
    summon(run, kind, y * run.grid.w + x);
  }
  for (;;) {
    if (next.i < plan.length) {
      const [kind, x, y] = plan[next.i];
      if (run.gold < TOWERS[kind].cost) return;
      const err = place(run, kind, y * run.grid.w + x);
      if (err === '적이 지나는 중' || (err === '경로를 막습니다' && run.enemies.length)) return; // 다음 틱에 재시도 (걷는 적이 갇히는 자리였을 수 있다)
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

export function playBot(stage: StageData, map: MapDef, plan: Plan, adaptive = false, draft?: DraftPolicy, units: UnitPlan = [], seed = 1): { run: Run; log: WaveLog[] } {
  const run = createRun(stage, parseMap(map), seed, { draft: !!draft, dice: !!draft, roster: units.map(([k]) => k) }); // 드래프트 정책이 있으면 M2 전체 규칙(주사위 포함)
  const next = { i: 0 };
  const log: WaveLog[] = [];
  let leakedBefore = 0;
  while (run.phase !== 'won' && run.phase !== 'lost') {
    resolveAll(run, draft);
    spend(run, plan, next, adaptive, units);
    if (run.phase === 'build') startWave(run); // 봇은 겹쳐 부르지 않는다 — 커브는 웨이브를 하나씩 받는 경로로 검증 (D-027)
    step(run);
    if ((run.phase as string) !== 'wave') { // step()이 phase를 바꾸는 걸 TS가 모른다
      log.push({ wave: run.wave, leaked: run.leaked - leakedBefore, lives: run.lives, gold: run.gold });
      leakedBefore = run.leaked;
    }
  }
  return { run, log };
}

// 미로 빌드: COUNTER_PLAN과 같은 구성(화살 5 · 대포 1 · 철갑 2 · 빙결 1 · 대공 3)을 지그재그 벽으로 세운다.
// 벽 x=23 y6~9(틈 y10) · x=21 y7~10(틈 y6) · x=19 y6~9(대포 2×2가 x18~19 y6~7) · x=16 y7~10(대공 1×2 두 개 — 대포가 x18 위쪽을 막으므로 통로를 2칸으로).
// 첫 벽을 스폰(x=29)에서 6칸 떨어뜨린다 — 붙이면 사거리 절반이 스폰 너머로 낭비된다. 건설 순서는 COUNTER_PLAN과 같은 원칙.
export const MAZE_PLAN: Plan = [
  ['arrow', 23, 6], ['arrow', 23, 7], ['arrow', 23, 8], ['arrow', 23, 9], ['arrow', 21, 7],
  ['cannon', 18, 6], ['pierce', 19, 8], ['pierce', 19, 9], ['frost', 21, 10],
  ['antiair', 21, 8], ['antiair', 16, 7], ['antiair', 16, 9],
];

// 시뮬레이션 기반 pressure: 웨이브 n 직전 상태에서 적 HP를 m배로 올려 첫 리크가 나는 m*를 이분 탐색, pressure = 1/m*.
// 커브 체커(킬존 상수 하나)가 표현 못 하는 미로·타겟팅·사거리 겹침을 그대로 포함한다.
export function simPressure(stage: StageData, map: MapDef, plan: Plan, adaptive = false, draft?: DraftPolicy): number[] {
  const run = createRun(stage, parseMap(map), 1, { draft: !!draft });
  const next = { i: 0 };
  const out: number[] = [];
  const playWave = (r: Run, nx: { i: number }) => {
    const before = r.leaked;
    startWave(r);
    while (r.phase === 'wave') {
      if (r.pending.length) { if (r !== run) r.pending = []; else resolveAll(r, draft); } // 측정용 복제본은 이번 웨이브 카드를 받지 않는다
      spend(r, plan, nx, adaptive); step(r);
    }
    if (r === run) resolveAll(r, draft);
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
