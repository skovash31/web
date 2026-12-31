// The cheese pull: a monkey stretched between two hands until it comes apart. Two clipped halves, stringy
// strands between them, drops that fly and leave splats on whatever they hit. With gore off it is fluff.
import * as T from 'three';
import { Vec3 } from '../gorilla-locomotion/index.js';

const DROPS = 260, SPLATS = 320, STRANDS = 9, LIFE = 16;
const UP = new T.Vector3(0, 1, 0), CUT = -.03; // where the body parts, in the held pose's own space
const m4 = new T.Matrix4(), v = new T.Vector3(), w = new T.Vector3(), q = new T.Quaternion(), one = new T.Vector3(1, 1, 1);

/** Poses a monkey dangling along the line between two hands. `stretch` 0..1 is how far it has been pulled. */
export function dangle(monkey, a, b, facing, stretch, time, dt) {
  const top = a.y >= b.y ? a : b, low = top === a ? b : a, y = v.copy(top).sub(low); if (y.lengthSq() < 1e-4) y.copy(UP); y.normalize();
  const z = w.copy(top).add(low).multiplyScalar(.5).sub(facing); z.addScaledVector(y, -z.dot(y)); if (z.lengthSq() < 1e-4) z.set(0, 0, 1); z.normalize(); // the face looks at whoever is pulling
  monkey.root.quaternion.setFromRotationMatrix(m4.makeBasis(new T.Vector3().crossVectors(y, z), y, z));
  monkey.root.position.copy(top).add(low).multiplyScalar(.5);
  monkey.root.scale.set(1 - stretch * .22, 1 + stretch * .55, 1 - stretch * .22);
  const kick = Math.sin(time * 19) * .07 * (1 - stretch * .5), node = (x, py, pz) => ({ position: new T.Vector3(x, py, pz), quaternion: new T.Quaternion() });
  monkey.bodyYaw = 0;
  monkey.pose(node(0, .3, 0), node(-.32, .12 + kick, -.16), node(.32, .12 - kick, -.16), { left: { index: .4, middle: .6, thumb: .2 }, right: { index: .4, middle: .6, thumb: .2 } }, dt);
}

export class Gore {
  constructor(scene, world, factory, sound) {
    Object.assign(this, { scene, world, factory, sound }); this.on = true; this.bodies = []; this.drops = []; this.nextSplat = 0;
    const inst = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(T.DynamicDrawUsage); for (let i = 0; i < n; i++) m.setColorAt(i, new T.Color('#fff')); scene.add(m); return m; };
    this.dropMesh = inst(new T.IcosahedronGeometry(1, 0), new T.MeshLambertMaterial(), DROPS);
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#fff';
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const a = Math.atan2(y - 15.5, x - 15.5), r = Math.hypot(x - 15.5, y - 15.5); if (r < 9 + 3.4 * Math.sin(a * 5 + 1) + 2.6 * Math.sin(a * 9)) g.fillRect(x, y, 1, 1); }
    const t = new T.CanvasTexture(c); t.magFilter = T.NearestFilter;
    this.splatMesh = inst(new T.PlaneGeometry(1, 1), new T.MeshLambertMaterial({ map: t, alphaTest: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), SPLATS);
    this.strandMesh = inst(new T.CylinderGeometry(1, 1, 1, 5, 1, true), new T.MeshLambertMaterial({ color: '#b3161a' }), STRANDS * 3);
    const cap = document.createElement('canvas'); cap.width = cap.height = 32; const k = cap.getContext('2d'); // cut face: skin, meat, bone
    for (const [col, r] of [['#5e0d10', 16], ['#a5181b', 14], ['#c9383a', 9], ['#efe3c8', 4.5], ['#a5181b', 2]]) { k.fillStyle = col; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.hypot(x - 15.5, y - 15.5) < r) k.fillRect(x, y, 1, 1); }
    this.capTexture = new T.CanvasTexture(cap); this.capTexture.colorSpace = T.SRGBColorSpace; this.capTexture.magFilter = T.NearestFilter;
  }
  _tint(kind) { return new T.Color(this.on ? ['#8c0c10', '#b3161a', '#6d080c'][kind % 3] : ['#fff6e0', '#f0e2c4', '#ffffff'][kind % 3]); }

  _spray(from, dir, n, speed, size = .02) {
    for (let i = 0; i < n; i++) {
      if (this.drops.length >= DROPS) this.drops.shift();
      const vel = new T.Vector3(Math.random() - .5, Math.random() - .35, Math.random() - .5).multiplyScalar(speed * 1.3).addScaledVector(dir, speed * (.3 + Math.random()));
      this.drops.push({ p: from.clone(), vel, s: size * (.5 + Math.random() * 1.3), t: 0, tint: this._tint(i) });
    }
  }
  /** Small drip while someone is being stretched. */
  strain(at, amount) { if (this.on && Math.random() < amount * .2) this._spray(at, UP, 2, .7, .012); }
  creak(amount) { this.sound.tone(90 + amount * 160, .05, .09, 'sawtooth'); }

  /** Pull a monkey apart between the hands a and b (live world positions, followed for a moment). */
  rip(color, a, b, facing) {
    const body = { t: 0, a, b, facing: facing.clone(), halves: [], strands: [] };
    for (const side of [1, -1]) {
      const monkey = this.factory.create(); monkey.setColor(color); monkey.root.rotation.set(0, 0, 0);
      dangle(monkey, a, b, facing, 1, 0, .1);
      const plane = new T.Plane(), local = new T.Plane(new T.Vector3(0, side, 0), -side * CUT), mat = monkey.mesh.material; mat.clippingPlanes = [plane]; mat.side = T.DoubleSide;
      const cap = new T.Mesh(new T.CircleGeometry(1, 14), new T.MeshLambertMaterial({ map: this.on ? this.capTexture : null, color: this.on ? '#ffffff' : '#fff6e0', side: T.DoubleSide }));
      cap.scale.set(.178, .107, 1); cap.rotation.x = Math.PI / 2; cap.position.y = CUT; monkey.root.add(cap);
      this.scene.add(monkey.root);
      body.halves.push({ monkey, plane, local, side, cap, vel: new T.Vector3(), spin: new T.Vector3(Math.random() - .5, 0, Math.random() - .5).multiplyScalar(5), rest: false, stretch: 1 });
    }
    for (let i = 0; i < STRANDS; i++) { const r = Math.sqrt(Math.random()), an = Math.random() * 6.28; body.strands.push({ x: Math.cos(an) * r * .15, z: Math.sin(an) * r * .09, snap: .35 + Math.random() * .75, sag: .05 + Math.random() * .16, w: .006 + Math.random() * .012 }); }
    this.bodies.push(body); while (this.bodies.length > 3) this._remove(this.bodies.shift());
    const mid = a.clone().add(b).multiplyScalar(.5), dir = a.clone().sub(b).normalize();
    this._spray(mid, dir, 55, 2.4); this._spray(mid, dir.negate(), 55, 2.4); this._spray(mid, UP, 40, 1.6, .03);
    for (const [f, d, at] of [[260, .3, 0], [700, .12, 60], [180, .4, 90], [420, .2, 170], [900, .08, 240]]) setTimeout(() => this.sound.thud(f, .9, d), at); // wet tearing
  }
  _remove(body) { for (const h of body.halves) { h.cap.geometry.dispose(); h.cap.material.dispose(); h.monkey.dispose(); } }

  clear() { this.bodies.forEach(b => this._remove(b)); this.bodies = []; this.drops = []; this.nextSplat = 0; this.splatMesh.count = this.dropMesh.count = this.strandMesh.count = 0; }

  update(dt) {
    let strands = 0;
    for (const body of [...this.bodies]) {
      body.t += dt; if (body.t > LIFE) { this.bodies.splice(this.bodies.indexOf(body), 1); this._remove(body); continue; }
      const held = body.t < 1.3, top = body.a.y >= body.b.y ? body.a : body.b, low = top === body.a ? body.b : body.a;
      for (const h of body.halves) {
        const root = h.monkey.root;
        h.stretch += (0 - h.stretch) * Math.min(1, dt * 9); root.scale.set(1 - h.stretch * .22, 1 + h.stretch * .55, 1 - h.stretch * .22);
        if (held) { // each half stays in its hand
          const hand = h.side > 0 ? top : low, want = v.set(0, h.side > 0 ? -.12 : .13, 0).applyQuaternion(root.quaternion).add(hand);
          w.copy(want).sub(root.position); h.vel.copy(w).multiplyScalar(Math.min(6, .15 / Math.max(dt, .001))).clampLength(0, 3); root.position.lerp(want, Math.min(1, dt * 14));
        } else if (!h.rest) { // then drops to the floor
          h.vel.y -= 9.8 * dt; const step = w.copy(h.vel).multiplyScalar(dt), centre = v.set(0, h.side > 0 ? .13 : -.12, 0).applyQuaternion(root.quaternion).add(root.position);
          const hit = this.world.sphereCast(new Vec3(centre.x, centre.y, centre.z), .11, new Vec3(step.x, step.y, step.z), step.length() + .01);
          if (hit) { const n = new T.Vector3(hit.normal.x, hit.normal.y, hit.normal.z), into = h.vel.dot(n); if (into < -1.2) { this._spray(centre.clone(), n, 10, 1); this.sound.thud(150, .5, .15); } h.vel.addScaledVector(n, -1.25 * into).multiplyScalar(.6); h.spin.multiplyScalar(.55); if (h.vel.length() < .35 && n.y > .5) h.rest = true; }
          else root.position.add(step);
          const turn = h.spin.length() * dt; if (turn > 1e-4) { const c0 = centre.clone(); q.setFromAxisAngle(w.copy(h.spin).normalize(), turn); root.position.sub(c0).applyQuaternion(q).add(c0); root.quaternion.premultiply(q); }
          if (body.t > 6) h.rest = true;
        }
        root.updateMatrixWorld(true); h.plane.copy(h.local).applyMatrix4(root.matrixWorld);
        if (this.on && !h.rest && Math.random() < dt * 12) this._spray(new T.Vector3(0, CUT, 0).applyMatrix4(root.matrixWorld), UP, 1, .5, .014);
      }
      // strings of cheese between the halves: they sag, thin out and snap one by one
      const [A, B] = body.halves.map(h => h.monkey.root.matrixWorld);
      for (const s of body.strands) {
        const p0 = new T.Vector3(s.x, CUT, s.z).applyMatrix4(A), p3 = new T.Vector3(s.x, CUT, s.z).applyMatrix4(B), len = p0.distanceTo(p3);
        if (s.gone || body.t > 1.8 || len > s.snap) { if (!s.gone) { s.gone = true; this._spray(p0.lerp(p3, .5), UP, 3, .6, .012); } continue; }
        const p1 = p0.clone().lerp(p3, .33), p2 = p0.clone().lerp(p3, .67); p1.y -= s.sag * len; p2.y -= s.sag * len;
        for (const [m, n] of [[p0, p1], [p1, p2], [p2, p3]]) { if (strands >= STRANDS * 3) break; const d = n.clone().sub(m), l = Math.max(d.length(), 1e-4), r = s.w * Math.max(.3, 1 - len / s.snap * .75); this.strandMesh.setMatrixAt(strands++, m4.compose(m.clone().add(n).multiplyScalar(.5), q.setFromUnitVectors(UP, d.divideScalar(l)), w.set(r, l * 1.04, r))); }
      }
    }
    this.strandMesh.material.color.set(this.on ? '#b3161a' : '#fff0c0');
    this.strandMesh.count = strands; this.strandMesh.instanceMatrix.needsUpdate = strands > 0;

    const alive = [];
    for (const d of this.drops) {
      d.t += dt; if (d.t > 5) continue; d.vel.y -= (this.on ? 9.8 : 1.4) * dt; if (!this.on) d.vel.multiplyScalar(1 - Math.min(1, dt * 2));
      const len = d.vel.length() * dt, hit = this.world.raycast(new Vec3(d.p.x, d.p.y, d.p.z), new Vec3(d.vel.x, d.vel.y, d.vel.z), len + .01);
      if (hit) { if (this.on) this._splat(hit, d); continue; }
      d.p.addScaledVector(d.vel, dt); alive.push(d);
    }
    this.drops = alive; this.dropMesh.count = alive.length;
    alive.forEach((d, i) => { const l = this.on ? 1 + Math.min(1.5, d.vel.length() * .25) : 1.6; this.dropMesh.setMatrixAt(i, m4.compose(d.p, q.setFromUnitVectors(UP, v.copy(d.vel).normalize()), w.set(d.s, d.s * l, d.s))); this.dropMesh.setColorAt(i, d.tint); });
    if (alive.length) { this.dropMesh.instanceMatrix.needsUpdate = true; this.dropMesh.instanceColor.needsUpdate = true; }
  }
  _splat(hit, d) {
    const i = this.nextSplat++ % SPLATS, n = v.set(hit.normal.x, hit.normal.y, hit.normal.z), s = d.s * (7 + Math.random() * 9);
    q.setFromUnitVectors(w.set(0, 0, 1), n).multiply(new T.Quaternion().setFromAxisAngle(w.set(0, 0, 1), Math.random() * 6.28));
    this.splatMesh.setMatrixAt(i, m4.compose(new T.Vector3(hit.point.x, hit.point.y, hit.point.z).addScaledVector(n, .004 + (i % 9) * .0006), q, one.clone().multiplyScalar(s)));
    this.splatMesh.setColorAt(i, d.tint); this.splatMesh.count = Math.min(SPLATS, this.nextSplat); this.splatMesh.instanceMatrix.needsUpdate = true; this.splatMesh.instanceColor.needsUpdate = true;
  }
}
