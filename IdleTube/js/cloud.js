/* Videos everyone can see. The files are in Firebase Storage and the list of
   them is in the database. Who may add or remove what is enforced by the rules
   in BirdQuestX/accounts, not by this file. */
(function () {
  const BUCKET = 'bird-quest-x.firebasestorage.app', MAX_MB = 100, SLOTS = 20;
  const TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg', 'video/x-m4v'];
  const recent = new Map(), own = new Map(), extra = new Map();
  let fb, md, files, stopOwn, ownReady = null, loaded;

  const link = (v, end = '') => `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(`idleTube/${v.uid}/${v.slot}${end}`)}?alt=media&v=${v.id}`;
  const shape = (id, v) => {
    if (!v || typeof v.uid !== 'string' || !Number.isInteger(v.slot)) return null;
    const o = { id, uid: v.uid, slot: v.slot, title: String(v.title), desc: String(v.desc || ''), topic: String(v.topic || 'Videos'), channel: String(v.channel), added: +v.added || 0, duration: +v.duration || 0, cloud: true };
    o.src = link(o); o.thumb = link(o, '.jpg'); return o;
  };
  const fill = (map, val) => { map.clear(); for (const id in val || {}) { const v = shape(id, val[id]); if (v) map.set(id, v); } };
  const say = () => { if (C.onchange) C.onchange(); };
  const row = id => fb.ref(fb.database, `idleTubeVideos/${id}`);
  const problem = t => Object.assign(new Error(t), { friendly: true });

  const C = window.Cloud = {
    MAX_MB, onchange: null, loading: true,
    ready: new Promise(ok => loaded = ok),
    list: () => [...new Map([...extra, ...recent, ...own]).values()].sort((a, b) => b.added - a.added),

    async start() {
      const done = () => { C.loading = false; loaded(); };
      try {
        await Account.ready; fb = Account.fb; if (!fb) return done();
        md = await import('./firebase-media.js');
        fb.onValue(md.query(fb.ref(fb.database, 'idleTubeVideos'), md.orderByKey(), md.limitToLast(300)),
          s => { fill(recent, s.val()); extra.clear(); done(); say(); },
          e => { console.warn('Shared videos are off. Publish the database rules to turn them on.', e); done(); say(); });
        C.follow();
      } catch (e) { console.warn('Shared videos could not load', e); done(); say(); }
    },
    /* Everything the signed-in person has uploaded, however old. */
    follow() {
      if (!md) return;
      if (stopOwn) stopOwn(); stopOwn = null; own.clear(); ownReady = null; if (!Account.uid) return;
      ownReady = new Promise((ok, no) => {
        stopOwn = fb.onValue(md.query(fb.ref(fb.database, 'idleTubeVideos'), md.orderByChild('uid'), md.equalTo(Account.uid)), s => { fill(own, s.val()); ok(); say(); }, no);
      });
      ownReady.catch(() => {});
    },
    /* A link to a video older than the ones in the list. */
    async fetch(id) {
      if (!fb || !/^u[a-z0-9]{8,24}$/.test(id)) return false;
      try { const v = shape(id, (await fb.get(row(id))).val()); if (v) extra.set(id, v); return !!v; } catch (e) { return false; }
    },

    check(blob) {
      if (!TYPES.includes(blob.type.split(';')[0])) return 'Only MP4, WebM and MOV videos can be shared.';
      if (blob.size > MAX_MB * 1048576) return `This video is ${Math.ceil(blob.size / 1048576)} MB. The limit is ${MAX_MB} MB, so shorten or compress it first.`;
      return '';
    },
    /* Returns { done, cancel }. Files go up first, so nothing is listed until it can play. */
    share(v, blob, progress) {
      let task, stopped = false;
      const send = (name, data, type, on) => new Promise((ok, no) => {
        if (stopped) return no(Object.assign(new Error('Cancelled'), { code: 'storage/canceled' }));
        task = md.uploadBytesResumable(md.fileRef(files, `idleTube/${Account.uid}/${name}`), data, { contentType: type, cacheControl: 'public,max-age=86400' });
        task.on('state_changed', s => on && on(s.totalBytes ? s.bytesTransferred / s.totalBytes : 0), no, ok);
      });
      const work = async () => {
        if (!Account.uid) throw problem('Sign in to share a video.');
        const bad = C.check(blob); if (bad) throw problem(bad);
        if (!md) throw problem('Sharing couldn’t load. Check your connection and reload.');
        files ||= md.getStorage(fb.auth.app, `gs://${BUCKET}`);
        await ownReady;
        const used = new Set([...own.values()].map(x => x.slot)); let slot = 1; while (used.has(slot)) slot++;
        if (slot > SLOTS) throw problem(`You can share up to ${SLOTS} videos. Delete one to make room.`);
        await send(`${slot}.jpg`, await (await fetch(v.thumb)).blob(), 'image/jpeg');
        await send(String(slot), blob, blob.type.split(';')[0], progress);
        if (stopped) throw Object.assign(new Error('Cancelled'), { code: 'storage/canceled' });
        await fb.set(row(v.id), { uid: Account.uid, slot, title: v.title, desc: v.desc, topic: v.topic, channel: Account.name, duration: Math.round(v.duration), added: fb.serverTimestamp() });
      };
      return { done: work(), cancel() { stopped = true; if (task) task.cancel(); } };
    },
    edit: (v, t) => fb.update(row(v.id), { title: t.title, desc: t.desc, topic: t.topic, channel: Account.name }),
    async remove(v) {
      files ||= md.getStorage(fb.auth.app, `gs://${BUCKET}`);
      await fb.remove(row(v.id));
      const gone = await Promise.allSettled(['', '.jpg'].map(end => md.deleteObject(md.fileRef(files, `idleTube/${v.uid}/${v.slot}${end}`))));
      gone.forEach(r => { if (r.status === 'rejected') console.warn('File not deleted', r.reason); });
    },

    report: (id, reason) => fb.set(fb.ref(fb.database, `idleTubeReports/${id}/${Account.uid}`), { reason, at: fb.serverTimestamp() }),
    reports: async () => (await fb.get(fb.ref(fb.database, 'idleTubeReports'))).val() || {},
    dismiss: id => fb.remove(fb.ref(fb.database, `idleTubeReports/${id}`))
  };
})();
