/* What a visitor does is kept in their browser: small things in localStorage,
   uploaded video files in IndexedDB. Each signed-in account has its own copy,
   and account.js keeps that copy in step with the cloud. */
(function () {
  const KEY = 'idletube';
  const fresh = () => ({ name: 'You', follows: [], likes: [], lists: { 'Watch later': [] }, history: [], progress: {}, plays: {}, comments: {}, theme: '', autoplay: true, autoIdle: true, volume: .7 });
  const data = {};
  let key = KEY, at = 0, synced = 0, last = '';

  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { console.warn('Saved data unreadable', e); return null; } };
  const fill = d => { for (const k in data) delete data[k]; Object.assign(data, fresh(), d); delete data._at; delete data._synced; };
  const write = () => { try { localStorage.setItem(key, JSON.stringify({ ...data, _at: at, _synced: synced })); } catch (e) { console.warn('Could not save', e); } };
  function save() {
    const now = JSON.stringify(data);
    if (now === last) return;               // nothing changed, so don't mark it as newer
    last = now; at = Math.max(Date.now(), at + 1); write();
    if (Store.onsave) Store.onsave();
  }
  const toggle = (arr, x) => { const i = arr.indexOf(x); if (i < 0) arr.unshift(x); else arr.splice(i, 1); save(); return i < 0; };

  /* Switch to an account's data, or back to the guest's with no uid. */
  function use(uid) {
    key = uid ? `${KEY}:${uid}` : KEY;
    let d = read(key);
    if (uid && !d) {                        // first time here: bring along what they did as a guest, once
      const guest = read(KEY);
      if (guest && !guest._moved) { d = { ...guest, _at: Date.now(), _synced: 0 }; localStorage.setItem(KEY, JSON.stringify({ ...guest, _moved: true })); }
    }
    at = d?._at || 0; synced = d?._synced || 0;
    fill(d || {}); if (uid) delete data._moved;
    last = JSON.stringify(data); write();
  }

  /* Both sides changed: keep everything from each, with the cloud's settings. */
  function merge(a, b) {
    const both = (x = [], y = []) => [...new Set([...x, ...y])];
    const out = { ...a, ...b, likes: both(a.likes, b.likes), follows: both(a.follows, b.follows), lists: {}, comments: {}, plays: { ...a.plays }, progress: { ...b.progress, ...a.progress } };
    for (const k of both(Object.keys(a.lists || {}), Object.keys(b.lists || {}))) out.lists[k] = both(a.lists?.[k], b.lists?.[k]);
    const by = (list, id) => [...new Map(list.sort((x, y) => x.at - y.at).map(x => [id(x), x])).values()].reverse();
    for (const k of both(Object.keys(a.comments || {}), Object.keys(b.comments || {}))) out.comments[k] = by([...(a.comments?.[k] || []), ...(b.comments?.[k] || [])], x => x.at + x.text);
    for (const k in b.plays) out.plays[k] = Math.max(b.plays[k], out.plays[k] || 0);
    out.history = by([...(a.history || []), ...(b.history || [])], x => x.id).slice(0, 200);
    return out;
  }

  let dbp;
  const db = () => dbp || (dbp = new Promise((ok, no) => {
    const r = indexedDB.open(KEY, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('uploads', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }));
  const run = async (mode, fn) => {
    const tx = (await db()).transaction('uploads', mode), req = fn(tx.objectStore('uploads'));
    return new Promise((ok, no) => { tx.oncomplete = () => ok(req.result); tx.onerror = tx.onabort = () => no(tx.error); });
  };

  window.Store = {
    data, save, toggle, use, onsave: null,
    /* The cloud copy is { at, data }. Returns true if what is on screen changed. */
    receive(cloud) {
      if (cloud.at === synced) return false;
      let d; try { d = JSON.parse(cloud.data); } catch (e) { return false; }
      if (at > synced) { fill(merge(data, d)); at = Math.max(Date.now(), cloud.at + 1); }
      else { fill(d); at = cloud.at; }
      synced = cloud.at; last = JSON.stringify(data); write();
      return true;
    },
    changed: () => at > synced,
    pack: () => ({ at, data: JSON.stringify(data) }),
    markSynced(t) { synced = t; write(); },
    uploads: () => run('readonly', s => s.getAll()),
    putUpload: u => run('readwrite', s => s.put(u)),
    removeUpload: id => run('readwrite', s => s.delete(id)),
    /* Drop every trace of a video that no longer exists. */
    forget(id) {
      const drop = a => a.filter(x => x !== id);
      data.likes = drop(data.likes);
      for (const k in data.lists) data.lists[k] = drop(data.lists[k]);
      data.history = data.history.filter(h => h.id !== id);
      delete data.progress[id]; delete data.plays[id]; delete data.comments[id];
      save();
    }
  };
  use(null);
})();
