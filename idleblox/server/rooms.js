// Owns every active room and connects sockets to them.
import { randomInt } from 'node:crypto';
import { Room } from '../shared/room.js';
import { NET_HZ, CODE_ALPHABET, CODE_LEN } from '../shared/constants.js';
import { BAN_MS } from '../shared/anticheat.js';
import { Bucket, cleanAvatar, cleanSettings, cleanWorld, isObj } from '../shared/validate.js';
import { gameById } from '../shared/games.js';
import { MAP_INFO, getMap } from '../shared/maps.js';

const EMPTY_MS = 90_000, MAX_ROOMS = 200, MAX_PER_ADDRESS = 12;
const GAME_EVENTS = ['in', 'chat', 'edit', 'use', 'emote', 'respawn', 'hit', 'skip', 'avatar', 'settings', 'clear', 'kick'];

export class RoomManager {
  constructor(store, addressOf, cloud) {
    this.store = store;
    this.cloud = cloud;
    this.kinds = new Map();        // shared item id -> kind, filled before an avatar is used
    this.addressOf = addressOf;
    this.bans = new Map();         // address or browser id -> end time
    this.perAddress = new Map();
    this.rooms = new Map();
    this.timer = setInterval(() => this.tick(), 1000 / NET_HZ);
  }
  close() { clearInterval(this.timer); }

  tick() {
    const now = Date.now();
    for (const [k, until] of this.bans) if (now > until) this.bans.delete(k);
    for (const [code, room] of this.rooms) {
      if (room.humans) {
        try { room.tick(now); } catch (err) { console.error(`Room ${code} tick failed:`, err); }
      } else if (now - room.emptySince > EMPTY_MS) this.rooms.delete(code);
    }
  }

  newCode() {
    for (;;) {
      const code = Array.from({ length: CODE_LEN }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
      if (!this.rooms.has(code)) return code;
    }
  }

  publicList() {
    return [...this.rooms.values()].filter((r) => r.settings.isPublic && r.humans).map((r) => r.summary()).sort((a, b) => b.players - a.players).slice(0, 100);
  }

  /** Players per game, for the counts on the game tiles. */
  liveCounts() {
    const n = {};
    for (const r of this.rooms.values()) if (r.settings.isPublic) n[r.game] = (n[r.game] || 0) + r.humans;
    return n;
  }

  /** Uploads that were deleted or hidden, and items that never left someone's browser, are not worn online. */
  filterAvatar(a) {
    for (const [k, ref] of Object.entries(a.worn)) if (ref[0] !== 'S' || (this.store.get('items', ref.slice(1))?.kind || this.kinds.get(ref.slice(1))) !== k) delete a.worn[k];
    return a;
  }

  /** Looks up the shared items an avatar wears, because filterAvatar cannot wait. */
  async lookUp(avatar) {
    if (this.kinds.size > 5000) this.kinds.clear();
    await Promise.all(Object.values(cleanAvatar(avatar).worn).filter((ref) => ref[0] === 'S').map(async (ref) => { this.kinds.set(ref.slice(1), await this.cloud.itemKind(ref.slice(1))); }));
  }

  open({ map, blocks, settings, game, mode, hosted }) {
    const members = new Map(), code = this.newCode();
    const room = new Room({
      code, map, blocks, settings, game, mode, hosted, guard: true,
      avatarFilter: (a) => this.filterAvatar(a),
      // Snapshots are disposable, so a slow connection skips them instead of queueing.
      send: (id, ev, data) => { const s = members.get(id); if (s) (ev === 'snap' ? s.volatile : s).emit(ev, data); },
      onCheat: (p, kind) => {
        members.delete(p.id);
        for (const k of [p.addr, p.cid]) if (k) this.bans.set(k, Date.now() + BAN_MS);
        console.warn(`Anti-cheat: removed "${p.name}" from ${code} for ${kind}`, p.sus.counts);
      },
    });
    room.sockets = members;
    this.rooms.set(code, room);
    return room;
  }

  /** Turns {game: 'city' | 'c:<id>'} into a map and blocks. */
  async resolveGame(game) {
    const g = gameById(game);
    if (g) return { game, map: g.map, mode: g.mode, max: g.max, settings: { name: g.name, build: 'off', sky: getMap(g.map).sky } };
    const id = typeof game === 'string' && game.startsWith('c:') && game.slice(2), e = id && (this.store.get('maps', id) || await this.cloud.map(id));
    return e ? { game, mode: e.world.mode || 'adventure', max: 12, map: e.world.map, blocks: e.world.blocks, settings: { name: e.name, build: 'off', sky: e.world.sky, gravity: e.world.gravity } } : null;
  }

  attach(socket) {
    const addr = this.addressOf(socket.request);
    if (addr) {
      const n = (this.perAddress.get(addr) || 0) + 1;
      if (n > MAX_PER_ADDRESS) return socket.disconnect(true);
      this.perAddress.set(addr, n);
      socket.on('disconnect', () => { const left = this.perAddress.get(addr) - 1; left > 0 ? this.perAddress.set(addr, left) : this.perAddress.delete(addr); });
    }
    const asks = new Bucket(1.5, 12), creates = new Bucket(0.1, 4), flood = new Bucket(120, 240);
    let room = null, playerId = null, sockets = null, visit = 0;
    const leave = () => {
      visit++;
      if (!room) return;
      sockets.delete(playerId);
      room.removePlayer(playerId, Date.now());
      room = null;
    };
    const enter = (target, req) => {
      const cid = typeof req.cid === 'string' && /^[a-z0-9]{10,40}$/.test(req.cid) ? req.cid : null;
      const until = Math.max(this.bans.get(addr) || 0, this.bans.get(cid) || 0);
      if (until > Date.now()) return { error: `Anti-cheat has paused online play for you. Try again in ${Math.ceil((until - Date.now()) / 60000)} min.` };
      leave();
      const res = target.addPlayer({ name: req.name, avatar: req.avatar, token: req.token, addr, cid }, Date.now());
      if (res.error) return res;
      room = target; playerId = res.player.id; sockets = target.sockets;
      sockets.set(playerId, socket);
      if (target.game.startsWith('c:')) this.store.played(target.game.slice(2));
      return { ok: true, init: res.init };
    };
    // Wraps a request handler with rate limiting and argument checks.
    const on = (ev, bucket, fn) => socket.on(ev, async (req, ack) => {
      if (typeof ack !== 'function') return;
      if (!bucket.take(Date.now())) return ack({ error: 'Too many requests. Wait a few seconds.' });
      try { ack(await fn(isObj(req) ? req : {})); } catch (err) { console.error(ev, err); ack({ error: 'Something went wrong on the server.' }); }
    });

    on('rooms', asks, () => ({ ok: true, rooms: this.publicList() }));
    // Waits for a lookup, and gives up when the player has left or asked for something else meanwhile.
    const wait = async (p) => { const v = ++visit, r = await p; if (v !== visit || !socket.connected) throw new Error('left while loading'); return r; };
    on('join', asks, async (req) => {
      await wait(this.lookUp(req.avatar));
      const code = typeof req.code === 'string' ? req.code.toUpperCase().trim() : '';
      const target = this.rooms.get(code);
      return target ? enter(target, req) : { error: 'No room has that code. It may have closed.' };
    });
    on('create', creates, async (req) => {
      if (this.rooms.size >= MAX_ROOMS) return { error: 'The server is full right now.' };
      let world = null;
      const [chosen] = await wait(Promise.all([req.game ? this.resolveGame(req.game) : null, this.lookUp(req.avatar)]));
      if (req.game && !chosen) return { error: 'That game is no longer available.' };
      if (chosen) return enter(this.open({ ...chosen, settings: { ...cleanSettings(req.settings, chosen.settings), build: 'off', maxPlayers: Math.min(chosen.max, cleanSettings(req.settings).maxPlayers) } }), req);
      if (req.world) { world = cleanWorld(req.world); if (!world) return { error: 'That world file is not valid.' }; }
      const map = world?.map ?? req.map;
      if (!MAP_INFO.some((m) => m.id === map)) return { error: 'Unknown map.' };
      return enter(this.open({ map, blocks: world?.blocks, settings: cleanSettings(req.settings), game: world ? 'world' : map }), req);
    });
    // The Play button: join a public room of this game that has space, or open one.
    on('play', asks, async (req) => {
      const [chosen] = await wait(Promise.all([this.resolveGame(req.game), this.lookUp(req.avatar)]));
      if (!chosen) return { error: 'That game is no longer available.' };
      const free = [...this.rooms.values()].filter((r) => !r.hosted && r.game === chosen.game && r.humans < r.settings.maxPlayers).sort((a, b) => b.humans - a.humans)[0];
      if (!free && this.rooms.size >= MAX_ROOMS) return { error: 'The server is full right now.' };
      // Nobody hosts these rooms, so strangers cannot kick each other.
      return enter(free || this.open({ ...chosen, hosted: false, settings: cleanSettings({ isPublic: true, maxPlayers: chosen.max }, chosen.settings) }), req);
    });
    socket.on('leave', leave);
    socket.on('disconnect', leave);
    for (const ev of GAME_EVENTS) socket.on(ev, async (data) => {
      if (!room) return;
      if (!room.players.has(playerId)) { room = null; return; }   // kicked or replaced
      if (!flood.take(Date.now())) return room.suspect(room.players.get(playerId), 'message flooding', Date.now());
      const current = room;
      if (ev === 'avatar') { await this.lookUp(data); if (room !== current || !current.players.has(playerId)) return; }
      try { const kicked = current.handle(playerId, ev, data, Date.now()); if (kicked) current.sockets.delete(kicked); } catch (err) { console.error(ev, err); }
    });
  }
}
