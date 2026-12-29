// The site around the game: home page with game tiles, game details, avatar, create, servers, settings.
import { h, btn, dialog, confirmBox, field, select, toast } from './dom.js';
import { settingsForm, controlsHelp } from './settings.js';
import { avatarPage } from './avatarpage.js';
import { MAP_INFO } from '../../shared/maps.js';
import { GAMES, gameById } from '../../shared/games.js';
import { MODE_LABELS } from './studio.js';
import { CODE_LEN, MAX_PLAYERS } from '../../shared/constants.js';
import { cleanWorld } from '../../shared/validate.js';
import { profile, saveProfile, settings, saveSettings, worlds, recent } from '../storage.js';
import { server, normaliseServer } from '../net.js';
import { catalog, canDelete } from '../items.js';
import { account } from '../cloud.js';
import { accountDialog, needAccount } from './account.js';
import { readGlb, blocksFromModel } from '../importer.js';

const svg = (inner) => { const d = document.createElement('span'); d.className = 'ico'; d.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`; return d; };
const ICON = {
  Home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', Avatar: '<rect x="8" y="3" width="8" height="7" rx="2"/><path d="M5 21v-4a4 4 0 014-4h6a4 4 0 014 4v4"/>', Create: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  Servers: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>', Settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  play: '<path fill="currentColor" d="M7 4.5v15l12-7.5z"/>', people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-4 2.5-6 6-6s6 2 6 6M16 5.2a3 3 0 010 5.6M18 14.5c2 .8 3 2.700 3 5.500"/>',  chat: '<path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8 9h8M8 12.500h5"/>', more: '<path stroke-width="3.400" d="M5 12h.01M12 12h.01M19 12h.01"/>', stop: '<rect fill="currentColor" x="6" y="6" width="12" height="12" rx="1.500"/>', sword: '<path d="M20 4l-1 5-9 9-3-3 9-9zM5 13l6 6M8 16l-4 4"/>',
  up: '<path d="M12 20V5M5.500 11.500L12 5l6.500 6.500"/>', down: '<path d="M12 4v15M5.500 12.500L12 19l6.500-6.500"/>', select: '<path fill="currentColor" d="M6 3l12 9-5.500 1L16 20l-2.500 1-3.300-6.800L6 18z"/>', move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>', place: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9z"/><path d="M12 9v6M9 12h6"/>',
  paint: '<path d="M14 3l7 7-8 3-2-2zM11 11c-4 0-3 5-7 7 3 3 9 2 9-5"/>', remove: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>', fill: '<rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="3 3"/><rect fill="currentColor" x="8" y="8" width="8" height="8"/>', undo: '<path d="M9 7H15a5 5 0 010 10H8M9 3.500L5 7l4 3.500"/>', redo: '<path d="M15 7H9a5 5 0 000 10h7M15 3.500L19 7l-4 3.500"/>',
  playgreen: '<path fill="#2fd06b" stroke="#2fd06b" d="M7 4.500v15l12-7.500z"/>', save: '<path d="M5 4h12l3 3v13H5zM8 4v5h7V4M8 20v-6h9v6"/>', publish: '<path d="M12 16V4M7 9l5-5 5 5M4 15v5h16v-5"/>', panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400"/>', dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><path stroke-width="3" d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.500-4.500"/>',
};
export const icon = (n) => svg(ICON[n]);
export const LOGO = () => { const d = document.createElement('span'); d.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#ffc93c" d="M16 2l12 7-12 7L4 9z"/><path fill="#ff5a4f" d="M4 9l12 7v14L4 23z"/><path fill="#19b5a5" d="M28 9l-12 7v14l12-7z"/></svg>'; return d.firstChild; };
const mapName = (id) => MAP_INFO.find((m) => m.id === id)?.name || id;
const genreOf = (m) => (m.mode === 'swords' ? 'Fighting' : 'Adventure');
export const BUILD_LABELS = [['everyone', 'Everyone can build'], ['host', 'Only the host can build'], ['off', 'Building is off']];
export const SKY_LABELS = [['day', 'Sunny day'], ['sunset', 'Sunset'], ['night', 'Night'], ['candy', 'Candy']];
export const GRAVITY_LABELS = [['normal', 'Normal gravity'], ['low', 'Low gravity'], ['heavy', 'Heavy gravity']];
const PAGES = [['Home', 'Home'], ['Avatar', 'Avatar'], ['Create', 'Create'], ['Servers', 'Connect']];

export class Menu {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('menu');
    this.thumbs = {}; this.covers = {};
    this.page = 'Home';
    this.query = '';
    this.visit = 0;
  }

  show(page = this.page, arg = this.arg) {
    this.page = page; this.arg = arg; this.visit++;
    this.root.hidden = false;
    this.root.className = page === 'Avatar' ? 'stage' : '';
    const search = h('input', { type: 'text', value: this.query, placeholder: 'Search', 'aria-label': 'Search games', autocomplete: 'off', oninput: (e) => { this.query = e.target.value; if (this.page !== 'Home') { this.show('Home'); this.root.querySelector('.search input').focus(); } else this.rows(); } });
    this.body = h('main.page', {});
    this.root.replaceChildren(
      h('header.top', {}, h('button.logo', { type: 'button', onclick: () => this.show('Home'), 'aria-label': 'IdleBlox home' }, LOGO()),
        h('nav.nav', { 'aria-label': 'Main menu' }, PAGES.map(([p, label]) => h('button', { type: 'button', 'aria-label': label, 'aria-current': p === page || (p === 'Home' && page === 'Game') ? 'page' : null, onclick: () => this.show(p, null) }, p === 'Avatar' ? h('img.head', { src: this.headshot || '', alt: '' }) : icon(p === 'Servers' ? 'people' : p), h('span', {}, label)))),
        h('label.search', {}, icon('search'), search), h('button.round', { type: 'button', 'aria-label': 'Settings', title: 'Settings', 'aria-current': page === 'Settings' ? 'page' : null, onclick: () => this.show('Settings', null) }, icon('Settings')),
        h('button.btn.small.acct', { type: 'button', title: account.uid ? 'Account' : 'Sign in', onclick: () => accountDialog(this) }, account.uid ? account.name : 'Sign in')),
      this.body);
    this['page' + page]();
  }
  hide() { this.root.hidden = true; }
  drawAccount() { const b = this.root.querySelector('.acct'); if (b) b.textContent = account.uid ? account.name : 'Sign in'; }
  refresh() { if (!this.root.hidden) this.show(); }
  put(...kids) { this.body.replaceChildren(...kids.flat().filter(Boolean)); }
  setHeadshot(url) { this.headshot = url; for (const i of this.root.querySelectorAll('img.head')) i.src = url; }

  codeForm() {
    const input = h('input.code', { type: 'text', maxLength: CODE_LEN, placeholder: 'Room code', 'aria-label': 'Room code', autocomplete: 'off', spellcheck: false });
    return h('form.codebox', { onsubmit: (e) => { e.preventDefault(); const code = input.value.trim().toUpperCase(); if (code.length !== CODE_LEN) return toast(`Room codes have ${CODE_LEN} characters.`); this.app.join(code); } }, input, h('button.btn.small', { type: 'submit' }, 'Join'));
  }

  // ---- games: one shape for built-in and community maps ----
  original(g) { return { key: g.id, name: g.name, genre: g.genre, how: g.how, by: 'IdleBlox', about: g.blurb, img: this.thumbs[g.id], cover: this.covers[g.id], live: catalog.data.live[g.id] || 0, map: g.map, max: g.max }; }
  community(m) { return { key: 'c:' + m.id, id: m.id, name: m.name, by: m.by, genre: genreOf(m), max: 12, about: m.about, img: m.thumb, uid: m.uid, live: catalog.data.live['c:' + m.id] || 0, plays: m.plays, blocks: m.blocks, at: m.at, map: m.map }; }
  games() { return [...GAMES.map((m) => this.original(m)), ...catalog.data.maps.map((m) => this.community(m))]; }

  tile(g) {
    return h('button.tile', { type: 'button', onclick: () => this.show('Game', g.key) }, h('img', { src: g.img || '', alt: '', loading: 'lazy' }), h('strong', {}, g.name),
      h('span.meta', {}, server.state === 'ok' ? [icon('people'), String(g.live)] : g.genre));
  }

  // ---- Home ----
  async pageHome() {
    this.list = h('div.rows', {});
    this.friends = h('div', {});
    this.put(this.friends, this.list);
    this.people();
    this.rows();
    const visit = this.visit;
    await catalog.load();
    if (visit === this.visit) this.rows();
  }
  /** Everyone in a public room right now. Choosing someone joins their room. */
  async people() {
    if (server.state !== 'ok') return;
    const visit = this.visit;
    let rooms = [];
    try { rooms = (await this.app.socket().ask('rooms', {})).rooms; } catch { return; }
    if (visit !== this.visit || !this.friends) return;
    const all = rooms.flatMap((r) => r.people.map((p) => ({ ...p, r }))).slice(0, 24);
    this.friends.replaceChildren(h('section', {}, h('h2', {}, `Online (${all.length})`), h('div.strip', {},
      h('button.person', { type: 'button', onclick: () => this.pickRoom() }, h('span.ring', {}, icon('plus')), h('span', {}, 'Play together')),
      all.map((p) => { const img = h('img', { alt: '' }); this.app.portraitOf(p.avatar).then((src) => { img.src = src; }); return h('button.person', { type: 'button', title: `Join ${p.name} in ${p.r.name}`, onclick: () => this.app.join(p.r.code) }, img, h('span', {}, p.name)); }))));
  }
  /** Choose a game to open a private room in. */
  pickRoom() {
    const close = dialog({ title: 'Play together', wide: true }, h('p.dim', {}, 'Pick a game. You get a private room and a link to send.'), h('div.tiles', {}, this.games().slice(0, 12).map((g) => h('button.tile', { type: 'button', onclick: () => { close(); this.hostDialog({ game: g.key, title: g.name, max: g.max }); } }, h('img', { src: g.img, alt: '' }), h('strong', {}, g.name)))), btn('Close', '', () => close(), { 'data-sound': 'back' }));
  }
  rows() {
    const all = this.games(), q = this.query.trim().toLowerCase(), row = (title, list, none) => (list.length || none) && h('section', {}, h('h2', {}, title), list.length ? h('div.tiles', {}, list.map((g) => this.tile(g))) : none);
    if (q) return this.list.replaceChildren(row(`Results for “${this.query.trim()}”`, all.filter((g) => (g.name + ' ' + g.by).toLowerCase().includes(q)), h('p.dim', {}, 'No games match that.')));
    const back = recent.list().map((k) => all.find((g) => g.key === k)).filter(Boolean).slice(0, 6), busy = all.filter((g) => g.live).sort((a, b) => b.live - a.live).slice(0, 12), made = all.filter((g) => g.id);
    this.list.replaceChildren(...[
      row('Continue', back), row('Playing now', busy), row('IdleBlox games', all.filter((g) => !g.id)),
      row('Community maps', made, h('div.empty', {}, catalog.state === 'ok' ? [h('h3', {}, 'No community maps yet'), h('p.dim', {}, 'Build one, publish it, and it appears here for everyone.'), btn('Make a map', 'go', () => this.show('Create', null))]
        : catalog.state === 'loading' ? h('p.dim', {}, 'Loading community maps…') : [h('h3', {}, 'Community maps are not available'), h('p.dim', {}, catalog.error), btn('Try again', '', () => this.show('Home', null))])),
    ].filter(Boolean));
  }

  // ---- Game details ----
  async pageGame() {
    const g = this.games().find((x) => x.key === this.arg);
    if (!g) return this.show('Home', null);
    const on = server.state === 'ok', rooms = h('div.list', {}, h('p.dim', {}, on ? 'Looking for rooms…' : 'Connect a server to see rooms.'));
    const stat = (k, v) => h('div', {}, h('span.dim', {}, k), h('strong', {}, v));
    this.put(btn('Back', 'small', () => this.show('Home', null), { 'data-sound': 'back', style: { alignSelf: 'start' } }),
      h('div.game', {}, h('img.cover', { src: g.cover || g.img || '', alt: '' }), h('div.info', {}, h('h1', {}, g.name), h('p.dim', {}, `By ${g.by}`),
        h('button.btn.play', { type: 'button', 'aria-label': 'Play', onclick: () => this.app.playGame(g) }, icon('play')),
        h('div.row', {}, btn('Private room', '', () => this.hostDialog({ game: g.key, title: g.name, max: g.max })), on && btn('Play solo', '', () => this.app.playGame(g, true))),
        h('p.dim', {}, on ? 'Play puts you in a room with other people.' : 'No server is connected, so Play starts a solo game.'))),
      h('div.stats', {}, on && stat('Playing', g.live), stat('Genre', g.genre), stat('Server size', g.max), g.id && stat('Visits', g.plays), g.id && stat('Blocks', g.blocks.toLocaleString()), g.id && stat('Published', new Date(g.at).toLocaleDateString())),
      g.about && h('section', {}, h('h2', {}, 'About'), h('p', {}, g.about), g.how && h('p.dim', {}, 'How to play: ' + g.how)), h('section', {}, h('h2', {}, 'Rooms'), rooms),
      g.id && h('div.row', {}, canDelete(g) ? btn('Delete this map', 'small', () => confirmBox(`Delete ${g.name}?`, 'It is removed for everyone. A copy saved under Create stays.', 'Delete map', async () => { try { await catalog.remove('maps', g.id); toast('Map deleted'); } catch (e) { toast(e.message); } this.show('Home', null); }))
        : btn('Report', 'small', () => needAccount('Sign in to report a map.', () => confirmBox('Report this map?', 'Use this for content that is offensive or harmful. The site staff will look at it.', 'Report', async () => { try { await catalog.report('maps', g.id); toast('Thanks. It has been reported.'); } catch (e) { toast(e.message); } })))));
    if (on) this.fillRooms(rooms, g.key);
  }
  async fillRooms(list, game) {
    try {
      const { rooms } = await this.app.socket().ask('rooms', {}), show = game ? rooms.filter((r) => r.game === game) : rooms;
      list.replaceChildren(...show.map((r) => h('div.item', {}, h('img', { src: r.game.startsWith('c:') ? catalog.thumb('maps', r.game.slice(2)) : this.thumbs[gameById(r.game) ? r.game : r.map], alt: '' }), h('div.grow', {}, h('h3', {}, r.name), h('p.dim', {}, r.host ? `Hosted by ${r.host}` : 'Open room')), h('span', {}, `${r.players} of ${r.maxPlayers}`), btn('Join', 'go small', () => this.app.join(r.code), { disabled: r.players >= r.maxPlayers }))));
      if (!show.length) list.append(h('p.dim', {}, 'No public rooms right now. Press Play to start one.'));
    } catch (e) { list.replaceChildren(h('p.err', {}, e.message)); }
  }

  /** opts = {game, title} or {world} */
  hostDialog(opts) {
    if (server.state !== 'ok') return this.needServer();
    const s = { name: `${profile.name}'s ${opts.title || opts.world.name}`.slice(0, 32), isPublic: false, build: 'everyone', maxPlayers: Math.min(8, opts.max || 8), sky: opts.world?.sky, gravity: opts.world?.gravity };
    const name = h('input', { type: 'text', maxLength: 32, value: s.name }), err = h('p.err', { role: 'alert' }), go = h('button.btn.go.big', { type: 'submit' }, 'Create room');
    const close = dialog({ title: opts.world ? 'Build together' : 'Create a room' }, h('form.stack', { onsubmit: async (e) => {
      e.preventDefault(); go.disabled = true; err.textContent = '';
      try { await this.app.host({ ...opts, settings: { ...s, name: name.value } }); close(); } catch (x) { err.textContent = x.message; go.disabled = false; }
    } },
      field('Room name', name),
      field('Who can find it', select([['private', 'Private: only people with the code'], ['public', 'Public: listed for everyone']], 'private', (v) => { s.isPublic = v === 'public'; })),
      opts.world && field('Building', select(BUILD_LABELS, s.build, (v) => { s.build = v; })),
      field('Player limit', select(Array.from({ length: (opts.max || MAX_PLAYERS) - 1 }, (_, i) => [String(i + 2), `${i + 2} players`]), String(s.maxPlayers), (v) => { s.maxPlayers = +v; })),
      err, go, btn('Cancel', '', () => close(), { 'data-sound': 'back' })));
  }
  needServer() {
    if (server.state === 'checking') return toast('Still connecting to the game server. Try again in a moment.', 4);
    const close = dialog({ title: 'This needs a server' }, h('p', {}, server.error), h('p.dim', {}, 'Solo play and building work without one. To play or share with others, connect this page to a running IdleBlox server.'),
      h('div.stack', {}, btn('Enter a server address', 'go', () => { close(); this.show('Servers', null); }), btn('Close', '', () => close(), { 'data-sound': 'back' })));
  }

  // ---- Servers ----
  pageServers() {
    const list = h('div.list', {}), addr = h('input', { type: 'text', value: settings.server, placeholder: 'https://your-server.example.com', autocomplete: 'off', spellcheck: false, 'aria-label': 'Server address' });
    const label = { checking: 'Connecting to the game server…', ok: `Connected to ${server.url.replace(/^https?:\/\//, '')}`, none: server.error }[server.state];
    this.put(h('header', {}, h('h1', {}, 'Connect'), btn('Refresh', '', () => this.show())), h('div.opt.join-code', {}, h('h3', {}, 'Have a room code?'), this.codeForm()), h('p.status.' + server.state, {}, label), list,
      h('details', { open: server.state === 'none' }, h('summary', {}, 'Server address'), h('form.row', { style: { marginTop: '10px' }, onsubmit: (e) => {
        e.preventDefault();
        const v = normaliseServer(addr.value);
        if (v === null) return toast('That does not look like a web address.');
        settings.server = v; saveSettings(); this.app.connect();
      } }, h('div.grow', {}, addr), h('button.btn', { type: 'submit' }, 'Connect')), h('p.dim', { style: { marginTop: '8px' } }, 'Leave it empty to use this page’s own server.')));
    if (server.state === 'ok') this.fillRooms(list);
    else if (server.state === 'none') list.append(h('div.empty', {}, h('h3', {}, 'No multiplayer server'), h('p.dim', {}, 'You can still play and build solo.'), btn('See the games', 'go', () => this.show('Home', null))));
  }

  // ---- Create ----
  pageCreate() {
    this.app.templates();
    const all = worlds.list(), pick = (accept, fn) => { const i = h('input', { type: 'file', accept, onchange: () => i.files[0] && fn(i.files[0]) }); i.click(); };
    this.put(h('header', {}, h('h1', {}, 'Create'), btn('New map', 'go', () => this.newWorld())),
      h('div.cards', {},
        h('div.card', {}, h('h3', {}, 'Upload a map file'), h('p.dim', {}, 'Open a map someone exported from IdleBlox (.json).'), btn('Choose file', 'small', () => pick('.json,application/json', (f) => this.importFile(f)))),
        h('div.card', {}, h('h3', {}, 'Upload a 3D model'), h('p.dim', {}, 'Turn a .glb from Blender or another 3D tool into a map made of blocks.'), btn('Choose model', 'small', () => pick('.glb', (f) => this.importModel(f))))),
      h('h2', {}, 'Your maps'),
      all.length ? h('div.list', {}, all.map((w) => h('div.item', {}, h('img', { src: this.thumbs['t:' + w.map], alt: '' }), h('div.grow', {}, h('h3', {}, w.name), h('p.dim', {}, `${(w.blocks.length / 5).toLocaleString()} blocks on ${mapName(w.map)}, saved ${new Date(w.savedAt).toLocaleDateString()}`)),
        h('div.row', {}, btn('Edit', 'go small', () => this.app.playSolo({ world: w, id: w.id, build: true })), btn('Publish', 'small', () => this.publish(w)), btn('Build together', 'small', () => this.hostDialog({ world: w })), btn('Export', 'small', () => download(w)),
          btn('Delete', 'small', () => confirmBox(`Delete ${w.name}?`, 'This removes it from this browser. It cannot be undone.', 'Delete map', () => { worlds.remove(w.id); this.show(); }))))))
        : h('div.empty', {}, h('h3', {}, 'You have not made a map yet'), h('p.dim', {}, 'Start from any map and add blocks, coins, lava, checkpoints and a finish line.')),
      h('p.dim', {}, 'Your maps stay in this browser until you publish them. Export a file to keep a backup.'));
  }
  publish(w) {
    if (!w.blocks.length) return toast('Place some blocks before publishing.');
    if (!account.uid) return needAccount('Sign in to publish your map. Other players will see your account name on it.', () => this.publish(w));
    const shot = this.app.worldPicture(w), name = h('input', { type: 'text', maxLength: 32, value: w.name }), about = h('input', { type: 'text', maxLength: 200, placeholder: 'What do players do here?' }), err = h('p.err', { role: 'alert' }), go = h('button.btn.go', { type: 'submit' }, 'Publish');
    const close = dialog({ title: 'Publish map' }, h('img.shot', { src: 'data:image/png;base64,' + shot, alt: 'Preview of your map' }), h('form.stack', { onsubmit: async (e) => {
      e.preventDefault(); go.disabled = true; err.textContent = '';
      try { const id = await catalog.publishMap({ name: name.value, about: about.value, thumb: shot, world: w }); await catalog.load(); close(); toast('Your map is live'); this.show('Game', 'c:' + id); } catch (x) { err.textContent = x.message; go.disabled = false; }
    } }, field('Name', name), field('Description', about), h('p.note', {}, `Everyone can see and play the map, with your name, ${account.name}, on it.`), err, go, btn('Cancel', '', () => close(), { 'data-sound': 'back' })));
  }
  newWorld() {
    const s = { map: 'flat', sky: 'day', gravity: 'normal', mode: 'adventure' }, name = h('input', { type: 'text', maxLength: 32, value: 'My map' });
    const close = dialog({ title: 'New map' }, h('form.stack', { onsubmit: (e) => { e.preventDefault(); if (this.keep({ ...s, name: name.value, blocks: [] }, true)) close(); } }, field('Name', name), field('Game type', select(MODE_LABELS, s.mode, (v) => { s.mode = v; })), field('Start from', select([...MAP_INFO].reverse().map((m) => [m.id, m.name]), s.map, (v) => { s.map = v; })), field('Sky', select(SKY_LABELS, s.sky, (v) => { s.sky = v; })), field('Gravity', select(GRAVITY_LABELS, s.gravity, (v) => { s.gravity = v; })),
      h('button.btn.go.big', { type: 'submit' }, 'Start building'), btn('Cancel', '', () => close(), { 'data-sound': 'back' })));
  }
  keep(raw, open) {
    const world = cleanWorld(raw), id = world && worlds.save(world);
    if (!id) { toast(world ? 'This browser has no room left for that map.' : 'That map is not valid.', 5); return false; }
    if (open) this.app.playSolo({ world, id, build: true }); else this.show('Create', null);
    return true;
  }
  async importFile(f) {
    let w = null;
    try { if (f.size < 2e6) w = cleanWorld(JSON.parse(await f.text())); } catch { /* reported below */ }
    if (!w) return toast('That file is not an IdleBlox map.', 4);
    if (this.keep(w)) toast(`Added ${w.name}`);
  }
  async importModel(f) {
    let model;
    try { model = await readGlb(f); } catch (e) { return toast(e instanceof SyntaxError ? 'That GLB file is damaged.' : e.message, 5); }
    let size = 32, world;
    const name = h('input', { type: 'text', maxLength: 32, value: f.name.replace(/\.glb$/i, '').slice(0, 32) }), info = h('p.dim', {}), img = h('img.shot', { alt: 'Preview of the map' }), out = h('span', { style: { float: 'right' } }), go = h('button.btn.go', { type: 'submit' }, 'Create map');
    const draw = () => {
      out.textContent = `${size} blocks`;
      try { world = { map: 'flat', blocks: blocksFromModel(model, size) }; info.textContent = `${(world.blocks.length / 5).toLocaleString()} blocks`; img.src = 'data:image/png;base64,' + this.app.worldPicture(world); go.disabled = false; } catch (e) { world = null; info.textContent = e.message; go.disabled = true; }
    };
    const close = dialog({ title: 'Map from a 3D model' }, img, h('form.stack', { onsubmit: (e) => { e.preventDefault(); if (world && this.keep({ ...world, name: name.value }, true)) close(); } }, field('Name', name), h('label.f', {}, h('span', {}, 'Longest side', out), h('input', { type: 'range', min: 8, max: 56, value: size, onchange: draw, oninput: (e) => { size = +e.target.value; out.textContent = `${size} blocks`; } })), info, go, btn('Cancel', '', () => close(), { 'data-sound': 'back' })));
    draw();
  }

  pageAvatar() { avatarPage(this); }

  pageSettings() {
    const name = h('input', { type: 'text', maxLength: 16, value: profile.name, autocomplete: 'off', spellcheck: false, onchange: (e) => { profile.name = e.target.value.trim() || profile.name; saveProfile(); this.show(); } });
    this.put(h('h1', {}, 'Settings'), account.uid ? h('p', {}, `Signed in as ${account.name}. `, btn('Account', 'small', () => accountDialog(this))) : field('Your name', name), settingsForm(this.app), h('h2', {}, 'Controls'), controlsHelp());
  }
}

export function download(w) {
  const { v, name, map, sky, gravity, mode, blocks } = w, url = URL.createObjectURL(new Blob([JSON.stringify({ v, name, map, sky, gravity, mode, blocks })], { type: 'application/json' }));
  h('a', { href: url, download: (name.replace(/[^\w -]/g, '').trim() || 'map') + '.idleblox.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
