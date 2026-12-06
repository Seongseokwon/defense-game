// 타워 5종 (towers 문서 표, T1 기준). 설치·업그레이드·매각·사격. Phaser 의존 없음.
import { TICK, random, type Run, type Enemy } from './run.ts';
import { flowField, cellCenter } from './map.ts';

export type TowerKind = 'arrow' | 'pierce' | 'frost' | 'antiair' | 'cannon';

interface TowerDef {
  name: string;
  cost: number;
  size: [number, number]; // [가로, 세로] 타일
  damage: number;
  rate: number; // 회/초
  range: number;
  vsAir: number; // 비행에게 주는 피해 배율
  vsGround: number;
  ignoreArmor?: boolean;
  slow?: boolean;
  splash?: number; // 최대 타격 수
  splashRadius?: number; // 타일
}

// 지상 타워가 비행에게 주는 피해. 50%였을 때 화살탑만 빌드가 30웨이브를 깼다 — 25%로 대공탑을 비행 웨이브의 실제 답으로 만든다 (towers rule 6, D-028)
const GROUND_VS_AIR = 0.25;

export const TOWERS: Record<TowerKind, TowerDef> = {
  arrow: { name: '화살탑', cost: 100, size: [1, 1], damage: 10, rate: 2.0, range: 4.0, vsAir: GROUND_VS_AIR, vsGround: 1 },
  pierce: { name: '철갑탄', cost: 115, size: [1, 1], damage: 40, rate: 0.5, range: 4.0, vsAir: GROUND_VS_AIR, vsGround: 1, ignoreArmor: true },
  frost: { name: '빙결탑', cost: 120, size: [1, 1], damage: 4, rate: 1.5, range: 2.5, vsAir: GROUND_VS_AIR, vsGround: 1, slow: true },
  antiair: { name: '대공탑', cost: 130, size: [1, 2], damage: 15, rate: 2.0, range: 5.0, vsAir: 1, vsGround: 0.5 },
  cannon: { name: '대포탑', cost: 150, size: [2, 2], damage: 18, rate: 0.75, range: 3.5, vsAir: GROUND_VS_AIR, vsGround: 1, splash: 4, splashRadius: 1.5 }, // 반경 1.5: 적이 레인 폭으로 퍼져서(D-024) 1.0이면 여러 마리를 못 맞힌다
};
export const TOWER_KINDS = Object.keys(TOWERS) as TowerKind[];

export const TOWER_CAP = 12; // 타워 수 상한 (towers rule 2, D-023). 땅 크기는 자리만 차지하고 상한은 기 수로 센다
const TIER_MUL = 5; // 티어마다 비용·DPS ×5 (rule 3)
export const MAX_TIER = 3;
const SELL_REFUND = 0.7;
const SLOW_TIME = 1.0; // shortcut: 감속 지속시간은 문서에 없음, 1초 갱신형으로 둠. 빙결탑 튜닝 때 확정

// 타겟팅 (towers rule 4, wave-economy rule 10). 기본 first
export const TARGETINGS = ['first', 'last', 'strongest', 'weakest', 'closest'] as const;
export type Targeting = (typeof TARGETINGS)[number];

export interface Tower {
  id: number;
  kind: TowerKind;
  cells: number[];
  x: number; // 중심 (타일)
  y: number;
  tier: number;
  spent: number;
  cooldown: number;
  target: Targeting;
}

const isFlying = (e: Enemy) => e.type === 'flying';

export function footprint(run: Run, kind: TowerKind, anchor: number): number[] | null {
  const g = run.grid, [w, h] = TOWERS[kind].size;
  const ax = anchor % g.w, ay = Math.floor(anchor / g.w);
  if (ax + w > g.w || ay + h > g.h) return null;
  const cells: number[] = [];
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) cells.push((ay + dy) * g.w + ax + dx);
  return cells;
}

// 설치 가능 여부. null이면 가능, 아니면 거부 이유 (build-hud rule 5 문구).
export function placeError(run: Run, kind: TowerKind, anchor: number): string | null {
  const cells = footprint(run, kind, anchor);
  if (!cells || cells.some((c) => run.grid.cells[c] !== 'B' || run.blocked.has(c))) return '건설 구역 밖';
  if (run.towers.length >= TOWER_CAP) return '타워 수 상한';
  if (run.gold < TOWERS[kind].cost) return '골드 부족';
  const cellOf = (e: Enemy) => Math.floor(e.y) * run.grid.w + Math.floor(e.x);
  if (run.enemies.some((e) => cells.includes(e.cell) || cells.includes(cellOf(e)))) return '적이 지나는 중';
  if (run.units.some((u) => u.alive && cells.includes(u.cell))) return '유닛이 있음';
  const blocked = new Set([...run.blocked, ...cells]);
  const dist = flowField(run.grid, blocked);
  // 스폰과 걷고 있는 모든 적이 목표에 닿아야 한다 (towers rule 1d, build-hud Edge cases)
  if (!Number.isFinite(dist[run.grid.spawn]) || run.enemies.some((e) => !Number.isFinite(dist[e.cell]))) return '경로를 막습니다';
  return null;
}

export function place(run: Run, kind: TowerKind, anchor: number): string | null {
  const err = placeError(run, kind, anchor);
  if (err) return err;
  const cells = footprint(run, kind, anchor)!;
  const cs = cells.map((c) => cellCenter(run.grid, c));
  run.gold -= TOWERS[kind].cost;
  for (const c of cells) run.blocked.add(c);
  run.dist = flowField(run.grid, run.blocked);
  run.towers.push({
    id: run.nextId++, kind, cells, tier: 1, spent: TOWERS[kind].cost, cooldown: 0, target: 'first',
    x: cs.reduce((s, c) => s + c[0], 0) / cs.length, y: cs.reduce((s, c) => s + c[1], 0) / cs.length,
  });
  return null;
}

export const upgradeCost = (t: Tower) => TOWERS[t.kind].cost * TIER_MUL ** t.tier;
export const sellValue = (t: Tower) => Math.floor(t.spent * SELL_REFUND);

export function upgrade(run: Run, id: number): string | null {
  const t = run.towers.find((t) => t.id === id);
  if (!t) return '타워 없음';
  if (t.tier >= MAX_TIER) return '최대 티어';
  if (run.freeUpgrades > 0) { run.freeUpgrades--; t.tier++; return null; } // 주사위 9: 무료 1티어 (매각 환불에는 안 넣는다)
  const cost = upgradeCost(t);
  if (run.gold < cost) return '골드 부족';
  run.gold -= cost;
  t.spent += cost;
  t.tier++;
  return null;
}

export function sell(run: Run, id: number): string | null {
  const t = run.towers.find((t) => t.id === id);
  if (!t) return '타워 없음';
  run.gold += sellValue(t);
  run.towers = run.towers.filter((x) => x !== t);
  for (const c of t.cells) run.blocked.delete(c);
  run.dist = flowField(run.grid, run.blocked); // 필드의 적은 다음 칸에서 새 경로로 전환
  return null;
}

function damage(run: Run, t: Tower, e: Enemy): number {
  const d = TOWERS[t.kind], m = run.mods;
  const base = d.damage * TIER_MUL ** (t.tier - 1) * (isFlying(e) ? d.vsAir : d.vsGround) * (1 + m['tower.damage'] / 100);
  const armor = d.ignoreArmor ? 0 : e.armor * (1 - m['tower.pierce'] / 100);
  const crit = m['tower.crit'] > 0 && random(run) < m['tower.crit'] / 100 ? CRIT_MUL : 1;
  return base * (1 - armor) * crit;
}
const CRIT_MUL = 2; // 치명타 배율 고정 (card-draft Numbers)

// 카드 사거리 보정 포함 사거리 (타일)
export const towerRange = (run: Run, kind: TowerKind) => TOWERS[kind].range + run.mods['tower.range'];

// 타겟팅 변경 명령. 배속 중에도 가능 (rule 9)
export function setTargeting(run: Run, id: number, target: Targeting): string | null {
  const t = run.towers.find((t) => t.id === id);
  if (!t) return '타워 없음';
  t.target = target;
  return null;
}

// 작을수록 우선. first = 목표까지 남은 거리가 가장 짧은 적
const SCORE: Record<Targeting, (t: Tower, e: Enemy, remaining: (e: Enemy) => number) => number> = {
  first: (_t, e, rem) => rem(e),
  last: (_t, e, rem) => -rem(e),
  strongest: (_t, e) => -e.hp,
  weakest: (_t, e) => e.hp,
  closest: (t, e) => (e.x - t.x) ** 2 + (e.y - t.y) ** 2,
};

// 즉시 명중 (그레이박스: 투사체 비행 시간 없음). 타워별 타겟팅, 대공탑은 비행 우선.
export function fireTowers(run: Run, remaining: (e: Enemy) => number) {
  for (const t of run.towers) {
    t.cooldown -= TICK;
    if (t.cooldown > 0) continue;
    const d = TOWERS[t.kind];
    const range = towerRange(run, t.kind);
    const inRange = run.enemies.filter((e) => e.hp > 0 && (e.x - t.x) ** 2 + (e.y - t.y) ** 2 <= range * range);
    if (inRange.length === 0) { t.cooldown = 0; continue; }
    const pool = t.kind === 'antiair' && inRange.some(isFlying) ? inRange.filter(isFlying) : inRange;
    const score = SCORE[t.target];
    const target = pool.reduce((a, b) => (score(t, b, remaining) < score(t, a, remaining) ? b : a));
    const hits = d.splash
      ? run.enemies
          .filter((e) => e.hp > 0 && (e.x - target.x) ** 2 + (e.y - target.y) ** 2 <= (d.splashRadius ?? 0) ** 2)
          .sort((a, b) => (a.x - target.x) ** 2 + (a.y - target.y) ** 2 - ((b.x - target.x) ** 2 + (b.y - target.y) ** 2))
          .slice(0, d.splash)
      : [target];
    run.shots.push({ from: t.kind, x: t.x, y: t.y, tx: target.x, ty: target.y });
    for (const e of hits) {
      e.hp -= damage(run, t, e);
      if (d.slow) e.slowLeft = SLOW_TIME;
    }
    t.cooldown += 1 / (d.rate * (1 + run.mods['tower.rate'] / 100));
  }
}
