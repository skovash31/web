// Starts the game when Play is pressed.
// The game file default-exports a game object, which runs on the 2D engine, or WebXR if it sets `xr`.
const GAME = 'games/monkey-tag.js';
const launcher = document.getElementById('launcher');

function showError(err) {
  let box = document.getElementById('error');
  if (!box) {
    box = document.createElement('pre');
    box.id = 'error';
    document.body.append(box);
  }
  box.textContent = String(err?.stack?.includes(err.message) ? err.stack : err?.message ?? err);
}
addEventListener('error', e => showError(e.error ?? e.message));
addEventListener('unhandledrejection', e => showError(e.reason));

document.getElementById('play').onclick = async () => {
  launcher.remove();
  const { default: game } = await import(new URL(GAME, document.baseURI).href);
  // Loaded on demand, so a 2D game never downloads Three.js.
  if (game.xr) await (await import('./xr.js')).runXR(game);
  else await (await import('./engine.js')).run(game);
};
