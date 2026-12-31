// The Monkey avatar: poses the rigged GLB from a head, two hands and finger curls.
import * as T from 'three';
import { clone } from '../lib/addons/utils/SkeletonUtils.js';

const S = .36, BODY_SQUASH = .7;           // model units to metres; the body is shortened to match the physics capsule
const EYE = new T.Vector3(0, .44, .4);      // eyes relative to the Head bone
const PALM = .27;                           // wrist to palm, along the hand
const UP = new T.Vector3(0, 1, 0), FLIP = new T.Quaternion().setFromAxisAngle(UP, Math.PI);
const CURL = { Index: 1.25, Middle: 1.25, Thumb: .7 };
// WebXR grip space (-Y along the fingers, palm facing +X on the left and -X on the right) to the model's hand bones
const basis = (x, y, z) => new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(...x), new T.Vector3(...y), new T.Vector3(...z)));
export const GRIP_TO_HAND = { left: basis([0, -1, 0], [-1, 0, 0], [0, 0, -1]), right: basis([0, 1, 0], [1, 0, 0], [0, 0, -1]) };
const FINGERS = new T.Vector3(0, -1, 0);
/** World position of the index fingertip for a hand whose palm is at `palm`. */
export const fingertip = (palm, grip, out = new T.Vector3()) => out.copy(FINGERS).applyQuaternion(grip).multiplyScalar(.35 * S).add(palm);

const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), d = new T.Vector3(), q = new T.Quaternion(), e = new T.Euler();

export class MonkeyFactory {
  constructor(gltf) {
    this.scene = gltf.scene;
    let mesh; gltf.scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
    // Eyes and mouth share the fur's texel. Give those three loose pieces their own, so they stay dark on any colour.
    const g = mesh.geometry, P = g.attributes.position, uv = g.attributes.uv, parent = Array.from({ length: P.count }, (_, i) => i);
    const find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    const same = new Map(); for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map(v => v.toFixed(4)).join(); if (same.has(k)) parent[find(i)] = find(same.get(k)); else same.set(k, i); }
    for (let i = 0; i < g.index.count; i += 3) { parent[find(g.index.getX(i))] = find(g.index.getX(i + 1)); parent[find(g.index.getX(i + 1))] = find(g.index.getX(i + 2)); }
    const box = {}; for (let i = 0; i < P.count; i++) (box[find(i)] ??= new T.Box3()).expandByPoint(a.fromBufferAttribute(P, i));
    for (let i = 0; i < P.count; i++) { const k = box[find(i)]; if (k.min.z > .37 && k.min.y > 1.5) uv.setY(i, .5); }
  }
  create(options) { return new Monkey(clone(this.scene), options); }
}

export class Monkey {
  /** firstPerson hides the head, which would otherwise surround the camera */
  constructor(root, { firstPerson = false } = {}) {
    this.root = new T.Group(); this.bones = {}; this.firstPerson = firstPerson; this.bodyYaw = null;
    let mesh; root.traverse(o => { if (o.isBone) this.bones[o.name] = o; if (o.isSkinnedMesh) mesh = o; });
    this.pixels = new Uint8Array(12); this.texture = new T.DataTexture(this.pixels, 1, 3); this.texture.colorSpace = T.SRGBColorSpace; this.color = [5, 5, 5]; this.look = '';
    this.glow = new Uint8Array(12); this.glowTexture = new T.DataTexture(this.glow, 1, 3); this.glowTexture.colorSpace = T.SRGBColorSpace;
    mesh.material = new T.MeshLambertMaterial({ map: this.texture, emissive: '#ffffff', emissiveMap: this.glowTexture }); mesh.frustumCulled = false;
    this.mesh = mesh; this.root.add(mesh);
    // limbs are placed directly in world space, so lift them out of the hierarchy (fingers stay on their hands)
    for (const n of ['Body', 'Head', ...['UpperArm', 'LowerArm', 'Hand'].flatMap(k => [k + 'L', k + 'R'])]) { this.root.add(this.bones[n]); this.bones[n].scale.setScalar(S); }
    this.fingerRest = {}; for (const [n, bone] of Object.entries(this.bones)) if (/^(Index|Middle|Thumb)/.test(n)) this.fingerRest[n] = bone.quaternion.clone();
    this.curls = { L: { Index: 0, Middle: 0, Thumb: 0 }, R: { Index: 0, Middle: 0, Thumb: 0 } };
    if (firstPerson) this.bones.Head.scale.setScalar(1e-4);
    this.mouth = mesh.morphTargetDictionary?.MouthOpen ?? 0; this.talk = 0;
    this._paint();
  }

  setColor(digits) { this.color = [...digits]; this._paint(); }
  /** '' normal, 'tagged' glows orange with a dark face, 'monster' is pale with a raw face and burning eyes. */
  setLook(look) { if (look !== this.look) { this.look = look; this._paint(); } }
  setMouth(level, dt) { this.talk += (level - this.talk) * Math.min(1, dt * 18); if (this.mesh.morphTargetInfluences) this.mesh.morphTargetInfluences[this.mouth] = this.talk; }

  _paint() { // rows: face and chest, eyes and mouth, fur
    const own = this.color.map(v => 18 + v / 9 * 237);
    const [skin, eyes, fur, glow] = { tagged: [[52, 22, 20], [255, 214, 90], [255, 96, 12], [[38, 16, 14], [190, 158, 66], [190, 70, 9]]], monster: [[96, 14, 16], [255, 40, 20], [150, 146, 156], [[20, 0, 0], [255, 40, 20], [0, 0, 0]]] }[this.look]
      ?? [own.map(v => 200 + v * .2), [30, 24, 28], own, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]];
    glow.forEach((row, r) => row.forEach((v, i) => { this.glow[r * 4 + i] = v; this.glow[r * 4 + 3] = 255; })); this.glowTexture.needsUpdate = true;
    [skin, eyes, fur].forEach((row, r) => row.forEach((v, i) => { this.pixels[r * 4 + i] = v; this.pixels[r * 4 + 3] = 255; }));
    this.texture.needsUpdate = true;
  }

  /** head and hands: { position, quaternion } in world space (hands in grip orientation, position = palm). curls: 0..1 */
  pose(head, left, right, curls, dt) {
    const B = this.bones;
    B.Head.quaternion.copy(head.quaternion).multiply(FLIP);
    B.Head.position.copy(EYE).multiplyScalar(-S).applyQuaternion(B.Head.quaternion).add(head.position);
    // the body hangs under the head and follows its heading lazily
    const yaw = e.setFromQuaternion(head.quaternion, 'YXZ').y;
    if (this.bodyYaw === null) this.bodyYaw = yaw;
    const off = Math.atan2(Math.sin(yaw - this.bodyYaw), Math.cos(yaw - this.bodyYaw));
    this.bodyYaw += off * Math.min(1, dt * (Math.abs(off) > .8 ? 14 : 5));
    B.Body.quaternion.setFromAxisAngle(UP, this.bodyYaw + Math.PI); B.Body.scale.set(S, S * BODY_SQUASH, S);
    B.Body.position.copy(B.Head.position); B.Body.position.y -= 1.2 * S * BODY_SQUASH;
    if (this.firstPerson) B.Body.position.add(a.set(0, 0, -.1).applyQuaternion(B.Body.quaternion)); // keep the chest out of view
    this._arm('L', 1, left, GRIP_TO_HAND.left, dt, curls.left); this._arm('R', -1, right, GRIP_TO_HAND.right, dt, curls.right);
  }

  _arm(s, sx, hand, fix, dt, curl) {
    const B = this.bones, H = B['Hand' + s], U = B['UpperArm' + s], L = B['LowerArm' + s];
    H.quaternion.copy(hand.quaternion).multiply(fix);
    H.position.copy(a.set(-sx * PALM * S, 0, 0).applyQuaternion(H.quaternion)).add(hand.position);
    // two-bone reach; arms that are too short simply stretch
    const shoulder = b.set(sx * .3 * S, 1.0 * S * BODY_SQUASH, 0).applyQuaternion(B.Body.quaternion).add(B.Body.position), to = c.copy(H.position).sub(shoulder), dist = Math.max(to.length(), .02);
    let l1 = .67 * S, l2 = .56 * S; const stretch = Math.max(1, dist / (l1 + l2) * 1.001); l1 *= stretch; l2 *= stretch;
    to.divideScalar(dist);
    const along = Math.min(l1, Math.max(-l1, (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist))), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const pole = d.set(sx * .7, -.5, -.6).applyQuaternion(B.Body.quaternion); pole.addScaledVector(to, -pole.dot(to)).normalize();
    U.position.copy(shoulder); L.position.copy(shoulder).addScaledVector(to, along).addScaledVector(pole, out);
    for (const [bone, end, len] of [[U, L.position, .67 * S], [L, H.position, .56 * S]]) {
      a.copy(end).sub(bone.position); const n = a.length() || 1e-5;
      bone.quaternion.copy(B.Body.quaternion).multiply(q.setFromUnitVectors(d.set(sx, 0, 0), a.divideScalar(n).applyQuaternion(q.copy(B.Body.quaternion).invert())));
      bone.scale.set(S * n / len, S, S);
    }
    for (const f of ['Index', 'Middle', 'Thumb']) {
      const v = this.curls[s][f] += ((curl[f.toLowerCase()] || 0) - this.curls[s][f]) * Math.min(1, dt * 22);
      for (const j of [1, 2]) { const n = f + j + s; B[n].quaternion.copy(this.fingerRest[n]).multiply(q.setFromAxisAngle(a.set(1, 0, 0), v * CURL[f])); }
    }
  }
  dispose() { this.root.removeFromParent(); this.mesh.material.dispose(); this.texture.dispose(); this.glowTexture.dispose(); this.mesh.skeleton.dispose(); }
}
