// The app's data layer. Everything lives in this browser's IndexedDB; there is no server.
// api(method, path, body) looks like an HTTP API so a hosted backend could replace it later.
import { samples } from './samples.js';

export const MAX_NOTE = 300, MAX_IMAGES = 4;
export const COLORS = ['#0b6b57', '#b4442f', '#4b57b8', '#8a5a00', '#8b3a83', '#20697f', '#5b6b1f', '#a03560'];
const PAGE = 20;

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const text = (value, label, max, required = true) => {
  const s = String(value ?? '').replace(/\r\n/g, '\n').trim();
  if (required && !s) fail(400, `${label} can't be empty.`);
  if ([...s].length > max) fail(400, `${label} can be at most ${max} characters.`);
  return s;
};
const cleanHandle = v => String(v ?? '').trim().toLowerCase().replace(/^@/, '');

function emptyState() {
  return { seq: 0, last: 0, me: null, users: [], posts: [], likes: [], echoes: [], saves: [], follows: [], friends: [], notices: [] };
}

// All operations on one loaded copy of the data. `images` queues blob writes for the same transaction.
function operations(s, images) {
  const now = () => (s.last = Math.max(Date.now(), s.last + 1)); // unique, so it doubles as a page cursor
  const nextId = () => ++s.seq;
  const user = id => s.users.find(u => u.id === id);
  const post = id => s.posts.find(p => p.id === id) ?? fail(404, 'That note no longer exists.');
  const byHandle = handle => s.users.find(u => u.handle === handle.toLowerCase()) ?? fail(404, `There's no @${handle} here.`);
  const needMe = () => s.me ?? fail(401, 'Pick a profile first.');
  const tagsOf = body => new Set([...body.matchAll(/(?<![\p{L}\p{N}_&/])#([\p{L}\p{N}_]{1,40})/gu)].map(m => m[1].toLowerCase()));

  function notify(userId, actorId, kind, postId, at) {
    if (userId !== actorId) s.notices.push({ id: nextId(), userId, actorId, kind, postId, at, seen: false });
  }
  function createUser({ handle, name, bio = '', color, sample = false, at = now() }) {
    color ??= COLORS[[...handle].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
    const u = { id: nextId(), handle, name, bio, color, photo: null, sample, at };
    s.users.push(u);
    return u;
  }
  function createPost(userId, body, parentId = null, at = now(), pictures = []) {
    const p = { id: nextId(), userId, parentId, isReply: parentId !== null, body, at,
      images: pictures.map(({ blob, w, h, alt }) => {
        const id = nextId();
        images.put(id, blob);
        return { id, w, h, alt };
      }) };
    s.posts.push(p);
    const told = new Set();
    if (parentId !== null) {
      const owner = post(parentId).userId;
      told.add(owner);
      notify(owner, userId, 'reply', p.id, at);
    }
    for (const [, handle] of body.matchAll(/(?<!\w)@(\w{3,20})\b/g)) {
      const u = s.users.find(x => x.handle === handle.toLowerCase());
      if (u && !told.has(u.id)) { told.add(u.id); notify(u.id, userId, 'mention', p.id, at); }
    }
    return p;
  }
  function mark(table, userId, postId, on, at = now()) {
    const p = post(postId);
    const had = s[table].some(x => x.postId === postId && x.userId === userId);
    if (had === on) return;
    if (on) s[table].push({ postId, userId, at });
    else s[table] = s[table].filter(x => !(x.postId === postId && x.userId === userId));
    if (table === 'saves') return;
    const kind = table === 'likes' ? 'like' : 'echo';
    if (on) notify(p.userId, userId, kind, postId, at);
    else s.notices = s.notices.filter(n => !(n.actorId === userId && n.kind === kind && n.postId === postId));
  }
  const follows = (a, b) => s.follows.some(f => f.from === a && f.to === b);
  function follow(from, to, on, at = now()) {
    if (follows(from, to) === on) return;
    if (on) { s.follows.push({ from, to, at }); notify(to, from, 'follow', null, at); }
    else {
      s.follows = s.follows.filter(f => !(f.from === from && f.to === to));
      s.notices = s.notices.filter(n => !(n.userId === to && n.actorId === from && n.kind === 'follow'));
    }
  }

  // A friendship is one row: a request from one person until the other accepts it.
  const bond = (a, b) => s.friends.find(f => (f.from === a && f.to === b) || (f.from === b && f.to === a));
  const friendState = id => {
    const f = s.me === null || id === s.me ? null : bond(s.me, id);
    return !f ? 'none' : f.accepted ? 'friends' : f.from === s.me ? 'sent' : 'received';
  };
  const friendIds = id => s.friends.filter(f => f.accepted && (f.from === id || f.to === id))
    .sort((a, b) => b.at - a.at).map(f => (f.from === id ? f.to : f.from));
  function befriend(from, to, at = now()) {
    const f = bond(from, to);
    if (!f) {
      // Sample people have nobody behind them to answer, so they accept right away.
      const accepted = user(to).sample;
      s.friends.push({ from, to, at, accepted });
      notify(accepted ? from : to, accepted ? to : from, accepted ? 'friend_accept' : 'friend_request', null, at);
    } else if (!f.accepted && f.to === from) {
      Object.assign(f, { accepted: true, at });
      notify(to, from, 'friend_accept', null, at);
    }
  }
  function unfriend(a, b) {
    s.friends = s.friends.filter(f => f !== bond(a, b));
    s.notices = s.notices.filter(n => !(n.kind.startsWith('friend') &&
      ((n.userId === a && n.actorId === b) || (n.userId === b && n.actorId === a))));
  }

  // --- shaping results ---
  const face = u => ({ handle: u.handle, name: u.name, color: u.color, photo: u.photo });
  const person = u => ({ ...face(u), bio: u.bio, following: s.me !== null && follows(s.me, u.id), friend: friendState(u.id), isMe: u.id === s.me });
  const unread = () => s.notices.filter(n => n.userId === s.me && !n.seen).length;
  const self = () => s.me === null ? null : { ...face(user(s.me)), bio: user(s.me).bio, unread: unread() };
  function shape(p, echoer) {
    const parent = p.parentId === null ? null : s.posts.find(x => x.id === p.parentId);
    const tally = table => s[table].filter(x => x.postId === p.id);
    const likes = tally('likes'), echoes = tally('echoes'), mine = list => list.some(x => x.userId === s.me);
    return { id: p.id, body: p.body, at: p.at, images: p.images, parentId: p.parentId, isReply: p.isReply,
      parentHandle: parent ? user(parent.userId).handle : null, author: face(user(p.userId)),
      replies: s.posts.filter(x => x.parentId === p.id).length, likes: likes.length, echoes: echoes.length,
      liked: mine(likes), echoed: mine(echoes), saved: mine(tally('saves')), mine: p.userId === s.me,
      echoedBy: echoer ? { name: echoer.name, handle: echoer.handle } : null };
  }
  function page(entries, before) {
    const rows = entries.filter(e => e.at < before).sort((a, b) => b.at - a.at);
    return { posts: rows.slice(0, PAGE).map(e => shape(e.post, e.echoer)), next: rows.length > PAGE ? rows[PAGE - 1].at : null };
  }
  const notes = (test, before) => page(s.posts.filter(test).map(p => ({ post: p, at: p.at })), before);
  const marked = (table, userId, before) =>
    page(s[table].filter(x => x.userId === userId).map(x => ({ post: post(x.postId), at: x.at })), before);
  const activity = (ids, before) => page([
    ...s.posts.filter(p => !p.isReply && ids.has(p.userId)).map(p => ({ post: p, at: p.at })),
    ...s.echoes.filter(e => ids.has(e.userId)).map(e => ({ post: post(e.postId), at: e.at, echoer: user(e.userId) })),
  ], before);

  // --- routes ---
  const tables = { like: 'likes', echo: 'echoes', save: 'saves' };
  const setMark = on => ({ m }) => { mark(tables[m[2]], needMe(), +m[1], on); return shape(post(+m[1])); };
  const setFollow = on => ({ m }) => {
    const u = byHandle(m[1]);
    if (u.id === needMe()) fail(400, "You can't follow yourself.");
    follow(s.me, u.id, on);
    return { following: on };
  };
  const setFriend = on => ({ m }) => {
    const u = byHandle(m[1]);
    if (u.id === needMe()) fail(400, "You can't friend yourself.");
    if (on) befriend(s.me, u.id); else unfriend(s.me, u.id);
    return { friend: friendState(u.id) };
  };
  const routes = [
    ['GET', /^\/me$/, () => ({ user: self(), profiles: s.users.filter(u => !u.sample).map(face) })],
    ['POST', /^\/signup$/, ({ body }) => {
      const handle = cleanHandle(body.handle);
      if (!/^[a-z0-9_]{3,20}$/.test(handle)) fail(400, 'Handles are 3–20 letters, numbers or underscores.');
      const name = text(body.name, 'Name', 40);
      if (s.users.some(u => u.handle === handle)) fail(409, `@${handle} is taken. Try another handle.`);
      s.me = createUser({ handle, name }).id;
      return { user: self() };
    }],
    ['POST', /^\/login$/, ({ body }) => {
      const u = byHandle(cleanHandle(body.handle));
      if (u.sample) fail(403, 'That is a sample profile.');
      s.me = u.id;
      return { user: self() };
    }],
    ['POST', /^\/logout$/, () => { s.me = null; return {}; }],
    ['PATCH', /^\/me$/, ({ body }) => {
      const u = user(needMe());
      const name = text(body.name, 'Name', 40), bio = text(body.bio, 'Bio', 160, false);
      if (!COLORS.includes(body.color)) fail(400, 'Pick one of the listed colors.');
      Object.assign(u, { name, bio, color: body.color });
      if (body.photo !== undefined) { // a blob replaces the photo, null removes it
        if (u.photo) images.delete(u.photo);
        u.photo = null;
        if (body.photo) images.put(u.photo = nextId(), body.photo);
      }
      return { user: self() };
    }],
    ['GET', /^\/pulse$/, ({ query }) => {
      const since = Number(query.get('since')) || Date.now();
      return { unread: unread(), fresh: s.posts.filter(p => !p.isReply && p.userId !== s.me && p.at > since).length };
    }],
    ['GET', /^\/feed$/, ({ query, before }) => query.get('tab') === 'friends'
      ? activity(new Set(friendIds(needMe())), before) : query.get('tab') === 'following'
      ? activity(new Set([needMe(), ...s.follows.filter(f => f.from === s.me).map(f => f.to)]), before)
      : notes(p => !p.isReply, before)],
    ['POST', /^\/posts$/, ({ body }) => {
      needMe();
      const pictures = body.images ?? [];
      if (pictures.length > MAX_IMAGES) fail(400, `A note can have at most ${MAX_IMAGES} pictures.`);
      const note = text(body.body, 'Your note', MAX_NOTE, !pictures.length);
      const alts = pictures.map(x => ({ ...x, alt: text(x.alt, 'A description', 300, false) }));
      const parentId = body.parentId == null ? null : post(+body.parentId).id;
      return shape(createPost(s.me, note, parentId, now(), alts));
    }],
    ['GET', /^\/posts\/(\d+)$/, ({ m }) => {
      const main = post(+m[1]), ancestors = [];
      for (let p = main; p.parentId !== null;) ancestors.unshift(p = post(p.parentId));
      return { post: shape(main), ancestors: ancestors.map(p => shape(p)),
        replies: s.posts.filter(p => p.parentId === main.id).sort((a, b) => a.at - b.at).map(p => shape(p)) };
    }],
    ['DELETE', /^\/posts\/(\d+)$/, ({ m }) => {
      const p = post(+m[1]);
      if (p.userId !== needMe()) fail(403, 'You can only delete your own notes.');
      p.images.forEach(i => images.delete(i.id));
      s.posts = s.posts.filter(x => x !== p);
      s.posts.forEach(x => { if (x.parentId === p.id) x.parentId = null; });
      for (const t of ['likes', 'echoes', 'saves', 'notices']) s[t] = s[t].filter(x => x.postId !== p.id);
      return {};
    }],
    ['PUT', /^\/posts\/(\d+)\/(like|echo|save)$/, setMark(true)],
    ['DELETE', /^\/posts\/(\d+)\/(like|echo|save)$/, setMark(false)],
    ['GET', /^\/saved$/, ({ before }) => marked('saves', needMe(), before)],
    ['GET', /^\/users\/(\w+)$/, ({ m }) => {
      const u = byHandle(m[1]);
      return { ...person(u), joined: u.at, friends: friendIds(u.id).length, followers: s.follows.filter(f => f.to === u.id).length,
        followingCount: s.follows.filter(f => f.from === u.id).length, notes: s.posts.filter(p => p.userId === u.id).length };
    }],
    ['GET', /^\/users\/(\w+)\/posts$/, ({ m, query, before }) => {
      const { id } = byHandle(m[1]), tab = query.get('tab');
      return tab === 'replies' ? notes(p => p.isReply && p.userId === id, before)
        : tab === 'likes' ? marked('likes', id, before) : activity(new Set([id]), before);
    }],
    ['GET', /^\/users\/(\w+)\/(followers|following)$/, ({ m }) => {
      const { id } = byHandle(m[1]);
      const [match, pick] = m[2] === 'followers' ? ['to', 'from'] : ['from', 'to'];
      return { people: s.follows.filter(f => f[match] === id).sort((a, b) => b.at - a.at).map(f => person(user(f[pick]))) };
    }],
    ['GET', /^\/users\/(\w+)\/friends$/, ({ m }) => ({ people: friendIds(byHandle(m[1]).id).map(id => person(user(id))) })],
    ['GET', /^\/friends$/, () => {
      const id = needMe(), pending = (mine, other) => s.friends.filter(f => !f.accepted && f[mine] === id).map(f => person(user(f[other])));
      return { incoming: pending('to', 'from'), sent: pending('from', 'to'), friends: friendIds(id).map(x => person(user(x))) };
    }],
    ['PUT', /^\/users\/(\w+)\/friend$/, setFriend(true)],
    ['DELETE', /^\/users\/(\w+)\/friend$/, setFriend(false)],
    ['PUT', /^\/users\/(\w+)\/follow$/, setFollow(true)],
    ['DELETE', /^\/users\/(\w+)\/follow$/, setFollow(false)],
    ['GET', /^\/search$/, ({ query, before }) => {
      const q = (query.get('q') ?? '').trim().toLowerCase();
      if (!q) return { people: [], posts: [], next: null };
      if (/^#[\p{L}\p{N}_]+$/u.test(q)) return { people: [], ...notes(p => tagsOf(p.body).has(q.slice(1)), before) };
      const who = q.replace(/^@/, '');
      return { people: s.users.filter(u => u.handle.includes(who) || u.name.toLowerCase().includes(who)).slice(0, 10).map(person),
        ...notes(p => p.body.toLowerCase().includes(q), before) };
    }],
    ['GET', /^\/notifications$/, () => {
      needMe();
      return { items: s.notices.filter(n => n.userId === s.me).sort((a, b) => b.at - a.at).slice(0, 100)
        .map(({ id, kind, postId, at, seen, actorId }) =>
          ({ id, kind, postId, at, seen, actor: face(user(actorId)), body: postId === null ? null : post(postId).body })) };
    }],
    ['POST', /^\/notifications\/seen$/, () => {
      s.notices.forEach(n => { if (n.userId === s.me) n.seen = true; });
      return {};
    }],
    ['GET', /^\/discover$/, () => {
      const counts = new Map(), recent = Date.now() - 7 * 864e5;
      for (const p of s.posts) if (p.at > recent) for (const t of tagsOf(p.body)) counts.set(t, (counts.get(t) ?? 0) + 1);
      const fans = u => s.follows.filter(f => f.to === u.id).length;
      return { topics: [...counts].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n).slice(0, 6),
        people: s.users.filter(u => u.id !== s.me && !follows(s.me, u.id)).sort((a, b) => fans(b) - fans(a)).slice(0, 4).map(person) };
    }],
  ];

  return {
    createUser, createPost, mark, follow,
    handle(method, path, body = {}) {
      const url = new URL(path, 'http://local');
      for (const [verb, pattern, run] of routes) {
        const m = verb === method && pattern.exec(url.pathname);
        if (m) return run({ m, body, query: url.searchParams, before: Number(url.searchParams.get('before')) || Infinity });
      }
      fail(404, 'Not found.');
    },
  };
}

// storage.update(fn) runs fn(state, images) atomically and returns { state, result } from it.
export function createApi(storage) {
  return (method, path, body) => storage.update((saved, images) => {
    const state = { ...emptyState(), ...saved };
    const ops = operations(state, images);
    if (!saved) samples(ops);
    return { state: saved && method === 'GET' ? null : state, result: ops.handle(method, path, body) };
  });
}

// --- IndexedDB ---
let opening;
function open() {
  return opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('murmur', 1); // the app's first name; changing it would orphan saved notes
    r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('images'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opening = null; reject(new Error("This browser is blocking storage, which Idle Chatter needs. Private windows sometimes do this.")); };
  });
}
const browserStorage = {
  async update(fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(['data', 'images'], 'readwrite');
      const data = t.objectStore('data'), blobs = t.objectStore('images');
      let result, problem;
      const load = data.get('state');
      load.onsuccess = () => {
        try {
          const out = fn(load.result, { put: (id, blob) => blobs.put(blob, id), delete: id => blobs.delete(id) });
          result = out.result;
          if (out.state) data.put(out.state, 'state');
        } catch (e) { problem = e; t.abort(); }
      };
      t.oncomplete = () => resolve(result);
      t.onabort = () => reject(problem ?? new Error(t.error?.name === 'QuotaExceededError'
        ? "This browser's storage is full. Delete some notes with pictures and try again." : "Couldn't save that. Try again."));
    });
  },
};
export const api = createApi(browserStorage);

const urls = new Map();
export function imageUrl(id) {
  if (!urls.has(id)) urls.set(id, open().then(db => new Promise((resolve, reject) => {
    const r = db.transaction('images').objectStore('images').get(id);
    r.onsuccess = () => r.result ? resolve(URL.createObjectURL(r.result)) : reject(new Error('Missing picture'));
    r.onerror = () => reject(r.error);
  })));
  return urls.get(id);
}
