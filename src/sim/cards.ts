// 카드 드래프트 (card-draft). 효과는 가산 + 상한(D-005). 제시는 런 시드로만 결정된다(rule 10).
// 아직 없음: 레어도·epic(rule 6), 광고 4장(rule 9, M4).
import { rngStep } from './rng.ts';

export type StatKey =
  | 'tower.damage' | 'tower.rate' | 'tower.range' | 'tower.crit' | 'tower.pierce'
  | 'unit.damage' | 'unit.rate' | 'unit.range' | 'unit.crit' | 'unit.pierce'
  | 'common.gold' | 'common.slow' | 'common.shield';

export interface Effect { key: StatKey | 'gold.now'; value: number }
export interface Card { options: Effect[] } // 1개 = 일반, 2개 = 택1 카드(rule 4b)

// [카드 1장 수치, 단독 상한] — card-draft Numbers. %p 단위는 퍼센트 그대로(15 = +15%p)
export const STATS: Record<StatKey, { name: string; value: number; cap: number; unit: string }> = {
  'tower.damage': { name: '타워 공격력', value: 5, cap: 20, unit: '%' },
  'tower.rate': { name: '타워 공격속도', value: 4, cap: 20, unit: '%' },
  'tower.range': { name: '타워 사거리', value: 0.25, cap: 0.5, unit: '타일' },
  'tower.crit': { name: '타워 치명타', value: 4, cap: 20, unit: '%' },
  'tower.pierce': { name: '타워 방어관통', value: 5, cap: 10, unit: '%' },
  // 소환 유닛 대상 (rule 4, 4a): 타워와 같은 수치, 상한은 따로 센다
  'unit.damage': { name: '유닛 공격력', value: 5, cap: 20, unit: '%' },
  'unit.rate': { name: '유닛 공격속도', value: 4, cap: 20, unit: '%' },
  'unit.range': { name: '유닛 사거리(원거리)', value: 0.25, cap: 0.5, unit: '타일' },
  'unit.crit': { name: '유닛 치명타', value: 4, cap: 20, unit: '%' },
  'unit.pierce': { name: '유닛 방어관통', value: 5, cap: 10, unit: '%' },
  'common.gold': { name: '골드 획득', value: 2, cap: 4, unit: '%' },
  'common.slow': { name: '감속 강화', value: 5, cap: 20, unit: '%' },
  'common.shield': { name: '수정 구슬 실드', value: 1, cap: 5, unit: '라이프' },
};
export const STAT_KEYS = Object.keys(STATS) as StatKey[];
// 화력 공동 상한 (rule 4c): 이 키들의 합계. 치명타(x2)도 기대 DPS를 같은 %만큼 올리므로 같이 묶는다
export const JOINT = { keys: ['tower.damage', 'tower.rate', 'tower.crit'] as StatKey[], cap: 20 };
const UNIT_JOINT = { keys: ['unit.damage', 'unit.rate', 'unit.crit'] as StatKey[], cap: 20 }; // 대상 클래스별로 따로 센다 (rule 4a)
const jointOf = (key: StatKey) => [JOINT, UNIT_JOINT].find((j) => j.keys.includes(key));
const jointSum = (m: Mods, j: { keys: StatKey[] }) => j.keys.reduce((s, k) => s + m[k], 0);
const CHOICE_SHARE = 0.3; // 택1 카드 비율 (rule 4b)
// 택1 카드 조합. 같은 드래프트에서 키가 겹치지 않아야 한다(rule 7)
const CHOICES: [StatKey, StatKey][] = [
  ['tower.damage', 'tower.range'], ['tower.rate', 'tower.crit'], ['tower.pierce', 'tower.crit'],
  ['common.gold', 'common.shield'], ['common.slow', 'tower.range'], ['unit.damage', 'unit.range'], ['unit.rate', 'tower.rate'],
];

export type Mods = Record<StatKey, number>;
export const emptyMods = (): Mods => Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Mods;

export const MAX_STARS = 5;
export type Stars = Partial<Record<StatKey, number>>;
// 수치 상한과 별개로 5★까지 제시한다 (D-035).
export function available(stars: Stars, key: StatKey, units = true): boolean {
  return (units || !key.startsWith('unit.')) && (stars[key] ?? 0) < MAX_STARS;
}

// 개별·공동 상한을 적용한 뒤 실제로 오르는 수치.
export function effectGain(mods: Mods, e: Effect): number {
  if (e.key === 'gold.now') return e.value;
  let v = Math.min(e.value, STATS[e.key].cap - mods[e.key]);
  const j = jointOf(e.key);
  if (j) v = Math.min(v, j.cap - jointSum(mods, j));
  return Math.max(0, v);
}

export function apply(mods: Mods, e: Effect): number {
  const gain = effectGain(mods, e);
  if (e.key === 'gold.now') return gain;
  mods[e.key] += gain;
  return 0;
}

// hash(run_seed, wave_n, tag) — 스폰 RNG와 분리된 스트림이라 플레이 내용이 제시 카드를 바꾸지 않는다
export function streamFor(seed: number, wave: number, tag: number): () => number {
  let s = (seed ^ Math.imul(wave + 1, 0x9e3779b1) ^ Math.imul(tag, 0x85ebca6b)) >>> 0;
  return () => { const [n, r] = rngStep(s); s = n; return r; };
}
export const DRAFT_TAG = 1;
export const FILL = { partial: 25, empty: 50 }; // 풀 부족 시 골드 카드 (Edge cases)

export function drawCards(stars: Stars, rand: () => number, units = false, n = 3): Card[] {
  const used = new Set<StatKey>();
  const out: Card[] = [];
  const pick = <T extends StatKey | [StatKey, StatKey]>(xs: T[]): T => {
    const weight = (x: T) => {
      const keys: StatKey[] = typeof x === 'string' ? [x] : x;
      return keys.some((k) => (stars[k] ?? 0) > 0) ? 2 : 1;
    };
    let ticket = rand() * xs.reduce((sum, x) => sum + weight(x), 0);
    return xs.find((x) => (ticket -= weight(x)) < 0) ?? xs[xs.length - 1];
  };
  const any = STAT_KEYS.some((k) => available(stars, k, units));
  for (let i = 0; i < n; i++) {
    const free = (k: StatKey) => !used.has(k) && available(stars, k, units);
    const choices = CHOICES.filter(([a, b]) => free(a) && free(b));
    const singles = STAT_KEYS.filter(free);
    let keys: StatKey[] | null = null;
    if (choices.length && rand() < CHOICE_SHARE) keys = pick(choices);
    else if (singles.length) keys = [pick(singles)];
    if (!keys) { out.push({ options: [{ key: 'gold.now', value: any ? FILL.partial : FILL.empty }] }); continue; }
    keys.forEach((k) => used.add(k));
    out.push({ options: keys.map((k) => ({ key: k, value: STATS[k].value })) });
  }
  return out;
}

export function effectText(e: Effect): string {
  if (e.key === 'gold.now') return `골드 +${e.value}`;
  const s = STATS[e.key];
  return `${s.name} +${e.value}${s.unit === '%' ? '%p' : s.unit}`;
}
