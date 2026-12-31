// Turns map data plus baked light into three.js meshes: one draw call per material.
import * as T from 'three';
import { rng } from './MapBuilder.js';

const PALETTE = { // base colour, speckle strength, pattern
  tile: ['#8d959c', .09, 'tiles'], plaster: ['#c9ccca', .06, 'stains'], concrete: ['#83817c', .1, 'stains'], dirt: ['#6e6154', .15, 'speckle'],
  steel: ['#4b525c', .08, 'speckle'], metal: ['#4a5361', .05, 'speckle'], rust: ['#7a5444', .17, 'stains'], grate: ['#6b7076', .05, 'grate'],
  crate: ['#93693f', .1, 'plank'], locker: ['#3f5f93', .05, 'locker'], hazard: ['#d9a92a', .05, 'hazard'],
  drumYellow: ['#b8922c', .11, 'stains'], drumBlue: ['#33589c', .1, 'stains'], drumRed: ['#9c3a30', .1, 'stains'], aqua: ['#62c2ae', .05, 'aqua'], slide: ['#d8ecec', .04, 'speckle'],
};
const GLOW = { glowWhite: '#f2f8ff', glowWarm: '#ffe6b8', glowRed: '#ff3a24', glowGreen: '#4dff9a' };
export const DARK = '#0b0f14';

function texture(name) { // 32 px, crisp pixels
  const [base, strength, pattern] = PALETTE[name], S = 32, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), R = rng(name.length * 977 + name.charCodeAt(0)), col = new T.Color(base).convertLinearToSRGB(), rows = Array.from({ length: S }, () => R(-1, 1));
  const blots = Array.from({ length: 9 }, () => [R(0, S), R(0, S), R(3, 8), R(-1, 1)]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let k = R(-1, 1), dark = 1;
    if (pattern === 'stains') { k *= .5; for (const [bx, by, r, v] of blots) { const dx = Math.min(Math.abs(x - bx), S - Math.abs(x - bx)), dy = Math.min(Math.abs(y - by), S - Math.abs(y - by)); if (Math.hypot(dx, dy * .6) < r) k += v * .8; } }
    if (pattern === 'tiles' && (x % 16 === 0 || y % 16 === 0)) dark = .55;
    if (pattern === 'aqua' && (x % 8 === 0 || y % 8 === 0)) dark = .42;
    if (pattern === 'grate') dark = x % 4 === 0 || y % 4 === 0 ? 1 : .35;
    if (pattern === 'plank') { k = k * .4 + rows[y >> 3]; if (y % 8 === 0) dark = .55; if (x < 3 || x > 28) dark *= .8; }
    if (pattern === 'locker') { if (x < 2 || x > 29) dark = .5; else if (y > 22 && y < 29 && y % 2 && x > 8 && x < 24) dark = .55; }
    if (pattern === 'hazard' && (x + y) % 16 < 8) dark = .16;
    const m = (1 + k * strength) * dark;
    g.fillStyle = `rgb(${[col.r, col.g, col.b].map(v => Math.round(Math.min(1, v * m) * 255)).join()})`; g.fillRect(x, y, 1, 1);
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.NearestFilter; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

export function mapView(map, light) {
  const group = new T.Group(); let at = 0;
  const total = Object.values(map.batches).reduce((s, b) => s + b.positions.length / 3, 0), baked = light && light.length === total * 3;
  if (!baked) console.warn('map-light.bin does not match the map; run: node tools/bake-map.js');
  for (const name of Object.keys(map.batches).sort()) {
    const { positions, uvs } = map.batches[name], n = positions.length / 3, g = new T.BufferGeometry(); let material;
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    if (GLOW[name]) { material = new T.MeshBasicMaterial({ color: GLOW[name] }); at += n * 3; }
    else {
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < colors.length; i++) colors[i] = baked ? (light[at++] / 255) ** 2 * 2 : .5;
      g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); g.setAttribute('color', new T.BufferAttribute(colors, 3));
      material = new T.MeshBasicMaterial({ map: texture(name), vertexColors: true });
    }
    const m = new T.Mesh(g, material); m.matrixAutoUpdate = false; m.name = name; group.add(m);
  }
  const w = map.water, water = new T.Mesh(new T.PlaneGeometry(w.x1 - w.x0, w.z1 - w.z0), new T.MeshBasicMaterial({ color: '#2f9fc4', transparent: true, opacity: .62, depthWrite: false }));
  water.rotation.x = -Math.PI / 2; water.position.set((w.x0 + w.x1) / 2, w.y, (w.z0 + w.z1) / 2); group.add(water);
  return { group, background: new T.Color(DARK), fog: new T.Fog(new T.Color(DARK), 9, 46) };
}

/** Text panel on a canvas, for signs. */
export function textPanel(w, h, px, draw) {
  const c = document.createElement('canvas'); c.width = w * px; c.height = h * px;
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t }));
  m.redraw = d => { (d || draw)(c.getContext('2d'), c.width, c.height); t.needsUpdate = true; }; m.redraw();
  return m;
}
