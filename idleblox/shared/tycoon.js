// Block Tycoon: plots, what can be bought, and the blocks each purchase builds.
import { BLOCK_ID as B, cellKey } from './blocks.js';

export const PLOTS = [-34, 0, 34].flatMap((cx) => [1, -1].map((dir) => ({ cx, dir })));
export const COLLECT = [7, 13], CLAIM = [0, 1], LINE_V = 18, LINE_END = 6;
export const PRICE_GROWTH = 1.6;           // prices per rebirth; income doubles
/** Plot coordinates (u across, v away from the street) to a world cell. */
export const cellAt = (n, u, v) => { const p = PLOTS[n]; return [p.cx + u, p.dir > 0 ? 14 + v : -15 - v]; };
export const spotAt = (n, u, v) => { const [x, z] = cellAt(n, u, v); return [x + 0.5, z + 0.5]; };

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const dropper = (u, color, big) => (put) => {
  for (const y of range(0, 3)) put(u, y, 21, y === 1 && big ? B.NEON : B.BLOCK, color);
  put(u, 3, 20, B.BLOCK, color); put(u, 3, 19, B.BLOCK, 3); if (big) put(u, 4, 21, B.NEON, 11);
};
const arch = (u, color) => (put) => { for (const y of range(0, 2)) { put(u, y, 17, B.BLOCK, 3); put(u, y, 19, B.BLOCK, 3); } for (const v of [17, 18, 19]) put(u, 3, v, B.NEON, color); };
const D = (id, name, price, rate, u, need, color, big) => ({ id, name, price, rate, u, need, color, pad: [u, 15], build: dropper(u, color, big) });

export const ITEMS = [
  D('d1', 'Dropper', 0, 4, -9, [], 2),
  D('d2', 'Second dropper', 60, 6, -6, ['d1'], 18),
  { id: 'walls', name: 'Brick walls', price: 120, need: ['d2'], pad: [-8, 9], build: (put) => { for (const y of range(0, 3)) { for (const v of range(0, 23)) for (const u of [-12, 11]) put(u, y, v, v % 6 === 3 && (y === 1 || y === 2) ? B.GLASS : B.BRICK, 7); for (const u of range(-11, 10)) put(u, y, 23, B.BRICK, 7); } } },
  D('d3', 'Fast dropper', 250, 14, -3, ['d2'], 13),
  { id: 'front', name: 'Shop front', price: 400, need: ['walls'], pad: [-4, 9], build: (put) => { for (const u of range(-11, 10)) for (const y of range(0, 3)) { if (u > -3 && u < 3 && y < 3) continue; put(u, y, 0, y === 3 ? B.BLOCK : y ? B.GLASS : B.BRICK, y === 3 ? 8 : 7); } } },
  { id: 'up1', name: 'Polisher: x1.5', price: 500, mult: 1.5, need: ['d3'], pad: [3, 11], build: arch(4, 16) },
  D('d4', 'Mega dropper', 1200, 40, 0, ['up1'], 21, true),
  { id: 'floor2', name: 'Upstairs', price: 1500, need: ['front', 'd4'], pad: [0, 9], build: (put) => {
    for (const u of range(-12, 11)) for (const v of range(0, 12)) put(u, 4, v, u === -12 || u === 11 || v === 0 ? B.PLANKS : B.SLAB, 6);
    for (const i of range(0, 8)) for (const u of [-11, -10]) put(u, i >> 1, 21 - i, i % 2 ? B.PLANKS : B.SLAB, 6);
  } },
  { id: 'garden', name: 'Front garden', price: 2000, need: ['front'], pad: [4, 6], build: (put) => { for (const u of [...range(-12, -4), ...range(4, 11)]) put(u, 0, -2, B.HEDGE, 14); for (const u of [-4, 4]) { put(u, 1, -2, B.PILLAR, 0); put(u, 2, -2, B.NEON, 12); } } },
  { id: 'up2', name: 'Gold plater: x2', price: 3000, mult: 2, need: ['d4'], pad: [6, 11], build: arch(5, 11) },
  { id: 'walls2', name: 'Upstairs walls', price: 5000, need: ['floor2'], pad: [-4, 6], build: (put) => { for (const y of range(5, 7)) { for (const u of range(-12, 11)) put(u, y, 0, y === 6 && (u + 12) % 4 ? B.GLASS : B.BRICK, 0); for (const v of range(1, 12)) for (const u of [-12, 11]) put(u, y, v, y === 6 && v % 4 ? B.GLASS : B.BRICK, 0); } } },
  D('d5', 'Diamond dropper', 6000, 120, 3, ['up2'], 17, true),
  { id: 'roof', name: 'Roof and sign', price: 9000, need: ['walls2'], pad: [0, 6], build: (put) => { for (const u of range(-12, 11)) for (const v of range(0, 12)) put(u, 8, v, B.BLOCK, 8); for (const u of range(-5, 4)) for (const y of [9, 10]) put(u, y, 0, B.NEON, y === 9 ? 11 : 10); } },
  { id: 'statue', name: 'Golden statue', price: 25000, need: ['roof', 'd5'], pad: [5, 3], build: (put) => { for (const u of range(7, 9)) for (const v of range(4, 6)) put(u, 0, v, B.TILE, 0); for (const u of [7, 9]) put(u, 2, 5, B.NEON, 11); put(8, 1, 5, B.NEON, 11); put(8, 2, 5, B.NEON, 11); put(8, 3, 5, B.NEON, 11); } },
  { id: 'rebirth', name: 'REBIRTH: double income', price: 50000, need: ['statue'], pad: [-1, 12] },
];
export const itemById = (id) => ITEMS.find((i) => i.id === id);
export const priceOf = (it, rebirths) => Math.round(it.price * PRICE_GROWTH ** rebirths);
export const available = (owned) => ITEMS.filter((i) => !owned.includes(i.id) && i.need.every((n) => owned.includes(n)));
export const income = (ty) => { let r = 0, m = 2 ** ty.rebirths; for (const id of ty.owned) { const i = itemById(id); r += i.rate || 0; m *= i.mult || 1; } return r * m; };

/** Blocks of one purchase ('base' is the conveyor every plot starts with), as a flat cell list. */
export function cellsFor(n, id) {
  const out = [], seen = new Set();
  const put = (u, y, v, t, c) => { const [x, z] = cellAt(n, u, v), k = cellKey(x, y, z); if (!seen.has(k)) { seen.add(k); out.push(x, y, z, t, c); } };
  if (id === 'base') {
    for (const u of range(-10, LINE_END - 1)) put(u, 0, LINE_V, B.SLAB, 3);
    for (const u of range(LINE_END, LINE_END + 2)) for (const v of [17, 18, 19]) put(u, 0, v, B.BLOCK, 14);
    put(LINE_END + 1, 1, 18, B.NEON, 13);
  } else itemById(id).build?.(put);
  return out;
}
