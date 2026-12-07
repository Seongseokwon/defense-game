import Phaser from 'phaser';
import { COMBOS, comboProgress, comboVisibility, type ComboId, type Ingredients } from '../sim/combinations.ts';
import { STATS } from '../sim/cards.ts';
import type { Meta } from '../save/meta.ts';

const FONT = { fontFamily: 'monospace', fontSize: '15px', color: '#fff8e0' };
const GROUP = {
  tower: { name: '타워', color: 0xffd24a },
  unit: { name: '유닛', color: 0xcdd4dc },
  mixed: { name: '혼합', color: 0x4ad8d0 },
};

export function codexContents(
  scene: Phaser.Scene, meta: Meta, ingredients: Ingredients | undefined, selected: ComboId | null,
  select: (id: ComboId) => void,
): Phaser.GameObjects.GameObject[] {
  const entries = COMBOS.map((combo) => {
    const found = meta.discoveries[combo.id];
    return { combo, found, visibility: comboVisibility(combo, ingredients ?? {}, !!found) };
  });
  const count = entries.filter(({ found }) => found).length;
  const items: Phaser.GameObjects.GameObject[] = [
    scene.add.rectangle(0, 0, 592, 330, 0x26222d).setStrokeStyle(2, 0x635c52),
    scene.add.text(-282, -152, `조합 도감  ${count}/${COMBOS.length}`, { ...FONT, fontSize: '22px' }),
  ];
  entries.forEach(({ combo, visibility }, index) => {
    const x = -236 + (index % 4) * 86;
    const y = -66 + Math.floor(index / 4) * 87;
    const group = GROUP[combo.group];
    const border = visibility === 'locked' ? 0x635c52 : group.color;
    const cell = scene.add.rectangle(x, y, 80, 82, 0x59515d)
      .setStrokeStyle(selected === combo.id ? 3 : 1, border).setName(`codex-${combo.id}-${visibility}`)
      .setInteractive({ useHandCursor: true });
    cell.on('pointerdown', (_p: unknown, _x: unknown, _y: unknown, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
      select(combo.id);
    });
    items.push(cell);
    const emblem = scene.add.image(x, y - 8, `codex/${combo.id}`);
    if (visibility === 'locked') emblem.setTint(0x1a1420).setTintMode(Phaser.TintModes.FILL);
    if (visibility === 'hint') emblem.setTint(0x888888);
    items.push(emblem);
    if (visibility === 'locked') items.push(scene.add.image(x + 21, y + 1, 'ui/lock'));
    const progress = comboProgress(combo, ingredients ?? {});
    const label = visibility === 'discovered' && ingredients
      ? `${progress.matched}/${progress.total}★`
      : visibility === 'discovered' ? combo.name : visibility === 'hint' ? `힌트 · ${group.name}` : `??? · ${group.name}`;
    items.push(scene.add.text(x, y + 31, label, { ...FONT, fontSize: '12px' }).setOrigin(0.5));
  });
  const entry = entries.find(({ combo }) => combo.id === selected);
  const combo = entry?.combo;
  let detail = '엠블럼을 선택하세요.';
  if (entry && combo) {
    const group = GROUP[combo.group].name;
    if (entry.found) {
      const recipe = combo.recipe.map(([key, amount]) => `${STATS[key].name} ${amount}★`).join('\n');
      const date = new Date(entry.found.date).toLocaleDateString('ko-KR');
      detail = `${combo.name} · ${group}\n\n${recipe}\n\n효과 설계 · ${combo.ability}\n\n첫 발견 ${date}\n웨이브 ${entry.found.wave}`;
    } else if (entry.visibility === 'hint') {
      detail = `??? · ${group}\n\n${combo.family} 계열 조합이 가까워졌습니다.`;
    } else {
      detail = `??? · ${group}\n\n${combo.family} 계열\n미발견`;
    }
  }
  items.push(scene.add.rectangle(174, 22, 218, 257, 0x34303b).setStrokeStyle(1, 0x635c52));
  items.push(scene.add.text(76, -91, detail, { ...FONT, lineSpacing: 4, wordWrap: { width: 194 } }));
  return items;
}
