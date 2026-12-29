// Game rules, driven directly on a Room with a controlled clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../shared/room.js';
import { BLOCK_ID } from '../shared/blocks.js';

function setup(map, mode = 'edit', game) {
  const log = [];
  let now = 1000;
  const room = new Room({ code: 'T', map, mode, game, settings: { build: 'everyone', maxPlayers: 4 }, send: (id, ev, d) => ev !== 'snap' && log.push([id, ev, structuredClone(d)]), now });
  const { player: p } = room.addPlayer({ name: 'A' }, now);
  let seq = 0;
  const run = (ticks) => { for (let i = 0; i < ticks; i++) { now += 50; room.handle(p.id, 'in', [[++seq, 0, 0, 0, 0], [++seq, 0, 0, 0, 0], [++seq, 0, 0, 0, 0]], now); room.tick(now); } };
  const put = (x, y, z) => { Object.assign(p.s, { x, y, z, vx: 0, vy: 0, vz: 0 }); run(4); };
  return { room, p, log, run, put, got: (ev) => log.filter((l) => l[1] === ev).map((l) => l[2]), now: () => now };
}

test('start, checkpoint, death and finish', () => {
  const { room, p, put, run, got } = setup('obby', 'obby');
  put(0, 10.2, 0);
  assert.ok(p.runStart);
  put(0, 13.7, -29);
  assert.equal(got('checkpoint').length, 1);
  put(0, 13.1, -41);                                  // lava
  assert.equal(got('died').length, 1);
  run(25);
  assert.ok(Math.abs(p.s.z + 29) < 1, 'back at the checkpoint');
  assert.equal(p.score, 1);
  put(34, 50.3, 39);
  assert.ok(got('run').at(-1).finished > 0);
  assert.ok(p.coins >= 25 && p.best > 0);
  const c = p.coins;
  put(36, 50.3, 39); put(36, 50.3, 40);
  assert.equal(p.coins, c, 'the finish cannot be farmed');
  assert.equal(room.players.size, 1);
});

test('coins are collected once and come back', () => {
  const { p, put, run, got } = setup('city');
  put(6.2, 0.3, 0);
  assert.equal(p.coins, 1);
  run(20);
  assert.equal(p.coins, 1);
  run(400);
  assert.ok(got('coin').some((c) => c.by === undefined));
});

test('kicking the ball into the goal scores', () => {
  const { room, p, run, got } = setup('city');
  Object.assign(room.balls[0], { x: 47, y: 0.6, z: 34, vx: 18, vz: 0, kicker: p.id });
  run(30);
  assert.equal(got('goal').length, 1);
  assert.equal(p.coins, 5);
  assert.ok(Math.abs(room.balls[0].x - 32) < 2, 'ball goes back to the centre');
});

test('doors open, block when closed, and never close on someone', () => {
  const { room, p, put, got, now } = setup('city');
  const d = room.world.doors[0], x = (d.x0 + d.x1) / 2, z = (d.z0 + d.z1) / 2;
  put(x, 0.3, z + 1.5);
  room.handle(p.id, 'use', null, now());
  assert.equal(d.open, true);
  put(x, 0.25, z);
  room.handle(p.id, 'use', null, now());
  assert.equal(d.open, true);
  assert.equal(got('denied').length, 1);
});

test('placed spawn, bounce and coin blocks work', () => {
  const { room, p, put, run, now } = setup('flat');
  room.handle(p.id, 'edit', [[6, 0, 6, BLOCK_ID.SPAWN, 0], [4, 0, 0, BLOCK_ID.BOUNCE, 0], [-4, 0, 0, BLOCK_ID.COIN, 0]], now());
  put(-3.5, 0.1, 0.5);
  assert.equal(p.coins, 1);
  put(4.5, 1.1, 0.5);
  let top = 0;
  for (let i = 0; i < 20; i++) { run(1); top = Math.max(top, p.s.y); }
  assert.ok(top > 5, 'bounced to ' + top);
  run(10);
  room.handle(p.id, 'respawn', null, now());
  assert.ok(Math.abs(p.s.x - 6.5) < 0.1 && p.s.y >= 1);
});

test('flying or building cancels a timed run', () => {
  const { room, p, put, got, now } = setup('obby');
  put(0, 10.2, 0);
  assert.ok(p.runStart);
  room.handle(p.id, 'edit', [[5, 10, 6, 0, 0]], now());
  assert.equal(p.runStart, null);
  put(34, 50.3, 39);
  assert.equal(p.best, null);
  assert.match(got('denied')[0].reason, /cancels a timed run/);
});

// ---- games ----
import { GAMES, lavaY } from '../shared/games.js';
import { ITEMS, COLLECT, CLAIM, spotAt, priceOf } from '../shared/tycoon.js';
import { BTN } from '../shared/constants.js';
import { World } from '../shared/world.js';
import { getMap } from '../shared/maps.js';

test('nobody can build or fly inside a game', () => {
  for (const g of GAMES) {
    const { room, p, got, now } = setup(g.map, g.mode, g.id);
    const n = room.world.blocks.size;
    room.handle(p.id, 'edit', [[1, 1, 1, 0, 0]], now());
    assert.equal(room.world.blocks.size, n, g.id);
    assert.equal(got('denied').length, 1);
    room.handle(p.id, 'settings', { build: 'everyone', gravity: 'low' }, now());
    assert.equal(room.canBuild(p), false);
    const y = p.s.y;
    let t = now(), seq = 9000;
    for (let i = 0; i < 20; i++) { t += 50; room.handle(p.id, 'in', [1, 2, 3].map(() => [++seq, 0, 0, 0, BTN.FLY | BTN.JUMP]), t); room.tick(t); if (g.mode !== 'lava') assert.ok(p.s.y < y + 7, g.id + ' stays down'); assert.equal(p.s.fly, 0); }
  }
});

test('tycoon: claim, buy everything, rebirth, and hand the plot back', () => {
  const { room, p, put, run, got } = setup('tycoon', 'tycoon', 'tycoon');
  const go = (n, [u, v]) => { const [x, z] = spotAt(n, u, v); put(x, 0.05, z); };
  go(2, CLAIM);
  assert.equal(p.ty.plot, 2);
  go(2, ITEMS[0].pad);
  assert.deepEqual(p.ty.owned, ['d1']);
  run(40);
  go(2, COLLECT);
  assert.ok(p.ty.cash >= 8 && p.ty.cash < 20, 'earned ' + p.ty.cash);
  go(2, ITEMS[1].pad);
  assert.equal(p.ty.owned.length, 1, 'cannot buy without the money');
  for (let i = 0; i < ITEMS.length * 2 && p.ty.rebirths === 0; i++) for (const it of ITEMS) if (!p.ty.owned.includes(it.id) && it.need.every((q) => p.ty.owned.includes(q))) { p.ty.cash = priceOf(it, 0); go(2, it.pad); if (p.ty.rebirths) break; assert.ok(p.ty.owned.includes(it.id), it.id); }
  assert.equal(p.ty.rebirths, 1);
  assert.deepEqual(p.ty.owned, []);
  room.removePlayer(p.id, 1e9);
  assert.equal(room.world.blocks.size, 0, 'the plot is cleared');
  assert.ok(got('bought').length === ITEMS.length);
});

test('tycoon pads and stairs are reachable in a finished building', () => {
  const { room, p, put } = setup('tycoon', 'tycoon', 'tycoon');
  put(...((a) => [a[0], 0.05, a[1]])(spotAt(0, ...CLAIM)));
  for (const it of ITEMS.slice(0, -1)) { p.ty.cash = 1e9; const [x, z] = spotAt(0, ...it.pad); put(x, 0.05, z); assert.ok(p.ty.owned.includes(it.id), it.id); }
  for (const it of ITEMS) { const [x, z] = spotAt(0, ...it.pad); assert.equal(room.world.query(x - 0.36, 0.1, z - 0.36, x + 0.36, 1.9, z + 0.36).length, 0, it.id + ' pad is clear'); }
  const [x, z] = spotAt(0, -11, 22), s = Object.assign(p.s, { x: x + 0.5, y: 0.05, z, vx: 0, vz: 0 });
  let t = 1e7, seq = 1e6; room.last = t;
  for (let i = 0; i < 60; i++) { t += 50; room.handle(p.id, 'in', [1, 2, 3].map(() => [++seq, 0, 1, 0, 0]), t); room.tick(t); }
  assert.ok(p.s.y > 4.3, 'walked upstairs to ' + s.y);
});

test('lava: rounds start, the lava kills, survivors win', () => {
  const { room, p, run, put, got } = setup('lava', 'lava', 'lava');
  assert.ok(p.s.y > 55, 'waits in the lobby');
  run(300);
  assert.equal(room.phase.name, 'play');
  assert.ok(p.s.y < 5, 'moved to the city');
  run(300);
  assert.equal(got('died').length, 1);
  assert.ok(room.phase.name === 'wait' && p.score === 0);
  run(300);
  assert.equal(room.phase.name, 'play');
  for (let i = 0; i < 300 && room.phase.name === 'play'; i++) put(30, 25.6, -42);
  assert.equal(p.score, 1);
  assert.ok(lavaY(room.phase, 0) < -50);
});

test('swords: hits need range and direction, knockouts score, bots fill in and leave', () => {
  const { room, p, run, log, now } = setup('arena', 'swords', 'swords');
  run(8);
  assert.equal(room.players.size, 4);
  assert.equal(room.humans, 1);
  const [q, ...rest] = [...room.players.values()].filter((x) => x.bot);
  let t = now() + 1e4;
  const place = () => { room.phase.until = t + 1e6; Object.assign(p.s, { x: 0, y: 1.6, z: 2 }); Object.assign(q.s, { x: 0, y: 1.6, z: 0 }); rest.forEach((r) => { r.dead = 1e12; }); q.safe = 0; };
  place(); room.swing(p, Math.PI, t); assert.equal(q.hp, 100, 'facing away');
  place(); q.s.z = -4; room.swing(p, 0, (t += 1000)); assert.equal(q.hp, 100, 'too far');
  place(); room.swing(p, 0, (t += 1000)); room.swing(p, 0, t + 50); assert.equal(q.hp, 80, 'one hit per swing');
  for (let i = 0; i < 4; i++) { place(); room.swing(p, 0, (t += 1000)); }
  assert.ok(q.dead && p.score === 1);
  room.handle(p.id, 'hit', { evil: 1 }, t); room.handle(p.id, 'hit', NaN, t);
  assert.ok(log.some((l) => l[1] === 'swing'));
  room.addPlayer({ name: 'B' }, t); room.tick(t + 50);
  assert.equal(room.players.size, 4, 'a bot made room');
  for (const h of [...room.players.values()].filter((x) => !x.bot)) room.removePlayer(h.id, t);
  assert.equal(room.players.size, 0);
});

test('king of the mountain: bots climb up and the summit scores', () => {
  const { room, run } = setup('frost', 'hill', 'hill');
  run(900);
  assert.ok([...room.players.values()].some((q) => q.bot && q.score > 3), JSON.stringify([...room.players.values()].map((q) => [q.name, q.score, q.s.x | 0, q.s.y | 0, q.s.z | 0])));
});

test('obby stages can be skipped for coins', () => {
  const { room, p, put, now } = setup('obby', 'obby', 'obby');
  room.handle(p.id, 'skip', null, now());
  assert.equal(p.score, 0);
  p.coins = 10; room.handle(p.id, 'skip', null, now());
  assert.ok(p.score === 1 && p.coins === 0 && Math.abs(p.s.z + 29) < 1);
  put(0, 14.1, -53); assert.equal(p.score, 2);
  assert.equal(room.stages.length, 9);
});
