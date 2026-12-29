// Drives a real server with real Socket.IO clients.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { createServer } from 'node:http';
import { startServer } from '../server/index.js';

let srv, url, cloud;
const cloudData = {};      // stands in for the Firebase database
const dataDir = mkdtempSync(join(tmpdir(), 'idleblox-'));
const open = [];
before(async () => {
  cloud = createServer((q, r) => r.end(JSON.stringify(cloudData[q.url.slice(1, -5)] ?? null)));
  await new Promise((ok) => cloud.listen(0, ok));
  srv = await startServer({ port: 0, dataDir, adminKey: 'admin-key-for-tests', cloudUrl: `http://localhost:${cloud.address().port}` }); url = `http://localhost:${srv.port}`; });
after(async () => { open.forEach((s) => s.close()); await srv.close(); cloud.close(); cloud.closeAllConnections(); rmSync(dataDir, { recursive: true, force: true }); });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function client() {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  open.push(s);
  s.ask = (ev, d) => s.emitWithAck(ev, d);
  s.log = [];
  s.onAny((ev, d) => (ev === 'snap' ? (s.snap = d) : s.log.push([ev, d])));
  s.got = (ev) => s.log.filter((l) => l[0] === ev).map((l) => l[1]);
  return s;
}
const settings = (o = {}) => ({ name: 'Test', isPublic: true, build: 'everyone', maxPlayers: 4, ...o });
async function pair(o, map = 'flat') {
  const a = client(), b = client();
  const ra = await a.ask('create', { name: 'Ann', map, settings: settings(o) });
  const rb = await b.ask('join', { name: 'Bob', code: ra.init.code });
  return { a, b, ra, rb, code: ra.init.code };
}
const posOf = (snap, id) => snap.p.find((p) => p[0] === id);

test('create, join by code, see each other move, chat, leave', async () => {
  const { a, b, ra, rb, code } = await pair();
  assert.match(code, /^[A-Z2-9]{6}$/);
  assert.equal(rb.init.players.length, 2);
  await sleep(120);
  const before = posOf(b.snap, ra.init.you);
  for (let s = 1; s <= 30; s += 3) { a.emit('in', [0, 1, 2].map((i) => [s + i, 0, 1, 0, 0])); await sleep(50); }
  await sleep(120);
  assert.ok(posOf(b.snap, ra.init.you)[3] < before[3] - 1.5, 'Bob sees Ann move');
  a.emit('chat', '  hello\u202e <b>there</b> ');
  await sleep(80);
  assert.equal(b.got('chat').at(-1).text, 'hello <b>there</b>');
  a.close();
  await sleep(150);
  assert.equal(b.got('leave').length, 1);
  assert.equal(b.got('host').at(-1).id, rb.init.you, 'host passes on');
});

test('private rooms are unlisted, public rooms are listed, full rooms refuse', async () => {
  const p = await pair({ isPublic: false });
  const q = await pair({ isPublic: true, maxPlayers: 2 });
  const { rooms } = await p.a.ask('rooms', {});
  assert.ok(!rooms.some((r) => r.code === p.code) && rooms.some((r) => r.code === q.code));
  assert.match((await client().ask('join', { name: 'C', code: q.code })).error, /full/);
  assert.match((await client().ask('join', { name: 'C', code: 'ZZZZZZ' })).error, /No room/);
});

test('speed hacking and position spoofing do nothing', async () => {
  const { a, b, ra } = await pair();
  await sleep(100);
  const z0 = posOf(b.snap, ra.init.you)[3], t0 = Date.now();
  let seq = 0;
  while (Date.now() - t0 < 1000) {      // ten times too many inputs, oversized movement
    a.emit('in', Array.from({ length: 30 }, () => [++seq, 0, 1, 0, 0]));
    a.emit('snap', { s: [999, 999, 999] });
    await sleep(50);
  }
  await sleep(100);
  const moved = Math.abs(posOf(b.snap, ra.init.you)[3] - z0);
  assert.ok(moved > 3 && moved < 13, `moved ${moved}, honest walking covers about 8`);
});

test('malformed messages do not break the room', async () => {
  const { a, b } = await pair();
  for (const ev of ['in', 'chat', 'edit', 'use', 'emote', 'respawn', 'avatar', 'settings', 'kick', 'create', 'join', 'rooms'])
    for (const v of [null, undefined, 5, 'x', [], {}, [[]], [[1, 2, 3, 4, 5, 6]], [[NaN, 'a', {}, [], null]], { __proto__: null, code: {} }]) a.emit(ev, v);
  await sleep(200);
  b.emit('chat', 'still here');
  await sleep(100);
  assert.equal(b.got('chat').at(-1).text, 'still here');
  assert.ok(Date.now() - b.snap.t < 500);
});

test('building is validated', async () => {
  const { a, b, code } = await pair({ build: 'host' });
  a.emit('edit', [[3, 0, 3, 0, 8]]);
  await sleep(80);
  assert.deepEqual(b.got('edit').at(-1).cells, [3, 0, 3, 0, 8]);
  const n = b.got('edit').length;
  b.emit('edit', [[4, 0, 3, 0, 8]]);                  // not the host
  a.emit('edit', [[90, 0, 90, 0, 8]]);                // out of reach
  a.emit('edit', [[3, 500, 3, 0, 8]]);                // out of bounds
  a.emit('edit', [[3, 1, 3, 77, 8]]);                 // unknown block
  a.emit('edit', Array.from({ length: 401 }, (_, i) => [i % 20, 1, 0, 0, 0])); // too many
  await sleep(120);
  assert.equal(b.got('edit').length, n);
  assert.equal(b.got('denied').length, 1);
  b.emit('settings', { build: 'everyone' });          // only the host may
  await sleep(80);
  assert.equal(b.got('settings').length, 0);
  assert.equal((await client().ask('join', { name: 'C', code })).init.blocks.length, 5, 'late joiners get the world');
});

test('reconnecting restores progress and host', async () => {
  const { a, b, ra, code } = await pair();
  a.close();
  await sleep(100);
  const c = client();
  const r = await c.ask('join', { name: 'Ann', code, token: ra.init.token });
  assert.equal(r.init.host, r.init.you);
  assert.equal(r.init.players.length, 2);
  assert.ok(!JSON.stringify(b.log).includes(ra.init.token), 'tokens never leak to others');
});

test('host can kick, others cannot', async () => {
  const { a, b, ra, rb } = await pair();
  b.emit('kick', ra.init.you);
  await sleep(60);
  assert.equal(a.got('closed').length, 0);
  a.emit('kick', rb.init.you);
  await sleep(60);
  assert.equal(b.got('closed').length, 1);
});

test('saved worlds can be hosted, bad ones are refused, chat is rate limited', async () => {
  const a = client();
  assert.match((await a.ask('create', { map: 'flat', world: { map: 'flat', blocks: ['x'] }, settings: {} })).error, /not valid/);
  const r = await a.ask('create', { name: 'A', world: { map: 'flat', name: 'W', blocks: [1, 0, 1, 2, 3] }, settings: settings() });
  assert.deepEqual(r.init.blocks, [1, 0, 1, 2, 3]);
  for (let i = 0; i < 20; i++) a.emit('chat', 'spam ' + i);
  await sleep(100);
  assert.ok(a.got('chat').filter((m) => !m.sys).length <= 6);
});

test('server files are not exposed', async () => {
  for (const p of ['/server/index.js', '/package.json', '/node_modules/express/package.json', '/js/..%2fpackage.json'])
    assert.notEqual((await fetch(url + p)).status, 200, p);
  assert.equal((await fetch(url + '/shared/room.js')).status, 200);
});

// ---- anti-cheat ----
test('persistent cheating removes and pauses the player, others stay', async () => {
  for (const [kind, attack] of Object.entries({
    'modified movement': (s, n) => s.emit('in', [[n, 0, 9, 0, 0]]),
    'illegal building': (s) => s.emit('edit', [[3, 999, 3, 0, 0]]),
    'speed hacking': (s, n) => s.emit('in', Array.from({ length: 30 }, (_, i) => [n * 30 + i, 0, 1, 0, 0])),
  })) {
    const cid = 'cheater' + kind.replace(' ', ''), a = client(), b = client();
    const { init } = await a.ask('create', { name: 'Ann', map: 'flat', settings: settings() });
    await b.ask('join', { name: 'Bad', code: init.code, cid });
    for (let n = 1; n <= 40; n++) attack(b, n);
    await sleep(120);
    assert.match(b.got('closed')[0]?.reason || '', new RegExp(kind));
    assert.equal(a.got('leave').length, 1);
    assert.match((await b.ask('join', { name: 'Bad', code: init.code, cid })).error, /paused/);
  }
});
test('honest play, including a lag burst, raises no suspicion', async () => {
  const { a, b, ra } = await pair();
  let seq = 0;
  await sleep(300);
  for (let k = 0; k < 10; k++) a.emit('in', Array.from({ length: 30 }, () => [++seq, 0.7, 0.7, 0, 3]));   // 5 s arriving at once
  for (let k = 0; k < 10; k++) { a.emit('in', [0, 1, 2].map(() => [++seq, 0, 1, 0, 2])); await sleep(50); }
  assert.equal(a.got('closed').length, 0);
  assert.ok(!a.got('chat').some((m) => /Anti-cheat/.test(m.text)));
  assert.ok(posOf(b.snap, ra.init.you));
});

// ---- uploads ----
function png(w, h, extra) {
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), ...(extra ? [chunk(extra, Buffer.from('x'))] : []), chunk('IDAT', deflateSync(Buffer.alloc((w * 4 + 1) * h))), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
const secret = 'creator-secret-1234567890', post = (path, body) => fetch(url + '/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const thumb = png(480, 252), world = { map: 'flat', name: 'x', blocks: [1, 0, 1, 0, 3] };

test('maps: publish, browse, play together, survive restart, delete only by owner', async () => {
  const up = await post('maps', { secret, name: '<b>Tower</b>', by: 'Ann', about: 'Climb', world, thumb });
  assert.equal(up.status, 201);
  const a = client(), b = client(), ra = await a.ask('play', { name: 'Ann', game: 'c:' + up.id }), rb = await b.ask('play', { name: 'Bob', game: 'c:' + up.id });
  assert.equal(ra.init.code, rb.init.code, 'Play puts people together');
  assert.deepEqual(ra.init.blocks, world.blocks);
  assert.equal(ra.init.host, null, 'nobody can kick in matchmade rooms');
  const cat = await (await fetch(url + '/api/catalog')).text(), m = JSON.parse(cat).maps.find((x) => x.id === up.id);
  assert.equal(m.players, 2);
  assert.ok(!cat.includes(secret) && !cat.includes('owner'));
  assert.equal(JSON.parse(readFileSync(join(dataDir, 'maps', up.id + '.json'))).name, '<b>Tower</b>');
  const del = (key) => fetch(url + '/api/maps/' + up.id, { method: 'DELETE', headers: { 'x-creator-key': key } }).then((r) => r.status);
  assert.equal(await del('someone-else-entirely'), 403);
  assert.equal(await del(secret), 200);
  assert.match((await client().ask('play', { game: 'c:' + up.id })).error, /no longer/);
});
test('items: valid ones are worn by others, bad files are refused', async () => {
  const ok = await post('items', { secret, name: 'Tee', by: 'Ann', kind: 'shirt', data: png(512, 256), thumb });
  assert.equal(ok.status, 201);
  const hat = { p: [0, 0, 0, 100, 0, 0, 0, 100, 0], c: [255] };
  for (const bad of [{ kind: 'shirt', data: png(64, 64) }, { kind: 'shirt', data: Buffer.from('<svg onload=alert(1)>').toString('base64') }, { kind: 'shirt', data: png(512, 256, 'tEXt') }, { kind: 'hat', data: { ...hat, p: [1e9, 0, 0, 0, 0, 0, 0, 0, 0] } }, { kind: 'hat', data: { ...hat, c: [1, 2] } }, { kind: 'virus', data: 'x' }])
    assert.equal((await post('items', { secret, name: 'Bad', thumb, ...bad })).status, 400);
  const { a, b } = await pair();
  a.emit('avatar', { worn: { shirt: 'S' + ok.id, hat: 'S' + 'a'.repeat(24), face: 'Labcdef1' } });
  await sleep(80);
  assert.deepEqual(b.got('player').at(-1).avatar.worn, { shirt: 'S' + ok.id }, 'unknown and private items are not passed on');
  assert.equal((await fetch(url + '/api/items/../../package.json')).status, 404);
});

test('maps and items shared through Firebase work in online rooms', async () => {
  const id = 'b'.repeat(24), bad = 'c'.repeat(24), tee = 'd'.repeat(24);
  Object.assign(cloudData, { ['idleBloxWorlds/' + id]: JSON.stringify(world), [`idleBloxMaps/${id}/name`]: 'Cloud tower', ['idleBloxWorlds/' + bad]: '{"map":"nope"}', [`idleBloxMaps/${bad}/name`]: 'Bad', ['idleBloxItemData/' + tee]: JSON.stringify({ kind: 'shirt', data: png(512, 256) }) });
  const a = client(), b = client(), worn = { shirt: 'S' + tee, hat: 'S' + tee };
  const ra = await a.ask('play', { name: 'Ann', game: 'c:' + id, avatar: { worn } }), rb = await b.ask('play', { name: 'Bob', game: 'c:' + id });
  assert.equal(ra.init.code, rb.init.code);
  assert.deepEqual(ra.init.blocks, world.blocks);
  assert.equal(ra.init.settings.name, 'Cloud tower');
  assert.deepEqual(rb.init.players.find((p) => p.name === 'Ann').avatar.worn, { shirt: 'S' + tee }, 'an item only fits its own kind');
  b.emit('avatar', { worn });
  await sleep(150);
  assert.deepEqual(a.got('player').at(-1).avatar.worn, { shirt: 'S' + tee });
  assert.match((await client().ask('play', { game: 'c:' + bad })).error, /no longer/);
  assert.match((await client().ask('create', { game: 'c:../../users' })).error, /no longer/);
});
