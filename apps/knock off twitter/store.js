// The app's data layer. api(method, path, body) looks like an HTTP API.
// Shared mode keeps everything in the site's Supabase project (cloud.js); if that
// isn't set up, everything lives in this browser's IndexedDB instead.
import { Cloud, CUSS } from './cloud.js?v=4';
import { cussing } from './filter.js?v=4';

export const MAX_NOTE = 300, MAX_IMAGES = 4, MAX_MESSAGE = 500;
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
  return { seq: 0, last: 0, me: null, users: [], posts: [], likes: [], echoes: [], saves: [], follows: [], friends: [], notices: [], messages: [] };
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
      const accepted = false;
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

  // --- messages (s.messages is null while the shared table is missing) ---
  const mail = () => s.messages ?? fail(503, "Messages aren't turned on yet.");
  const chatWith = id => mail().filter(m => (m.from === s.me && m.to === id) || (m.from === id && m.to === s.me)).sort((a, b) => a.at - b.at);
  const unreadMail = () => (s.messages ?? []).filter(m => m.to === s.me && !m.seen).length;
  const letter = m => ({ id: m.id, body: m.body, at: m.at, mine: m.from === s.me, seen: m.seen });

  // --- shaping results ---
  const face = u => ({ handle: u.handle, name: u.name, color: u.color, photo: u.photo });
  const person = u => ({ ...face(u), bio: u.bio, following: s.me !== null && follows(s.me, u.id), friend: friendState(u.id), isMe: u.id === s.me });
  const unread = () => s.notices.filter(n => n.userId === s.me && !n.seen).length;
  const self = () => s.me === null ? null : { ...face(user(s.me)), bio: user(s.me).bio, unread: unread(), mail: unreadMail() };
  function shape(p, echoer) {
    const parent = p.parentId === null ? null : s.posts.find(x => x.id === p.parentId);
    const tally = table => s[table].filter(x => x.postId === p.id);
    const likes = tally('likes'), echoes = tally('echoes'), mine = list => list.some(x => x.userId === s.me);
    return { id: p.id, body: p.body, at: p.at, images: p.images, parentId: p.parentId, isReply: p.isReply,
      parentHandle: parent ? user(parent.userId).handle : null, author: face(user(p.userId)),
      replies: s.posts.filter(x => x.parentId === p.id).length, likes: likes.length, echoes: echoes.length,
      liked: mine(likes), echoed: mine(echoes), saved: mine(tally('saves')), mine: p.userId === s.me,
      canDelete: s.me !== null && (p.userId === s.me || !!s.staff),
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
      return { unread: unread(), mail: unreadMail(), fresh: s.posts.filter(p => !p.isReply && p.userId !== s.me && p.at > since).length };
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
      if (cussing([note, ...alts.map(x => x.alt)].join(' '))) fail(400, CUSS);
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
      if (p.userId !== needMe() && !s.staff) fail(403, 'You can only delete your own notes.');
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
    ['GET', /^\/messages$/, () => {
      needMe(); mail();
      const ids = new Set([...s.messages.filter(m => m.from === s.me || m.to === s.me).map(m => (m.from === s.me ? m.to : m.from)), ...friendIds(s.me)]);
      return { chats: [...ids].filter(user).map(id => {
        const all = chatWith(id), last = all.at(-1);
        return { person: person(user(id)), last: last ? letter(last) : null, unread: all.filter(m => m.to === s.me && !m.seen).length };
      }).sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0)) };
    }],
    ['GET', /^\/messages\/(\w+)$/, ({ m }) => {
      needMe();
      const u = byHandle(m[1]);
      return { person: person(u), messages: chatWith(u.id).slice(-200).map(letter) };
    }],
    ['POST', /^\/messages\/(\w+)$/, ({ m, body }) => {
      needMe();
      const u = byHandle(m[1]);
      if (friendState(u.id) !== 'friends') fail(403, 'You can only message friends.');
      const words = text(body.body, 'Your message', MAX_MESSAGE);
      if (cussing(words)) fail(400, CUSS);
      const sent = { id: nextId(), from: s.me, to: u.id, body: words, seen: false, at: now() };
      mail().push(sent);
      return letter(sent);
    }],
    ['POST', /^\/messages\/(\w+)\/seen$/, ({ m }) => {
      needMe();
      for (const x of chatWith(byHandle(m[1]).id)) if (x.to === s.me) x.seen = true;
      return { mail: unreadMail() };
    }],
    ['DELETE', /^\/message\/(\d+)$/, ({ m }) => {
      const x = mail().find(x => x.id === +m[1]) ?? fail(404, 'That message no longer exists.');
      if (x.from !== needMe()) fail(403, 'You can only delete messages you sent.');
      s.messages = s.messages.filter(y => y !== x);
      return {};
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
      const u = s.me === null ? null : user(s.me);
      if (u && 'seenAt' in u) u.seenAt = Date.now(); // shared mode remembers this on the server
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

// Older versions added made-up people and notes on the first visit. This removes them
// (and anything that pointed at them) from browsers that still have them.
function dropSamples(s, images) {
  const fake = new Set(s.users.filter(u => u.sample).map(u => u.id));
  if (!fake.size) return false;
  const gone = new Set(s.posts.filter(p => fake.has(p.userId)).map(p => p.id));
  for (const p of s.posts) if (gone.has(p.id)) p.images.forEach(i => images.delete(i.id));
  s.users = s.users.filter(u => !fake.has(u.id));
  s.posts = s.posts.filter(p => !gone.has(p.id));
  s.posts.forEach(p => { if (gone.has(p.parentId)) p.parentId = null; });
  for (const t of ['likes', 'echoes', 'saves']) s[t] = s[t].filter(x => !fake.has(x.userId) && !gone.has(x.postId));
  s.follows = s.follows.filter(f => !fake.has(f.from) && !fake.has(f.to));
  s.friends = s.friends.filter(f => !fake.has(f.from) && !fake.has(f.to));
  s.notices = s.notices.filter(n => !fake.has(n.actorId) && !fake.has(n.userId) && !gone.has(n.postId));
  return true;
}

// storage.update(fn) runs fn(state, images) atomically and returns { state, result } from it.
export function createApi(storage) {
  return (method, path, body) => storage.update((saved, images) => {
    const state = { ...emptyState(), ...saved };
    const ops = operations(state, images);
    const cleaned = dropSamples(state, images);
    return { state: (saved && method === 'GET' && !cleaned) ? null : state, result: ops.handle(method, path, body) };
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
const localApi = createApi(browserStorage);

// Shared mode notifications aren't stored: they're worked out from the notes,
// likes, follows and friend requests that mention or concern you.
function deriveNotices(s) {
  const me = s.me;
  if (me === null) return;
  const seenAt = s.users.find(u => u.id === me)?.seenAt ?? 0;
  const posts = new Map(s.posts.map(p => [p.id, p]));
  const handles = new Map(s.users.map(u => [u.handle, u.id]));
  let id = 0;
  const add = (actorId, kind, postId, at) => { if (actorId !== me) s.notices.push({ id: ++id, userId: me, actorId, kind, postId, at, seen: at <= seenAt }); };
  for (const p of s.posts) {
    const told = new Set();
    if (p.parentId !== null && posts.get(p.parentId)?.userId === me) { told.add(me); add(p.userId, 'reply', p.id, p.at); }
    for (const [, h] of p.body.matchAll(/(?<!\w)@(\w{3,20})\b/g))
      if (handles.get(h.toLowerCase()) === me && !told.has(me)) { told.add(me); add(p.userId, 'mention', p.id, p.at); }
  }
  for (const [table, kind] of [['likes', 'like'], ['echoes', 'echo']])
    for (const x of s[table]) if (posts.get(x.postId)?.userId === me) add(x.userId, kind, x.postId, x.at);
  for (const f of s.follows) if (f.to === me) add(f.from, 'follow', null, f.at);
  for (const f of s.friends) {
    if (f.to === me) add(f.from, 'friend_request', null, f.askedAt ?? f.at);
    if (f.accepted && f.from === me) add(f.to, 'friend_accept', null, f.at);
  }
}

// Shared mode: the same rules run on a copy of the server's data, then the
// difference is sent to the server, which checks it again.
export function createRemoteApi(cloud) {
  let cache = null, cacheFor = null, loadedAt = 0, loading = null, queue = Promise.resolve();
  const fresh = () => {
    if (cache && cacheFor === cloud.uid && Date.now() - loadedAt < 8000) return Promise.resolve(cache);
    const who = cloud.uid; // saves are private, so signing in or out needs a new copy
    return loading ??= cloud.load().then(s => { cache = s; cacheFor = who; loadedAt = Date.now(); loading = null; return s; },
      e => { loading = null; throw e; });
  };
  const ready = s => {
    const next = structuredClone(s);
    next.me = cloud.uid && next.users.some(u => u.id === cloud.uid) ? cloud.uid : null;
    next.notices = [];
    next.staff = !!cloud.staff && next.me !== null;
    deriveNotices(next);
    return next;
  };
  // Chats refresh often, so they only fetch messages unless the rest is getting old.
  const freshMail = async () => {
    const c = cache;
    if (!c || cacheFor !== cloud.uid || Date.now() - loadedAt > 60_000) return fresh();
    c.messages = await cloud.messages();
    return c;
  };
  const run = async (method, path, body) => {
    if (method === 'POST' && path === '/logout') { await cloud.signOut(); cache = null; return {}; }
    if (method === 'POST' && path === '/login') fail(400, 'Sign in with your site account.');
    const before = ready(await (method === 'GET' && path.startsWith('/messages') ? freshMail() : fresh()));
    if (method === 'GET') {
      const out = operations(before, { put() {}, delete() {} }).handle(method, path, body);
      return path === '/me' ? { ...out, profiles: [], shared: true } : out;
    }
    if (!cloud.uid) fail(401, 'Sign in first.');
    if (method === 'POST' && path === '/signup' && before.me !== null) fail(409, 'You already have a profile.');
    const after = structuredClone(before);
    after.seq = Date.now() * 1000 + Math.floor(Math.random() * 900); // ids that won't clash with other people's
    const uploads = new Map(), removed = [];
    let result = operations(after, { put: (id, blob) => uploads.set(id, blob), delete: id => removed.push(id) }).handle(method, path, body);
    if (method === 'POST' && path === '/signup') {
      const made = after.users.find(u => !before.users.some(x => x.id === u.id));
      made.id = cloud.uid; made.seenAt = 0; after.me = cloud.uid;
      result = { user: { handle: made.handle, name: made.name, color: made.color, photo: null, bio: '', unread: 0, mail: 0 } };
    }
    try { await cloud.save(before, after, uploads, removed); }
    catch (e) { cache = null; throw e; } // our copy may be out of date
    cache = { ...after, me: null, notices: [], staff: false }; loadedAt = Date.now() - 4000; // check the server again soon
    return result;
  };
  // One change at a time, so each starts from the last one's result.
  return (method, path, body) => method === 'GET' ? run(method, path, body) : (queue = queue.then(() => run(method, path, body), () => run(method, path, body)));
}

let chosen;
export function api(method, path, body) {
  chosen ??= Cloud.start().then(on => on ? createRemoteApi(Cloud) : localApi, () => localApi);
  return chosen.then(f => f(method, path, body));
}
export const shared = () => (chosen ??= Cloud.start().then(on => on ? createRemoteApi(Cloud) : localApi, () => localApi)).then(f => f !== localApi);

const urls = new Map();
export function imageUrl(id) {
  if (Cloud.on) return Cloud.imageUrl(id);
  if (!urls.has(id)) urls.set(id, open().then(db => new Promise((resolve, reject) => {
    const r = db.transaction('images').objectStore('images').get(id);
    r.onsuccess = () => r.result ? resolve(URL.createObjectURL(r.result)) : reject(new Error('Missing picture'));
    r.onerror = () => reject(r.error);
  })));
  return urls.get(id);
}
