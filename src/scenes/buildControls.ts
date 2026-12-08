import Phaser from 'phaser';

const HEIGHT = 52;
const COMPACT_WIDTH = 48;
const MIN_WIDTH = 44;
const FULL_WIDTH = 112;
const GAP = 4;
const MARGIN = 6;
const TEXT = { fontFamily: 'monospace', fontSize: '13px', color: '#fff8e0', resolution: 2 };
const STATES = {
  ready: 0x8e867a,
  selected: 0xffd24a,
  fielded: 0x7ee07e,
  unaffordable: 0x635c52,
};

export function createBuildControl(scene: Phaser.Scene, kind: string, name: string, unit: boolean, choose: () => void) {
  const frame = scene.add.rectangle(0, 0, COMPACT_WIDTH, HEIGHT, unit ? 0x302c38 : 0x3f3a34);
  frame.setInteractive({ useHandCursor: true }).on('pointerdown', (
    _pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData,
  ) => {
    event.stopPropagation();
    choose();
  });
  const icon = scene.add.image(0, 0, `${unit ? 'units' : 'towers'}/${kind}`).setDisplaySize(32, 32);
  const label = scene.add.text(0, 0, name, TEXT);
  const detail = scene.add.text(0, 0, '', TEXT);
  const root = scene.add.container(0, 0, [frame, icon, label, detail]).setName(`build-${kind}`);
  let wide = false;
  let state: keyof typeof STATES | undefined;
  return {
    root,
    layout(x: number, y: number, width: number) {
      wide = width === FULL_WIDTH;
      root.setPosition(x + width / 2, y - HEIGHT / 2);
      frame.setSize(width, HEIGHT);
      icon.setPosition(wide ? -width / 2 + 19 : 0, wide ? 0 : -8);
      label.setPosition(-width / 2 + 36, -16).setVisible(wide);
      detail.setPosition(wide ? -width / 2 + 36 : 0, wide ? 6 : 15).setOrigin(wide ? 0 : 0.5, 0.5);
    },
    update(compact: string, full: string, next: keyof typeof STATES) {
      detail.setText(wide ? full : compact);
      if (state === next) return;
      state = next;
      frame.setStrokeStyle(2, STATES[next]);
      icon.setAlpha(next === 'unaffordable' ? 0.55 : 1);
      detail.setColor(next === 'fielded' ? '#7ee07e' : next === 'unaffordable' ? '#cdd4dc' : '#ffd24a');
    },
  };
}

export type BuildControl = ReturnType<typeof createBuildControl>;

export function layoutBuildControls(
  toolbar: Phaser.GameObjects.Container, towers: BuildControl[], units: BuildControl[],
  width: number, height: number, nativeScale: number,
) {
  // Leave room for the existing START button and its cooldown ring.
  const available = width / nativeScale - 2 * MARGIN - Math.max(32, 82 / nativeScale);
  const count = towers.length + units.length;
  const full = count * (FULL_WIDTH + GAP) - GAP <= available;
  const tight = !full && count * (COMPACT_WIDTH + GAP) - GAP > available;
  const buttonWidth = full ? FULL_WIDTH : tight ? MIN_WIDTH : COMPACT_WIDTH;
  const gap = tight ? Math.max(2, Math.min(GAP, Math.floor((available - count * MIN_WIDTH) / (count - 1)))) : GAP;
  const columns = Math.max(1, Math.floor((available + gap) / (buttonWidth + gap)));
  toolbar.setPosition(MARGIN * nativeScale, height - MARGIN * nativeScale).setScale(nativeScale);
  const unitOffset = count <= columns ? towers.length : Math.ceil(towers.length / columns) * columns;
  const position = (button: BuildControl, index: number) => {
    button.layout((index % columns) * (buttonWidth + gap), -Math.floor(index / columns) * (HEIGHT + GAP), buttonWidth);
  };
  towers.forEach(position);
  units.forEach((button, index) => position(button, unitOffset + index));
}
