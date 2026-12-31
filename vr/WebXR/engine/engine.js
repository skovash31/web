// The engine: runs a plain JavaScript game from static files. It owns the renderer, the frame loop,
// WebXR sessions, input and sound. A game is an object:
//   { async load(engine), start(mode), update(dt, input), stop() }
// started with `new Engine(canvas).run(game)`.
import * as T from 'three';
import { Input } from './Input.js';
import { Sound } from './Sound.js';

export class Engine {
  constructor(canvas) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local-floor');
    this.renderer.xr.setFoveation(1);
    this.renderer.localClippingEnabled = true;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(75, 1, 0.03, 200);
    this.rig = new T.Group();            // moves the player; tracked poses are children of it
    this.rig.add(this.camera);
    this.scene.add(this.rig);
    this.sound = new Sound();
    this.input = new Input(this, canvas);
    this.mode = 'menu';                  // menu | vr | screen
    addEventListener('resize', () => this._resize());
    this._resize();
  }

  async run(game) {
    this.game = game;
    await game.load(this);
    let last = performance.now();
    this.renderer.setAnimationLoop((time, frame) => {
      const dt = Math.min(Math.max((time - last) / 1000, 0.001), 0.1); last = time;
      this.input.poll(frame);
      game.update(dt, this.input);
      this.renderer.render(this.scene, this.camera);
    });
  }

  static async vrSupported() {
    try { return !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch { return false; }
  }

  async startVR() {
    this.sound.unlock();
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
    session.addEventListener('end', () => { this.mode = 'menu'; this._resize(); this.game.stop(); });
    await this.renderer.xr.setSession(session);
    this.mode = 'vr';
    this.input.reset();
    this.game.start('vr');
  }

  startScreen() {
    this.sound.unlock();
    this.mode = 'screen';
    this.input.reset();
    this.game.start('screen');
  }
  stopScreen() { if (this.mode === 'screen') { this.mode = 'menu'; this.game.stop(); } }

  _resize() {
    if (this.renderer.xr.isPresenting) return;
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
  }
}
