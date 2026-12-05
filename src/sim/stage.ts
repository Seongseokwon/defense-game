// docs/data/stage-N.json의 형태. 이 파일들이 밸런스 수치의 단일 소스다 (tools/gen_waves.py가 생성).
export interface EnemyGroup {
  type: string;
  hp: number;
  count: number;
  speed: number;   // 타일/초
  spacing: number; // 초
  bounty: number;
  armor: number;
}

export interface Wave {
  groups: EnemyGroup[];
  clear_bonus: number;
}

export interface StageData {
  start_gold: number;
  tower: { cost: number; dps: number };
  kill_zone: number;
  efficiency: number;
  waves: Wave[];
}
