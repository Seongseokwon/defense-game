// 주사위 웨이브 (dice-wave). 5·10·15·20·25웨이브를 부를 때 2d6. 결과는 런 시드로만 결정된다(rule 7).
// 아직 없음: 광고 리롤(rule 6, M4), 소환 유닛 무료 업그레이드(유닛 구현 때).
import { streamFor } from './cards.ts';

export const DICE_WAVES = [4, 9, 14, 19, 24]; // 0부터 센 웨이브 번호 (= 5·10·15·20·25, 30은 없음 rule 1b)
export const DICE_TAG = 2, SUMS_TAG = 4, DICE_DRAFT_TAG = 3;
export const BUFF = 0.2; // 적군 버프 상한 +20% (rule 4b)
export type Buff = 'hp' | 'speed' | 'count';
export const BUFF_NAME: Record<Buff, string> = { hp: '중장갑 (적 HP +20%)', speed: '돌격 (적 이동속도 +20%)', count: '증원 (적 수 +20%)' };

export const ways = (sum: number) => 6 - Math.abs(sum - 7); // 2d6에서 그 합계가 나오는 경우의 수 (/36)

// 적군 강화 합계 4~5개, 합산 확률 11~14/36 (rule 2b). 가능한 조합 목록에서 하나를 고른다 — 하나씩 뽑고 검사하면 편향된다(Edge cases)
export function sumCombos(): number[][] {
  const out: number[][] = [];
  for (let mask = 0; mask < 1 << 11; mask++) {
    const s = [...Array(11).keys()].filter((i) => mask & (1 << i)).map((i) => i + 2);
    const p = s.reduce((a, x) => a + ways(x), 0);
    if (s.length >= 4 && s.length <= 5 && p >= 11 && p <= 14) out.push(s);
  }
  return out;
}

export function enemySums(seed: number): Record<number, Buff> {
  const rand = streamFor(seed, 0, SUMS_TAG), combos = sumCombos();
  const pick = combos[Math.floor(rand() * combos.length)];
  const buffs: Buff[] = ['hp', 'speed', 'count'];
  return Object.fromEntries(pick.map((s) => [s, buffs[Math.floor(rand() * 3)]]));
}

export function roll(seed: number, wave: number): [number, number] {
  const rand = streamFor(seed, wave, DICE_TAG);
  return [1 + Math.floor(rand() * 6), 1 + Math.floor(rand() * 6)];
}

// 내 쪽 결과 (Numbers 표). 웨이브 한정 효과는 그 웨이브 스폰에 적용된다
export type Outcome =
  | { kind: 'gold'; value: number } | { kind: 'enemySpeed'; value: number } | { kind: 'enemyHp'; value: number }
  | { kind: 'bounty'; value: number } | { kind: 'draft'; gold: number } | { kind: 'upgrade' } | { kind: 'bomb' };
export const OUTCOMES: Record<number, Outcome> = {
  2: { kind: 'gold', value: 120 }, 3: { kind: 'gold', value: 150 }, 4: { kind: 'enemySpeed', value: -0.15 },
  5: { kind: 'gold', value: 180 }, 6: { kind: 'enemySpeed', value: -0.15 }, 7: { kind: 'draft', gold: 0 },
  8: { kind: 'bounty', value: 0.5 }, 9: { kind: 'upgrade' }, 10: { kind: 'enemyHp', value: -0.2 },
  11: { kind: 'bomb' }, 12: { kind: 'draft', gold: 150 },
};
export const BOMB = 0.3; // 레인 전체 적 현재 HP의 30%
// 적군 강화 보상: 흔한 합계(5~9) 150, 희귀(2~4, 10~12) 300 골드, 또는 카드 1장 (rule 4)
export const buffReward = (sum: number) => (sum >= 5 && sum <= 9 ? 150 : 300);

export function outcomeText(o: Outcome): string {
  switch (o.kind) {
    case 'gold': return `골드 +${o.value}`;
    case 'enemySpeed': return `이번 웨이브 적 이동속도 ${Math.round(o.value * 100)}%`;
    case 'enemyHp': return `이번 웨이브 적 HP ${Math.round(o.value * 100)}%`;
    case 'bounty': return `이번 웨이브 바운티 +${o.value * 100}%`;
    case 'draft': return o.gold ? `카드 드래프트 1회 + 골드 ${o.gold}` : '카드 드래프트 1회';
    case 'upgrade': return '다음 타워 업그레이드 1회 무료';
    case 'bomb': return '폭탄 1개 (B: 레인 전체 적 현재 HP 30%)';
  }
}
