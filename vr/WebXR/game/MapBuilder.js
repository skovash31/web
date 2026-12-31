// Shapes for building levels as plain data: no DOM, no three.js.
import { PhysicsWorld, Vec3 } from '../gorilla-locomotion/index.js';

export const V = (x, y, z) => new Vec3(x, y, z);
export function rng(seed) { let s = seed; return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s / 2147483647); }; }

const SPOTS = []; // weights of the three corners, kept just inside the edges
for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6 - i; j++) SPOTS.push([i, j, 6 - i - j].map(k => .01 + k / 6 * .97));

export class Builder {
  constructor() { this.air = []; this.lights = []; this.world = new PhysicsWorld(); this.batches = {}; }
  /** tris: flat positions. Adds a collider and, unless material is null, geometry to draw. */
  add(material, tris, options = {}, tile = 2) {
    this.world.addMesh(tris, null, { ...options, material });
    if (!material) return;
    const b = this.batches[material] ??= { positions: [], normals: [], uvs: [] };
    for (let i = 0; i < tris.length; i += 9) this._emit(b, V(...tris.slice(i, i + 3)), V(...tris.slice(i + 3, i + 6)), V(...tris.slice(i + 6, i + 9)), tile, options.edge);
  }
  _emit(b, p, q, r, tile, size = 1.35) { // split until small enough to carry baked light per vertex
    const e = [[p, q, r], [q, r, p], [r, p, q]].map(t => [t[0].sub(t[1]).magnitude, t]).sort((m, n) => n[0] - m[0])[0];
    if (e[0] > size) { const [a, c, o] = e[1], m = a.add(c).mul(.5); this._emit(b, a, m, o, tile, size); this._emit(b, m, c, o, tile, size); return; }
    const u = q.sub(p), v = r.sub(p);
    const n = V(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x).normalized;
    // skip what nobody can ever see: faces that do not look into a room, doorway or shaft
    // tested at points all over the triangle, because one that is only partly in a room still has to be drawn
    const seen = SPOTS.some(([a, b, c]) => { const x = p.x * a + q.x * b + r.x * c + n.x * .03, y = p.y * a + q.y * b + r.y * c + n.y * .03, z = p.z * a + q.z * b + r.z * c + n.z * .03;
      return this.air.some(o => x > o[0] && y > o[1] && z > o[2] && x < o[3] && y < o[4] && z < o[5]); });
    if (!seen) return;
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
  /** Open space, x0 y0 z0 to x1 y1 z1. Only surfaces facing one of these are drawn. */
  room(...bounds) { this.air.push(bounds); }
  light(x, y, z, color, power) { this.lights.push({ p: V(x, y, z), color, power }); }
  /** Box from its corners. */
  slab(material, x0, y0, z0, x1, y1, z1, options, tile) { this.box(material, V((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), V(x1 - x0, y1 - y0, z1 - z0), options, tile); }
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
