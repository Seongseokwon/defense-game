import Phaser from 'phaser';

// Counter-scaled overlays need enough source pixels before FIT magnifies the canvas.
// Only text textures use linear sampling; PNG sprites keep their native filters/scales.
export function sharpenOverlayText(container: Phaser.GameObjects.Container, nativeScale: number) {
  const resolution = Math.max(2, Math.ceil(2 / nativeScale));
  for (const child of container.list) {
    if (child instanceof Phaser.GameObjects.Container) sharpenOverlayText(child, nativeScale);
    if (child instanceof Phaser.GameObjects.Text) {
      if (child.style.resolution !== resolution) child.setResolution(resolution);
      child.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
  }
}

// Phaser 4 has no game-wide `resolution` option. Double the backing buffer only
// when FIT enlarges the board in CSS pixels. High-DPI phones keep the base buffer.
export function resizeTextBuffer(scene: Phaser.Scene) {
  const scale = scene.scale;
  const factor = scale.displaySize.width > scale.width ? 2 : 1;
  const width = scale.width * factor;
  const height = scale.height * factor;
  scale.baseSize.setSize(width, height);
  if (scene.game.canvas.width !== width || scene.game.canvas.height !== height) {
    scene.game.canvas.width = width;
    scene.game.canvas.height = height;
    scene.game.renderer.resize(width, height);
  }
  scale.updateBounds();
  scale.displayScale.set(width / scale.canvasBounds.width, height / scale.canvasBounds.height);
  scene.cameras.main.setSize(width, height).setZoom(factor)
    .setScroll((scale.width - width) / 2, (scale.height - height) / 2);
}
