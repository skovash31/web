# Monkey Tag

`index.html` shows a Play button that starts `games/monkey-tag.js`. No build step, so it works on GitHub Pages as is.

## Run it locally

`node serve.mjs`, then open http://localhost:8123. Double-clicking `index.html` does not work: browsers block JS modules on `file://`.

## The game file

The game is `games/monkey-tag.js`. To start a different file, change `GAME` at the top of `engine/loader.js`. The file exports a game object. A 2D example:

```js
export default {
  width: 800, height: 600, background: '#222',
  images: { hero: 'games/hero.png' },   // paths are relative to index.html
  init(g) { g.state.x = 100; },
  update(g, dt) { if (g.key('ArrowRight')) g.state.x += 200 * dt; },
  draw(g) { g.image('hero', g.state.x, 300); },
};
```

## What `g` gives you

- State: `state`, `time`, `width`, `height`, `restart()`
- Input: `key(...codes)`, `keyPressed(...codes)`, `pointer` (`x`, `y`, `down`, `pressed`; mouse and touch)
- Drawing: `rect`, `circle`, `text`, `image`, and `ctx` for the raw canvas
- Collision: `hitBox(a, b)`, `hitCircle(a, b)`
- Sound: `play(name)` for files in `sounds`, `beep(frequency, seconds)`
- Helpers: `random`, `clamp`, `save(key, value)`, `load(key, fallback)`

## WebXR games

Set `xr: 'vr'` (or `'ar'`) and the game runs on Three.js instead, with an Enter VR button. `games/monkey-tag.js` does this.

```js
export default {
  xr: 'vr', background: '#1b2236',
  models: { robot: 'games/robot.glb' },   // optional
  init(g) {
    const box = g.grabbable(g.box(0.2, 0.2, 0.2, 'tomato'));
    box.position.set(0, 1.2, -0.5);       // metres; -z is forward
    g.scene.add(box);
  },
  update(g, dt) {},
  onGrab(g, object, hand) {},
  onRelease(g, object, hand) {},          // object.userData.velocity is the throw speed
};
```

- World: `THREE`, `scene`, `camera`, `renderer`, `player` (move this to teleport), `inXR`
- Objects: `box`, `ball`, `sign(text)` with `setText`, `model(name)`, `remove(object)`
- Hands: `hands`, each with `side`, `trigger`, `triggerPressed`, `stick`, `held`, `pointer`, `grip`, `pulse(strength, ms)`
- Grabbing: `grabbable(object)`, `isHeld(object)`; pointing: `raycast(hand, objects)`
- Also `state`, `time`, `restart`, `key`, `keyPressed`, `play`, `beep`, `random`, `clamp`, `save`, `load`, as in 2D

Controls: trigger or grip grabs, left stick walks, right stick turns (`walk: false` turns both off; add `turn: true` to keep turning). `showHands: false` hides the controllers. Without a headset, `view: [x, y, z]` sets where the camera starts. Then drag to look, drag an object to pick it up and throw it, WASD to walk.

## Gorilla movement

`engine/gorilla.js` replaces stick walking with pushing off things by hand. `games/monkey-tag.js` uses it: set `walk: false, turn: true, showHands: false`, then call `createGorilla(g, { solids, model })` in `init` and its `update(dt)` in `update`. `solids` are unmoving `g.box` and `g.ball` meshes. `model` is the player's body, `games/models/Monkey.glb`; `engine/monkey.js` poses it and needs its bone names. Speeds and jump strength are at the top of the file.

- Headset: push against the ground, trees or walls and let go to launch. Press both hands on a trunk to climb. Right stick turns.
- No headset: WASD runs, running into something climbs it, Space jumps, drag to look.

The hand logic is ported from [GorillaLocomotion](https://github.com/Another-Axiom/GorillaLocomotion) (MIT licence, notice in the file).

Plain Three.js files work too: `import * as THREE from 'three'` and `'three/addons/...'` are set up in `index.html`. Three.js loads from the jsDelivr CDN, so XR games need internet.

WebXR needs https or localhost. On a standalone headset, open the GitHub Pages link.

## Put it on GitHub Pages

Push this folder to a repo, then Settings → Pages → Deploy from a branch → `main`, `/ (root)`.
