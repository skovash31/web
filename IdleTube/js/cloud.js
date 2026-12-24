/* Videos everyone can see. The files are in Supabase Storage and the list of
   them is in the Firebase database. Who may add or remove what is enforced by
   supabase-setup.sql and the rules in BirdQuestX/accounts, not by this file. */
(function () {
  const HOST = window.IDLE_STORAGE || {}, MAX_MB = 50, SLOTS = 5, COMMENTS = 20;
  const TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg', 'video/x-m4v'];
  const recent = new Map(), own = new Map(), extra = new Map();
  let fb, md, stopOwn, ownReady = null, loaded;

  const file = (uid, name, open = '') => `${HOST.url}/storage/v1/object/${open}idle-tube/${encodeURIComponent(uid)}/${name}`;
  const headers = token => ({ apikey: HOST.key, authorization: `Bearer ${token}` });
  const link = (v, end = '') => `${file(v.uid, v.slot + end, 'public/')}?v=${v.id}`;
  const shape = (id, v) => {
    if (!v || typeof v.uid !== 'string' || !Number.isInteger(v.slot)) return null;
    const o = { id, uid: v.uid, slot: v.slot, title: String(v.title), desc: String(v.desc || ''), topic: String(v.topic || 'Videos'), channel: String(v.channel), added: +v.added || 0, duration: +v.duration || 0, cloud: true };
    o.src = link(o); o.thumb = link(o, '.jpg'); return o;
  };
  const fill = (map, val) => { map.clear(); for (const id in val || {}) { const v = shape(id, val[id]); if (v) map.set(id, v); } };
  const say = () => { if (C.onchange) C.onchange(); };
  const row = id => fb.ref(fb.database, `idleTubeVideos/${id}`);
  const comments = (id, end = '') => fb.ref(fb.database, `idleTubeComments/${id}${end}`);
  const commentReports = (end = '') => fb.ref(fb.database, `idleTubeCommentReports${end}`);
  const problem = t => Object.assign(new Error(t), { friendly: true });

  const C = window.Cloud = {
    MAX_MB, onchange: null, loading: true,
    ready: new Promise(ok => loaded = ok),
    list: () => [...new Map([...extra, ...recent, ...own]).values()].sort((a, b) => b.added - a.added),

    async start() {
      const done = () => { C.loading = false; loaded(); };
      try {
        await Account.ready; fb = Account.fb; if (!fb) return done();
        md = await import('./firebase-media.js?v=3');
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
      let stopped = false, xhr;
      const cancelled = () => Object.assign(new Error('Cancelled'), { cancelled: true });
      const send = async (name, data, type, on) => {
        const token = await Account.user.getIdToken(); if (stopped) throw cancelled();
        return new Promise((ok, no) => {
          xhr = new XMLHttpRequest(); xhr.open('POST', file(Account.uid, name));
          for (const [k, x] of Object.entries({ ...headers(token), 'content-type': type, 'cache-control': 'max-age=86400', 'x-upsert': 'true' })) xhr.setRequestHeader(k, x);
          if (on) xhr.upload.onprogress = e => on(e.total ? e.loaded / e.total : 0);
          xhr.onload = () => xhr.status < 300 ? ok() : no(new Error(`Storage said ${xhr.status}: ${xhr.responseText.slice(0, 200)}`));
          xhr.onerror = () => no(new Error('Could not reach storage')); xhr.onabort = () => no(cancelled());
          xhr.send(data);
        });
      };
      const work = async () => {
        if (!Account.uid) throw problem('Sign in to share a video.');
        const bad = C.check(blob); if (bad) throw problem(bad);
        if (!HOST.url || !HOST.key) throw problem('Sharing isn’t turned on yet. You can keep the video on this device for now.');
        if (!md) throw problem('Sharing couldn’t load. Check your connection and reload.');
        await ownReady;
        const used = new Set([...own.values()].map(x => x.slot)); let slot = 1; while (used.has(slot)) slot++;
        if (slot > SLOTS) throw problem(`You can share up to ${SLOTS} videos. Delete one to make room.`);
        await send(`${slot}.jpg`, await (await fetch(v.thumb)).blob(), 'image/jpeg');
        await send(String(slot), blob, blob.type.split(';')[0], progress);
        if (stopped) throw cancelled();
        await fb.set(row(v.id), { uid: Account.uid, slot, title: v.title, desc: v.desc, topic: v.topic, channel: Account.name, duration: Math.round(v.duration), added: fb.serverTimestamp() });
      };
      return { done: work(), cancel() { stopped = true; if (xhr) xhr.abort(); } };
    },
    edit: (v, t) => fb.update(row(v.id), { title: t.title, desc: t.desc, topic: t.topic, channel: Account.name }),
    async remove(v) {
      const token = await Account.user.getIdToken();
      await fb.remove(comments(v.id)).catch(e => console.warn('Comments not deleted', e));
      await fb.remove(row(v.id));
      await Promise.all(['', '.jpg'].map(async end => {
        try { const r = await fetch(file(v.uid, v.slot + end), { method: 'DELETE', headers: headers(token) }); if (!r.ok) throw new Error(`Storage said ${r.status}`); }
        catch (e) { console.warn('File not deleted', e); }
      }));
    },

    report: (id, reason) => fb.set(fb.ref(fb.database, `idleTubeReports/${id}/${Account.uid}`), { reason, at: fb.serverTimestamp() }),
    reports: async () => (await fb.get(fb.ref(fb.database, 'idleTubeReports'))).val() || {},
    dismiss: id => fb.remove(fb.ref(fb.database, `idleTubeReports/${id}`)),

    /* Calls show(list) with the newest comments first, now and on every change. Returns a way to stop. */
    comments(id, show, fail) {
      if (!md) { fail(); return () => {}; }
      return fb.onValue(md.query(comments(id), md.orderByChild('at'), md.limitToLast(200)), s => {
        const all = s.val() || {};
        show(Object.keys(all).map(k => ({ id: k, uid: all[k].uid, name: String(all[k].name), text: String(all[k].text), at: +all[k].at || 0 })).sort((a, b) => b.at - a.at));
      }, e => { console.warn('Comments could not load. Publish the database rules to turn them on.', e); fail(); });
    },
    /* Each person has numbered places under a video, which is what limits how many they can post. */
    async comment(id, text) {
      const uid = Account.uid, mine = (await fb.get(md.query(comments(id), md.orderByKey(), md.startAt(uid + '_'), md.endAt(uid + '_~')))).val() || {};
      let n = 1; const key = () => `${uid}_${String(n).padStart(2, '0')}`; while (mine[key()]) n++;
      if (n > COMMENTS) throw problem(`You can post up to ${COMMENTS} comments on a video. Delete one to add another.`);
      await fb.set(comments(id, '/' + key()), { uid, name: Account.name, text, at: fb.serverTimestamp() });
    },
    uncomment: (id, c) => fb.remove(comments(id, '/' + c)),
    reportComment: (id, c, reason) => fb.set(commentReports(`/${id}/${c.id}/${Account.uid}`), { reason, of: c.at }),
    /* Reported comments that still exist. Leftover reports are cleared. */
    async commentReports() {
      const all = (await fb.get(commentReports())).val() || {}, out = [];
      await Promise.all(Object.keys(all).flatMap(v => Object.keys(all[v]).map(async k => {
        const c = (await fb.get(comments(v, '/' + k))).val(), r = Object.values(all[v][k]).filter(x => c && x.of === c.at);
        if (r.length) out.push({ video: v, id: k, name: String(c.name), text: String(c.text), reasons: r.map(x => String(x.reason)) });
        else C.dismissComment(v, k).catch(() => {});
      })));
      return out.sort((a, b) => b.reasons.length - a.reasons.length);
    },
    dismissComment: (v, k) => fb.remove(commentReports(`/${v}/${k}`))
  };
})();
