import { api, shared, imageUrl, MAX_NOTE, MAX_IMAGES, MAX_MESSAGE, COLORS } from './store.js?v=4';
import { Cloud } from './cloud.js?v=4';

const $ = s => document.querySelector(s);
const main = $('#main'), aside = $('#aside'), nav = $('#nav');
let me = null, view = 0, feedTop = 0, isShared = false;

// --- helpers ---
// Builds elements with text nodes only, so user content is never parsed as HTML.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'bg') el.style.background = v;
    else if (k === 'href' && v[0] === '/') el.setAttribute(k, '#' + v); // pages live after the #, so any host folder works
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}
const ICONS = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  save: 'M7 4h10v16l-5-4-5 4z',
  reply: 'M4 5h16v11h-9l-4 4v-4H4z',
  echo: 'M3 18a9 9 0 0 1 18 0M8 18a4 4 0 0 1 8 0',
  like: 'M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z',
  friends: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.3M18 14.5a6.5 6.5 0 0 1 3.5 5.5',
  mail: 'M3 6h18v13H3zM3 7l9 7 9-7',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9h.01',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'i fill');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
let toastTimer;
function toast(message) {
  const t = $('#toast');
  t.textContent = message;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 3500);
}
const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
function when(at) {
  const s = (Date.now() - at) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
const time = at => h('time', { class: 'soft', datetime: new Date(at).toISOString(), title: new Date(at).toLocaleString() }, when(at));
const avatar = (u, big) => h('a', { class: big ? 'av big' : 'av', href: `/@${u.handle}`, bg: u.color, 'aria-hidden': 'true', tabindex: -1 },
  u.photo ? storedImage(u.photo, '') : [...u.name][0].toUpperCase());
const face = (u, cls = 'av small') => h('span', { class: cls, bg: u.color, 'aria-hidden': 'true' },
  u.photo ? storedImage(u.photo, '') : [...u.name][0].toUpperCase());

function richText(s) {
  const out = [];
  let i = 0;
  const re = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?')\]]|(?<!\w)@\w{3,20}\b|(?<![\p{L}\p{N}_&/])#[\p{L}\p{N}_]{1,40}/gu;
  for (const m of s.matchAll(re)) {
    out.push(s.slice(i, m.index));
    const t = m[0];
    out.push(t[0] === '@' ? h('a', { href: `/@${t.slice(1).toLowerCase()}` }, t)
      : t[0] === '#' ? h('a', { href: `/search?q=${encodeURIComponent(t)}` }, t)
      : h('a', { href: t, target: '_blank', rel: 'noopener noreferrer nofollow' }, t));
    i = m.index + t.length;
  }
  out.push(s.slice(i));
  return out;
}

// --- dialogs ---
function dialog(...content) {
  const d = h('dialog', { onclose: () => d.remove() }, ...content);
  document.body.append(d);
  d.showModal();
  return d;
}
function formDialog({ title, note, fields, submit, action, footer }) {
  const error = h('p', { class: 'error', role: 'alert' });
  const button = h('button', { class: 'btn' }, submit);
  const d = dialog(h('form', { onsubmit: async e => {
    e.preventDefault();
    button.disabled = true;
    error.textContent = '';
    try { await action(Object.fromEntries(new FormData(e.target))); d.close(); }
    catch (err) { error.textContent = err.message; }
    button.disabled = false;
  } }, h('h1', {}, title), note && h('p', { class: 'soft' }, note), fields, error,
    h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn quiet', onclick: () => d.close() }, 'Cancel'), button), footer));
  return d;
}
const signedIn = user => { me = user; drawNav(); render(); };
// Your IDLE OS account is your profile here. The first visit copies its name, @username and picture.
let joining = null;
const join = () => joining ??= (async () => {
  if (!Cloud.user) { // signed out of the site
    if (!isShared) await api('POST', '/logout');
    me = null;
    return;
  }
  const key = `idleChatterHandle:${Cloud.uid}`; // browser-only mode has no account ids, so remember which profile is yours
  let { user, profiles } = await api('GET', '/me');
  if (!isShared) {
    let mine = null;
    try { mine = localStorage.getItem(key); } catch { /* storage blocked */ }
    if (user && user.handle === mine) { me = user; return; }
    if (mine && profiles.some(p => p.handle === mine)) { me = (await api('POST', '/login', { handle: mine })).user; return; }
    user = null;
  }
  if (!user) {
    const { name, handle, photo } = await Cloud.identity();
    for (let i = 0; !user; i++) { // someone may already use that handle here
      try { user = (await api('POST', '/signup', { name, handle: i ? handle + Math.floor(100 + Math.random() * 9900) : handle })).user; }
      catch (e) {
        if (e.status !== 409 || i > 4) throw e;
        if (isShared) user = (await api('GET', '/me')).user; // another tab may have just made it
      }
    }
    if (!isShared) try { localStorage.setItem(key, user.handle); } catch { /* storage blocked */ }
    if (photo && !user.photo) try { user = (await api('PATCH', '/me', { name: user.name, bio: user.bio, color: user.color, photo })).user; } catch (e) { console.warn('Picture not copied', e); }
  }
  me = user;
})().finally(() => { joining = null; });
async function refreshMe() {
  try { await join(); } catch (e) { me = null; console.warn('Profile not ready', e); if (Cloud.user) toast(e.message); }
  drawNav();
}
// The site account: the same one as IDLE OS, Bird Quest X and Idle Tube.
function accountDialog(tab = 'in') {
  const up = tab === 'up';
  const google = h('button', { type: 'button', class: 'btn quiet', onclick: async () => {
    try { await Cloud.google(); d.close(); } catch (e) { const t = Cloud.why(e); if (t) toast(t); }
  } }, 'Continue with Google');
  const d = formDialog({
    title: up ? 'Create an account' : 'Sign in', submit: up ? 'Create account' : 'Sign in',
    note: 'Use your IDLE OS account. It works on the whole site, including Bird Quest X and Idle Tube.',
    fields: [
      up && h('label', {}, 'Name', h('input', { name: 'name', required: true, maxlength: 16, autocomplete: 'nickname' })),
      h('label', {}, 'Email', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'email' })),
      h('label', {}, 'Password', h('input', { name: 'pass', type: 'password', required: true, minlength: up ? 6 : null, autocomplete: up ? 'new-password' : 'current-password' })),
      up && h('label', {}, 'Confirm password', h('input', { name: 'again', type: 'password', required: true, minlength: 6, autocomplete: 'new-password' })),
    ],
    action: async data => {
      try {
        if (!up) return await Cloud.signIn(data.email, data.pass);
        const name = data.name.replace(/\s+/g, ' ').trim();
        if (!name) throw new Error('Pick a name.');
        if (data.pass !== data.again) throw new Error("The passwords don't match.");
        await Cloud.signUp(name, data.email, data.pass);
      } catch (e) { throw new Error(e.message && !e.code ? e.message : Cloud.why(e) || 'Cancelled.'); }
    },
    footer: h('div', { class: 'stack account-more' },
      h('p', { class: 'soft' }, up ? 'Already have an account? ' : 'New here? ',
        h('button', { type: 'button', class: 'link', onclick: () => { d.close(); accountDialog(up ? 'in' : 'up'); } }, up ? 'Sign in' : 'Create an account')),
      h('div', { class: 'row wrap' }, google, !up && h('button', { type: 'button', class: 'link', onclick: async () => {
      const email = d.querySelector('[name=email]');
      if (!email.value.trim() || !email.checkValidity()) { toast('Type your email first.'); email.focus(); return; }
      try { await Cloud.reset(email.value); toast('If that email has an account, a reset link is on its way.'); } catch (e) { toast(Cloud.why(e)); }
    } }, 'Forgot your password?'))),
  });
}
// After signing in or out anywhere on the site.
Cloud.onchange = async () => { await refreshMe(); render(); };
const signInOrRetry = () => Cloud.user ? retry() : accountDialog();
const needLogin = () => me ? false : (signInOrRetry(), true);

// --- pictures ---
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];
// Shrinks big photos (which also strips location data). GIFs are kept as they are so they stay animated.
async function prepareImage(file, { max = 1600, square = false } = {}) {
  if (!TYPES.includes(file.type)) throw new Error('Use a PNG, JPEG, WebP, AVIF or GIF picture.');
  if (file.size > 30e6) throw new Error('That picture is over 30 MB. Pick a smaller one.');
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error("That picture couldn't be opened. The file may be damaged."); }
  if (file.type === 'image/gif' && !square) {
    if (file.size > 15e6) throw new Error('That GIF is over 15 MB. Pick a smaller one.');
    return { blob: new Blob([file], { type: file.type }), w: bmp.width, h: bmp.height };
  }
  const side = Math.min(bmp.width, bmp.height);
  const [sw, sh] = square ? [side, side] : [bmp.width, bmp.height];
  const scale = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * scale));
  c.height = Math.max(1, Math.round(sh * scale));
  c.getContext('2d').drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise(done => c.toBlob(done, 'image/webp', .86));
  if (!blob) throw new Error("That picture couldn't be processed.");
  return { blob, w: c.width, h: c.height };
}
function storedImage(id, alt) {
  const img = h('img', { alt });
  imageUrl(id).then(url => { img.src = url; }, () => { img.alt = alt || 'Picture unavailable'; });
  return img;
}
function gallery(images) {
  return h('div', { class: images.length > 1 ? 'pics many' : 'pics' }, images.map((p, i) => {
    const b = h('button', { class: 'pic', 'aria-label': `Open picture ${i + 1}${p.alt ? `: ${p.alt}` : ''}`, onclick: () => {
      const d = dialog(storedImage(p.id, p.alt), p.alt && h('p', {}, p.alt), h('button', { class: 'btn', onclick: () => d.close() }, 'Close'));
      d.className = 'viewer';
      d.addEventListener('click', e => { if (e.target === d) d.close(); });
    } }, storedImage(p.id, p.alt));
    if (images.length === 1) { b.style.aspectRatio = `${p.w} / ${p.h}`; b.style.width = `min(100%, ${Math.max(120, Math.min(p.w, 460 * p.w / p.h))}px)`; }
    return b;
  }));
}

// --- pieces ---
function composer({ parentId, placeholder, label, onpost }) {
  let pics = [], busy = 0;
  const area = h('textarea', { placeholder, 'aria-label': placeholder, rows: 2 });
  const left = h('span', { class: 'soft' });
  const button = h('button', { class: 'btn', disabled: true }, label);
  const tray = h('div', { class: 'tray' });
  const update = () => {
    const n = MAX_NOTE - [...area.value.trim()].length;
    left.textContent = busy ? 'Adding picture…' : n < 0 ? `${-n} over the limit` : n <= 60 ? `${n} left` : '';
    left.className = n < 0 ? 'over' : 'soft';
    button.disabled = busy > 0 || n < 0 || !(area.value.trim() || pics.length);
  };
  const add = async files => {
    for (const file of files) {
      if (pics.length + busy >= MAX_IMAGES) { toast(`A note can have at most ${MAX_IMAGES} pictures.`); break; }
      busy++; update();
      try {
        const pic = { ...await prepareImage(file), alt: '' };
        pics.push(pic);
        const url = URL.createObjectURL(pic.blob);
        const item = h('div', { class: 'thumb' }, h('img', { src: url, alt: '' }),
          h('input', { placeholder: 'Describe it', 'aria-label': 'Picture description', maxlength: 300, oninput: e => { pic.alt = e.target.value; } }),
          h('button', { type: 'button', class: 'x', 'aria-label': 'Remove picture', onclick: () => {
            pics = pics.filter(p => p !== pic); URL.revokeObjectURL(url); item.remove(); update();
          } }, '×'));
        tray.append(item);
      } catch (e) { toast(e.message); }
      busy--; update();
    }
  };
  const picker = (accept, text, title) => {
    const input = h('input', { type: 'file', accept, multiple: true, hidden: true, onchange: () => { add([...input.files]); input.value = ''; } });
    return [input, h('button', { type: 'button', class: 'act', title, 'aria-label': title, onclick: () => input.click() }, text)];
  };
  const imagesIn = data => [...data?.files ?? []].filter(f => f.type.startsWith('image/'));
  const form = h('form', { class: 'card compose', oninput: update,
    onpaste: e => { const f = imagesIn(e.clipboardData); if (f.length) { e.preventDefault(); add(f); } },
    ondragover: e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); form.classList.add('drop'); } },
    ondragleave: () => form.classList.remove('drop'),
    ondrop: e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); form.classList.remove('drop'); add(imagesIn(e.dataTransfer)); },
    onkeydown: e => {
      if (e.key !== 'Enter') return;
      if (e.target.matches('.thumb input')) e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && !button.disabled) form.requestSubmit();
    },
    onsubmit: async e => {
      e.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      try {
        const post = await api('POST', '/posts', { body: area.value, parentId, images: pics });
        area.value = ''; pics = []; tray.replaceChildren();
        onpost(post);
      } catch (err) { toast(err.message); }
      update();
    } }, area, tray, h('div', { class: 'row' },
      picker(TYPES.join(), icon('image'), 'Add pictures'), picker('image/gif', h('b', { class: 'gif' }, 'GIF'), 'Add GIFs'),
      h('span', { class: 'grow' }), left, button));
  return form;
}

function noteCard(p, { focus = false } = {}) {
  const open = () => go(`/note/${p.id}`);
  const toggle = (kind, state, count, label) => {
    const num = h('span', {}, count && p[count] ? String(p[count]) : '');
    const paint = () => {
      b.setAttribute('aria-pressed', p[state]);
      b.setAttribute('aria-label', count ? `${label}, ${p[count]}` : label);
      num.textContent = count && p[count] ? p[count] : '';
    };
    const b = h('button', { class: `act ${kind}`, title: label, onclick: async () => {
      if (needLogin()) return;
      b.disabled = true;
      try { Object.assign(p, await api(p[state] ? 'DELETE' : 'PUT', `/posts/${p.id}/${kind}`), { echoedBy: p.echoedBy }); paint(); }
      catch (e) { toast(e.message); }
      b.disabled = false;
    } }, icon(kind), num);
    paint();
    return b;
  };
  const remove = () => {
    formDialog({ title: p.mine ? 'Delete this note?' : `Delete @${p.author.handle}'s note?`,
      note: p.mine ? "This can't be undone. Replies from other people stay up." : "You're deleting this as an admin. This can't be undone. Replies stay up.", fields: [], submit: 'Delete note',
      action: async () => {
        await api('DELETE', `/posts/${p.id}`);
        toast('Note deleted');
        if (focus) go('/'); else render();
      } }).querySelector('form .btn:not(.quiet)').classList.add('bad');
  };
  return h('article', { class: focus ? 'card note focus' : 'card note', 'data-id': p.id,
    onclick: e => { if (!focus && !e.target.closest('a, button') && !String(getSelection())) open(); } },
    p.echoedBy && h('div', { class: 'via soft' }, icon('echo'), h('a', { href: `/@${p.echoedBy.handle}` }, `${p.echoedBy.name} echoed`)),
    avatar(p.author),
    h('div', {},
      h('div', { class: 'who' },
        h('a', { class: 'name', href: `/@${p.author.handle}` }, p.author.name),
        h('span', { class: 'soft' }, `@${p.author.handle}`),
        h('a', { href: `/note/${p.id}` }, time(p.at))),
      p.isReply && h('div', { class: 'soft' }, 'Replying to ',
        p.parentHandle ? h('a', { href: `/@${p.parentHandle}` }, `@${p.parentHandle}`) : 'a deleted note'),
      p.body && h('div', { class: 'body' }, richText(p.body)),
      p.images.length > 0 && gallery(p.images),
      h('div', { class: 'acts' },
        h('button', { class: 'act', title: 'Reply', 'aria-label': `Reply, ${p.replies}`, onclick: () => {
          if (needLogin()) return;
          if (focus) main.querySelector('.compose textarea')?.focus(); else go(`/note/${p.id}`, { reply: true });
        } }, icon('reply'), p.replies ? String(p.replies) : ''),
        toggle('echo', 'echoed', 'echoes', 'Echo to your followers'),
        toggle('like', 'liked', 'likes', 'Like'),
        toggle('save', 'saved', null, 'Save privately'),
        (p.mine || p.canDelete) && h('button', { class: 'act last', title: p.mine ? 'Delete' : 'Delete (admin)', 'aria-label': p.mine ? 'Delete' : 'Delete as admin', onclick: remove }, icon('trash')))));
}

function followButton(u, after) {
  const paint = () => { b.textContent = u.following ? 'Following' : 'Follow'; b.className = u.following ? 'btn quiet' : 'btn'; b.setAttribute('aria-label', `${b.textContent} @${u.handle}`); };
  const b = h('button', { onclick: async () => {
    if (needLogin()) return;
    b.disabled = true;
    try { u.following = (await api(u.following ? 'DELETE' : 'PUT', `/users/${u.handle}/follow`)).following; paint(); after?.(u.following); }
    catch (e) { toast(e.message); }
    b.disabled = false;
  } });
  paint();
  return b;
}
function friendButtons(u, after) {
  const box = h('span', { class: 'row' });
  const set = async on => {
    if (needLogin()) return;
    try { u.friend = (await api(on ? 'PUT' : 'DELETE', `/users/${u.handle}/friend`)).friend; paint(); after?.(); }
    catch (e) { toast(e.message); }
  };
  const b = (label, cls, onclick) => h('button', { class: cls, 'aria-label': `${label}: @${u.handle}`, onclick }, label);
  const paint = () => box.replaceChildren(...{
    none: () => [b('Add friend', 'btn quiet', () => set(true))],
    sent: () => [b('Cancel request', 'btn quiet', () => set(false))],
    received: () => [b('Accept', 'btn', () => set(true)), b('Decline', 'btn quiet', () => set(false))],
    friends: () => [h('a', { class: 'btn', href: `/messages/${u.handle}`, 'aria-label': `Message @${u.handle}` }, 'Message'), b('Friends', 'btn quiet', () => formDialog({ title: `Remove ${u.name} as a friend?`, note: "They won't be told.",
      fields: [], submit: 'Remove friend', action: () => set(false) }))],
  }[u.friend]());
  paint();
  return box;
}
const personRow = (u, cls = 'person card', control = followButton) => h('div', { class: cls }, avatar(u),
  h('div', {}, h('a', { class: 'name', href: `/@${u.handle}` }, u.name), h('div', { class: 'soft' }, `@${u.handle}`), cls.includes('card') && u.bio && h('div', {}, u.bio)),
  !u.isMe && control(u));
const empty = (title, detail, action) => h('div', { class: 'card empty' }, h('h2', {}, title), h('p', { class: 'soft' }, detail), action);
const tabs = items => h('nav', { class: 'tabs', 'aria-label': 'Views' },
  items.map(([label, href, on]) => h('a', { href, 'aria-current': on && 'page' }, label)));

async function noteList(path, whenEmpty) {
  const seen = new Set();
  const cards = page => page.posts.filter(p => !seen.has(p.id) && seen.add(p.id)).map(p => noteCard(p));
  const url = before => `${path}${path.includes('?') ? '&' : '?'}before=${before ?? ''}`;
  const first = await api('GET', url());
  const more = next => next && h('button', { class: 'btn quiet more', onclick: async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try { const p = await api('GET', url(next)); b.replaceWith(...cards(p), more(p.next) || ''); }
    catch (err) { toast(err.message); b.disabled = false; }
  } }, 'Show more');
  return { first, nodes: first.posts.length ? [...cards(first), more(first.next)] : [whenEmpty] };
}

// --- pages: each returns [title, ...nodes] ---
async function homePage(q) {
  const tab = me && ['following', 'friends'].includes(q.get('tab')) ? q.get('tab') : 'all';
  const list = await noteList(`/feed?tab=${tab}`, tab === 'friends'
    ? empty('No notes from friends yet', 'Add friends from their profile and their notes show up here.', h('a', { class: 'btn', href: '/friends' }, 'See your friends'))
    : tab === 'following' ? empty('Nothing here yet', 'Notes and echoes from people you follow show up here.', h('a', { class: 'btn', href: '/' }, 'Find people in Everyone'))
    : empty('No notes yet', 'Write the first one.'));
  feedTop = tab === 'all' ? list.first.posts[0]?.at ?? 1 : 0;
  return ['Home',
    me ? composer({ placeholder: "What's on your mind?", label: 'Post note', onpost: () => render() })
      : h('section', { class: 'card empty' }, h('h1', {}, 'Nothing urgent? Say it anyway.'),
        h('p', { class: 'soft' }, 'Idle Chatter is a small place for short notes and pictures. Sign in with your IDLE OS account to post, like and follow.'),
        h('div', { class: 'row' }, Cloud.user ? h('button', { class: 'btn', onclick: retry }, 'Try again')
          : [h('button', { class: 'btn', onclick: () => accountDialog('in') }, 'Sign in'), h('button', { class: 'btn quiet', onclick: () => accountDialog('up') }, 'Sign up')])),
    me && tabs([['Everyone', '/', tab === 'all'], ['Following', '/?tab=following', tab === 'following'], ['Friends', '/?tab=friends', tab === 'friends']]),
    h('div', { id: 'fresh', hidden: true }), ...list.nodes];
}
async function notePage(id) {
  const { post, ancestors, replies } = await api('GET', `/posts/${id}`);
  return [`${post.author.name}: ${post.body.slice(0, 50)}`, ...ancestors.map(p => noteCard(p)), noteCard(post, { focus: true }),
    me && composer({ parentId: post.id, placeholder: `Reply to @${post.author.handle}`, label: 'Reply', onpost: () => render() }),
    replies.length ? h('div', { class: 'replies' }, replies.map(p => noteCard(p))) : null];
}
async function profilePage(handle, sub, q) {
  const u = await api('GET', `/users/${handle}`);
  const base = `/@${u.handle}`;
  const followers = h('b', {}, String(u.followers));
  const head = h('section', { class: 'card profile' },
    h('div', { class: 'row' }, avatar(u, true), u.isMe
      ? h('div', { class: 'row' }, h('button', { class: 'btn quiet', onclick: editProfile }, 'Edit profile'), h('button', { class: 'btn quiet', onclick: logout }, 'Sign out'))
      : h('div', { class: 'row wrap' }, friendButtons(u, () => render()), followButton(u, on => { followers.textContent = u.followers += on ? 1 : -1; }))),
    h('div', {}, h('h1', {}, u.name), h('div', { class: 'soft' }, `@${u.handle}`)),
    u.bio && h('p', { class: 'body' }, richText(u.bio)),
    h('div', { class: 'stats' },
      h('a', { href: `${base}/friends` }, h('b', {}, String(u.friends)), u.friends === 1 ? ' friend' : ' friends'),
      h('a', { href: `${base}/following` }, h('b', {}, String(u.followingCount)), ' following'),
      h('a', { href: `${base}/followers` }, followers, ' followers'),
      h('span', { class: 'soft' }, `${plural(u.notes, 'note')} · joined ${new Date(u.joined).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`)));
  if (sub) {
    const { people } = await api('GET', `/users/${handle}/${sub}`);
    return [`${u.name}: ${sub}`, head, h('h2', {}, sub[0].toUpperCase() + sub.slice(1)),
      ...(people.length ? people.map(p => personRow(p)) : [empty('Nobody yet', 'This list is empty for now.')])];
  }
  const tab = ['replies', 'likes'].includes(q.get('tab')) ? q.get('tab') : 'notes';
  const list = await noteList(`/users/${handle}/posts?tab=${tab}`, empty(`No ${tab} yet`, `When @${u.handle} has some, they'll show up here.`));
  return [`${u.name} (@${u.handle})`, head,
    tabs([['Notes', base, tab === 'notes'], ['Replies', `${base}?tab=replies`, tab === 'replies'], ['Likes', `${base}?tab=likes`, tab === 'likes']]),
    ...list.nodes];
}
async function searchPage(q) {
  const term = (q.get('q') ?? '').trim();
  $('.search input').value = term;
  if (!term) return ['Search', empty('Search Idle Chatter', 'Look for words, people or #topics.')];
  const list = await noteList(`/search?q=${encodeURIComponent(term)}`, null);
  const { people } = list.first;
  return [`Search: ${term}`, h('h1', {}, `Results for “${term}”`), ...people.map(u => personRow(u)), ...list.nodes,
    !people.length && !list.first.posts.length && empty('No matches', 'Try a shorter word or a different spelling.')];
}
async function savedPage() {
  const list = await noteList('/saved', empty('Nothing saved', 'Use the bookmark on any note to keep it here. Only you can see this list.'));
  return ['Saved', h('h1', {}, 'Saved notes'), ...list.nodes];
}
async function friendsPage() {
  const { incoming, sent, friends } = await api('GET', '/friends');
  const rows = (title, list) => list.length ? [h('h2', {}, `${title} (${list.length})`), ...list.map(u => personRow(u, 'person card', x => friendButtons(x, () => render())))] : [];
  return ['Friends', h('h1', {}, 'Friends'), ...rows('Requests for you', incoming), ...rows('Your friends', friends), ...rows('Waiting for an answer', sent),
    !incoming.length && !sent.length && !friends.length && empty('No friends yet', 'Open someone\'s profile and choose Add friend.')];
}
async function messagesPage() {
  const { chats } = await api('GET', '/messages');
  return ['Messages', h('h1', {}, 'Messages'), ...(chats.length ? chats.map(({ person: u, last, unread }) =>
    h('a', { class: unread ? 'card chat-row new' : 'card chat-row', href: `/messages/${u.handle}` }, face(u, 'av'),
      h('span', { class: 'chat-text' }, h('span', { class: 'who' }, h('b', {}, u.name), h('span', { class: 'soft' }, `@${u.handle}`), last && time(last.at)),
        h('span', { class: 'soft clip' }, last ? (last.mine ? 'You: ' : '') + last.body : 'Say hi')),
      unread > 0 && h('span', { class: 'count', 'aria-label': `${unread} new` }, String(unread))))
    : [empty('No messages yet', 'You can message anyone who is your friend here.', h('a', { class: 'btn', href: '/friends' }, 'See your friends'))])];
}
async function chatPage(handle) {
  const { person: u, messages } = await api('GET', `/messages/${handle}`);
  const log = h('div', { class: 'chat-log', role: 'log', 'aria-label': `Messages with ${u.name}`, tabindex: 0 });
  let shown = '';
  const bubble = m => h('div', { class: m.mine ? 'msg mine' : 'msg' }, h('div', { class: 'body' }, richText(m.body)),
    h('div', { class: 'soft' }, time(m.at), m.mine && m.seen && ' · Seen',
      m.mine && h('button', { class: 'link', 'aria-label': 'Delete this message', onclick: () => formDialog({ title: 'Delete this message?', note: `It will be gone for ${u.name} too.`,
        fields: [], submit: 'Delete message', action: async () => { await api('DELETE', `/message/${m.id}`); await refresh(); } }).querySelector('form .btn:not(.quiet)').classList.add('bad') }, 'Delete')));
  const draw = list => {
    const now = JSON.stringify(list.map(m => [m.id, m.seen]));
    if (now === shown) return;
    const atEnd = !shown || log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    shown = now;
    log.replaceChildren(...(list.length ? list.map(bubble) : [h('p', { class: 'soft' }, `This is the start of your chat with ${u.name}.`)]));
    if (atEnd) log.scrollTop = log.scrollHeight;
  };
  const markSeen = async list => {
    if (document.hidden || !list.some(m => !m.mine && !m.seen)) return;
    const { mail } = await api('POST', `/messages/${handle}/seen`);
    if (me) { me.mail = mail; drawNav(); }
  };
  const refresh = async () => { const { messages: list } = await api('GET', `/messages/${handle}`); draw(list); await markSeen(list); };
  draw(messages);
  markSeen(messages).catch(() => { /* the next check tries again */ });
  // Starts once the page is shown and stops when it's left.
  let busy = false;
  const timer = setInterval(async () => {
    if (!log.isConnected) return clearInterval(timer);
    if (document.hidden || busy) return;
    busy = true;
    try { await refresh(); } catch { /* try again next time */ }
    busy = false;
  }, 4000);
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  const input = h('textarea', { rows: 1, maxlength: MAX_MESSAGE, placeholder: `Message ${u.name}`, 'aria-label': `Message ${u.name}` });
  const send = h('button', { class: 'btn' }, 'Send');
  const form = h('form', { class: 'chat-send', onkeydown: e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!send.disabled) form.requestSubmit(); }
  }, onsubmit: async e => {
    e.preventDefault();
    const words = input.value.trim();
    if (!words || send.disabled) return;
    send.disabled = true;
    try {
      await api('POST', `/messages/${handle}`, { body: words });
      if (input.value.trim() === words) input.value = '';
      log.scrollTop = log.scrollHeight;
      await refresh().catch(() => { /* it was sent; the next check shows it */ });
    } catch (err) { toast(err.message); }
    send.disabled = false;
    input.focus();
  } }, input, send);
  return [`Messages with ${u.name}`, h('section', { class: 'card chat' },
    h('div', { class: 'row chat-head' }, h('a', { class: 'btn quiet', href: '/messages' }, 'Back'), avatar(u), h('a', { class: 'name', href: `/@${u.handle}` }, u.name)),
    log, u.friend === 'friends' ? form : h('p', { class: 'soft' }, `You and ${u.name} need to be friends to send messages.`))];
}
async function noticesPage() {
  const { items } = await api('GET', '/notifications');
  if (me?.unread) { await api('POST', '/notifications/seen'); me.unread = 0; drawNav(); }
  const says = { like: 'liked your note', echo: 'echoed your note', reply: 'replied to you', mention: 'mentioned you', follow: 'followed you',
    friend_request: 'sent you a friend request', friend_accept: 'is now your friend' };
  return ['Notifications', h('h1', {}, 'Notifications'), ...(items.length ? items.map(n =>
    h('div', { class: n.seen ? 'card notice' : 'card notice new' }, avatar(n.actor), h('div', {},
      h('a', { class: 'name', href: `/@${n.actor.handle}` }, n.actor.name), ' ',
      n.postId ? h('a', { href: `/note/${n.postId}` }, says[n.kind]) : n.kind.startsWith('friend') ? h('a', { href: '/friends' }, says[n.kind]) : says[n.kind], ' ', time(n.at),
      n.body && h('p', { class: 'soft' }, n.body))))
    : [empty('All quiet', 'Likes, echoes, replies, mentions and new followers show up here.')])];
}

function editProfile() {
  let photo; // undefined keeps the current one, null removes it, a blob replaces it
  const preview = h('span', { class: 'row' }, face(me, 'av big'));
  const show = async (file) => { photo = file ? (await prepareImage(file, { max: 320, square: true })).blob : null;
    const el = face({ ...me, photo: null }, 'av big');
    if (photo) el.replaceChildren(h('img', { src: URL.createObjectURL(photo), alt: '' }));
    preview.replaceChildren(el); };
  const input = h('input', { type: 'file', accept: TYPES.join(), hidden: true, onchange: async () => {
    try { if (input.files[0]) await show(input.files[0]); } catch (e) { toast(e.message); } input.value = '';
  } });
  formDialog({ title: 'Edit profile', submit: 'Save changes', fields: [
    h('div', { class: 'row' }, preview, input, h('button', { type: 'button', class: 'btn quiet', onclick: () => input.click() }, 'Upload photo'),
      h('button', { type: 'button', class: 'link', onclick: () => show(null) }, 'Remove')),
    h('label', {}, 'Name', h('input', { name: 'name', value: me.name, required: true, maxlength: 40 })),
    h('label', {}, 'Bio', h('textarea', { name: 'bio', rows: 3, maxlength: 160 }, me.bio)),
    h('fieldset', {}, h('legend', {}, 'Avatar color'), COLORS.map((c, i) =>
      h('input', { type: 'radio', name: 'color', value: c, class: 'swatch', bg: c, checked: c === me.color, 'aria-label': `Color ${i + 1}` }))),
  ], action: async data => signedIn((await api('PATCH', '/me', { ...data, photo })).user) });
}
async function logout() {
  try { await api('POST', '/logout'); if (!isShared) await Cloud.signOut(); me = null; drawNav(); go('/'); } catch (e) { toast(e.message); }
}

// --- shell ---
function drawNav() {
  document.body.classList.toggle('in', !!me);
  const here = place().pathname;
  const link = (href, label, inner) => h('a', { href, title: label, 'aria-label': label, 'aria-current': here === href && 'page' }, inner);
  if (!me) return nav.replaceChildren(...(Cloud.user ? [h('button', { class: 'btn quiet', onclick: logout }, 'Sign out')]
    : [h('button', { class: 'btn quiet', onclick: () => accountDialog('in') }, 'Sign in'), h('button', { class: 'btn', onclick: () => accountDialog('up') }, 'Sign up')]));
  nav.replaceChildren(link('/', 'Home', icon('home')),
    link('/notifications', me.unread ? `Notifications, ${me.unread} new` : 'Notifications',
      [icon('bell'), me.unread ? h('span', { class: 'dot' }, me.unread > 99 ? '99+' : String(me.unread)) : null]),
    link('/messages', me.mail ? `Messages, ${me.mail} new` : 'Messages',
      [icon('mail'), me.mail ? h('span', { class: 'dot' }, me.mail > 99 ? '99+' : String(me.mail)) : null]),
    link('/friends', 'Friends', icon('friends')), link('/saved', 'Saved', icon('save')), link(`/@${me.handle}`, 'Your profile', face(me)));
}
async function drawAside() {
  try {
    const { topics, people } = await api('GET', '/discover');
    aside.replaceChildren(...[
      topics.length && h('section', { class: 'card' }, h('h2', {}, 'Topics this week'), topics.map(t =>
        h('a', { class: 'topic', href: `/search?q=${encodeURIComponent('#' + t.tag)}` }, `#${t.tag}`, h('span', { class: 'soft' }, plural(t.n, 'note'))))),
      people.length && h('section', { class: 'card' }, h('h2', {}, 'People to follow'), people.map(u => personRow(u, 'person'))),
    ].filter(Boolean));
  } catch { /* the main column already reports connection problems */ }
}

// The current page, read from the part of the address after the #.
const place = () => new URL(location.hash.slice(1) || '/', 'http://local');

async function render({ keepScroll = true, reply = false } = {}) {
  const mine = ++view;
  const { pathname: path, searchParams: q } = place();
  let m, page;
  feedTop = 0;
  if (path !== '/search') $('.search input').value = '';
  try {
    if (path === '/') page = await homePage(q);
    else if (path === '/search') page = await searchPage(q);
    else if ((m = /^\/note\/(\d+)$/.exec(path))) page = await notePage(m[1]);
    else if ((m = /^\/@(\w+)(?:\/(followers|following|friends))?$/.exec(path))) page = await profilePage(m[1], m[2], q);
    else if (['/saved', '/notifications', '/friends', '/messages'].includes(path) || (m = /^\/messages\/(\w+)$/.exec(path))) page = me
      ? m ? await chatPage(m[1]) : await { '/messages': messagesPage, '/saved': savedPage, '/notifications': noticesPage, '/friends': friendsPage }[path]()
      : ['Sign in', empty('Sign in to see this', 'This page is just for you.', h('button', { class: 'btn', onclick: signInOrRetry }, Cloud.user ? 'Try again' : 'Sign in'))];
    else page = ['Not found', empty('Nothing at this address', 'The link may be mistyped.', h('a', { class: 'btn', href: '/' }, 'Go home'))];
  } catch (e) {
    page = ['Problem', empty(e.status === 404 ? 'Not here' : "Couldn't load this", e.message,
      e.status === 404 ? h('a', { class: 'btn', href: '/' }, 'Go home') : h('button', { class: 'btn', onclick: retry }, 'Try again'))];
  }
  if (mine !== view) return; // a newer navigation won
  const [title, ...nodes] = page;
  document.title = `${title} · Idle Chatter`;
  main.replaceChildren(...nodes.filter(Boolean));
  drawNav();
  drawAside();
  if (!keepScroll) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
  if (reply) main.querySelector('.compose textarea')?.focus();
}
async function retry() {
  await refreshMe();
  render();
}
function go(href, opts = {}) {
  history.pushState(null, '', '#' + href);
  render({ keepScroll: false, ...opts });
}

document.addEventListener('click', e => {
  const a = e.target.closest('a');
  const href = a?.getAttribute('href');
  if (!href?.startsWith('#/') || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(href.slice(1));
});
addEventListener('popstate', () => render());
$('.search').addEventListener('submit', e => {
  e.preventDefault();
  go(`/search?q=${encodeURIComponent(new FormData(e.target).get('q'))}`);
});

setInterval(async () => {
  if (document.hidden) return;
  try {
    const at = view, { unread, mail, fresh } = await api('GET', `/pulse?since=${feedTop || Date.now()}`);
    if (me && (me.unread !== unread || me.mail !== mail)) { Object.assign(me, { unread, mail }); drawNav(); }
    const slot = $('#fresh');
    if (slot && fresh && feedTop && at === view) {
      slot.hidden = false;
      slot.replaceChildren(h('button', { class: 'btn quiet', onclick: () => { scrollTo(0, 0); render(); } }, `Show ${plural(fresh, 'new note')}`));
    }
  } catch { /* try again next time */ }
}, 20_000);

isShared = await shared();
if (!isShared) main.before(h('p', { class: 'card local', role: 'status' }, "Shared notes aren't turned on yet, so notes stay in this browser and you can't see other people's."));
await refreshMe();
render();
