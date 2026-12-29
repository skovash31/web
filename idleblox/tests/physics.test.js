import test from 'node:test';
import assert from 'node:assert/strict';
import { getMap, MAP_INFO } from '../shared/maps.js';
import { GAMES } from '../shared/games.js';
import { World } from '../shared/world.js';
import { newState, step, EV, stepBall } from '../shared/physics.js';
import { BLOCK_ID } from '../shared/blocks.js';
import { BTN } from '../shared/constants.js';
import { cleanWorld, cleanChat, cleanName, cleanText } from '../shared/validate.js';

const env = { gravity: 1, canFly: false };
const idle = { mx: 0, mz: 0, yaw: 0, b: 0 };
const run = (s, w, n, inp = idle, e = env) => { for (let i = 0; i < n; i++) step(s, inp, w, e); return s; };

test('spawn points are safe on every map', () => {
  const all = new Set([...MAP_INFO.map((m) => m.id), ...GAMES.map((g) => g.map)]);
  for (const id of all) for (const sp of [...getMap(id).spawns, ...(getMap(id).arena || []), ...(getMap(id).lobby || [])]) {
    const s = run(newState(...sp), new World(getMap(id)), 120);
    assert.equal(s.g, 1, `${id} grounded`);
    assert.ok(Math.abs(s.y - sp[1]) < 0.5 && Math.abs(s.x - sp[0]) < 0.01, `${id} stays put`);
  }
});

test('walking, sprinting and jumping', () => {
  const w = new World(getMap('flat'));
  const a = run(newState(0, 0, 0), w, 60, { ...idle, mz: 1 });
  assert.ok(a.z < -6 && a.z > -7.1, 'walks forward ' + a.z);
  const b = run(newState(0, 0, 0), w, 60, { ...idle, mz: 1, b: BTN.SPRINT });
  assert.ok(b.z < -9.5, 'sprint is faster');
  const j = run(newState(0, 0, 0), w, 5);
  let top = 0;
  for (let i = 0; i < 40; i++) { step(j, { ...idle, b: i === 0 ? BTN.JUMP : 0 }, w, env); top = Math.max(top, j.y); }
  assert.ok(top > 1.9 && top < 2.4, 'jump height ' + top);
});

test('blocks collide, slabs are stepped up, fly needs permission', () => {
  const w = new World(getMap('flat'));
  for (let x = -2; x < 3; x++) w.setBlock(x, 0, -4, BLOCK_ID.BLOCK), w.setBlock(x, 0, 4, BLOCK_ID.SLAB);
  assert.ok(run(newState(0, 0, 0), w, 120, { ...idle, mz: 1 }).z > -3.1, 'stopped by wall');
  assert.ok(run(newState(0, 0, 0), w, 60, { ...idle, mz: -1 }).z > 5, 'walked over slab');
  assert.ok(run(newState(0, 0, 0), w, 60, { ...idle, b: BTN.FLY | BTN.JUMP }).y < 3);
  assert.ok(run(newState(0, 0, 0), w, 60, { ...idle, b: BTN.FLY | BTN.JUMP }, { ...env, canFly: true }).y > 8);
});

test('every hop on every map can be jumped', () => {
  for (const { id } of MAP_INFO) {
    const w = new World(getMap(id));
    getMap(id).hops.forEach(([from, to], n) => {
      let ok = false;
      for (let delay = 0; delay < 60 && !ok; delay += 2) for (const b of [0, BTN.SPRINT]) {
        const s = newState(from[0], from[1] + 0.02, from[2]);
        for (let i = 0; i < 240; i++) {
          const dx = to[0] - s.x, dz = to[2] - s.z, d = Math.hypot(dx, dz);
          const inp = { mx: 0, mz: d > 0.25 ? 1 : 0, yaw: Math.atan2(-dx, -dz), b: b | (i >= delay && s.y < to[1] + 0.5 ? BTN.JUMP : 0) };
          step(s, inp, w, env);
          if (s.ev & EV.LAVA || s.y < from[1] - 6) break;
          if ((s.g || s.ev & EV.BOUNCE) && Math.abs(s.y - to[1]) < 0.15 && d < to[3] / 2 + 0.36) { ok = true; break; }
        }
        if (ok) break;
      }
      assert.ok(ok, `${id} hop ${n}: ${from.map((v) => v.toFixed(1))} -> ${to.map((v) => v.toFixed(1))}`);
    });
  }
});

test('mountain stairs can be walked', () => {
  const s = run(newState(0, 0, -2), new World(getMap('frost')), 420, { ...idle, mz: 1 });
  assert.ok(s.y > 17, 'climbed to ' + s.y);
});

test('ball settles on the ground', () => {
  const w = new World(getMap('flat')), b = { x: 0, y: 5, z: 0, vx: 3, vy: 0, vz: 0, r: 0.5 };
  for (let i = 0; i < 900; i++) stepBall(b, w, 1);
  assert.ok(Math.abs(b.y - 0.5) < 0.1 && Math.abs(b.vy) < 1);
});

test('untrusted text and worlds are cleaned', () => {
  assert.equal(cleanText('a\u202eb\u0000  c\u200b', 50), 'a b c');
  assert.equal(cleanChat('x'.repeat(999), 160).length, 160);
  assert.equal(cleanName('   '), 'Guest');
  assert.equal(cleanText({ toString: () => 'x' }, 5), '');
  assert.equal(cleanWorld({ map: 'nope', blocks: [] }), null);
  assert.equal(cleanWorld({ map: 'flat', blocks: [0, 0, 0, 999, 0] }), null);
  assert.equal(cleanWorld({ map: 'flat', blocks: [0, 0, 0] }), null);
  assert.deepEqual(cleanWorld({ map: 'flat', blocks: [1, 2, 3, 0, 4] }).blocks, [1, 2, 3, 0, 4]);
});
