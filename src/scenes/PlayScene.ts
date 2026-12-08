import Phaser from 'phaser';
import stage1 from '../../docs/data/stage-1.json';
import stage2 from '../../docs/data/stage-2.json';
import type { StageData } from '../sim/stage.ts';
import { parseMap, flowField, pathFrom } from '../sim/map.ts';
import { STAGE_MAPS } from '../sim/maps.ts';
import { createRun, step, startWave, canStart, pick, resolveDice, useBomb, type Pending, type Shot, type Enemy, TICK, BUILD_TIME, START_COOLDOWN, type Run } from '../sim/run.ts';
import { MAZE_PLAN } from '../sim/bot.ts';
import { COMBOS, comboVisibility, type ComboId, type Completion } from '../sim/combinations.ts';
import { emptyMeta, saveDiscoveries } from '../save/meta.ts';
import { createCodexOverlay } from './codexOverlay.ts';
import { createBuildControl, layoutBuildControls, type BuildControl } from './buildControls.ts';
import { sharpenOverlayText, resizeTextBuffer } from './overlayText.ts';
import { effectGain, effectText, STAT_KEYS, type Effect } from '../sim/cards.ts';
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
const PAUSED_ERR = '일시정지 중에는 설치할 수 없음';
const TARGET_NAME = { first: '선두', last: '후미', strongest: '최강', weakest: '최약', closest: '최근접' } as const;
const FEET = 12; // 스프라이트 하단(발)을 시뮬레이션 좌표보다 이만큼 아래에 둔다 (하단 중앙 앵커)
const SPEEDS = [1, 1.5, 2, 3]; // 개발용 토글. 실제 해금 조건은 speed-tiers (D-006)
// 걸음 흔들림 (D-015: 애니메이션은 그리지 않고 코드로). 스프라이트가 1프레임이라 상하 bob + 발 기준 좌우 기울기로 걷는 느낌을 낸다.
// 전부 렌더 오프셋이고 sim 좌표는 건드리지 않는다 (D-004). 게임 초(run.tick × TICK)에 물려 배속을 그대로 따라가고, id가 개체마다 위상을 흘려 동시에 같이 뛰지 않게 한다
const BOB = 2; // px
const WALK_HZ = 6; // rad/s. abs(sin)이라 1x에서 초당 약 1.9걸음 (3x면 5.7 — 배속에 따라 빨라지는 게 맞다)
const walk = (sec: number, id: number) => Math.sin(sec * WALK_HZ + id * 1.7);
const FLASH_MS = 70; // 피격 흰색 플래시
// 패널 표시용 기본 DPS (카드 보정 제외, 티어마다 피해 ×5)
const dpsOf = (k: TowerKind, tier: number) => Math.round(TOWERS[k].damage * TOWERS[k].rate * 5 ** (tier - 1));
const FONT = { fontFamily: 'monospace', fontSize: '16px', color: COLOR.text };
const BTN = { ...FONT, color: '#1a1420', backgroundColor: '#cdd4dc', padding: { x: 6, y: 4 } };
const CARD_FRAMES = {
  common: { icon: [39, 31, 153, 144], text: [23, 166, 169, 224] },
  rare: { icon: [37, 33, 155, 148], text: [18, 181, 174, 226] },
  epic: { icon: [44, 58, 148, 158], text: [24, 172, 168, 219] },
} as const;
const CARD_STATS: Record<Effect['key'], string> = {
  'tower.damage': 'atk', 'tower.rate': 'aspd', 'tower.range': 'range', 'tower.crit': 'crit', 'tower.pierce': 'pierce',
  'unit.damage': 'atk', 'unit.rate': 'aspd', 'unit.range': 'range', 'unit.crit': 'crit', 'unit.pierce': 'pierce',
  'common.gold': 'goldgain', 'common.slow': 'slow', 'common.shield': 'shield', 'gold.now': 'goldgain',
};
const DICE_BUFF: Record<Buff, string> = { hp: 'heavy', speed: 'charge', count: 'reinforce' };
type Sprite = Phaser.GameObjects.Image;


// 스프라이트로 그린다. 규칙은 src/sim에 두고 이 씬은 입력을 sim 명령으로 바꾸고 상태를 그리기만 한다 (D-004).
export default class PlayScene extends Phaser.Scene {
  private run!: Run;
  private acc = 0;
  private stageName = 'stage-1';
  private stress: { peak: number; minFps: number; t: number } | null = null; // ?stress: M4 성능 측정
  private speed = 0;
  private bomb!: Phaser.GameObjects.Container;
  private bombCount!: Phaser.GameObjects.Text;
  private hudSprites: Sprite[] = [];
  private enemyBuffHud!: Phaser.GameObjects.Container;
  private nativeScale = 1;
  private preview!: Phaser.GameObjects.Text;
  private results!: Phaser.GameObjects.Container;
  private building: TowerKind | null = null;
  private summoning: UnitKind | null = null;
  private unitBtns: [UnitKind, BuildControl][] = [];
  private selected: Tower | null = null;
  private hover = -1;
  private overlay!: Phaser.GameObjects.Graphics;
  // 타워·유닛·적은 한 레이어에서 발 위치(y)로 깊이 정렬. Graphics로 매 프레임 그리면 90마리에서 모바일 31fps (M4 측정)
  private world!: Phaser.GameObjects.Layer;
  private fxLayer!: Phaser.GameObjects.Layer;
  private enemySprites = new Map<number, { e: Enemy; body: Phaser.GameObjects.Image; bg: Phaser.GameObjects.Image; bar: Phaser.GameObjects.Image; flash: number }>();
  private towerSprites = new Map<number, { body: Phaser.GameObjects.Image; badge: Phaser.GameObjects.Image; tier: number; bx: number; by: number }>();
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
  private titleOpen = false;
  private codexOpen = false;
  private codexOverlay!: ReturnType<typeof createCodexOverlay>;
  private menuUI: Phaser.GameObjects.Container | null = null;
  private comboUI: Phaser.GameObjects.Container | null = null;
  private meta = emptyMeta();
  private seenCompletions = 0;
  private runDiscoveries = new Set<ComboId>();
  private comboNotifications: Completion[] = [];
  private pendingDiscoveries: Completion[] = [];
  private savingMeta = false;
  private saveError = false;
  private crystal!: Phaser.GameObjects.Image;
  private lastLives = 0;
  private waveCard: Phaser.GameObjects.Container | null = null;
  private waveCardFor = -1; // 지금 그린 프리뷰의 웨이브 번호
  private badge!: Phaser.GameObjects.Text;
  private buildBtns: BuildControl[] = [];
  private upBtn!: Phaser.GameObjects.Text;
  private sellBtn!: Phaser.GameObjects.Text;

  constructor() {
    super('play');
  }

  init(data: { skipTitle?: boolean } = {}) {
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
    this.titleOpen = !q.size && !data.skipTitle;
    this.codexOpen = false;
    this.menuUI = null;
    this.comboUI = null;
    this.seenCompletions = 0;
    this.runDiscoveries = new Set();
    this.comboNotifications = [];
    this.paused = false;
    this.lastLives = this.run.lives;
    this.waveCard = null;
    this.waveCardFor = -1;
    this.hudAt = 0;
    this.hudSprites = [];
    this.draftUI = null;
    this.draftFor = null;
  }

  preload() {
    for (const [path, url] of Object.entries(SPRITES)) {
      const key = path.replace(/^.*\/sprites\/|-\d+(?:x\d+)?\.png$/g, '');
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
      .on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); this.togglePause(); });
    // 탭이 안 보이면 자동 일시정지 (speed-tiers Edge cases). 게임 이벤트는 씬 재시작 뒤에도 남으므로 종료 때 뗀다
    const autoPause = () => { if (!this.titleOpen) this.setPaused(true); };
    this.game.events.on(Phaser.Core.Events.HIDDEN, autoPause);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.HIDDEN, autoPause));
    this.preview = this.add.text(8, 36, '', { ...FONT, fontSize: '14px', color: '#cdd4dc' });
    // 이번 런에서 적군 강화가 발동하는 주사위 합계.
    this.enemyBuffHud = this.add.container(0, 0);
    if (this.run.dice) {
      this.enemyBuffHud.add(this.add.text(8, 62, '적군 강화 합계', { ...FONT, fontSize: '14px', color: '#ff8a7a' }));
      Object.entries(this.run.enemySums).forEach(([sum, buff], index) => {
        const x = 126 + index * 80;
        const label = this.add.text(x, 60, sum, FONT).setOrigin(1, 0);
        const icon = this.add.image(x + 26, 68, `dice/buff-${DICE_BUFF[buff]}`).setName(BUFF_NAME[buff]);
        this.enemyBuffHud.add([label, icon]);
        this.hudSprites.push(icon);
      });
    }
    const bombIcon = this.add.image(0, 0, 'dice/bomb').setInteractive({ useHandCursor: true });
    bombIcon.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
      this.report(useBomb(this.run));
    });
    this.bombCount = this.add.text(20, 0, '', FONT).setOrigin(0, 0.5);
    this.bomb = this.add.container(W - 118, 55, [bombIcon, this.bombCount]).setVisible(false);

    // 건설·소환은 화면에 맞춰 배치하되 버튼의 터치 영역은 CSS 픽셀을 기준으로 유지한다.
    this.buildBtns = TOWER_KINDS.map((kind, index) => createBuildControl(
      this, kind, `${index + 1} ${TOWERS[kind].name}`, false, () => this.toggleBuild(kind),
    ));
    this.unitBtns = this.run.roster.map((kind) => [kind, createBuildControl(
      this, kind, UNITS[kind].name, true, () => this.toggleSummon(kind),
    )]);
    const unitControls = this.unitBtns.map(([, control]) => control);
    const toolbar = this.add.container(0, 0, [...this.buildBtns, ...unitControls].map(({ root }) => root)).setDepth(10);

    const resizeOverlay = () => {
      resizeTextBuffer(this);
      // FIT scales the canvas. Counter-scale from the displayed width so PNGs retain their CSS-pixel size.
      this.nativeScale = W / this.scale.displaySize.width;
      this.draftUI?.setScale(this.nativeScale);
      this.menuUI?.setScale(this.fitOverlay(360, 200));
      this.comboUI?.setScale(this.nativeScale);
      this.bomb.setScale(this.nativeScale);
      this.results?.setScale(this.fitOverlay(600, 344));
      layoutBuildControls(toolbar, this.buildBtns, unitControls, W, H, this.nativeScale);
      for (const ui of [toolbar, this.draftUI, this.menuUI, this.comboUI, this.bomb, this.results]) {
        if (ui) sharpenOverlayText(ui, ui.scaleX);
      }
      this.hudSprites.forEach((sprite) => sprite.setScale(this.nativeScale));
      this.waveCardFor = -1;
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, resizeOverlay);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, resizeOverlay));
    resizeOverlay();
    this.msg = this.add.text(W / 2, 32, '', { ...FONT, color: '#ff8c8c' }).setOrigin(0.5, 0);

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

    const panel = this.panel(0, 0, 600, 344);
    const title = this.add.text(0, -151, '', { ...FONT, fontSize: '22px' }).setOrigin(0.5).setName('title');
    const summary = (x: number, name: string) => {
      const list = this.add.text(x, -112, '', {
        ...FONT, fontFamily: '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", sans-serif', fontSize: '16px',
      });
      return list.setLineSpacing(17 - list.getTextMetrics().fontSize).setName(name);
    };
    const cards = summary(-284, 'results-cards');
    const combos = summary(18, 'results-combos');
    const reward = this.add.text(0, 124, '', { ...FONT, fontSize: '14px', color: '#ffd24a' }).setOrigin(0.5).setName('results-reward');
    const again = this.button(-90, 149, '다시 하기', () => this.scene.restart({ skipTitle: true })).setOrigin(0.5);
    const codex = this.button(90, 149, '', () => this.openCodex()).setOrigin(0.5).setName('results-codex');
    this.results = this.add.container(W / 2, H / 2, [panel, title,
      this.add.text(-284, -132, '선택 카드 · 누적 효과', { ...FONT, fontSize: '15px' }),
      this.add.text(18, -132, '이번 런 완성 조합', { ...FONT, fontSize: '15px' }),
      cards, combos, reward, again, codex,
    ]).setScale(this.fitOverlay(600, 344)).setDepth(35).setVisible(false);
    sharpenOverlayText(this.results, this.results.scaleX);
    this.codexOverlay = createCodexOverlay(() => this.closeCodex());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.codexOverlay.destroy());

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => { this.hover = this.cellAt(p); });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onClick(this.cellAt(p)));
    const kb = this.input.keyboard!;
    TOWER_KINDS.forEach((k, n) => kb.on(`keydown-${['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE'][n]}`, () => this.toggleBuild(k)));
    kb.on('keydown-ESC', () => {
      if (this.codexOpen) this.closeCodex();
      else if (this.paused) this.setPaused(false);
      else { this.building = null; this.summoning = null; this.selected = null; }
    });
    kb.on('keydown-C', () => {
      if (this.codexOpen) this.closeCodex();
      else if (this.titleOpen || this.paused || this.results.visible) this.openCodex();
    });
    kb.on('keydown-SPACE', () => {
      if (this.titleOpen && !this.codexOpen) this.begin();
      else if (!this.menuUI) startWave(this.run);
    });
    kb.on('keydown-P', () => { this.togglePause(); });
    kb.on('keydown-F', () => { this.speed = (this.speed + 1) % SPEEDS.length; });
    kb.on('keydown-B', () => { if (!this.menuUI) this.report(useBomb(this.run)); });
    kb.on('keydown-U', () => !this.menuUI && this.selected && this.report(upgrade(this.run, this.selected.id)));
    this.drawMenu();
    this.persistDiscoveries();
  }

  // 드래프트 패널 (card-draft rule 1, 7, 4b). 열려 있는 동안 시뮬레이션은 멈춰 있다(rule 8)
  private drawDraft() {
    const p = this.run.pending[0] ?? null;
    if (p === this.draftFor) return;
    this.draftUI?.destroy();
    this.draftUI = null;
    this.draftFor = p;
    this.enemyBuffHud.setVisible(p?.kind !== 'draft');
    if (!p) return;
    const W = this.scale.width, H = this.scale.height;
    const items: Phaser.GameObjects.GameObject[] = [
      this.add.rectangle(0, 0, W * 4, H * 4, COLOR.outline, 0.7).setInteractive(),
    ];
    const title = (text: string, y: number) => items.push(this.add.text(0, y, text, { ...FONT, fontSize: '22px' }).setOrigin(0.5));
    if (p.kind === 'dice') {
      title(`주사위 — 웨이브 ${p.wave + 1}`, -133);
      p.dice.forEach((face, index) => items.push(this.add.image(-112 + index * 106, -59, `dice/face-${face}`).setScale(2)));
      items.push(this.add.text(86, -59, `= ${p.dice[0] + p.dice[1]}`, { ...FONT, fontSize: '28px' }).setOrigin(0.5));
      if (p.buff) {
        items.push(this.add.image(-122, 16, `dice/buff-${DICE_BUFF[p.buff]}`));
        items.push(this.add.text(-100, 16, `적군 강화: ${BUFF_NAME[p.buff]}`, { ...FONT, color: '#ff8a7a' }).setOrigin(0, 0.5));
        items.push(this.button(-90, 68, ` 골드 +${p.reward} `, () => resolveDice(this.run, 'gold')).setOrigin(0.5));
        items.push(this.button(90, 68, ' 카드 1장 ', () => resolveDice(this.run, 'card')).setOrigin(0.5));
      } else {
        if (p.outcome?.kind === 'bomb') items.push(this.add.image(-170, 16, 'dice/bomb'));
        items.push(this.add.text(0, 16, p.outcome ? outcomeText(p.outcome) : '', { ...FONT, color: '#7ee07e' }).setOrigin(0.5));
        items.push(this.button(0, 68, ' 확인 ', () => resolveDice(this.run)).setOrigin(0.5));
      }
    } else {
      const hint = COMBOS.find((combo) => comboVisibility(combo, this.run.ingredients, !!this.meta.discoveries[combo.id]) === 'hint');
      if (hint) items.push(this.add.text(0, 146, `${hint.family} 계열 조합이 가까워졌습니다.`, { ...FONT, color: '#ffd24a' }).setOrigin(0.5));
      title(`웨이브 ${p.wave + 1} — 카드 1장 선택`, -153);
      p.cards.forEach((card, index) => {
        const x = (index - (p.cards.length - 1) / 2) * 204;
        items.push(...this.draftCard(x, -128, card.options, 'common', (option) => {
          if (this.run.pending[0] === p) pick(this.run, index, option);
        }));
      });
    }
    this.draftUI = this.add.container(W / 2, H / 2, items).setScale(this.nativeScale).setDepth(20);
    sharpenOverlayText(this.draftUI, this.nativeScale);
  }

  private draftCard(x: number, top: number, options: Effect[], rarity: keyof typeof CARD_FRAMES, choose: (index: number) => void) {
    const { icon, text } = CARD_FRAMES[rarity];
    const left = x - 96;
    const items: Phaser.GameObjects.GameObject[] = [this.add.image(left, top, `cards/frame-${rarity}`).setOrigin(0)];
    const split = options.length > 1;
    const textX = left + (text[0] + text[2]) / 2;
    const textY = top + (text[1] + text[3]) / 2;
    const columnWidth = (text[2] - text[0]) / options.length;
    if (split) items.push(this.add.rectangle(textX, textY, 1, 42, 0x8e867a, 0.65));
    options.forEach((effect, index) => {
      const labelX = textX + (index - (options.length - 1) / 2) * columnWidth;
      const iconX = left + (icon[0] + icon[2]) / 2 + (split ? (index - 0.5) * 54 : 0);
      const iconY = top + (icon[1] + icon[3]) / 2;
      const group = effect.key.startsWith('tower.') ? 'tower' : effect.key.startsWith('unit.') ? 'unit' : 'common';
      items.push(this.add.image(iconX, Math.round(iconY), `cards/stat-${CARD_STATS[effect.key]}`).setScale(split ? 1 : 2));
      items.push(this.add.image(split ? left + 96 + (index - 0.5) * 128 : left + 32, top + 28, `cards/class-${group}`));
      if (effect.key !== 'gold.now') {
        const stars = (this.run.ingredients[effect.key] ?? 0) + 1;
        items.push(this.add.text(labelX, textY - 38, `→ ${stars}★`, {
          ...FONT, fontSize: '14px', fontStyle: 'bold',
        }).setOrigin(0.5));
      }
      const label = effectText({ ...effect, value: effectGain(this.run.mods, effect) }).replace('(원거리)', '').replace(' +', '\n+');
      const labelText = this.add.text(labelX, textY, label, {
        fontFamily: 'Arial, sans-serif', fontSize: split ? '14px' : '15px',
        color: '#1a1420', align: 'center', resolution: 2,
        wordWrap: { width: Math.floor(columnWidth) - 8, useAdvancedWrap: true },
      }).setOrigin(0.5);
      labelText.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      items.push(labelText);
      const hit = this.add.rectangle(x + (split ? (index - 0.5) * 86 : 0), top + 128, split ? 84 : 172, 232, 0xffd24a, 0);
      hit.setStrokeStyle(2, 0xffd24a, 0).setInteractive({ useHandCursor: true })
        .on('pointerover', () => hit.setStrokeStyle(2, 0xffd24a, 1))
        .on('pointerout', () => hit.setStrokeStyle(2, 0xffd24a, 0))
        .on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => {
          ev.stopPropagation();
          choose(index);
        });
      items.push(hit);
    });
    return items;
  }

  private discoveryCount() {
    return COMBOS.filter(({ id }) => this.meta.discoveries[id]).length;
  }

  private begin() {
    this.titleOpen = false;
    this.drawMenu();
  }

  private togglePause() {
    if (!this.titleOpen && !this.codexOpen) this.setPaused(!this.paused);
  }

  private setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    this.drawMenu();
  }

  private openCodex() {
    if (this.saveError) void this.persistDiscoveries();
    this.codexOpen = true;
    this.drawMenu();
  }

  private closeCodex() {
    if (!this.codexOpen) return;
    this.codexOpen = false;
    this.drawMenu();
  }

  private drawMenu() {
    this.menuUI?.destroy();
    this.menuUI = null;
    if (this.codexOpen) {
      this.menuUI = this.add.container();
      this.codexOverlay.show(this.meta, this.titleOpen ? undefined : this.run.ingredients, this.saveError);
      return;
    }
    this.codexOverlay.hide();
    if (!this.titleOpen && !this.paused) return;
    const items: Phaser.GameObjects.GameObject[] = [
      this.add.rectangle(0, 0, this.scale.width * 4, this.scale.height * 4, COLOR.outline, 0.75).setInteractive(),
    ];
    const label = this.titleOpen ? 'Crystal Lane' : '일시정지';
    const primary = this.titleOpen ? '런 시작' : '계속 (P)';
    items.push(this.panel(0, 0, 360, 200));
    items.push(this.add.text(0, -62, label, { ...FONT, fontSize: '28px' }).setOrigin(0.5));
    items.push(this.button(0, 0, primary, () => this.titleOpen ? this.begin() : this.setPaused(false)).setOrigin(0.5));
    items.push(this.button(0, 45, `조합 도감 ${this.discoveryCount()}/${COMBOS.length} (C)`, () => this.openCodex()).setOrigin(0.5));
    if (this.saveError) items.push(this.add.text(0, 79, '도감 저장을 완료하지 못했습니다.', { ...FONT, color: '#ff8a7a' }).setOrigin(0.5));
    this.menuUI = this.add.container(this.scale.width / 2, this.scale.height / 2, items).setScale(this.fitOverlay(360, 200)).setDepth(40);
    sharpenOverlayText(this.menuUI, this.menuUI.scaleX);
  }

  private fitOverlay(width: number, height: number) {
    return Math.min(this.nativeScale, this.scale.width / (width + 16), this.scale.height / (height + 16));
  }

  private async persistDiscoveries() {
    if (this.savingMeta) return;
    this.savingMeta = true;
    const batch = this.pendingDiscoveries.slice();
    const discoveries = this.runDiscoveries;
    const currentRun = this.run;
    try {
      const saved = await saveDiscoveries(batch);
      this.meta = saved.meta;
      for (const id of saved.awarded) {
        const awarded = batch.find((completion) => completion.id === id);
        if (awarded && currentRun.completions.includes(awarded)) discoveries.add(id);
      }
      this.pendingDiscoveries.splice(0, batch.length);
      this.saveError = false;
    } catch {
      this.saveError = true;
      if (this.scene.isActive()) this.report('도감 저장을 완료하지 못했습니다.');
      return;
    } finally {
      this.savingMeta = false;
      if (this.scene.isActive() && this.menuUI) this.drawMenu();
    }
    if (this.pendingDiscoveries.length) void this.persistDiscoveries();
  }

  private showCompletions() {
    if (this.run.completions.length > this.seenCompletions) {
      const added = this.run.completions.slice(this.seenCompletions);
      this.seenCompletions = this.run.completions.length;
      this.comboNotifications.push(...added);
      this.pendingDiscoveries.push(...added);
      void this.persistDiscoveries();
    }
    if (this.comboUI || this.menuUI || this.run.pending.length) return;
    const next = this.comboNotifications.shift();
    if (!next) return;
    const combo = COMBOS.find(({ id }) => id === next.id)!;
    const emblem = this.add.image(0, -12, `codex/${combo.id}`).setScale(2);
    const label = this.add.text(0, 67, `조합 완성 · ${combo.name}`, {
      ...FONT, fontSize: '20px', backgroundColor: '#1a1420', padding: { x: 10, y: 5 },
    }).setOrigin(0.5);
    const popup = this.add.container(this.scale.width / 2, this.scale.height / 2, [emblem, label]).setScale(this.nativeScale).setDepth(30);
    this.comboUI = popup;
    sharpenOverlayText(popup, this.nativeScale);
    this.tweens.add({ targets: emblem, scale: { from: 1, to: 2 }, duration: 200, ease: 'Back.Out' });
    this.tweens.add({ targets: popup, alpha: 0, delay: 950, duration: 300, onComplete: () => {
      popup.destroy();
      this.comboUI = null;
    } });
  }

  private panel(x: number, y: number, w: number, h: number) {
    return this.add.nineslice(x, y, 'ui/panel', undefined, w, h, 16, 16, 16, 16);
  }

  // 사격 1회: 투사체가 날아가 맞힌 자리에 이펙트 (D-015: 애니메이션은 코드 트윈). 근접 유닛은 이펙트만
  private shoot(s: Shot) {
    const x = s.x * TILE, y = s.y * TILE, tx = s.tx * TILE, ty = s.ty * TILE;
    this.recoil(s);
    // 맞을 대상을 쏜 시점에 잡아 둔다 — 투사체가 닿을 때 번쩍여야 한다 (피해는 쏜 틱에 이미 들어갔다)
    const hit = this.run.enemies.find((e) => e.x === s.tx && e.y === s.ty)?.id;
    const impact = () => {
      this.puff(tx, ty, IMPACT[s.from] ?? 'hit');
      const t = hit === undefined ? undefined : this.enemySprites.get(hit); // 닿기 전에 죽었으면 사망 연출이 대신한다
      if (t) t.flash = this.time.now + FLASH_MS;
    };
    const key = PROJECTILE[s.from];
    if (!key) return impact();
    const p = this.add.image(x, y, `projectiles/${key}`).setRotation(Math.atan2(ty - y, tx - x));
    this.fxLayer.add(p);
    this.tweens.add({ targets: p, x: tx, y: ty, duration: 120, onComplete: () => { p.destroy(); impact(); } });
  }

  // 공격 반동: 타워는 사격 방향 반대로 밀렸다 돌아오고(위치), 유닛은 눌렸다 펴진다(스케일).
  // 유닛에 위치 트윈을 걸면 draw가 다음 프레임에 제자리로 덮어쓴다. 타워는 생성 때 한 번만 놓이므로 위치가 남는다 —
  // 대신 복귀 좌표는 저장된 bx·by여야 한다 (현재 x를 읽으면 연사 중에 타워가 타일을 벗어나 걸어간다)
  private recoil(s: Shot) {
    const unit = this.unitSprites.get(s.from as UnitKind); // 타워 종류와 유닛 종류는 이름이 겹치지 않는다
    if (unit) return void this.tweens.add({ targets: unit, scaleX: { from: 1.1, to: 1 }, scaleY: { from: 0.88, to: 1 }, ease: 'Back.Out', duration: 180 });
    const t = this.run.towers.find((t) => t.x === s.x && t.y === s.y);
    const g = t && this.towerSprites.get(t.id);
    if (!g) return;
    const d = Math.hypot(s.tx - s.x, s.ty - s.y) || 1;
    this.tweens.add({ targets: g.body, x: { from: g.bx - ((s.tx - s.x) / d) * 3, to: g.bx }, y: { from: g.by - ((s.ty - s.y) / d) * 3, to: g.by }, ease: 'Elastic.Out', duration: 260 });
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
    const height = Math.max(64, 56 * this.nativeScale);
    const y = height / 2;
    const label = this.add.text(12, y - 18, `다음 ${n + 1}`, { ...FONT, fontSize: '14px' });
    const items: Phaser.GameObjects.GameObject[] = [label];
    let x = 12 + Math.max(56, label.width + 8);
    if (r.dice && DICE_WAVES.includes(n)) {
      const die = this.add.image(x, y, 'dice/face-6').setOrigin(0, 0.5).setScale(this.nativeScale);
      items.push(die);
      x += 48 * this.nativeScale + 8;
    }
    for (const [type, count] of counts) {
      items.push(this.add.image(x, y - 24, `enemies/${type}`).setOrigin(0, 0));
      const tag = type === 'boss' ? 'BOSS' : !seen.has(type) ? 'NEW' : '';
      if (tag) items.push(this.add.text(x, y - 30, tag, { ...FONT, fontSize: '12px', color: '#1a1420', backgroundColor: type === 'boss' ? '#ff5a5a' : '#ffd24a', padding: { x: 2, y: 0 } }));
      items.push(this.add.text(x + 46, y + 4, `×${count}`, FONT));
      x += 48 + 40;
    }
    this.waveCard = this.add.container(8, 68 + 18 * this.nativeScale, [this.panel(x / 2, y, x + 4, height), ...items]);
  }

  private button(x: number, y: number, label: string, fn: () => unknown) {
    const b = this.add.text(x, y, label, { ...BTN, resolution: 2 }).setInteractive({ useHandCursor: true });
    b.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); fn(); });
    return b;
  }

  private cellAt(p: Phaser.Input.Pointer) {
    const g = this.run.grid, x = Math.floor(p.worldX / TILE), y = Math.floor(p.worldY / TILE);
    return x >= 0 && y >= 0 && x < g.w && y < g.h ? y * g.w + x : -1;
  }

  private toggleBuild(k: TowerKind) {
    if (this.menuUI || this.run.pending.length) return;
    this.building = this.building === k ? null : k;
    this.summoning = null;
    this.selected = null;
  }

  private toggleSummon(k: UnitKind) {
    if (this.menuUI || this.run.pending.length) return;
    this.summoning = this.summoning === k ? null : k;
    this.building = null;
    this.selected = null;
  }

  private report(err: string | null) {
    this.msg.setText(err ?? '');
    if (err) this.time.delayedCall(1500, () => this.msg.setText(''));
    return err;
  }

  private onClick(cell: number) {
    if (cell < 0 || this.menuUI || this.run.pending.length) return; // 드래프트 중엔 맵 클릭 무시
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
    if (!this.titleOpen && !this.codexOpen && !this.paused) this.acc = Math.min(this.acc + (delta / 1000) * SPEEDS[this.speed], 0.25 * SPEEDS[this.speed]); // 일시정지: 클럭 0 (설치·타겟팅 같은 명령은 받는다)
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
        s = { body: new Phaser.GameObjects.Image(this, t.x * TILE, bottom, `towers/${t.kind}`).setOrigin(0.5, 1).setDepth(bottom), badge: new Phaser.GameObjects.Image(this, left, bottom, 'overlays/tier2').setOrigin(0, 1).setDepth(1e4).setVisible(false), tier: 1, bx: t.x * TILE, by: bottom };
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
    for (const [id, s] of this.towerSprites) if (!live.has(id)) { this.tweens.killTweensOf(s.body); /* 매각 직후에도 반동 트윈이 돌 수 있다 — Phaser는 destroy로 트윈을 걷지 않는다 */ s.body.destroy(); s.badge.destroy(); this.towerSprites.delete(id); }

    const alive = new Set<number>();
    for (const e of r.enemies) {
      alive.add(e.id);
      const x = e.x * TILE, y = e.y * TILE + FEET, sway = walk(r.tick * TICK, e.id) * (e.blockedBy < 0 ? 1 : 0.35), bob = Math.abs(sway) * BOB, top = y - bob - 48 - 4;
      let s = this.enemySprites.get(e.id);
      if (!s) {
        const px = () => new Phaser.GameObjects.Image(this, 0, 0, 'px').setOrigin(0, 0).setDepth(1e4); // HP 바는 항상 위
        s = { e, body: new Phaser.GameObjects.Image(this, 0, 0, `enemies/${e.type}`).setOrigin(0.5, 1), bg: px().setTint(COLOR.outline), bar: px().setTint(COLOR.ok), flash: 0 };
        s.bg.setDisplaySize(32, 3);
        this.world.add([s.body, s.bg, s.bar]);
        this.enemySprites.set(e.id, s);
      }
      s.body.setPosition(x, y - bob).setDepth(y).setRotation(sway * 0.05); // 깊이는 bob 안 먹인 발 y 기준
      // 틴트는 매 프레임 여기서만 정한다 — 플래시 > 감속 > 평상 (딴 데서 걸면 다음 프레임에 지워진다)
      if (this.time.now < s.flash) {
        s.body.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      } else {
        s.body.setTintMode(Phaser.TintModes.MULTIPLY);
        if (e.slowLeft > 0) s.body.setTint(COLOR.crystal); else s.body.clearTint();
      }
      s.bg.setPosition(x - 16, top);
      s.bar.setPosition(x - 16, top).setDisplaySize(Math.max(0.01, 32 * Math.max(0, e.hp / e.maxHp)), 3);
    }
    for (const [id, s] of this.enemySprites) if (!alive.has(id)) {
      if (s.e.hp <= 0 && !this.stress) { // 리크는 이펙트 없음
        this.puff(s.body.x, s.body.y - 24, 'death');
        s.body.setTintMode(Phaser.TintModes.MULTIPLY).clearTint();
        this.tweens.add({ targets: s.body, alpha: 0, scaleY: 0.6, rotation: s.body.rotation + 0.5, duration: 180, onComplete: () => s.body.destroy() });
      } else s.body.destroy();
      s.bg.destroy(); s.bar.destroy(); this.enemySprites.delete(id);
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
      const sway = walk(r.tick * TICK, UNIT_KINDS.indexOf(u.kind)), bob = Math.abs(sway) * BOB;
      const x = u.x * TILE, y = u.y * TILE + FEET, top = y - bob - 64 - 4;
      img.setPosition(x, y - bob).setDepth(y).setRotation(sway * 0.05);
      ov.fillStyle(COLOR.outline).fillRect(x - 16, top, 32, 3).fillStyle(COLOR.crystal).fillRect(x - 16, top, 32 * Math.max(0, u.hp / UNITS[u.kind].hp), 3);
    }
    for (const [k, b] of this.unitBtns) {
      const u = r.units.find((u) => u.kind === k);
      const cost = summonCost(r, k);
      const caption = u?.alive ? '출전' : `${u ? '↻' : ''}${cost}`;
      b.update(caption, u?.alive ? caption : `${u ? '부활' : '소환'} ${cost}`,
        this.summoning === k ? 'selected' : u?.alive ? 'fielded' : r.gold >= cost ? 'ready' : 'unaffordable');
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
    this.buildBtns.forEach((button, index) => {
      const kind = TOWER_KINDS[index];
      const { cost, size } = TOWERS[kind];
      button.update(`${cost}`, `${cost} · ${size.join('×')}`,
        this.building === kind ? 'selected' : r.gold >= cost ? 'ready' : 'unaffordable');
    });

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
    this.bomb.setVisible(r.bombs > 0);
    this.bombCount.setText(`${r.bombs} (B)`);
    if (r.lives < this.lastLives) this.hurt(this.lastLives - r.lives);
    this.lastLives = r.lives;

    this.drawDraft();
    this.showCompletions();
    (this.results.getByName('results-codex') as Phaser.GameObjects.Text).setText(`도감 ${this.discoveryCount()}/${COMBOS.length}`);

    const over = (r.phase === 'won' || r.phase === 'lost') && !r.pending.length;
    this.results.setVisible(over);
    if (over) {
      const text = (name: string, value: string) => (this.results.getByName(name) as Phaser.GameObjects.Text).setText(value);
      text('title', r.phase === 'won' ? `30웨이브 클리어! ♥ ${r.lives}` : `패배 — 웨이브 ${r.wave}`);
      const selected = STAT_KEYS.filter((key) => r.ingredients[key] || r.mods[key]);
      text('results-cards', selected.length
        ? selected.map((key) => `${effectText({ key, value: r.mods[key] }).replace('(원거리)', '')} · ${r.ingredients[key] ?? 0}★`).join('\n')
        : r.picks ? `카드 ${r.picks}장 · 누적 능력치 없음` : '선택한 카드 없음');
      text('results-combos', r.completions.length
        ? r.completions.map(({ id, wave }) => `${COMBOS.find((combo) => combo.id === id)!.name} · W${wave}${this.runDiscoveries.has(id) ? ' · 신규' : ''}`).join('\n')
        : '완성한 조합 없음');
      text('results-reward', this.saveError ? '도감 저장 실패 · 도감을 열어 재시도' : this.savingMeta || this.pendingDiscoveries.length
        ? '발견 보상 저장 중…' : this.runDiscoveries.size ? `신규 발견 ${this.runDiscoveries.size}개 · 획득 소환석 +${this.runDiscoveries.size * 100}` : '신규 발견 없음 · 획득 소환석 +0');
    }
  }
}
