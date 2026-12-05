import Phaser from 'phaser';
import PlayScene from './scenes/PlayScene.ts';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 960,  // 32px 타일 30×17 (가로)
  height: 544,
  backgroundColor: '#3f3a34',
  pixelArt: true, // nearest 필터 + roundPixels (art-direction-brief Technical contract)
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [PlayScene],
});

Object.assign(window, { game });
