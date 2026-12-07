import Phaser from 'phaser';
import stage1 from '../../docs/data/stage-1.json';
import stage2 from '../../docs/data/stage-2.json';
import type { StageData } from '../sim/stage.ts';
import { parseMap, flowField, pathFrom } from '../sim/map.ts';
import { STAGE_MAPS } from '../sim/maps.ts';
import { createRun, step, startWave, canStart, pick, resolveDice, useBomb, type Pending, type Shot, type Enemy, TICK, BUILD_TIME, START_COOLDOWN, type Run } from '../sim/run.ts';
import { MAZE_PLAN } from '../sim/bot.ts';
import { effectText, STAT_KEYS, type Effect } from '../sim/cards.ts';
import { BUFF_NAME, outcomeText, DICE_WAVES, type Buff } from '../sim/dice.ts';
import { UNITS, UNIT_KINDS, summon, summonCost, summonError, type UnitKind } from '../sim/units.ts';
import { towerRange, TOWERS, TOWER_KINDS, MAX_TIER, TOWER_CAP, footprint, placeError, place, upgrade, sell, upgradeCost, sellValue, setTargeting, TARGETINGS, type TowerKind, type Tower } from '../sim/towers.ts';

const TILE = 32;
const COLOR = { wall: 0x3f3a34, lane: 0x8e867a, zone: 0x635c52, crystal: 0x4ad8d0, spawn: 0x8a4a7a, outline: 0x1a1420, path: 0xfff8e0, ok: 0x7ee07e, bad: 0xff5a5a, text: '#fff8e0' };
// assets/sprites/<종류>/<이름>-<크기>.png → 텍스처 키 '<종류>/<이름>'. 전부 네이티브 1배로 그린다 (축소하면 아웃라인 소실, art-direction-brief)
const SPRITES = import.meta.glob('../../assets/sprites/**/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const PROJECTILE: Record<string, string> = { arrow: 'arrow', archer: 'arrow', pierce: 'bolt', frost: 'frost', antiair: 'rocket', cannon: 'cannonball', mage: 'magic' };
const IMPACT: Record<string, string> = { frost: 'frost', cannon: 'explosion', mage: 'explosion' }; // 나머지는 hit
const PROPS = ['bush', 'rock', 'shard', 'tree'];
// 카드 스프라이트 매핑 (#97). 능력치 키 뒷부분 -> stat 아이콘(48px), 앞부분 -> class 배지(32px)
const STAT_ICON: Record<string, string> = { damage: 'atk', rate: 'aspd', range: 'range', crit: 'crit', pierce: 'pierce', gold: 'goldgain', slow: 'slow', shield: 'shield', now: 'goldgain' };
const CLASS_ICON: Record<string, string> = { tower: 'tower', unit: 'unit', common: 'common', gold: 'common' }; // gold.now = 즉시 골드
const iconOf = (e: Effect) => `cards/stat-${STAT_ICON[e.key.split('.')[1]]}`;
const classOf = (e: Effect) => `cards/class-${CLASS_ICON[e.key.split('.')[0]]}`;
const BUFF_ICON: Record<Buff, string> = { hp: 'heavy', speed: 'charge', count: 'reinforce' };
// 카드 프레임 192×256. 등급마다 cream 칸 위치가 다르다 — [x0, y0, x1, y1], 프레임 왼쪽 위 기준 (#58 검수 수치)
const CARD_W = 192, CARD_H = 256;
const FRAMES = {
  common: { icon: [39, 31, 153, 144], text: [23, 166, 169, 224] },
  rare: { icon: [37, 33, 155, 148], text: [18, 181, 174, 226] },
  epic: { icon: [44, 58, 148, 158], text: [24, 172, 168, 219] },
} as const;
// shortcut: sim에 레어도가 없어 전부 common. Card가 레어도를 들고 오면 c.rarity로 고른다 (card-draft rule 6)
const CARD_RARITY: keyof typeof FRAMES = 'common';
const PAUSED_ERR = '일시정지 중에는 설치할 수 없음';
const TARGET_NAME = { first: '선두', last: '후미', strongest: '최강', weakest: '최약', closest: '최근접' } as const;
const FEET = 12; // 스프라이트 하단(발)을 시뮬레이션 좌표보다 이만큼 아래에 둔다 (하단 중앙 앵커)
const SPEEDS = [1, 1.5, 2, 3]; // 개발용 토글. 실제 해금 조건은 speed-tiers (D-006)
// 패널 표시용 기본 DPS (카드 보정 제외, 티어마다 피해 ×5)
const dpsOf = (k: TowerKind, tier: number) => Math.round(TOWERS[k].damage * TOWERS[k].rate * 5 ** (tier - 1));
const FONT = { fontFamily: 'monospace', fontSize: '16px', color: COLOR.text };
const BTN = { ...FONT, color: '#1a1420', backgroundColor: '#cdd4dc', padding: { x: 6, y: 4 } };

// 스프라이트로 그린다. 규칙은 src/sim에 두고 이 씬은 입력을 sim 명령으로 바꾸고 상태를 그리기만 한다 (D-004).
export default class PlayScene extends Phaser.Scene {
  private run!: Run;
  private acc = 0;
  private stageName = 'stage-1';
  private stress: { peak: number; minFps: number; t: number } | null = null; // ?stress: M4 성능 측정
  private speed = 0;
  private preview!: Phaser.GameObjects.Text;
  private bombIcon!: Phaser.GameObjects.Image;
  private bombText!: Phaser.GameObjects.Text;
  private results!: Phaser.GameObjects.Container;
  private building: TowerKind | null = null;
  private summoning: UnitKind | null = null;
  private unitBtns: [UnitKind, Phaser.GameObjects.Text][] = [];
  private selected: Tower | null = null;
  private hover = -1;
  private overlay!: Phaser.GameObjects.Graphics;
  // 타워·유닛·적은 한 레이어에서 발 위치(y)로 깊이 정렬. Graphics로 매 프레임 그리면 90마리에서 모바일 31fps (M4 측정)
  private world!: Phaser.GameObjects.Layer;
  private fxLayer!: Phaser.GameObjects.Layer;
  private enemySprites = new Map<number, { e: Enemy; body: Phaser.GameObjects.Image; bg: Phaser.GameObjects.Image; bar: Phaser.GameObjects.Image }>();
  private towerSprites = new Map<number, { body: Phaser.GameObjects.Image; badge: Phaser.GameObjects.Image; tier: number }>();
  private unitSprites = new Map<UnitKind, Phaser.GameObjects.Image>();
  private hudAt = 0;
  private draftUI: Phaser.GameObjects.Container | null = null;
  private draftFor: Pending | null = null; // 지금 띄운 대기 항목 (pending[0]과 같으면 다시 만들지 않는다)
  private hud!: Phaser.GameObjects.Text;
  private msg!: Phaser.GameObjects.Text;
  private startBtn!: Phaser.GameObjects.Image;
  private hudVals: Phaser.GameObjects.Text[] = [];
  private upIcon!: Phaser.GameObjects.Image;
  private sellIcon!: Phaser.GameObjects.Image;
  private targetBtns: Phaser.GameObjects.Image[] = [];
  private targetLabel!: Phaser.GameObjects.Text;
  private paused = false;
  private crystal!: Phaser.GameObjects.Image;
  private lastLives = 0;
  private waveCard: Phaser.GameObjects.Container | null = null;
  private waveCardFor = -1; // 지금 그린 프리뷰의 웨이브 번호
  private pauseText!: Phaser.GameObjects.Text;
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
    this.towerSprites = new Map();
    this.unitSprites = new Map();
    this.hudVals = [];
    this.targetBtns = [];
    this.paused = false;
    this.lastLives = this.run.lives;
    this.waveCard = null;
    this.waveCardFor = -1;
    this.hudAt = 0;
    this.draftUI = null;
    this.draftFor = null;
  }

  preload() {
    for (const [path, url] of Object.entries(SPRITES)) {
      const key = path.replace(/^.*\/sprites\/|-\d+(x\d+)?\.png$/g, ''); // -48.png, -192x256.png
      if (!this.textures.exists(key)) this.load.image(key, url); // 재시작 때 preload가 다시 돈다
    }
  }

  create() {
    const g = this.run.grid, W = this.scale.width, H = this.scale.height;
    g.cells.forEach((c, i) => {
      const x = (i % g.w) * TILE, y = Math.floor(i / g.w) * TILE;
      this.add.image(x, y, `tiles/${c === '#' ? 'wall' : c === 'B' ? 'zone' : 'path'}`).setOrigin(0, 0);
      // 소품: 레인 위아래 벽(y 2~5, 11~13)에 셀 번호 해시로 고정 배치 — 상하단 2줄은 HUD 자리
      const row = i / g.w | 0, h = Math.imul(i, 2654435761) >>> 0;
      if (c === '#' && (row >= 2 && row <= 5 || row >= 11 && row <= 13) && h % 7 === 0) this.add.image(x + TILE / 2, y + TILE, `env/prop-${PROPS[(h >>> 8) % PROPS.length]}`).setOrigin(0.5, 1);
    });
    const grid = this.add.graphics().lineStyle(1, COLOR.outline, 0.6); // 건설 구역 격자는 코드 오버레이 (D-015)
    for (const i of g.zone) grid.strokeRect((i % g.w) * TILE, Math.floor(i / g.w) * TILE, TILE, TILE);
    // 96px 수정·포탈은 화면 밖으로 잘리지 않게 바깥 가장자리에 붙인다
    const goal = g.goals[0];
    this.crystal = this.add.image((goal % g.w) * TILE, (Math.floor(goal / g.w) + 0.5) * TILE, 'env/crystal').setOrigin(0, 0.5);
    this.add.image((g.spawn % g.w + 1) * TILE, (Math.floor(g.spawn / g.w) + 0.5) * TILE, 'env/portal').setOrigin(1, 0.5);

    this.world = this.add.layer();
    this.fxLayer = this.add.layer();
    this.overlay = this.add.graphics();
    if (!this.textures.exists('px')) {
      const m = this.make.graphics({}, false);
      m.fillStyle(0xffffff).fillRect(0, 0, 1, 1).generateTexture('px', 1, 1).destroy();
    }
    // 상단 바: 아이콘 + 값 (♥ 생명, 골드, 웨이브), 그 뒤에 나머지 상태
    ['ui/life', 'ui/gold', 'ui/wave'].forEach((key, n) => {
      this.add.image(8 + n * 120, 0, key).setOrigin(0, 0);
      this.hudVals.push(this.add.text(42 + n * 120, 8, '', FONT));
    });
    this.hud = this.add.text(368, 8, '', FONT);
    this.add.image(W - 8, 0, 'ui/speed').setOrigin(1, 0).setInteractive({ useHandCursor: true })
      .on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); this.speed = (this.speed + 1) % SPEEDS.length; });
    this.add.image(W - 46, 0, 'ui/pause').setOrigin(1, 0).setInteractive({ useHandCursor: true })
      .on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); this.paused = !this.paused; });
    // 탭이 안 보이면 자동 일시정지 (speed-tiers Edge cases). 게임 이벤트는 씬 재시작 뒤에도 남으므로 종료 때 뗀다
    const autoPause = () => { this.paused = true; };
    this.game.events.on(Phaser.Core.Events.HIDDEN, autoPause);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.HIDDEN, autoPause));
    // y 36~68 띠: 폭탄(왼쪽) · 카드 보정 · 적군 강화 합계(오른쪽). 가운데는 msg(W/2, 40)가 지나가므로 비워 둔다
    this.bombIcon = this.add.image(8, 36, 'dice/bomb').setOrigin(0, 0); // 폭탄 보유 (주사위 11 보상, B로 사용)
    this.bombText = this.add.text(44, 52, '', { ...FONT, fontSize: '14px' }).setOrigin(0, 0.5);
    this.preview = this.add.text(112, 36, '', { ...FONT, fontSize: '14px', color: '#cdd4dc' });
    // 이번 런의 적군 강화 합계 공개 (dice-wave rule 2, 5): 주사위 웨이브 5·10·15·20·25. 나머지 합계는 내 쪽 보너스
    if (this.run.dice) {
      const label = this.add.text(0, 16, '주사위 적군 강화', { ...FONT, fontSize: '14px', color: '#ff8a7a' }).setOrigin(0, 0.5);
      const row: Phaser.GameObjects.GameObject[] = [label];
      let x = label.width + 10;
      for (const [sum, b] of Object.entries(this.run.enemySums)) {
        row.push(this.add.text(x, 16, sum, { ...FONT, color: '#ff8a7a' }).setOrigin(0, 0.5), this.add.image(x + 24, 0, `dice/buff-${BUFF_ICON[b]}`).setOrigin(0, 0));
        x += 62;
      }
      this.add.container(W - 8 - x, 36, row);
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
    this.startBtn = this.add.image(W - 8, H - 4, 'ui/start').setOrigin(1, 1).setInteractive({ useHandCursor: true });
    this.startBtn.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); startWave(this.run); });
    this.badge = this.add.text(W - 84, H - 12, '', { ...FONT, fontSize: '20px' }).setOrigin(1, 1);
    this.upBtn = this.button(W - 8, 76, '', () => this.selected && this.report(upgrade(this.run, this.selected.id))).setOrigin(1, 0);
    this.sellBtn = this.button(W - 8, 112, '', () => {
      if (this.selected && !this.report(sell(this.run, this.selected.id))) this.selected = null;
    }).setOrigin(1, 0);
    this.upIcon = this.add.image(0, 72, 'ui/upgrade').setOrigin(1, 0);
    this.sellIcon = this.add.image(0, 108, 'ui/sell').setOrigin(1, 0);
    // 타겟팅 선택 (build-hud rule 6, towers rule 4)
    TARGETINGS.forEach((m, n) => {
      const b = this.add.image(W - 8 - (TARGETINGS.length - 1 - n) * 36, 144, `ui/target-${m}`).setOrigin(1, 0).setInteractive({ useHandCursor: true });
      b.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); if (this.selected) setTargeting(this.run, this.selected.id, m); });
      this.targetBtns.push(b);
    });
    this.targetLabel = this.add.text(W - 8, 180, '', { ...FONT, fontSize: '14px' }).setOrigin(1, 0);
    this.pauseText = this.add.text(W / 2, H / 2, ' 일시정지 — P 또는 버튼으로 계속 (설치·소환 불가) ', { ...FONT, fontSize: '22px', backgroundColor: '#1a1420' }).setOrigin(0.5).setVisible(false);

    const panel = this.panel(W / 2, H / 2, 360, 180);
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
    kb.on('keydown-P', () => { this.paused = !this.paused; });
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
    const title = (t: string, y = H / 2 - 120) => items.push(this.add.text(W / 2, y, t, { ...FONT, fontSize: '22px' }).setOrigin(0.5));
    if (p.kind === 'dice') { // dice-wave: 굴린 결과를 보여 주고 확인/보상 선택
      title(`주사위 — 웨이브 ${p.wave + 1}`);
      p.dice.forEach((d, j) => items.push(this.add.image(W / 2 - 83 + j * 104, H / 2 - 60, `dice/face-${d}`).setScale(2))); // 48px 눈 두 장을 2배로
      items.push(this.add.text(W / 2 + 81, H / 2 - 60, `= ${p.dice[0] + p.dice[1]}`, { ...FONT, fontSize: '28px' }).setOrigin(0, 0.5));
      if (p.buff) {
        const t = this.add.text(W / 2, H / 2, `적군 강화: ${BUFF_NAME[p.buff]}`, { ...FONT, color: '#ff8a7a' }).setOrigin(0.5);
        items.push(this.add.image(W / 2 - t.width / 2 - 20, H / 2, `dice/buff-${BUFF_ICON[p.buff]}`), t);
        items.push(this.button(W / 2 - 90, H / 2 + 60, ` 골드 +${p.reward} `, () => resolveDice(this.run, 'gold')).setOrigin(0.5));
        items.push(this.button(W / 2 + 90, H / 2 + 60, ' 카드 1장 ', () => resolveDice(this.run, 'card')).setOrigin(0.5));
      } else {
        items.push(this.add.text(W / 2, H / 2, p.outcome ? outcomeText(p.outcome) : '', { ...FONT, color: '#7ee07e' }).setOrigin(0.5));
        items.push(this.button(W / 2, H / 2 + 60, ' 확인 ', () => resolveDice(this.run)).setOrigin(0.5));
      }
      this.draftUI = this.add.container(0, 0, items);
      return;
    }
    title(`웨이브 ${p.wave + 1} — 카드 1장 선택`, H / 2 - 150);
    // 카드 = 프레임(192×256 1배) + stat 아이콘 + class 배지 + 효과 글자. 스프라이트는 축소하지 않는다 (art-direction-brief)
    const f = FRAMES[CARD_RARITY], mid = (lo: number, hi: number) => Math.round((lo + hi) / 2);
    p.cards.forEach((c, i) => {
      const L = Math.round(W / 2 + (i - 1) * (CARD_W + 38) - CARD_W / 2), T = Math.round((H - CARD_H) / 2); // 3장 = 652px, 960 안에 들어간다
      const frame = this.add.image(L, T, `cards/frame-${CARD_RARITY}`).setOrigin(0, 0);
      items.push(frame);
      // 클래스 배지는 왼쪽 위. 택1에 클래스가 섞이면(unit.rate + tower.rate) 두 개
      [...new Set(c.options.map(classOf))].forEach((k, j) => items.push(this.add.image(L + 6 + j * 34, T + 6, k).setOrigin(0, 0)));
      const n = c.options.length, scale = n > 1 ? 1 : 2, tw = (f.text[2] - f.text[0] - (n - 1) * 6) / n;
      const onPick = (j: number) => (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); pick(this.run, i, j); };
      if (n > 1) items.push(this.add.text(L + CARD_W / 2, T + CARD_H + 6, '택1', { ...FONT, fontSize: '14px', color: '#ffd24a' }).setOrigin(0.5, 0));
      else frame.setInteractive({ useHandCursor: true }).on('pointerdown', onPick(0)); // 단일 카드는 프레임 어디나
      c.options.forEach((o, j) => { // 택1은 아이콘·글자를 나란히 두고 각각 고른다 (rule 4b)
        const off = j - (n - 1) / 2;
        const icon = this.add.image(L + mid(f.icon[0], f.icon[2]) + Math.round(off * (48 * scale + 10)), T + mid(f.icon[1], f.icon[3]), iconOf(o)).setScale(scale);
        icon.setInteractive({ useHandCursor: true }).on('pointerdown', onPick(j));
        items.push(icon, this.add.text(L + mid(f.text[0], f.text[2]) + Math.round(off * (tw + 6)), T + mid(f.text[1], f.text[3]), effectText(o),
          { ...FONT, fontSize: '14px', color: '#1a1420', align: 'center', wordWrap: { width: tw, useAdvancedWrap: true } }).setOrigin(0.5)); // cream 칸이라 글자는 어두운 색
      });
    });
    this.draftUI = this.add.container(0, 0, items);
  }

  private panel(x: number, y: number, w: number, h: number) {
    return this.add.nineslice(x, y, 'ui/panel', undefined, w, h, 16, 16, 16, 16);
  }

  // 사격 1회: 투사체가 날아가 맞힌 자리에 이펙트 (D-015: 애니메이션은 코드 트윈). 근접 유닛은 이펙트만
  private shoot(s: Shot) {
    const x = s.x * TILE, y = s.y * TILE, tx = s.tx * TILE, ty = s.ty * TILE;
    const impact = () => this.puff(tx, ty, IMPACT[s.from] ?? 'hit');
    const key = PROJECTILE[s.from];
    if (!key) return impact();
    const p = this.add.image(x, y, `projectiles/${key}`).setRotation(Math.atan2(ty - y, tx - x));
    this.fxLayer.add(p);
    this.tweens.add({ targets: p, x: tx, y: ty, duration: 120, onComplete: () => { p.destroy(); impact(); } });
  }

  private puff(x: number, y: number, key: string) {
    const f = this.add.image(x, y, `fx/${key}`);
    this.fxLayer.add(f);
    this.tweens.add({ targets: f, alpha: 0, y: y - 6, duration: 250, onComplete: () => f.destroy() });
  }

  // 라이프 손실 피드백 (build-hud rule 10): 숫자 흔들림 + 수정 번쩍임. 보스 리크(−5)는 더 크게 + 화면 흔들림
  private hurt(lost: number) {
    const big = lost >= 5, life = this.hudVals[0];
    life.setText(`${this.run.lives}`).setColor('#ff5a5a');
    this.tweens.add({ targets: life, x: { from: 42 + (big ? 10 : 5), to: 42 } /* 42 = 생명 값 기본 x. 연속 리크에도 제자리로 */, ease: 'Elastic.Out', duration: big ? 600 : 350, onComplete: () => { life.setColor(COLOR.text); } });
    this.crystal.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.time.delayedCall(big ? 160 : 80, () => this.crystal.clearTint().setTintMode(Phaser.TintModes.MULTIPLY));
    if (big) this.cameras.main.shake(250, 0.008);
  }

  // 다음 웨이브 프리뷰 (build-hud rule 2): 적 아이콘 × 마리 수, 새 타입 첫 등장·보스 강조, 주사위 웨이브 표시
  private buildWaveCard(n: number) {
    this.waveCard?.destroy();
    this.waveCardFor = n;
    const r = this.run, w = r.stage.waves[n];
    if (!w) { this.waveCard = null; return; }
    const counts = new Map<string, number>();
    for (const g of w.groups) counts.set(g.type, (counts.get(g.type) ?? 0) + g.count);
    const seen = new Set(r.stage.waves.slice(0, n).flatMap((v) => v.groups.map((g) => g.type)));
    const label = this.add.text(12, 24, `다음 ${n + 1}`, { ...FONT, fontSize: '14px' }).setOrigin(0, 0.5);
    const items: Phaser.GameObjects.GameObject[] = [label];
    let x = 12 + Math.max(56, label.width + 8);
    if (r.dice && DICE_WAVES.includes(n)) { // 주사위 웨이브 (dice-wave rule 1)
      items.push(this.add.image(x, 8, 'dice/face-6').setOrigin(0, 0));
      x += 56;
    }
    for (const [type, count] of counts) {
      items.push(this.add.image(x, 8, `enemies/${type}`).setOrigin(0, 0));
      const tag = type === 'boss' ? 'BOSS' : !seen.has(type) ? 'NEW' : '';
      if (tag) items.push(this.add.text(x, 2, tag, { ...FONT, fontSize: '12px', color: '#1a1420', backgroundColor: type === 'boss' ? '#ff5a5a' : '#ffd24a', padding: { x: 2, y: 0 } }));
      items.push(this.add.text(x + 46, 36, `×${count}`, FONT));
      x += 48 + 40;
    }
    this.waveCard = this.add.container(8, 68, [this.panel(x / 2, 32, x + 4, 64), ...items]);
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
    if (this.paused && (this.summoning || this.building)) { this.report(PAUSED_ERR); return; } // 정지 중 설치·소환 금지 (사용자 결정)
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
    if (!this.paused) this.acc = Math.min(this.acc + (delta / 1000) * SPEEDS[this.speed], 0.25 * SPEEDS[this.speed]); // 일시정지: 클럭 0 (설치·타겟팅 같은 명령은 받는다)
    while (this.acc >= TICK) {
      step(this.run);
      this.acc -= TICK;
      if (!this.stress) for (const s of this.run.shots) this.shoot(s); // 스트레스 측정은 적 렌더링만 (M4 기준 유지)
    }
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
    // 타워: 64px 스프라이트를 땅 하단 중앙에 세운다 (1×1은 옆·위 칸으로 삐져나오는 게 의도된 측면 시점)
    const live = new Set<number>();
    for (const t of r.towers) {
      live.add(t.id);
      let s = this.towerSprites.get(t.id);
      if (!s) {
        const bottom = (Math.max(...t.cells.map((c) => Math.floor(c / g.w))) + 1) * TILE;
        const left = Math.min(...t.cells.map((c) => c % g.w)) * TILE;
        s = { body: new Phaser.GameObjects.Image(this, t.x * TILE, bottom, `towers/${t.kind}`).setOrigin(0.5, 1).setDepth(bottom), badge: new Phaser.GameObjects.Image(this, left, bottom, 'overlays/tier2').setOrigin(0, 1).setDepth(1e4).setVisible(false), tier: 1 };
        this.world.add([s.body, s.badge]);
        this.towerSprites.set(t.id, s);
        this.puff(t.x * TILE, bottom - TILE, 'sparkle');
      }
      if (s.tier !== t.tier) { // 티어는 오버레이 배지 (D-015)
        s.tier = t.tier;
        s.badge.setTexture(`overlays/tier${t.tier}`).setVisible(t.tier > 1);
        this.puff(t.x * TILE, s.body.y - TILE, 'sparkle');
      }
    }
    for (const [id, s] of this.towerSprites) if (!live.has(id)) { s.body.destroy(); s.badge.destroy(); this.towerSprites.delete(id); }

    const alive = new Set<number>();
    for (const e of r.enemies) {
      alive.add(e.id);
      const x = e.x * TILE, y = e.y * TILE + FEET, top = y - 48 - 4;
      let s = this.enemySprites.get(e.id);
      if (!s) {
        const px = () => new Phaser.GameObjects.Image(this, 0, 0, 'px').setOrigin(0, 0).setDepth(1e4); // HP 바는 항상 위
        s = { e, body: new Phaser.GameObjects.Image(this, 0, 0, `enemies/${e.type}`).setOrigin(0.5, 1), bg: px().setTint(COLOR.outline), bar: px().setTint(COLOR.ok) };
        s.bg.setDisplaySize(32, 3);
        this.world.add([s.body, s.bg, s.bar]);
        this.enemySprites.set(e.id, s);
      }
      s.body.setPosition(x, y).setDepth(y);
      if (e.slowLeft > 0) s.body.setTint(COLOR.crystal); else s.body.clearTint();
      s.bg.setPosition(x - 16, top);
      s.bar.setPosition(x - 16, top).setDisplaySize(Math.max(0.01, 32 * Math.max(0, e.hp / e.maxHp)), 3);
    }
    for (const [id, s] of this.enemySprites) if (!alive.has(id)) {
      if (s.e.hp <= 0 && !this.stress) this.puff(s.body.x, s.body.y - 24, 'death'); // 리크는 이펙트 없음
      s.body.destroy(); s.bg.destroy(); s.bar.destroy(); this.enemySprites.delete(id);
    }
    const ov = this.overlay.clear();

    for (const u of r.units) { // 유닛: 스프라이트 + HP 바 (오버레이에 그려 항상 위)
      let img = this.unitSprites.get(u.kind);
      if (!img) {
        img = new Phaser.GameObjects.Image(this, 0, 0, `units/${u.kind}`).setOrigin(0.5, 1);
        this.world.add(img);
        this.unitSprites.set(u.kind, img);
      }
      img.setVisible(u.alive);
      if (!u.alive) continue;
      const x = u.x * TILE, y = u.y * TILE + FEET, top = y - 64 - 4;
      img.setPosition(x, y).setDepth(y);
      ov.fillStyle(COLOR.outline).fillRect(x - 16, top, 32, 3).fillStyle(COLOR.crystal).fillRect(x - 16, top, 32 * Math.max(0, u.hp / UNITS[u.kind].hp), 3);
    }
    for (const [k, b] of this.unitBtns) {
      const u = r.units.find((u) => u.kind === k);
      b.setText(u?.alive ? `${UNITS[k].name} 출전` : `${UNITS[k].name} ${u ? '부활' : '소환'} ${summonCost(r, k)}`)
        .setBackgroundColor(this.summoning === k ? '#ffd24a' : u?.alive ? '#7ee07e' : r.gold >= summonCost(r, k) ? '#cdd4dc' : '#8a95a3');
    }

    // 배치 고스트 + 사거리 + 바뀔 경로 (build-hud rule 5)
    if (this.summoning && this.hover >= 0) {
      const [cx, cy] = [this.hover % g.w + 0.5, Math.floor(this.hover / g.w) + 0.5];
      const err = this.paused ? PAUSED_ERR : summonError(r, this.summoning, this.hover);
      ov.lineStyle(2, err ? COLOR.bad : COLOR.ok).strokeRect((cx - 0.5) * TILE + 2, (cy - 0.5) * TILE + 2, TILE - 4, TILE - 4);
      if (UNITS[this.summoning].range > 1.01) ov.lineStyle(1, COLOR.path, 0.8).strokeCircle(cx * TILE, cy * TILE, UNITS[this.summoning].range * TILE);
      this.msg.setText(err ?? '');
    }
    let blocked = r.blocked;
    if (this.building && this.hover >= 0) {
      const cells = footprint(r, this.building, this.hover) ?? [this.hover];
      const err = this.paused ? PAUSED_ERR : placeError(r, this.building, this.hover);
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
    this.upIcon.setVisible(!!s).setX(this.upBtn.x - this.upBtn.width - 2);
    this.sellIcon.setVisible(!!s).setX(this.sellBtn.x - this.sellBtn.width - 2);
    this.targetBtns.forEach((b, n) => b.setVisible(!!s).setAlpha(s?.target === TARGETINGS[n] ? 1 : 0.4));
    this.targetLabel.setVisible(!!s).setText(s ? `타겟: ${TARGET_NAME[s.target]}` : '');
    this.pauseText.setVisible(this.paused && !this.run.pending.length);
    this.buildBtns.forEach((b, n) => b.setBackgroundColor(this.building === TOWER_KINDS[n] ? '#ffd24a' : r.gold >= TOWERS[TOWER_KINDS[n]].cost ? '#cdd4dc' : '#8a95a3'));

    const phase = r.phase === 'build' ? `빌드 ${r.buildLeft.toFixed(1)}s` : r.phase === 'wave' ? `적 ${r.enemies.length}` : r.phase === 'won' ? '클리어!' : '패배';
    if (this.time.now >= this.hudAt) { // 텍스트는 바뀔 때마다 텍스처를 다시 만든다 — 초당 4번만
      this.hudAt = this.time.now + 250;
      [`${r.lives}`, `${r.gold}`, `${Math.max(1, r.wave)}/30`].forEach((v, n) => this.hudVals[n].setText(v));
      this.hud.setText(`${this.stageName === 'stage-2' ? 'S2' : 'S1'}  타워 ${r.towers.length}/${TOWER_CAP}  ${phase}  F:${SPEEDS[this.speed]}x  ${Math.round(this.game.loop.actualFps)}fps` + (this.stress ? `  적 최대 ${this.stress.peak}  최저 ${Number.isFinite(this.stress.minFps) ? Math.round(this.stress.minFps) : '-'}fps` : ''));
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
    const cards = STAT_KEYS.filter((k) => r.mods[k]).map((k) => effectText({ key: k, value: r.mods[k] })).join(' · ');
    // START가 보이는 동안만 연다 — 사라진 5초 동안은 접힌다 (rule 2, wave-economy rule 9)
    if (this.waveCardFor !== r.wave) this.buildWaveCard(r.wave);
    this.waveCard?.setVisible(canStart(r) && !r.pending.length);
    this.preview.setText(cards ? `카드 ${cards}` : '');
    this.bombIcon.setVisible(r.bombs > 0);
    this.bombText.setVisible(r.bombs > 0).setText(`×${r.bombs} (B)`);
    if (r.lives < this.lastLives) this.hurt(this.lastLives - r.lives);
    this.lastLives = r.lives;

    this.drawDraft();

    const over = r.phase === 'won' || r.phase === 'lost';
    if (over && !this.results.visible) {
      (this.results.getByName('title') as Phaser.GameObjects.Text).setText(r.phase === 'won' ? `30웨이브 클리어! ♥ ${r.lives}` : `패배 — 웨이브 ${r.wave}`);
      this.results.setVisible(true);
    }
  }
}
