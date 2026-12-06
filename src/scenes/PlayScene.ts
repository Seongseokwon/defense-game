import Phaser from 'phaser';
import stage1 from '../../docs/data/stage-1.json';
import stage2 from '../../docs/data/stage-2.json';
import type { StageData } from '../sim/stage.ts';
import { parseMap, flowField, pathFrom } from '../sim/map.ts';
import { STAGE_MAPS } from '../sim/maps.ts';
import { createRun, step, startWave, canStart, pick, resolveDice, useBomb, type Pending, TICK, BUILD_TIME, START_COOLDOWN, type Run } from '../sim/run.ts';
import { MAZE_PLAN } from '../sim/bot.ts';
import { effectText, STAT_KEYS } from '../sim/cards.ts';
import { BUFF_NAME, outcomeText, DICE_WAVES } from '../sim/dice.ts';
import { UNITS, UNIT_KINDS, summon, summonCost, summonError, type UnitKind } from '../sim/units.ts';
import { towerRange, TOWERS, TOWER_KINDS, MAX_TIER, TOWER_CAP, footprint, placeError, place, upgrade, sell, upgradeCost, sellValue, type TowerKind, type Tower } from '../sim/towers.ts';

const TILE = 32;
const COLOR = { wall: 0x3f3a34, lane: 0x8e867a, zone: 0x635c52, crystal: 0x4ad8d0, spawn: 0x8a4a7a, outline: 0x1a1420, path: 0xfff8e0, ok: 0x7ee07e, bad: 0xff5a5a, text: '#fff8e0' };
const TOWER_COLOR: Record<TowerKind, number> = { arrow: 0xffd24a, pierce: 0xcdd4dc, frost: 0x4ad8d0, antiair: 0x5aa8ff, cannon: 0xff8c3a };
const ENEMY_COLOR: Record<string, number> = { grunt: 0x8a4a7a, runner: 0xc070b0, swarm: 0xb05a9a, armored: 0x5e3052, flying: 0x9a7ad8, boss: 0x3a1a32 };
const ENEMY_NAME: Record<string, string> = { grunt: '그런트', runner: '러너', swarm: '스웜', armored: '장갑', flying: '비행', boss: '보스' };
const SPEEDS = [1, 1.5, 2, 3]; // 개발용 토글. 실제 해금 조건은 speed-tiers (D-006)
const ENEMY_SIZE: Record<string, number> = { swarm: 0.25, boss: 0.6 };
// 패널 표시용 기본 DPS (카드 보정 제외, 티어마다 피해 ×5)
const dpsOf = (k: TowerKind, tier: number) => Math.round(TOWERS[k].damage * TOWERS[k].rate * 5 ** (tier - 1));
const UNIT_COLOR: Record<UnitKind, number> = { hero: 0xffd24a, shield: 0x8fa3b8, archer: 0x7ee07e, mage: 0xc89aff };
const FONT = { fontFamily: 'monospace', fontSize: '16px', color: COLOR.text };
const BTN = { ...FONT, color: '#1a1420', backgroundColor: '#cdd4dc', padding: { x: 6, y: 4 } };

// 그레이박스: 도형만 그린다. 규칙은 src/sim에 두고 이 씬은 입력을 sim 명령으로 바꾸고 상태를 그리기만 한다 (D-004).
export default class PlayScene extends Phaser.Scene {
  private run!: Run;
  private acc = 0;
  private stageName = 'stage-1';
  private stress: { peak: number; minFps: number; t: number } | null = null; // ?stress: M4 성능 측정
  private speed = 0;
  private preview!: Phaser.GameObjects.Text;
  private results!: Phaser.GameObjects.Container;
  private building: TowerKind | null = null;
  private summoning: UnitKind | null = null;
  private unitBtns: [UnitKind, Phaser.GameObjects.Text][] = [];
  private selected: Tower | null = null;
  private hover = -1;
  private gfx!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Graphics;
  // 적은 미리 만든 텍스처 스프라이트로 그린다 — Graphics로 매 프레임 원을 그리면 90마리에서 모바일 31fps (M4 측정)
  private enemyLayer!: Phaser.GameObjects.Layer;
  private enemySprites = new Map<number, { body: Phaser.GameObjects.Image; bg: Phaser.GameObjects.Image; bar: Phaser.GameObjects.Image }>();
  private hudAt = 0;
  private draftUI: Phaser.GameObjects.Container | null = null;
  private draftFor: Pending | null = null; // 지금 띄운 대기 항목 (pending[0]과 같으면 다시 만들지 않는다)
  private hud!: Phaser.GameObjects.Text;
  private msg!: Phaser.GameObjects.Text;
  private startBtn!: Phaser.GameObjects.Text;
  private badge!: Phaser.GameObjects.Text;
  private buildBtns: Phaser.GameObjects.Text[] = [];
  private upBtn!: Phaser.GameObjects.Text;
  private sellBtn!: Phaser.GameObjects.Text;

  constructor() {
    super('play');
  }

  init() {
    // 개발용: ?stage=2 스테이지 선택, ?wave=30&gold=99999 후반 웨이브 바로 테스트 (M4 성능 기준: 29·30웨이브 동시 130마리 — 29웨이브에서 5초 뒤 START)
    const q = new URLSearchParams(location.search);
    this.stageName = q.get('stage') === '2' ? 'stage-2' : 'stage-1';
    this.run = createRun((this.stageName === 'stage-2' ? stage2 : stage1) as StageData, parseMap(STAGE_MAPS[this.stageName]), Date.now() >>> 0, { draft: !q.has('stress'), dice: !q.has('stress'), roster: (q.get('units') ?? 'hero').split(',').filter((k): k is UnitKind => (UNIT_KINDS as string[]).includes(k)) }); // 스트레스 측정은 드래프트·주사위 없이
    this.acc = 0;
    if (q.has('wave')) this.run.wave = Math.min(29, Math.max(0, Number(q.get('wave')) - 1));
    if (q.has('gold')) this.run.gold = Number(q.get('gold'));
    // ?stress: 미로 1티어 + 29·30웨이브 자동 중첩 + 3x. 1스테이지 최악 동시 적 수(시뮬레이션 94마리)를 재현한다
    this.stress = null;
    if (q.has('stress')) {
      this.run.gold = 99999; this.run.lives = Infinity; this.run.wave = 28;
      for (const [k, x, y] of MAZE_PLAN) place(this.run, k, y * this.run.grid.w + x);
      startWave(this.run);
      this.speed = SPEEDS.indexOf(3);
      this.stress = { peak: 0, minFps: Infinity, t: 0 };
    }
    this.building = null;
    this.summoning = null;
    this.unitBtns = [];
    this.selected = null;
    this.buildBtns = []; // 씬 인스턴스는 재시작에도 재사용된다
    this.enemySprites = new Map();
    this.hudAt = 0;
    this.draftUI = null;
    this.draftFor = null;
  }

  create() {
    const g = this.run.grid, W = this.scale.width, H = this.scale.height;
    const tiles = this.add.graphics();
    g.cells.forEach((c, i) => {
      tiles.fillStyle(c === '#' ? COLOR.wall : c === 'B' ? COLOR.zone : COLOR.lane).fillRect((i % g.w) * TILE, Math.floor(i / g.w) * TILE, TILE, TILE);
    });
    tiles.lineStyle(1, COLOR.outline, 0.6); // 건설 구역 격자는 코드 오버레이 (D-015)
    for (const i of g.zone) tiles.strokeRect((i % g.w) * TILE, Math.floor(i / g.w) * TILE, TILE, TILE);
    const goal = g.goals[0];
    this.add.circle((goal % g.w + 1) * TILE, (Math.floor(goal / g.w) + 0.5) * TILE, TILE * 0.8, COLOR.crystal).setStrokeStyle(3, COLOR.outline);
    this.add.rectangle((g.spawn % g.w + 0.5) * TILE, (Math.floor(g.spawn / g.w) + 0.5) * TILE, TILE * 0.8, TILE * 0.8, COLOR.spawn).setStrokeStyle(2, COLOR.outline);

    this.gfx = this.add.graphics();
    this.enemyLayer = this.add.layer();
    this.overlay = this.add.graphics();
    if (!this.textures.exists('px')) {
      const m = this.make.graphics({}, false);
      m.fillStyle(0xffffff).fillRect(0, 0, 1, 1).generateTexture('px', 1, 1).clear();
      for (const [type, color] of Object.entries(ENEMY_COLOR)) for (const slow of [0, 1]) {
        const rad = (ENEMY_SIZE[type] ?? 0.35) * TILE, s = Math.ceil(rad * 2 + 4);
        m.fillStyle(color).fillCircle(s / 2, s / 2, rad).lineStyle(2, slow ? 0x4ad8d0 : COLOR.outline).strokeCircle(s / 2, s / 2, rad);
        m.generateTexture(`e-${type}-${slow}`, s, s).clear();
      }
      m.destroy();
    }
    this.hud = this.add.text(8, 8, '', FONT);
    this.preview = this.add.text(8, 30, '', { ...FONT, fontSize: '14px', color: '#cdd4dc' });
    // 이번 런의 적군 강화 합계 공개 (dice-wave rule 2, 5): 주사위 웨이브 5·10·15·20·25
    if (this.run.dice) {
      const sums = Object.entries(this.run.enemySums).map(([n, b]) => `${n} ${BUFF_NAME[b].split(' ')[0]}`).join(' · ');
      this.add.text(8, 48, `주사위 적군 강화 합계: ${sums}  (나머지 합계는 내 쪽 보너스)`, { ...FONT, fontSize: '14px', color: '#ff8a7a' });
    }
    this.msg = this.add.text(W / 2, 40, '', { ...FONT, color: '#ff8c8c' }).setOrigin(0.5, 0);

    // 하단: 건설 메뉴 (build-hud rule 1)
    TOWER_KINDS.forEach((k, n) => {
      const prev = this.buildBtns[n - 1];
      const b = this.add.text(prev ? prev.x + prev.width + 6 : 8, H - 8, `${n + 1} ${TOWERS[k].name} ${TOWERS[k].cost} ${TOWERS[k].size.join('×')}`, BTN).setOrigin(0, 1).setInteractive({ useHandCursor: true });
      b.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); this.toggleBuild(k); });
      this.buildBtns.push(b);
    });
    // 유닛 소환 바 (build-hud rule 7): 편성한 유닛, 현재 소환/부활 비용
    this.run.roster.forEach((k, n) => {
      const b = this.add.text(8 + n * 150, H - 44, '', BTN).setOrigin(0, 1).setInteractive({ useHandCursor: true });
      b.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => {
        ev.stopPropagation();
        this.summoning = this.summoning === k ? null : k;
        this.building = null; this.selected = null;
      });
      this.unitBtns.push([k, b]);
    });
    this.startBtn = this.button(W - 8, H - 8, ' START ', () => startWave(this.run)).setStyle({ fontSize: '22px', backgroundColor: '#ffd24a' }).setOrigin(1, 1);
    this.badge = this.add.text(W - 110, H - 12, '', { ...FONT, fontSize: '20px' }).setOrigin(1, 1);
    this.upBtn = this.button(W - 8, 48, '', () => this.selected && this.report(upgrade(this.run, this.selected.id))).setOrigin(1, 0);
    this.sellBtn = this.button(W - 8, 80, '', () => {
      if (this.selected && !this.report(sell(this.run, this.selected.id))) this.selected = null;
    }).setOrigin(1, 0);

    const panel = this.add.rectangle(W / 2, H / 2, 360, 180, COLOR.outline, 0.92).setStrokeStyle(2, 0xfff8e0);
    const title = this.add.text(W / 2, H / 2 - 50, '', { ...FONT, fontSize: '24px' }).setOrigin(0.5).setName('title');
    const again = this.add.text(W / 2, H / 2 + 40, ' 다시 하기 ', { ...BTN, fontSize: '20px', backgroundColor: '#ffd24a' }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    again.on('pointerdown', () => this.scene.restart());
    this.results = this.add.container(0, 0, [panel, title, again]).setVisible(false);

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => { this.hover = this.cellAt(p); });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onClick(this.cellAt(p)));
    const kb = this.input.keyboard!;
    TOWER_KINDS.forEach((k, n) => kb.on(`keydown-${['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE'][n]}`, () => this.toggleBuild(k)));
    kb.on('keydown-ESC', () => { this.building = null; this.summoning = null; this.selected = null; });
    kb.on('keydown-SPACE', () => startWave(this.run));
    kb.on('keydown-F', () => { this.speed = (this.speed + 1) % SPEEDS.length; });
    kb.on('keydown-B', () => this.report(useBomb(this.run)));
    kb.on('keydown-U', () => this.selected && this.report(upgrade(this.run, this.selected.id)));
  }

  // 드래프트 패널 (card-draft rule 1, 7, 4b). 열려 있는 동안 시뮬레이션은 멈춰 있다(rule 8)
  private drawDraft() {
    const p = this.run.pending[0] ?? null;
    if (p === this.draftFor) return;
    this.draftUI?.destroy();
    this.draftUI = null;
    this.draftFor = p;
    if (!p) return;
    const W = this.scale.width, H = this.scale.height;
    const items: Phaser.GameObjects.GameObject[] = [this.add.rectangle(W / 2, H / 2, W, H, COLOR.outline, 0.55).setInteractive()]; // 아래 클릭 막기
    const title = (t: string) => items.push(this.add.text(W / 2, H / 2 - 120, t, { ...FONT, fontSize: '22px' }).setOrigin(0.5));
    if (p.kind === 'dice') { // dice-wave: 굴린 결과를 보여 주고 확인/보상 선택
      title(`주사위 — 웨이브 ${p.wave + 1}`);
      items.push(this.add.text(W / 2, H / 2 - 60, `[ ${p.dice[0]} ]  [ ${p.dice[1]} ]  =  ${p.dice[0] + p.dice[1]}`, { ...FONT, fontSize: '28px' }).setOrigin(0.5));
      if (p.buff) {
        items.push(this.add.text(W / 2, H / 2, `적군 강화: ${BUFF_NAME[p.buff]}`, { ...FONT, color: '#ff8a7a' }).setOrigin(0.5));
        items.push(this.button(W / 2 - 90, H / 2 + 60, ` 골드 +${p.reward} `, () => resolveDice(this.run, 'gold')).setOrigin(0.5));
        items.push(this.button(W / 2 + 90, H / 2 + 60, ' 카드 1장 ', () => resolveDice(this.run, 'card')).setOrigin(0.5));
      } else {
        items.push(this.add.text(W / 2, H / 2, p.outcome ? outcomeText(p.outcome) : '', { ...FONT, color: '#7ee07e' }).setOrigin(0.5));
        items.push(this.button(W / 2, H / 2 + 60, ' 확인 ', () => resolveDice(this.run)).setOrigin(0.5));
      }
      this.draftUI = this.add.container(0, 0, items);
      return;
    }
    title(`웨이브 ${p.wave + 1} — 카드 1장 선택`);
    p.cards.forEach((c, i) => {
      const x = W / 2 + (i - 1) * 230;
      items.push(this.add.rectangle(x, H / 2, 210, 170, 0x2a2430).setStrokeStyle(2, 0xfff8e0));
      items.push(this.add.text(x, H / 2 - 66, c.options.length > 1 ? '택1' : '', { ...FONT, color: '#ffd24a' }).setOrigin(0.5));
      c.options.forEach((o, j) => {
        const b = this.button(x, H / 2 - 20 + j * 56, ` ${effectText(o)} `, () => { pick(this.run, i, j); }).setOrigin(0.5);
        items.push(b);
        if (j === 0 && c.options.length > 1) items.push(this.add.text(x, H / 2 + 8, '또는', FONT).setOrigin(0.5));
      });
    });
    this.draftUI = this.add.container(0, 0, items);
  }

  private button(x: number, y: number, label: string, fn: () => unknown) {
    const b = this.add.text(x, y, label, BTN).setInteractive({ useHandCursor: true });
    b.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); fn(); });
    return b;
  }

  private cellAt(p: Phaser.Input.Pointer) {
    const g = this.run.grid, x = Math.floor(p.worldX / TILE), y = Math.floor(p.worldY / TILE);
    return x >= 0 && y >= 0 && x < g.w && y < g.h ? y * g.w + x : -1;
  }

  private toggleBuild(k: TowerKind) {
    this.building = this.building === k ? null : k;
    this.summoning = null;
    this.selected = null;
  }

  private report(err: string | null) {
    this.msg.setText(err ?? '');
    if (err) this.time.delayedCall(1500, () => this.msg.setText(''));
    return err;
  }

  private onClick(cell: number) {
    if (cell < 0 || this.run.pending.length) return; // 드래프트 중엔 맵 클릭 무시
    if (this.summoning) { // 유닛 소환 (summon-units rule 6b): 슬롯을 고른 뒤 레인 칸 클릭
      if (!this.report(summon(this.run, this.summoning, cell))) this.summoning = null;
      return;
    }
    if (this.building) {
      if (!this.report(place(this.run, this.building, cell)) && this.run.gold < TOWERS[this.building].cost) this.building = null;
      return;
    }
    this.selected = this.run.towers.find((t) => t.cells.includes(cell)) ?? null;
  }

  update(_time: number, delta: number) {
    // 고정 틱 누산기 (wave-economy rule 8). 탭 전환 후 몰아치기 방지로 0.25초 상한.
    // 배속은 게임 클럭 배수: 누산기에 더 많이 넣을 뿐 틱 길이는 그대로다.
    this.acc = Math.min(this.acc + (delta / 1000) * SPEEDS[this.speed], 0.25 * SPEEDS[this.speed]);
    while (this.acc >= TICK) { step(this.run); this.acc -= TICK; }
    const s = this.stress;
    if (s) {
      if (canStart(this.run)) startWave(this.run);
      s.peak = Math.max(s.peak, this.run.enemies.length);
      s.t += delta / 1000;
      if (s.t > 2 && this.run.enemies.length > 40) s.minFps = Math.min(s.minFps, this.game.loop.actualFps); // 로딩 직후·한산할 때는 제외
    }
    if (this.selected && !this.run.towers.includes(this.selected)) this.selected = null;
    this.draw();
  }

  private draw() {
    const r = this.run, g = r.grid;
    const gx = this.gfx.clear();
    for (const t of r.towers) {
      const xs = t.cells.map((c) => c % g.w), ys = t.cells.map((c) => Math.floor(c / g.w));
      const x0 = Math.min(...xs) * TILE + 3, y0 = Math.min(...ys) * TILE + 3;
      const w = (Math.max(...xs) + 1) * TILE - 3 - x0, h = (Math.max(...ys) + 1) * TILE - 3 - y0;
      gx.fillStyle(TOWER_COLOR[t.kind]).fillRect(x0, y0, w, h).lineStyle(2, COLOR.outline).strokeRect(x0, y0, w, h);
      for (let k = 0; k < t.tier; k++) gx.fillStyle(COLOR.outline).fillRect(x0 + 3 + k * 6, y0 + 3, 4, 4); // 티어 점 (티어는 오버레이, D-015)
    }
    const alive = new Set<number>();
    for (const e of r.enemies) {
      alive.add(e.id);
      const rad = (ENEMY_SIZE[e.type] ?? 0.35) * TILE, x = e.x * TILE, y = e.y * TILE;
      let s = this.enemySprites.get(e.id);
      if (!s) {
        const px = () => new Phaser.GameObjects.Image(this, 0, 0, 'px').setOrigin(0, 0);
        s = { body: new Phaser.GameObjects.Image(this, 0, 0, `e-${e.type}-0`), bg: px().setTint(COLOR.outline), bar: px().setTint(COLOR.ok) };
        s.bg.setDisplaySize(rad * 2, 3);
        this.enemyLayer.add([s.body, s.bg, s.bar]);
        this.enemySprites.set(e.id, s);
      }
      s.body.setTexture(`e-${e.type}-${e.slowLeft > 0 ? 1 : 0}`).setPosition(x, y);
      s.bg.setPosition(x - rad, y - rad - 6);
      s.bar.setPosition(x - rad, y - rad - 6).setDisplaySize(Math.max(0.01, rad * 2 * Math.max(0, e.hp / e.maxHp)), 3);
    }
    for (const [id, s] of this.enemySprites) if (!alive.has(id)) { s.body.destroy(); s.bg.destroy(); s.bar.destroy(); this.enemySprites.delete(id); }

    for (const u of r.units) { // 유닛: 삼각형 + HP 바 (적은 원, 타워는 사각형)
      if (!u.alive) continue;
      const x = u.x * TILE, y = u.y * TILE, rad = 0.42 * TILE;
      gx.fillStyle(UNIT_COLOR[u.kind]).fillTriangle(x, y - rad, x + rad, y + rad * 0.8, x - rad, y + rad * 0.8)
        .lineStyle(2, COLOR.outline).strokeTriangle(x, y - rad, x + rad, y + rad * 0.8, x - rad, y + rad * 0.8);
      gx.fillStyle(COLOR.outline).fillRect(x - rad, y - rad - 6, rad * 2, 3).fillStyle(0x4ad8d0).fillRect(x - rad, y - rad - 6, rad * 2 * Math.max(0, u.hp / UNITS[u.kind].hp), 3);
    }
    for (const [k, b] of this.unitBtns) {
      const u = r.units.find((u) => u.kind === k);
      b.setText(u?.alive ? `${UNITS[k].name} 출전` : `${UNITS[k].name} ${u ? '부활' : '소환'} ${summonCost(r, k)}`)
        .setBackgroundColor(this.summoning === k ? '#ffd24a' : u?.alive ? '#7ee07e' : r.gold >= summonCost(r, k) ? '#cdd4dc' : '#8a95a3');
    }

    // 배치 고스트 + 사거리 + 바뀔 경로 (build-hud rule 5)
    const ov = this.overlay.clear();
    if (this.summoning && this.hover >= 0) {
      const [cx, cy] = [this.hover % g.w + 0.5, Math.floor(this.hover / g.w) + 0.5];
      const err = summonError(r, this.summoning, this.hover);
      ov.lineStyle(2, err ? COLOR.bad : COLOR.ok).strokeRect((cx - 0.5) * TILE + 2, (cy - 0.5) * TILE + 2, TILE - 4, TILE - 4);
      if (UNITS[this.summoning].range > 1.01) ov.lineStyle(1, COLOR.path, 0.8).strokeCircle(cx * TILE, cy * TILE, UNITS[this.summoning].range * TILE);
      this.msg.setText(err ?? '');
    }
    let blocked = r.blocked;
    if (this.building && this.hover >= 0) {
      const cells = footprint(r, this.building, this.hover) ?? [this.hover];
      const err = placeError(r, this.building, this.hover);
      ov.fillStyle(err ? COLOR.bad : COLOR.ok, 0.45);
      for (const c of cells) ov.fillRect((c % g.w) * TILE, Math.floor(c / g.w) * TILE, TILE, TILE);
      const cx = cells.reduce((s, c) => s + (c % g.w) + 0.5, 0) / cells.length, cy = cells.reduce((s, c) => s + Math.floor(c / g.w) + 0.5, 0) / cells.length;
      ov.lineStyle(1, COLOR.path, 0.8).strokeCircle(cx * TILE, cy * TILE, towerRange(r, this.building) * TILE);
      if (!err) blocked = new Set([...r.blocked, ...cells]);
      this.msg.setText(err ?? '');
    }
    const path = pathFrom(g, blocked === r.blocked ? r.dist : flowField(g, blocked), g.spawn, blocked);
    if (path) ov.lineStyle(2, COLOR.path, 0.5).strokePoints(path.map((i) => new Phaser.Math.Vector2((i % g.w + 0.5) * TILE, (Math.floor(i / g.w) + 0.5) * TILE)));

    const s = this.selected;
    if (s) ov.lineStyle(2, COLOR.path, 0.9).strokeCircle(s.x * TILE, s.y * TILE, towerRange(r, s.kind) * TILE);
    this.upBtn.setVisible(!!s).setText(s ? (s.tier >= MAX_TIER ? '최대 티어' : `U 업그레이드 ${r.freeUpgrades ? '무료' : upgradeCost(s)}  DPS ${dpsOf(s.kind, s.tier)} → ${dpsOf(s.kind, s.tier + 1)}`) : '');
    this.sellBtn.setVisible(!!s).setText(s ? `매각 +${sellValue(s)}` : '');
    this.buildBtns.forEach((b, n) => b.setBackgroundColor(this.building === TOWER_KINDS[n] ? '#ffd24a' : r.gold >= TOWERS[TOWER_KINDS[n]].cost ? '#cdd4dc' : '#8a95a3'));

    const phase = r.phase === 'build' ? `빌드 ${r.buildLeft.toFixed(1)}s` : r.phase === 'wave' ? `적 ${r.enemies.length}` : r.phase === 'won' ? '클리어!' : '패배';
    if (this.time.now >= this.hudAt) { // 텍스트는 바뀔 때마다 텍스처를 다시 만든다 — 초당 4번만
      this.hudAt = this.time.now + 250;
      this.hud.setText(`${this.stageName === 'stage-2' ? 'S2' : 'S1'}  ♥ ${r.lives}  G ${r.gold}  타워 ${r.towers.length}/${TOWER_CAP}  웨이브 ${Math.max(1, r.wave)}/30  ${phase}  F:${SPEEDS[this.speed]}x  ${Math.round(this.game.loop.actualFps)}fps` + (this.stress ? `  적 최대 ${this.stress.peak}  최저 ${Number.isFinite(this.stress.minFps) ? Math.round(this.stress.minFps) : '-'}fps` : ''));
    }
    // START = 다음 웨이브 부르기 (build-hud rule 3, D-027). 테두리 링: 빌드 중엔 남은 대기, 웨이브 중엔 재등장까지 5초
    this.startBtn.setVisible(canStart(r));
    this.badge.setText(r.active.length > 1 ? `×${r.active.length}` : '');
    const newest = r.active[r.active.length - 1];
    const fill = r.phase === 'build' ? r.buildLeft / BUILD_TIME : newest && r.active.length < 2 && r.wave < r.stage.waves.length ? Math.min(1, newest.time / START_COOLDOWN) : 0;
    if (fill > 0 && !r.pending.length) {
      const b = this.startBtn.getBounds();
      ov.lineStyle(3, 0xffd24a, 1).beginPath();
      ov.arc(b.centerX, b.centerY, b.width / 2 + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fill);
      ov.strokePath();
    }

    // 다음에 부를 웨이브 구성 공개 (wave-economy rule 9)
    const w = r.stage.waves[r.wave];
    const cards = STAT_KEYS.filter((k) => r.mods[k]).map((k) => effectText({ key: k, value: r.mods[k] })).join(' · ');
    this.preview.setText((w ? `다음 웨이브 ${r.wave + 1}${r.dice && DICE_WAVES.includes(r.wave) ? ' [주사위]' : ''}: ` + w.groups.map((g) => `${ENEMY_NAME[g.type] ?? g.type} ${g.count}`).join(' · ') : '') + (cards ? `   |  카드 ${cards}` : '') + (r.bombs ? `   |  폭탄 ${r.bombs} (B)` : ''));

    this.drawDraft();

    const over = r.phase === 'won' || r.phase === 'lost';
    if (over && !this.results.visible) {
      (this.results.getByName('title') as Phaser.GameObjects.Text).setText(r.phase === 'won' ? `30웨이브 클리어! ♥ ${r.lives}` : `패배 — 웨이브 ${r.wave}`);
      this.results.setVisible(true);
    }
  }
}
