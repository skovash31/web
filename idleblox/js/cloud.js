// Site accounts and shared uploads, kept in the same Firebase project as Bird Quest X.
// These values are public. What people may write is decided by BirdQuestX/accounts/firebase-database.rules.json.
import { cleanAvatar, cleanChat, cleanName } from '../shared/validate.js';
import { CLOUD_DB } from '../shared/constants.js';
import { profile, saveProfile, hooks } from './storage.js';
import { wireAvatar } from './items.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.2.0/firebase-';
const CONFIG = { apiKey: 'AIzaSyB9EB8SglOnvGFt8M0MEyJKCuCOlAptZqc', authDomain: 'bird-quest-x.firebaseapp.com', databaseURL: CLOUD_DB, projectId: 'bird-quest-x', storageBucket: 'bird-quest-x.firebasestorage.app', messagingSenderId: '254426386448', appId: '1:254426386448:web:c9cabe6d308f3461b6fa95' };
// For developing: localhost/?emulator uses the Firebase emulators instead of the live site.
const EMULATOR = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emulator');

// One-way codes for the Owner and CoOwners, as in IDLE OS. They only show buttons; the database rules decide.
const STAFF = ['bb76fafa3d5cd9397a18faacfde7f4237f5d1c0201e62118b549f8d1c3e5fbb3', 'c4df231c9c7d527818f08586b223fddf965771a84187ac930483c2ee5b226339', 'f9161ea75107a674febeddf2155b18357f6d0af54afb93496522f7441ed409b0'];
async function isStaff(u) {
  if (!u.email || !u.emailVerified || !crypto.subtle) return false;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('idleos:' + u.email.trim().toLowerCase()));
  return STAFF.includes([...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''));
}

/** state: loading, out, in, or failed when Firebase could not be reached. */
export const account = { state: 'loading', uid: '', email: '', name: '', staff: false, onchange: () => {} };
let A, D, auth, db;

const ERRORS = {
  'invalid-credential': 'Wrong email or password.', 'wrong-password': 'Wrong email or password.', 'user-not-found': 'Wrong email or password.',
  'email-already-in-use': 'That email already has an account. Sign in instead.', 'weak-password': 'Use a password with at least 6 characters.', 'invalid-email': 'That email does not look right.',
  'too-many-requests': 'Too many tries. Wait a bit and try again.', 'network-request-failed': 'No connection. Check your internet and try again.', 'popup-blocked': 'Your browser blocked the Google window. Allow pop-ups and try again.',
  'popup-closed-by-user': '', 'cancelled-popup-request': '', 'user-disabled': 'This account has been turned off.', 'unauthorized-domain': 'Sign-in is not turned on for this address.',
};
const friendly = (e) => {
  const code = String(e?.code || '').replace('auth/', '');
  if (code in ERRORS) return new Error(ERRORS[code]);
  console.warn(e);
  return new Error('Something went wrong. Try again.');
};
const tryAuth = async (fn) => {
  if (!auth) throw new Error(account.state === 'failed' ? 'Accounts could not load. Check your connection and reload.' : 'Still loading. Try again in a second.');
  try { return await fn(); } catch (e) { throw friendly(e); }
};

export async function startAccounts() {
  try {
    const [app, a, d] = await Promise.all(['app', 'auth', 'database'].map((n) => import(`${SDK}${n}.js`)));
    A = a; D = d;
    const main = app.initializeApp(CONFIG);
    auth = A.getAuth(main); db = D.getDatabase(main);
    if (EMULATOR) { A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); D.connectDatabaseEmulator(db, '127.0.0.1', 9000); }
    A.onAuthStateChanged(auth, use);
  } catch (e) { console.warn('Accounts could not load', e); account.state = 'failed'; account.onchange(); }
}

async function use(user) {
  clearTimeout(timer); timer = 0; synced = null;
  Object.assign(account, { state: user ? 'in' : 'out', uid: user?.uid || '', email: user?.email || '', name: user ? user.displayName || (user.email || '').split('@')[0] || 'Player' : '', staff: false });
  account.onchange();
  if (!user) return;
  const same = () => account.uid === user.uid, read = (path) => D.get(D.ref(db, path)).then((s) => s.val()).catch((e) => { console.warn('Could not read', path, e); });
  const [siteName, saved, staff] = await Promise.all([read(`users/${user.uid}/profile/name`), read(`idleBlox/${user.uid}`), isStaff(user)]);
  if (!same()) return;
  account.siteName = siteName || '';
  if (siteName) account.name = siteName;
  account.staff = staff;
  profile.name = cleanName(account.name);
  // undefined means the read failed, so nothing is known about the saved avatar and it must not be replaced.
  if (saved !== undefined) {
    synced = saved?.data || '';
    try { if (saved && saved.data !== JSON.stringify(wireAvatar())) Object.assign(profile.avatar, cleanAvatar(JSON.parse(saved.data))); } catch { /* damaged copy: keep this one */ }
  }
  saveProfile();
  account.onchange();
}

// ---- the avatar follows the account ----
let timer = 0, synced = null;
hooks.profileSaved = () => { if (account.uid && synced !== null && !timer) timer = setTimeout(push, 2500); };
function push() {
  clearTimeout(timer); timer = 0;
  if (!account.uid || synced === null) return;
  const data = JSON.stringify(wireAvatar());
  if (data === synced) return;
  synced = data;
  D.set(D.ref(db, `idleBlox/${account.uid}`), { at: D.serverTimestamp(), data }).catch((e) => console.warn('Avatar not synced', e));
}
addEventListener('pagehide', push);

export const signIn = (email, pass) => tryAuth(() => A.signInWithEmailAndPassword(auth, email, pass));
export const signInGoogle = () => tryAuth(() => A.signInWithPopup(auth, new A.GoogleAuthProvider()));
export const resetPassword = (email) => tryAuth(() => A.sendPasswordResetEmail(auth, email));
export const signUp = (name, email, pass) => tryAuth(async () => {
  const { user } = await A.createUserWithEmailAndPassword(auth, email, pass);
  await A.updateProfile(user, { displayName: name });
  await use(user);
});
export const signOut = () => tryAuth(async () => {
  push();
  await A.signOut(auth);
  for (const k of ['birdQuestXName', 'birdQuestXAvatar', 'birdQuestXGuest', 'birdQuestXAccount']) try { localStorage.removeItem(k); } catch { /* storage blocked */ }
});

// ---- shared uploads. Reading is public and needs no account. ----
const LIST = { maps: 'idleBloxMaps', items: 'idleBloxItems' }, DATA = { maps: 'idleBloxWorlds', items: 'idleBloxItemData' };
export const CLOUD_ID = /^[a-f0-9]{24}$/;
async function rest(path, query = '') {
  let r;
  const base = EMULATOR ? 'http://127.0.0.1:9000' : CLOUD_DB, q = [query, EMULATOR && 'ns=bird-quest-x-default-rtdb'].filter(Boolean).join('&');
  try { r = await fetch(`${base}/${path}.json${q && '?' + q}`, { signal: AbortSignal.timeout(20000) }); } catch { throw new Error('Could not load. Check your internet and try again.'); }
  if (!r.ok) throw new Error(r.status === 401 ? 'Sharing is not turned on yet.' : 'Shared uploads could not load. Try again later.');
  return r.json();
}
const THUMB = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
/** Newest uploads first. Text from other people is cleaned here as well as when it is sent. */
export async function listUploads(kind) {
  const all = (await rest(LIST[kind], 'orderBy="at"&limitToLast=100')) || {};
  return Object.entries(all).filter(([id, e]) => CLOUD_ID.test(id) && e && typeof e.uid === 'string').map(([id, e]) => ({
    ...e, id, name: cleanChat(e.name, 32) || 'Untitled', by: cleanChat(e.by, 30) || 'Player', about: cleanChat(e.about, 200), at: Number(e.at) || 0, thumb: THUMB.test(e.thumb) ? e.thumb : '',
  })).sort((a, b) => b.at - a.at);
}
export async function uploadData(kind, id) {
  if (!CLOUD_ID.test(id)) return null;
  const v = await rest(`${DATA[kind]}/${id}`);
  try { return typeof v === 'string' ? JSON.parse(v) : null; } catch { return null; }
}
export const playCounts = async () => (await rest('idleBloxPlays')) || {};

const write = async (fn, denied) => {
  if (!account.uid) throw new Error('Sign in first.');
  try { return await fn(); } catch (e) { console.warn(e); throw new Error(/permission/i.test(e?.code + ' ' + e?.message) ? denied : 'Could not reach the server. Try again.'); }
};
export async function upload(kind, meta, data) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''), now = D?.serverTimestamp();
  await write(() => D.update(D.ref(db), {
    [`idleBloxPosts/${account.uid}`]: now,
    [`${LIST[kind]}/${id}`]: { ...meta, uid: account.uid, by: account.siteName || account.name.slice(0, 30), at: now },
    [`${DATA[kind]}/${id}`]: JSON.stringify(data),
  }), 'That was refused. Wait 15 seconds between uploads, then try again.');
  return id;
}
export const removeUpload = (kind, id) => write(() => D.update(D.ref(db), { [`${LIST[kind]}/${id}`]: null, [`${DATA[kind]}/${id}`]: null }), 'Only the person who uploaded this can delete it.');
export const reportUpload = (kind, id) => write(() => D.set(D.ref(db, `idleBloxReports/${kind}/${id}/${account.uid}`), D.serverTimestamp()), 'That could not be reported. It may already be gone.');
export const countPlay = (id) => { if (account.uid && CLOUD_ID.test(id)) D.set(D.ref(db, 'idleBloxPlays/' + id), D.increment(1)).catch((e) => console.warn('Visit not counted', e)); };
/** Staff only: {maps: {id: count}, items: {id: count}} */
export async function reports() {
  const all = await write(async () => (await D.get(D.ref(db, 'idleBloxReports'))).val() || {}, 'Only staff can see reports.');
  return Object.fromEntries(['maps', 'items'].map((k) => [k, Object.fromEntries(Object.entries(all[k] || {}).map(([id, who]) => [id, Object.keys(who).length]))]));
}
export const clearReports = (kind, id) => write(() => D.remove(D.ref(db, `idleBloxReports/${kind}/${id}`)), 'Only staff can do that.');
