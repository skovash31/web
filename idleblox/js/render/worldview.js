// Turns a World into instanced meshes and keeps them in step with edits.
import * as THREE from 'three';
import { BLOCKS, PALETTE, PAT, blockBox, cellKey, keyCell } from '../../shared/blocks.js';
import { surfaceMat, glassMat, decorMat, waterMat, uTime } from './materials.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), COL = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);

/** Instanced boxes that can be added and removed by key in constant time. */
export class BoxBatch {
  constructor(group, mat, cap, shadows = true) {
    Object.assign(this, { group, mat, shadows, n: 0, keys: [], index: new Map() });
    this.#alloc(cap);
  }
  #alloc(cap) {
    const old = this.mesh, geo = new THREE.BoxGeometry(1, 1, 1);
    const pat = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    geo.setAttribute('aPat', pat);
    const m = new THREE.InstancedMesh(geo, this.mat, cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.castShadow = this.shadows; m.receiveShadow = true;
    m.frustumCulled = false;
    if (old) {
      m.instanceMatrix.array.set(old.instanceMatrix.array); m.instanceColor.array.set(old.instanceColor.array); pat.array.set(this.pat.array);
      this.group.remove(old); old.geometry.dispose(); old.dispose();
    }
    m.count = this.n;
    this.cap = cap; this.pat = pat; this.mesh = m;
    this.group.add(m);
  }
  set(key, b, color, pat) {
    let i = this.index.get(key);
    if (i === undefined) {
      if (this.n === this.cap) this.#alloc(this.cap * 2);
      i = this.n++;
      this.index.set(key, i); this.keys[i] = key;
    }
    M.compose(P.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2), Q.identity(), S.set(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0));
    this.mesh.setMatrixAt(i, M);
    COL.set(color).toArray(this.mesh.instanceColor.array, i * 3);
    this.pat.array[i] = pat;
    this.#dirty();
  }
  delete(key) {
    const i = this.index.get(key);
    if (i === undefined) return;
    const last = --this.n, k = this.keys[last], im = this.mesh.instanceMatrix.array, ic = this.mesh.instanceColor.array;
    if (i !== last) {
      im.copyWithin(i * 16, last * 16, last * 16 + 16); ic.copyWithin(i * 3, last * 3, last * 3 + 3); this.pat.array[i] = this.pat.array[last];
      this.keys[i] = k; this.index.set(k, i);
    }
    this.index.delete(key); this.keys.length = last;
    this.#dirty();
  }
  #dirty() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = this.pat.needsUpdate = true; }
  clear() { this.n = 0; this.keys = []; this.index.clear(); this.#dirty(); }
  dispose() { this.group.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}

const decorGeo = {
  ico: new THREE.IcosahedronGeometry(1, 1), cone: new THREE.ConeGeometry(1, 1, 8), ring: new THREE.TorusGeometry(1, 0.035, 4, 40).rotateX(Math.PI / 2),
  wheelx: new THREE.CylinderGeometry(1, 1, 1, 12).rotateZ(Math.PI / 2), wheelz: new THREE.CylinderGeometry(1, 1, 1, 12).rotateX(Math.PI / 2),
};
const coinGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.1, 16).rotateX(Math.PI / 2);
const coinMat = new THREE.MeshLambertMaterial({ color: 0xffc93c, emissive: 0xff9a00, emissiveIntensity: 0.45 });
const ballGeo = new THREE.IcosahedronGeometry(1, 2);

function ballMaterial() {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 256; c.height = 128;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#ff5a4f' : '#ffc93c'; g.fillRect(i * 42.7, 0, 21, 128); }
  g.fillStyle = '#262c45'; g.fillRect(0, 58, 256, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshLambertMaterial({ map: t });
}
let ballMat;

export class WorldView {
  constructor(scene, world) {
    this.world = world;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.scene = scene;
    const { map } = world;

    this.staticSolid = new BoxBatch(this.root, surfaceMat, Math.max(8, map.parts.length));
    this.staticGlass = new BoxBatch(this.root, glassMat, 32, false);
    map.parts.forEach((p, i) => (p.pat === PAT.GLASS ? this.staticGlass : this.staticSolid).set(i, p, p.color, p.pat));

    this.decor = [];
    for (const k of Object.keys(decorGeo)) {
      const list = map.decor.filter((d) => d.k === k);
      if (!list.length) continue;
      const m = new THREE.InstancedMesh(decorGeo[k], decorMat, list.length);
      list.forEach((d, i) => { m.setMatrixAt(i, M.compose(P.set(d.x, d.y, d.z), Q.setFromAxisAngle(UP, k.startsWith('wheel') ? 0 : d.ry), S.set(d.sx, d.sy, d.sz))); m.setColorAt(i, COL.set(d.color)); });
      Q.identity();
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      this.root.add(m);
      this.decor.push(m);
    }

    if (map.water !== null) {
      this.water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), waterMat);
      this.water.position.y = map.water;
      this.root.add(this.water);
    }

    this.solid = new BoxBatch(this.root, surfaceMat, 512);
    this.glass = new BoxBatch(this.root, glassMat, 64, false);
    this.placedCoins = new Set();
    for (const b of world.blocks.values()) this.blockSet(b);

    this.doors = world.doors.map((d) => {
      const pivot = new THREE.Group(), w = d.x1 - d.x0, h = d.y1 - d.y0;
      const geo = new THREE.BoxGeometry(w, h, 0.16), pat = new Float32Array(24);
      geo.setAttribute('aPat', new THREE.BufferAttribute(pat, 1));
      const leaf = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: d.color }));
      leaf.position.set(w / 2, h / 2, 0);
      const knob = new THREE.Mesh(decorGeo.ico, coinMat);
      knob.scale.setScalar(0.09); knob.position.set(w - 0.25, h * 0.45, 0.12);
      const knob2 = knob.clone(); knob2.position.z = -0.12;
      leaf.castShadow = true;
      pivot.add(leaf, knob, knob2);
      pivot.position.set(d.x0, d.y0, (d.z0 + d.z1) / 2);
      pivot.rotation.y = d.open ? 1.5 : 0;
      this.root.add(pivot);
      return pivot;
    });

    this.balls = map.balls.map((b) => {
      const m = new THREE.Mesh(ballGeo, (ballMat ??= ballMaterial()));
      m.scale.setScalar(b.r); m.castShadow = true; m.position.set(b.x, b.y, b.z);
      this.root.add(m);
      return m;
    });

    this.down = new Set();
    this.coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, 256);
    this.coinMesh.frustumCulled = false; this.coinMesh.castShadow = true;
    this.root.add(this.coinMesh);
  }

  blockSet(b) {
    const k = cellKey(b.x, b.y, b.z);
    this.blockDelete(k);
    if (b.kind === 'coin') { this.placedCoins.add(k); return; }
    const def = BLOCKS[b.t];
    (def.pat === PAT.GLASS ? this.glass : this.solid).set(k, b, PALETTE[b.c], def.pat);
  }
  blockDelete(k) { this.solid.delete(k); this.glass.delete(k); this.placedCoins.delete(k); }
  clearBlocks() { this.solid.clear(); this.glass.clear(); this.placedCoins.clear(); }

  coinPos(id) {
    if (id[0] === 'm') return this.world.map.coins[+id.slice(1)];
    const [x, y, z] = keyCell(+id.slice(1));
    return { x: x + 0.5, y: y + 0.5, z: z + 0.5 };
  }

  update(dt, cam) {
    let n = 0;
    const t = uTime.value;
    Q.setFromAxisAngle(UP, t * 2.6);
    const put = (x, y, z) => {
      if (n >= 256 || (x - cam.x) ** 2 + (z - cam.z) ** 2 > 14400) return;
      this.coinMesh.setMatrixAt(n++, M.compose(P.set(x, y + Math.sin(t * 2.4 + x + z) * 0.09, z), Q, S.set(1, 1, 1)));
    };
    this.world.map.coins.forEach((c, i) => { if (!this.down.has('m' + i)) put(c.x, c.y, c.z); });
    for (const k of this.placedCoins) if (!this.down.has('b' + k)) { const [x, y, z] = keyCell(k); put(x + 0.5, y + 0.5, z + 0.5); }
    Q.identity();
    this.coinMesh.count = n;
    this.coinMesh.instanceMatrix.needsUpdate = true;
    const e = 1 - Math.exp(-dt * 12);
    this.world.doors.forEach((d, i) => { const r = this.doors[i].rotation; r.y += ((d.open ? 1.5 : 0) - r.y) * e; });
  }

  dispose() {
    this.scene.remove(this.root);
    for (const b of [this.staticSolid, this.staticGlass, this.solid, this.glass]) b.dispose();
    this.decor.forEach((m) => m.dispose());
    this.coinMesh.dispose();
    this.water?.geometry.dispose();
    this.doors.forEach((p) => { p.children[0].geometry.dispose(); p.children[0].material.dispose(); });
  }
}

/** Cursor box shown while building. */
export function makeCursor(scene, solid = 0.35) {
  const g = new THREE.Group();
  const line = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff }));
  const fill = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: solid, depthWrite: false }));
  g.add(line, fill);
  g.visible = false;
  scene.add(g);
  return {
    hide() { g.visible = false; },
    /** a and b are inclusive cells. shape optionally narrows a single cell to a block's own box. */
    show(a, b, color, shape) {
      const lo = a.map((v, i) => Math.min(v, b[i])), hi = a.map((v, i) => Math.max(v, b[i]) + 1);
      if (shape !== undefined) { const s = blockBox(shape); for (let i = 0; i < 3; i++) { hi[i] = lo[i] + s[i + 3]; lo[i] += s[i]; } }
      g.position.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
      g.scale.set(hi[0] - lo[0] + 0.02, hi[1] - lo[1] + 0.02, hi[2] - lo[2] + 0.02);
      fill.material.color.set(color); line.material.color.set(color);
      g.visible = true;
    },
  };
}
