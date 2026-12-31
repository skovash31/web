// The level: an abandoned underground base. Plain data, used by the game and by tools/bake-map.js.
// Every solid is both what you see and what you touch. After changing it run: node tools/bake-map.js
//
//            [ flooded hall ]
//   [ lab ]  [  main hall   ]  [ storage ]      a tunnel runs underneath from the lab to storage
//            [  start room  ]
import { Builder, V, rng } from './MapBuilder.js';

export const SPAWN = { position: V(0, 1.1, 13.4), yaw: 0 };
export const COMPUTER = { position: V(3.35, 0, 12.6), yaw: -Math.PI / 2 };
export const BOARD = { position: V(-3.76, 1.3, 12.6), yaw: Math.PI / 2 };

const H = 5, T = .2; // ceiling height, half a wall's thickness
const WHITE = [.82, .92, 1], WARM = [1, .82, .58], RED = [1, .1, .06], GREEN = [.2, 1, .5], AQUA = [.45, .95, 1];

export function buildMap() {
  const b = new Builder(), R = rng(977);

  // ---- helpers
  /** Wall on the plane x = at (or z = at) with doorways { at, w, h }. */
  const wall = (axis, at, from, to, y0, y1, doors = [], mat = 'plaster') => {
    const put = (m, a, c, lo, hi, t = T) => axis === 'x' ? b.slab(m, at - t, lo, a, at + t, hi, c) : b.slab(m, a, lo, at - t, c, hi, at + t);
    let s = from;
    for (const d of [...doors].sort((p, q) => p.at - q.at)) {
      const a = d.at - d.w / 2, c = d.at + d.w / 2; put(mat, s, a, y0, y1); put(mat, a, c, y0 + d.h, y1); s = c;
      put('hazard', a - .1, c + .1, y0 + d.h - .02, y0 + d.h + .2, T + .05);
      axis === 'x' ? b.room(at - T - .01, y0, a, at + T + .01, y0 + d.h, c) : b.room(a, y0, at - T - .01, c, y0 + d.h, at + T + .01);
    }
    put(mat, s, to, y0, y1);
  };
  /** Rectangle at height y with one rectangular hole. */
  const deck = (mat, x0, z0, x1, z1, y, t, hole, tile) => {
    if (!hole) return b.slab(mat, x0, y - t, z0, x1, y, z1, {}, tile);
    const [hx0, hz0, hx1, hz1] = hole;
    b.slab(mat, x0, y - t, z0, hx0, y, z1, {}, tile); b.slab(mat, hx1, y - t, z0, x1, y, z1, {}, tile);
    b.slab(mat, hx0, y - t, z0, hx1, y, hz0, {}, tile); b.slab(mat, hx0, y - t, hz1, hx1, y, z1, {}, tile);
  };
  const lamp = (x, y, z, color = WHITE, power = 5, along = 'x', glow = 'glowWhite') => {
    b.box('steel', V(x, y - .04, z), along === 'x' ? V(1.5, .08, .34) : V(.34, .08, 1.5));
    b.box(glow, V(x, y - .1, z), along === 'x' ? V(1.3, .05, .2) : V(.2, .05, 1.3));
    b.light(x, y - .4, z, color, power);
  };
  const alarm = (x, y, z, axis, power = 4) => { b.box('glowRed', V(x, y, z), axis === 'x' ? V(.1, .42, .5) : V(.5, .42, .1)); const k = axis === 'x' ? -Math.sign(x) : 0; b.light(x + k * .5, y, z + (axis === 'z' ? -Math.sign(z) * .5 : 0), RED, power); };
  const barrel = (x, y, z, mat, tipped) => tipped
    ? b.tube(mat, V(x - .45, y + .34, z), V(x + .45, y + .34, z + .2), .34, .34, 12)
    : (b.tube(mat, V(x, y, z), V(x, y + 1, z), .34, .34, 12), b.tube('steel', V(x, y + .46, z), V(x, y + .54, z), .36, .36, 12));
  const crate = (x, y, z, s, yaw = R(-.3, .3)) => { b.box('crate', V(x, y + s / 2, z), V(s, s, s), { yaw }, 1.2); return y + s; };
  const pipe = (p, q, r = .16) => { b.tube('rust', p, q, r, r, 8, { edge: 3, clear: true }); const d = q.sub(p), n = Math.floor(d.magnitude / 3); for (let i = 1; i <= n; i++) { const c = p.add(d.mul(i / (n + 1))), u = d.normalized.mul(.08); b.tube('steel', c.sub(u), c.add(u), r * 1.3, r * 1.3, 8, { clear: true }); } };
  const rack = (x, z, len, along = 'z') => { // shelving you can climb
    const at = (l, w, y) => along === 'z' ? V(x + w, y, z + l) : V(x + l, y, z + w), size = (l, h, w) => along === 'z' ? V(w, h, l) : V(l, h, w), n = Math.round(len / 2.4);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) b.box('steel', at(-len / 2 + len * i / n, s * .55, 1.85), size(.1, 3.7, .1), { edge: 4 });
    for (const y of [.25, 1.4, 2.55, 3.6]) {
      b.box('steel', at(0, 0, y), size(len, .09, 1.2), { edge: 2.5 });
      if (y > 3) continue;
      for (let i = 0; i < n; i++) { const l = -len / 2 + len * (i + .5) / n, k = R(); if (k < .5) { const s = R(.55, .85), p = at(l + R(-.4, .4), 0, y + .05); crate(p.x, p.y, p.z, s, R(-.15, .15)); } else if (k < .72) { const p = at(l, 0, y + .05); b.tube(R() < .5 ? 'drumBlue' : 'drumRed', p, p.add(V(0, .8, 0)), .28, .28, 10); } }
    }
  };
  const beams = (x0, z0, x1, z1, y, n, along) => { for (let i = 0; i < n; i++) { const k = (i + .5) / n; along === 'x' ? b.slab('steel', x0, y - .34, z0 + (z1 - z0) * k - .13, x1, y, z0 + (z1 - z0) * k + .13, { edge: 3, clear: true }) : b.slab('steel', x0 + (x1 - x0) * k - .13, y - .34, z0, x0 + (x1 - x0) * k + .13, y, z1, { edge: 3, clear: true }); } };
  const skirt = (x0, z0, x1, z1, y = 0) => { /* dark strip along the foot of a wall */ b.slab('steel', x0, y, z0, x1, y + .16, z1); };

  // ---- start room
  b.room(-4, 0, 9.2, 4, 3.6, 16);
  deck('tile', -4.2, 9, 4.2, 16.2, 0, .5); b.slab('plaster', -4.2, 3.6, 9, 4.2, 4, 16.2);
  wall('x', -4, 9, 16, 0, 3.6); wall('x', 4, 9, 16, 0, 3.6); wall('z', 16, -4.2, 4.2, 0, 3.6);
  lamp(0, 3.6, 12.6, WARM, 5.5, 'x', 'glowWarm'); lamp(2.2, 3.6, 12.6, WARM, 2.2, 'z', 'glowWarm');
  for (let i = 0; i < 5; i++) b.box('locker', V(-3.1 + i * .62, .95, 15.5), V(.58, 1.9, .55), {}, 1.2);
  crate(2.9, 0, 15.1, .9); b.box('steel', V(-3.5, .4, 10.2), V(.5, .1, 1.3));
  for (const z of [9.7, 10.7]) b.box('steel', V(-3.5, .18, z), V(.4, .36, .08));

  // the computer's desk and screen are solid; what is on them comes from Computer.js
  const c = COMPUTER, at = (x, y, z) => V(x, y, z).rotateY(c.yaw).add(c.position);
  b.box('metal', at(0, .14, -.1), V(1.5, .28, .5), { yaw: c.yaw }, 1);
  b.box('metal', at(0, .27, .06), V(1.5, .1, .56), { yaw: c.yaw, pitch: .55 }, 1);
  b.box('metal', at(0, .92, -.27), V(1.3, .9, .2), { yaw: c.yaw }, 1);

  // ---- main hall
  b.room(-11, 0, -9, 11, H, 9);
  deck('tile', -11, -9.2, 11, 9, 0, .5); b.slab('plaster', -11.2, H, -9.2, 11.2, H + .4, 9.2);
  wall('z', 9, -11.2, 11.2, 0, H, [{ at: 0, w: 2.6, h: 2.5 }]);
  wall('z', -9, -11.2, 11.2, 0, H, [{ at: -1, w: 3.4, h: 2.8 }, { at: 8, w: 1.8, h: 2.2 }]);
  wall('x', -11, -9, 9, 0, H, [{ at: -5, w: 2.4, h: 2.6 }]);
  wall('x', 11, -9, 9, 0, H, [{ at: 4, w: 3, h: 2.8 }, { at: -6.5, w: 1.6, h: 2.2 }]);
  beams(-11, -9, 11, 9, H, 5, 'x');
  for (const [x, z] of [[-5, -2.5], [5, 2.5], [-5.5, 5], [5.5, -4.5]]) { b.tube('steel', V(x, 0, z), V(x, H, z), .42, .42, 12, { edge: 2.6 }); b.tube('rust', V(x, 0, z), V(x, .22, z), .62, .56, 12); b.tube('rust', V(x, H - .5, z), V(x, H - .34, z), .5, .62, 12); }
  for (const [x, z, p] of [[-7, 0, 5], [0, 5.4, 5], [1, -3.6, 5.5], [8, 5.4, 4], [8.2, -1.8, 4]]) lamp(x, H - .02, z, WHITE, p);
  alarm(-10.75, 3, 1.6, 'x', 6); alarm(10.75, 3.3, -3, 'x', 3);
  // generator with green lights
  b.box('metal', V(2.9, .55, 2.9), V(2.2, 1.1, 1.1), {}, 1); b.box('steel', V(2.9, 1.16, 2.9), V(2.3, .12, 1.2));
  for (const x of [2.3, 3.1]) b.box('glowGreen', V(x, .72, 2.33), V(.34, .34, .06)); b.light(2.7, .8, 1.8, GREEN, 1.3);
  // tanks
  for (const [x, z] of [[-9.6, 7.4], [9.7, -.8], [-9.5, -1.3]]) { b.tube('rust', V(x, .15, z), V(x, 2.3, z), .85, .85, 14); b.tube('rust', V(x, 2.3, z), V(x, 2.65, z), .85, .35, 14); b.tube('steel', V(x, 2.6, z), V(x, 2.8, z), .12, .12, 8); }
  // pipes to swing along
  pipe(V(-10.6, 3.6, -8.8), V(-10.6, 3.6, 8.8)); pipe(V(-10.6, 3.6, 8.5), V(10.8, 3.6, 8.5)); pipe(V(10.55, 2.6, -8.8), V(10.55, 2.6, 1.8), .13);
  // raised walkway along the back wall
  b.slab('grate', -10.8, 2.95, -8.8, -3, 3.07, -7.1); b.slab('grate', .9, 2.95, -8.8, 6.8, 3.07, -7.1);
  for (const x of [-10.4, -7, -3.3, 1.2, 6.5]) b.slab('steel', x - .06, 0, -7.24, x + .06, 2.95, -7.12);
  b.slab('steel', -10.8, 3.75, -7.16, -3, 3.83, -7.08); b.slab('steel', .9, 3.75, -7.16, 6.8, 3.83, -7.08);
  b.box('grate', V(-1.05, 3.01, -7.7), V(3.9, .1, .5));
  // clutter to hide behind and hop over
  for (const [x, z, m, t] of [[-8.6, 3.6, 'drumYellow'], [-7.9, 4.1, 'drumBlue', 1], [-9.3, 4.4, 'drumYellow'], [9.7, 7.6, 'drumRed'], [9, 8.1, 'drumBlue'], [4.6, -7.9, 'drumYellow'], [-2.8, 1.2, 'drumRed', 1]]) barrel(x, 0, z, m, t);
  crate(7.4, crate(7.4, 0, 7.8, 1.2), 7.8, .8); crate(6, 0, 8, 1); crate(-6.8, crate(-6.8, 0, -5.8, 1.3), -5.9, 1); crate(-5.4, 0, -6.2, 1); crate(-4.3, 0, 7.9, 1.1); crate(8.4, 0, 1, 1.2, .5);
  skirt(-10.8, 8.72, -1.5, 8.8); skirt(1.5, 8.72, 10.8, 8.8); skirt(-10.8, -3.6, -10.72, 8.7); skirt(10.72, -5.5, 10.8, 2.3);

  // ---- storage: rows of racks
  const shaft = [18, -3, 19.15, 1]; // narrow drop into the tunnel, just right for climbing with a hand on each side
  b.room(11.2, 0, -9, 27, H, 9);
  deck('tile', 11, -9.2, 27.2, 9.2, 0, .5, shaft); b.slab('plaster', 11.2, H, -9.2, 27.2, H + .4, 9.2);
  wall('x', 27, -9.2, 9.2, 0, H); wall('z', -9, 11.2, 27.2, 0, H); wall('z', 9, 11.2, 27.2, 0, H);
  beams(11.2, -9, 27, 9, H, 4, 'z');
  rack(14.4, -3.4, 7.2); rack(16.9, 5.6, 4.8); rack(21.4, 1.6, 9.6); rack(24.2, -3.2, 9.6); rack(20.6, -8, 7.2, 'x'); rack(22.5, 8.1, 7.2, 'x');
  for (const [x, z, p] of [[13, 4, 4.5], [16.5, -5.5, 4], [18.8, 4, 4], [22.8, -.5, 4], [25.8, 5.5, 4]]) lamp(x, H - .02, z, WHITE, p, 'z');
  alarm(26.75, 2.6, -6, 'x', 4); pipe(V(11.6, 4, 8.5), V(26.8, 4, 8.5)); crate(12.4, crate(12.4, 0, -7.6, 1.3), -7.6, 1); barrel(25.9, 0, 7.6, 'drumYellow'); barrel(25.2, 0, 8.2, 'drumBlue');
  for (const [x0, z0, x1, z1] of [[17.85, -3.15, 18, 1.15], [19.15, -3.15, 19.3, 1.15], [18, -3.15, 19.15, -3], [18, 1, 19.15, 1.15]]) b.slab('hazard', x0, -.02, z0, x1, .08, z1);

  // ---- lab with the broken floor
  const hole = [-20, -3, -16, 1];
  b.room(-25, 0, -9, -11.2, 4, 4);
  deck('tile', -25.2, -9.2, -11, 4.2, 0, .5, hole); b.slab('plaster', -25.2, 4, -9.2, -11.2, 4.4, 4.2);
  wall('x', -25, -9.2, 4.2, 0, 4); wall('z', -9, -25.2, -11.2, 0, 4); wall('z', 4, -25.2, -11.2, 0, 4);
  beams(-25, -9, -11.2, 4, 4, 3, 'z');
  lamp(-18, 3.98, -6, WARM, 4.5, 'x', 'glowWarm'); lamp(-22.8, 3.98, 1, WHITE, 3); lamp(-13.4, 3.98, 1.6, WHITE, 3);
  for (let i = 0; i < 6; i++) b.box('locker', V(-24.4, 1, -6.9 + i * .72), V(.6, 2, .68), {}, 1.2);
  for (const x of [-21, -15.6]) { b.box('steel', V(x, .85, -8.3), V(2.2, .1, .8)); for (const s of [-1, 1]) b.box('steel', V(x + s, .42, -8.3), V(.08, .84, .7)); b.box('metal', V(x, 1.7, -8.72), V(2.2, 1.2, .1), {}, 1); }
  crate(-18.3, 0, -8.2, 1); rack(-13, 3.05, 2.4, 'x'); rack(-16.5, 3.05, 2.4, 'x');
  b.box('metal', V(-24.2, 1.5, 2.6), V(1, 3, 1.6), {}, 1); // server cabinet
  for (let i = 0; i < 14; i++) b.box(R() < .6 ? 'glowGreen' : 'glowRed', V(-23.68, R(.5, 2.7), 2 + R(0, 1.2)), V(.04, .05, .09)); b.light(-23, 1.5, 2.6, GREEN, .8);
  for (let i = 0; i < 18; i++) { // cracked edge and rubble
    const s = i % 4, k = R(.1, .9), x = s < 2 ? hole[0] + 4 * k : s === 2 ? hole[0] : hole[2], z = s < 2 ? (s ? hole[3] : hole[1]) : hole[1] + 4 * k;
    b.box('concrete', V(x, R(-.24, -.1), z), V(R(.6, 1.3), .32, R(.6, 1.3)), { yaw: R(0, 3), pitch: R(-.14, .14), roll: R(-.14, .14) });
  }
  b.box('concrete', V(-14.8, .25, -3.4), V(1.2, .3, .9), { yaw: .5, roll: .35 }); b.box('concrete', V(-21.4, .16, -4.2), V(.9, .22, .7), { yaw: 1.1, pitch: .2 });

  // ---- tunnel underneath
  const lo = -5, up = -2.5;
  b.room(-22, lo, -3, 21, up, 1); b.room(hole[0], up - .01, hole[1], hole[2], .01, hole[3]); b.room(shaft[0], up - .01, shaft[1], shaft[2], .01, shaft[3]);
  deck('dirt', -22.2, -3.2, 21.2, 1.2, lo, .5);
  for (const [x0, x1] of [[-22.2, hole[0]], [hole[2], shaft[0]], [shaft[2], 21.2]]) b.slab('concrete', x0, up, -3.2, x1, -.5, 1.2);
  b.slab('concrete', -22.2, lo, -3.4, 21.2, -.5, -3); b.slab('concrete', -22.2, lo, 1, 21.2, -.5, 1.4); b.slab('concrete', -22.4, lo, -3.2, -22, up, 1.2); b.slab('concrete', 21, lo, -3.2, 21.4, up, 1.2);
  for (const x of [-12, -5, 2, 9, 15]) { b.slab('rust', x - .12, lo, -3, x + .12, up, -2.75); b.slab('rust', x - .12, lo, .75, x + .12, up, 1); b.slab('rust', x - .12, up - .25, -3, x + .12, up, 1); }
  pipe(V(-15.8, -3, .55), V(17.5, -3, .55), .14); pipe(V(-21.8, -4.6, -2.6), V(20.8, -4.6, -2.6), .22);
  for (let i = 0; i < 12; i++) b.blob('concrete', V(R(-20, -16.2), lo + R(0, 1.3), R(-2.6, .6)), V(R(.5, 1.1), R(.4, .8), R(.5, 1)), R, .16);
  b.blob('concrete', V(-18.6, lo + 1, -1.4), V(1.6, 1.5, 1.4), R, .12);
  for (const y of [-4.2, -3.5, -2.8, -2.1, -1.4, -.7]) b.slab('rust', 18, y - .04, -2.98, 19.15, y + .04, -2.86);
  b.box('glowRed', V(-8.5, up - .08, -1), V(.5, .1, .3)); b.light(-8.5, up - .5, -1, RED, 2.6); lamp(5.5, up, -1, WARM, 2, 'x', 'glowWarm'); b.box('glowRed', V(13, up - .08, -1), V(.5, .1, .3)); b.light(13, up - .5, -1, RED, 2.6); lamp(19.6, up, -.4, WARM, 1.6, 'z', 'glowWarm');
  b.light(-18, -2.2, -1, WARM, 3.2); lamp(-13.5, up, -1, WARM, 2.4, 'x', 'glowWarm'); lamp(-2, up, -1, WHITE, 1.8);
  crate(-1.5, lo, -1.9, 1); crate(10.9, lo, 0, 1.1); barrel(-13.6, lo, .2, 'drumYellow', 1);

  // ---- flooded hall
  const top = 7, deep = -1.7;
  b.room(-11, deep, -29, 11, top, -9.2);
  b.slab('aqua', -11.2, deep - .4, -29.2, 11.2, deep, -11.5); b.slab('aqua', -11.2, deep - .4, -11.5, 11.2, 0, -9.2);
  b.slab('aqua', -11.2, deep, -29.2, 11.2, 0, -26.6);
  b.slab('plaster', -11.2, top, -29.2, 11.2, top + .4, -9);
  for (const s of [-1, 1]) { b.slab('aqua', Math.min(s * 11, s * 11.4), deep - .4, -29.2, Math.max(s * 11, s * 11.4), 2.2, -9); b.slab('plaster', Math.min(s * 11, s * 11.4), 2.2, -29.2, Math.max(s * 11, s * 11.4), top, -9); }
  b.slab('aqua', -11.4, deep, -29.4, 11.4, 2.2, -29); b.slab('plaster', -11.4, 2.2, -29.4, 11.4, top, -29); b.slab('plaster', -11.2, H, -9.4, 11.2, top, -9.2);
  for (const [x, z, s, y] of [[-1, -13.4, 2, -.1], [2.4, -15.4, 1.8, .15], [-3.6, -15.9, 1.8, .1], [-.4, -18.2, 1.7, .4], [4.6, -18.8, 1.6, .7], [-6.4, -18.9, 1.7, .4], [-3, -21.2, 1.8, .2], [2, -21.6, 1.8, .6], [6.8, -22.4, 1.8, .2], [-7, -23, 1.8, .7], [-.8, -24.3, 1.7, .1], [4, -24.8, 1.6, .2]]) {
    b.slab('aqua', x - s / 2, y - .3, z - s / 2, x + s / 2, y, z + s / 2, {}, 1); b.slab('steel', x - .2, deep, z - .2, x + .2, y - .3, z + .2);
  }
  // tower with a wet, slippery slide back down
  b.slab('aqua', 7.6, 0, -29, 11, 3.6, -26.6); for (const [y, w] of [[.9, 1.9], [1.8, 1.3], [2.7, .7]]) b.slab('aqua', 7.6 - w, 0, -28.8, 7.6, y, -27.2);
  b.box('slide', V(9.8, 1.68, -22.75), V(1.7, .25, 8.6), { pitch: -.45, slipPercentage: 1 });
  for (const x of [-7, 0, 7]) b.slab('steel', x - .15, top - .4, -29, x + .15, top, -9.4);
  pipe(V(-10.6, 4.2, -9.6), V(-10.6, 4.2, -28.8), .18); pipe(V(-10.6, 4.2, -20), V(10.8, 4.2, -20), .16);
  for (const [x, z] of [[-6, -13], [5, -13], [0, -19], [-6, -25], [6, -25]]) lamp(x, top - .02, z, AQUA, 9);
  b.water = { x0: -11, z0: -26.6, x1: 11, z1: -11.5, y: -1.15 };
  return b;
}
