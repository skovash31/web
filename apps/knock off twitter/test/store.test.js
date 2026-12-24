import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../store.js';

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

test('first run has samples; samples cannot be used as a profile', async () => {
  const { api } = setup();
  assert.equal((await api('GET', '/feed')).posts.length, 10);
  assert.equal((await api('GET', '/me')).profiles.length, 0);
  await assert.rejects(api('POST', '/login', { handle: 'junip' }), status(403));
  await assert.rejects(api('POST', '/signup', { handle: 'JUNIP', name: 'x' }), status(409));
  await assert.rejects(api('POST', '/posts', { body: 'hi' }), status(401));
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
  await as('star');
  const root = await api('POST', '/posts', { body: 'root #Lantern' });
  await api('PUT', '/posts/' + (await api('GET', '/search?q=tomato')).posts[0].id + '/echo');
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

test('friend requests: ask, accept, feed, remove; samples accept at once', async () => {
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
  assert.equal((await api('PUT', '/users/junip/friend')).friend, 'friends');
  await assert.rejects(api('PUT', '/users/abe/friend'), status(400));
});
