// The level as plain data: no DOM, no three.js. Used by the game and by tools/bake-map.js.
// Every solid is both what you see and what you touch.
import { PhysicsWorld, Vec3 } from '../gorilla-locomotion/index.js';

const V = (x, y, z) => new Vec3(x, y, z);
export const SPAWN = { position: V(0, 1.1, 20.6), yaw: 0 };
export const COMPUTER = { position: V(3.05, 0.15, 19.4), yaw: -Math.PI / 2 };
export const BOARD = { position: V(-3.33, 1.35, 19.6), yaw: Math.PI / 2 };
export const SUN = V(-0.5, 0.62, -0.42).normalized;
const RADIUS = 29;

export function rng(seed) { let s = seed; return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s / 2147483647); }; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = 0.55 * Math.sin(x * 0.21 + 1) * Math.cos(z * 0.17) + 0.3 * Math.sin(x * 0.43 + z * 0.31);
  h += 1.5 * Math.exp(-((x + 9) ** 2 + (z + 12) ** 2) / 40);       // knoll
  h -= 1.3 * Math.exp(-((x - 6) ** 2 + (z - 2) ** 2) / 30);         // hollow
  h *= smooth(3, 9, Math.hypot(x * 1.1, Math.max(0, Math.abs(z - 21) - 3))); // flat around the hut
  return h + 3.2 * smooth(25, 31, r) * smooth(5, 9, Math.hypot(x, z - 24)); // banks up to the cliffs
}

class Builder {
  constructor() { this.world = new PhysicsWorld(); this.batches = {}; }
  /** tris: flat positions. Adds a collider and, unless material is null, geometry to draw. */
  add(material, tris, options = {}, tile = 2) {
    this.world.addMesh(tris, null, { ...options, material });
    if (!material) return;
    const b = this.batches[material] ??= { positions: [], normals: [], uvs: [] };
    for (let i = 0; i < tris.length; i += 9) this._emit(b, V(...tris.slice(i, i + 3)), V(...tris.slice(i + 3, i + 6)), V(...tris.slice(i + 6, i + 9)), tile);
  }
  _emit(b, p, q, r, tile) { // split until small enough to carry baked light per vertex
    const e = [[p, q, r], [q, r, p], [r, p, q]].map(t => [t[0].sub(t[1]).magnitude, t]).sort((m, n) => n[0] - m[0])[0];
    if (e[0] > (tile > 2 ? 2.8 : 1.7)) { const [a, c, o] = e[1], m = a.add(c).mul(.5); this._emit(b, a, m, o, tile); this._emit(b, m, c, o, tile); return; }
    const u = q.sub(p), v = r.sub(p);
    const n = V(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x).normalized;
    // skip what nobody can ever see: buried faces and the far side of the cliffs
    const c = p.add(q).add(r).mul(1 / 3), rad = Math.hypot(c.x, c.z);
    if (rad > RADIUS + 1.5 && (c.x * n.x + c.z * n.z) / rad > .25) return;
    if (rad < RADIUS + 4 && [p, q, r].every(w => w.y < groundHeight(w.x, w.z) - .15)) return;
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (const w of [p, q, r]) {
      b.positions.push(w.x, w.y, w.z); b.normals.push(n.x, n.y, n.z);
      if (ay >= ax && ay >= az) b.uvs.push(w.x / tile, w.z / tile); else if (ax >= az) b.uvs.push(w.z / tile, w.y / tile); else b.uvs.push(w.x / tile, w.y / tile);
    }
  }
  /** Triangles over points around a common centre, wound outward. */
  _convex(material, pts, faces, options, tile) {
    const c = pts.reduce((s, p) => s.add(p), V(0, 0, 0)).mul(1 / pts.length), out = [];
    for (const f of faces) for (let i = 1; i + 1 < f.length; i++) {
      let [a, b, d] = [pts[f[0]], pts[f[i]], pts[f[i + 1]]]; const u = b.sub(a), v = d.sub(a);
      if (V(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x).dot(a.add(b).add(d).mul(1 / 3).sub(c)) < 0) [b, d] = [d, b];
      out.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
    }
    this.add(material, out, options, tile);
  }
  /** Box with yaw then pitch/roll, radians. */
  box(material, center, size, { yaw = 0, pitch = 0, roll = 0, ...options } = {}, tile) {
    const pts = [];
    for (let i = 0; i < 8; i++) {
      let p = V((i & 1 ? .5 : -.5) * size.x, (i & 2 ? .5 : -.5) * size.y, (i & 4 ? .5 : -.5) * size.z);
      p = V(p.x * Math.cos(roll) - p.y * Math.sin(roll), p.x * Math.sin(roll) + p.y * Math.cos(roll), p.z);
      p = V(p.x, p.y * Math.cos(pitch) - p.z * Math.sin(pitch), p.y * Math.sin(pitch) + p.z * Math.cos(pitch));
      pts.push(p.rotateY(yaw).add(center));
    }
    this._convex(material, pts, [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]], options, tile);
  }
  tube(material, a, b, ra, rb, sides, options, tile) {
    const d = b.sub(a).normalized, s = (Math.abs(d.y) < .9 ? V(0, 1, 0) : V(1, 0, 0)).projectOnPlane(d).normalized;
    const t = V(d.y * s.z - d.z * s.y, d.z * s.x - d.x * s.z, d.x * s.y - d.y * s.x), pts = [], faces = [[], []];
    for (let i = 0; i < sides; i++) {
      const k = i / sides * Math.PI * 2, o = s.mul(Math.cos(k)).add(t.mul(Math.sin(k)));
      pts.push(a.add(o.mul(ra)), b.add(o.mul(rb))); faces[0].push(i * 2); faces[1].push(i * 2 + 1);
      const j = (i + 1) % sides; faces.push([i * 2, j * 2, j * 2 + 1, i * 2 + 1]);
    }
    this._convex(material, pts, faces, options, tile);
  }
  /** Lumpy low-poly ball from a once-subdivided icosahedron. */
  blob(material, center, radii, rand, rough = .12, options, tile) {
    const g = (1 + Math.sqrt(5)) / 2;
    const pts = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(p => V(...p).normalized);
    const base = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const mids = {}, mid = (a, b) => mids[a < b ? a + '_' + b : b + '_' + a] ??= pts.push(pts[a].add(pts[b]).normalized) - 1;
    const faces = base.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]; });
    const spin = rand(0, 6.28);
    this._convex(material, pts.map(p => { const k = 1 + rand(-rough, rough), q = p.rotateY(spin); return V(q.x * radii.x * k, q.y * radii.y * k, q.z * radii.z * k).add(center); }), faces, options, tile);
  }
}

export function buildMap() {
  const b = new Builder(), R = rng(4242), g = groundHeight;

  // ground, in 1 m cells; one collider, like a Unity terrain
  const N = 34, tris = [];
  for (let x = -N; x < N; x++) for (let z = -N; z < N; z++) {
    if (Math.hypot(x + .5, z + .5) > N) continue;
    const p = (i, j) => [i, g(i, j), j];
    tris.push(...p(x, z), ...p(x, z + 1), ...p(x + 1, z), ...p(x + 1, z), ...p(x, z + 1), ...p(x + 1, z + 1));
  }
  b.add('grass', tris);

  // ring of cliffs, then an unseen wall and lid so nobody leaves
  for (let i = 0; i < 34; i++) {
    const a = i / 34 * Math.PI * 2 + R(-.03, .03), r = RADIUS + 2.4 + R(-.6, .8), h = R(9, 15), x = Math.sin(a) * r, z = Math.cos(a) * r;
    b.box('rock', V(x, h / 2 - 1, z), V(R(5.6, 7), h + 4, R(3, 5)), { yaw: a + R(-.2, .2), pitch: R(-.08, .04), roll: R(-.05, .05) }, 3);
    if (i % 3 === 0 && Math.abs(x) + Math.abs(z - RADIUS) > 14) b.box('rock', V(x * .9, h * .3, z * .9), V(R(2.5, 4), h * .6 + 2, R(2, 3)), { yaw: a + R(-.4, .4), roll: R(-.1, .1) }, 3);
  }
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; b.box(null, V(Math.sin(a) * 33.5, 24, Math.cos(a) * 33.5), V(15, 60, 2), { yaw: a }); }
  b.box(null, V(0, 34, 0), V(80, 2, 80));

  // spawn hut, open towards the forest (-z)
  b.box('plank', V(0, -.1, 20.3), V(7.6, .5, 6.6));
  b.box('plank', V(0, 1.7, 23.4), V(7.6, 3.6, .3));
  for (const s of [-1, 1]) {
    b.box('plank', V(s * 3.65, 1.7, 20.3), V(.3, 3.6, 6.5));
    b.box('bark', V(s * 3.55, 1.7, 17), V(.45, 3.7, .45));
    b.box('plank', V(s * 2.1, 3.95, 20.1), V(4.7, .22, 7.8), { roll: -s * .22 });
  }
  b.box('bark', V(0, 3.4, 17), V(7.3, .3, .3));
  b.box('plank', V(0, -.28, 16.4), V(3, .5, 1.6), { pitch: .12 });

  // the computer's desk and screen are solid; what is on them comes from Computer.js
  const c = COMPUTER, at = (x, y, z) => V(x, y, z).rotateY(c.yaw).add(c.position);
  b.box('metal', at(0, .14, -.1), V(1.5, .28, .5), { yaw: c.yaw }, 1);
  b.box('metal', at(0, .27, .06), V(1.5, .1, .56), { yaw: c.yaw, pitch: .55 }, 1);
  b.box('metal', at(0, .92, -.27), V(1.3, .9, .2), { yaw: c.yaw }, 1);

  // trees
  const trees = [];
  for (let tries = 0; trees.length < 19 && tries < 4000; tries++) {
    const x = R(-24, 24), z = R(-24, 22);
    if (Math.hypot(x, z) > 24 || (Math.abs(x) < 6.5 && z > 11) || Math.hypot(x + 12, z - 5) < 5 || Math.hypot(x - 13, z + 9) < 5) continue;
    if (trees.some(t => Math.hypot(t.x - x, t.z - z) < 5.4)) continue;
    const y = g(x, z), h = R(8.5, 13), r = R(.42, .72), top = V(x + R(-.9, .9), y + h, z + R(-.9, .9)), base = V(x, y - 1, z);
    trees.push({ x, y, z, h, r, top });
    b.tube('bark', base, top, r * 1.25, r * .7, 9);
    const n = 3 + Math.floor(R(0, 3)); let a = R(0, 6.28);
    for (let i = 0; i < n; i++) {
      const k = .3 + .55 * (i + R(0, .5)) / n, from = base.add(top.sub(base).mul(k)); a += 2.4 + R(-.4, .4);
      const len = R(1.9, 3.4), to = from.add(V(Math.sin(a) * len, R(.5, 1.3), Math.cos(a) * len));
      b.tube('bark', from, to, .24, .15, 6);
      if (i % 2) b.blob('leaf', to.add(V(0, .3, 0)), V(R(1, 1.5), R(.5, .7), R(1, 1.5)), R);
    }
    b.blob('leaf', top, V(R(2.4, 3.2), R(1, 1.5), R(2.4, 3.2)), R);
  }

  // treetop decks and the bridges between them
  const decks = trees.filter(t => Math.hypot(t.x, t.z) < 17).slice(0, 5).map(t => ({ ...t, deck: V(t.x, t.y + 4.6, t.z) }));
  for (const d of decks) {
    b.box('plank', d.deck, V(3.2, .22, 3.2), { yaw: .4 });
    for (const s of [-1, 1]) b.tube('bark', V(d.x, d.deck.y - 1.5, d.z), d.deck.add(V(s * 1.2, -.1, s * .8)), .1, .1, 5);
  }
  for (let i = 0; i + 1 < decks.length; i++) {
    const near = decks.slice(i + 1).sort((m, n) => m.deck.sub(decks[i].deck).magnitude - n.deck.sub(decks[i].deck).magnitude)[0];
    const p = decks[i].deck, q = near.deck, d = q.sub(p), len = d.magnitude; if (len > 15) continue;
    b.box('plank', p.add(q).mul(.5).add(V(0, .06, 0)), V(.7, .14, len), { yaw: Math.atan2(d.x, d.z), pitch: -Math.asin(d.y / len) });
  }

  // squeeze-climb: two slabs you can shimmy up between
  for (const s of [-1, 1]) b.box('rock', V(-12 + s * 1.05, 3.4 + g(-12, 5), 5), V(1.2, 8.4, 3), { roll: s * .02 }, 3);
  b.box('plank', V(-12, 7.8 + g(-12, 5), 3.1), V(3.4, .25, 1.4));

  // ice slide: the port's slippery surface
  const iy = g(13, -9);
  b.box('rock', V(13, iy + 1.5, -13.4), V(3.6, 5.6, 3), {}, 3);
  b.box('ice', V(13, iy + 2, -8.2), V(2.4, .4, 9.2), { pitch: .46, slipPercentage: 1 });

  // boulders
  for (let i = 0, tries = 0; i < 17 && tries < 900; tries++) {
    const x = R(-23, 23), z = R(-23, 20), s = R(.6, 1.9);
    if (Math.hypot(x, z) > 23 || (Math.abs(x) < 5 && z > 12) || trees.some(t => Math.hypot(t.x - x, t.z - z) < s + 1.2) || Math.hypot(x + 12, z - 5) < 3.5 || Math.hypot(x - 13, z + 9) < 6) continue;
    b.blob('rock', V(x, g(x, z) + s * .2, z), V(s, s * R(.7, 1.1), s * R(.8, 1.2)), R, .14, {}, 3); i++;
  }
  // stump in the middle
  b.tube('bark', V(0, g(0, 0) - .5, 0), V(0, g(0, 0) + .8, 0), 1.7, 1.45, 12);
  return b;
}
