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

// Phaser 4 has no game-wide `resolution` option. Keep logical coordinates fixed,
// but render into an integer-size backing buffer so FIT never enlarges text pixels.
export function resizeTextBuffer(scene: Phaser.Scene) {
  const scale = scene.scale;
  const factor = Math.max(1, Math.ceil(scale.displaySize.width / scale.width * devicePixelRatio));
  const width = scale.width * factor, height = scale.height * factor;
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
