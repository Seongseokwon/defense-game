// 소환 유닛 (summon-units). 레인 칸에 골드로 소환, 블로킹 + 사격. 수치는 문서 MVP 4기 + [ASSUMPTION] 전투 규칙(D-030).
// 아직 없음: 소환석·상점·영구 강화(M3), 편성 화면(M2는 ?units=), 드래그 소환.
import { TICK, random, type Run, type Enemy } from './run.ts';
import { cellCenter } from './map.ts';

export type UnitKind = 'hero' | 'shield' | 'archer' | 'mage';
interface UnitDef {
  name: string; cost: number; hp: number;
  damage: number; rate: number; range: number; // DPS = damage × rate (문서 DPS 열)
  block: number; // 동시에 막는 적 수. 0이면 블로킹 안 함
  splash?: number; armorPen?: number;
}
// [ASSUMPTION] HP·막는 수·사거리 (D-030). 비용·DPS는 summon-units MVP 표
export const UNITS: Record<UnitKind, UnitDef> = {
  hero: { name: '주인공', cost: 100, hp: 300, damage: 16, rate: 1, range: 1, block: 2 },
  shield: { name: '방패병', cost: 80, hp: 600, damage: 8, rate: 1, range: 1, block: 3 },
  archer: { name: '궁수', cost: 120, hp: 150, damage: 11, rate: 2, range: 4, block: 0 },
  mage: { name: '마법사', cost: 180, hp: 200, damage: 24, rate: 1, range: 3, block: 1, splash: 3, armorPen: 0.5 },
};
export const UNIT_KINDS = Object.keys(UNITS) as UnitKind[];
export const ROSTER_MAX = 3; // 편성 최대 3기 (rule 6)
export const ENEMY_HIT = 0.04; // [ASSUMPTION] 막힌 적의 공격: 초당 자기 최대 HP의 4% — 후반일수록 유닛이 빨리 죽는다(Edge cases: 유닛은 초반 결정)
const REVIVE = 0.6, REVIVE_STEP = 1.5; // 부활: 소환 비용의 60%, 같은 런에서 부활할 때마다 ×1.5 (rule 6d)
const BLOCK_REACH = 1.5; // 타일. 적 중심이 유닛 중심에서 이 안에 들어오면 막힌다. 1.0이면 레인 5줄 중 3줄만 닿아 유닛이 이득이 안 됐다 (D-031)
const MELEE = 1.01; // 사거리 이하면 근접 — 비행을 못 친다
const SPLASH_RADIUS = 1;

export interface Unit { kind: UnitKind; cell: number; x: number; y: number; hp: number; cooldown: number; alive: boolean; deaths: number }

// 다음 소환(또는 부활) 비용
export function summonCost(run: Run, kind: UnitKind): number {
  const u = run.units.find((u) => u.kind === kind);
  return !u ? UNITS[kind].cost : Math.round(UNITS[kind].cost * REVIVE * REVIVE_STEP ** (u.deaths - 1));
}

export function summonError(run: Run, kind: UnitKind, cell: number): string | null {
  if (!run.roster.includes(kind)) return '편성하지 않은 유닛';
  const u = run.units.find((u) => u.kind === kind);
  if (u?.alive) return '이미 소환됨';
  const c = run.grid.cells[cell];
  if (c === undefined || c === '#' || c === 'C' || c === 'S' || run.blocked.has(cell) || !Number.isFinite(run.dist[cell])) return '레인 칸이 아님';
  if (run.units.some((o) => o.alive && o.cell === cell)) return '다른 유닛이 있음';
  if (run.gold < summonCost(run, kind)) return '골드 부족';
  return null;
}

export function summon(run: Run, kind: UnitKind, cell: number): string | null {
  const err = summonError(run, kind, cell);
  if (err) return err;
  run.gold -= summonCost(run, kind);
  const [x, y] = cellCenter(run.grid, cell);
  const hp = UNITS[kind].hp;
  const u = run.units.find((u) => u.kind === kind);
  if (u) Object.assign(u, { cell, x, y, hp, cooldown: 0, alive: true });
  else run.units.push({ kind, cell, x, y, hp, cooldown: 0, alive: true, deaths: 0 });
  return null;
}

const isFlying = (e: Enemy) => e.type === 'flying';
const blockerOf = (run: Run, e: Enemy) => (e.blockedBy >= 0 && run.units[e.blockedBy]?.alive ? run.units[e.blockedBy] : null);

// 막힌 적이면 true: 움직이지 않고 막은 유닛을 때린다
export function enemyBlocked(run: Run, e: Enemy): boolean {
  const u = blockerOf(run, e);
  if (!u) { e.blockedBy = -1; return false; }
  u.hp -= e.maxHp * ENEMY_HIT * TICK;
  if (u.hp <= 0) { u.alive = false; u.deaths++; }
  return true;
}

// 이동 뒤: 비행이 아닌 적이 여유 있는 블로커에 닿으면 막힌다
export function assignBlocks(run: Run) {
  const held = run.units.map(() => 0);
  for (const e of run.enemies) if (blockerOf(run, e)) held[e.blockedBy]++;
  for (const e of run.enemies) {
    if (e.blockedBy >= 0 || isFlying(e)) continue;
    const i = run.units.findIndex((u, k) => u.alive && held[k] < UNITS[u.kind].block && (u.x - e.x) ** 2 + (u.y - e.y) ** 2 <= BLOCK_REACH ** 2);
    if (i >= 0) { e.blockedBy = i; held[i]++; }
  }
}

export function fireUnits(run: Run, remaining: (e: Enemy) => number) {
  const m = run.mods;
  run.units.forEach((u, idx) => {
    if (!u.alive) return;
    const d = UNITS[u.kind];
    u.cooldown -= TICK;
    if (u.cooldown > 0) return;
    const range = d.range + (d.range > MELEE ? m['unit.range'] : 0);
    const inRange = run.enemies.filter((e) => e.hp > 0 && !(isFlying(e) && d.range <= MELEE) && (e.x - u.x) ** 2 + (e.y - u.y) ** 2 <= range * range);
    if (!inRange.length) { u.cooldown = 0; return; }
    const mine = inRange.filter((e) => e.blockedBy === idx); // 막고 있는 적을 먼저 친다
    const target = (mine.length ? mine : inRange).reduce((a, b) => (remaining(b) < remaining(a) ? b : a));
    const hits = d.splash
      ? run.enemies.filter((e) => e.hp > 0 && (e.x - target.x) ** 2 + (e.y - target.y) ** 2 <= SPLASH_RADIUS ** 2).slice(0, d.splash)
      : [target];
    run.shots.push({ from: u.kind, x: u.x, y: u.y, tx: target.x, ty: target.y });
    for (const e of hits) {
      const crit = m['unit.crit'] > 0 && random(run) < m['unit.crit'] / 100 ? 2 : 1;
      e.hp -= d.damage * (1 + m['unit.damage'] / 100) * (1 - e.armor * (1 - (d.armorPen ?? 0) - m['unit.pierce'] / 100)) * crit;
    }
    u.cooldown += 1 / (d.rate * (1 + m['unit.rate'] / 100));
  });
}
