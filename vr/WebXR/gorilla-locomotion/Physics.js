// Static triangle world standing in for the parts of UnityEngine.Physics that the locomotion uses:
// SphereCast, Raycast and sphere-vs-world depenetration, over a bounding volume hierarchy.
//
// Unity behaviours reproduced on purpose, because the locomotion relies on them:
//  * a SphereCast ignores any collider the sphere already overlaps at its start
//  * faces are one-sided: casts that start inside something do not hit it on the way out
//  * a cast with a zero direction hits nothing
import { Vec3 } from './Vec3.js';

const LEAF = 4;

export class PhysicsWorld {
  constructor() { this.colliders = []; this._tris = []; this._built = false; }

  /**
   * Add a static collider from world-space triangles (counter-clockwise = outside).
   * Use one collider per separate object, as you would in Unity.
   * @param positions flat [x,y,z, ...]
   * @param indices   optional flat triangle indices
   * @param options   { slipPercentage } is the port of Surface.cs; anything else is kept on the collider
   */
  addMesh(positions, indices, options = {}) {
    const collider = { id: this.colliders.length, slipPercentage: undefined, ...options };
    this.colliders.push(collider);
    const n = indices ? indices.length : positions.length / 3;
    for (let i = 0; i < n; i += 3) {
      const t = [];
      for (let j = 0; j < 3; j++) { const k = (indices ? indices[i + j] : i + j) * 3; t.push(positions[k], positions[k + 1], positions[k + 2]); }
      const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-10) continue; // degenerate
      t.push(nx / l, ny / l, nz / l, collider.id);
      this._tris.push(t);
    }
    this._built = false;
    return collider;
  }

  /** Axis-aligned box, optionally rotated by a quaternion. */
  addBox(center, size, options = {}, quat = null) {
    const p = [];
    for (let i = 0; i < 8; i++) {
      let v = new Vec3((i & 1 ? .5 : -.5) * size.x, (i & 2 ? .5 : -.5) * size.y, (i & 4 ? .5 : -.5) * size.z);
      if (quat) v = v.applyQuat(quat);
      p.push(v.x + center.x, v.y + center.y, v.z + center.z);
    }
    return this.addMesh(p, [0,2,3, 0,3,1, 4,5,7, 4,7,6, 0,4,6, 0,6,2, 1,3,7, 1,7,5, 0,1,5, 0,5,4, 2,6,7, 2,7,3], options);
  }

  /** Called lazily by the queries; call it yourself after loading to avoid a hitch. */
  build() {
    const src = this._tris, n = src.length;
    const order = [...Array(n).keys()];
    const lo = src.map(t => [0, 1, 2].map(a => Math.min(t[a], t[a + 3], t[a + 6])));
    const hi = src.map(t => [0, 1, 2].map(a => Math.max(t[a], t[a + 3], t[a + 6])));
    const boxes = [], meta = [];
    const node = (s, e) => {
      const id = meta.length; meta.push(null);
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = s; i < e; i++) for (let a = 0; a < 3; a++) {
        b[a] = Math.min(b[a], lo[order[i]][a]); b[a + 3] = Math.max(b[a + 3], hi[order[i]][a]);
      }
      boxes[id] = b;
      if (e - s <= LEAF) { meta[id] = [s, e, 1]; return id; }
      const d = [b[3] - b[0], b[4] - b[1], b[5] - b[2]], ax = d.indexOf(Math.max(...d));
      const part = order.slice(s, e).sort((p, q) => (lo[p][ax] + hi[p][ax]) - (lo[q][ax] + hi[q][ax]));
      for (let i = 0; i < part.length; i++) order[s + i] = part[i];
      const m = (s + e) >> 1, l = node(s, m), r = node(m, e);
      meta[id] = [l, r, 0];
      return id;
    };
    if (n) node(0, n);
    this._T = new Float64Array(n * 13);
    order.forEach((o, i) => this._T.set(src[o], i * 13));
    this._B = new Float64Array(boxes.flat());
    this._M = new Int32Array(meta.flat());
    this._stack = new Int32Array(128);
    this._built = true;
  }

  /** Calls visit(offsetIntoT) for triangles whose box touches the swept, r-expanded segment. visit may return a shorter max distance. */
  _sweep(o, d, max, r, visit) {
    if (!this._built) this.build();
    if (!this._M.length) return;
    const B = this._B, M = this._M, st = this._stack;
    const ix = 1 / d.x, iy = 1 / d.y, iz = 1 / d.z;
    let sp = 0; st[sp++] = 0;
    while (sp) {
      const id = st[--sp], b = id * 6;
      let t0 = 0, t1 = max, a, c;
      // NaN-safe slab test: a zero direction component only passes while inside the slab
      if (d.x !== 0) { a = (B[b] - r - o.x) * ix; c = (B[b + 3] + r - o.x) * ix; if (a > c) { const q = a; a = c; c = q; } if (a > t0) t0 = a; if (c < t1) t1 = c; }
      else if (o.x < B[b] - r || o.x > B[b + 3] + r) continue;
      if (d.y !== 0) { a = (B[b + 1] - r - o.y) * iy; c = (B[b + 4] + r - o.y) * iy; if (a > c) { const q = a; a = c; c = q; } if (a > t0) t0 = a; if (c < t1) t1 = c; }
      else if (o.y < B[b + 1] - r || o.y > B[b + 4] + r) continue;
      if (d.z !== 0) { a = (B[b + 2] - r - o.z) * iz; c = (B[b + 5] + r - o.z) * iz; if (a > c) { const q = a; a = c; c = q; } if (a > t0) t0 = a; if (c < t1) t1 = c; }
      else if (o.z < B[b + 2] - r || o.z > B[b + 5] + r) continue;
      if (t0 > t1) continue;
      const m = id * 3;
      if (M[m + 2]) { for (let i = M[m]; i < M[m + 1]; i++) { const nm = visit(i * 13); if (nm < max) max = nm; } }
      else { st[sp++] = M[m]; st[sp++] = M[m + 1]; }
    }
  }

  /** Physics.Raycast. Returns { point, normal, distance, collider } or null. */
  raycast(origin, direction, maxDistance) {
    const d = direction.normalized;
    if (d.dot(d) === 0 || !(maxDistance > 0)) return null;
    let best = maxDistance, hit = -1;
    const T = this._built ? this._T : (this.build(), this._T);
    this._sweep(origin, d, maxDistance, 0, k => {
      const dn = d.x * T[k + 9] + d.y * T[k + 10] + d.z * T[k + 11];
      if (dn >= 0) return best;
      const t = ((T[k] - origin.x) * T[k + 9] + (T[k + 1] - origin.y) * T[k + 10] + (T[k + 2] - origin.z) * T[k + 11]) / dn;
      if (t >= 0 && t <= best && inside(T, k, origin.x + d.x * t, origin.y + d.y * t, origin.z + d.z * t)) { best = t; hit = k; }
      return best;
    });
    if (hit < 0) return null;
    return { point: origin.add(d.mul(best)), normal: new Vec3(T[hit + 9], T[hit + 10], T[hit + 11]), distance: best, collider: this.colliders[T[hit + 12]] };
  }

  /** Physics.SphereCast. Returns { point, normal, distance, collider } or null. */
  sphereCast(origin, radius, direction, maxDistance) {
    const d = direction.normalized;
    if (d.dot(d) === 0 || !(maxDistance > 0)) return null;
    if (!this._built) this.build();
    const T = this._T, r2 = radius * radius, ignored = new Set(), cp = [0, 0, 0];
    this._sweep(origin, ZERO, 0, radius, k => {
      if (!ignored.has(T[k + 12])) {
        closest(T, k, origin.x, origin.y, origin.z, cp);
        const x = origin.x - cp[0], y = origin.y - cp[1], z = origin.z - cp[2];
        if (x * x + y * y + z * z < r2 - 1e-12) ignored.add(T[k + 12]);
      }
      return 0;
    });

    let best = maxDistance, col = -1, nx = 0, ny = 0, nz = 0;
    this._sweep(origin, d, maxDistance, radius, k => {
      if (ignored.has(T[k + 12])) return best;
      const tx = T[k + 9], ty = T[k + 10], tz = T[k + 11];
      const dn = d.x * tx + d.y * ty + d.z * tz;
      if (dn >= 0) return best;
      // flat of the triangle
      const dist = (origin.x - T[k]) * tx + (origin.y - T[k + 1]) * ty + (origin.z - T[k + 2]) * tz;
      if (dist > 0) {
        const t = Math.max(0, (dist - radius) / -dn);
        if (t > best) return best; // plane is the earliest any part of the triangle can be reached
        if (dist >= radius && inside(T, k, origin.x + d.x * t - tx * radius, origin.y + d.y * t - ty * radius, origin.z + d.z * t - tz * radius)) {
          best = t; col = T[k + 12]; nx = tx; ny = ty; nz = tz; return best;
        }
      }
      // rounded edges and corners
      for (let e = 0; e < 3; e++) {
        const a = k + e * 3, b = k + ((e + 1) % 3) * 3;
        const ex = T[b] - T[a], ey = T[b + 1] - T[a + 1], ez = T[b + 2] - T[a + 2];
        const ox = origin.x - T[a], oy = origin.y - T[a + 1], oz = origin.z - T[a + 2];
        const ee = ex * ex + ey * ey + ez * ez, ed = ex * d.x + ey * d.y + ez * d.z, eo = ex * ox + ey * oy + ez * oz;
        const od = ox * d.x + oy * d.y + oz * d.z, oo = ox * ox + oy * oy + oz * oz;
        // infinite cylinder around the edge
        const A = ee - ed * ed, Bq = ee * od - eo * ed, C = ee * (oo - r2) - eo * eo;
        let t = Infinity, s = 0;
        if (A > 1e-9 * ee) {
          const h = Bq * Bq - A * C;
          if (h >= 0) { const q = (-Bq - Math.sqrt(h)) / A, u = (eo + q * ed) / ee; if (q >= 0 && u >= 0 && u <= 1) { t = q; s = u; } }
        }
        // sphere at the first corner (each corner is the start of exactly one edge)
        const h2 = od * od - (oo - r2);
        if (h2 >= 0) { const q = -od - Math.sqrt(h2); if (q >= 0 && q < t) { t = q; s = 0; } }
        if (t < best) {
          const px = (ox + d.x * t - ex * s) / radius, py = (oy + d.y * t - ey * s) / radius, pz = (oz + d.z * t - ez * s) / radius;
          if (px * tx + py * ty + pz * tz >= -1e-4) { best = t; col = T[k + 12]; nx = px; ny = py; nz = pz; }
        }
      }
      return best;
    });
    if (col < 0) return null;
    const normal = new Vec3(nx, ny, nz);
    return { point: origin.add(d.mul(best)).sub(normal.mul(radius)), normal, distance: best, collider: this.colliders[col] };
  }

  /** Deepest one-sided contact of a sphere: { normal, depth } or null. */
  deepestContact(center, radius) {
    if (!this._built) this.build();
    const T = this._T, cp = [0, 0, 0];
    let depth = 1e-7, n = null;
    this._sweep(center, ZERO, 0, radius, k => {
      const side = (center.x - T[k]) * T[k + 9] + (center.y - T[k + 1]) * T[k + 10] + (center.z - T[k + 2]) * T[k + 11];
      if (side <= 0 || side >= radius) return 0;
      closest(T, k, center.x, center.y, center.z, cp);
      const x = center.x - cp[0], y = center.y - cp[1], z = center.z - cp[2], l = Math.hypot(x, y, z);
      if (l > 1e-9 && radius - l > depth) { depth = radius - l; n = new Vec3(x / l, y / l, z / l); }
      return 0;
    });
    return n && { normal: n, depth };
  }
}

const ZERO = new Vec3();

function inside(T, k, x, y, z) {
  for (let e = 0; e < 3; e++) {
    const a = k + e * 3, b = k + ((e + 1) % 3) * 3;
    const ex = T[b] - T[a], ey = T[b + 1] - T[a + 1], ez = T[b + 2] - T[a + 2];
    const px = x - T[a], py = y - T[a + 1], pz = z - T[a + 2];
    if ((ey * pz - ez * py) * T[k + 9] + (ez * px - ex * pz) * T[k + 10] + (ex * py - ey * px) * T[k + 11] < -1e-9) return false;
  }
  return true;
}

// Closest point on a triangle (Ericson, Real-Time Collision Detection 5.1.5)
function closest(T, k, x, y, z, out) {
  const ax = T[k], ay = T[k + 1], az = T[k + 2];
  const abx = T[k + 3] - ax, aby = T[k + 4] - ay, abz = T[k + 5] - az, acx = T[k + 6] - ax, acy = T[k + 7] - ay, acz = T[k + 8] - az;
  const set = (v, w) => { out[0] = ax + abx * v + acx * w; out[1] = ay + aby * v + acy * w; out[2] = az + abz * v + acz * w; };
  const apx = x - ax, apy = y - ay, apz = z - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return set(0, 0);
  const bpx = x - T[k + 3], bpy = y - T[k + 4], bpz = z - T[k + 5];
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return set(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return set(d1 / (d1 - d3), 0);
  const cpx = x - T[k + 6], cpy = y - T[k + 7], cpz = z - T[k + 8];
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return set(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return set(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return set(1 - w, w); }
  const s = 1 / (va + vb + vc);
  return set(vb * s, vc * s);
}
