// Collision world: immutable map parts + doors + editable blocks.
import { BLOCKS, blockBox, cellKey } from './blocks.js';
import { BOUNDS } from './constants.js';

const CELL = 8;
const hashKey = (x, z) => (x + 512) * 1024 + (z + 512);

export class World {
  constructor(map) {
    this.map = map;
    this.blocks = new Map();       // key -> {x,y,z,t,c,x0..z1,kind,solid}
    this.grid = new Map();
    this.statics = [];
    this.doors = map.doors.map((d, id) => ({ ...d, id, solid: true, open: false }));
    for (const p of map.parts) if (p.solid) this.#addStatic(p);
    for (const d of this.doors) this.#addStatic(d);
    this.out = [];
    this.stamp = 0;
  }

  #addStatic(b) {
    b = b.open === undefined ? { ...b } : b;
    b.mark = 0;
    this.statics.push(b);
    for (let x = Math.floor(b.x0 / CELL); x <= Math.floor(b.x1 / CELL); x++)
      for (let z = Math.floor(b.z0 / CELL); z <= Math.floor(b.z1 / CELL); z++) {
        const k = hashKey(x, z);
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(b);
      }
  }

  static inBounds(x, y, z) {
    return x >= BOUNDS.min && x <= BOUNDS.max && z >= BOUNDS.min && z <= BOUNDS.max && y >= BOUNDS.minY && y <= BOUNDS.maxY;
  }

  getBlock(x, y, z) {
    return World.inBounds(x, y, z) ? this.blocks.get(cellKey(x, y, z)) : undefined;
  }

  setBlock(x, y, z, t, c = 0) {
    const k = cellKey(x, y, z);
    if (t < 0) { this.blocks.delete(k); return null; }
    const def = BLOCKS[t], b = blockBox(t);
    const block = {
      x, y, z, t, c, kind: def.kind, solid: def.solid !== false,
      x0: x + b[0], y0: y + b[1], z0: z + b[2], x1: x + b[3], y1: y + b[4], z1: z + b[5],
    };
    this.blocks.set(k, block);
    return block;
  }

  /** Solid boxes overlapping the region. The returned array is reused between calls. */
  query(x0, y0, z0, x1, y1, z1) {
    const out = this.out, stamp = ++this.stamp;
    out.length = 0;
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++)
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const list = this.grid.get(hashKey(gx, gz));
        if (!list) continue;
        for (const b of list) {
          if (b.mark === stamp || b.open) continue;
          b.mark = stamp;
          if (b.x1 > x0 && b.x0 < x1 && b.y1 > y0 && b.y0 < y1 && b.z1 > z0 && b.z0 < z1) out.push(b);
        }
      }
    if (this.blocks.size)
      for (let y = Math.floor(y0); y <= Math.floor(y1); y++)
        for (let x = Math.floor(x0); x <= Math.floor(x1); x++)
          for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
            const b = this.getBlock(x, y, z);
            if (b && b.solid && b.x1 > x0 && b.x0 < x1 && b.y1 > y0 && b.y0 < y1 && b.z1 > z0 && b.z0 < z1) out.push(b);
          }
    return out;
  }

  /** True when a cell is mostly inside map geometry (thin floors and kerbs do not count). */
  cellBlocked(x, y, z) {
    const m = 0.25;
    for (const b of this.query(x + m, y + m, z + m, x + 1 - m, y + 1 - m, z + 1 - m)) if (b.t === undefined) return true;
    return false;
  }

  raycast(ox, oy, oz, dx, dy, dz, max, { coins = false } = {}) {
    let best = null, bestT = max;
    const test = (b) => {
      let t0 = 0, t1 = bestT, axis = -1;
      const o = [ox, oy, oz], d = [dx, dy, dz], lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
      for (let i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return; continue; }
        let a = (lo[i] - o[i]) / d[i], c = (hi[i] - o[i]) / d[i];
        if (a > c) [a, c] = [c, a];
        if (a > t0) { t0 = a; axis = i; }
        if (c < t1) t1 = c;
        if (t0 > t1) return;
      }
      if (axis < 0 || t0 >= bestT) return;   // origin inside the box: ignore it
      bestT = t0;
      const n = [0, 0, 0];
      n[axis] = d[axis] > 0 ? -1 : 1;
      best = { t: t0, n, box: b };
    };
    for (const b of this.statics) if (!b.open) test(b);
    if (this.blocks.size) {               // walk the block grid
      let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
      const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
      const ix = sx ? Math.abs(1 / dx) : Infinity, iy = sy ? Math.abs(1 / dy) : Infinity, iz = sz ? Math.abs(1 / dz) : Infinity;
      let tx = sx ? (sx > 0 ? x + 1 - ox : ox - x) * ix : Infinity;
      let ty = sy ? (sy > 0 ? y + 1 - oy : oy - y) * iy : Infinity;
      let tz = sz ? (sz > 0 ? z + 1 - oz : oz - z) * iz : Infinity;
      for (let t = 0; t <= bestT;) {
        const b = this.getBlock(x, y, z);
        if (b && (b.solid || coins)) test(b);
        if (tx < ty && tx < tz) { x += sx; t = tx; tx += ix; } else if (ty < tz) { y += sy; t = ty; ty += iy; } else { z += sz; t = tz; tz += iz; }
      }
    }
    if (best) best.p = [ox + dx * bestT, oy + dy * bestT, oz + dz * bestT];
    return best;
  }

  /** Flat [x,y,z,type,color,...] list used on the wire and in save files. */
  serialize() {
    const out = [];
    for (const b of this.blocks.values()) out.push(b.x, b.y, b.z, b.t, b.c);
    return out;
  }
  load(flat) {
    this.blocks.clear();
    for (let i = 0; i + 4 < flat.length; i += 5) this.setBlock(flat[i], flat[i + 1], flat[i + 2], flat[i + 3], flat[i + 4]);
  }
}
