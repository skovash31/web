// The computer in the hut: a screen and real keys you press with your fingertips (or click on a flat screen).
import * as T from 'three';
import { COMPUTER } from './MapData.js';
import { KEY_ROWS, PAGES } from './ComputerOS.js';
import { textPanel } from './MapView.js';

const PITCH = .083, KEY = .074, HEIGHT = .035, FONT = 'ui-monospace, Consolas, "Roboto Mono", monospace';
const TONES = { title: '#ffd27a', text: '#d8f3d0', dim: '#7fa98a', input: '#ffffff', warn: '#ff9d7a' };

export class Computer {
  constructor(os, onPress) {
    this.os = os; this.onPress = onPress; this.held = {}; this.shown = '';
    this.group = new T.Group(); this.group.position.copy(COMPUTER.position); this.group.rotation.y = COMPUTER.yaw;
    this.screen = textPanel(1.16, .74, 700, g => g.clearRect(0, 0, 1, 1)); this.screen.position.set(0, .94, -.165); this.group.add(this.screen);
    this.board = new T.Group(); this.board.position.set(0, .27, .06); this.board.rotation.x = .55; this.board.translateY(.05); this.group.add(this.board);
    this._buildKeys(); this.group.updateMatrixWorld(true);
    this.inverse = this.board.matrixWorld.clone().invert(); this.ray = new T.Raycaster(); this.ray.far = 3;
  }

  _buildKeys() {
    // letters are rows 0-3, pages above them, options below
    const keys = this.keys = [], z = r => (r - 1.5) * PITCH, add = (id, label, x, row, w = KEY, tint = '#e9e2d0') => keys.push({ id, label, x, z: z(row), w, d: KEY, tint, down: 0 });
    KEY_ROWS.forEach((row, r) => [...row].forEach((k, i) => add(k, k, (i - 4.5) * PITCH, r)));
    add('DEL', 'DEL', 4.5 * PITCH, 2, KEY, '#e08a6a'); add('ENTER', 'ENTER', 3.5 * PITCH, 3, KEY + PITCH * 2, '#8fc985');
    PAGES.forEach((p, i) => add(p, p, (i - 2.5) * .212, -1, .2, '#f2bf63'));
    [1, 2, 3].forEach(n => add('OPT' + n, 'OPTION ' + n, (n - 2) * .424, 4, .412, '#86b8dc'));
    // one mesh, one texture, for all keys
    const W = 1400, H = 540, s = 1000, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const P = [], U = [], C = [], face = (k, pts, uv, shade) => { for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...pts[i]); U.push(...uv[i]); C.push(shade, shade, shade); } };
    for (const k of keys) {
      const cx = k.x * s + W / 2, cy = k.z * s + H / 2, w = k.w * s, h = k.d * s;
      g.fillStyle = k.tint; g.fillRect(cx - w / 2 - 3, cy - h / 2 - 3, w + 6, h + 6); g.fillStyle = '#2b2733';
      g.font = `700 ${k.label.length === 1 ? 50 : 34}px ${FONT}`; g.fillText(k.label, cx, cy + 3, w - 12);
      const x0 = k.x - k.w / 2, x1 = k.x + k.w / 2, z0 = k.z - k.d / 2, z1 = k.z + k.d / 2, u = x => (x * s + W / 2) / W, v = q => 1 - (q * s + H / 2) / H, y = HEIGHT, e = .006, m = [u(x0) + .003, v(z0) - .006];
      k.first = P.length / 3; const flat = [m, m, m, m];
      face(k, [[x0 + e, y, z1 - e], [x1 - e, y, z1 - e], [x1 - e, y, z0 + e], [x0 + e, y, z0 + e]], [[u(x0 + e), v(z1 - e)], [u(x1 - e), v(z1 - e)], [u(x1 - e), v(z0 + e)], [u(x0 + e), v(z0 + e)]], 1);
      face(k, [[x0, 0, z1], [x1, 0, z1], [x1 - e, y, z1 - e], [x0 + e, y, z1 - e]], flat, .72); face(k, [[x1, 0, z0], [x0, 0, z0], [x0 + e, y, z0 + e], [x1 - e, y, z0 + e]], flat, .5);
      face(k, [[x1, 0, z1], [x1, 0, z0], [x1 - e, y, z0 + e], [x1 - e, y, z1 - e]], flat, .6); face(k, [[x0, 0, z0], [x0, 0, z1], [x0 + e, y, z1 - e], [x0 + e, y, z0 + e]], flat, .6);
      k.last = P.length / 3;
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); geo.setAttribute('color', new T.Float32BufferAttribute(C, 3));
    this.rest = geo.attributes.position.array.slice();
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    this.keyMesh = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex, vertexColors: true })); this.board.add(this.keyMesh);
  }

  _hit(key, side) { key.down = 1; this.os.press(key.id); this.onPress(side); }

  /** tip: world position of a fingertip. A key fires when the tip enters it; the finger must lift before it can fire again. */
  touch(side, tip) {
    const p = tip.clone().applyMatrix4(this.inverse), R = .014;
    if (p.y > HEIGHT + R + .012 || p.y < -.12 || Math.abs(p.x) > .75 || Math.abs(p.z) > .3) { this.held[side] = null; return; }
    if (this.held[side] || p.y > HEIGHT + R) return;
    const key = this.keys.find(k => Math.abs(p.x - k.x) < k.w / 2 + .003 && Math.abs(p.z - k.z) < k.d / 2 + .003);
    if (key) { this.held[side] = key; this._hit(key, side); }
  }

  /** Click along the camera direction. Returns true when a key was pressed. */
  click(camera) {
    this.ray.setFromCamera({ x: 0, y: 0 }, camera);
    const hit = this.ray.intersectObject(this.keyMesh)[0]; if (!hit) return false;
    const v = hit.faceIndex * 3; this._hit(this.keys.find(k => v >= k.first && v < k.last), 'right'); return true;
  }

  update(dt) {
    const pos = this.keyMesh.geometry.attributes.position; let moved = false;
    for (const k of this.keys) {
      const want = Object.values(this.held).includes(k) ? 1 : 0; if (k.down === want && k.shownDown === want) continue;
      if (k.down > want) k.down = Math.max(want, k.down - dt * 8);
      for (let i = k.first; i < k.last; i++) pos.array[i * 3 + 1] = this.rest[i * 3 + 1] * (1 - k.down * .6);
      k.shownDown = k.down; moved = true;
    }
    if (moved) pos.needsUpdate = true;

    const lines = this.os.screen(), page = this.os.page, color = this.os.app.settings.color, key = JSON.stringify([lines, page, color]);
    if (key === this.shown) return; this.shown = key;
    this.screen.redraw((g, W, H) => {
      g.fillStyle = '#12201d'; g.fillRect(0, 0, W, H);
      g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = `700 30px ${FONT}`;
      PAGES.forEach((p, i) => { const w = W / PAGES.length; g.fillStyle = p === page ? '#ffd27a' : '#1f3530'; g.fillRect(i * w + 3, 3, w - 6, 50); g.fillStyle = p === page ? '#12201d' : '#7fa98a'; g.fillText(p, (i + .5) * w, 30); });
      g.textAlign = 'left'; let y = 104;
      for (const l of lines) { g.fillStyle = TONES[l.tone]; g.font = `700 ${l.tone === 'title' ? 54 : 35}px ${FONT}`; g.fillText(l.text, 32, y, W - 64); y += l.tone === 'title' ? 64 : 49; }
      if (page === 'COLOR') { g.fillStyle = `rgb(${color.map(c => Math.round(c / 9 * 255)).join()})`; g.fillRect(W - 220, 330, 180, 150); g.strokeStyle = '#d8f3d0'; g.lineWidth = 4; g.strokeRect(W - 220, 330, 180, 150); }
    });
  }
}
