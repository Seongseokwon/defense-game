import Phaser from 'phaser';
import stage1 from '../../docs/data/stage-1.json';
import type { StageData } from '../sim/stage.ts';
import { parseMap, flowField, pathFrom, killZoneLength, type Grid } from '../sim/map.ts';
import { STAGE1_MAP } from '../sim/maps.ts';

const TILE = 32;
const COLOR = { wall: 0x3f3a34, lane: 0x8e867a, zone: 0x635c52, tower: 0xffd24a, path: 0xfff8e0, crystal: 0x4ad8d0, spawn: 0x8a4a7a, outline: 0x1a1420 };

// 그레이박스: 도형만 그린다. 규칙은 src/sim에 두고 이 씬은 읽고 그리기만 한다 (D-004).
export default class PlayScene extends Phaser.Scene {
  private stage!: StageData;
  private grid!: Grid;
  private blocked!: Set<number>;
  private pathGfx!: Phaser.GameObjects.Graphics;
  private towerGfx!: Phaser.GameObjects.Graphics;
  private info!: Phaser.GameObjects.Text;

  constructor() {
    super('play');
  }

  init() {
    this.stage = stage1 as StageData;
    this.grid = parseMap(STAGE1_MAP);
    this.blocked = new Set();
  }

  create() {
    const g = this.grid;
    const tiles = this.add.graphics();
    g.cells.forEach((c, i) => {
      const x = (i % g.w) * TILE, y = Math.floor(i / g.w) * TILE;
      tiles.fillStyle(c === '#' ? COLOR.wall : c === 'B' ? COLOR.zone : COLOR.lane).fillRect(x, y, TILE, TILE);
    });
    // 건설 구역 격자는 코드 오버레이 (D-015)
    tiles.lineStyle(1, COLOR.outline, 0.6);
    for (const i of g.zone) tiles.strokeRect((i % g.w) * TILE, Math.floor(i / g.w) * TILE, TILE, TILE);

    const at = (i: number) => [(i % g.w + 0.5) * TILE, (Math.floor(i / g.w) + 0.5) * TILE];
    const [cx, cy] = at(g.goals[0]);
    this.add.circle(cx + TILE / 2, cy + TILE / 2, TILE * 0.8, COLOR.crystal).setStrokeStyle(3, COLOR.outline);
    const [sx, sy] = at(g.spawn);
    this.add.rectangle(sx, sy, TILE * 0.8, TILE * 0.8, COLOR.spawn).setStrokeStyle(2, COLOR.outline);

    this.towerGfx = this.add.graphics();
    this.pathGfx = this.add.graphics();
    this.info = this.add.text(8, 8, '', { fontFamily: 'monospace', fontSize: '16px', color: '#fff8e0' });

    // 임시 배치: 건설 구역 칸 클릭으로 1×1 자리표시 타워 토글. 골드·면적·타워 종류는 타워 작업에서.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const i = Math.floor(p.worldY / TILE) * g.w + Math.floor(p.worldX / TILE);
      if (g.cells[i] !== 'B') return;
      if (this.blocked.has(i)) this.blocked.delete(i);
      else this.blocked.add(i);
      this.redraw();
    });
    this.redraw();
  }

  private redraw() {
    const g = this.grid;
    const path = pathFrom(g, flowField(g, this.blocked), g.spawn, this.blocked);
    this.towerGfx.clear().fillStyle(COLOR.tower).lineStyle(2, COLOR.outline);
    for (const i of this.blocked) {
      const x = (i % g.w) * TILE + 4, y = Math.floor(i / g.w) * TILE + 4;
      this.towerGfx.fillRect(x, y, TILE - 8, TILE - 8).strokeRect(x, y, TILE - 8, TILE - 8);
    }
    this.pathGfx.clear().lineStyle(2, COLOR.path, 0.9);
    if (path) {
      this.pathGfx.strokePoints(path.map((i) => new Phaser.Math.Vector2((i % g.w + 0.5) * TILE, (Math.floor(i / g.w) + 0.5) * TILE)));
    }
    const kz = path ? killZoneLength(g, path).toFixed(2) : '경로를 막습니다';
    this.info.setText(`Stage 1 · gold ${this.stage.start_gold} · waves ${this.stage.waves.length} · kill zone ${kz}`);
  }
}
