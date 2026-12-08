import { MAX_STARS, type StatKey } from './cards.ts';

export type ComboGroup = 'tower' | 'unit' | 'mixed';
type Ingredient = readonly [StatKey, 5];
type ComboDefinition = {
  id: string;
  group: ComboGroup;
  name: string;
  family: string;
  recipe: readonly Ingredient[];
  ability: string;
};

// Order also determines the slots in the 4×3 codex.
export const COMBOS = [
  { id: 'freeze', group: 'tower', name: '빙결', family: '감속', recipe: [['common.slow', 5]], ability: '감속 3중첩 시 1.5초 정지 (보스 0.5초)' },
  { id: 'overload', group: 'tower', name: '과부하', family: '치명타', recipe: [['tower.crit', 5], ['tower.rate', 5]], ability: '타워 치명타 시 주변 1타일에 피해 50%' },
  { id: 'piercer', group: 'tower', name: '관통탄', family: '방어관통', recipe: [['tower.pierce', 5], ['tower.range', 5]], ability: '투사체가 뒤의 적 1마리를 더 타격' },
  { id: 'execute', group: 'tower', name: '처형', family: '공격력', recipe: [['tower.damage', 5], ['tower.crit', 5]], ability: '체력 10% 이하인 일반 적을 즉시 처치' },
  { id: 'pursuit', group: 'tower', name: '추격 사격', family: '사거리', recipe: [['tower.range', 5]], ability: '사거리를 벗어나는 적에게 마지막 1발 사격' },
  { id: 'legion', group: 'unit', name: '추적 군단', family: '공격속도', recipe: [['unit.rate', 5], ['unit.range', 5]], ability: '유닛이 레인을 벗어나 적을 추격' },
  { id: 'ironwall', group: 'unit', name: '철벽', family: '블로킹', recipe: [['unit.damage', 5], ['common.shield', 5]], ability: '블로킹 유닛이 적을 2마리까지 붙잡음' },
  { id: 'combo', group: 'unit', name: '연계', family: '치명타', recipe: [['unit.crit', 5]], ability: '유닛 치명타 시 같은 적을 노린 유닛이 추가 타격' },
  { id: 'surge', group: 'unit', name: '마력 폭주', family: '방어관통', recipe: [['unit.pierce', 5], ['unit.damage', 5]], ability: '유닛 공격 3회마다 방어 무시 1타일 광역 피해' },
  { id: 'resonance', group: 'mixed', name: '공명', family: '방어관통', recipe: [['tower.pierce', 5], ['unit.pierce', 5]], ability: '타워·유닛이 같은 적을 때리면 방어관통 +30%p' },
  { id: 'redeploy', group: 'mixed', name: '재배치', family: '골드', recipe: [['common.gold', 5], ['tower.range', 5]], ability: '무리크 웨이브 직후 빌드에서 매각 환불 100%' },
  { id: 'barrier', group: 'mixed', name: '최후의 결계', family: '실드', recipe: [['common.shield', 5], ['unit.range', 5]], ability: '웨이브당 1회, 수정에 닿기 직전 일반 적을 3타일 밀침' },
] as const satisfies readonly ComboDefinition[];

export type Combo = (typeof COMBOS)[number];
export type ComboId = Combo['id'];
export type Ingredients = Partial<Record<StatKey, number>>;
export type Completion = { id: ComboId; wave: number };

export function comboProgress(combo: Combo, ingredients: Ingredients) {
  const total = combo.recipe.reduce<number>((sum, [, count]) => sum + count, 0);
  const matched = combo.recipe.reduce<number>((sum, [key, count]) => sum + Math.min(count, ingredients[key] ?? 0), 0);
  return { matched, total };
}

// 한 장을 더 고를 때 미완성 레시피가 얼마나 가까워지는지 평가한다.
export function comboPickValue(ingredients: Ingredients, key: StatKey, minimumProgress = 0, units = true): number {
  if ((ingredients[key] ?? 0) >= MAX_STARS) return 0;
  return COMBOS.reduce((value, combo) => {
    if (!units && combo.recipe.some(([ingredient]) => ingredient.startsWith('unit.'))) return value;
    if (!combo.recipe.some(([ingredient]) => ingredient === key)) return value;
    const { matched, total } = comboProgress(combo, ingredients);
    const after = (matched + 1) / total;
    if (after === 1) return value + COMBOS.length + 1;
    return after > minimumProgress ? value + after ** 2 : value;
  }, 0);
}

export function comboVisibility(combo: Combo, ingredients: Ingredients, discovered: boolean) {
  if (discovered) return 'discovered';
  const { matched, total } = comboProgress(combo, ingredients);
  return matched > total / 2 ? 'hint' : 'locked';
}

export function recordIngredient(ingredients: Ingredients, completions: Completion[], key: StatKey, wave: number) {
  ingredients[key] = Math.min(MAX_STARS, (ingredients[key] ?? 0) + 1);
  for (const combo of COMBOS) {
    if (!combo.recipe.some(([ingredient]) => ingredient === key) || completions.some(({ id }) => id === combo.id)) continue;
    const { matched, total } = comboProgress(combo, ingredients);
    if (matched === total) completions.push({ id: combo.id, wave });
  }
}
