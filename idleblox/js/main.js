// Application shell: boot, menus, starting and leaving games, the frame loop.
import * as THREE from 'three';
import { Engine } from './render/engine.js';
import { Effects } from './render/effects.js';
import { Avatar } from './render/avatar.js';
import { WorldView } from './render/worldview.js';
import { GAMES, gameById } from '../shared/games.js';
import { coverArt, Studio3D } from './render/covers.js';
import { World } from '../shared/world.js';
import { MAP_INFO, getMap } from '../shared/maps.js';
import { Game } from './game.js';
import { Input, isTouch } from './input.js';
import { Builder } from './builder.js';
import { LocalNet, SocketNet, findServer, server, linkRoom } from './net.js';
import { Menu, LOGO } from './ui/menu.js';
import { openItems, wireAvatar, clientId, catalog } from './items.js';
import { toB64 } from './importer.js';
import { account, startAccounts, countPlay } from './cloud.js';
import { Hud } from './ui/hud.js';
import { h, btn, dialog, toast, topDialog, closeDialogs, field } from './ui/dom.js';
import { DEFAULT_AVATAR } from '../shared/constants.js';
import { profile, saveProfile, worlds, session, recent } from './storage.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((r) => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r); }); });

class App {
  async boot() {
    const canvas = $('view');
    this.engine = new Engine(canvas);
    this.effects = new Effects(this.engine.scene);
    this.input = new Input(canvas);
    this.game = new Game(this.engine, this.effects, this.input);
    this.builder = new Builder(this.game, this.engine.scene, this.input);
    this.menu = new Menu(this);
    this.hud = new Hud(this);
    this.panel = false;
    this.focus = new THREE.Vector3();

    this.game.ui = {
      chat: (m) => this.hud.addChat(m), players: () => this.hud.renderPlayers(), run: () => this.hud.renderRun(), toast,
      settings: () => { if (this.builder.on !== this.game.canBuild) this.builder.toggle(this.game.canBuild); this.hud.renderBuild(); this.hud.renderPlayers(); },
      announce: (...a) => this.hud.announce(...a), phase: (p) => this.hud.onPhase(p), hurt: () => this.hud.hurt(), edited: () => this.hud.renderBuild(), got: (n) => toast(`+$${n.toLocaleString('en-US')}`, 1.2),
    };
    this.builder.onMessage = (t) => { audio.play('denied'); toast(t); this.hud.studio.log(t, 'warn'); };
    this.input.onKey = (e) => this.key(e);
    this.input.onAction = (b, kind) => (this.game.studio ? this.builder.act(b, kind) : kind !== 'up' && b === 0 && this.game.swing());
    this.input.onUnlock = () => { if (!this.panel) this.pause(); };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, audio.unlock, { capture: true });
    addEventListener('beforeunload', (e) => { this.autosave(); if (this.testing?.edited || (this.game.running && this.game.studio && this.game.edited && !this.worldId && this.game.isHost && !this.game.net.online)) e.preventDefault(); });
    setInterval(() => this.autosave(), 20000);

    await Promise.all([document.fonts?.load('800 20px Nunito'), document.fonts?.load('700 20px Fredoka'), openItems()]).catch(() => {});
    for (const g of GAMES) { $('boot-text').textContent = `Building ${g.name}`; await nextFrame(); const art = coverArt(this.engine, g); this.menu.thumbs[g.id] = art.thumb; this.menu.covers[g.id] = art.cover; }
    this.backdrop();
    this.enterMenu('Home');
    window.__booted = true;
    $('boot').classList.add('done');
    setTimeout(() => $('boot').remove(), 500);

    this.last = performance.now();
    const loop = (t) => { requestAnimationFrame(loop); this.frame(t); };
    requestAnimationFrame(loop);
    this.connect().then(() => this.arriveByLink());
    account.onchange = () => this.refreshMenu();
    startAccounts();
  }

  /** Photographs a map from its scenic camera, or from an angle that frames the placed blocks. */
  picture(map, world) {
    const e = this.engine, w = new World(map), cam = e.camera, hidden = [this.dummy?.root, this.menuView?.mesh].filter(Boolean);
    cam.clearViewOffset();
    let [x, y, z, tx, ty, tz] = map.cam;
    if (world?.blocks.length) {
      w.load(world.blocks);
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const b of w.blocks.values()) [b.x, b.y, b.z].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v + 1); });
      [tx, ty, tz] = lo.map((v, i) => (v + hi[i]) / 2);
      const d = Math.max(9, Math.hypot(...hi.map((v, i) => v - lo[i])) * 1.25);
      [x, y, z] = [tx + d * 0.55, ty + d * 0.45, tz + d * 0.7];
    }
    hidden.forEach((o) => { o.visible = false; });
    const view = new WorldView(e.scene, w);
    e.setSky(world?.sky || map.sky);
    e.renderer.setPixelRatio(1); e.renderer.setSize(960, 504, false); cam.aspect = 960 / 504;
    cam.position.set(x, y, z); cam.lookAt(tx, ty, tz); cam.fov = 48; cam.updateProjectionMatrix();
    view.update(0, { x: tx, z: tz });
    e.render(0, new THREE.Vector3(tx, ty, tz));
    const c = document.createElement('canvas');
    c.width = 480; c.height = 252;
    c.getContext('2d').drawImage(e.canvas, 0, 0, 480, 252);
    view.dispose();
    hidden.forEach((o) => { o.visible = true; });
    e.setSky(this.mode === 'menu' ? 'studio' : 'day'); e.applyQuality();
    return c;
  }
  /** The blurred grey blocks behind every menu page. */
  backdrop() {
    const e = this.engine, s = new Studio3D(e.scene), cam = e.camera;
    cam.clearViewOffset(); e.setSky('studio'); cam.position.set(1.5, 7, 6); cam.lookAt(0, 7, -4); cam.fov = 60; cam.aspect = 2; cam.updateProjectionMatrix();
    e.renderer.setPixelRatio(1); e.renderer.setSize(640, 320, false); e.render(0, new THREE.Vector3());
    const c = document.createElement('canvas'); c.width = 640; c.height = 320; c.getContext('2d').drawImage(e.canvas, 0, 0, 640, 320);
    document.documentElement.style.setProperty('--blocks', `url(${c.toDataURL('image/jpeg', 0.8)})`);
    s.dispose(); e.setSky('day'); e.applyQuality();
  }
  /** Pictures of the starting maps, made the first time Create is opened. */
  templates() { for (const m of MAP_INFO) this.menu.thumbs['t:' + m.id] ??= this.picture(getMap(m.id)).toDataURL('image/jpeg', 0.85); }

  /** Thumbnail of one built-in style on a plain grey figure. Made one at a time so the page stays smooth. */
  stylePicture(slot, value, color) {
    const colorKey = { hair: 'hairColor', top: 'shirt', bottom: 'pants', hat: 'hatColor', back: 'backColor' }[slot];
    return this.#photo(`${slot}/${value}/${color}`, () => {
      const plain = { ...DEFAULT_AVATAR, skin: 9, shirt: 9, pants: 9, shoes: 9, top: 'plain', bottom: 'plain', hair: 'none', hat: 'none', back: 'none', face: 'smile', worn: {} };
      const a = new Avatar({ ...plain, [slot]: value, ...(colorKey && { [colorKey]: color }) }), head = ['hat', 'hair', 'face', 'skin'].includes(slot);
      a.animate(0.001, {}); a.root.rotation.y = slot === 'back' ? Math.PI - 0.5 : slot === 'face' ? 0.12 : 0.45;
      const y = head ? 1.72 : slot === 'bottom' ? 0.42 : 1.1, d = head ? (slot === 'hat' || slot === 'hair' ? 2.2 : 1.7) : slot === 'bottom' ? 2.3 : 2.5;
      const url = this.engine.portrait(a.root, [0, y + 0.15, d], [0, y, 0], 150, 150, 0x4b4e57).toDataURL('image/jpeg', 0.85);
      a.dispose();
      return url;
    });
  }
  /** Head and shoulders of any player. */
  portraitOf(desc) {
    return this.#photo('p' + JSON.stringify(desc), async () => {
      const a = new Avatar({ ...desc, worn: {} });
      await a.setAvatar(desc);
      a.animate(0.001, {}); a.root.rotation.y = 0.3;
      const url = this.engine.portrait(a.root, [0, 1.72, 1.9], [0, 1.6, 0], 128, 128, 0x6b7080).toDataURL();
      a.dispose();
      return url;
    });
  }
  #photos = new Map();
  #line = Promise.resolve();
  #photo(key, make) {
    if (!this.#photos.has(key)) {
      if (this.#photos.size > 600) this.#photos.clear();
      const p = (this.#line = this.#line.then(() => new Promise((r) => setTimeout(r))).then(() => (this.mode === 'menu' ? make() : '')));
      this.#line = p.catch(() => '');
      this.#photos.set(key, p); p.then((u) => u || this.#photos.delete(key), () => this.#photos.delete(key));
    }
    return this.#photos.get(key).catch(() => '');
  }

  worldPicture(world) { return toB64(this.picture(getMap(world.map), world)); }
  async itemPicture(item) {
    const a = new Avatar({ ...profile.avatar, worn: {} });
    await a.setAvatar({ ...profile.avatar, worn: {} }, { [item.kind]: item });
    a.animate(0.001, {});
    a.root.rotation.y = 0.45;
    const head = item.kind === 'hat' || item.kind === 'face', low = item.kind === 'pants', y = head ? 1.75 : low ? 0.5 : 1.15;
    const c = this.engine.portrait(a.root, [0, y + 0.15, head ? 2.3 : 2.9], [0, y, 0], 480, 252, 0x39435f);
    a.dispose();
    return toB64(c);
  }
  headshot() {
    if (!this.dummy) return;
    const r = this.dummy.root, turn = r.rotation.y, p = r.position.clone();
    r.position.set(0, 0, 0); r.rotation.y = 0.3; this.dummy.animate(0.001, {});
    this.menu.setHeadshot(this.engine.portrait(r, [0, 1.72, 1.75], [0, 1.62, 0], 128, 128, 0x4c5a80).toDataURL());
    r.position.copy(p); r.rotation.y = turn;
  }

  // ---- menu ----
  enterMenu(page) {
    this.mode = 'menu';
    this.engine.setSky('studio');
    this.menuView = new Studio3D(this.engine.scene);
    this.dummy = new Avatar(profile.avatar);
    this.engine.scene.add(this.dummy.root);
    this.spin = 0; this.camNow = null;
    this.previewAvatar();
    audio.setSong(0);
    this.menu.show(page);
  }
  leaveMenu() {
    if (this.mode !== 'menu') return;
    this.menuView.dispose(); this.menuView = null; this.engine.camera.clearViewOffset(); this.dummy.dispose(); this.dummy = null; this.menu.hide();
    this.mode = 'game';
  }
  previewAvatar() { const d = this.dummy; d.setAvatar(profile.avatar).then(() => { if (this.dummy === d && this.mode === 'menu') this.headshot(); }); }
  menuFrame(dt, t) {
    // The 3D scene only shows behind the avatar editor; elsewhere drawing it would be wasted work.
    if (this.menu.page !== 'Avatar') { this.camNow = null; return false; }
    // Frame the character in the part of the window the editor leaves free.
    const cam = this.engine.camera, W = innerWidth, H = innerHeight, page = this.menu.body.getBoundingClientRect(), top = this.menu.root.querySelector('.top').getBoundingClientRect().bottom;
    const tall = page.width > W - 2, [l, r, b] = tall ? [0, W, page.top] : [page.right, W, H], half = Math.tan(0.3665);
    const d = Math.max(2.7 / (2 * half * ((b - top) / H)), 2.1 / (2 * half * ((r - l) / H)));
    cam.setViewOffset(W, H, W / 2 - (l + r) / 2, H / 2 - (top + b) / 2, W, H);
    const want = [0, 1.45, d, 0, 1.05];
    this.camNow ??= [...want];
    this.camNow = this.camNow.map((v, i) => v + (want[i] - v) * (1 - Math.exp(-dt * 5)));
    const [x, y, z, lx, ly] = this.camNow, a = { x: 0, y: 0, z: 0 }, sway = Math.sin(t * 0.0003) * 0.12;
    if (this.input.menuDrag) { this.spin += this.input.menuDrag; this.input.menuDrag = 0; }
    this.dummy.root.position.set(a.x, a.y, a.z);
    this.dummy.root.rotation.y = 0.12 + this.spin;
    this.dummy.animate(dt, {});
    cam.position.set(a.x + x + sway, a.y + y, a.z + z); cam.lookAt(a.x + lx, a.y + ly, a.z);
    if (cam.fov !== 42) { cam.fov = 42; cam.updateProjectionMatrix(); }
    this.focus.set(0, 0, 0);
    return true;
  }

  // ---- connecting ----
  async connect() {
    this.sock?.close(); this.sock = null;
    const looking = findServer();
    this.menu.refresh();
    await looking;
    this.refreshMenu();
  }
  /** Redraws the menu after the connection or the account changed, without closing an open window. */
  refreshMenu() {
    if (this.mode !== 'menu') return;
    if (topDialog()) this.menu.drawAccount(); else if (this.menu.page === 'Home' && this.menu.query) { this.menu.rows(); this.menu.drawAccount(); } else this.menu.refresh();
    this.previewAvatar();
  }
  socket() { if (!this.sock || this.sock.url !== server.url) { this.sock?.close(); this.sock = new SocketNet(server.url); } return this.sock; }

  arriveByLink() {
    if (!linkRoom || this.mode !== 'menu') return;
    if (server.state !== 'ok') return toast(server.error, 6);
    const name = h('input', { type: 'text', maxLength: 16, value: profile.name }), err = h('p.err', { role: 'alert' }), go = h('button.btn.go.big', { type: 'submit' }, 'Join room');
    const close = dialog({ title: `Join room ${linkRoom}`, onclose: () => history.replaceState(null, '', location.pathname) }, server.fromLink && h('p.note', {}, `This link uses the game server at ${new URL(server.url).host}.`),
      h('form.stack', { onsubmit: async (e) => {
        e.preventDefault(); go.disabled = true; err.textContent = '';
        profile.name = name.value.trim() || profile.name; saveProfile();
        try { await this.joinRoom(linkRoom); close(); } catch (x) { err.textContent = x.message; go.disabled = false; }
      } }, field('Your name', name), err, go, btn('Not now', '', () => close(), { 'data-sound': 'back' })));
  }

  who() { return { name: profile.name, avatar: wireAvatar(), cid: clientId }; }

  /** Loading screen shown while a game is fetched and built. */
  loading(title, by, img) {
    const el = h('div.loading', {}, img && h('img.bg', { src: img, alt: '' }), h('div.card2', {}, img && h('img', { src: img, alt: '' }), h('h1', {}, title), by && h('p', {}, 'By ' + by)), h('div.load-row', {}, LOGO(), h('span', {}, 'Joining…')));
    document.body.append(el);
    const t0 = performance.now();
    return () => setTimeout(() => { el.classList.add('done'); setTimeout(() => el.remove(), 350); }, Math.max(0, 700 - (performance.now() - t0)));
  }
  /** The Play button: matchmaking when a server is connected, otherwise a solo game. */
  async playGame(g, solo = server.state !== 'ok') {
    if (this.busy) return;
    this.busy = true; this.testing = null;
    const done = this.loading(g.name, g.by, g.img);
    await nextFrame();
    try {
      if (!solo) { const net = this.socket(); this.begin(net, await net.enter('play', { ...this.who(), game: g.key })); }
      else this.playSolo(g.id ? { world: { ...(await catalog.map(g.id)), name: g.name }, game: g.key } : { game: g.key });
      recent.add(g.key);
      if (g.id) countPlay(g.id);
    } catch (e) { audio.play('denied'); toast(e.message, 4); } finally { this.busy = false; done(); }
  }

  async join(code) {
    if (server.state !== 'ok') return this.menu.needServer();
    if (this.busy) return;
    this.busy = true;
    try { await this.joinRoom(code); } catch (e) { audio.play('denied'); toast(e.message, 4); } finally { this.busy = false; }
  }
  async joinRoom(code) {
    const s = session.get(), done = this.loading('Joining room ' + code), net = this.socket();
    try { this.begin(net, await net.enter('join', { ...this.who(), code, token: s.code === code ? s.token : undefined })); } finally { done(); }
  }
  async host({ game, world, settings }) {
    const net = this.socket();
    this.testing = null; this.game.playMode = world?.mode;
    this.begin(net, await net.enter('create', { ...this.who(), game, world, settings }));
    this.worldId = world?.id || null; this.worldName = settings.name;
    this.hud.invite();
  }
  /** Starts a game (or, with build, the editor) that runs entirely in this browser. */
  playSolo({ game, world, id = null, build = false }) {
    const g = gameById(game), map = g?.map || world.map, net = new LocalNet(), mode = build ? 'edit' : g?.mode || world.mode || 'adventure';
    if (build) this.game.playMode = world.mode;
    this.begin(net, net.start({ name: profile.name, avatar: profile.avatar, map, blocks: world?.blocks, mode, game: g?.id || game || 'world', settings: { name: g?.name || world.name, sky: world?.sky || getMap(map).sky, gravity: world?.gravity } }));
    this.worldId = id; this.worldName = world?.name;
  }
  // ---- trying a map from the editor ----
  testPlay() {
    const g = this.game, world = { ...g.exportWorld(this.worldName), name: this.worldName || g.settings.name }, back = { world, id: this.worldId, edited: g.edited };
    this.swap(() => this.playSolo({ world }), back);
  }
  stopTest() { const t = this.testing; this.swap(() => { this.playSolo({ world: t.world, id: t.id, build: true }); this.game.edited = t.edited; }, null); }
  swap(start, testing) {
    closeDialogs(); this.panel = false;
    const { net } = this.game;
    this.builder.reset(); this.hud.hide(); this.game.stop(); net.close();
    this.testing = testing;
    start();
  }
  /** Publish from the editor: save first, then return to the publish form. */
  publishOpen() {
    const go = () => { const w = worlds.get(this.worldId); this.exit(); this.menu.show('Create', null); this.menu.publish(w); };
    if (!this.worldId) return this.hud.saveDialog(go);
    if (this.saveWorld(this.worldName)) go();
  }

  begin(net, init) {
    closeDialogs();
    $('toasts').replaceChildren();
    if (this.game.running) { const old = this.game.net; this.builder.reset(); this.hud.hide(); this.game.stop(); if (old !== net) old.online ? old.leave() : old.close(); }
    this.leaveMenu();
    if (net.online) this.remember(init);
    this.worldId = null; this.worldName = null;
    this.builder.reset();
    this.game.ownAvatar = profile.avatar;
    this.game.start(net, init);
    this.hud.mount();
    if (this.game.canBuild) this.builder.toggle(true);
    init.chat.forEach((m) => this.hud.addChat(m));
    net.on('closed', ({ reason }) => { session.set({}); this.exit(); const c = dialog({ title: 'You left the room' }, h('p', {}, reason || 'The connection closed.'), btn('OK', 'go', () => c())); });
    net.on('lost', () => { this.lost = dialog({ title: 'Reconnecting…', dismissable: false }, h('p', {}, 'The connection dropped. Your place is kept for two minutes.'), btn('Leave game', '', () => this.exit())); this.input.setActive(false); });
    net.on('rejoined', (d) => { this.remember(d); this.lost?.(); this.lost = null; this.game.restart(d); this.builder.toggle(this.game.canBuild); this.hud.renderPlayers(); this.resume(); toast('Reconnected'); });
    this.resume();
  }
  remember(init) { session.set({ code: init.code, token: init.token }); history.replaceState(null, '', '?room=' + init.code + (server.fromLink ? '&server=' + encodeURIComponent(server.url) : '')); }

  exit() {
    if (this.mode !== 'game') return;
    if (this.testing) return this.stopTest();
    this.autosave();
    this.input.setActive(false);
    closeDialogs();
    this.panel = false; this.lost = null;
    const { net } = this.game;
    this.builder.reset(); this.hud.hide(); this.game.stop();
    net.online ? net.leave() : net.close();
    history.replaceState(null, '', location.pathname);
    this.enterMenu(this.menu.page);
  }
  askLeave() {
    const g = this.game, unsaved = g.studio && g.edited && !this.worldId && g.isHost && g.world.blocks.size;
    if (!unsaved) { session.set({}); return this.exit(); }
    this.openPanel((onclose) => {
      const c = dialog({ title: 'Leave without saving?', onclose }, h('p', {}, 'You have built things that are not saved.'), h('div.stack', {}, btn('Save map', 'go', () => { c(); this.hud.saveDialog(); }), btn('Leave without saving', 'hot', () => { session.set({}); this.exit(); }), btn('Keep playing', '', () => c(true), { 'data-sound': 'back' })));
    });
  }

  // ---- saving ----
  saveWorld(name) {
    const w = this.game.exportWorld(name), id = worlds.save(w, this.worldId);
    if (!id) { toast('This browser has no room left. Download the world as a file instead.', 5); return false; }
    this.worldId = id; this.worldName = name; this.game.edited = false;
    toast('Map saved');
    return true;
  }
  autosave() {
    const g = this.game;
    if (g?.running && g.studio && this.worldId && g.edited && g.isHost && worlds.save(g.exportWorld(this.worldName), this.worldId)) g.edited = false;
  }

  // ---- in-game panels ----
  /** Runs open(onclose) with the cursor free, and returns to the game when the user closes it. */
  openPanel(open) { this.panel = true; this.input.setActive(false); open((byUser) => { if (byUser) this.resume(); }); }
  pause(tab) { if (this.mode === 'game' && !topDialog()) this.openPanel((c) => this.hud.pauseMenu(() => c(true), tab)); }
  resume() { if (this.mode !== 'game' || topDialog()) return; this.panel = false; this.input.setActive(true); this.input.lock(); }

  key(e) {
    if (e.code === 'Escape' && topDialog()) return topDialog().close?.();
    if (!this.input.active) return;
    if (this.game.studio) return this.hud.studio.key(e);
    const n = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (!this.hud.emotes.hidden && n) { if (n <= 4) this.hud.emote(n - 1); return; }
    switch (e.code) {
      case 'Escape': return this.pause();
      case 'Enter': case 'Slash': e.preventDefault(); return this.hud.chatInput.focus();
      case 'Digit1': return this.game.swing();
      case 'Tab': return this.hud.toggleList();
      case 'KeyE': return this.game.net.emit('use');
      case 'KeyR': return this.game.net.emit('respawn');
      case 'KeyG': this.hud.emotes.hidden = !this.hud.emotes.hidden;
    }
  }

  frame(t) {
    const dt = Math.min(0.1, Math.max(0, (t - this.last) / 1000));
    this.last = t;
    if (this.mode === 'game') {
      this.game.update(dt);
      this.engine.camera.updateMatrixWorld();
      this.builder.update(this.engine.camera);
      this.hud.update();
      this.focus.copy(this.game.focus);
    } else if (!this.menuFrame(dt, t)) return;
    this.effects.update(dt);
    this.engine.render(dt, this.focus);
  }
}

const app = new App();
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.idleblox = app;   // handy when developing
app.boot().catch((e) => {
  console.error(e);
  $('boot-text').textContent = /webgl/i.test(e.message) ? 'IdleBlox needs WebGL. Turn on hardware acceleration in your browser settings, then reload.' : `IdleBlox could not start: ${e.message}`;
});
