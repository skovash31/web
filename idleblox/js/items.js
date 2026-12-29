// Avatar items and community uploads: local storage, the shared catalogue, and lookups.
import { cleanChat, cleanItem, cleanWorld, isObj } from '../shared/validate.js';
import { server } from './net.js';
import { profile } from './storage.js';
import { account, listUploads, uploadData, playCounts, upload, removeUpload, reportUpload } from './cloud.js';

// ---- items kept in this browser (IndexedDB, mirrored in memory) ----
const mine = new Map();
let db = null;
export async function openItems() {
  try {
    db = await new Promise((ok, no) => { const r = indexedDB.open('idleblox', 1); r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const all = await new Promise((ok, no) => { const r = db.transaction('items').objectStore('items').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    for (const e of all) if (cleanItem(e)) mine.set(e.id, e);
  } catch { db = null; /* private browsing: items last until the tab closes */ }
}
const put = (e) => { mine.set(e.id, e); db?.transaction('items', 'readwrite').objectStore('items').put(e); };
export const localItems = {
  list: () => [...mine.values()].sort((a, b) => b.at - a.at),
  add({ kind, data, name, thumb }) { const e = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind, data, name, thumb, at: Date.now(), shared: {} }; put(e); return e; },
  remove(id) { mine.delete(id); db?.transaction('items', 'readwrite').objectStore('items').delete(id); },
  setShared(e, id) { if (id) e.shared.cloud = id; else delete e.shared.cloud; put(e); },
};

const fetched = new Map();
/** Resolves a worn reference to {kind, data}, or null when it is gone. */
export function resolveItem(ref) {
  if (ref[0] === 'L') return Promise.resolve(mine.get(ref.slice(1)) || null);
  if (!fetched.has(ref)) fetched.set(ref, uploadData('items', ref.slice(1)).then(cleanItem).catch(() => { fetched.delete(ref); return null; }));
  return fetched.get(ref);
}

/** The avatar as other players may see it: private items are swapped for their shared copy or left out. */
export function wireAvatar() {
  const worn = {};
  for (const [k, ref] of Object.entries(profile.avatar.worn)) { const id = ref[0] === 'S' ? ref.slice(1) : mine.get(ref.slice(1))?.shared.cloud; if (id) worn[k] = 'S' + id; }
  return { ...profile.avatar, worn };
}

// ---- community catalogue: uploads come from Firebase, player counts from the game server ----
const kept = (k, make) => { try { const v = localStorage.getItem('idleblox.' + k) || make(); localStorage.setItem('idleblox.' + k, v); return v; } catch { return make(); } };
export const clientId = kept('client', () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, '0')).join(''));

/** Uploads can be deleted by their owner and by staff. */
export const canDelete = (e) => Boolean(account.uid) && (e.uid === account.uid || account.staff);

/** Pictures in the lists are small JPEGs so that a full page stays quick to load. */
async function smallPicture(b64) {
  const img = new Image(), c = document.createElement('canvas');
  img.src = 'data:image/png;base64,' + b64; await img.decode();
  c.width = 320; c.height = 168; c.getContext('2d').drawImage(img, 0, 0, 320, 168);
  return c.toDataURL('image/jpeg', 0.75);
}
async function liveCounts() {
  if (server.state !== 'ok') return {};
  try { const d = await (await fetch(server.url + '/api/catalog', { cache: 'no-store', signal: AbortSignal.timeout(8000) })).json(); return isObj(d.live) ? d.live : {}; } catch { return {}; }
}
let loaded = 0;
export const catalog = {
  data: { maps: [], items: [], live: {} },
  state: 'loading', error: '',
  /** Lists are reused for a minute unless something was just changed here. */
  async load() {
    const live = liveCounts();
    if (Date.now() - loaded > 60000) try {
      const [maps, items, plays] = await Promise.all([listUploads('maps'), listUploads('items'), playCounts()]);
      for (const m of maps) m.plays = Number(plays[m.id]) || 0;
      Object.assign(this.data, { maps, items }); this.state = 'ok'; loaded = Date.now();
    } catch (e) { if (this.state !== 'ok') this.state = 'none'; this.error = e.message; }
    this.data.live = await live;
    return this.data;
  },
  thumb: (kind, id) => catalog.data[kind].find((e) => e.id === id)?.thumb || '',
  async map(id) { const world = cleanWorld(await uploadData('maps', id)); if (!world) throw new Error('That map is no longer available.'); return world; },
  async publishMap({ name, about, thumb, world }) {
    const w = cleanWorld({ ...world, name });
    if (!w) throw new Error('That map is not valid.');
    const id = await upload('maps', { name: w.name, about: cleanChat(about, 200), map: w.map, mode: w.mode, blocks: w.blocks.length / 5, thumb: await smallPicture(thumb) }, w);
    loaded = 0;
    return id;
  },
  async publishItem({ kind, data, name, thumb }) {
    const item = cleanItem({ kind, data });
    if (!item) throw new Error('That item is not valid.');
    const id = await upload('items', { kind, name: cleanChat(name, 32) || 'Untitled', thumb: await smallPicture(thumb) }, item);
    loaded = 0;
    return id;
  },
  async remove(kind, id) {
    await removeUpload(kind, id);
    loaded = 0;
    if (kind === 'items') for (const l of localItems.list()) if (l.shared.cloud === id) localItems.setShared(l, null);
  },
  report: reportUpload,
};
