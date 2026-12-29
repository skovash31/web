// The map editor: toolbar, Explorer, Properties and Output around the 3D view.
import { h, btn, confirmBox, toast, field, select } from './dom.js';
import { BUILD_LABELS, SKY_LABELS, GRAVITY_LABELS, LOGO, icon } from './menu.js';
import { TOOLS } from '../builder.js';
import { BLOCKS, PALETTE } from '../../shared/blocks.js';
import { MAX_BLOCKS, MAX_CELLS_PER_EDIT } from '../../shared/constants.js';
import { MAP_INFO } from '../../shared/maps.js';
import { isTouch } from '../input.js';

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
export const MODE_LABELS = [['adventure', 'Adventure: explore or reach the finish'], ['swords', 'Sword fight: most knockouts wins']];

export class Studio {
  constructor(app) { this.app = app; this.tab = 'Home'; }

  mount() {
    const { app } = this, { builder: b } = app;
    this.node = null; this.open = { workspace: true, blocks: true }; this.filter = ''; this.dirty = true;
    this.ribbon = h('div.ribbon', { role: 'toolbar', 'aria-label': 'Editor tools' });
    this.explorer = h('div.tree', {}); this.props = h('div.props', {}); this.output = h('div.output', {});
    this.status = h('span', {}); this.cross = h('div');
    this.side = h('div.side', { hidden: innerWidth < 900 }, h('section', {}, h('h4', {}, 'Explorer'), h('input.filter', { type: 'text', placeholder: 'Filter blocks', 'aria-label': 'Filter blocks', oninput: (e) => { this.filter = e.target.value.trim().toLowerCase(); this.drawExplorer(); } }), this.explorer), h('section', {}, h('h4', {}, 'Properties'), this.props));
    this.bottom = h('div.bottom', { hidden: innerWidth < 900 }, h('h4', {}, 'Output', this.status), this.output, h('input.cmd', { type: 'text', placeholder: 'Run a command (try help)', 'aria-label': 'Run a command', autocomplete: 'off', spellcheck: false, onkeydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) { this.log('> ' + e.target.value.trim(), 'say'); this.run(e.target.value.trim()); e.target.value = ''; } if (e.key === 'Escape') e.target.blur(); } }));
    b.onChange = () => { this.dirty = true; };
    b.onSelect = () => { this.node = null; this.dirty = true; };
    this.log(`Opened ${app.game.settings.name}.`);
    this.log(isTouch ? 'Tap to use a tool. Drag to look around.' : 'Hold right mouse to look. WASD to fly, E and Q for up and down, Shift for speed.');
    this.on = true;
    return [this.ribbon, this.side, this.bottom];
  }
  unmount() { this.on = false; }
  render() { this.dirty = true; }

  log(text, kind = '') {
    if (!this.output) return;
    this.output.append(h('div' + (kind ? '.' + kind : ''), {}, h('time', {}, new Date().toLocaleTimeString()), text));
    while (this.output.children.length > 120) this.output.firstChild.remove();
    this.output.scrollTop = 1e6;
  }

  update() {
    if (!this.dirty || !this.on) return;
    // A value being typed must not be replaced under the cursor.
    if (this.props.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName)) return;
    this.dirty = false;
    this.drawRibbon(); this.drawExplorer(); this.drawProps();
    this.status.textContent = `${this.app.game.world.blocks.size.toLocaleString()} of ${MAX_BLOCKS.toLocaleString()} blocks`;
  }

  drawRibbon() {
    const { app } = this, { builder: b, game } = app, solo = !game.net.online;
    const rb = (ic, label, on, onclick, o = {}) => h('button.rb' + (on ? '.on' : ''), { type: 'button', title: o.title || label, 'aria-pressed': o.tool ? String(on) : null, disabled: o.off, onclick }, ic, h('span', {}, label));
    const group = (name, ...kids) => h('div.rg', {}, h('div', {}, kids), h('small', {}, name));
    const swatch = h('i.swatch', { style: { background: hex(PALETTE[b.color]) } });
    const tabs = h('div.rtabs', { role: 'tablist' }, ['Home', 'Model', 'View'].map((t) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === this.tab), onclick: () => { this.tab = t; this.dirty = true; } }, t)), h('span', {}, app.worldName || game.settings.name));
    const logo = h('button.rb.logo-b', { type: 'button', 'aria-label': 'Menu', title: 'Menu (Esc)', onclick: () => app.pause() }, LOGO());
    const none = !b.sel.length, by = (label, ic, d) => rb(icon(ic), label, false, () => b.moveSel(d), { off: none });
    const groups = this.tab === 'Model' ? [
      group('Selection', rb(icon('plus'), 'Duplicate', false, () => b.duplicate(), { off: none }), rb(icon('remove'), 'Delete', false, () => b.deleteSel(), { off: none }), rb(icon('select'), 'Select all', false, () => this.run('select all'))),
      group('Nudge', by('Up', 'up', [0, 1, 0]), by('Down', 'down', [0, -1, 0]), by('Left', 'undo', [-1, 0, 0]), by('Right', 'redo', [1, 0, 0]), by('Forward', 'up', [0, 0, -1]), by('Back', 'down', [0, 0, 1])),
    ] : this.tab === 'View' ? [
      group('Show', rb(icon('panel'), 'Explorer', !this.side.hidden, () => { this.side.hidden = !this.side.hidden; this.dirty = true; }), rb(icon('chat'), 'Output', !this.bottom.hidden, () => { this.bottom.hidden = !this.bottom.hidden; this.dirty = true; })),
      group('Camera', rb(icon('Home'), 'Go to start', false, () => game.net.emit('respawn'))),
    ] : [
      group('Tools', ...TOOLS.map((t, i) => rb(icon(t.id), t.name, b.tool === t.id, () => b.set({ tool: t.id }), { title: `${t.hint} (${i + 1})`, tool: true }))),
      group('Insert', rb(h('i.part', { style: { background: hex(PALETTE[b.color]) } }), BLOCKS[b.type].name, false, (e) => this.menuAt(e.currentTarget, this.blockMenu()), { title: 'Choose a block' }), rb(swatch, 'Colour', false, (e) => this.menuAt(e.currentTarget, this.colorMenu(b.color, (i) => b.set({ color: i }))))),
      group('Edit', rb(icon('undo'), 'Undo', false, () => b.undo(), { off: !b.undoStack.length }), rb(icon('redo'), 'Redo', false, () => b.redo(), { off: !b.redoStack.length })),
      group('Test', rb(icon('playgreen'), 'Play', false, () => app.testPlay(), { off: !solo, title: solo ? 'Try your map as a player' : 'Testing works when you edit alone' })),
      group('File', rb(icon('save'), 'Save', false, () => (app.worldId ? app.saveWorld(app.worldName) && this.log('Saved.') : app.hud.saveDialog())), rb(icon('publish'), 'Publish', false, () => app.publishOpen())),
      !solo && group('Team', rb(icon('people'), 'Invite', false, () => app.hud.invite())),
    ];
    this.ribbon.replaceChildren(tabs, h('div.rrow', {}, logo, groups));
  }

  /** The command bar. */
  run(text) {
    const { builder: b, game } = this.app, [cmd, ...a] = text.toLowerCase().split(/\s+/), type = (n) => BLOCKS.findIndex((d) => d.name.toLowerCase() === n), set = (patch) => game.net.emit('settings', { ...game.settings, ...patch });
    const all = [...game.world.blocks.values()];
    if (cmd === 'help') return this.log('select all | select <block> | fill x y z x y z <block> | sky day, sunset, night, candy | gravity normal, low, heavy | count | undo | redo');
    if (cmd === 'count') return this.log(`${all.length} blocks`);
    if (cmd === 'undo') return b.undo();
    if (cmd === 'redo') return b.redo();
    if (cmd === 'sky' && SKY_LABELS.some(([v]) => v === a[0])) return set({ sky: a[0] });
    if (cmd === 'gravity' && GRAVITY_LABELS.some(([v]) => v === a[0])) return set({ gravity: a[0] });
    if (cmd === 'select') {
      const t = type(a.join(' ')), found = all.filter((x) => a[0] === 'all' || x.t === t);
      b.select(found.map((x) => [x.x, x.y, x.z]), a[0] === 'all' ? null : t);
      return this.log(`Selected ${found.length} blocks`);
    }
    if (cmd === 'fill') {
      const n = a.slice(0, 6).map(Number), t = a[6] ? type(a.slice(6).join(' ')) : b.type;
      if (n.length === 6 && n.every(Number.isInteger) && t >= 0) {
        const lo = [0, 1, 2].map((i) => Math.min(n[i], n[i + 3])), hi = [0, 1, 2].map((i) => Math.max(n[i], n[i + 3])), size = lo.reduce((v, l, i) => v * (hi[i] - l + 1), 1), cells = [];
        if (size > MAX_CELLS_PER_EDIT) return this.log(`A fill can place ${MAX_CELLS_PER_EDIT} blocks at once.`, 'warn');
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) if (!game.world.getBlock(x, y, z)) cells.push([x, y, z, t, BLOCKS[t].color ?? b.color]);
        b.send(cells);
        return this.log(`Placed ${cells.length} blocks`);
      }
    }
    this.log('That command was not understood. Type help for the list.', 'warn');
  }

  menuAt(anchor, content) {
    this.pop?.remove();
    const r = anchor.getBoundingClientRect(), el = (this.pop = h('div.popmenu', { style: { top: r.bottom + 4 + 'px', left: Math.max(6, Math.min(r.left, innerWidth - 330)) + 'px' } }, content));
    this.app.hud.root.append(el);
    const off = (e) => { if (!el.contains(e.target) || e.target.closest('button')) { el.remove(); removeEventListener('pointerup', off, true); } };
    setTimeout(() => addEventListener('pointerup', off, true));
  }
  blockMenu() { const b = this.app.builder; return h('div.blocks', {}, BLOCKS.map((d, i) => h('button', { type: 'button', title: d.tip, 'aria-pressed': String(b.type === i), onclick: () => b.setType(i) }, h('span.bi', { style: { background: hex(PALETTE[d.color ?? b.color]), height: d.name === 'Slab' ? '15px' : '30px', width: d.name === 'Pillar' ? '13px' : '30px', opacity: d.name === 'Glass' ? 0.5 : 1 } }), d.name))); }
  colorMenu(cur, pick) { return h('div.sw', {}, PALETTE.map((c, i) => h('button', { type: 'button', style: { background: hex(c) }, 'aria-label': `Colour ${i + 1}`, 'aria-pressed': String(cur === i), onclick: () => pick(i) }))); }

  drawExplorer() {
    const { game, builder: b } = this.app, groups = new Map();
    for (const x of game.world.blocks.values()) { if (!groups.has(x.t)) groups.set(x.t, []); groups.get(x.t).push([x.x, x.y, x.z]); }
    const row = (depth, ic, label, on, onclick, key) => h('button.node' + (on ? '.on' : ''), { type: 'button', style: { paddingLeft: 8 + depth * 15 + 'px' }, onclick: () => { if (key) this.open[key] = !this.open[key]; onclick?.(); this.dirty = true; } }, h('b', {}, key ? (this.open[key] ? '▾' : '▸') : ''), ic, h('span', {}, label));
    const dot = (c) => h('i.dot', { style: { background: c } }), at = (n) => () => { this.node = n; b.select([]); this.node = n; };
    this.explorer.replaceChildren(...[
      row(0, icon('Create'), 'Workspace', false, null, 'workspace'),
      ...(this.open.workspace ? [row(1, dot('#7ed957'), MAP_INFO.find((m) => m.id === game.mapId).name, this.node === 'map', at('map')),
        row(1, dot('#3d9bff'), `Blocks (${game.world.blocks.size})`, false, null, 'blocks'),
        ...(this.open.blocks ? [...groups].filter(([t]) => BLOCKS[t].name.toLowerCase().includes(this.filter)).sort((x, y) => x[0] - y[0]).map(([t, cells]) => row(2, dot(hex(PALETTE[BLOCKS[t].color ?? 2])), `${BLOCKS[t].name} (${cells.length})`, b.selType === t, () => b.select(cells, t))) : [])] : []),
      row(0, icon('people'), `Players (${game.players.size})`, this.node === 'players', at('players')),
      row(0, icon('sun'), 'Lighting', this.node === 'lighting', at('lighting')),
      row(0, icon('Settings'), 'Game settings', this.node === 'game', at('game')),
    ]);
  }

  drawProps() {
    const { app } = this, { game, builder: b } = app, s = game.settings, send = (patch) => game.net.emit('settings', { ...game.settings, ...patch });
    const line = (k, ...v) => h('div.pl', {}, h('span', {}, k), h('div', {}, v)), P = this.props;
    if (b.sel.length) {
      const first = game.world.getBlock(...b.sel[0]);
      if (!first) return b.select([]);
      const num = (i) => h('input', { type: 'number', step: 1, value: b.sel[0][i], 'aria-label': 'XYZ'[i], onchange: (e) => { const d = [0, 0, 0]; d[i] = Math.round(+e.target.value) - b.sel[0][i]; e.target.blur(); if (d[i]) b.moveSel(d); } });
      return P.replaceChildren(line('Selected', b.sel.length === 1 ? first && BLOCKS[first.t].name : `${b.sel.length} blocks`),
        line('Block', select(BLOCKS.map((d, i) => [String(i), d.name]), String(first.t), (v) => b.changeSel({ t: +v }))),
        line('Position', h('div.xyz', {}, num(0), num(1), num(2))), line('Colour', this.colorMenu(first.c, (c) => b.changeSel({ c }))), line('What it does', h('span.dim', {}, BLOCKS[first.t].tip)),
        h('div.row', {}, btn('Duplicate', 'small', () => b.duplicate()), btn('Delete', 'small', () => b.deleteSel())));
    }
    if (this.node === 'lighting') return P.replaceChildren(line('Sky', select(SKY_LABELS, s.sky, (v) => send({ sky: v }))));
    if (this.node === 'game') return P.replaceChildren(line('Name', h('input', { type: 'text', maxLength: 32, value: app.worldName || s.name, onchange: (e) => { app.worldName = e.target.value; game.edited = true; e.target.blur(); } })), line('Game type', select(MODE_LABELS, game.playMode, (v) => { game.playMode = v; game.edited = true; })), line('Gravity', select(GRAVITY_LABELS, s.gravity, (v) => send({ gravity: v }))),
      game.net.online && game.isHost ? line('Building', select(BUILD_LABELS, s.build, (v) => send({ build: v }))) : '', btn('Clear all blocks', 'small', () => confirmBox('Clear all placed blocks?', 'The base map stays. Everything built on it is removed.', 'Clear blocks', () => game.net.emit('clear'))));
    if (this.node === 'players') return P.replaceChildren(...[...game.players.values()].map((p) => line(p.name, p.id === game.me ? 'You' : p.id === game.host ? 'Host' : 'Builder')));
    if (this.node === 'map') return P.replaceChildren(line('Base map', MAP_INFO.find((m) => m.id === game.mapId).name), h('p.dim', {}, 'The base map cannot be changed. Build on top of it, or start from Baseplate.'));
    P.replaceChildren(h('p.dim', {}, 'Select a block, or something in the Explorer.'));
  }

  key(e) {
    const { app } = this, { builder: b } = app, n = /^Digit([1-9])$/.exec(e.code)?.[1], mod = e.ctrlKey || e.metaKey;
    if (mod && ['KeyZ', 'KeyY', 'KeyD', 'KeyS'].includes(e.code)) { e.preventDefault(); return e.code === 'KeyZ' ? (e.shiftKey ? b.redo() : b.undo()) : e.code === 'KeyY' ? b.redo() : e.code === 'KeyD' ? b.duplicate() : app.worldId ? app.saveWorld(app.worldName) : app.hud.saveDialog(); }
    if (n && TOOLS[n - 1]) return b.set({ tool: TOOLS[n - 1].id });
    if (e.code === 'Delete' || e.code === 'Backspace') return b.deleteSel();
    if (e.code === 'Escape') return b.sel.length || b.corner ? b.select([]) : app.pause();
  }
}
