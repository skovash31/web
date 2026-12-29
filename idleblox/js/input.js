// Keyboard, mouse and touch input, reduced to movement, look and actions.
import { BTN } from '../shared/constants.js';
import { settings } from './storage.js';

export const isTouch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(any-pointer: fine)').matches);
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.active = false;                 // true while the player controls the game
    this.keys = new Set();
    this.look = { x: 0, y: 0 }; this.zoom = 0;
    this.stick = { x: 0, y: 0 };
    this.pointer = { x: 0, y: 0 };       // normalised device coordinates
    this.fly = false; this.jumpLatch = false; this.touchJump = false; this.touchDown = false;
    this.onKey = () => {}; this.onAction = () => {}; this.onUnlock = () => {}; this.dragBuild = () => false;
    this.held = -1; this.studio = false; this.nudge = 0;

    addEventListener('keydown', (e) => {
      if (typing()) return;
      if (e.code === 'Tab' && this.active) e.preventDefault();
      if (!this.active) { if (!e.repeat) this.onKey(e); return; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'Slash', 'Quote'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space') this.jumpLatch = true;
      if (!e.ctrlKey && !e.metaKey) this.keys.add(e.code);
      if (!e.repeat) this.onKey(e);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());

    // Dragging on the menu background turns the avatar.
    this.menuDrag = 0;
    canvas.addEventListener('pointermove', (e) => { if (!this.active && e.buttons) this.menuDrag += e.movementX * 0.012; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.active || isTouch) return;
      document.activeElement?.blur?.();
      e.preventDefault();
      this.#point(e);
      if (this.studio) { if (e.button === 2) { this.drag = { b: 2, moved: 0 }; canvas.style.cursor = 'grabbing'; } else { this.held = e.button; this.onAction(e.button, 'down'); } return; }
      if (this.locked) { this.held = e.button; this.onAction(e.button, 'down'); return; }
      this.drag = { b: e.button, moved: 0 };
      if (e.button === 0) this.lock();
    });
    addEventListener('mousemove', (e) => {
      if (!this.active || isTouch) return;
      this.#point(e);
      if (this.locked || this.drag) {
        // Some browsers report a single huge jump when the pointer locks.
        if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
        this.look.x += e.movementX * 0.0024; this.look.y += e.movementY * 0.0024;
        if (this.drag && (this.drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY)) > 40) this.dragged = true;
      }
    });
    addEventListener('mouseup', (e) => {
      this.held = -1;
      const d = this.drag;
      this.drag = null;
      if (this.studio) { canvas.style.cursor = ''; if (this.active && e.button === 0) this.onAction(0, 'up'); return; }
      // Without pointer lock a plain click still builds at the cursor.
      if (this.active && d && d.moved < 6 && this.noLock && e.target === canvas) this.onAction(e.button, 'down');
    });
    canvas.addEventListener('wheel', (e) => { if (this.active) { e.preventDefault(); if (this.studio) this.nudge = -Math.sign(e.deltaY) * 9; else this.zoom += Math.sign(e.deltaY); } }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      // The lock can be granted after a dialog has already opened.
      if (this.locked && !this.active) return this.unlock();
      if (this.locked) this.noLock = this.dragged = false;
      else { this.held = -1; if (!this.expected && this.active) this.onUnlock(); }
      this.expected = false;
    });
    document.addEventListener('pointerlockerror', () => { this.noLock = true; });
    this.#touch(canvas);
  }

  /** True while the player still has to click before the mouse turns the camera. */
  get needsClick() { return this.active && !this.studio && !isTouch && !this.locked && !this.dragged; }
  #point(e) { this.pointer.x = (e.clientX / innerWidth) * 2 - 1; this.pointer.y = -(e.clientY / innerHeight) * 2 + 1; }
  lock() {
    if (isTouch || this.locked || this.studio) return;
    try { this.canvas.requestPointerLock()?.catch?.(() => { this.noLock = true; }); } catch { this.noLock = true; }
  }
  unlock() { if (this.locked) { this.expected = true; document.exitPointerLock(); } }
  release() { this.keys.clear(); this.jumpLatch = this.touchJump = this.touchDown = false; this.stick.x = this.stick.y = 0; this.held = -1; this.drag = null; }
  setActive(v) { this.active = v; if (!v) { this.release(); this.unlock(); } }

  sample() {
    const k = (...c) => (c.some((x) => this.keys.has(x)) ? 1 : 0);
    let mx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.stick.x, mz = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - this.stick.y;
    if (this.nudge) { mz = Math.sign(this.nudge); this.nudge -= mz; }
    const l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    let b = 0;
    if (k('Space', ...(this.studio ? ['KeyE'] : [])) || this.jumpLatch || this.touchJump) b |= BTN.JUMP;
    if (k('ShiftLeft', 'ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.93) b |= BTN.SPRINT;
    if (k('KeyC', ...(this.studio ? ['KeyQ'] : ['ControlLeft'])) || this.touchDown) b |= BTN.DOWN;
    if (this.fly) b |= BTN.FLY;
    this.jumpLatch = false;
    return { mx: Math.round(mx * 1000) / 1000, mz: Math.round(mz * 1000) / 1000, b };
  }
  takeLook() {
    const s = settings.sens, r = { x: this.look.x * s, y: this.look.y * s * (settings.invert ? -1 : 1), z: this.zoom };
    this.look.x = this.look.y = this.zoom = 0;
    return r;
  }

  #touch(canvas) {
    const touches = new Map();
    let pinch = 0;
    canvas.addEventListener('touchstart', (e) => {
      if (!this.active) return;
      e.preventDefault();
      document.activeElement?.blur?.();
      for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY, moved: 0, at: performance.now() });
      pinch = 0;
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      if (!this.active) return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        const p = touches.get(t.identifier);
        if (!p) continue;
        const dx = t.clientX - p.x, dy = t.clientY - p.y;
        if (touches.size === 1) { this.look.x += dx * 0.006; this.look.y += dy * 0.005; }
        p.moved += Math.abs(dx) + Math.abs(dy); p.x = t.clientX; p.y = t.clientY;
      }
      if (touches.size === 2) { const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) this.zoom += (pinch - d) * 0.03; pinch = d; }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        const p = touches.get(t.identifier);
        touches.delete(t.identifier);
        if (e.type === 'touchend' && p && p.moved < 12 && performance.now() - p.at < 350 && this.active) {
          this.pointer.x = (p.x / innerWidth) * 2 - 1; this.pointer.y = -(p.y / innerHeight) * 2 + 1;
          this.onAction(0, 'tap');
        }
      }
    };
    canvas.addEventListener('touchend', end);
    canvas.addEventListener('touchcancel', end);
  }
}
