// Turns Monkey.fbx into Monkey.glb with a proper finger rig.
// The source has one "Fingers" bone moving both fingers as a block. Here every digit gets two
// joints (Index1/2, Middle1/2, Thumb1/2 + L/R). On all of them a POSITIVE local X rotation curls to the palm.
import * as T from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const step = (a, b, x) => T.MathUtils.smoothstep(x, a, b);
// Left-hand joint layout, model units; mirrored in x for the right hand.
const DIGITS = {
  Index:  [V(1.89, 1.20, 0.085), V(2.04, 1.19, 0.085), V(2.18, 1.19, 0.085)],
  Middle: [V(1.89, 1.20, -0.115), V(2.04, 1.19, -0.115), V(2.18, 1.19, -0.115)],
  Thumb:  [V(1.72, 1.19, 0.18), V(1.85, 1.18, 0.30), V(1.94, 1.18, 0.39)],
};

export async function convert(fbxUrl) {
  const src = await new FBXLoader().loadAsync(fbxUrl);
  src.updateMatrixWorld(true);
  let mesh; src.traverse(o => { if (o.isSkinnedMesh) mesh = o; });

  const toWorld = mesh.matrixWorld, normalM = new T.Matrix3().getNormalMatrix(toWorld);
  const g = mergeVertices(mesh.geometry, 1e-4);
  g.applyMatrix4(toWorld);
  for (const a of g.morphAttributes.position ?? []) a.applyMatrix3(new T.Matrix3().setFromMatrix4(toWorld));
  for (const a of g.morphAttributes.normal ?? []) a.applyMatrix3(normalM);

  // --- skeleton: axis-aligned bones, except digits which are aimed along themselves
  const old = mesh.skeleton.bones, bones = [], byName = {}, q = new T.Quaternion();
  const add = (name, parent, pos, quat = q.identity()) => {
    const b = new T.Bone(); b.name = name;
    b.applyMatrix4(new T.Matrix4().compose(pos, quat, V(1, 1, 1)));
    if (parent) { parent.updateWorldMatrix(true, false); b.applyMatrix4(parent.matrixWorld.clone().invert()); parent.add(b); }
    b.updateWorldMatrix(true, false); bones.push(b); return byName[name] = b;
  };
  for (const o of old) {
    if (/Fingers|Thumb/.test(o.name)) continue;
    add(o.name, byName[o.parent.name], o.getWorldPosition(V()), new T.Quaternion());
  }
  for (const [side, sx] of [['L', 1], ['R', -1]]) for (const [digit, joints] of Object.entries(DIGITS)) {
    let parent = byName['Hand' + side];
    const p = joints.map(j => V(j.x * sx, j.y, j.z));
    for (let i = 0; i < 2; i++) {
      const y = p[i + 1].clone().sub(p[i]).normalize();
      const palm = digit === 'Thumb' ? V(0.15 * sx, -0.75, -0.65) : V(0, -1, 0);
      const x = y.clone().cross(palm).normalize(), z = x.clone().cross(y);
      parent = add(`${digit}${i + 1}${side}`, parent, p[i], new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)));
    }
  }

  // --- weights
  const idx = n => bones.indexOf(byName[n]);
  const { position: P, skinIndex: SI, skinWeight: SW } = g.attributes;
  const nSI = new Uint8Array(P.count * 4), nSW = new Float32Array(P.count * 4), p = V();
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i);
    const side = p.x > 0 ? 'L' : 'R', ax = Math.abs(p.x), w = new Map();
    const put = (n, v) => { if (v > 1e-4) w.set(idx(n), (w.get(idx(n)) || 0) + v); };
    let hand = 0, thumb = 0;
    for (let j = 0; j < 4; j++) {
      const v = SW.getComponent(i, j); if (!v) continue;
      const n = old[SI.getComponent(i, j)].name;
      if (/Fingers|Hand/.test(n)) hand += v; else if (/Thumb/.test(n)) thumb += v; else put(n, v);
    }
    const fingers = hand * step(1.84, 1.95, ax);
    put('Hand' + side, hand - fingers);
    const index = step(-0.03, 0.01, p.z), tip = step(1.99, 2.09, ax);
    for (const [d, v] of [['Index', index], ['Middle', 1 - index]]) {
      put(d + '1' + side, fingers * v * (1 - tip)); put(d + '2' + side, fingers * v * tip);
    }
    const [a, b, c] = DIGITS.Thumb, dir = c.clone().sub(a).normalize();
    const t = V(ax, p.y, p.z).sub(b).dot(dir), tt = step(-0.05, 0.05, t);
    put('Thumb1' + side, thumb * (1 - tt)); put('Thumb2' + side, thumb * tt);
    const top = [...w].sort((m, n) => n[1] - m[1]).slice(0, 4), sum = top.reduce((s, e) => s + e[1], 0);
    top.forEach(([b, v], j) => { nSI[i * 4 + j] = b; nSW[i * 4 + j] = v / sum; });
  }
  g.setAttribute('skinIndex', new T.BufferAttribute(nSI, 4));
  g.setAttribute('skinWeight', new T.BufferAttribute(nSW, 4));

  // --- material, clips, export
  const map = await new T.TextureLoader().loadAsync(fbxUrl.replace(/fbx$/, 'png'));
  map.colorSpace = T.SRGBColorSpace; map.magFilter = map.minFilter = T.NearestFilter;
  const out = new T.SkinnedMesh(g, new T.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0, name: 'Monkey' }));
  out.name = 'MonkeyMesh';
  out.morphTargetDictionary = { ...mesh.morphTargetDictionary };
  out.morphTargetInfluences = mesh.morphTargetInfluences.map(() => 0);
  const root = new T.Group(); root.name = 'Monkey'; root.add(byName.Body, out);
  root.updateMatrixWorld(true); out.bind(new T.Skeleton(bones));
  // glTF needs morph tracks addressed by name, FBXLoader emits indices
  const morphs = Object.fromEntries(Object.entries(out.morphTargetDictionary).map(([n, i]) => [i, n]));
  for (const c of src.animations) for (const t of c.tracks) t.name = t.name.replace(/\[(\d+)\]/, (_, i) => `[${morphs[i]}]`);
  console.log('morphs', JSON.stringify(morphs));

  const X = V(1, 0, 0);
  const pose = (name, amount) => new T.AnimationClip(name, 1, bones.filter(b => /^(Index|Middle|Thumb)/.test(b.name)).map(b => {
    const d = b.name.replace(/\d.$/, ''), a = b.quaternion.clone();
    const c = a.clone().multiply(new T.Quaternion().setFromAxisAngle(X, (d === 'Thumb' ? 0.7 : 1.25) * amount[d]));
    return new T.QuaternionKeyframeTrack(b.name + '.quaternion', [0, 0.5, 1], [a, c, a].flatMap(k => k.toArray()));
  }));
  const clips = [...src.animations,
    pose('Fist', { Index: 1, Middle: 1, Thumb: 1 }), pose('Point', { Index: 0, Middle: 1, Thumb: 1 }), pose('ThumbsUp', { Index: 1, Middle: 1, Thumb: 0 })];
  return new GLTFExporter().parseAsync(root, { binary: true, animations: clips, onlyVisible: false });
}
