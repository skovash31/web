// Tracked poses straight from the XRFrame (no added latency), sticks, triggers, and mouse + keyboard.
import * as T from 'three';

const pose = (x, y, z) => ({ position: new T.Vector3(x, y, z), quaternion: new T.Quaternion(), tracked: false });

export class Input {
  constructor(engine, canvas) {
    this.engine = engine; this.canvas = canvas;
    this.keys = new Set(); this.look = { x: 0, y: 0 }; this.clicked = false;
    this.reset();
    addEventListener('keydown', e => { if (engine.mode === 'screen' && !e.ctrlKey && !e.metaKey) { this.keys.add(e.code); if (e.code === 'Space') e.preventDefault(); } });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    // look around: pointer lock where it works, plain dragging where it does not (touch, embedded pages)
    let drag = null;
    canvas.addEventListener('pointerdown', e => {
      if (engine.mode !== 'screen') return;
      if (document.pointerLockElement === canvas) { this.clicked = true; return; }
      drag = { x: e.clientX, y: e.clientY, moved: 0 };
      if (e.pointerType === 'mouse') try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* dragging still works */ }
    });
    addEventListener('pointermove', e => {
      if (document.pointerLockElement === canvas) { this.look.x += e.movementX; this.look.y += e.movementY; }
      else if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; this.look.x += dx * 1.5; this.look.y += dy * 1.5; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; }
    });
    addEventListener('pointerup', () => { if (drag && drag.moved < 6) this.clicked = true; drag = null; });
  }

  reset() {
    this.ready = false; // true once the headset reported a first pose
    this.head = pose(0, 1.6, 0);
    this.hands = { left: pose(-.2, 1.2, -.3), right: pose(.2, 1.2, -.3) };
    for (const h of Object.values(this.hands)) Object.assign(h, { stick: { x: 0, y: 0 }, curl: { index: 0, middle: 0, thumb: 0 }, source: null });
    this.keys.clear(); this.look.x = this.look.y = 0; this.clicked = false;
  }

  poll(frame) {
    const xr = this.engine.renderer.xr;
    if (!frame || !xr.isPresenting) return;
    const space = xr.getReferenceSpace(), view = frame.getViewerPose(space);
    if (view) { this._set(this.head, view.transform); this.ready = true; }
    for (const h of Object.values(this.hands)) { h.tracked = false; h.source = null; h.stick.x = h.stick.y = 0; }
    for (const src of frame.session.inputSources) {
      const h = this.hands[src.handedness]; if (!h) continue;
      const grip = src.gripSpace && frame.getPose(src.gripSpace, space);
      if (grip) { this._set(h, grip.transform); h.tracked = true; } // while tracking is lost the last pose stays
      h.source = src;
      const gp = src.gamepad;
      if (src.hand) this._curlFromJoints(frame, space, src.hand, h);
      else if (gp) {
        const b = i => gp.buttons[i];
        h.curl.index = b(0)?.value ?? 0;
        h.curl.middle = b(1)?.value ?? 0;
        // thumb rests on the stick, face buttons or thumbrest
        h.curl.thumb = [3, 4, 5, 6].some(i => b(i)?.touched || b(i)?.pressed) ? 1 : 0;
        h.stick.x = gp.axes[2] ?? 0; h.stick.y = gp.axes[3] ?? 0;
      }
    }
  }

  pulse(side, strength, ms) { try { this.hands[side].source?.gamepad?.hapticActuators?.[0]?.pulse(strength, ms); } catch { /* no haptics */ } }

  _set(p, t) { p.position.set(t.position.x, t.position.y, t.position.z); p.quaternion.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w); }

  _curlFromJoints(frame, space, hand, h) {
    const at = n => { const j = hand.get(n), p = j && frame.getJointPose(j, space); return p && new T.Vector3(p.transform.position.x, p.transform.position.y, p.transform.position.z); };
    const bend = (a, b, c, full) => { const [p, q, r] = [at(a), at(b), at(c)]; return p && q && r ? T.MathUtils.clamp(q.clone().sub(p).angleTo(r.sub(q)) / full, 0, 1) : 0; };
    for (const f of ['index', 'middle']) h.curl[f] = bend(`${f}-finger-metacarpal`, `${f}-finger-phalanx-proximal`, `${f}-finger-tip`, 2);
    h.curl.thumb = bend('thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-tip', 1);
  }
}
