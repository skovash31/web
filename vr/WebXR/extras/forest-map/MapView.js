// Turns map data plus baked light into three.js meshes: one draw call per material.
import * as T from 'three';
import { SUN, rng } from './MapData.js';

const PALETTE = { // base colour, speckle strength, pattern
  grass: ['#7fa048', .16, 'speckle'], rock: ['#a08c80', .1, 'strata'], bark: ['#8a5f42', .16, 'grain'], plank: ['#c08d56', .1, 'plank'],
  leaf: ['#4f8f56', .2, 'speckle'], ice: ['#c4ecf4', .05, 'speckle'], metal: ['#565c74', .05, 'speckle'],
};
const SKY_TOP = new T.Color('#4a7fb5'), SKY_LOW = new T.Color('#f3cf9f'), SUN_LIGHT = new T.Color('#ffd9a0').multiplyScalar(1.15), SHADE = new T.Color('#6d82b8').multiplyScalar(.78), BOUNCE = new T.Color('#8a7a50').multiplyScalar(.45);

function texture(name) { // 32 px over 2 m, crisp pixels
  const [base, strength, pattern] = PALETTE[name], S = 32, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), R = rng(name.length * 977 + name.charCodeAt(0)), col = new T.Color(base).convertLinearToSRGB(), rows = Array.from({ length: S }, () => R(-1, 1)), cols = Array.from({ length: S }, () => R(-1, 1));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let k = R(-1, 1);
    if (pattern === 'grain') k = k * .35 + cols[x] * .8;
    if (pattern === 'strata') k = k * .5 + rows[y >> 1] * .7;
    if (pattern === 'plank') k = y % 8 === 0 ? -3.2 : k * .35 + rows[y >> 3] + (x === (y >> 3) * 11 % 32 ? -2 : 0);
    const m = 1 + k * strength;
    g.fillStyle = `rgb(${[col.r, col.g, col.b].map(v => Math.round(Math.min(1, v * m) * 255)).join()})`; g.fillRect(x, y, 1, 1);
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.NearestFilter; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

export function mapView(map, light) {
  const group = new T.Group(); let at = 0;
  const total = Object.values(map.batches).reduce((s, b) => s + b.positions.length / 3, 0);
  const baked = light && light.length === total * 2;
  if (!baked) console.warn('map-light.bin does not match the map; run: node tools/bake-map.js');
  for (const name of Object.keys(map.batches).sort()) {
    const { positions, normals, uvs } = map.batches[name], n = positions.length / 3, colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const nx = normals[i * 3], ny = normals[i * 3 + 1], nz = normals[i * 3 + 2];
      const sun = (baked ? light[at++] / 255 : 1) * Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z), sky = baked ? light[at++] / 255 : .8;
      const s = (.24 + .76 * sky) * (.72 + .28 * ny), b = Math.max(0, -ny * .5 + .5) * (.25 + .75 * sky);
      ['r', 'g', 'b'].forEach((k, j) => { colors[i * 3 + j] = SUN_LIGHT[k] * sun + SHADE[k] * s + BOUNCE[k] * b * .5; });
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); g.setAttribute('color', new T.BufferAttribute(colors, 3));
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ map: texture(name), vertexColors: true })); m.matrixAutoUpdate = false; m.name = name; group.add(m);
  }
  const sky = new T.Mesh(new T.SphereGeometry(150, 24, 12), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: SKY_TOP }, b: { value: SKY_LOW }, s: { value: new T.Vector3(SUN.x, SUN.y, SUN.z) } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 a, b, s; void main(){ vec3 n = normalize(d); float h = clamp(n.y, 0., 1.);
      vec3 c = mix(b, a, pow(h, .55)); float k = max(0., dot(n, s)); c += vec3(1., .75, .4) * (smoothstep(.9965, .998, k) + .35 * pow(k, 24.)); gl_FragColor = vec4(c, 1.); #include <colorspace_fragment> }`.replace('#include', '\n#include').replace('> }', '>\n}'),
  }));
  sky.renderOrder = -1; group.add(sky);
  return { group, fog: new T.Fog(new T.Color('#d9c6a4'), 30, 130) };
}

/** Text panel on a canvas, for signs. */
export function textPanel(w, h, px, draw) {
  const c = document.createElement('canvas'); c.width = w * px; c.height = h * px;
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t }));
  m.redraw = d => { (d || draw)(c.getContext('2d'), c.width, c.height); t.needsUpdate = true; }; m.redraw();
  return m;
}
