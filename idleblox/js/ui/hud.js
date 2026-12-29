// In-game interface: round status, health, tools, chat, leaderboard, menus, touch controls.
import { h, btn, dialog, confirmBox, copy, toast, field, select } from './dom.js';
import { settingsForm, controlsHelp } from './settings.js';
import { BUILD_LABELS, SKY_LABELS, GRAVITY_LABELS, LOGO, icon, download } from './menu.js';
import { Studio } from './studio.js';
import { EMOTES, CHAT_MAX, MAX_PLAYERS } from '../../shared/constants.js';
import { FIGHT, STAT, gameById } from '../../shared/games.js';
import { money } from '../render/modeview.js';
import { inviteLink } from '../net.js';
import { isTouch } from '../input.js';
import { settings } from '../storage.js';

const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const time = (ms) => `${Math.floor(ms / 60000)}:${((ms / 1000) % 60).toFixed(1).padStart(4, '0')}`;

export class Hud {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('hud');
    this.studio = new Studio(app);
    document.body.classList.toggle('touch', isTouch);
  }

  mount() {
    const { app } = this, { game, input } = app, edit = game.mode === 'edit', fight = FIGHT[game.mode];
    this.edit = edit;
    this.showList = !edit && innerWidth > 720 && innerHeight > 480;
    this.fps = h('div.fps', { hidden: true });
    this.emotes = h('div.emotes', { hidden: true }, EMOTES.map((e, i) => h('button.hb', { type: 'button', onclick: () => this.emote(i) }, h('small', {}, i + 1), e[0].toUpperCase() + e.slice(1))));
    this.list = h('div.players', {});
    document.body.classList.toggle('editing', edit);
    if (edit) {
      this.root.replaceChildren(...this.studio.mount(), this.list, this.fps, ...(isTouch ? this.touchControls() : []));
      this.root.hidden = false;
      return this.renderPlayers();
    }
    this.log = h('div.chat-log', {});
    this.chatInput = h('input', { type: 'text', maxLength: CHAT_MAX, placeholder: isTouch ? 'Tap here to chat' : 'Press / to chat', 'aria-label': 'Chat message', autocomplete: 'off',
      onfocus: () => { input.release(); this.chat.hidden = false; this.chat.classList.add('open'); this.log.scrollTop = 1e6; }, onblur: () => this.chat.classList.remove('open'),
      onkeydown: (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.isComposing) { const v = this.chatInput.value.trim(); if (v) this.say(v); this.chatInput.value = ''; this.chatInput.blur(); }
        if (e.key === 'Escape') this.chatInput.blur();
      } });
    this.chat = h('div.chat', { hidden: isTouch && innerHeight < 480 }, this.log, this.chatInput);
    this.big = h('div.big-stat', {}); this.sub = h('div.sub-stat', {});
    this.note = h('div.announce', { hidden: true, role: 'status' });
    this.hpFill = h('i'); this.hp = h('div.hp', { hidden: true, 'aria-label': 'Health' }, this.hpFill);
    this.flash = h('div.flash');
    this.lookHint = h('div.hb.look', { hidden: true }, 'Click to play');
    this.prompt = h('button.hb.prompt', { type: 'button', hidden: true, onclick: () => game.net.emit('use') });
    this.more = h('div.more', { hidden: true });
    const sq = (label, content, onclick) => h('button.sqb', { type: 'button', 'aria-label': label, title: label, onclick }, content);
    const pick = (label, fn) => h('button', { type: 'button', onclick: () => { this.more.hidden = true; fn(); } }, label);
    this.more.append(...[pick('Leaderboard', () => this.toggleList()), pick('Emotes', () => { this.emotes.hidden = !this.emotes.hidden; }), game.net.online && pick('Invite friends', () => this.invite()), pick('Settings', () => app.pause('Settings')), pick('Leave', () => app.askLeave())].filter(Boolean));
    this.root.replaceChildren(...[this.flash,
      h('div.tl', {}, sq('Menu (Esc)', LOGO(), () => app.pause()), sq('Chat', icon('chat'), () => { this.chat.hidden = !this.chat.hidden; }), app.testing && h('button.hb.stop', { type: 'button', onclick: () => app.stopTest() }, icon('stop'), 'Stop test')),
      h('div.tr', {}, sq('More', icon('more'), () => { this.more.hidden = !this.more.hidden; }), this.more),
      h('div.topstat', {}, this.big, this.sub), this.note, this.list, this.fps, this.lookHint, this.prompt, this.emotes, this.chat,
      h('div.dock', {}, this.hp, h('div.hotbar', {},
        fight && h('button.slot', { type: 'button', 'aria-label': 'Swing sword', onclick: () => game.swing() }, h('small', {}, '1'), icon('sword'), 'Sword'),
        game.mode === 'obby' && h('button.slot.wide', { type: 'button', onclick: () => game.net.emit('skip') }, 'Skip stage', h('em', {}, '10 coins')))),
      ...(isTouch ? this.touchControls(fight) : [])].filter(Boolean));
    this.root.hidden = false;
    this.renderPlayers();
    this.addChat({ sys: true, text: "Chat '/help' for a list of chat commands." });
    const g = gameById(game.gameId);
    this.announce(g?.name || game.settings.name, g?.how || (game.stages ? 'Follow the flags to the finish.' : 'Look around and explore.'), 5);
  }
  /** Chat, with a few commands that start with a slash. */
  say(text) {
    const { net } = this.app.game, [cmd, arg] = text.toLowerCase().split(/\s+/);
    if (text[0] !== '/') return net.emit('chat', text);
    if (cmd === '/e' && EMOTES.includes(arg)) return net.emit('emote', arg);
    if (cmd === '/reset') return net.emit('respawn');
    this.addChat({ sys: true, text: `/e ${EMOTES.join(', /e ')}: emotes. /reset: go back to your spawn.` });
  }
  hide() { this.root.hidden = true; this.root.replaceChildren(); this.studio.unmount(); document.body.classList.remove('editing'); }

  announce(title, sub = '', secs = 4) {
    if (!this.note || this.edit) return;
    this.note.replaceChildren(h('strong', {}, title), h('span', {}, sub));
    this.note.hidden = false;
    clearTimeout(this.noteT);
    this.noteT = setTimeout(() => { this.note.hidden = true; }, secs * 1000);
  }
  onPhase(ph) {
    const { mode } = this.app.game;
    if (mode === 'lava') {
      if (ph.name === 'play') this.announce('Lava is coming!', 'Get to a high roof', 4);
      else if (ph.ended) this.announce(ph.winner ? 'You made it!'.replace('You', ph.winner.split(', ').length > 1 ? 'They' : ph.winner) : 'Nobody survived', ph.winner ? `Survivors: ${ph.winner}` : 'Better luck next round', 6);
    } else if (ph.name === 'wait') this.announce(ph.winner ? `${ph.winner} wins!` : 'Round over', 'Next round starts soon', 7);
    else this.announce('Fight!', gameById(this.app.game.gameId)?.how, 3);
  }
  hurt() { this.flash?.animate([{ opacity: 0.6 }, { opacity: 0 }], 350); }

  touchControls(fight) {
    const { input, game } = this.app, knob = h('i'), pad = h('div.stick', {}, knob);
    let id = null;
    const move = (t) => {
      const r = pad.getBoundingClientRect(); let x = (t.clientX - r.left - r.width / 2) / (r.width / 2), y = (t.clientY - r.top - r.height / 2) / (r.height / 2);
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      Object.assign(input.stick, l < 0.15 ? { x: 0, y: 0 } : { x, y });
      knob.style.transform = `translate(${x * 40}px,${y * 40}px)`;
    };
    pad.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; id = t.identifier; move(t); }, { passive: false });
    pad.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === id) move(t); }, { passive: false });
    const end = (e) => { for (const t of e.changedTouches) if (t.identifier === id) { id = null; input.stick.x = input.stick.y = 0; knob.style.transform = ''; } };
    pad.addEventListener('touchend', end); pad.addEventListener('touchcancel', end);
    const hold = (el, key) => { el.addEventListener('touchstart', (e) => { e.preventDefault(); input[key] = true; if (key === 'touchJump') input.jumpLatch = true; }, { passive: false }); for (const ev of ['touchend', 'touchcancel']) el.addEventListener(ev, () => { input[key] = false; }); return el; };
    const out = [pad, hold(h('button.tb', { type: 'button', 'aria-label': this.edit ? 'Up' : 'Jump' }, icon('up')), 'touchJump')];
    if (this.edit) out.push(hold(h('button.tb.down', { type: 'button', 'aria-label': 'Down' }, icon('down')), 'touchDown'));
    if (fight) { const b = h('button.tb.hit', { type: 'button', 'aria-label': 'Swing sword' }, icon('sword')); b.addEventListener('touchstart', (e) => { e.preventDefault(); game.swing(); }, { passive: false }); out.push(b); }
    return out;
  }

  emote(i) { this.app.game.net.emit('emote', EMOTES[i]); this.emotes.hidden = true; }
  toggleList() { this.showList = !this.showList; this.renderPlayers(); }

  addChat(m) {
    if (this.edit) return this.studio.log(m.sys ? m.text : `${m.name}: ${m.text}`, m.sys ? '' : 'say');
    if (!this.log) return;
    const stick = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 40;
    this.log.append(m.sys ? h('div.sys', {}, m.text) : h('div', {}, h('b', {}, m.name + ': '), m.text));
    while (this.log.children.length > 80) this.log.firstChild.remove();
    if (stick) this.log.scrollTop = 1e6;
  }

  renderPlayers() {
    const { game } = this.app;
    if (this.edit) this.studio.render();
    const stat = STAT[game.mode] || '', coins = game.mode !== 'tycoon', val = (p) => (game.mode === 'tycoon' ? money(p.stat) : p.stat);
    const ps = [...game.players.values()].sort((a, b) => b.stat - a.stat || b.coins - a.coins || a.id - b.id);
    this.list.hidden = !this.showList || this.edit;
    this.list.replaceChildren(h('h3', {}, h('span.n', {}, 'People'), stat && h('span.c', {}, stat), coins && h('span.c', {}, 'Coins')),
      h('ul', {}, ps.map((p) => h('li' + (p.id === game.me ? '.me' : ''), { title: p.best ? `Best run ${time(p.best)}` : '' }, h('span.n', {}, p.name), stat && h('span.c', {}, val(p)), coins && h('span.c', {}, p.coins)))));
  }
  renderRun() { /* drawn every frame in update() */ }
  renderBuild() { if (this.edit) this.studio.render(); }

  invite() {
    const { app } = this, code = app.game.code, link = inviteLink(code);
    app.openPanel((onclose) => {
      const field = h('input', { type: 'text', readOnly: true, value: link, onfocus: (e) => e.target.select(), 'aria-label': 'Invite link' });
      const lan = /^http:\/\/(10\.|192\.168\.|172\.|localhost|127\.)/.test(link);
      const close = dialog({ title: 'Invite friends', onclose }, h('p', {}, 'Send this link, or have them enter the code under Connect.'), h('div', { style: { font: '600 40px Fredoka', letterSpacing: '6px', textAlign: 'center' } }, code), field,
        lan && h('p.note', {}, 'This link works for people on the same Wi-Fi or network as you.'),
        h('div.stack', {}, btn('Copy link', 'go', async () => toast((await copy(link)) ? 'Link copied' : 'Select the link and copy it.')), btn('Copy code', '', async () => toast((await copy(code)) ? 'Code copied' : 'Select the code and copy it.')), btn('Back to game', '', () => close(true), { 'data-sound': 'back' })));
    });
  }

  pauseMenu(onclose, first) {
    const { app } = this, { game } = app, online = game.net.online, edit = this.edit, body = h('div.pane', {});
    let next = null, tab = first || 'People';
    const go = (fn) => () => { next = fn; close(true); };
    const people = () => h('div.list', {}, [...game.players.values()].map((p) => h('div.item', {}, h('div.grow', {}, h('h3', {}, p.name), h('p.dim', {}, [p.id === game.me ? 'You' : '', p.id === game.host && online ? 'Host' : '', p.bot ? 'Computer player' : '', edit ? '' : `${p.coins} coins`, p.best ? `best run ${time(p.best)}` : ''].filter(Boolean).join(', '))), online && game.isHost && p.id !== game.me && !p.bot && btn('Remove', 'small', () => { game.net.emit('kick', p.id); setTimeout(draw, 250); }))));
    const draw = () => {
      tabs.replaceChildren(...['People', 'Settings', 'Controls'].map((t) => h('button.tab', { type: 'button', role: 'tab', 'aria-selected': String(t === tab), onclick: () => { tab = t; draw(); } }, t)));
      body.replaceChildren(tab === 'People' ? people() : tab === 'Settings' ? settingsForm(app) : controlsHelp(game.mode));
    };
    const tabs = h('div.tabs', { role: 'tablist' }), hosting = online && game.isHost;
    const close = dialog({ title: edit ? 'Menu' : game.settings.name, wide: true, cls: 'pause', onclose: () => (next ? next() : onclose()) }, tabs, body,
      (online || hosting) && h('div.row', {}, btn('Invite friends', 'small', go(() => this.invite())), hosting && btn('Room settings', 'small', go(() => this.roomSettings()))),
      h('div.big3', {}, btn(app.testing ? 'Stop test' : 'Leave', '', go(() => app.askLeave())), !edit && btn('Reset character', '', go(() => { game.net.emit('respawn', 'restart'); app.resume(); })), btn('Resume', 'go', () => close(true))));
    draw();
  }

  saveDialog(after) {
    const { app } = this, name = h('input', { type: 'text', maxLength: 32, value: app.worldName || app.game.settings.name });
    app.openPanel((onclose) => {
      const close = dialog({ title: 'Save map', onclose }, h('form.stack', { onsubmit: (e) => { e.preventDefault(); if (app.saveWorld(name.value)) { close(true); after?.(); } } }, field('Name', name), h('p.dim', {}, `${app.game.world.blocks.size} placed blocks. You will find it under Create.`),
        h('button.btn.go', { type: 'submit' }, app.worldId ? 'Save' : 'Save as new map'), btn('Download as a file', '', () => download(app.game.exportWorld(name.value))), btn('Cancel', '', () => close(true), { 'data-sound': 'back' })));
    });
  }

  roomSettings() {
    const { app } = this, { game } = app, online = game.net.online, edit = this.edit, s = { ...game.settings };
    const send = (patch) => { Object.assign(s, patch); game.net.emit('settings', s); };
    app.openPanel((onclose) => {
      const close = dialog({ title: online ? 'Room settings' : 'Map settings', onclose }, h('div.stack', {},
        online && field('Room name', h('input', { type: 'text', maxLength: 32, value: s.name, onchange: (e) => send({ name: e.target.value }) })),
        online && field('Who can find it', select([['private', 'Private: only people with the code'], ['public', 'Public: listed for everyone']], s.isPublic ? 'public' : 'private', (v) => send({ isPublic: v === 'public' }))),
        online && edit && field('Building', select(BUILD_LABELS, s.build, (v) => send({ build: v }))),
        online && field('Player limit', select(Array.from({ length: (gameById(game.gameId)?.max || MAX_PLAYERS) - 1 }, (_, i) => [String(i + 2), `${i + 2} players`]), String(s.maxPlayers), (v) => send({ maxPlayers: +v }))),
        edit && field('Sky', select(SKY_LABELS, s.sky, (v) => send({ sky: v }))), edit && field('Gravity', select(GRAVITY_LABELS, s.gravity, (v) => send({ gravity: v }))),
        edit && btn('Clear all placed blocks', '', () => { close(); confirmBox('Clear all placed blocks?', 'The original map stays. Everything built on it is removed for everyone.', 'Clear blocks', () => game.net.emit('clear')); }),
        btn('Done', 'go', () => close(true))));
    });
  }

  /** Two lines at the top of the screen: the number that matters, and what is going on. */
  status() {
    const { game } = this.app, now = Date.now() + game.clock, ph = game.phase, me = game.players.get(game.me), w = game.wallet;
    switch (game.mode) {
      case 'tycoon': return [`Cash: ${money(w?.cash || 0)}`, w?.plot >= 0 ? `Earning ${money(game.income())} a second${w.rebirths ? `, ${2 ** w.rebirths}x` : ''}` : 'Step on a blue pad to claim a plot'];
      case 'lava': return ph.name === 'wait' ? [`Next round in ${clock(ph.until - now)}`, `Wins: ${me.stat}`] : [game.inRound ? 'Survive!' : 'Watching this round', `${clock(ph.until - now)} left`];
      case 'obby': return [`Stage ${me.stat + 1} of ${game.stageCount + 1}`, game.runStart ? time(Math.max(0, now - game.runStart)) : me.best ? `Best ${time(me.best)}` : 'Cross the start line to begin'];
      case 'swords': case 'hill': return ph.name === 'wait' ? ['Round over', `Next round in ${clock(ph.until - now)}`] : [clock(ph.until - now), game.mode === 'hill' ? `Seconds on top: ${me.stat}` : `Knockouts: ${me.stat}`];
      default: return [game.runStart ? time(Math.max(0, now - game.runStart)) : '', me.best ? `Best ${time(me.best)}` : ''];
    }
  }

  update() {
    const { game, engine } = this.app;
    this.fps.hidden = !settings.fps;
    if (settings.fps) this.fps.textContent = `${engine.frames.fps} fps`;
    if (this.edit) return this.studio.update();
    const [a, b] = this.status();
    if (this.big.textContent !== a) this.big.textContent = a;
    if (this.sub.textContent !== b) this.sub.textContent = b;
    this.lookHint.hidden = !this.app.input.needsClick;
    this.hp.hidden = !FIGHT[game.mode] && game.hp >= 100;
    this.hpFill.style.width = game.hp + '%'; this.hpFill.style.background = game.hp > 50 ? '#2fd06b' : game.hp > 25 ? '#ffc93c' : '#ff5a4f';
    const door = game.nearDoor();
    if (door) this.prompt.textContent = (isTouch ? '' : 'E  ') + (door.open ? 'Close door' : 'Open door');
    this.prompt.hidden = !door;
  }
}
