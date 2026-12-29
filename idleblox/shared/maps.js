// Built-in maps. Both the browser and the server generate them from this code,
// so map geometry never has to travel over the network.
import { PAT } from './blocks.js';

const C = {
  grass: 0x7ccf5a, grassDark: 0x5fb34a, sand: 0xf5dca0, road: 0x4b5268, line: 0xfff2c4, walk: 0xd9dde6,
  coral: 0xff5a4f, sun: 0xffc93c, teal: 0x19b5a5, sky: 0x3d9bff, violet: 0x8a5bf0, pink: 0xff7ac0, orange: 0xff9130,
  cream: 0xfff3dc, wood: 0xb98050, bark: 0x7b4a2d, stone: 0x9aa3b5, dark: 0x2b3350, white: 0xffffff, leaf: 0x4cb357, pine: 0x2f8a5b, snow: 0xf3f8ff, ice: 0x9fe6f2,
};

function rng(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

class Builder {
  constructor(o) {
    Object.assign(this, { parts: [], decor: [], doors: [], coins: [], balls: [], goals: [], hops: [], spawns: [], water: null, ...o });
  }
  /** Box centred on x,z whose underside sits at y. */
  box(x, y, z, w, h, d, color, pat = PAT.PLAIN, kind) {
    this.parts.push({ x0: x - w / 2, y0: y, z0: z - d / 2, x1: x + w / 2, y1: y + h, z1: z + d / 2, color, pat, kind, solid: true });
    return this;
  }
  /** Same as box, but purely visual. */
  deco(...a) { this.box(...a); this.parts.at(-1).solid = false; return this; }
  shape(k, x, y, z, sx, sy, sz, color, ry = 0) { this.decor.push({ k, x, y, z, sx, sy, sz, color, ry }); return this; }
  coin(x, y, z) { this.coins.push({ x, y, z }); return this; }
  door(x, y, z, w, h, d, color) {
    this.doors.push({ x0: x - w / 2, y0: y, z0: z - d / 2, x1: x + w / 2, y1: y + h, z1: z + d / 2, color, pat: PAT.WOOD });
    return this;
  }
  tree(x, z, y = 0, s = 1, color = C.leaf) {
    this.box(x, y, z, 0.6 * s, 2.4 * s, 0.6 * s, C.bark);
    this.shape('ico', x, y + 3.4 * s, z, 1.9 * s, 1.7 * s, 1.9 * s, color, x);
    this.shape('ico', x + 0.8 * s, y + 2.7 * s, z + 0.5 * s, 1.1 * s, 1 * s, 1.1 * s, color, z);
    this.shape('ico', x - 0.7 * s, y + 4.3 * s, z - 0.4 * s, 1.1 * s, 1 * s, 1.1 * s, color, x + z);
    return this;
  }
  pine(x, z, y = 0, s = 1, snowy = false) {
    this.box(x, y, z, 0.5 * s, 1.4 * s, 0.5 * s, C.bark);
    for (let i = 0; i < 3; i++) {
      this.shape('cone', x, y + (2 + i * 1.25) * s, z, (1.9 - i * 0.45) * s, 2 * s, (1.9 - i * 0.45) * s, C.pine, x + i);
      if (snowy) this.shape('cone', x, y + (2.5 + i * 1.25) * s, z, (1.15 - i * 0.27) * s, 1.15 * s, (1.15 - i * 0.27) * s, C.snow, x + i);
    }
    return this;
  }
  lamp(x, z, y = 0) {
    this.box(x, y, z, 0.25, 4, 0.25, C.dark);
    this.deco(x, y + 4, z, 0.7, 0.6, 0.7, 0xfff0b0, PAT.NEON);
    return this;
  }
  bench(x, z, along = 'x', y = 0) {
    const [w, d] = along === 'x' ? [2.4, 0.8] : [0.8, 2.4];
    return this.box(x, y, z, w, 0.5, d, C.wood, PAT.WOOD);
  }
}

function car(m, x, z, color, along = 'z') {
  const s = (w, h, d, y, c, p) => m.box(x, y, z, along === 'z' ? w : d, h, along === 'z' ? d : w, c, p);
  s(2, 0.8, 4.2, 0.4, color);
  s(1.8, 0.75, 2.2, 1.2, 0xcfeeff, PAT.ICE);
  s(1.8, 0.12, 2.2, 1.95, color);
  for (const a of [-1.3, 1.3]) for (const b of [-0.95, 0.95]) {
    const [wx, wz] = along === 'z' ? [b, a] : [a, b];
    m.shape(along === 'z' ? 'wheelx' : 'wheelz', x + wx, 0.42, z + wz, 0.42, 0.3, 0.42, C.dark);
  }
}

/** Small enterable house. The doorway faces `dir` along z (+1 or -1). */
function house(m, x, z, color, roof, dir = 1, y = 0) {
  const w = 10, d = 9, h = 4, t = 0.4, f = z + (dir * (d - t)) / 2, b = z - (dir * (d - t)) / 2;
  m.box(x, y, z, w, 0.2, d, C.wood, PAT.WOOD);
  m.box(x, y, b, w, h, t, color, PAT.BRICK);
  for (const s of [-1, 1]) {
    m.box(x + (s * (w - t)) / 2, y, z, t, 1.2, d - t * 2, color, PAT.BRICK);
    m.box(x + (s * (w - t)) / 2, y + 2.8, z, t, h - 2.8, d - t * 2, color, PAT.BRICK);
    for (const e of [-1, 1]) m.box(x + (s * (w - t)) / 2, y + 1.2, z + e * 2.9, t, 1.6, 2.4, color, PAT.BRICK);
    m.box(x + (s * (w - t)) / 2, y + 1.2, z, t * 0.4, 1.6, 3.4, 0xcfeeff, PAT.GLASS);
    m.box(x + s * 2.95, y, f, 4.1, h, t, color, PAT.BRICK);
  }
  m.box(x, y + 2.9, f, 1.8, h - 2.9, t, color, PAT.BRICK);
  m.door(x, y + 0.2, f, 1.8, 2.7, 0.2, C.coral);
  m.box(x, y, f + dir * 0.8, 2.6, 0.12, 1.2, C.walk, PAT.TILE);
  for (let i = 0; i < 5; i++) m.box(x, y + h + i * 0.5, z, w + 1 - i * 0.2, 0.5, d + 1.2 - i * 2.1, roof);
  m.box(x + 3.2, y + 0.2, b + dir * 1.8, 2.2, 0.55, 3, C.cream).deco(x + 3.2, y + 0.75, b + dir * 1.1, 1.6, 0.2, 0.8, C.white);
  m.box(x - 3, y + 0.2, b + dir * 1.6, 2.4, 0.9, 1.3, C.wood, PAT.WOOD);
  m.deco(x, y + h - 0.35, z, 0.8, 0.3, 0.8, 0xfff0b0, PAT.NEON);
  m.coin(x - 3, y + 2, b + dir * 1.6);
}

function city() {
  const m = new Builder({ id: 'city', sky: 'day', music: 0, water: -1.2, cam: [58, 40, 62, 0, 2, 0] });
  const r = rng(7);
  m.box(0, -6, 0, 160, 6, 160, C.grass, PAT.GRASS);
  m.box(0, -7, 0, 180, 6.5, 180, C.sand, PAT.SAND);

  // Roads: a cross through the plaza plus a ring
  const road = (x, z, w, d) => m.deco(x, 0, z, w, 0.04, d, C.road, PAT.SAND);
  for (const s of [-1, 1]) {
    road(0, s * 46.5, 10, 67); road(s * 46.5, 0, 67, 10);
    for (const q of [-1, 1]) { road(s * 58, q * 30.5, 8, 51); road(q * 30.5, s * 58, 51, 8); }
    for (let i = 16; i < 78; i += 5) {
      if (i > 50 && i < 64) continue;
      m.deco(0, 0.04, s * i, 0.3, 0.02, 2.4, C.line); m.deco(s * i, 0.04, 0, 2.4, 0.02, 0.3, C.line);
    }
    for (const q of [-1, 1]) {      // pavements along the main roads
      m.box(q * 6, 0, s * 33.5, 2, 0.16, 41, C.walk, PAT.TILE);
      m.box(s * 33.5, 0, q * 6, 41, 0.16, 2, C.walk, PAT.TILE);
      for (const i of [18, 32, 46]) { m.lamp(q * 6.3, s * i, 0.16); m.lamp(s * i, q * 6.3, 0.16); }
    }
  }

  // Plaza with fountain
  m.box(0, 0, 0, 26, 0.16, 26, C.cream, PAT.TILE);
  m.box(0, 0.16, 0, 9, 0.5, 9, C.stone).box(0, 0.66, 0, 8.2, 0.12, 8.2, C.ice, PAT.ICE);
  m.box(0, 0.66, 0, 2, 2, 2, C.stone).box(0, 2.66, 0, 3.6, 0.4, 3.6, C.stone).box(0, 3.06, 0, 1, 1.4, 1, C.stone);
  m.shape('ico', 0, 5.1, 0, 0.9, 0.9, 0.9, C.teal);
  for (const [x, z] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
    m.box(x, 0.16, z, 3.4, 0.6, 3.4, C.coral);
    m.tree(x, z, 0.76, 0.8, x * z > 0 ? C.pink : C.leaf);
    m.bench(x, z - Math.sign(z) * 3, 'x', 0.16);
  }
  for (let i = 0; i < 6; i++) m.coin(Math.cos(i * 1.047) * 6.2, 1.2, Math.sin(i * 1.047) * 6.2);
  m.spawns.push([0, 0.2, 10.4, Math.PI], [3, 0.2, 10.4, Math.PI], [-3, 0.2, 10.4, Math.PI], [0, 0.2, 11.8, Math.PI], [3, 0.2, 11.8, Math.PI], [-3, 0.2, 11.8, Math.PI]);

  // North-east: downtown. Bounce pads lead from roof to roof.
  const towers = [[15, -17, 12, 5, C.teal], [30, -17, 12, 10, C.orange], [45, -17, 12, 15, C.violet], [45, -33, 12, 20, C.sky], [30, -46, 14, 25, C.coral]];
  towers.forEach(([x, z, w, h, col], i) => {
    m.box(x, 0, z, w, h, w, col, PAT.WINDOWS);
    m.box(x, h, z, w + 0.6, 0.4, w + 0.6, C.cream);
    const n = towers[i + 1];
    if (n) {
      const [dx, dz] = [Math.sign(n[0] - x) * (Math.abs(n[0] - x) > 1 ? 1 : 0), Math.sign(n[1] - z) * (Math.abs(n[1] - z) > 1 ? 1 : 0)];
      const px = x + dx * (w / 2 - 1.4), pz = z + dz * (w / 2 - 1.4);
      m.box(px, h + 0.4, pz, 2, 0.2, 2, C.pink, PAT.BOUNCE, 'bounce');
      m.hops.push([[px, h + 0.6, pz], [n[0], n[3] + 0.4, n[1], n[2]]]);
    }
    m.coin(x, h + 1.4, z);
  });
  m.box(15, 0, -8.2, 2, 0.2, 2, C.pink, PAT.BOUNCE, 'bounce');
  m.hops.push([[15, 0.2, -8.2], [15, 5.4, -17, 12]]);
  m.box(30, 25.4, -46, 3, 1, 3, C.sun).box(30, 26.4, -46, 0.4, 6, 0.4, C.dark).deco(31.6, 30.4, -46, 3, 1.8, 0.1, C.sun);
  for (const a of [0, 1.57, 3.14, 4.71]) m.coin(30 + Math.cos(a) * 4, 26.6, -46 + Math.sin(a) * 4);
  m.box(14, 0, -36, 10, 4, 8, C.cream, PAT.WINDOWS).box(14, 4, -36, 10.6, 0.4, 8.6, C.coral).deco(14, 2.6, -31.7, 7, 0.9, 0.3, C.pink, PAT.NEON);
  m.box(12, 0, -47, 1.6, 1.6, 1.6, C.wood, PAT.WOOD).box(13.7, 0, -47.2, 1.4, 1.4, 1.4, C.wood, PAT.WOOD).box(12.6, 1.6, -47, 1.2, 1.2, 1.2, C.wood, PAT.WOOD);

  // North-west: homes
  house(m, -16, -18, 0xffb3a8, C.coral, 1); house(m, -32, -18, 0xffe2a0, C.teal, 1); house(m, -47, -18, 0xbfe3ff, C.violet, 1);
  house(m, -20, -44, 0xd9c8ff, C.orange, 1); house(m, -40, -44, 0xc9f0c0, C.sky, 1);
  for (const x of [-24, -39.5]) m.tree(x, -20, 0, 1);
  for (const [x, z] of [[-10, -32], [-30, -46], [-30, -34], [-50, -34], [-12, -50], [-51, -51]]) m.tree(x, z, 0, 0.9 + r() * 0.5, r() > 0.6 ? 0x8bd14f : C.leaf);
  for (let x = -52; x <= -10; x += 3) if (Math.abs(x + 31) > 2) m.box(x, 0, -30, 2.6, 0.9, 0.25, C.white, PAT.WOOD);

  // South-east: park and football pitch
  m.deco(32, 0, 34, 38, 0.05, 26, C.grassDark);
  for (const [x, z, w, d] of [[32, 21.2, 38, 0.3], [32, 46.8, 38, 0.3], [13.2, 34, 0.3, 26], [50.8, 34, 0.3, 26], [32, 34, 0.3, 26]]) m.deco(x, 0.05, z, w, 0.02, d, C.white);
  m.shape('ring', 32, 0.08, 34, 4, 1, 4, C.white);
  for (const s of [-1, 1]) {
    const gx = 32 + s * 19;
    for (const e of [-3.2, 3.2]) m.box(gx, 0, 34 + e, 0.35, 2.9, 0.35, C.white);
    m.box(gx, 2.9, 34, 0.35, 0.35, 6.75, C.white);
    m.box(gx + s * 2, 0, 34, 0.15, 2.9, 6.4, C.white, PAT.GLASS);
    for (const e of [-3.2, 3.2]) m.box(gx + s * 1.1, 0, 34 + e, 1.7, 2.9, 0.15, C.white, PAT.GLASS);
    m.goals.push({ x0: Math.min(gx + s * 0.5, gx + s * 2), x1: Math.max(gx + s * 0.5, gx + s * 2), y0: 0, y1: 2.9, z0: 31, z1: 37, team: s < 0 ? 'west' : 'east' });
  }
  m.balls.push({ x: 32, y: 1, z: 34, r: 0.55 }, { x: 14, y: 1, z: 14, r: 0.9 });
  for (const [x, z] of [[11, 18], [22, 13], [34, 14], [46, 13], [11, 50], [24, 51], [40, 51], [52, 51]]) m.tree(x, z, 0, 0.9 + r() * 0.6, r() > 0.7 ? C.pink : C.leaf);
  for (const x of [20, 28, 36, 44]) m.bench(x, 18.5);

  // South-west: playground with a spiral climb, trampolines and a boost strip
  m.deco(-32, 0, 32, 42, 0.05, 42, 0xffd9a0, PAT.SAND);
  m.box(-20, 0, 20, 1.6, 16, 1.6, C.dark);
  for (let i = 0; i < 16; i++) {
    const a = i * 0.72, x = -20 + Math.cos(a) * 4.6, z = 20 + Math.sin(a) * 4.6;
    m.box(x, 0.6 + i, z, 2.4, 0.4, 2.4, [C.coral, C.orange, C.sun, C.leaf, C.teal, C.sky, C.violet][i % 7]);
    if (i % 3 === 2) m.coin(x, 2 + i, z);
    if (i) m.hops.push([m.last, [x, 1 + i, z, 2.4]]);
    m.last = [x, 1 + i, z];
  }
  m.box(-20, 16, 20, 6, 0.4, 6, C.sun);
  for (const [x, z] of [[-38, 18], [-43, 18], [-38, 23], [-43, 23]]) m.box(x, 0, z, 4, 0.5, 4, C.sky, PAT.BOUNCE, 'bounce').coin(x, 6, z);
  m.box(-32, 0.05, 48, 34, 0.08, 4, C.teal, PAT.SPEED, 'speed');
  for (let i = 0; i < 6; i++) m.box(-47 + i * 4, 0, 34, 2.2, 0.7 + i * 0.7, 2.2, [C.coral, C.sun, C.teal][i % 3]);
  m.box(-15, 0, 38, 0.6, 3, 0.6, C.coral).box(-15, 0, 44, 0.6, 3, 0.6, C.coral).box(-15, 3, 41, 0.6, 0.6, 6.6, C.sun);

  car(m, 2.6, 26, C.coral); car(m, -2.6, -36, C.sun); car(m, 30, 2.6, C.sky, 'x'); car(m, -40, -2.6, C.teal, 'x'); car(m, 56, 30, C.violet); car(m, -56, -24, C.white);

  for (let i = 0; i < 46; i++) {      // greenbelt
    const a = r() * 4 | 0, u = -76 + r() * 152, v = 66 + r() * 11;
    const [x, z] = [[u, v], [u, -v], [v, u], [-v, u]][a];
    if (Math.abs(x) < 7 || Math.abs(z) < 7) continue;
    r() > 0.35 ? m.tree(x, z, 0, 0.8 + r() * 0.8, r() > 0.75 ? 0x8bd14f : C.leaf) : m.pine(x, z, 0, 0.9 + r() * 0.6);
  }
  for (let i = 0; i < 10; i++) m.shape('ico', -84 + r() * 168, -0.4, (r() > 0.5 ? 1 : -1) * 85, 1.2 + r(), 0.8, 1.2 + r(), C.stone, r() * 6);
  return m;
}

function obby() {
  const m = new Builder({ id: 'obby', sky: 'candy', music: 1, water: null, cam: [62, 62, -30, -10, 26, 4] });
  const cols = [C.coral, C.orange, C.sun, C.leaf, C.teal, C.sky, C.violet, C.pink];
  let n = 0, prev = null;
  // Each platform is recorded as a hop from the previous one; the tests jump every hop.
  const p = (x, y, z, w = 3, d = w, kind, color) => {
    const pat = { lava: PAT.LAVA, bounce: PAT.BOUNCE, ice: PAT.ICE, speed: PAT.SPEED, checkpoint: PAT.FLAG, start: PAT.CHECKER, finish: PAT.CHECKER }[kind] ?? PAT.PLAIN;
    const col = color ?? { bounce: C.pink, ice: C.ice, speed: C.teal, checkpoint: C.sun, start: 0x7ed957, finish: C.white }[kind] ?? cols[n++ % cols.length];
    m.box(x, y - 0.6, z, w, 0.6, d, col, pat, kind);
    if (prev) m.hops.push([prev, [x, y, z, Math.min(w, d)]]);
    prev = [x, y, z];
  };
  const island = (x, y, z, s) => {
    m.box(x, y - 1.2, z, s, 1.2, s, C.grass, PAT.GRASS);
    m.box(x, y - 2.6, z, s * 0.75, 1.4, s * 0.75, C.bark).box(x, y - 4.2, z, s * 0.42, 1.6, s * 0.42, C.stone);
  };
  island(0, 10, 6, 16);
  m.tree(-5, 10, 10, 0.9, C.pink).tree(5.5, 9, 10, 1, C.leaf).bench(4, 2, 'x', 10);
  m.spawns.push([0, 10.1, 9, Math.PI], [2, 10.1, 9, Math.PI], [-2, 10.1, 9, Math.PI], [0, 10.1, 11, Math.PI]);

  // 1: hops
  p(0, 10.1, 0, 6, 2, 'start');
  p(0, 10.4, -5.5); p(3, 11.2, -10); p(-1, 12, -14.5); p(-5, 12.8, -18, 2.6); p(-1, 13.4, -22.5, 2.6);
  p(0, 13.6, -29, 6, 6, 'checkpoint'); m.coin(0, 15, -29);
  // 2: lava bridge
  m.box(0, 12.4, -41, 5, 0.6, 17, C.orange, PAT.LAVA, 'lava');
  for (const [x, z] of [[-1.4, -35], [1.4, -39], [-1.4, -43], [1.4, -47]]) p(x, 14, z, 1.8);
  p(0, 14, -53, 6, 6, 'checkpoint'); m.coin(0, 15.4, -53);
  // 3: ice turn
  p(6.5, 14, -53, 5, 3, 'ice'); p(13.5, 14.4, -53, 5, 3, 'ice'); p(20.5, 14.8, -53, 5, 3, 'ice'); p(26, 15.2, -49, 3); p(26, 15.6, -43.5, 3, 5, 'ice');
  p(26, 16, -36, 6, 6, 'checkpoint'); m.coin(26, 17.4, -36);
  // 4: bounce tower
  p(26, 16.4, -30.5, 2.6, 2.6, 'bounce'); p(26, 21, -25, 4); p(29.5, 21.4, -21, 2.4, 2.4, 'bounce'); p(25, 26, -16.5, 4);
  p(21, 26.4, -12, 2.4); p(17, 27.2, -15, 2); p(13, 28, -12, 2); p(9, 28.8, -15, 2);
  p(3, 29, -14, 6, 6, 'checkpoint'); m.coin(3, 30.4, -14);
  // 5: boost leap to the finish
  p(-8, 29, -14, 14, 3, 'speed'); p(-27, 29, -14, 8, 6);
  p(-33.5, 29.6, -14, 2); p(-37.5, 30.6, -11, 1.8); p(-41.5, 31.6, -14, 1.8);
  p(-49, 31.6, -14, 6, 6, 'checkpoint'); m.coin(-49, 33, -14);
  // 6: balance beams
  p(-49, 32, -7, 1.2, 5); p(-49, 32.4, 0.5, 1.1, 5); p(-49, 32.8, 8, 1, 5);
  p(-49, 33, 15, 6, 6, 'checkpoint'); m.coin(-49, 34.4, 15);
  // 7: posts over a lava field
  m.box(-48, 31.6, 27.5, 12, 0.6, 16, C.orange, PAT.LAVA, 'lava');
  p(-46, 33.8, 20.5, 1.6); p(-50, 34.6, 24.5, 1.6); p(-46, 35.4, 28.5, 1.6); p(-50, 36.2, 32.5, 1.6);
  p(-49, 36.4, 39, 6, 6, 'checkpoint'); m.coin(-49, 37.8, 39);
  // 8: ice skate
  p(-42, 36.6, 39, 5, 2.4, 'ice'); p(-35, 36.9, 41, 5, 2.2, 'ice'); p(-28, 37.2, 39, 5, 2, 'ice');
  p(-21, 37.2, 39, 6, 6, 'checkpoint'); m.coin(-21, 38.6, 39);
  // 9: double bounce
  p(-15, 37.6, 39, 2.4, 2.4, 'bounce'); p(-9, 42.2, 39, 4); p(-4, 42.6, 39, 2.4, 2.4, 'bounce'); p(2, 47.2, 39, 4);
  p(9, 47.2, 39, 6, 6, 'checkpoint'); m.coin(9, 48.6, 39);
  // 10: tiny steps to the finish
  p(14.5, 47.8, 37.5, 1.5); p(18.5, 48.6, 40.5, 1.4); p(22.5, 49.4, 37.5, 1.3); p(26.5, 50.2, 40.5, 1.2);
  p(34, 50.2, 39, 10, 10, 'finish');
  for (const s of [-1, 1]) m.box(38, 50.2, 39 + s * 4, 0.6, 5, 0.6, C.coral);
  m.box(38, 55.2, 39, 0.8, 1.2, 9.4, C.sun).shape('ico', 38, 57.4, 39, 1, 1, 1, C.sun);
  for (let i = 0; i < 5; i++) m.coin(34, 51.6, 35.8 + i * 1.6);

  const r = rng(21);
  for (let i = 0; i < 9; i++) {      // scenery islands
    const a = i * 0.7 + 0.3, d = 58 + r() * 22, x = Math.cos(a) * d - 8, z = Math.sin(a) * d - 20, y = r() * 16, s = 7 + r() * 7;
    island(x, y, z, s);
    m.tree(x + 1, z, y, 0.9 + r() * 0.5, [C.pink, C.leaf, C.violet][i % 3]);
  }
  return m;
}

function frost() {
  const m = new Builder({ id: 'frost', sky: 'sunset', music: 2, water: null, cam: [52, 30, 56, 0, 8, -8] });
  const r = rng(99);
  m.box(0, -6, 0, 150, 6, 150, C.snow, PAT.GRASS);
  m.box(0, -14, 0, 120, 8, 120, C.stone).box(0, -20, 0, 80, 6, 80, C.dark);
  // Stepped mountain with a boost trail to the summit
  for (let i = 0; i < 18; i++) {
    const s = 58 - i * 3;
    m.box(0, i, -34, s, 1, Math.min(s, 70), i > 9 ? C.snow : i % 2 ? 0x8793ab : C.stone, i > 9 ? PAT.PLAIN : PAT.PLAIN);
    if (i % 4 === 1) m.coin(s / 2 - 0.8, i + 2.2, -34);
  }
  for (let i = 0; i < 36; i++) m.box(0, 0, -34 + 29 + 0.5 - i * 0.75, 4, (i + 1) * 0.5, 0.8, C.wood, PAT.WOOD);
  m.box(0, 18, -34, 3, 0.6, 3, C.sun, PAT.FLAG, 'checkpoint').box(3, 18, -36, 0.3, 6, 0.3, C.dark).deco(4.4, 22, -36, 2.6, 1.6, 0.1, C.coral);
  for (let i = 0; i < 4; i++) m.coin(-2 + i * 1.3, 19.8, -34);

  // Frozen lake with a hockey-style ball
  m.box(34, 0, 32, 36, 0.12, 28, C.ice, PAT.ICE, 'ice');
  for (const [x, z, w, d] of [[34, 17.6, 38, 0.8], [34, 46.4, 38, 0.8], [15.6, 25, 0.8, 14], [15.6, 41.5, 0.8, 9], [52.4, 32, 0.8, 29.6]]) m.box(x, 0, z, w, 0.9, d, C.snow);
  m.balls.push({ x: 34, y: 1, z: 32, r: 0.6 });
  for (let i = 0; i < 5; i++) m.coin(22 + i * 6, 1.3, 32);

  // Village
  house(m, -18, 14, C.wood, C.snow, 1); house(m, -34, 14, 0xc9574b, C.snow, 1); house(m, -26, 38, 0x4f8fb8, C.snow, -1); house(m, -44, 38, C.wood, C.snow, -1);
  m.deco(-26, 0, 26, 50, 0.05, 6, 0xcbd3e2, PAT.TILE);
  for (const x of [-46, -34, -22, -10]) m.lamp(x, 22.4);
  m.pine(-26, 26, 0, 1.9, true); m.shape('ico', -26, 11.6, 26, 0.7, 0.7, 0.7, C.sun);
  // Campfire
  for (let i = 0; i < 6; i++) m.box(Math.cos(i * 1.047) * 3.4, 0, 20 + Math.sin(i * 1.047) * 3.4, 1, 0.5, 1, C.bark);
  m.deco(0, 0, 20, 1.2, 0.5, 1.2, C.orange, PAT.LAVA).shape('cone', 0, 1.1, 20, 0.5, 1.6, 0.5, C.sun);
  // Snowmen
  for (const [x, z] of [[8, 28], [-8, 32], [10, 12]]) {
    m.box(x, 0, z, 1.3, 1.1, 1.3, C.white).shape('ico', x, 0.6, z, 1.05, 0.9, 1.05, C.white).shape('ico', x, 1.8, z, 0.75, 0.7, 0.75, C.white).shape('ico', x, 2.75, z, 0.5, 0.5, 0.5, C.white);
    m.shape('cone', x, 2.75, z + 0.6, 0.1, 0.4, 0.1, C.orange).deco(x, 3.1, z, 0.9, 0.1, 0.9, C.dark).deco(x, 3.2, z, 0.6, 0.6, 0.6, C.dark);
  }
  m.box(0, 0, 38, 5, 0.3, 5, C.stone, PAT.TILE);
  m.arena = [-9, -6, -3, 3, 6, 9].map((x) => [x, 0.1, 4 + Math.abs(x) / 3, Math.PI]);
  m.spawns.push([0, 0.35, 38, Math.PI], [1.6, 0.35, 38, Math.PI], [-1.6, 0.35, 38, Math.PI], [0, 0.35, 39.6, Math.PI]);
  for (let i = 0; i < 70; i++) {
    const x = -71 + r() * 142, z = -71 + r() * 142;
    if ((Math.abs(x) < 34 && z < 2) || (x > 12 && z > 14 && z < 50 && x < 56) || (x < 12 && x > -54 && z > 4 && z < 48) || Math.abs(x) < 4) continue;
    m.pine(x, z, 0, 0.9 + r() * 0.9, true);
  }
  return m;
}

function flat() {
  const m = new Builder({ id: 'flat', sky: 'day', music: 0, water: null, cam: [40, 26, 44, 0, 0, 0] });
  m.box(0, -4, 0, 128, 4, 128, 0x4fae45);
  m.box(0, -7, 0, 100, 3, 100, C.stone);
  m.spawns.push([0.5, 0.1, 0.5, Math.PI], [2.5, 0.1, 0.5, Math.PI], [-1.5, 0.1, 0.5, Math.PI], [0.5, 0.1, 2.5, Math.PI]);
  return m;
}

/** Sunny City with a glass lobby high above it, for The Floor Is Lava. */
function lava() {
  const m = city(), y = 60;
  Object.assign(m, { id: 'lava', lobby: [], music: 1, cam: [50, 26, 40, 14, 6, -14] });
  m.box(0, y - 0.6, 0, 18, 0.6, 18, C.sky, PAT.GLASS);
  for (const s of [-1, 1]) { m.box(s * 9, y, 0, 0.4, 5, 18.4, C.white, PAT.GLASS); m.box(0, y, s * 9, 18, 5, 0.4, C.white, PAT.GLASS); m.box(s * 9, y - 0.6, 0, 0.8, 0.6, 18.8, C.coral); m.box(0, y - 0.6, s * 9, 17.2, 0.6, 0.8, C.coral); }
  for (let i = 0; i < 12; i++) m.lobby.push([-5 + (i % 4) * 3.3, y + 0.05, -4 + Math.floor(i / 4) * 4, Math.PI]);
  return m;
}

function tycoon() {
  const m = new Builder({ id: 'tycoon', sky: 'day', music: 0, water: -3, cam: [46, 34, 4, 0, 1, 26] });
  m.box(0, -4, 0, 130, 4, 104, 0x4fae45).box(0, -7, 0, 116, 3, 90, C.stone);
  m.deco(0, 0, 0, 130, 0.04, 10, C.road, PAT.SAND);
  for (let i = -60; i <= 60; i += 6) m.deco(i, 0.04, 0, 2.6, 0.02, 0.3, C.line);
  for (const s of [-1, 1]) {
    m.deco(0, 0, s * 7.5, 130, 0.05, 4, C.walk, PAT.TILE);
    for (const x of [-34, 0, 34]) { m.deco(x, 0, s * 26, 24, 0.05, 24, 0xb8bfcd, PAT.TILE); m.deco(x, 0, s * 11.5, 6, 0.05, 5, C.walk, PAT.TILE); }
    for (const x of [-52, -17, 17, 52]) { m.lamp(x, s * 9); m.tree(x, s * 20, 0, 1.1, s > 0 ? C.leaf : C.pink); m.tree(x, s * 32, 0, 0.9); }
    for (let i = 0; i < 9; i++) m.pine(-56 + i * 14, s * 46, 0, 1 + (i % 3) * 0.3);
  }
  for (let i = 0; i < 6; i++) m.spawns.push([-6 + i * 2.4, 0.1, i % 2 ? 2 : -2, i % 2 ? 0 : Math.PI]);
  return m;
}

function arena() {
  const m = new Builder({ id: 'arena', sky: 'sunset', music: 2, water: -3, arena: [], cam: [30, 20, 34, 0, 1, 0] });
  m.box(0, -5, 0, 80, 5, 80, C.grass, PAT.GRASS).deco(0, 0, 0, 52, 0.04, 52, C.sand, PAT.TILE);
  for (const s of [-1, 1]) {
    m.box(s * 27, 0, 0, 2, 5, 56, C.stone, PAT.BRICK).box(0, 0, s * 27, 52, 5, 2, C.stone, PAT.BRICK);
    for (let i = -24; i <= 24; i += 6) { m.box(s * 27, 5, i, 2, 1.2, 3, C.stone, PAT.BRICK).box(i, 5, s * 27, 3, 1.2, 2, C.stone, PAT.BRICK); }
    for (const q of [-1, 1]) {
      m.box(s * 21, 0, q * 21, 9, 2.4, 9, C.cream, PAT.TILE);        // corner decks with steps
      for (let i = 0; i < 4; i++) m.box(s * (16.1 - i * 0.8), 0, q * 21, 0.8, 2 - i * 0.5, 4, C.wood, PAT.WOOD);
      m.box(s * 11, 0, q * 11, 2.2, 4.5, 2.2, C.stone, PAT.BRICK).box(s * 11, 4.5, q * 11, 2.8, 0.5, 2.8, C.cream);
      m.box(s * 27, 6.2, q * 27, 3, 2, 3, C.coral).lamp(s * 24, q * 24, 2.4);
      m.arena.push([s * 21, 2.45, q * 21, Math.atan2(-s, -q)], [s * 19, 0.1, q * 9, Math.atan2(-s, -q)], [s * 5, 0.1, q * 20, Math.atan2(-s, -q)]);
    }
    m.deco(s * 25.9, 1.6, 0, 0.1, 3, 5, C.coral).deco(0, 1.6, s * 25.9, 5, 3, 0.1, C.violet);
    m.box(s * 17, 0, 0, 3, 0.2, 3, C.pink, PAT.BOUNCE, 'bounce').box(0, 0, s * 15, 5, 0.12, 5, C.orange, PAT.LAVA, 'lava');
  }
  m.box(0, 0, 0, 12, 0.5, 12, C.stone, PAT.TILE).box(0, 0.5, 0, 9, 0.5, 9, C.stone, PAT.TILE).box(0, 1, 0, 6, 0.5, 6, C.sun, PAT.TILE);
  for (let i = 0; i < 4; i++) m.coin(Math.cos(i * 1.571) * 2, 2.6, Math.sin(i * 1.571) * 2);
  m.spawns.push(...m.arena);
  return m;
}

export const MAP_INFO = [
  { id: 'city', name: 'Sunny City', blurb: 'Rooftop bounces, a football pitch and houses to wander into.' },
  { id: 'obby', name: 'Sky Trials', blurb: 'A timed jumping course with lava, ice and boost pads.' },
  { id: 'frost', name: 'Frostpeak', blurb: 'A snowy village, a frozen lake and a mountain to climb.' },
  { id: 'flat', name: 'Baseplate', blurb: 'Open grass. Build whatever you like.' },
];
const makers = { city, obby, frost, flat, lava, tycoon, arena }, cache = {};
export const getMap = (id) => (cache[id] ??= makers[id]());
