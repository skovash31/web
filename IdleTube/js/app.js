/* Pages, routing and everything that is not the player. */
(function () {
  const S = Store.data, main = document.getElementById('main'), dlg = document.getElementById('dlg'), $ = (q, r = document) => r.querySelector(q);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const enc = encodeURIComponent, time = Player.time;
  let videos = [], uploads = [], cleanup = [], topic = '', keepWide = false, waiting = false, drawComments = null;

  function load() {
    const site = (window.IDLE_VIDEOS || []).filter(v => v && v.id && v.src).map(v => ({ channel: 'Idle Tube', title: v.id, topic: 'Videos', ...v }));
    const shared = Cloud.list().map(v => ({ ...v, mine: v.uid === Account.uid })), up = new Set(shared.map(v => v.id));
    const mine = uploads.filter(u => !up.has(u.id)).filter(u => !u.owner || u.owner === Account.uid).sort((a, b) => b.added - a.added).map(u => ({ ...u, mine: true, channel: me() }));
    videos = [...mine, ...shared, ...site];
  }
  const me = () => Account.name || S.name;
  const find = id => videos.find(v => v.id === id);
  const pick = ids => ids.map(find).filter(Boolean);
  const hue = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const avatar = (n, big = '') => `<span class="avatar ${big}" style="background:hsl(${hue(n)} 75% 78%)" aria-hidden="true">${esc([...n][0] || '?')}</span>`;
  const chanLink = n => `#/channel/${enc(n)}`;
  let toastT;
  function toast(msg) { const t = $('.toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); }

  /* ---------- cards ---------- */
  function card(v) {
    const p = S.progress[v.id], d = v.duration, n = S.plays[v.id];
    const pic = v.thumb ? `<img src="${esc(v.thumb)}" alt="" loading="lazy">` : `<video src="${esc(v.src)}#t=1" preload="metadata" muted playsinline></video>`;
    return `<article class="card" data-id="${esc(v.id)}"><a class="thumb" href="#/watch/${enc(v.id)}" tabindex="-1" aria-hidden="true">${pic}${d ? `<span class="len">${time(d)}</span>` : ''}${p && d ? `<span class="seen" style="width:${p / d * 100}%"></span>` : ''}</a>
      <div class="info">${avatar(v.channel)}<div><h3><a href="#/watch/${enc(v.id)}">${esc(v.title)}</a></h3><p><a href="${chanLink(v.channel)}">${esc(v.channel)}</a>${n ? ` · Played ${n === 1 ? 'once' : n + ' times'}` : ''}${v.blob ? ' · Only on this device' : ''}</p></div></div></article>`;
  }
  const grid = list => `<div class="grid">${list.map(card).join('')}</div>`;
  const empty = (h, p, btn = '') => `<div class="empty"><h2>${h}</h2><p>${p}</p>${btn}</div>`;

  /* ---------- pages ---------- */
  const pages = {
    home() {
      const topics = [...new Set(videos.map(v => v.topic).filter(Boolean))];
      if (topic && !topics.includes(topic)) topic = '';
      if (!videos.length && Cloud.loading) { main.innerHTML = '<p class="empty">Loading videos…</p>'; return; }
      if (!videos.length) { main.innerHTML = empty('No videos yet', 'Upload the first one and it will show up here.', '<a class="btn sun" href="#/upload">Upload a video</a>'); return; }
      main.innerHTML = `<h1 class="vh">Videos</h1>
        <div class="topics" role="group" aria-label="Topics">${['', ...topics].map(t => `<button class="btn" data-t="${esc(t)}" aria-pressed="${t === topic}">${esc(t || 'Everything')}</button>`).join('')}</div><div id="list"></div>`;
      const list = () => { $('#list').innerHTML = grid(videos.filter(v => !topic || v.topic === topic)); };
      main.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { topic = b.dataset.t; main.querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === b)); list(); });
      list();
    },

    search(q) {
      document.title = `${q} – Idle Tube`; $('.search input').value = q;
      const words = q.toLowerCase().split(/\s+/).filter(Boolean).map(w => ' ' + w); // match from the start of a word
      const hits = videos.map(v => {
        const a = ' ' + v.title.toLowerCase(), b = ` ${v.channel} ${v.topic} ${v.desc || ''}`.toLowerCase();
        return { v, s: words.every(w => a.includes(w) || b.includes(w)) ? 1 + words.filter(w => a.includes(w)).length : 0 };
      }).filter(x => x.s).sort((a, b) => b.s - a.s).map(x => x.v);
      main.innerHTML = `<div class="head"><h1>Results for “${esc(q)}”</h1></div>${hits.length ? grid(hits) : empty('No matches', 'Try fewer or different words, or browse everything on the home page.', '<a class="btn" href="#/">Browse everything</a>')}`;
    },

    channel(name) {
      const list = videos.filter(v => v.channel === name), own = name === me();
      document.title = `${name} – Idle Tube`;
      main.innerHTML = `<div class="head row between"><div class="row" style="gap:20px">${avatar(name, 'big')}<div><h1>${esc(name)}</h1><p class="meta">${list.length} video${list.length === 1 ? '' : 's'}</p></div></div>${own ? '<a class="btn sun" href="#/upload">Upload a video</a>' : follow(name)}</div>
        ${list.length ? grid(list) : empty('No videos here', own ? 'Your uploads will show up on this page.' : 'This channel has nothing to watch.')}`;
      wireFollow();
    },

    following() {
      const list = videos.filter(v => S.follows.includes(v.channel));
      main.innerHTML = `<div class="head"><h1>Following</h1></div>${S.follows.length ? `<div class="topics">${S.follows.map(n => `<a class="btn" href="${chanLink(n)}">${esc(n)}</a>`).join('')}</div>${grid(list)}` : empty('You are not following anyone yet', 'Follow a channel from any video and its uploads collect here.', '<a class="btn sun" href="#/">Find something to follow</a>')}`;
    },

    library() {
      const hist = pick(S.history.map(h => h.id)), mine = videos.filter(v => v.mine);
      const sec = (h, list, link, none) => `<section class="section"><div class="row between"><h2>${esc(h)}</h2>${list.length > 4 && link ? `<a class="btn" href="${link}">See all ${list.length}</a>` : ''}</div>${list.length ? grid(list.slice(0, 4)) : `<p class="meta">${none}</p>`}</section>`;
      main.innerHTML = `<div class="head"><h1>Library</h1></div>
        ${sec('History', hist, '#/library/history', 'Videos you watch will be listed here.')}
        ${Object.keys(S.lists).map(k => sec(k, pick(S.lists[k]), `#/library/list/${enc(k)}`, 'Nothing saved. Use Save under a video to add it.')).join('')}
        ${sec('Liked', pick(S.likes), '#/library/liked', 'Videos you like will be listed here.')}
        ${sec('Your uploads', mine, chanLink(me()), 'Nothing uploaded yet.')}
        <section class="section form"><h2>Settings</h2><br>
          ${Account.user ? '<p>Your channel uses your account name. <button class="link" id="acctLink">Open account</button></p><br>' : `<form id="nameForm"><label class="field">Your channel name<input name="n" maxlength="40" required value="${esc(S.name)}"></label></form>`}
          <div class="row"><button class="btn" id="theme">Switch to ${isDark() ? 'light' : 'dark'} colours</button><button class="btn bad" id="wipe">Clear history</button></div>
          <br>${Account.user ? '' : '<p class="meta">Your library is saved in this browser. <button class="link" id="acctLink">Sign in</button> to keep it with your account.</p>'}</section>`;
      $('#acctLink').onclick = () => Account.show();
      if ($('#nameForm')) $('#nameForm').onsubmit = e => e.preventDefault();
      if ($('#nameForm')) $('#nameForm input').onchange = e => { const n = e.target.value.trim(); if (!n) { e.target.value = S.name; return; } S.name = n; Store.save(); load(); route(); toast('Channel name saved'); };
      $('#theme').onclick = () => { S.theme = isDark() ? 'light' : 'dark'; document.documentElement.dataset.theme = S.theme; Store.save(); $('#theme').textContent = `Switch to ${isDark() ? 'light' : 'dark'} colours`; };
      $('#wipe').onclick = () => { S.history = []; S.progress = {}; S.plays = {}; Store.save(); route(); toast('History cleared'); };
    },

    list(kind, name) {
      const src = kind === 'history' ? S.history.map(h => h.id) : kind === 'liked' ? S.likes : S.lists[name];
      if (!src) return pages.missing();
      const list = pick(src), title = kind === 'history' ? 'History' : kind === 'liked' ? 'Liked' : name;
      main.innerHTML = `<div class="head row between"><h1>${esc(title)}</h1>${kind === 'list' && name !== 'Watch later' ? '<button class="btn bad" id="dl">Delete list</button>' : ''}</div>${list.length ? grid(list) : empty('Nothing here', 'Videos you add will show up on this page.')}`;
      if ($('#dl')) $('#dl').onclick = () => ask(`Delete “${name}”?`, 'The videos themselves stay where they are.', 'Delete list', () => { delete S.lists[name]; Store.save(); location.hash = '#/library'; });
    },

    watch(id) {
      const v = find(id);
      if (!v) {
        waiting = Cloud.loading; if (waiting) { main.innerHTML = '<p class="empty">Loading video…</p>'; return; }
        const here = location.hash; pages.missing('This video is not here', 'It may have been removed, or it was only kept on someone’s own device.');
        Cloud.fetch(id).then(y => { if (y && location.hash === here) { load(); route(); } }); return;
      }
      document.title = `${v.title} – Idle Tube`;
      S.history = [{ id, at: Date.now() }, ...S.history.filter(h => h.id !== id)].slice(0, 200);
      const i = videos.indexOf(v), rest = [...videos.slice(i + 1), ...videos.slice(0, i)];
      const near = x => (x.topic === v.topic ? 1 : 0) + (x.channel === v.channel ? 1 : 0);
      const seen = new Set(S.history.slice(0, 6).map(h => h.id));
      const next = rest.sort((a, b) => seen.has(a.id) - seen.has(b.id) || near(b) - near(a)).slice(0, 10);
      main.innerHTML = `<div class="watch ${keepWide ? 'wide' : ''}"><div class="playerhost"></div>
        <div class="about"><h1>${esc(v.title)}</h1><div class="row between"><div class="row"><a class="chan" href="${chanLink(v.channel)}">${avatar(v.channel)}${esc(v.channel)}</a>${v.mine ? '' : follow(v.channel)}</div>
          <div class="row"><button class="btn" id="like"></button><button class="btn" id="saveTo">Save</button>${v.blob ? `<a class="btn sun" href="#/edit/${enc(id)}">Share with everyone</a>` : '<button class="btn" id="share">Copy link</button>'}${v.mine ? `<a class="btn" href="#/edit/${enc(id)}">Edit</a>` : ''}${v.cloud && !v.mine ? '<button class="btn" id="report">Report</button>' : ''}${v.cloud && !v.mine && Account.staff ? '<button class="btn bad" id="remove">Remove</button>' : ''}</div></div>
          ${v.blob ? '<p class="meta">Only on this device. Nobody else can see it yet.</p>' : v.added ? `<p class="meta">${new Date(v.added).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>` : ''}
          <p class="desc">${esc(v.desc) || '<span class="meta">No description.</span>'}</p>
          ${v.cloud ? `<section class="comments" id="talk"><h2>Comments</h2>${Account.user ? `<p class="meta">Everyone can see comments. Don’t share private information.</p><form><input name="c" maxlength="500" required placeholder="Add a comment" aria-label="Add a comment" autocomplete="off"><button class="btn sun">Post</button></form><p class="err" role="alert"></p>` : '<p><button class="btn" id="talkIn">Sign in to comment</button></p>'}<ul><li class="meta">Loading comments…</li></ul></section>` : ''}
          <details class="comments" id="notes" ${v.cloud && !(S.comments[id] || []).length ? '' : 'open'}><summary><h2>Notes</h2></summary><p class="meta">Notes are private. Only you can see them.</p><form><input name="c" maxlength="1000" required placeholder="Add a note" aria-label="Add a note" autocomplete="off"><button class="btn sun">Add</button></form><ul></ul></details></div>
        <aside class="side" ${next.length ? "" : "hidden"}><div class="row between"><h2>Up next</h2><label class="check"><input type="checkbox" id="auto" ${S.autoplay ? 'checked' : ''}> Autoplay</label></div><ul class="next">${next.map(x => `<li>${card(x)}</li>`).join('')}</ul></aside></div>`;
      wireFollow();
      const like = () => { const y = S.likes.includes(id), b = $('#like'); b.textContent = y ? 'Liked' : 'Like'; b.setAttribute('aria-pressed', y); };
      like(); $('#like').onclick = () => { Store.toggle(S.likes, id); like(); };
      $('#saveTo').onclick = () => saveDialog(id);
      $('#auto').onchange = e => { S.autoplay = e.target.checked; Store.save(); };
      if ($('#share')) $('#share').onclick = () => copy(location.href, 'Link copied');
      if ($('#report')) $('#report').onclick = () => reportDialog(v);
      if ($('#remove')) $('#remove').onclick = () => removeVideo(v, () => { load(); location.hash = '#/'; });
      const notes = () => {
        const c = S.comments[id] || [];
        $('#notes ul').innerHTML = c.map((x, n) => `<li><p>${esc(x.text)}</p><p class="meta">${new Date(x.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} · <button class="link" data-n="${n}">Delete</button></p></li>`).join('');
        main.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { c.splice(+b.dataset.n, 1); Store.save(); notes(); });
      };
      notes();
      if (v.cloud) talk(v);
      $('#notes form').onsubmit = e => { e.preventDefault(); const f = e.target.c, text = f.value.trim(); if (!text) return; (S.comments[id] ||= []).unshift({ text, at: Date.now() }); Store.save(); f.value = ''; notes(); };

      let url; if (v.blob) url = URL.createObjectURL(v.blob);
      const p = Player.create($('.playerhost'), { ...v, url }, {
        onWide() { keepWide = !keepWide; $('.watch').classList.toggle('wide', keepWide); },
        onEnded() { if (S.autoplay && next[0]) location.hash = `#/watch/${enc(next[0].id)}`; }
      });
      let counted = false; const count = () => { if (!counted) { counted = true; S.plays[id] = (S.plays[id] || 0) + 1; Store.save(); } };
      if (!p.media.paused) count(); p.media.addEventListener('play', count);
      cleanup.push(() => { p.destroy(); if (url) URL.revokeObjectURL(url); });
      Store.save();
    },

    upload() {
      if (!Account.user) { main.innerHTML = empty('Sign in to upload', 'Videos you upload show up for everyone, under your account name.', '<button class="btn sun" id="in">Sign in</button>'); $('#in').onclick = () => Account.show(); return; }
      main.innerHTML = `<div class="form"><div class="head"><h1>Upload a video</h1></div>
        <label class="drop"><b>Drop a video here, or choose a file</b><span class="meta">MP4, WebM or MOV, up to ${Cloud.MAX_MB} MB. Everyone will be able to watch it.</span><input class="vh" type="file" accept="video/*"></label><p class="err" role="alert" hidden></p><div id="details"></div></div>`;
      const drop = $('.drop'), err = $('.err');
      const take = async file => {
        if (!file) return; err.hidden = true; $('#details').innerHTML = '<p class="meta">Reading the video…</p>';
        try {
          const info = await probe(file); drop.hidden = true;
          editor({ title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), desc: '', topic: '', ...info }, file);
        } catch (e) { $('#details').innerHTML = ''; err.hidden = false; err.textContent = e.message; }
      };
      $('input', drop).onchange = e => take(e.target.files[0]);
      drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave = () => drop.classList.remove('over');
      drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files[0]); };
    },

    edit(id) {
      const u = find(id); waiting = !u && Cloud.loading; if (waiting) { main.innerHTML = '<p class="empty">Loading video…</p>'; return; }
      if (!u || !u.mine) return pages.missing();
      main.innerHTML = '<div class="form"><div class="head"><h1>Edit video</h1></div><p class="err" role="alert" hidden></p><div id="details"></div></div>';
      editor(u, u.blob, u);
    },

    async reports() {
      if (!Account.staff) return pages.missing();
      const here = location.hash; main.innerHTML = '<div class="head"><h1>Reports</h1></div><p class="meta">Loading…</p>';
      let all, said; try { [all, said] = await Promise.all([Cloud.reports(), Cloud.commentReports()]); await Promise.all(Object.keys(all).filter(id => !find(id)).map(Cloud.fetch)); } catch (e) { console.warn(e); if (location.hash === here) $('.meta').textContent = 'Reports could not be loaded.'; return; }
      if (location.hash !== here) return; load();
      const rows = Object.entries(all).map(([id, r]) => ({ v: find(id), id, r: Object.values(r) })).sort((a, b) => b.r.length - a.r.length);
      rows.filter(x => !x.v).forEach(x => Cloud.dismiss(x.id).catch(() => {}));
      const list = rows.filter(x => x.v);
      main.innerHTML = `<div class="head"><h1>Reports</h1></div>${said.length ? `<section class="section comments"><h2>Comments</h2><ul>${said.map((c, n) => `<li><p class="meta"><b>${esc(c.name)}</b> · <a href="#/watch/${enc(c.video)}">See the video</a></p><p>${esc(c.text)}</p><p class="meta">${c.reasons.length} report${c.reasons.length === 1 ? '' : 's'}: ${esc([...new Set(c.reasons)].join(', '))}</p><div class="row" style="margin-top:8px"><button class="btn bad" data-crm="${n}">Delete comment</button><button class="btn" data-cok="${n}">Keep comment</button></div></li>`).join('')}</ul></section>${list.length ? '<h2>Videos</h2>' : ''}` : ''}${list.length ? `<div class="grid">${list.map(({ v, r }) => `<div>${card(v)}<p>${r.length} report${r.length === 1 ? '' : 's'}: ${esc([...new Set(r.map(x => x.reason))].join(', '))}</p><div class="row" style="margin-top:8px"><button class="btn bad" data-rm="${esc(v.id)}">Remove video</button><button class="btn" data-ok="${esc(v.id)}">Keep video</button></div></div>`).join('')}</div>` : said.length ? '' : empty('No reports', 'Videos and comments people report will show up here.')}`;
      const settle = (q, job) => main.querySelectorAll(`[data-${q}]`).forEach(b => b.onclick = async () => { const c = said[b.dataset[q]]; b.disabled = true; try { await job(c); await Cloud.dismissComment(c.video, c.id); route(); } catch (e) { console.warn(e); b.disabled = false; toast('That did not work. Try again.'); } });
      settle('crm', c => Cloud.uncomment(c.video, c.id)); settle('cok', () => {});
      main.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => removeVideo(find(b.dataset.rm), async () => { await Cloud.dismiss(b.dataset.rm).catch(() => {}); route(); }));
      main.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => { try { await Cloud.dismiss(b.dataset.ok); route(); } catch (e) { toast('That did not work. Try again.'); } });
    },

    missing(h = 'Page not found', p = 'The link may be old or mistyped.') { main.innerHTML = empty(h, p, '<a class="btn sun" href="#/">Go home</a>'); }
  };

  /* ---------- uploading ---------- */
  function grab(vid) {
    const c = document.createElement('canvas'); c.width = 480; c.height = 270;
    const k = Math.max(480 / vid.videoWidth, 270 / vid.videoHeight), w = vid.videoWidth * k, h = vid.videoHeight * k;
    c.getContext('2d').drawImage(vid, (480 - w) / 2, (270 - h) / 2, w, h); return c.toDataURL('image/jpeg', .8);
  }
  function probe(file) {
    return new Promise((ok, no) => {
      const vid = document.createElement('video'), url = URL.createObjectURL(file);
      const fail = () => { clearTimeout(tm); URL.revokeObjectURL(url); no(new Error('This browser cannot play that file. Try an MP4 (H.264) or WebM video.')); };
      const tm = setTimeout(fail, 20000);
      vid.muted = true; vid.playsInline = true; vid.preload = 'auto'; vid.onerror = fail;
      let sought = false;
      vid.onloadeddata = () => { if (sought) return; sought = true; if (!vid.videoWidth) return fail(); vid.currentTime = isFinite(vid.duration) ? Math.min(1, vid.duration / 3) : .1; };
      vid.onseeked = () => { clearTimeout(tm); vid.onerror = null; const r = { duration: isFinite(vid.duration) ? vid.duration : 0, thumb: grab(vid) }; URL.revokeObjectURL(url); ok(r); };
      vid.src = url;
    });
  }
  function editor(v, blob, old) {
    /* Three cases: a new file, one kept on this device, or one already shared (no blob). */
    const url = blob ? URL.createObjectURL(blob) : v.src; if (blob) cleanup.push(() => URL.revokeObjectURL(url));
    let thumb = v.thumb, job;
    cleanup.push(() => job && job.cancel());
    $('#details').innerHTML = `<video controls playsinline src="${esc(url)}"></video>${blob ? `<div class="row" style="margin-bottom:22px"><button class="btn" id="snap">Use this frame as the thumbnail</button><img id="tp" src="${esc(thumb)}" alt="Current thumbnail" style="height:54px;border-radius:12px"></div>` : '<br>'}
      <form><label class="field">Title<input name="title" maxlength="100" required value="${esc(v.title)}"></label><label class="field">Description<textarea name="desc" rows="4" maxlength="5000">${esc(v.desc)}</textarea></label>
      <label class="field">Topic<input name="topic" maxlength="30" list="tl" value="${esc(v.topic)}" placeholder="Travel, Animals, Drawing…"><datalist id="tl">${[...new Set(videos.map(x => x.topic).filter(Boolean))].map(t => `<option>${esc(t)}</option>`).join('')}</datalist></label>
      ${blob ? '<p class="meta" style="margin-bottom:16px">Shared videos can be seen by anyone. Only share videos you made or have permission to use, and leave out private details like your address or school.</p>' : ''}
      <div class="progress" hidden><div></div><p class="meta" role="status"></p></div>
      <div class="row">${blob ? '<button class="btn sun" value="share">Share with everyone</button>' : ''}<button class="btn ${blob ? '' : 'sun'}" value="keep" ${blob && !old ? 'hidden' : ''}>${old ? 'Save changes' : 'Keep on this device'}</button><a class="btn" href="${old ? `#/watch/${enc(old.id)}` : '#/'}">Cancel</a>${old ? '<button type="button" class="btn bad" id="del">Delete video</button>' : ''}</div></form>`;
    if (blob) $('#snap').onclick = () => { const e = $('#details video'); if (e.videoWidth) { thumb = grab(e); $('#tp').src = thumb; toast('Thumbnail updated'); } };
    $('#details form').onsubmit = async e => {
      e.preventDefault(); const f = e.target, err = $('.err'), here = location.hash, field = n => f.elements[n].value.trim(); if (!field('title')) return;
      const share = blob && (!e.submitter || e.submitter.value === 'share');
      if (share && !Account.user) { toast('Sign in to share a video'); return Account.show(); }
      const lock = y => f.querySelectorAll('button').forEach(b => b.disabled = y); lock(true); err.hidden = true;
      const fail = t => { lock(false); $('.progress', f).hidden = true; err.hidden = false; err.textContent = t; err.scrollIntoView({ block: 'center' }); };
      const rec = { id: old ? old.id : 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6).padEnd(4, '0'), added: old ? old.added : Date.now(), owner: old ? old.owner : Account.uid, title: field('title'), desc: field('desc'), topic: field('topic') || 'Videos', thumb, duration: v.duration, type: blob && blob.type, blob };
      if (share) {
        const bar = $('.progress', f); bar.hidden = false; $('p', bar).textContent = 'Starting…'; $('div', bar).style.width = 0;
        job = Cloud.share(rec, blob, p => { $('div', bar).style.width = p * 100 + '%'; $('p', bar).textContent = p < 1 ? `Uploading: ${Math.floor(p * 100)}%. Keep this page open.` : 'Finishing…'; });
        try { await job.done; } catch (x) {
          job = null; if (x.cancelled) return;
          console.warn(x); $('[value=keep]', f).hidden = false;
          return fail(x.friendly ? x.message : 'The video could not be shared. Try again, or keep it on this device for now.');
        }
        job = null;
        if (old) { try { await Store.removeUpload(old.id); } catch (x) { console.warn(x); } uploads = uploads.filter(x => x.id !== old.id); }
        await Cloud.fetch(rec.id); load(); toast('Shared with everyone'); if (location.hash === here) location.hash = `#/watch/${rec.id}`; return;
      }
      if (!blob) {
        try { await Cloud.edit(old, rec); } catch (x) { console.warn(x); return fail('The changes could not be saved. Try again.'); }
        load(); toast('Changes saved'); location.hash = `#/watch/${old.id}`; return;
      }
      try {
        await Store.putUpload(rec); if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
        uploads = [...uploads.filter(x => x.id !== rec.id), rec]; load(); toast(old ? 'Changes saved' : 'Kept on this device'); location.hash = `#/watch/${rec.id}`;
      } catch (x) { fail(x && x.name === 'QuotaExceededError' ? 'This browser is out of storage space. Delete an upload or try a smaller file.' : 'The video could not be saved. Private windows often block storage; try a normal window.'); }
    };
    if (old) $('#del').onclick = () => !blob ? removeVideo(old, () => { load(); location.hash = '#/'; }) : ask('Delete this video?', 'It will be removed from this browser and cannot be recovered.', 'Delete video', async () => {
      try { await Store.removeUpload(old.id); } catch (x) { return toast('The video could not be deleted'); }
      Store.forget(old.id); uploads = uploads.filter(x => x.id !== old.id); load(); location.hash = '#/'; toast('Video deleted');
    });
  }

  /* ---------- small pieces ---------- */
  const isDark = () => S.theme ? S.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  function follow(n) { const y = S.follows.includes(n); return `<button class="btn" data-follow="${esc(n)}" aria-pressed="${y}">${y ? 'Following' : 'Follow'}</button>`; }
  function wireFollow() { main.querySelectorAll('[data-follow]').forEach(b => b.onclick = () => { const y = Store.toggle(S.follows, b.dataset.follow); b.textContent = y ? 'Following' : 'Follow'; b.setAttribute('aria-pressed', y); sideChannels(); }); }
  function sideChannels() { $('#chans').innerHTML = S.follows.length ? `<h2>Channels</h2>${S.follows.map(n => `<a href="${chanLink(n)}">${avatar(n)}<span>${esc(n)}</span></a>`).join('')}` : ''; }
  $('#menuBtn').onclick = e => { S.mini = !S.mini; Store.save(); document.body.classList.toggle('mini', S.mini); e.currentTarget.setAttribute('aria-pressed', S.mini); };
  async function copy(text, ok) { try { await navigator.clipboard.writeText(text); toast(ok); } catch (e) { toast('Copying is blocked here. Copy it by hand instead.'); } }
  function open(html) { dlg.innerHTML = html; dlg.showModal(); dlg.querySelectorAll('[data-close]').forEach(b => b.onclick = () => dlg.close()); }
  dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
  function ask(h, p, yes, fn) { open(`<h2>${esc(h)}</h2><p>${esc(p)}</p><div class="row"><button class="btn sun" id="yes">${esc(yes)}</button><button class="btn" data-close>Keep it</button></div>`); $('#yes').onclick = () => { dlg.close(); fn(); }; }
  function saveDialog(id) {
    const show = () => {
      open(`<h2>Save to</h2>${Object.keys(S.lists).map(k => `<label class="check"><input type="checkbox" value="${esc(k)}" ${S.lists[k].includes(id) ? 'checked' : ''}> ${esc(k)}</label>`).join('')}<form style="margin-top:12px"><input type="text" name="n" maxlength="40" placeholder="New list name" aria-label="New list name"><div class="row"><button class="btn">Create list</button><button type="button" class="btn sun" data-close>Done</button></div></form>`);
      dlg.querySelectorAll('[type=checkbox]').forEach(c => c.onchange = () => Store.toggle(S.lists[c.value], id));
      $('form', dlg).onsubmit = e => { e.preventDefault(); const n = e.target.n.value.trim(); if (!n) return; if (!Object.hasOwn(S.lists, n)) S.lists = { ...S.lists, [n]: [id] }; else if (!S.lists[n].includes(id)) S.lists[n].unshift(id); Store.save(); dlg.close(); show(); };
    };
    show();
  }
  /* Public comments under a shared video. */
  function talk(v) {
    const box = $('#talk'), ul = $('ul', box), form = $('form', box); let list = null;
    const when = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const draw = drawComments = () => {
      if (!list) return;
      $('h2', box).textContent = list.length ? `Comments (${list.length === 200 ? 'latest 200' : list.length})` : 'Comments';
      ul.innerHTML = list.length ? list.map((c, n) => `<li class="said">${avatar(c.name)}<div><p class="meta"><b>${esc(c.name)}</b>${c.uid === v.uid ? ' · Uploader' : ''} · ${when(c.at)}</p><p>${esc(c.text)}</p><p class="row">${c.uid === Account.uid || v.mine || Account.staff ? `<button class="link" data-del="${n}">Delete</button>` : ''}${c.uid !== Account.uid ? `<button class="link" data-rep="${n}">Report</button>` : ''}</p></div></li>`).join('') : '<li class="meta">No comments yet.</li>';
      ul.querySelectorAll('[data-del]').forEach(b => { const c = list[b.dataset.del]; b.onclick = () => ask('Delete this comment?', `“${c.text.length > 120 ? c.text.slice(0, 120) + '…' : c.text}” by ${c.name} will be deleted for everyone.`, 'Delete comment', async () => { try { await Cloud.uncomment(v.id, c.id); toast('Comment deleted'); } catch (x) { console.warn(x); toast('The comment could not be deleted'); } }); });
      ul.querySelectorAll('[data-rep]').forEach(b => { const c = list[b.dataset.rep]; b.onclick = () => reportDialog(v, c); });
    };
    cleanup.push(Cloud.comments(v.id, l => { list = l; draw(); }, () => { list = null; ul.innerHTML = '<li class="meta">Comments could not be loaded.</li>'; }), () => { drawComments = null; });
    if ($('#talkIn')) $('#talkIn').onclick = () => Account.show();
    if (form) form.onsubmit = async e => {
      e.preventDefault(); const text = form.c.value.trim(), b = $('button', form), err = $('.err', box); if (!text || b.disabled) return;
      b.disabled = true; err.textContent = '';
      try { await Cloud.comment(v.id, text); form.c.value = ''; } catch (x) { console.warn(x); err.textContent = x.friendly ? x.message : 'Your comment could not be posted. Try again.'; }
      b.disabled = false;
    };
  }
  function reportDialog(v, c) {
    if (!Account.user) { toast(`Sign in to report a ${c ? 'comment' : 'video'}`); return Account.show(); }
    open(`<h2>Report this ${c ? 'comment' : 'video'}</h2><form>${['Not OK for kids', 'Bullying or hate', ...(c ? [] : ['Someone else’s video']), 'Private information', 'Spam or a scam', 'Something else'].map((r, n) => `<label class="check"><input type="radio" name="r" value="${r}" ${n ? '' : 'checked'}> ${r}</label>`).join('')}<p class="err" role="alert"></p><div class="row"><button class="btn sun">Send report</button><button type="button" class="btn" data-close>Cancel</button></div></form>`);
    $('form', dlg).onsubmit = async e => {
      e.preventDefault(); const b = $('.sun', dlg); b.disabled = true;
      try { await (c ? Cloud.reportComment(v.id, c, e.target.r.value) : Cloud.report(v.id, e.target.r.value)); dlg.close(); toast('Report sent. Thank you.'); } catch (x) { console.warn(x); b.disabled = false; $('.err', dlg).textContent = 'The report could not be sent. Try again.'; }
    };
  }
  function removeVideo(v, after) {
    ask('Remove this video for everyone?', `“${v.title}” by ${v.channel} will be deleted and cannot be recovered.`, 'Remove video', async () => {
      try { await Cloud.remove(v); } catch (x) { console.warn(x); return toast('The video could not be removed'); }
      Store.forget(v.id); toast('Video removed'); after();
    });
  }

  /* ---------- routing ---------- */
  function route(first) {
    waiting = false; cleanup.splice(0).forEach(f => f()); if (dlg.open) dlg.close();
    let parts; try { parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent); } catch (e) { parts = ['?']; }
    const [a, b, c] = parts; document.title = 'Idle Tube'; if (a !== 'search') $('.search input').value = '';
    if (!a) pages.home();
    else if (a === 'library' && b) pages.list(b, c);
    else if (['search', 'channel', 'watch', 'edit'].includes(a) && b) pages[a](b);
    else if (['following', 'library', 'upload', 'reports'].includes(a)) pages[a]();
    else pages.missing();
    sideChannels(); document.body.classList.toggle('watching', a === 'watch');
    document.querySelectorAll('nav a').forEach(n => { if (n.getAttribute('href') === (location.hash || '#/')) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); });
    if (first !== true) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }
  $('.search').onsubmit = e => { e.preventDefault(); const q = e.target.q.value.trim(); if (q) location.hash = `#/search/${enc(q)}`; };
  $('.skip').onclick = e => { e.preventDefault(); main.focus(); };
  addEventListener('hashchange', route); addEventListener('pagehide', () => Store.save());

  const colours = () => { if (S.theme) document.documentElement.dataset.theme = S.theme; else delete document.documentElement.dataset.theme; };
  const wideMenu = () => { document.body.classList.toggle('mini', !!S.mini); $('#menuBtn').setAttribute('aria-pressed', !!S.mini); };
  const redraw = () => { load(); colours(); wideMenu(); route(true); };

  (async () => {
    try { uploads = await Store.uploads(); } catch (e) { console.warn('Uploads unavailable in this browser', e); }
    /* Wait briefly to learn who is signed in, so the page doesn't flash someone else's library. */
    Cloud.start();
    await Promise.race([Cloud.ready, new Promise(r => setTimeout(r, 2500))]);
    redraw();
    Account.onchange = () => { Cloud.follow(); redraw(); };
    /* New data arrived from another device. Leave the player and forms alone. */
    Account.onsync = Cloud.onchange = () => { if (dlg.open || (/^#\/(watch|upload|edit|reports)/.test(location.hash) && !waiting)) { load(); sideChannels(); if (drawComments) drawComments(); } else redraw(); };
  })();
})();
