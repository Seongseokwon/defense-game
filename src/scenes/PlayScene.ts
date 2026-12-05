import Phaser from 'phaser';
import stage1 from '../../docs/data/stage-1.json';
import type { StageData } from '../sim/stage.ts';
import { parseMap, flowField } from '../sim/map.ts';
import { STAGE1_MAP } from '../sim/maps.ts';
import { createRun, step, startWave, TICK, type Run } from '../sim/run.ts';

const TILE = 32;
const COLOR = { wall: 0x3f3a34, lane: 0x8e867a, zone: 0x635c52, tower: 0xffd24a, crystal: 0x4ad8d0, spawn: 0x8a4a7a, outline: 0x1a1420, text: '#fff8e0' };
const ENEMY_COLOR: Record<string, number> = { grunt: 0x8a4a7a, runner: 0xc070b0, swarm: 0xb05a9a, armored: 0x5e3052, flying: 0x9a7ad8, boss: 0x3a1a32 };
const ENEMY_SIZE: Record<string, number> = { swarm: 0.25, boss: 0.6 };

// 그레이박스: 도형만 그린다. 규칙은 src/sim에 두고 이 씬은 읽고 그리기만 한다 (D-004).
export default class PlayScene extends Phaser.Scene {
  private run!: Run;
  private acc = 0;
  private enemyGfx!: Phaser.GameObjects.Graphics;
  private towerGfx!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Text;
  private startBtn!: Phaser.GameObjects.Text;

  constructor() {
    super('play');
  }

  init() {
    this.run = createRun(stage1 as StageData, parseMap(STAGE1_MAP));
    this.acc = 0;
  }

  create() {
    const g = this.run.grid;
    const tiles = this.add.graphics();
    g.cells.forEach((c, i) => {
      tiles.fillStyle(c === '#' ? COLOR.wall : c === 'B' ? COLOR.zone : COLOR.lane).fillRect((i % g.w) * TILE, Math.floor(i / g.w) * TILE, TILE, TILE);
    });
    tiles.lineStyle(1, COLOR.outline, 0.6); // 건설 구역 격자는 코드 오버레이 (D-015)
    for (const i of g.zone) tiles.strokeRect((i % g.w) * TILE, Math.floor(i / g.w) * TILE, TILE, TILE);
    const goal = g.goals[0];
    this.add.circle((goal % g.w + 1) * TILE, (Math.floor(goal / g.w) + 0.5) * TILE, TILE * 0.8, COLOR.crystal).setStrokeStyle(3, COLOR.outline);
    this.add.rectangle((g.spawn % g.w + 0.5) * TILE, (Math.floor(g.spawn / g.w) + 0.5) * TILE, TILE * 0.8, TILE * 0.8, COLOR.spawn).setStrokeStyle(2, COLOR.outline);

    this.towerGfx = this.add.graphics();
    this.enemyGfx = this.add.graphics();
    this.hud = this.add.text(8, 8, '', { fontFamily: 'monospace', fontSize: '16px', color: COLOR.text });
    this.startBtn = this.add.text(this.scale.width - 8, this.scale.height - 8, ' START ', {
      fontFamily: 'monospace', fontSize: '24px', color: '#1a1420', backgroundColor: '#ffd24a',
    }).setOrigin(1, 1).setInteractive({ useHandCursor: true });
    this.startBtn.on('pointerdown', () => startWave(this.run));

    // 임시 배치: 건설 구역 칸 클릭으로 막기 토글. 다음 단계에서 타워로 바뀐다.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const i = Math.floor(p.worldY / TILE) * g.w + Math.floor(p.worldX / TILE);
      if (g.cells[i] !== 'B') return;
      const b = this.run.blocked;
      if (b.has(i)) b.delete(i); else b.add(i);
      this.run.dist = flowField(g, b);
    });
  }

  update(_time: number, delta: number) {
    // 고정 틱 누산기 (wave-economy rule 8). 탭 전환 후 몰아치기 방지로 0.25초 상한.
    this.acc = Math.min(this.acc + delta / 1000, 0.25);
    while (this.acc >= TICK) { step(this.run); this.acc -= TICK; }
    this.draw();
  }

  private draw() {
    const r = this.run, g = r.grid;
    this.towerGfx.clear().fillStyle(COLOR.tower).lineStyle(2, COLOR.outline);
    for (const i of r.blocked) this.towerGfx.fillRect((i % g.w) * TILE + 4, Math.floor(i / g.w) * TILE + 4, TILE - 8, TILE - 8);

    const eg = this.enemyGfx.clear();
    for (const e of r.enemies) {
      const rad = (ENEMY_SIZE[e.type] ?? 0.35) * TILE, x = e.x * TILE, y = e.y * TILE;
      eg.fillStyle(ENEMY_COLOR[e.type] ?? 0xffffff).fillCircle(x, y, rad).lineStyle(2, COLOR.outline).strokeCircle(x, y, rad);
      eg.fillStyle(0x1a1420).fillRect(x - rad, y - rad - 6, rad * 2, 3).fillStyle(0x7ee07e).fillRect(x - rad, y - rad - 6, rad * 2 * (e.hp / e.maxHp), 3);
    }

    const phase = r.phase === 'build' ? `빌드 ${r.buildLeft.toFixed(1)}s` : r.phase === 'wave' ? `적 ${r.enemies.length}` : r.phase === 'won' ? '클리어!' : '패배';
    this.hud.setText(`♥ ${r.lives}  G ${r.gold}  웨이브 ${Math.min(r.wave + 1, 30)}/30  ${phase}  ${Math.round(this.game.loop.actualFps)}fps`);
    this.startBtn.setVisible(r.phase === 'build');
  }
}
