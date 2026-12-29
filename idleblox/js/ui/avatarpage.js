// Avatar editor: a wall of items on one side, your character in a studio on the other.
import { h, btn, dialog, confirmBox, field, toast } from './dom.js';
import { icon } from './menu.js';
import { AVATAR } from '../../shared/constants.js';
import { cleanAvatar } from '../../shared/validate.js';
import { profile, saveProfile } from '../storage.js';
import { catalog, canDelete, localItems } from '../items.js';
import { account } from '../cloud.js';
import { needAccount } from './account.js';
import { clothImage, clothTemplate, faceImage, hatFromModel, readGlb } from '../importer.js';

const KIND = { shirt: 'Shirt', pants: 'Trousers', face: 'Face', hat: 'Hat' };
// slot: avatar field, custom: matching uploaded kind, color: field its colour comes from
const SLOTS = {
  face: { label: 'Face', kind: 'face' }, hair: { label: 'Hair', color: 'hairColor' }, top: { label: 'Shirt', kind: 'shirt', color: 'shirt' }, bottom: { label: 'Trousers', kind: 'pants', color: 'pants' },
  hat: { label: 'Hat', kind: 'hat', color: 'hatColor' }, back: { label: 'Back', color: 'backColor' },
};
const TABS = { All: ['top', 'bottom', 'hat', 'hair', 'face', 'back'], Body: ['skin'], Faces: ['face'], Hair: ['hair'], Clothing: ['top', 'bottom', 'shoes'], Accessories: ['hat', 'back'], Uploads: [] };
const NAMES = { tophat: 'Top hat', party: 'Party hat', antenna: 'Antennae', none: 'None', hoodie: 'Hoodie', jacket: 'Jacket', stripes: 'Striped shirt', varsity: 'Varsity jacket', overalls: 'Overalls', jeans: 'Jeans', shorts: 'Shorts', joggers: 'Joggers' };
let side = 'Customize', tab = 'All', undo = [], redo = [];

export function avatarPage(menu) {
  const { app } = menu, a = profile.avatar;
  const again = () => { const g = menu.body.querySelector('.wall'), y = g?.scrollTop || 0; menu.show('Avatar', null); const n = menu.body.querySelector('.wall'); if (n) n.scrollTop = y; };
  const apply = () => { saveProfile(); app.previewAvatar(); again(); };
  const change = (fn) => { undo.push(JSON.stringify(a)); if (undo.length > 50) undo.shift(); redo = []; fn(); apply(); };
  const restore = (from, to) => { if (!from.length) return; to.push(JSON.stringify(a)); Object.assign(a, cleanAvatar(JSON.parse(from.pop()))); apply(); };
  const wear = (kind, ref) => change(() => { if (a.worn[kind] === ref) delete a.worn[kind]; else a.worn[kind] = ref; });

  const tile = (name, on, onclick, src, sub, extra) => h('div.it' + (on ? '.on' : ''), {}, h('button', { type: 'button', 'aria-pressed': String(on), 'aria-label': `${on && sub ? 'Take off' : 'Wear'} ${name}`, onclick }, src instanceof Node ? src : h('img', { src, alt: '', loading: 'lazy' })), h('span', {}, name), sub && h('small', {}, sub), extra);
  const swatches = (label, k, list) => h('div.colors', {}, h('span', {}, label), h('div.sw', {}, list.map((c, i) => h('button', { type: 'button', style: { background: c }, 'aria-pressed': String(a[k] === i), 'aria-label': `${label} ${i + 1}`, onclick: () => change(() => { a[k] = i; }) }))));
  const styleTile = (slot, v) => { const s = SLOTS[slot], img = h('img', { alt: '' }); app.stylePicture(slot, v, s.color ? a[s.color] : 0).then((src) => { img.src = src; }); return tile((NAMES[v] || v[0].toUpperCase() + v.slice(1)) + (NAMES[v] || slot === 'hat' || slot === 'back' ? '' : ' ' + s.label.toLowerCase()), a[slot] === v && !a.worn[s.kind], () => change(() => { if (s.kind) delete a.worn[s.kind]; a[slot] = v; }), img); };

  const wall = h('div.wall', {}), colors = h('div.colorbar', {});
  const seg = h('div.seg', { role: 'tablist' }, ['Catalog', 'Customize'].map((s) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(s === side), onclick: () => { side = s; tab = s === 'Customize' ? 'All' : 'All'; menu.show('Avatar', null); } }, s)));
  const tabs = side === 'Customize' ? Object.keys(TABS) : ['All', ...Object.values(KIND)];
  if (!tabs.includes(tab)) tab = 'All';
  menu.put(h('div.av-top', {}, seg), h('div.tabs', { role: 'tablist' }, tabs.map((t) => h('button.tab', { type: 'button', role: 'tab', 'aria-selected': String(t === tab), onclick: () => { tab = t; menu.show('Avatar', null); } }, t))), colors, wall);
  menu.root.append(h('div.av-tools', {}, h('button.sqb', { type: 'button', 'aria-label': 'Undo', title: 'Undo', disabled: !undo.length, onclick: () => restore(undo, redo) }, icon('undo')), h('button.sqb', { type: 'button', 'aria-label': 'Redo', title: 'Redo', disabled: !redo.length, onclick: () => restore(redo, undo) }, icon('redo')),
    h('button.sqb', { type: 'button', 'aria-label': 'Random outfit', title: 'Random outfit', onclick: () => change(() => {
      const any = (l) => l[Math.floor(Math.random() * l.length)], n = (l) => Math.floor(Math.random() * l.length), C = AVATAR.cloth;
      Object.assign(a, { shirt: n(C), pants: n(C), shoes: n(C), hairColor: n(C), hatColor: n(C), backColor: n(C), top: any(AVATAR.top), bottom: any(AVATAR.bottom), hair: any(AVATAR.hair), hat: any(AVATAR.hat), face: any(AVATAR.face), back: any(AVATAR.back), worn: {} });
    }) }, icon('dice'))));

  if (side === 'Customize') {
    const mine = localItems.list(), slots = TABS[tab], C = AVATAR.cloth;
    if (tab === 'Body') colors.append(swatches('Skin', 'skin', AVATAR.skin));
    else if (tab !== 'All') for (const s of slots) if (s === 'shoes') colors.append(swatches('Shoes', 'shoes', C)); else if (SLOTS[s].color) colors.append(swatches(SLOTS[s].label, SLOTS[s].color, C));
    if (tab === 'Body') {
      AVATAR.skin.forEach((c, i) => { const img = h('img', { alt: '' }); app.stylePicture('skin', i, 0).then((src) => { img.src = src; }); wall.append(tile(`Skin ${i + 1}`, a.skin === i, () => change(() => { a.skin = i; }), img)); });
      return;
    }
    wall.append(tile('Upload', false, () => uploadDialog(), h('span.plus', {}, '+')));
    const uploads = tab === 'All' || tab === 'Uploads' ? mine : mine.filter((e) => slots.some((s) => SLOTS[s]?.kind === e.kind));
    for (const e of uploads) wall.append(myTile(e));
    for (const s of slots) if (SLOTS[s]) for (const v of AVATAR[s]) if (tab !== 'All' || v !== 'none') wall.append(styleTile(s, v));
    if (tab === 'Uploads') wall.append(h('p.dim.wide', {}, mine.length ? 'Other players only see an uploaded item after you share it.' : 'Upload a shirt, trousers, face or hat. It stays private until you share it.'));
  } else {
    if (catalog.state === 'loading') wall.append(h('p.dim.wide', {}, 'Loading what people have posted…'));
    const visit = menu.visit;
    catalog.load().then(({ items }) => {
      if (visit !== menu.visit) return;
      if (catalog.state !== 'ok') return wall.replaceChildren(h('div.empty.wide', {}, h('h3', {}, 'The catalog is not available'), h('p.dim', {}, catalog.error), btn('Try again', '', again)));
      const list = items.filter((e) => KIND[e.kind] && (tab === 'All' || KIND[e.kind] === tab));
      wall.replaceChildren(...list.map((e) => tile(e.name, a.worn[e.kind] === 'S' + e.id, () => wear(e.kind, 'S' + e.id), e.thumb, `By ${e.by}`, canDelete(e)
        ? btn('Delete', 'small', () => confirmBox(`Delete ${e.name}?`, 'It is removed for everyone wearing it.', 'Delete item', async () => { try { await catalog.remove('items', e.id); } catch (x) { toast(x.message); } again(); }))
        : btn('Report', 'small', () => needAccount('Sign in to report an item.', () => confirmBox('Report this item?', 'Use this for content that is offensive or harmful. The site staff will look at it.', 'Report', async () => { try { await catalog.report('items', e.id); toast('Thanks. It has been reported.'); } catch (x) { toast(x.message); } }))))));
      if (!list.length) wall.append(h('div.empty.wide', {}, h('h3', {}, 'Nothing here yet'), h('p.dim', {}, 'Items people share show up here. Everything is free.'), btn('Upload an item', 'go', () => uploadDialog())));
    }).catch((e) => wall.replaceChildren(h('p.err.wide', {}, e.message)));
  }

  function myTile(e) {
    const shared = e.shared.cloud;
    return tile(e.name, a.worn[e.kind] === 'L' + e.id, () => wear(e.kind, 'L' + e.id), 'data:image/png;base64,' + e.thumb, KIND[e.kind] + (shared ? ', shared' : ''), h('div.row', {}, !shared && btn('Share', 'small', () => share(e)),
      btn('Delete', 'small', () => confirmBox(`Delete ${e.name}?`, 'It is removed from this browser.' + (shared ? ' The shared copy stays until you delete it in the Catalog.' : ''), 'Delete item', () => { localItems.remove(e.id); if (a.worn[e.kind] === 'L' + e.id) delete a.worn[e.kind]; undo = []; redo = []; apply(); }))));
  }
  function uploadDialog() {
    const template = (k) => h('a', { href: clothTemplate(k), download: `idleblox-${k}-template.png` }, `${KIND[k].toLowerCase()} template`);
    const close = dialog({ title: 'Upload an item' }, h('div.big3.four', {}, Object.keys(KIND).map((k) => btn(KIND[k], '', () => { close(); pick(k); }))), h('p.dim', {}, 'Clothes and faces use a PNG or JPG. Hats use a .glb 3D model. For full clothing designs, paint over the ', template('shirt'), ' or the ', template('pants'), '.'), btn('Cancel', '', () => close(), { 'data-sound': 'back' }));
  }
  function pick(kind) {
    const i = h('input', { type: 'file', accept: kind === 'hat' ? '.glb' : 'image/png,image/jpeg,image/webp', onchange: () => i.files[0] && load(kind, i.files[0]) });
    i.click();
  }
  async function load(kind, file) {
    const fit = { size: 1.1, up: 0, forward: 0, turn: 0 };
    let model, item;
    try {
      if (kind === 'hat') { model = await readGlb(file); item = { kind, data: hatFromModel(model, fit) }; } else item = { kind, data: kind === 'face' ? await faceImage(file) : await clothImage(file, kind) };
    } catch (e) { return toast(e instanceof SyntaxError ? 'That GLB file is damaged.' : e.message, 6); }
    const img = h('img.shot', { alt: 'Your avatar wearing the item' }), name = h('input', { type: 'text', maxLength: 32, value: file.name.replace(/\.\w+$/, '').slice(0, 32) || KIND[kind] });
    let thumb = '', n = 0;
    const draw = async () => { const k = ++n, t = await app.itemPicture(item); if (k === n) { thumb = t; img.src = 'data:image/png;base64,' + t; } };
    const slide = (label, key, min, max) => h('label.f', {}, h('span', {}, label), h('input', { type: 'range', min, max, step: 0.01, value: fit[key], oninput: (e) => { fit[key] = +e.target.value; item = { kind, data: hatFromModel(model, fit) }; draw(); } }));
    const close = dialog({ title: `New ${KIND[kind].toLowerCase()}` }, img, h('form.stack', { onsubmit: (e) => {
      e.preventDefault();
      if (!thumb) return;
      const it = localItems.add({ ...item, name: name.value.trim() || KIND[kind], thumb });
      close(); side = 'Customize'; tab = 'Uploads'; change(() => { a.worn[kind] = 'L' + it.id; });
    } }, field('Name', name), model && h('div.two', {}, slide('Size', 'size', 0.4, 2.6), slide('Height', 'up', -0.4, 0.4), slide('Forward', 'forward', -0.4, 0.4), slide('Turn', 'turn', -3.15, 3.15)),
      h('button.btn.go', { type: 'submit' }, 'Save and wear'), btn('Cancel', '', () => close(), { 'data-sound': 'back' })));
    draw();
  }
  function share(e) {
    if (!account.uid) return needAccount('Sign in to share clothes. Other players will see your account name on them.', () => share(e));
    const go = btn('Share', 'go', async () => {
      go.disabled = true;
      try { localItems.setShared(e, await catalog.publishItem(e)); toast('Shared. Everyone can see and wear it.'); } catch (x) { toast(x.message, 4); }
      close(); again();
    });
    const close = dialog({ title: `Share ${e.name}?` }, h('p', {}, `Everyone will be able to see and wear it, with your name, ${account.name}, on it. Only share things you made or have the right to use.`), h('div.row', {}, go, btn('Cancel', '', () => close(), { 'data-sound': 'back' })));
  }
}
