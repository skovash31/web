import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApi } from '../store.js';
import { cussing, PATTERN } from '../filter.js';
import { BAD, GOOD } from './words.js';

function setup() {
  let state;
  const blobs = new Map();
  const api = createApi({ async update(fn) {
    const queue = [];
    const out = fn(structuredClone(state), { put: (id, b) => queue.push(() => blobs.set(id, b)), delete: id => queue.push(() => blobs.delete(id)) });
    if (out.state) state = structuredClone(out.state);
    queue.forEach(f => f());
    return structuredClone(out.result);
  } });
  const as = async handle => {
    try { await api('POST', '/login', { handle }); } catch { await api('POST', '/signup', { handle, name: handle }); }
  };
  return { api, as, blobs };
}
const pic = (alt = '') => ({ blob: 'fake-bytes', w: 10, h: 5, alt });
const status = code => e => e.status === code;

test('first run is empty: no made-up people or notes', async () => {
  const { api } = setup();
  assert.equal((await api('GET', '/feed')).posts.length, 0);
  assert.equal((await api('GET', '/me')).profiles.length, 0);
  assert.equal((await api('GET', '/discover')).people.length, 0);
  await assert.rejects(api('POST', '/login', { handle: 'junip' }), status(404));
  await assert.rejects(api('POST', '/posts', { body: 'hi' }), status(401));
});

test('made-up people from older versions are removed', async () => {
  let state = { seq: 9, last: 0, me: null, users: [
    { id: 1, handle: 'junip', name: 'J', bio: '', color: '#0b6b57', photo: null, sample: true, at: 1 },
    { id: 2, handle: 'real', name: 'R', bio: '', color: '#0b6b57', photo: null, sample: false, at: 1 }],
    posts: [{ id: 3, userId: 1, parentId: null, isReply: false, body: 'fake', at: 5, images: [] },
      { id: 4, userId: 2, parentId: 3, isReply: true, body: 'mine', at: 6, images: [] }],
    likes: [{ postId: 4, userId: 1, at: 7 }], echoes: [], saves: [], follows: [{ from: 2, to: 1, at: 8 }], friends: [],
    notices: [{ id: 5, userId: 2, actorId: 1, kind: 'like', postId: 4, at: 7, seen: false }] };
  const api = createApi({ async update(fn) { const out = fn(structuredClone(state), { put() {}, delete() {} }); if (out.state) state = out.state; return out.result; } });
  await api('GET', '/feed');
  assert.deepEqual(state.users.map(u => u.handle), ['real']);
  assert.deepEqual(state.posts.map(p => [p.body, p.parentId]), [['mine', null]]);
  assert.deepEqual([state.likes.length, state.follows.length, state.notices.length], [0, 0, 0]);
});

test('pictures: stored, optional text, limit, removed with the note', async () => {
  const { api, as, blobs } = setup();
  await as('painter');
  const p = await api('POST', '/posts', { body: '', images: [pic('a cat'), pic()] });
  assert.deepEqual([p.images.length, p.images[0].alt, blobs.size], [2, 'a cat', 2]);
  await assert.rejects(api('POST', '/posts', { body: '' }), status(400));
  await assert.rejects(api('POST', '/posts', { body: 'x', images: Array(5).fill(pic()) }), status(400));
  assert.equal(blobs.size, 2);
  await api('DELETE', `/posts/${p.id}`);
  assert.equal(blobs.size, 0);
});

test('profile photo: replaced, kept, removed', async () => {
  const { api, as, blobs } = setup();
  await as('painter');
  const base = { name: 'P', bio: '', color: '#0b6b57' };
  await api('PATCH', '/me', { ...base, photo: 'one' });
  await api('PATCH', '/me', { ...base, photo: 'two' });
  assert.deepEqual([...blobs.values()], ['two']);
  assert.ok((await api('PATCH', '/me', base)).user.photo);
  assert.equal((await api('PATCH', '/me', { ...base, photo: null })).user.photo, null);
  assert.equal(blobs.size, 0);
});

test('likes, notifications and private saves', async () => {
  const { api, as } = setup();
  await as('ann_t');
  const { id } = await api('POST', '/posts', { body: 'hello @ben_t' });
  await as('ben_t');
  await api('PUT', `/posts/${id}/like`);
  assert.equal((await api('PUT', `/posts/${id}/like`)).likes, 1);
  await api('PUT', `/posts/${id}/save`);
  assert.equal((await api('GET', '/saved')).posts[0].id, id);
  await assert.rejects(api('DELETE', `/posts/${id}`), status(403));
  await as('ann_t');
  assert.equal((await api('GET', '/saved')).posts.length, 0);
  assert.deepEqual((await api('GET', '/notifications')).items.map(n => n.kind), ['like']);
});

test('following feed, echoes, and threads with a deleted parent', async () => {
  const { api, as } = setup();
  await as('grower');
  const tomato = await api('POST', '/posts', { body: 'one tomato' });
  await as('star');
  const root = await api('POST', '/posts', { body: 'root #Lantern' });
  await api('PUT', '/posts/' + (await api('GET', '/search?q=tomato')).posts[0].id + '/echo');
  assert.ok(tomato.id);
  await as('fan');
  await api('PUT', '/users/star/follow');
  const feed = await api('GET', '/feed?tab=following');
  assert.deepEqual([feed.posts[0].echoedBy.handle, feed.posts[1].id], ['star', root.id]);
  assert.equal((await api('GET', '/search?q=%23lantern')).posts[0].id, root.id);
  const reply = await api('POST', '/posts', { body: 'reply', parentId: root.id });
  await as('star');
  await api('DELETE', `/posts/${root.id}`);
  const left = (await api('GET', `/posts/${reply.id}`)).post;
  assert.deepEqual([left.isReply, left.parentId], [true, null]);
});

test('pages cover everything exactly once', async () => {
  const { api, as } = setup();
  await as('prolific');
  for (let i = 0; i < 45; i++) await api('POST', '/posts', { body: `n${i}` });
  const seen = [];
  let next = '';
  do {
    const page = await api('GET', `/users/prolific/posts?before=${next}`);
    seen.push(...page.posts.map(p => p.body));
    next = page.next;
  } while (next);
  assert.deepEqual(seen, Array.from({ length: 45 }, (_, i) => `n${44 - i}`));
});

test('friend requests: ask, accept, feed, remove', async () => {
  const { api, as } = setup();
  await as('bea');
  const note = await api('POST', '/posts', { body: 'from bea' });
  await as('abe');
  assert.equal((await api('PUT', '/users/bea/friend')).friend, 'sent');
  assert.equal((await api('PUT', '/users/bea/friend')).friend, 'sent');
  assert.equal((await api('GET', '/feed?tab=friends')).posts.length, 0);
  await as('bea');
  assert.deepEqual((await api('GET', '/friends')).incoming.map(u => u.handle), ['abe']);
  assert.equal((await api('PUT', '/users/abe/friend')).friend, 'friends');
  await as('abe');
  assert.deepEqual((await api('GET', '/feed?tab=friends')).posts.map(p => p.id), [note.id]);
  assert.equal((await api('GET', '/notifications')).items[0].kind, 'friend_accept');
  assert.equal((await api('DELETE', '/users/bea/friend')).friend, 'none');
  await assert.rejects(api('PUT', '/users/abe/friend'), status(400));
});

test('friends can message each other, others cannot', async () => {
  const { api, as } = setup();
  await as('ann'); await as('ben'); await as('cat');
  await assert.rejects(api('POST', '/messages/ann', { body: 'hi' }), status(403));
  await as('ann'); await api('PUT', '/users/ben/friend');
  await assert.rejects(api('POST', '/messages/ben', { body: 'too soon' }), status(403));
  await as('ben'); await api('PUT', '/users/ann/friend');
  const sent = await api('POST', '/messages/ann', { body: 'hello ann' });
  await as('cat');
  assert.equal((await api('GET', '/messages')).chats.length, 0);
  assert.equal((await api('GET', '/messages/ann')).messages.length, 0);
  await as('ann');
  assert.equal((await api('GET', '/me')).user.mail, 1);
  assert.equal((await api('GET', '/messages')).chats[0].last.body, 'hello ann');
  await assert.rejects(api('DELETE', `/message/${sent.id}`), status(403));
  assert.equal((await api('POST', '/messages/ben/seen')).mail, 0);
  await api('DELETE', '/users/ben/friend');
  await assert.rejects(api('POST', '/messages/ben', { body: 'still there?' }), status(403));
  await as('ben'); await api('DELETE', `/message/${sent.id}`);
  assert.equal((await api('GET', '/messages/ann')).messages.length, 0);
});

test('cuss words are blocked in notes, picture descriptions and messages', async () => {
  const { api, as } = setup();
  await as('ann'); await as('ben'); await api('PUT', '/users/ann/friend');
  await as('ann'); await api('PUT', '/users/ben/friend');
  for (const go of [api('POST', '/posts', { body: 'oh shit' }), api('POST', '/posts', { body: '', images: [pic('shit')] }), api('POST', '/messages/ben', { body: 'oh sh1t' })])
    await assert.rejects(go, status(400));
  assert.equal((await api('GET', '/feed')).posts.length, 0);
});

test('the filter catches disguises and leaves normal words alone', () => {
  for (const s of BAD) assert.ok(cussing(s), s);
  for (const s of GOOD) assert.ok(!cussing(s), s);
  assert.ok(readFileSync(new URL('../supabase-setup.sql', import.meta.url), 'utf8').includes(`~ '${PATTERN}'`), 'run npm run filter');
});
