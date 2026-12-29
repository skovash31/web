// Authoritative game room. Runs inside Node for multiplayer and inside the
// browser for solo play, so both modes share exactly the same rules.
import { AVATAR, TICK, NET_HZ, PLAYER_HALF as H, PLAYER_H, KILL_Y, MAX_BLOCKS, MAX_CELLS_PER_EDIT, BUILD_REACH, CHAT_MAX, GRAVITIES, EMOTES, BTN, SWORD } from './constants.js';
import { BLOCKS, cellKey, keyCell } from './blocks.js';
import { World } from './world.js';
import { getMap } from './maps.js';
import { newState, packState, step, stepBall, EV } from './physics.js';
import { RULES, RESPAWN, FIGHT, STAT, gameById, botInput } from './games.js';
import { Suspicion } from './anticheat.js';
import { Bucket, cleanAvatar, cleanChat, cleanName, cleanSettings, isObj, validCell } from './validate.js';

const any = (l) => () => (Array.isArray(l) ? l : []).length && Math.floor(Math.random() * l.length);
const AVATAR_CHOICES = Object.fromEntries([...['skin'].map((k) => [k, any(AVATAR.skin.slice(0, 6))]), ...['shirt', 'pants', 'shoes', 'hairColor', 'hatColor'].map((k) => [k, any(AVATAR.cloth)]), ...['hair', 'hat', 'face', 'top', 'bottom'].map((k) => [k, () => AVATAR[k][any(AVATAR[k])()]])]);

const COIN_MS = 20000, RESUME_MS = 120000, QUEUE_MAX = 45;
const r2 = (v) => Math.round(v * 100) / 100;
const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

export class Room {
  /** send(playerId, event, data) delivers one message to one player. */
  constructor({ code, settings, map, blocks = [], send, now = Date.now(), game = map, mode = 'edit', hosted = true, guard = false, avatarFilter = (a) => a, onCheat = () => {} }) {
    Object.assign(this, { mode, rules: RULES[mode], phase: null, game, hosted, guard, avatarFilter, onCheat });
    this.code = code;
    this.settings = cleanSettings(settings);
    this.mapId = map;
    this.map = getMap(map);
    this.world = new World(this.map);
    this.world.load(blocks);
    this.players = new Map();
    this.sendTo = (id, ev, data) => { if (!this.players.get(id)?.bot) send(id, ev, data); };
    this.sessions = new Map();      // resume token -> saved progress
    this.banned = new Set();
    this.hostId = null;
    this.ownerToken = null;
    this.nextId = 1;
    this.down = new Map();          // coin id -> time it comes back
    this.balls = this.map.balls.map((b) => ({ ...b, vx: 0, vy: 0, vz: 0, home: b, kicker: null }));
    this.chat = [];
    this.last = now;
    this.ballTime = 0;
    this.emptySince = now;
    this.stages = this.map.parts.filter((p) => p.kind === 'checkpoint');
    this.rules.start?.(this, now);
  }

  get humans() { let n = 0; for (const p of this.players.values()) if (!p.bot) n++; return n; }
  setPhase(ph) { this.phase = ph; this.broadcast('phase', ph); }
  score(p) { this.broadcast('score', { id: p.id, coins: p.coins, best: p.best, stat: this.statOf(p) }); }
  statOf(p) { return this.mode === 'tycoon' ? Math.floor(p.ty?.cash || 0) : p.score; }
  wallet(p) { const { cash, bank, plot, owned, rebirths } = p.ty; this.sendTo(p.id, 'wallet', { cash: Math.floor(cash), bank: Math.floor(bank), plot, owned, rebirths }); }
  plots() { this.broadcast('plots', this.plotList()); }
  plotList() { return [...this.players.values()].filter((p) => p.ty?.plot >= 0).map((p) => ({ plot: p.ty.plot, by: p.name, owned: p.ty.owned })); }
  /** Blocks placed by the game itself, such as tycoon purchases. */
  setCells(cells) {
    for (let i = 0; i < cells.length; i += 5) this.world.setBlock(cells[i], cells[i + 1], cells[i + 2], cells[i + 3], cells[i + 4]);
    if (cells.length) this.broadcast('edit', { cells });
  }

  broadcast(ev, data, except) { for (const id of this.players.keys()) if (id !== except) this.sendTo(id, ev, data); }
  get env() { return { gravity: GRAVITIES[this.settings.gravity], canFly: false }; }
  canBuild(p) { return this.mode === 'edit' && (this.settings.build === 'everyone' || (this.settings.build === 'host' && p.id === this.hostId)); }
  pub(p) { return { id: p.id, name: p.name, avatar: p.avatar, coins: p.coins, best: p.best, stat: this.statOf(p), bot: p.bot }; }

  spawnPoint(p) {
    if (this.rules.spawn && gameById(this.game)) return this.rules.spawn(this, p);
    if (p.checkpoint) return p.checkpoint;
    const placed = [];
    for (const b of this.world.blocks.values()) if (b.kind === 'spawn') placed.push(b);
    if (placed.length) { const b = placed[(FIGHT[this.mode] ? Math.floor(Math.random() * 99) : p.id) % placed.length]; return [b.x + 0.5, b.y1 + 0.05, b.z + 0.5, Math.PI]; }
    return this.map.spawns[p.id % this.map.spawns.length];
  }

  addPlayer({ name, avatar, token, addr, cid, bot = false, ty }, now) {
    if (bot) avatar = { ...Object.fromEntries(Object.entries(AVATAR_CHOICES).map(([k, n]) => [k, n()])) };
    if ((addr && this.banned.has(addr)) || (cid && this.banned.has(cid))) return { error: 'You were removed from this room.' };
    // A dropped connection may still look alive when its player comes back.
    if (typeof token === 'string') for (const old of [...this.players.values()]) if (old.token === token) { this.sendTo(old.id, 'closed', { reason: 'You joined from another tab.' }); this.removePlayer(old.id, now, true); }
    const saved = typeof token === 'string' ? this.sessions.get(token) : null;
    if (!bot && this.humans >= this.settings.maxPlayers) return { error: 'That room is full.' };

    name = cleanName(name);
    const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    for (let i = 2, base = name; taken.has(name.toLowerCase()); i++) name = `${base.slice(0, 13)} ${i}`;

    const p = {
      id: this.nextId++, token: saved ? token : randomToken(), addr, cid, name, avatar: this.avatarFilter(cleanAvatar(avatar)), sus: new Suspicion(), bot,
      score: 0, hp: 100, dead: 0, safe: now + 2000, hurtAt: 0, swungAt: 0, in: false, ty,
      coins: 0, best: null, checkpoint: null, runStart: null,
      queue: [], seq: 0, budget: 10, lastInput: now, yaw: Math.PI, emote: '', emoteAt: 0, ev: 0,
      limits: { chat: new Bucket(0.7, 5), edit: new Bucket(15, 25), cells: new Bucket(120, 500), use: new Bucket(4, 6), misc: new Bucket(1, 6) },
    };
    this.players.set(p.id, p);
    if (saved) {
      this.sessions.delete(token);
      Object.assign(p, saved.keep);
      p.s = newState(...saved.pos);
    } else { p.s = newState(...this.spawnPoint(p)); if (this.mode === 'edit') { p.s.y += 7; p.s.z += 6; } }
    this.rules.join?.(this, p);
    if (this.rules.noFlags || (saved && p.ty)) p.s = newState(...this.spawnPoint(p));
    if (bot) { this.broadcast('join', this.pub(p), p.id); return { player: p }; }
    if (!this.ownerToken) this.ownerToken = p.token;
    if (!this.hostId || p.token === this.ownerToken) this.setHost(p.id);
    this.emptySince = null;
    this.broadcast('join', this.pub(p), p.id);
    this.system(`${p.name} ${saved ? 'reconnected' : 'joined'}`, p.id);
    return { player: p, init: this.initFor(p, now) };
  }

  initFor(p, now) {
    return {
      you: p.id, token: p.token, code: this.code, host: this.hostId, settings: this.settings, map: this.mapId, game: this.game, t: now,
      blocks: this.world.serialize(), doors: this.world.doors.map((d) => (d.open ? 1 : 0)), down: [...this.down.keys()],
      players: [...this.players.values()].map((q) => this.pub(q)), state: packState(p.s), chat: this.chat.slice(-25),
      runStart: p.runStart, mode: this.mode, stat: STAT[this.mode], phase: this.phase, plots: this.plotList(),
    };
  }

  removePlayer(id, now, quiet = false) {
    const p = this.players.get(id);
    if (!p) return;
    this.rules.leave?.(this, p);
    this.players.delete(id);
    if (p.bot) return this.broadcast('leave', { id });
    const keep = { score: p.score, ty: p.ty, coins: p.coins, best: p.best, checkpoint: p.checkpoint, runStart: p.runStart };
    this.sessions.set(p.token, { keep, pos: [p.s.x, p.s.y + 0.05, p.s.z, p.s.face], until: now + RESUME_MS });
    this.broadcast('leave', { id });
    if (!quiet) this.system(`${p.name} left`);
    if (this.hostId === id) { this.hostId = null; const next = [...this.players.values()].find((q) => !q.bot); if (next) this.setHost(next.id); }
    if (!this.humans) { for (const q of [...this.players.keys()]) this.removePlayer(q, now, true); this.emptySince = now; }
  }

  /** Records behaviour the real client never produces, and removes repeat offenders. */
  suspect(p, kind, now) {
    if (!this.guard || !this.players.has(p.id)) return;
    const verdict = p.sus.add(kind, now);
    if (verdict === 'warn') this.sendTo(p.id, 'chat', { sys: true, text: `Anti-cheat warning: ${kind}. Turn off any mods or scripts.` });
    if (verdict !== 'kick') return;
    this.sendTo(p.id, 'closed', { reason: `Anti-cheat removed you from this room (${kind}).` });
    this.removePlayer(p.id, now, true);
    this.sessions.delete(p.token);
    this.system(`${p.name} was removed by anti-cheat`);
    this.onCheat(p, kind);
  }

  setHost(id) {
    if (!this.hosted || this.hostId === id) return;
    this.hostId = id;
    this.broadcast('host', { id });
  }

  system(text, except) { this.broadcast('chat', { sys: true, text }, except); }

  /** Entry point for every message a client may send. */
  handle(id, ev, data, now) {
    const p = this.players.get(id);
    if (!p) return;
    switch (ev) {
      case 'in': return this.onInput(p, data, now);
      case 'chat': return this.onChat(p, data, now);
      case 'edit': return this.onEdit(p, data, now);
      case 'use': return this.onUse(p, now);
      case 'hit': return this.swing(p, data, now);
      case 'skip': return this.skipStage(p, now);
      case 'emote':
        if (EMOTES.includes(data) && p.limits.misc.take(now)) { p.emote = data; p.emoteAt = now; }
        return;
      case 'respawn':
        if (!p.limits.misc.take(now)) return;
        if (data === 'restart') { p.checkpoint = null; p.runStart = null; this.sendTo(p.id, 'run', { start: null }); }
        if (this.mode === 'lava' && !p.in) return;
        return RESPAWN[this.mode] ? this.kill(p, now) : p.dead ? undefined : this.respawn(p);
      case 'avatar':
        if (!p.limits.misc.take(now)) return;
        p.avatar = this.avatarFilter(cleanAvatar(data));
        return this.broadcast('player', this.pub(p));
      case 'settings': {
        if (p.id !== this.hostId || !p.limits.misc.take(now)) return;
        const next = cleanSettings(data, this.settings);
        next.maxPlayers = Math.max(next.maxPlayers, this.humans);
        if (this.mode !== 'edit') Object.assign(next, { build: 'off', sky: this.settings.sky, gravity: this.settings.gravity, maxPlayers: Math.min(next.maxPlayers, gameById(this.game)?.max || 16) });
        this.settings = next;
        return this.broadcast('settings', this.settings);
      }
      case 'clear':
        if (this.mode !== 'edit' || p.id !== this.hostId || !p.limits.misc.take(now)) return;
        this.world.blocks.clear();
        this.broadcast('clear', {});
        return this.system(`${p.name} cleared all placed blocks`);
      case 'kick': {
        const q = this.players.get(data);
        if (p.id !== this.hostId || !q || q === p || q.bot) return;
        for (const k of [q.addr, q.cid]) if (k) this.banned.add(k);
        this.sendTo(q.id, 'closed', { reason: 'The host removed you from the room.' });
        this.removePlayer(q.id, now, true);
        this.sessions.delete(q.token);
        this.system(`${q.name} was removed by the host`);
        return q.id;
      }
    }
  }

  onInput(p, batch, now) {
    if (!Array.isArray(batch) || batch.length > 30) return this.suspect(p, 'malformed data', now);
    let faked = false, stale = false, flying = false;
    if (this.guard && !p.sus.inputs.take(now, batch.length)) this.suspect(p, 'speed hacking', now);
    for (const i of batch) {
      if (!Array.isArray(i) || i.length !== 5 || !i.every(Number.isFinite)) return this.suspect(p, 'malformed data', now);
      const [seq, mx, mz, yaw, b] = i;
      if (!Number.isInteger(seq) || seq <= p.seq || seq <= (p.queue.at(-1)?.seq ?? 0) || !Number.isInteger(b)) { stale = true; continue; }
      if (Math.hypot(mx, mz) > 1.01) faked = true;
      if (b & BTN.FLY) flying = true;
      p.queue.push({ seq, mx: Math.max(-1, Math.min(1, mx)), mz: Math.max(-1, Math.min(1, mz)), yaw, b: b & 15 });
    }
    // Anything beyond the cap is discarded: sending faster never moves you faster.
    if (p.queue.length > QUEUE_MAX) p.queue.splice(0, p.queue.length - QUEUE_MAX);
    p.lastInput = now;
    if (faked) this.suspect(p, 'modified movement', now);
    if (stale) this.suspect(p, 'replayed input', now);
    if (flying && !this.canBuild(p)) this.suspect(p, 'fly hacking', now);
  }

  onChat(p, text, now) {
    text = cleanChat(text, CHAT_MAX);
    if (!text) return;
    if (!p.limits.chat.take(now)) return this.sendTo(p.id, 'chat', { sys: true, text: 'You are sending messages too quickly.' });
    const m = { id: p.id, name: p.name, text };
    this.chat.push(m);
    if (this.chat.length > 50) this.chat.shift();
    this.broadcast('chat', m);
  }

  onEdit(p, cells, now) {
    const no = (reason) => this.sendTo(p.id, 'denied', { reason });
    if (!Array.isArray(cells) || !cells.length || cells.length > MAX_CELLS_PER_EDIT) return this.suspect(p, 'illegal building', now);
    if (!this.canBuild(p)) { this.suspect(p, 'building without permission', now); return no('Building is turned off for you in this room.'); }
    if (!p.limits.edit.take(now) || !p.limits.cells.take(now, cells.length)) return no('Slow down a little.');
    const out = [];
    let why = '';
    for (const c of cells) {
      if (!Array.isArray(c) || c.length !== 5 || !validCell(...c)) { this.suspect(p, 'illegal building', now); break; }
      const [x, y, z, t, col] = c, old = this.world.getBlock(x, y, z);
      if (Math.hypot(x + 0.5 - p.s.x, y + 0.5 - p.s.y - 1, z + 0.5 - p.s.z) > BUILD_REACH) { if (!why) this.suspect(p, 'building out of reach', now); why = 'That is too far away.'; continue; }
      if (t < 0 ? !old : old && old.t === t && old.c === col) continue;
      if (t >= 0) {
        if (!old && this.world.blocks.size >= MAX_BLOCKS) { why = `This world is full (${MAX_BLOCKS} blocks).`; break; }
        if (this.world.cellBlocked(x, y, z)) { why = 'Something is already there.'; continue; }
        if (BLOCKS[t].solid !== false && this.cellHasPlayer(x, y, z)) { why = 'A player is standing there.'; continue; }
      }
      this.world.setBlock(x, y, z, t, col);
      out.push(x, y, z, t, col);
    }
    if (out.length) { this.broadcast('edit', { by: p.id, cells: out }); this.voidRun(p, 'Building'); }
    if (why) no(why);
  }

  cellHasPlayer(x, y, z) {
    for (const { s } of this.players.values())
      if (s.x + H > x && s.x - H < x + 1 && s.z + H > z && s.z - H < z + 1 && s.y + PLAYER_H > y && s.y + 0.02 < y + 1) return true;
    return false;
  }

  onUse(p, now) {
    if (!p.limits.use.take(now)) return;
    let best = null, bd = 3.6;
    for (const d of this.world.doors) {
      const dist = Math.hypot((d.x0 + d.x1) / 2 - p.s.x, d.y0 - p.s.y, (d.z0 + d.z1) / 2 - p.s.z);
      if (dist < bd) { bd = dist; best = d; }
    }
    if (!best) return;
    if (best.open) for (const { s } of this.players.values())
      if (s.x + H > best.x0 && s.x - H < best.x1 && s.z + H > best.z0 && s.z - H < best.z1 && s.y < best.y1 && s.y + PLAYER_H > best.y0) return this.sendTo(p.id, 'denied', { reason: 'Someone is in the doorway.' });
    best.open = !best.open;
    this.broadcast('door', { id: best.id, open: best.open });
  }

  /** Knocked out: the player drops out for a moment, then comes back at their spawn. */
  kill(p, now, by = null) {
    if (p.dead) return;
    p.dead = now + (RESPAWN[this.mode] || 900); p.hp = 0; p.queue.length = 0;
    this.broadcast('died', { id: p.id, by: by?.id ?? null, x: r2(p.s.x), y: r2(p.s.y), z: r2(p.s.z) });
    if (by) { by.hp = Math.min(100, by.hp + 25); if (this.mode === 'swords') by.score++; this.addCoins(by, 5); }
    this.rules.died?.(this, p);
  }
  respawn(p) {
    const [x, y, z, f] = this.spawnPoint(p);
    p.s = newState(x, y, z, f);
    p.warp = true; p.dead = 0; p.hp = 100; p.safe = this.last + 2000;
  }

  /** A sword swing. Reach, direction, timing and damage are all decided here. */
  swing(p, yaw, now) {
    if (!FIGHT[this.mode] || p.dead || !Number.isFinite(yaw) || now - p.swungAt < SWORD.cooldown || this.phase?.name === 'wait') return;
    p.swungAt = now; p.safe = 0;
    p.s.face = yaw + Math.PI;
    this.broadcast('swing', { id: p.id });
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (const q of this.players.values()) {
      if (q === p || q.dead || now < q.safe) continue;
      const dx = q.s.x - p.s.x, dy = q.s.y - p.s.y, dz = q.s.z - p.s.z, d = Math.hypot(dx, dz);
      if (d > SWORD.reach || Math.abs(dy) > 2.4 || (d > 1 && (dx * fx + dz * fz) / d < 0.35)) continue;
      if (this.world.raycast(p.s.x, p.s.y + 1.2, p.s.z, dx / (d || 1) || 1e-6, 1e-6, dz / (d || 1) || 1e-6, Math.max(0.1, d - 0.3))) continue;
      q.hp -= p.bot ? SWORD.botDamage : SWORD.damage; q.hurtAt = now;
      const push = this.mode === 'hill' ? 17 : 9;
      q.s.vx = (dx / (d || 1)) * push; q.s.vz = (dz / (d || 1)) * push; q.s.vy = this.mode === 'hill' ? 8 : 5; q.s.g = 0; q.s.cy = 0;
      this.broadcast('hurt', { id: q.id, by: p.id });
      if (q.hp <= 0) this.kill(q, now, p);
    }
  }

  skipStage(p, now) {
    if (this.mode !== 'obby' || p.dead || !p.limits.misc.take(now)) return;
    const next = this.stages[p.score];
    if (!next) return this.sendTo(p.id, 'denied', { reason: 'This is the last stage. You can do it!' });
    if (p.coins < 10) return this.sendTo(p.id, 'denied', { reason: 'Skipping a stage costs 10 coins.' });
    this.addCoins(p, -10);
    p.runStart = null; this.sendTo(p.id, 'run', { start: null });
    p.checkpoint = [(next.x0 + next.x1) / 2, next.y1 + 0.05, (next.z0 + next.z1) / 2, p.s.face];
    p.score++; this.score(p);
    this.respawn(p);
  }

  addCoins(p, n) { p.coins += n; this.score(p); }

  simulate(p, inp, env, now) {
    step(p.s, inp, this.world, env);
    p.ev |= p.s.ev;
    const s = p.s;
    if (s.ev & EV.LAVA || s.y < KILL_Y) return this.kill(p, now);
    if (s.fly) this.voidRun(p, 'Flying');
    if (s.foot === 'checkpoint' && !this.rules.noFlags) this.touchCheckpoint(p);
    else if (s.foot === 'start') { p.runStart = now; p.onStart = true; }
    else if (s.foot === 'finish' && p.runStart) this.finish(p, now);
    if (p.onStart && s.foot !== 'start') { p.onStart = false; this.sendTo(p.id, 'run', { start: p.runStart }); }
  }

  /** Timed runs only count when they are played, not flown over or built around. */
  voidRun(p, why) {
    if (!p.runStart) return;
    p.runStart = null; p.onStart = false;
    this.sendTo(p.id, 'run', { start: null });
    this.sendTo(p.id, 'denied', { reason: `${why} cancels a timed run. Go back to the start line to try again.` });
  }

  touchCheckpoint(p) {
    const { s } = p, c = p.checkpoint;
    if (c && Math.hypot(c[0] - s.x, c[2] - s.z) < 5 && Math.abs(c[1] - s.y) < 1) return;
    if (this.mode === 'obby') {        // stages only count upwards
      const n = this.stages.findIndex((q) => s.x > q.x0 - H && s.x < q.x1 + H && s.z > q.z0 - H && s.z < q.z1 + H && Math.abs(s.y - q.y1) < 0.5) + 1;
      if (n <= p.score) return;
      p.score = n; this.score(p);
    }
    p.checkpoint = [s.x, s.y + 0.05, s.z, s.face];
    this.sendTo(p.id, 'checkpoint', { stage: p.score });
  }

  finish(p, now) {
    const ms = now - p.runStart;
    p.runStart = null;
    p.checkpoint = null; p.score = 0;
    const pb = p.best === null || ms < p.best;
    if (pb) p.best = ms;
    this.addCoins(p, 25);
    this.sendTo(p.id, 'run', { start: null, finished: ms, pb });
    this.system(`${p.name} finished in ${(ms / 1000).toFixed(2)}s`);
  }

  collect(p, now) {
    const { s } = p;
    this.map.coins.forEach((c, i) => {
      if (Math.abs(c.x - s.x) < 0.9 && Math.abs(c.z - s.z) < 0.9 && c.y > s.y - 0.5 && c.y < s.y + 2.3) this.takeCoin(p, 'm' + i, now);
    });
    if (!this.world.blocks.size) return;
    for (let x = Math.floor(s.x - H); x <= Math.floor(s.x + H); x++) for (let y = Math.floor(s.y); y <= Math.floor(s.y + PLAYER_H); y++) for (let z = Math.floor(s.z - H); z <= Math.floor(s.z + H); z++)
      if (this.world.getBlock(x, y, z)?.kind === 'coin') this.takeCoin(p, 'b' + cellKey(x, y, z), now);
  }

  takeCoin(p, id, now) {
    if (this.down.has(id)) return;
    this.down.set(id, now + COIN_MS);
    this.broadcast('coin', { id, by: p.id });
    this.addCoins(p, 1);
  }

  /** Advance the room to `now`. Call about NET_HZ times per second. */
  tick(now) {
    const dt = Math.min(0.5, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const base = this.env;
    for (const p of [...this.players.values()]) {
      if (!this.players.has(p.id)) continue;
      if (p.dead) {
        if (p.queue.length) { p.seq = p.queue.at(-1).seq; p.queue.length = 0; }
        p.lastInput = now;
        if (now >= p.dead) this.respawn(p);
        continue;
      }
      if (p.hp < 100 && now - p.hurtAt > 4000) p.hp = Math.min(100, p.hp + dt * 12);
      const env = { ...base, canFly: this.canBuild(p) };
      // Each player may only simulate as much time as has really passed.
      p.budget = Math.min(30, p.budget + dt * 60 * 1.03);
      if (p.bot) {
        const inp = botInput(this, p, now);
        while (p.budget >= 1 && !p.dead) { p.budget--; p.moving = inp.mz; this.simulate(p, inp, env, now); }
        continue;
      }
      while (p.queue.length && p.budget >= 1 && !p.dead) {
        const inp = p.queue.shift();
        p.budget--;
        p.seq = inp.seq; p.yaw = inp.yaw; p.b = inp.b; p.moving = inp.mx || inp.mz;
        this.simulate(p, inp, env, now);
      }
      if (!p.queue.length && now - p.lastInput > 400) {   // stalled client: gravity still applies
        p.moving = 0;
        while (p.budget >= 1 && !p.dead) { p.budget--; this.simulate(p, { mx: 0, mz: 0, yaw: p.yaw, b: p.b & BTN.FLY }, env, now); }
      }
      if (p.emote && (p.moving || p.b & 1) && now - p.emoteAt > 300) p.emote = '';
      if (p.emote && p.emote !== 'dance' && p.emote !== 'sit' && now - p.emoteAt > 2500) p.emote = '';
      if (!p.dead) this.collect(p, now);
    }
    this.rules.tick?.(this, now, dt);
    this.tickBalls(dt);
    for (const [id, at] of this.down) if (now >= at) { this.down.delete(id); this.broadcast('coin', { id }); }
    for (const [t, s] of this.sessions) if (now > s.until) this.sessions.delete(t);
    this.snapshot(now);
  }

  tickBalls(dt) {
    this.ballTime = Math.min(this.ballTime + dt, 0.25);
    for (; this.ballTime >= TICK; this.ballTime -= TICK) for (const b of this.balls) {
      for (const p of this.players.values()) {
        const s = p.s, dy = Math.min(Math.max(b.y, s.y), s.y + PLAYER_H), dx = b.x - s.x, dz = b.z - s.z, d = Math.hypot(dx, dz), reach = b.r + 0.45;
        if (d >= reach || Math.abs(b.y - dy) >= b.r) continue;
        const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
        b.x += nx * (reach - d); b.z += nz * (reach - d);
        const into = (s.vx - b.vx) * nx + (s.vz - b.vz) * nz;
        if (into > 0) { b.vx += nx * into * 1.45; b.vz += nz * into * 1.45; b.vy = Math.max(b.vy, 1 + into * 0.34); b.kicker = p.id; }
      }
      stepBall(b, this.world, this.env.gravity);
      if (b.y < KILL_Y) this.resetBall(b);
      for (const g of this.map.goals) if (b.x > g.x0 && b.x < g.x1 && b.z > g.z0 && b.z < g.z1 && b.y < g.y1 && b.y > g.y0) {
        const p = this.players.get(b.kicker);
        this.broadcast('goal', { by: p?.id ?? null, x: r2(b.x), y: r2(b.y), z: r2(b.z) });
        if (p) { this.addCoins(p, 5); this.system(`${p.name} scored a goal!`); }
        this.resetBall(b);
        break;
      }
    }
  }
  resetBall(b) { Object.assign(b, { x: b.home.x, y: b.home.y + 2, z: b.home.z, vx: 0, vy: 0, vz: 0, kicker: null }); }

  snapshot(now) {
    const list = [];
    for (const p of this.players.values()) {
      const s = p.s;
      list.push([p.id, r2(s.x), r2(s.y), r2(s.z), r2(s.face), r2(Math.hypot(s.vx, s.vz)), r2(s.vy), (s.g || s.cy > 0 ? 1 : 0) | (s.fly ? 2 : 0) | (p.dead ? 4 : 0), p.ev, p.emote, p.warp ? 1 : 0, Math.ceil(p.hp)]);
      p.ev = 0;
    }
    const balls = this.balls.map((b) => [r2(b.x), r2(b.y), r2(b.z)]);
    for (const p of this.players.values()) this.sendTo(p.id, 'snap', { t: now, a: p.seq, s: packState(p.s), p: list, b: balls });
    for (const p of this.players.values()) p.warp = false;
  }

  summary() {
    const s = this.settings, host = this.players.get(this.hostId);
    return { code: this.code, game: this.game, name: s.name, map: this.mapId, mode: this.mode, players: this.humans, maxPlayers: s.maxPlayers, build: s.build, host: host?.name || '', people: [...this.players.values()].filter((p) => !p.bot).map((p) => ({ name: p.name, avatar: p.avatar })) };
  }
}
export { NET_HZ, keyCell };
