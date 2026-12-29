// A running session: predicts the local player, interpolates everyone else,
// and applies what the room says.
import * as THREE from 'three';
import { TICK, GRAVITIES, BTN } from '../shared/constants.js';
import { World } from '../shared/world.js';
import { BLOCKS, PALETTE, cellKey } from '../shared/blocks.js';
import { FIGHT } from '../shared/games.js';
import { income } from '../shared/tycoon.js';
import { SWORD, AVATAR } from '../shared/constants.js';
import { getMap } from '../shared/maps.js';
import { newState, step, unpackState, EV } from '../shared/physics.js';
import { WorldView } from './render/worldview.js';
import { ModeView } from './render/modeview.js';
import { Avatar } from './render/avatar.js';
import { settings } from './storage.js';
import * as audio from './audio.js';

const DELAY = 115;             // ms that other players are shown in the past
const SONG = { city: 0, flat: 0, tycoon: 0, obby: 1, lava: 1, frost: 2, arena: 2 };
const angle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export class Game {
  constructor(engine, effects, input) {
    Object.assign(this, { engine, effects, input, running: false, players: new Map() });
    this.focus = new THREE.Vector3();
    this.ui = {};              // callbacks filled in by main.js
  }

  start(net, init) {
    this.net = net;
    this.code = init.code; this.mapId = init.map;
    this.me = init.you; this.host = init.host;
    this.settings = init.settings;
    this.mode = init.mode; this.gameId = init.game; this.phase = init.phase; this.plots = init.plots; this.wallet = null;
    this.dead = false; this.hp = 100; this.swungAt = 0; this.studio = init.mode === 'edit'; this.playMode ??= 'adventure';
    this.world = new World(getMap(init.map));
    this.world.load(init.blocks);
    init.doors.forEach((o, i) => { if (this.world.doors[i]) this.world.doors[i].open = Boolean(o); });
    this.view = new WorldView(this.engine.scene, this.world);
    this.extra = new ModeView(this);
    this.stageCount = this.world.map.parts.filter((p) => p.kind === 'checkpoint').length;
    this.stages = [...this.world.blocks.values()].some((b) => b.kind === 'finish' || b.kind === 'checkpoint');
    init.down.forEach((id) => this.view.down.add(id));
    this.state = unpackState(init.state);
    this.prev = { ...this.state };
    this.seq = 0; this.pending = []; this.outbox = []; this.acc = 0; this.offset = null;
    this.err = new THREE.Vector3(); this.smoothY = this.state.y;
    this.yaw = this.state.face + Math.PI; this.pitch = 0.32; this.dist = this.wantDist ??= 7;
    this.ballBuf = [];
    this.runStart = init.runStart; this.clock = init.t - Date.now();
    this.edited = false;
    for (const p of init.players) this.addPlayer(p);
    this.engine.setSky(this.settings.sky);
    audio.setSong(SONG[init.map]);
    this.bind(net);
    this.running = true;
    this.input.studio = this.studio; this.input.fly = this.studio;
  }

  /** After a dropped connection: rebuild from the fresh room state, keep the camera. */
  restart(init) {
    const { yaw, pitch } = this, net = this.net;
    this.teardown();
    this.start(net, init);
    Object.assign(this, { yaw, pitch });
  }
  teardown() {
    this.running = false;
    for (const p of this.players.values()) p.avatar.dispose();
    this.players.clear();
    this.view?.dispose(); this.extra?.dispose(); this.extra = null;
    this.view = null;
  }
  stop() { this.teardown(); this.net = null; }

  get canBuild() { return this.mode === 'edit' && (this.settings.build === 'everyone' || (this.settings.build === 'host' && this.host === this.me)); }
  /** False while the player waits out a lava round in the lobby. */
  get inRound() { return this.phase?.name === 'play' && this.state.y < 50; }
  income() { return this.wallet ? income(this.wallet) : 0; }
  get isHost() { return this.host === this.me; }
  get env() { return { gravity: GRAVITIES[this.settings.gravity], canFly: this.canBuild }; }

  addPlayer(info) {
    this.players.get(info.id)?.avatar.dispose();
    const self = info.id === this.me, avatar = new Avatar(self ? this.ownAvatar : info.avatar, info.name, FIGHT[this.mode]);
    this.engine.scene.add(avatar.root);
    avatar.root.visible = self;
    this.players.set(info.id, { ...info, desc: info.avatar, avatar, buf: [] });
  }

  volumeAt(p) { return Math.max(0, 1 - Math.hypot(p.x - this.state.x, p.y - this.state.y, p.z - this.state.z) / 32); }

  bind(net) {
    const { ui } = this;
    net.on('snap', (d) => this.onSnap(d));
    net.on('join', (p) => { this.addPlayer(p); audio.play('join'); ui.players(); });
    net.on('leave', ({ id }) => { this.players.get(id)?.avatar.dispose(); this.players.delete(id); audio.play('leave'); ui.players(); });
    net.on('host', ({ id }) => { this.host = id; ui.players(); ui.settings(); if (id === this.me && this.players.size > 1) ui.toast('You are now the host.'); });
    net.on('player', (p) => { const q = this.players.get(p.id); if (q) { Object.assign(q, { name: p.name, desc: p.avatar }); q.avatar.setAvatar(p.id === this.me ? this.ownAvatar : p.avatar); } ui.players(); });
    net.on('settings', (s) => { this.settings = s; this.engine.setSky(s.sky); ui.settings(); });
    net.on('chat', (m) => { if (!m.sys) { this.players.get(m.id)?.avatar.say(m.text); if (m.id !== this.me) audio.play('chat'); } ui.chat(m); });
    net.on('score', ({ id, coins, best, stat }) => { const p = this.players.get(id); if (p) Object.assign(p, { coins, best, stat }); ui.players(); });
    net.on('edit', ({ by, cells }) => this.onEdit(by, cells));
    net.on('clear', () => { this.world.blocks.clear(); this.view.clearBlocks(); this.edited = true; });
    net.on('denied', ({ reason }) => { audio.play('denied'); ui.toast(reason); });
    net.on('door', ({ id, open }) => { const d = this.world.doors[id]; if (d) { d.open = open; audio.play('door', this.volumeAt({ x: d.x0, y: d.y0, z: d.z0 })); } });
    net.on('coin', ({ id, by }) => {
      if (by === undefined) { this.view.down.delete(id); return; }
      this.view.down.add(id);
      const c = this.view.coinPos(id);
      if (!c) return;
      this.effects.burst(c.x, c.y, c.z, [0xffc93c, 0xfff2b0], { n: 9, speed: 2.5, up: 3 });
      audio.play('coin', by === this.me ? 1 : this.volumeAt(c) * 0.5);
    });
    net.on('died', (d) => {
      const p = this.players.get(d.id), a = p?.desc, at = p?.id === this.me ? this.state : d;
      // The character falls apart into its own colours.
      this.effects.burst(at.x, at.y + 1, at.z, a ? [AVATAR.cloth[a.shirt], AVATAR.skin[a.skin], AVATAR.cloth[a.pants]] : [0xff5a4f], { n: 11, speed: 4.5, up: 7, size: 0.42, life: 1.7, spread: 0.7, gravity: 20 });
      audio.play('die', d.id === this.me ? 1 : this.volumeAt(d));
      if (p) p.avatar.root.visible = false;
      if (d.id === this.me) { this.dead = true; this.pending = []; this.outbox = []; if (d.by) ui.announce('Knocked out', `by ${this.players.get(d.by)?.name}`, 2.5); else if (this.mode === 'lava') ui.announce('Too slow!', 'Watch the rest of the round from the lobby', 3); }
      else if (d.by === this.me) ui.announce('Knockout!', `You beat ${p?.name}`, 2);
    });
    net.on('phase', (ph) => { this.phase = ph; if (ph.name === 'play') audio.play('checkpoint'); else if (ph.winner) audio.play('win'); ui.phase(ph); });
    net.on('swing', ({ id }) => { if (id !== this.me) { const p = this.players.get(id); if (p) { p.avatar.swing(); audio.play('swing', this.volumeAt(p.avatar.root.position) * 0.7); } } });
    net.on('hurt', ({ id, by }) => { const p = this.players.get(id); if (!p) return; const q = p.avatar.root.position; this.effects.burst(q.x, q.y + 1.2, q.z, [0xffffff, 0xff5a4f, 0xffc93c], { n: 8, speed: 3.5, up: 3 }); audio.play('hit', id === this.me || by === this.me ? 1 : this.volumeAt(q)); if (id === this.me) ui.hurt(); });
    net.on('wallet', (w) => { this.wallet = w; });
    net.on('plots', (l) => { this.plots = l; });
    net.on('got', ({ cash }) => { audio.play('cash'); ui.got(cash); });
    net.on('bought', () => { audio.play('buy'); this.effects.confetti(this.state.x, this.state.y + 2, this.state.z); });
    net.on('checkpoint', ({ stage }) => { audio.play('checkpoint'); ui.toast(this.mode === 'obby' ? `Stage ${stage} cleared` : 'Checkpoint reached'); this.effects.burst(this.state.x, this.state.y + 0.3, this.state.z, [0xffc93c, 0xffffff], { n: 18, speed: 3, up: 5 }); });
    net.on('run', (r) => {
      this.runStart = r.start;
      if (r.finished) { audio.play('win'); this.effects.confetti(this.state.x, this.state.y + 2, this.state.z); ui.announce('You finished!', `${(r.finished / 1000).toFixed(2)} seconds${r.pb ? ', a new best' : ''}. Reset your character to run again.`, 7); }
      ui.run();
    });
    net.on('goal', (g) => { this.effects.confetti(g.x, g.y + 1, g.z); audio.play('goal', Math.max(0.3, this.volumeAt(g))); });
  }

  onEdit(by, cells) {
    let placed = 0, n = 0;
    for (let i = 0; i < cells.length; i += 5) {
      const [x, y, z, t, c] = cells.slice(i, i + 5), old = this.world.getBlock(x, y, z), b = this.world.setBlock(x, y, z, t, c), k = cellKey(x, y, z);
      if (b) { this.view.blockSet(b); placed++; }
      else { this.view.blockDelete(k); if (old && n++ < 12) this.effects.burst(x + 0.5, y + 0.5, z + 0.5, [PALETTE[old.c]], { n: 7, speed: 2.4, up: 3, spread: 0.7 }); }
    }
    if (by !== undefined) this.edited = true;
    this.ui.edited();
    audio.play(placed ? 'place' : 'remove', this.volumeAt({ x: cells[0], y: cells[1], z: cells[2] }));
  }

  onSnap(d) {
    if (!this.running) return;
    const now = performance.now(), off = d.t - now;
    this.offset = this.offset === null || Math.abs(off - this.offset) > 1500 ? off : this.offset + (off - this.offset) * (off > this.offset ? 0.3 : 0.02);
    this.clock = d.t - Date.now();
    for (const [id, x, y, z, face, speed, vy, flags, ev, emote, warp, hp] of d.p) {
      const p = this.players.get(id);
      if (!p) continue;
      if (p.avatar.emote !== emote) { p.avatar.emote = emote; p.avatar.et = 0; }
      const dead = Boolean(flags & 4);
      p.hp = hp;
      if (id === this.me) { this.dead = dead; this.hp = hp; if (warp) this.warped = true; continue; }
      p.avatar.setHp(dead ? 100 : hp);
      if (warp) p.buf.length = 0;
      p.buf.push({ t: d.t, x, y, z, face, speed, vy, flags });
      if (p.buf.length > 30) p.buf.shift();
      p.avatar.root.visible = !dead;
      if (ev) this.playEvents(ev, { x, y, z }, this.volumeAt({ x, y, z }) * 0.7, p.avatar);
    }
    this.ballBuf.push({ t: d.t, b: d.b });
    if (this.ballBuf.length > 30) this.ballBuf.shift();
    if (!this.dead) this.reconcile(d);
  }

  reconcile(d) {
    const s = unpackState(d.s), i = this.pending.findIndex((p) => p.seq === d.a), at = this.pending[i];
    if (this.warped) {
      this.warped = false;
      this.pending = [];
      this.state = s; this.prev = { ...s }; this.err.set(0, 0, 0); this.smoothY = s.y;
      return;
    }
    if (at && Math.abs(at.x - s.x) + Math.abs(at.y - s.y) + Math.abs(at.z - s.z) < 2e-3 && Math.abs(at.vy - s.vy) < 0.02) { this.pending.splice(0, i + 1); return; }
    // Prediction differed: restart from the server state and replay unconfirmed input.
    this.pending = this.pending.filter((p) => p.seq > d.a);
    const old = this.state;
    for (const p of this.pending) { step(s, p.inp, this.world, this.env); Object.assign(p, { x: s.x, y: s.y, z: s.z, vy: s.vy }); }
    const dx = old.x - s.x, dy = old.y - s.y, dz = old.z - s.z;
    this.state = s;
    this.prev.x -= dx; this.prev.y -= dy; this.prev.z -= dz;
    if (Math.hypot(dx, dy, dz) < 5) this.err.add(new THREE.Vector3(dx, dy, dz)); else { this.err.set(0, 0, 0); this.smoothY = s.y; this.prev = { ...s }; }
  }

  playEvents(ev, p, vol, avatar) {
    if (ev & EV.JUMP) { audio.play('jump', vol); this.effects.dust(p.x, p.y, p.z, 4); }
    if (ev & EV.LAND) { audio.play('land', vol); this.effects.dust(p.x, p.y, p.z, 6); avatar.land = 1; }
    if (ev & EV.BOUNCE) { audio.play('bounce', vol); this.effects.burst(p.x, p.y + 0.1, p.z, [0xff7ac0, 0xffffff], { n: 10, speed: 3, up: 3 }); }
    if (ev & EV.BOOST) audio.play('boost', vol);
  }

  swing() {
    const now = performance.now();
    if (!FIGHT[this.mode] || this.dead || this.phase?.name === 'wait' || now - this.swungAt < SWORD.cooldown + 20) return;
    this.swungAt = now;
    this.state.face = this.yaw + Math.PI;
    this.players.get(this.me).avatar.swing();
    audio.play('swing');
    this.net.emit('hit', this.yaw);
  }

  update(dt) {
    const cam = this.engine.camera, me = this.players.get(this.me), look = this.input.takeLook();
    this.yaw = (this.yaw - look.x) % (Math.PI * 2);
    this.pitch = Math.max(-1.35, Math.min(1.45, this.pitch + look.y));
    if (!this.studio) this.wantDist = Math.max(0, Math.min(18, this.wantDist + look.z * 0.8));

    this.acc = Math.min(this.acc + dt, 0.25);
    if (this.dead) this.acc = 0;
    while (this.acc >= TICK) {
      this.acc -= TICK;
      const { mx, mz, b } = this.input.active ? this.input.sample() : { mx: 0, mz: 0, b: this.input.fly ? BTN.FLY : 0 };
      const inp = { mx, mz, yaw: Math.round(this.yaw * 1e4) / 1e4, b };
      this.prev = { ...this.state };
      step(this.state, inp, this.world, this.env);
      const s = this.state;
      if (s.ev) this.playEvents(s.ev, s, 1, me.avatar);
      this.pending.push({ seq: ++this.seq, inp, x: s.x, y: s.y, z: s.z, vy: s.vy });
      if (this.pending.length > 240) this.pending.shift();
      this.outbox.push([this.seq, inp.mx, inp.mz, inp.yaw, inp.b]);
      if (this.outbox.length >= 3) { this.net.emit('in', this.outbox); this.outbox = []; }
    }

    // Local avatar, blended between physics ticks
    const k = this.acc / TICK, a = this.prev, s = this.state, lerp = (p, q) => p + (q - p) * k;
    this.err.multiplyScalar(Math.exp(-dt * 11));
    const x = lerp(a.x, s.x) + this.err.x, y = lerp(a.y, s.y) + this.err.y, z = lerp(a.z, s.z) + this.err.z;
    this.smoothY = s.g && Math.abs(y - this.smoothY) < 1.2 ? this.smoothY + (y - this.smoothY) * (1 - Math.exp(-dt * 20)) : y;
    const root = me.avatar.root;
    root.position.set(x, this.smoothY, z);
    root.rotation.y = angle(root.rotation.y, s.face, 1 - Math.exp(-dt * 14));
    const speed = Math.hypot(s.vx, s.vz);
    if (me.avatar.animate(dt, { speed, vy: s.vy, ground: s.g || s.cy > 0, fly: s.fly })) audio.play('step');
    if (speed > 13 && !s.fly && Math.random() < dt * 30) this.effects.dust(x, y, z, 1);

    this.updateOthers(dt);
    this.view.update(dt, cam.position);
    this.extra.update(Date.now() + this.clock);

    // Third-person camera that slides in front of walls
    const cp = Math.cos(this.pitch), dir = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const eye = this.focus.set(x, this.smoothY + 1.62, z), first = this.studio || this.wantDist < 0.8;
    if (!first) eye.y += 0.25;
    const hit = first ? null : this.world.raycast(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, this.wantDist + 0.3), want = first ? 0 : hit ? Math.max(0.4, hit.t - 0.3) : this.wantDist;
    this.dist = want < this.dist ? want : this.dist + (want - this.dist) * (1 - Math.exp(-dt * 9));
    cam.position.copy(eye).addScaledVector(dir, this.dist);
    cam.lookAt(first || this.dist < 0.05 ? eye.clone().sub(dir) : eye);
    root.visible = this.dist > 1.1 && !this.dead && !this.studio;
    const fov = settings.fov + (s.bt > 0 && speed > 12 && !this.studio ? 9 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 8)); cam.updateProjectionMatrix(); }
    for (const p of this.players.values()) p.avatar.tag.visible = settings.names && p !== me;
  }

  static around(buf, t) {
    let i = buf.length - 1;
    while (i > 0 && buf[i].t > t) i--;
    const a = buf[i], b = buf[i + 1] || a, k = b === a ? 0 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
    return [a, b, k];
  }

  updateOthers(dt) {
    const t = performance.now() + (this.offset ?? 0) - DELAY;
    for (const p of this.players.values()) {
      if (p.id === this.me || !p.buf.length) continue;
      const [a, b, k] = Game.around(p.buf, t), r = p.avatar.root;
      r.position.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
      r.rotation.y = angle(a.face, b.face, k);
      const v = this.volumeAt(r.position);
      if (p.avatar.animate(dt, { speed: a.speed + (b.speed - a.speed) * k, vy: b.vy, ground: b.flags & 1, fly: b.flags & 2 }) && v > 0.3) audio.play('step', v * 0.6);
    }
    if (!this.ballBuf.length) return;
    const [a, b, k] = Game.around(this.ballBuf, t);
    this.view.balls.forEach((m, i) => {
      const p = a.b[i], q = b.b[i], jump = Math.hypot(p[0] - q[0], p[2] - q[2]) > 6, [ox, oz] = [m.position.x, m.position.z], f = jump ? 1 : k;
      m.position.set(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f);
      const dx = m.position.x - ox, dz = m.position.z - oz, d = Math.hypot(dx, dz);
      if (d > 1e-4 && d < 3) m.rotateOnWorldAxis(new THREE.Vector3(dz / d, 0, -dx / d), d / m.scale.x);
    });
  }

  /** The nearest door in reach, for the interaction prompt. */
  nearDoor() {
    const s = this.state;
    return this.world.doors.find((d) => Math.hypot((d.x0 + d.x1) / 2 - s.x, d.y0 - s.y, (d.z0 + d.z1) / 2 - s.z) < 3.4);
  }
  exportWorld(name) {
    return { v: 1, name: name || this.settings.name, map: this.mapId, sky: this.settings.sky, gravity: this.settings.gravity, mode: this.playMode, blocks: this.world.serialize() };
  }
}
export { BLOCKS, newState };
