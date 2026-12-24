// Shared mode: notes live in the site's Supabase project and people sign in with
// the site account (the same one as IDLE OS, Bird Quest X and Idle Tube).
// What anyone may read or change is enforced by supabase-setup.sql, not by this file.
// Only if the tables don't exist yet does the app save in this browser instead. A lost
// connection is reported, so nobody posts notes that other people can't see by accident.

// Both values are safe to be public. Never put a "secret" or "service_role" key here.
const HOST = {
  url: 'https://avlkixboqnasbauwbuwd.supabase.co',
  key: 'sb_publishable_sj4AtRT0HpgleOwotJ6-uQ_getO4Kbm',
};
const BUCKET = 'idle-chatter';
const LIMIT = 2000; // newest notes loaded at a time
const ERRORS = {
  'invalid-credential': 'Wrong email or password.', 'wrong-password': 'Wrong email or password.', 'user-not-found': 'Wrong email or password.',
  'invalid-login-credentials': 'Wrong email or password.',
  'email-already-in-use': 'That email already has an account. Sign in instead.', 'weak-password': 'Use a password with at least 6 characters.',
  'invalid-email': "That email doesn't look right.", 'missing-password': 'Type your password.', 'too-many-requests': 'Too many tries. Wait a bit and try again.',
  'network-request-failed': 'No connection. Check your internet and try again.', 'popup-blocked': 'Your browser blocked the Google window. Allow pop-ups and try again.',
  'popup-closed-by-user': '', 'cancelled-popup-request': '', 'user-disabled': 'This account has been turned off.',
  'unauthorized-domain': "Sign-in isn't turned on for this web address yet.",
};
// One-way codes for the Owner and CoOwners, the same as IDLE OS and Idle Tube. This only
// shows the delete buttons; supabase-setup.sql decides what they can really do.
const STAFF = ['bb76fafa3d5cd9397a18faacfde7f4237f5d1c0201e62118b549f8d1c3e5fbb3', 'c4df231c9c7d527818f08586b223fddf965771a84187ac930483c2ee5b226339', 'f9161ea75107a674febeddf2155b18357f6d0af54afb93496522f7441ed409b0'];
async function isStaff(u) {
  if (!u?.email || !u.emailVerified || !crypto.subtle) return false;
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('idleos:' + u.email.trim().toLowerCase()));
  return STAFF.includes([...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''));
}
export const CUSS = "No cuss words here. Change that and try again.";
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

let fb = null, authReady, quiet = false;
const owners = new Map(); // picture id -> the account folder it's in

export const Cloud = {
  on: false,        // true unless the shared tables are missing
  user: null,       // the signed-in site account
  staff: false,     // the Owner or a CoOwner
  onchange: null,   // called when someone signs in or out
  get uid() { return Cloud.user?.uid ?? null; },

  // The account's name, @username and picture from IDLE OS and Bird Quest X. This becomes a
  // public profile, so it never uses the email, and only the first part of a Google name.
  async identity() {
    const user = Cloud.user ?? fail(401, 'Sign in first.');
    const read = k => Promise.race([fb.get(fb.ref(fb.database, `users/${user.uid}/${k}`)).then(s => s.val()),
      new Promise(done => setTimeout(done, 5000))]).catch(() => null);
    const [profile, avatar] = await Promise.all([read('profile'), read('avatar')]);
    const google = user.providerData?.some(p => p.providerId === 'google.com');
    const shown = (user.displayName || '').trim();
    const name = [...String(profile?.name || (google ? shown.split(/\s+/)[0] : shown) || 'Player').trim()].slice(0, 40).join('') || 'Player';
    const plain = String(profile?.username || name).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16);
    const pic = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(avatar ?? '');
    let photo = null;
    try { if (pic) photo = new Blob([Uint8Array.from(atob(pic[2]), c => c.charCodeAt(0))], { type: pic[1] }); } catch { /* damaged picture */ }
    return { name, handle: plain.length >= 3 ? plain : 'player', photo };
  },

  // Resolves to false only when the shared tables haven't been made.
  start() {
    return this._start ??= (async () => {
      const probe = fetch(`${HOST.url}/rest/v1/chatter_profiles?select=uid&limit=1`, { headers: { apikey: HOST.key } })
        .then(r => r.status !== 404, () => true);
      authReady = new Promise(done => {
        import('../../BirdQuestX/accounts/firebase.js?v=6').then(m => {
          fb = m;
          let first = true;
          m.onAuthStateChanged(m.auth, async user => {
            const changed = (user?.uid ?? null) !== Cloud.uid;
            Cloud.staff = await isStaff(user).catch(() => false);
            Cloud.user = user;
            if (first) { first = false; done(); } else if (changed && !quiet) Cloud.onchange?.();
          });
        }, e => { console.warn('Accounts could not load', e); done(); });
        setTimeout(done, 8000);
      });
      const [ok] = await Promise.all([probe, authReady]);
      return Cloud.on = ok;
    })();
  },

  // ---------- site account ----------
  async signIn(email, pass) { await need().signInWithEmailAndPassword(fb.auth, email.trim(), pass); },
  async signUp(name, email, pass) {
    quiet = true; // wait for the name before telling the app
    let made;
    try {
      made = await need().createUserWithEmailAndPassword(fb.auth, email.trim(), pass);
      await fb.updateProfile(made.user, { displayName: name });
      try { localStorage.setItem('birdQuestXName', name); } catch { /* storage blocked */ }
    } finally { quiet = false; if (made) Cloud.onchange?.(); }
  },
  async google() { await need().signInWithPopup(fb.auth, new fb.GoogleAuthProvider()); },
  async reset(email) { await need().sendPasswordResetEmail(fb.auth, email.trim()); },
  async signOut() {
    await need().signOut(fb.auth);
    for (const k of ['birdQuestXName', 'birdQuestXAvatar', 'birdQuestXGuest', 'birdQuestXAccount']) try { localStorage.removeItem(k); } catch { /* storage blocked */ }
  },
  why(e) {
    const code = String(e?.code || '').replace('auth/', '');
    return code in ERRORS ? ERRORS[code] : e?.status ? e.message : 'Something went wrong. Try again.';
  },

  // ---------- data ----------
  // Everything, shaped like the in-browser data, so the same rules and pages work.
  async load() {
    const get = (table, query = '') => rest('GET', `${table}?select=*${query}`);
    const [profiles, posts, likes, echoes, saves, follows, friends, messages] = await Promise.all([
      get('chatter_profiles'), get('chatter_posts', `&order=at.desc&limit=${LIMIT}`), get('chatter_likes'), get('chatter_echoes'),
      Cloud.uid ? get('chatter_saves', `&uid=eq.${encodeURIComponent(Cloud.uid)}`) : [], get('chatter_follows'), get('chatter_friends'), Cloud.messages(),
    ]);
    const have = new Set(posts.map(p => +p.id));
    const mark = list => list.filter(x => have.has(+x.post_id)).map(x => ({ postId: +x.post_id, userId: x.uid, at: +x.at }));
    const s = {
      seq: 0, last: 0, me: null, notices: [], messages,
      users: profiles.map(u => ({ id: u.uid, handle: u.handle, name: u.name, bio: u.bio, color: u.color, photo: u.photo == null ? null : +u.photo, sample: false, at: +u.at, seenAt: +u.seen_at })),
      posts: posts.map(p => ({ id: +p.id, userId: p.uid, parentId: p.parent_id != null && have.has(+p.parent_id) ? +p.parent_id : null,
        isReply: p.is_reply, body: p.body, at: +p.at, images: Array.isArray(p.images) ? p.images : [] })),
      likes: mark(likes), echoes: mark(echoes), saves: mark(saves),
      follows: follows.map(f => ({ from: f.from_uid, to: f.to_uid, at: +f.at })),
      friends: friends.map(f => ({ from: f.from_uid, to: f.to_uid, accepted: f.accepted, at: +(f.accepted ? f.accepted_at ?? f.at : f.at), askedAt: +f.at })),
    };
    for (const u of s.users) if (u.photo != null) owners.set(u.photo, u.id);
    for (const p of s.posts) for (const i of p.images) owners.set(+i.id, p.userId);
    s.last = Math.max(0, ...s.posts.map(p => p.at));
    return s;
  },

  // Your private messages, newest 1000. null means the table hasn't been made yet.
  async messages() {
    if (!Cloud.uid) return [];
    try {
      const rows = await rest('GET', 'chatter_messages?select=*&order=at.desc&limit=1000');
      return rows.map(m => ({ id: +m.id, from: m.from_uid, to: m.to_uid, body: m.body, seen: m.seen, at: +m.at }));
    } catch (e) { if (e.status === 404) return null; throw e; }
  },

  // Sends what one action changed: `before` and `after` are the data around it.
  async save(before, after, uploads, removed) {
    const me = Cloud.uid ?? fail(401, 'Sign in first.');
    for (const [id, blob] of uploads) { await upload(me, id, blob); owners.set(id, me); }

    const was = new Map(before.users.map(u => [u.id, u]));
    for (const u of after.users) {
      if (u.id !== me) continue;
      const row = { handle: u.handle, name: u.name, bio: u.bio, color: u.color, photo: u.photo };
      const old = was.get(u.id);
      if (!old) await rest('POST', 'chatter_profiles', { uid: me, ...row });
      else if (Object.keys(row).some(k => row[k] !== old[k]) || u.seenAt !== old.seenAt)
        await rest('PATCH', `chatter_profiles?uid=eq.${q(me)}`, { ...row, seen_at: u.seenAt ?? 0 });
    }

    const gone = new Set(before.posts.map(p => p.id).filter(id => !after.posts.some(p => p.id === id)));
    const oldPosts = new Set(before.posts.map(p => p.id));
    for (const p of after.posts) if (!oldPosts.has(p.id))
      await rest('POST', 'chatter_posts', { id: p.id, uid: p.userId, parent_id: p.parentId, body: p.body, images: p.images });
    for (const id of gone) await rest('DELETE', `chatter_posts?id=eq.${id}`); // the server only allows your own, or staff

    for (const [key, table] of [['likes', 'chatter_likes'], ['echoes', 'chatter_echoes'], ['saves', 'chatter_saves']]) {
      const k = x => `${x.postId}:${x.userId}`;
      const a = new Set(before[key].filter(x => x.userId === me).map(k)), b = new Set(after[key].filter(x => x.userId === me).map(k));
      for (const x of after[key]) if (x.userId === me && !a.has(k(x))) await rest('POST', table, { post_id: x.postId, uid: me });
      for (const x of before[key]) if (x.userId === me && !b.has(k(x)) && !gone.has(x.postId))
        await rest('DELETE', `${table}?post_id=eq.${x.postId}&uid=eq.${q(me)}`);
    }

    const k2 = x => `${x.from}>${x.to}`;
    const fa = new Set(before.follows.map(k2)), fb2 = new Set(after.follows.map(k2));
    for (const f of after.follows) if (f.from === me && !fa.has(k2(f))) await rest('POST', 'chatter_follows', { from_uid: me, to_uid: f.to });
    for (const f of before.follows) if (f.from === me && !fb2.has(k2(f))) await rest('DELETE', `chatter_follows?from_uid=eq.${q(me)}&to_uid=eq.${q(f.to)}`);

    const ra = new Map(before.friends.map(f => [k2(f), f])), rb = new Set(after.friends.map(k2));
    for (const f of after.friends) {
      const old = ra.get(k2(f));
      if (!old && f.from === me) await rest('POST', 'chatter_friends', { from_uid: me, to_uid: f.to });
      else if (old && f.accepted && !old.accepted && f.to === me) await rest('PATCH', `chatter_friends?from_uid=eq.${q(f.from)}&to_uid=eq.${q(me)}`, { accepted: true });
    }
    for (const f of before.friends) if (!rb.has(k2(f)) && (f.from === me || f.to === me))
      await rest('DELETE', `chatter_friends?from_uid=eq.${q(f.from)}&to_uid=eq.${q(f.to)}`);

    const wasMail = new Map((before.messages ?? []).map(m => [m.id, m])), mail = new Set((after.messages ?? []).map(m => m.id));
    const read = new Map(); // who from -> newest message just read
    for (const m of after.messages ?? []) {
      const old = wasMail.get(m.id);
      if (!old && m.from === me) await rest('POST', 'chatter_messages', { id: m.id, from_uid: me, to_uid: m.to, body: m.body });
      else if (old && m.to === me && m.seen && !old.seen) read.set(m.from, Math.max(read.get(m.from) ?? 0, m.at));
    }
    for (const [from, at] of read) await rest('PATCH', `chatter_messages?from_uid=eq.${q(from)}&to_uid=eq.${q(me)}&at=lte.${at}&seen=is.false`, { seen: true });
    for (const m of before.messages ?? []) if (m.from === me && !mail.has(m.id)) await rest('DELETE', `chatter_messages?id=eq.${m.id}`);

    for (const id of removed) {
      const who = owners.get(id);
      if (who === me || (who && Cloud.staff)) await call('DELETE', `/storage/v1/object/${BUCKET}/${q(who)}/${id}`).catch(e => console.warn('Picture not deleted', e));
    }
  },

  imageUrl(id) {
    const who = owners.get(+id);
    return who ? Promise.resolve(`${HOST.url}/storage/v1/object/public/${BUCKET}/${q(who)}/${id}`) : Promise.reject(new Error('Missing picture'));
  },
};

function need() { return fb ?? fail(503, "Accounts couldn't load. Check your connection and reload."); }
const q = s => encodeURIComponent(s);

async function call(method, path, body, extra = {}) {
  const headers = { apikey: HOST.key, ...extra };
  if (Cloud.user) headers.authorization = `Bearer ${await Cloud.user.getIdToken()}`;
  let r;
  try { r = await fetch(HOST.url + path, { method, headers, body }); }
  catch { fail(503, 'No connection. Check your internet and try again.'); }
  if (r.ok) return r;
  let info = {};
  try { info = await r.json(); } catch { /* not JSON */ }
  console.warn('Idle Chatter server said', r.status, info);
  const code = info.code;
  if (info.message === 'cuss_words') fail(400, CUSS);
  if (code === '23505') fail(409, info.message?.includes('handle') ? 'That handle is taken. Try another one.' : 'That already happened.');
  if (code === '23503') fail(404, 'That note or person no longer exists.');
  if (code === '23514') fail(400, "That doesn't fit. Check the length and try again.");
  if (code === '42501' || r.status === 403) fail(403, "You can't do that.");
  if (r.status === 401) fail(401, 'Sign in again and try that once more.');
  fail(r.status, "Couldn't reach Idle Chatter. Try again.");
}
async function rest(method, path, body) {
  const r = await call(method, '/rest/v1/' + path, body && JSON.stringify(body),
    { 'content-type': 'application/json', prefer: 'return=minimal' });
  return method === 'GET' ? r.json() : null;
}
async function upload(me, id, blob) {
  await call('POST', `/storage/v1/object/${BUCKET}/${q(me)}/${id}`, blob,
    { 'content-type': blob.type || 'image/webp', 'cache-control': 'max-age=31536000', 'x-upsert': 'true' });
}
