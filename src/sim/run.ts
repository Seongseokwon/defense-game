// 런 상태와 고정 틱 시뮬레이션. Phaser 의존 없음 (D-004). 좌표 단위는 타일.
import type { StageData, EnemyGroup } from './stage.ts';
import { type Grid, flowField, nextStep, cellCenter } from './map.ts';
import { type Tower, fireTowers } from './towers.ts';

export const TICK = 1 / 60;
export const BUILD_TIME = 10; // 빌드 페이즈 최대 대기 (wave-economy rule 1)
export const START_LIVES = 20;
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
}

export type Phase = 'build' | 'wave' | 'won' | 'lost';

export interface Run {
  stage: StageData;
  grid: Grid;
  tick: number;
  gold: number;
  lives: number;
  wave: number; // 진행 중이거나 다음에 올 웨이브 (0부터)
  phase: Phase;
  buildLeft: number;
  waveTime: number;
  spawns: { t: number; g: EnemyGroup }[];
  spawnIdx: number;
  enemies: Enemy[];
  blocked: Set<number>;
  towers: Tower[];
  dist: Float64Array;
  nextId: number;
  leaked: number; // 이번 런 누적 리크 마리 수
}

export function createRun(stage: StageData, grid: Grid): Run {
  const blocked = new Set<number>();
  return {
    stage, grid, tick: 0, gold: stage.start_gold, lives: START_LIVES, wave: 0, phase: 'build',
    buildLeft: BUILD_TIME, waveTime: 0, spawns: [], spawnIdx: 0, enemies: [], blocked, towers: [],
    dist: flowField(grid, blocked), nextId: 1, leaked: 0,
  };
}

// 그룹은 순서대로, 그룹 안에서는 spacing 간격으로 나온다 (보스는 첫 그룹, enemies rule 7).
function schedule(groups: EnemyGroup[]): { t: number; g: EnemyGroup }[] {
  const out: { t: number; g: EnemyGroup }[] = [];
  let t = 0;
  for (const g of groups) for (let k = 0; k < g.count; k++) { out.push({ t, g }); t += g.spacing; }
  return out;
}

export function startWave(run: Run): boolean {
  if (run.phase !== 'build') return false;
  run.phase = 'wave';
  run.waveTime = 0;
  run.spawns = schedule(run.stage.waves[run.wave].groups);
  run.spawnIdx = 0;
  return true;
}

function spawn(run: Run, g: EnemyGroup) {
  const [x, y] = cellCenter(run.grid, run.grid.spawn);
  const real = (g as EnemyGroup & { real?: { hp: number; armor: number } }).real ?? g;
  run.enemies.push({
    id: run.nextId++, type: g.type, hp: real.hp, maxHp: real.hp, armor: real.armor,
    speed: g.speed, bounty: g.bounty, x, y, cell: run.grid.spawn, slowLeft: 0,
  });
}

// 이동: 남은 이동거리를 다음 칸으로 이어 쓴다 (wave-economy Edge cases: 빠른 적이 코너에서 멈추지 않게).
// 반환값 true = 수정 구슬 도달.
function moveEnemy(run: Run, e: Enemy): boolean {
  let move = e.speed * (e.slowLeft > 0 ? 0.6 : 1) * TICK;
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
    e.cell = nextStep(run.grid, run.dist, e.cell, run.blocked);
  }
  return false;
}

// 경로 진행도: 목표까지 남은 거리. 작을수록 앞선 적 (타겟팅 first).
export function remaining(run: Run, e: Enemy): number {
  const [cx, cy] = cellCenter(run.grid, e.cell);
  return run.dist[e.cell] + Math.hypot(cx - e.x, cy - e.y);
}

// 1틱 진행.
export function step(run: Run) {
  if (run.phase === 'won' || run.phase === 'lost') return;
  run.tick++;
  if (run.phase === 'build') {
    run.buildLeft -= TICK;
    if (run.buildLeft <= 0) startWave(run);
    return;
  }
  run.waveTime += TICK;
  while (run.spawnIdx < run.spawns.length && run.spawns[run.spawnIdx].t <= run.waveTime) spawn(run, run.spawns[run.spawnIdx++].g);

  run.enemies = run.enemies.filter((e) => {
    if (!moveEnemy(run, e)) return true;
    run.lives = Math.max(0, run.lives - (e.type === 'boss' ? BOSS_LEAK : 1)); // 리크는 바운티 없음 (rule 5)
    run.leaked++;
    return false;
  });
  if (run.lives === 0) { run.phase = 'lost'; return; }

  fireTowers(run, (e) => remaining(run, e));
  for (const e of run.enemies) if (e.hp <= 0) run.gold += e.bounty;
  run.enemies = run.enemies.filter((e) => e.hp > 0);

  if (run.spawnIdx === run.spawns.length && run.enemies.length === 0) {
    run.gold += run.stage.waves[run.wave].clear_bonus;
    run.wave++;
    if (run.wave >= run.stage.waves.length) run.phase = 'won';
    else { run.phase = 'build'; run.buildLeft = BUILD_TIME; }
  }
}
