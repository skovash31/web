// Pictures made from the game itself: cover art, item thumbnails' stage and the grey block studio.
import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { BoxBatch, WorldView } from './worldview.js';
import { surfaceMat } from './materials.js';
import { PAT } from '../../shared/blocks.js';
import { World } from '../../shared/world.js';
import { getMap } from '../../shared/maps.js';
import { ITEMS, cellsFor } from '../../shared/tycoon.js';
import { DEFAULT_AVATAR } from '../../shared/constants.js';

const who = (o) => ({ ...DEFAULT_AVATAR, ...o, worn: {} });
// eye and target of the camera, then who stands where: metres in front, to the right and up from the camera.
const ART = {
  tycoon: { cam: [-23, 13, -4, -1, 4, 26], text: ['BLOCK', 'TYCOON'], color: '#ffd23c', cast: [{ a: who({ shirt: 3, pants: 11, hat: 'tophat', hatColor: 11, face: 'grin', top: 'jacket' }), at: [3.9, -0.75, -1.45], turn: 0.35, emote: 'cheer' }] },
  lava: { cam: [24, 13, 20, -4, 7, -14], text: ['FLOOR', 'IS LAVA'], color: '#ff9a2e', lava: 3.2, cast: [{ a: who({ shirt: 1, pants: 6, face: 'wow', hair: 'spiky', hairColor: 2 }), at: [4, 0.75, -1.35], turn: -0.5, move: { speed: 9, vy: 6, ground: false } }] },
  obby: { cam: [16, 20, -20, -6, 15, -52], text: ['SKY', 'TRIALS'], color: '#6fe8ff', cast: [{ a: who({ shirt: 4, pants: 9, shoes: 0, hair: 'long', hairColor: 8, face: 'smile', top: 'stripes' }), at: [4, -0.7, -1.2], turn: 0.7, move: { speed: 9, vy: 6, ground: false } }] },
  swords: { cam: [17, 7, 20, 0, 2, 0], text: ['SWORD', 'ARENA'], color: '#ff6a5f', cast: [{ a: who({ shirt: 0, pants: 11, hat: 'crown', face: 'cool', back: 'cape', backColor: 0 }), at: [3.9, -0.85, -1.35], turn: 0.7, armed: true, swing: 0.75 }, { a: who({ shirt: 5, pants: 6, hair: 'curly', face: 'wow', skin: 3 }), at: [5.6, 1.15, -1.2], turn: -0.9, armed: true, swing: 0.4 }] },
  hill: { cam: [15, 12, 6, 0, 13, -34], text: ['KING OF THE', 'MOUNTAIN'], color: '#bfeaff', cast: [{ a: who({ shirt: 7, pants: 11, hat: 'beanie', hatColor: 7, face: 'grin', top: 'varsity', skin: 2 }), at: [4, 0.75, -1.35], turn: -0.5, armed: true, swing: 0.8 }] },
};

/** Cover art for one game: a square tile and a wide banner, as data URLs. */
export function coverArt(engine, g) {
  const art = ART[g.id], map = getMap(g.map), world = new World(map), cam = engine.camera, [x, y, z, tx, ty, tz] = art.cam;
  if (g.mode === 'tycoon') for (const n of [0, 2, 4]) for (const id of ['base', ...ITEMS.map((i) => i.id)]) { const c = cellsFor(n, id); for (let i = 0; i < c.length; i += 5) world.setBlock(...c.slice(i, i + 5)); }
  const view = new WorldView(engine.scene, world), extra = new THREE.Group();
  engine.scene.add(extra);
  let lava;
  if (art.lava) { lava = new BoxBatch(extra, surfaceMat, 1, false); lava.set('l', { x0: -260, x1: 260, z0: -260, z1: 260, y0: art.lava - 3, y1: art.lava }, 0xff9130, PAT.LAVA); }
  cam.clearViewOffset(); cam.position.set(x, y, z); cam.lookAt(tx, ty, tz); cam.fov = 48; cam.updateMatrixWorld();
  const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();
  cam.matrixWorld.extractBasis(right, up, back);
  const cast = art.cast.map((c) => {
    const p = new Avatar(c.a, '', c.armed), [d, r, u] = c.at;
    p.root.position.copy(cam.position).addScaledVector(back, -d).addScaledVector(right, r).addScaledVector(up, u);
    p.root.rotation.y = Math.atan2(x - p.root.position.x, z - p.root.position.z) + c.turn;
    for (let i = 0; i < 20; i++) { p.emote = c.emote || ''; if (c.swing) p.swingT = c.swing; p.animate(0.03, c.move || {}); }
    extra.add(p.root);
    return p;
  });
  engine.setSky(map.sky);
  view.update(0, { x: tx, z: tz });
  const shoot = (w, h, size) => {
    engine.renderer.setPixelRatio(1); engine.renderer.setSize(w * 1.5, h * 1.5, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    engine.render(0, cam.position);
    const c = document.createElement('canvas'), k = c.getContext('2d');
    c.width = w; c.height = h; k.drawImage(engine.canvas, 0, 0, w, h);
    k.textAlign = 'center'; k.lineJoin = 'round'; k.translate(w / 2, h - size * 0.32); k.rotate(-0.035);
    art.text.forEach((t, i) => {
      let s = size; k.font = `700 ${s}px Fredoka`;
      const most = w * 0.92; if (k.measureText(t).width > most) { s *= most / k.measureText(t).width; k.font = `700 ${s}px Fredoka`; }
      const ly = (i - art.text.length + 1) * size * 0.88;
      k.strokeStyle = '#11131b'; k.lineWidth = s * 0.26; k.strokeText(t, 0, ly + s * 0.05); k.fillStyle = i ? art.color : '#fff'; k.fillText(t, 0, ly);
    });
    return c.toDataURL('image/jpeg', 0.88);
  };
  const out = { thumb: shoot(360, 360, 74), cover: shoot(800, 420, 84) };
  cast.forEach((p) => p.dispose()); lava?.dispose(); extra.removeFromParent(); view.dispose();
  engine.setSky('day'); engine.applyQuality();
  return out;
}

/** The grey room of blocks behind the avatar editor and the home page. */
export class Studio3D {
  constructor(scene) {
    const box = new THREE.BoxGeometry(0.98, 0.98, 0.98), n = 34, rows = 16, deep = 12;
    this.mesh = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), n * rows + n * deep);
    const m = new THREE.Matrix4(), c = new THREE.Color(), rnd = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return v - Math.floor(v); };
    let i = 0;
    const put = (x, y, z, shade) => { this.mesh.setMatrixAt(i, m.makeTranslation(x, y, z)); this.mesh.setColorAt(i++, c.setScalar(shade)); };
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < rows; y++) put(x - n / 2 + 0.5, y + 0.5, -4.5 + Math.floor(rnd(x, y) * 3) * 0.45, 0.13 + rnd(y, x) * 0.05);
      for (let z = 0; z < deep; z++) put(x - n / 2 + 0.5, -0.49, z - 4, 0.17 + rnd(x + 50, z) * 0.03);
    }
    this.mesh.receiveShadow = this.mesh.castShadow = true;
    scene.add(this.mesh);
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}
