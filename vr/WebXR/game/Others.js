// Other players: smooth playback of their poses, a little in the past, plus name tags.
import * as T from 'three';
const DELAY = 110; // ms

export class Others {
  constructor(scene, factory, net) {
    this.scene = scene; this.factory = factory; this.map = new Map(); this.tmp = new T.Vector3();
    net.addEventListener('join', e => this._add(e.detail));
    net.addEventListener('leave', e => { const o = this.map.get(e.detail.uid); if (o) { o.monkey.dispose(); o.tag.material.map.dispose(); o.tag.material.dispose(); o.tag.removeFromParent(); this.map.delete(e.detail.uid); } });
    net.addEventListener('profile', e => { const o = this.map.get(e.detail.uid); if (o) this._dress(o, e.detail); });
    net.addEventListener('pose', e => { const o = this.map.get(e.detail.player.uid); if (o) { o.buffer.push({ t: performance.now(), p: e.detail.pose }); if (o.buffer.length > 12) o.buffer.shift(); } });
  }
  _add(player) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const o = { monkey: this.factory.create(), buffer: [], canvas: c, tag: new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })) };
    o.tag.scale.set(.56, .105, 1); o.monkey.root.visible = o.tag.visible = false;
    o.head = this._node(); o.left = this._node(); o.right = this._node(); o.curls = { left: {}, right: {} };
    this.scene.add(o.monkey.root, o.tag); this.map.set(player.uid, o); this._dress(o, player);
  }
  _node() { return { position: new T.Vector3(), quaternion: new T.Quaternion() }; }
  _dress(o, { name, color }) {
    o.monkey.setColor(color); this._label(o, name, o.it); }
  setLook(uid, look) { const o = this.map.get(uid); if (o && o.monkey.look !== look) { o.monkey.setLook(look); this._label(o, o.name, !!look); } }
  headOf(uid) { const o = this.map.get(uid); return o?.monkey.root.visible ? o.head.position : null; }
  _label(o, name, it = false) {
    if (o.name === name && o.it === it) return; o.name = name; o.it = it;
    const g = o.canvas.getContext('2d'); g.clearRect(0, 0, 512, 96); g.font = '700 60px ui-monospace, Consolas, "Roboto Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = '#2b2733'; g.strokeText(name, 256, 50, 490); g.fillStyle = it ? '#ff8a2a' : '#fff6e0'; g.fillText(name, 256, 50, 490); o.tag.material.map.needsUpdate = true;
  }
  update(dt, level = () => 0) {
    const at = performance.now() - DELAY, q0 = new T.Quaternion(), q1 = new T.Quaternion();
    for (const [uid, o] of this.map) {
      const b = o.buffer; if (!b.length) continue;
      while (b.length > 2 && b[1].t <= at) b.shift();
      const A = b[0], Z = b[1] ?? A; let k = Z === A ? 1 : T.MathUtils.clamp((at - A.t) / Math.max(1, Z.t - A.t), 0, 1);
      if (Math.hypot(A.p[0] - Z.p[0], A.p[1] - Z.p[1], A.p[2] - Z.p[2]) > 4) k = 1; // teleported
      [o.head, o.left, o.right].forEach((n, i) => {
        n.position.fromArray(A.p, i * 3).lerp(this.tmp.fromArray(Z.p, i * 3), k);
        n.quaternion.slerpQuaternions(q0.fromArray(A.p, 9 + i * 4).normalize(), q1.fromArray(Z.p, 9 + i * 4).normalize(), k);
      });
      [o.curls.left, o.curls.right].forEach((c, i) => { [c.index, c.middle, c.thumb] = Z.p.slice(21 + i * 3, 24 + i * 3); });
      o.monkey.setMouth(level(uid), dt); o.monkey.pose(o.head, o.left, o.right, o.curls, dt); o.monkey.root.visible = o.tag.visible = !o.hidden;
      o.tag.position.copy(o.head.position); o.tag.position.y += .3;
    }
  }
}
