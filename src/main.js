// Entry point: initializes Rapier3D WASM physics and launches the Game.

import RAPIER from '@dimforge/rapier3d-compat';
import { Game } from './game.js';

async function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  try {
    await RAPIER.init();
    const game = new Game(canvas, RAPIER);
    window.__APEX_GAME__ = game; // Helpful for inspection/cleanup
  } catch (err) {
    console.error('Failed to initialize Apex Horizon:', err);
    document.body.innerHTML = `<div style="color:#fff;padding:40px;font-family:sans-serif">
      <h2>Failed to load game</h2><p>${String(err)}</p></div>`;
  }
}

bootstrap();
