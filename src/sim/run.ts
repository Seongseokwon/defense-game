// 런 상태와 고정 틱 시뮬레이션. Phaser 의존 없음 (D-004). 좌표 단위는 타일.
import type { StageData, EnemyGroup } from './stage.ts';
import { type Grid, flowField, neighbors, cellCenter } from './map.ts';
import { rngStep } from './rng.ts';
import { type Tower, fireTowers } from './towers.ts';
import { type Card, type Mods, emptyMods, drawCards, streamFor, apply, DRAFT_TAG } from './cards.ts';

export const TICK = 1 / 60;
export const BUILD_TIME = 10; // 빌드 페이즈 최대 대기 (wave-economy rule 1)
export const START_LIVES = 20;
export const START_COOLDOWN = 5; // 웨이브 시작 후 START가 다시 나타나기까지 (wave-economy rule 1b, D-027)
export const MAX_ACTIVE = 2; // 동시 진행 웨이브 상한 (D-027)
const BOSS_LEAK = 5;

export interface Enemy {
  id: number;
  type: string;
  hp: number;
  maxHp: number;
  armor: number;
  speed: number;
  bounty: number;
  x: number;
  y: number;
  cell: number; // 지금 향하는 칸
  slowLeft: number; // 감속 남은 시간(초)
  prefY: number; // 선호하는 줄(타일 y). 적마다 다른 경로를 만든다
  wave: number; // 소속 웨이브 (웨이브별 정산, rule 1c)
}

// 진행 중인 웨이브. 웨이브마다 스폰 시계가 따로 돈다
export interface ActiveWave {
  n: number;
  time: number;
  spawns: { t: number; g: EnemyGroup }[];
  spawnIdx: number;
}

export type Phase = 'build' | 'wave' | 'won' | 'lost';

// 플레이어 선택 대기. 하나라도 있으면 게임 클럭이 멈춘다 (card-draft rule 8). 같은 틱에 두 웨이브가 정리될 수 있어 큐다
export type Pending = { kind: 'draft'; wave: number; cards: Card[] };

export interface Run {
  stage: StageData;
  grid: Grid;
  tick: number;
  gold: number;
  lives: number;
  wave: number; // 다음에 부를 웨이브 (0부터). 부른 웨이브 수와 같다
  phase: Phase; // build = 진행 중 웨이브 0개, wave = 1개 이상
  buildLeft: number;
  active: ActiveWave[];
  enemies: Enemy[];
  blocked: Set<number>;
  towers: Tower[];
  dist: Float64Array;
  nextId: number;
  leaked: number; // 이번 런 누적 리크 마리 수
  rng: number; // 시드 RNG 상태 (D-004: 모든 난수는 여기서)
  seed: number; // 런 시드. 드래프트·주사위는 hash(seed, wave, tag)로 따로 뽑는다 (card-draft rule 10)
  draft: boolean; // false면 드래프트 없음 — 커브 검증은 카드 0장 기준 (wave-economy: 커브는 드래프트 없이 통과)
  pending: Pending[];
  mods: Mods; // 카드 누적 효과
  picks: number;
}

export function createRun(stage: StageData, grid: Grid, seed = 1, opts: { draft?: boolean } = {}): Run {
  const blocked = new Set<number>();
  return {
    stage, grid, tick: 0, gold: stage.start_gold, lives: START_LIVES, wave: 0, phase: 'build',
    buildLeft: BUILD_TIME, active: [], enemies: [], blocked, towers: [],
    dist: flowField(grid, blocked), nextId: 1, leaked: 0, rng: seed,
    seed, draft: opts.draft ?? false, pending: [], mods: emptyMods(), picks: 0,
  };
}

// 그룹은 순서대로, 그룹 안에서는 spacing 간격으로 나온다 (보스는 첫 그룹, enemies rule 7).
function schedule(groups: EnemyGroup[]): { t: number; g: EnemyGroup }[] {
  const out: { t: number; g: EnemyGroup }[] = [];
  let t = 0;
  for (const g of groups) for (let k = 0; k < g.count; k++) { out.push({ t, g }); t += g.spacing; }
  return out;
}

// START를 누를 수 있는가: 빌드 페이즈, 또는 가장 최근 웨이브가 5초 지났고 진행 중 웨이브가 2개 미만
export function canStart(run: Run): boolean {
  if (run.wave >= run.stage.waves.length || run.pending.length) return false;
  if (run.phase === 'build') return true;
  return run.phase === 'wave' && run.active.length < MAX_ACTIVE && run.active[run.active.length - 1].time >= START_COOLDOWN - 1e-9; // 1/60 누적 오차
}

export function startWave(run: Run): boolean {
  if (!canStart(run)) return false;
  run.phase = 'wave';
  run.active.push({ n: run.wave, time: 0, spawns: schedule(run.stage.waves[run.wave].groups), spawnIdx: 0 });
  run.wave++;
  return true;
}

export function random(run: Run): number {
  const [s, r] = rngStep(run.rng);
  run.rng = s;
  return r;
}

const LANE_SPREAD = 2; // shortcut: 선호 줄 = 스폰 줄 ±2 (레인 5줄 가정). 레인 폭이 다른 맵이 생기면 맵 데이터로
const SLOW = 0.4; // 빙결 기본 감속 40% (towers). 카드로 +40%p까지
const ROW_PULL = 1.0; // 선호 줄 쪽으로 끌리는 세기. 0.82(대각선 추가 비용) 초과여야 실제로 줄을 옮긴다

function spawn(run: Run, g: EnemyGroup, wave: number) {
  const [x, y] = cellCenter(run.grid, run.grid.spawn);
  const prefY = y + (random(run) * 2 - 1) * LANE_SPREAD;
  const real = (g as EnemyGroup & { real?: { hp: number; armor: number } }).real ?? g;
  run.enemies.push({
    id: run.nextId++, type: g.type, hp: real.hp, maxHp: real.hp, armor: real.armor,
    speed: g.speed, bounty: g.bounty, x, y, cell: run.grid.spawn, slowLeft: 0, prefY, wave,
  });
}

// 다음 칸: 목표까지 거리가 줄어드는 이웃 중 (거리 + 이동비용 + 선호 줄과의 차이)가 가장 작은 칸.
// 거리가 엄격히 줄어드는 칸만 고르므로 반드시 목표에 닿는다. 넓은 길에선 적마다 다른 줄로 퍼지고, 좁은 통로에선 모인다.
export function enemyStep(run: Run, e: Enemy, from: number): number {
  let best = -1, bestS = Infinity;
  for (const [n, c] of neighbors(run.grid, from, run.blocked)) {
    if (run.dist[n] >= run.dist[from] - 1e-9) continue;
    const s = run.dist[n] + c + ROW_PULL * Math.abs(Math.floor(n / run.grid.w) + 0.5 - e.prefY);
    if (s < bestS) { bestS = s; best = n; }
  }
  return best;
}

// 이동: 남은 이동거리를 다음 칸으로 이어 쓴다 (wave-economy Edge cases: 빠른 적이 코너에서 멈추지 않게).
// 반환값 true = 수정 구슬 도달.
function moveEnemy(run: Run, e: Enemy): boolean {
  let move = e.speed * (e.slowLeft > 0 ? 1 - SLOW - run.mods['common.slow'] / 100 : 1) * TICK;
  e.slowLeft = Math.max(0, e.slowLeft - TICK);
  while (move > 0) {
    const [tx, ty] = cellCenter(run.grid, e.cell);
    const d = Math.hypot(tx - e.x, ty - e.y);
    if (d > move) {
      e.x += ((tx - e.x) / d) * move;
      e.y += ((ty - e.y) / d) * move;
      return false;
    }
    e.x = tx; e.y = ty; move -= d;
    if (run.dist[e.cell] === 0) return true;
    e.cell = enemyStep(run, e, e.cell);
  }
  return false;
}

// 경로 진행도: 목표까지 남은 거리. 작을수록 앞선 적 (타겟팅 first).
export function remaining(run: Run, e: Enemy): number {
  const [cx, cy] = cellCenter(run.grid, e.cell);
  return run.dist[e.cell] + Math.hypot(cx - e.x, cy - e.y);
}

const withGold = (run: Run, g: number) => Math.round(g * (1 + run.mods['common.gold'] / 100));

// 대기 중인 첫 드래프트에서 카드 card의 option번째 효과를 고른다. 실패 시 이유 문자열
export function pick(run: Run, card: number, option = 0): string | null {
  const p = run.pending[0];
  if (!p || p.kind !== 'draft') return '드래프트 대기 아님';
  const e = p.cards[card]?.options[option];
  if (!e) return '없는 카드';
  run.gold += apply(run.mods, e);
  if (e.key === 'common.shield') run.lives += e.value;
  run.picks++;
  run.pending.shift();
  return null;
}

// 1틱 진행.
export function step(run: Run) {
  if (run.phase === 'won' || run.phase === 'lost' || run.pending.length) return;
  run.tick++;
  if (run.phase === 'build') {
    run.buildLeft -= TICK;
    if (run.buildLeft <= 0) startWave(run);
    return;
  }
  for (const a of run.active) {
    a.time += TICK;
    while (a.spawnIdx < a.spawns.length && a.spawns[a.spawnIdx].t <= a.time) spawn(run, a.spawns[a.spawnIdx++].g, a.n);
  }

  run.enemies = run.enemies.filter((e) => {
    if (!moveEnemy(run, e)) return true;
    run.lives = Math.max(0, run.lives - (e.type === 'boss' ? BOSS_LEAK : 1)); // 리크는 바운티 없음 (rule 5)
    run.leaked++;
    return false;
  });
  if (run.lives === 0) { run.phase = 'lost'; return; }

  fireTowers(run, (e) => remaining(run, e));
  for (const e of run.enemies) if (e.hp <= 0) run.gold += withGold(run, e.bounty);
  run.enemies = run.enemies.filter((e) => e.hp > 0);

  // 웨이브별 정산 (rule 1c): 다 나왔고 남은 적이 없으면 그 웨이브의 클리어 보너스
  run.active = run.active.filter((a) => {
    if (a.spawnIdx < a.spawns.length || run.enemies.some((e) => e.wave === a.n)) return true;
    run.gold += withGold(run, run.stage.waves[a.n].clear_bonus);
    if (run.draft && a.n < run.stage.waves.length - 1) run.pending.push({ kind: 'draft', wave: a.n, cards: drawCards(run.mods, streamFor(run.seed, a.n, DRAFT_TAG)) }); // 마지막 웨이브는 드래프트 없음(런당 29회)
    return false;
  });
  if (run.active.length === 0) {
    if (run.wave >= run.stage.waves.length) run.phase = 'won';
    else { run.phase = 'build'; run.buildLeft = BUILD_TIME; }
  }
}
