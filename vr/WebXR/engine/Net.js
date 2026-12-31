// Serverless multiplayer rooms for static hosting (GitHub Pages).
//
// The free PeerJS broker only introduces browsers to each other; game traffic is direct WebRTC.
// A room code maps to a fixed broker id. Whoever claims that id first hosts the room and relays for the
// others; when the host goes away the remaining players race to claim it again, so the room lives on.
//
//  * Public rooms are MAIN1, MAIN2, ... for casual, TAG1, ... for tag, MONSTER1, ... for monster. A joiner walks its mode's list
//    until a room has space, so modes never share a lobby.
//  * Private rooms are any other code and keep the mode of whoever created them. A full private room refuses, it never spills over.
//
// A crashed host can hold its broker id for a minute or more, so each room has a second "backup" id.
// A host sitting on the backup keeps trying to take the main id too, so new players find it.

export const MAX_PLAYERS = 10;
export const PUBLIC = { casual: 'MAIN', tag: 'TAG', monster: 'MONSTER' };
const MAX_PUBLIC_ROOMS = 99;
const ID_PREFIX = 'mkcanopy-v2-';
const TICK = 50, HOST_SILENT = 5000, CLIENT_SILENT = 10000, CONNECT_TIMEOUT = 7000, MIGRATE_TIMEOUT = 3500, BROKER_TIMEOUT = 12000;

export const cleanCode = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
export const cleanName = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'MONKEY';
const cleanColor = c => [0, 1, 2].map(i => Math.min(9, Math.max(0, Math.round(+c?.[i]) || 0)));
const publicRoom = code => { for (const [mode, prefix] of Object.entries(PUBLIC)) { const m = new RegExp(`^${prefix}([1-9]\\d?)$`).exec(code); if (m) return { mode, index: +m[1] }; } return null; };
const publicIndex = code => publicRoom(code)?.index ?? 0;
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => (b % 36).toString(36)).join('');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- pose packing: 9 position numbers, 12 quaternion numbers, 6 finger curls
export const POSE_LENGTH = 27;
const POSE_BYTES = 18 + 24 + 6, REC_BYTES = 3 + POSE_BYTES, S_POSE = 1;
const POS_SCALE = 400; // 2.5 mm steps, +-81 m
export function packPose(view, at, p) {
  const c = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
  for (let i = 0; i < 9; i++) view.setInt16(at + i * 2, c(p[i] * POS_SCALE, -32768, 32767));
  for (let i = 0; i < 12; i++) view.setInt16(at + 18 + i * 2, c(p[9 + i] * 32767, -32767, 32767));
  for (let i = 0; i < 6; i++) view.setUint8(at + 42 + i, c(p[21 + i] * 255, 0, 255));
}
export function unpackPose(view, at) {
  const p = new Array(POSE_LENGTH);
  for (let i = 0; i < 9; i++) p[i] = view.getInt16(at + i * 2) / POS_SCALE;
  for (let i = 0; i < 12; i++) p[9 + i] = view.getInt16(at + 18 + i * 2) / 32767;
  for (let i = 0; i < 6; i++) p[21 + i] = view.getUint8(at + 42 + i) / 255;
  return p;
}

/**
 * Events (dispatched as CustomEvent, data in .detail):
 *   status  { state, code, isPublic, count, mode, message }   state: offline | joining | online
 *   join    player        leave   player        profile player        pose { player, pose }
 *   act     { uid, data }   on the host only: something a player asked for with act()
 */
export class Net extends EventTarget {
  /** @param Peer the PeerJS class @param options { broker } extra PeerJS options, e.g. a local server for tests */
  constructor(Peer, { broker = {} } = {}) {
    super();
    this.Peer = Peer; this.broker = broker;
    this.me = { uid: uid(), name: 'MONKEY', color: [5, 5, 5] };
    this.players = new Map();       // remote players by uid
    this.state = 'offline'; this.code = ''; this.isPublic = false; this.isHost = false; this.message = '';
    this.wanted = 'casual';         // mode for rooms we open or look for
    this.mode = 'casual';           // mode of the current room
    this.game = null;               // game state shared by the host: { rule, it }
    this._epoch = 0;                // bumping this cancels whatever join is in flight
    this._peers = new Set(); this._clients = new Map(); this._conn = null; this._pose = null; this._seq = 0;
    this._timer = setInterval(() => this._tick(), TICK);
  }

  get count() { return this.state === 'online' ? this.players.size + 1 : 0; }

  setProfile({ name, color }) {
    if (name !== undefined) this.me.name = cleanName(name);
    if (color) this.me.color = cleanColor(color);
    if (this.isHost) this._sendRoster();
    else this._send(this._conn, { t: 'hi', ...this.me });
  }
  /** Latest local pose, POSE_LENGTH numbers. Sent at a fixed rate, not per call. */
  setPose(pose) { this._pose = pose; }

  joinPublic(mode = this.wanted) { return this._enter(1, PUBLIC[mode] + 1); }
  /** Host only: share new game state with the room. */
  setGame(game) { if (this.isHost) { this.game = game; this.gameEnds = Date.now() + (this.clock?.() ?? 0); this._sendRoster(); this._changed(); } }
  /** Ask the host for something, such as a tag. */
  act(data) { if (this.isHost) this._emit('act', { uid: this.me.uid, data }); else this._send(this._conn, { t: 'act', data }); }
  /** Join or create a room by code. Typing a public code such as MAIN2 or TAG1 joins that public room. */
  join(code) {
    code = cleanCode(code);
    if (!code) return Promise.resolve(false);
    return this._enter(publicIndex(code), code);
  }
  leave(message = '') { this._epoch++; this._teardown(); this._dropAll(); this.game = null; this._status('offline', '', false, message); }
  dispose() { this.leave(); clearInterval(this._timer); }

  // ---------------------------------------------------------------- joining

  async _enter(index, code, migrating = false) {
    const epoch = ++this._epoch, stale = () => epoch !== this._epoch;
    this._teardown();
    const isPublic = index > 0, prefix = code.replace(/\d+$/, '');
    if (!migrating) { this._dropAll(); this.game = null; this.mode = isPublic ? publicRoom(code).mode : this.wanted; }
    for (let failures = 0; !stale();) {
      if (isPublic) code = prefix + index;
      this._status('joining', code, isPublic, migrating ? 'FINDING NEW HOST' : '');
      let result;
      try { result = await this._enterRoom(code, epoch, migrating ? MIGRATE_TIMEOUT : CONNECT_TIMEOUT); }
      catch (e) { result = 'error'; }
      if (stale()) return false;
      if (result === 'ok') {
        this._status('online', code, isPublic, '');
        // players carried over a host change that never came back
        if (migrating) setTimeout(() => { if (!stale()) for (const p of [...this.players.values()]) if (!p.confirmed) this._drop(p.uid); }, 8000);
        return true;
      }
      if (result === 'full') {
        if (!isPublic) { this.leave('ROOM IS FULL'); return false; }
        if (++index > MAX_PUBLIC_ROOMS) { this.leave('ALL ROOMS ARE FULL'); return false; }
        continue;
      }
      // broker unreachable or a connection that will not open: keep trying, slower each time
      failures++;
      this._status('joining', code, isPublic, 'CONNECTION PROBLEM. RETRYING');
      await sleep(Math.min(15000, 1000 * 2 ** failures));
    }
    return false;
  }

  async _enterRoom(code, epoch, timeout) {
    for (const slot of [0, 1]) {
      const id = this._roomId(code, slot);
      const claim = await this._claim(id);
      if (epoch !== this._epoch) { if (claim) claim.destroy(); return 'stale'; }
      if (claim) { this._becomeHost(claim, code, slot, epoch); return 'ok'; }
      const answer = await this._connect(id, epoch, timeout);
      if (answer !== 'timeout') return answer;
      // The id is taken but nobody answers: the previous host crashed. Use the backup id.
    }
    return 'error';
  }

  _roomId(code, slot) { return `${ID_PREFIX}${publicIndex(code) ? 'pub' : 'prv'}-${code}${slot ? '-b' : ''}`; }

  _newPeer(id) { const p = new this.Peer(id, { debug: 0, ...this.broker }); this._peers.add(p); return p; }
  _kill(peer) { if (peer) { this._peers.delete(peer); try { peer.destroy(); } catch { /* already gone */ } } }

  /** Resolves to a Peer that owns the id, or null when someone else has it. Throws if the broker is unreachable. */
  _claim(id) {
    return new Promise((resolve, reject) => {
      const peer = this._newPeer(id);
      const done = (f, v) => { clearTimeout(timer); f(v); };
      const fail = v => { this._kill(peer); done(...v); };
      const timer = setTimeout(() => fail([reject, new Error('broker timeout')]), BROKER_TIMEOUT);
      peer.once('open', () => done(resolve, peer));
      peer.once('error', e => fail(e.type === 'unavailable-id' ? [resolve, null] : [reject, e]));
    });
  }

  /** Resolves to 'ok' | 'full' | 'timeout'. With probe, only asks whether a host is alive there. */
  _connect(id, epoch, timeout, probe = false) {
    return new Promise((resolve, reject) => {
      const peer = this._newPeer('mkp-' + uid());
      let settled = false, conn;
      const settle = (v, keep) => {
        if (settled) return; settled = true; clearTimeout(timer);
        if (!keep) this._kill(peer);
        v instanceof Error ? reject(v) : resolve(v);
      };
      const timer = setTimeout(() => settle('timeout'), timeout);
      peer.on('error', e => settle(e.type === 'peer-unavailable' ? 'timeout' : e));
      peer.on('open', () => {
        if (conn) return;
        conn = peer.connect(id, { serialization: 'raw', reliable: false });
        conn.on('open', () => this._send(conn, probe ? { t: 'probe' } : { t: 'hi', ...this.me }));
        conn.on('error', () => settle('timeout'));
        conn.on('data', data => {
          if (settled) { if (epoch === this._epoch && this._conn === conn) this._fromHost(data); return; }
          const m = parse(data); if (!m) return;
          if (m.t === 'full') return settle('full');
          if (m.t === 'alive') return settle('ok');
          if (m.t !== 'roster' || probe) return;
          if (epoch !== this._epoch) return settle('timeout');
          this._conn = conn; this._heard = Date.now(); this._rosterVersion = -1;
          settle('ok', true);
          this._fromHost(data);
        });
        conn.on('close', () => { settle('timeout'); if (this._conn === conn) this._hostLost(epoch); });
      });
    });
  }

  // ---------------------------------------------------------------- hosting

  _becomeHost(peer, code, slot, epoch) {
    this.isHost = true; this._clients.clear(); this._slot = 0; this._version = 0; this._dirty = false; this._heard = Date.now();
    this.me.slot = 0;
    this._listen(peer, epoch);
    if (slot) this._reclaimMain(code, epoch);
  }

  _listen(peer, epoch) {
    peer.on('connection', conn => {
      if (epoch !== this._epoch) return conn.close();
      const client = { conn, player: null, seen: Date.now(), budget: 60 };
      conn.on('data', d => { if (epoch === this._epoch) this._fromClient(client, d); });
      conn.on('close', () => { if (epoch === this._epoch) this._clientGone(client); });
      conn.on('error', () => { if (epoch === this._epoch) this._clientGone(client); });
      setTimeout(() => { if (!client.player) conn.close(); }, 15000); // never introduced itself
    });
    // Losing the broker does not drop players, but newcomers could not find the room.
    peer.on('disconnected', () => {
      const retry = () => {
        if (epoch !== this._epoch || peer.destroyed || !peer.disconnected) return;
        try { peer.reconnect(); } catch { /* retried below */ }
        setTimeout(retry, 5000);
      };
      setTimeout(retry, 1500);
    });
    peer.on('error', () => { /* reconnect loop above deals with it */ });
  }

  /** Hosting on the backup id: take over the main id when it frees up, or merge if another live host got it. */
  async _reclaimMain(code, epoch) {
    const id = this._roomId(code, 0);
    while (epoch === this._epoch) {
      await sleep(8000);
      if (epoch !== this._epoch) return;
      try {
        const peer = await this._claim(id);
        if (epoch !== this._epoch) return this._kill(peer);
        if (peer) return this._listen(peer, epoch);
        if (await this._connect(id, epoch, CONNECT_TIMEOUT, true) !== 'timeout' && epoch === this._epoch) {
          this._broadcast({ t: 'regroup' });
          await sleep(300);
          if (epoch === this._epoch) this._enter(publicIndex(code), code, true);
          return;
        }
      } catch { /* broker trouble, try again later */ }
    }
  }

  _fromClient(client, data) {
    if (client.budget-- <= 0) return; // refilled every second
    client.seen = Date.now();
    if (typeof data !== 'string') {
      const v = asView(data);
      if (!client.player || !v || v.byteLength !== REC_BYTES || v.getUint8(0) !== S_POSE) return;
      const seq = v.getUint16(1), p = client.player;
      if (p.seq !== undefined && ((seq - p.seq) & 0xffff) > 0x8000) return;
      p.seq = seq; p.pose = unpackPose(v, 3); p.fresh = true; this._dirty = true;
      this._emit('pose', { player: p, pose: p.pose });
      this._flush();
      return;
    }
    const m = parse(data); if (!m) return;
    if (m.t === 'probe') return this._send(client.conn, { t: 'alive' });
    if (m.t === 'bye') return this._clientGone(client);
    if (m.t === 'act') { if (client.player) this._emit('act', { uid: client.player.uid, data: m.data }); return; }
    if (m.t !== 'hi' || typeof m.uid !== 'string') return;
    if (client.player) {
      Object.assign(client.player, { name: cleanName(m.name), color: cleanColor(m.color) });
      this._emit('profile', client.player);
      return this._sendRoster();
    }
    const id = m.uid.slice(0, 24);
    if (id === this.me.uid) return client.conn.close();
    for (const c of [...this._clients.values()]) if (c.player.uid === id) this._clientGone(c, true); // same player on a new connection
    if (this._clients.size >= MAX_PLAYERS - 1) {
      this._send(client.conn, { t: 'full' });
      setTimeout(() => client.conn.close(), 1000);
      return;
    }
    const used = new Set([...this._clients.keys()]);
    let slot = 1; while (used.has(slot)) slot++;
    client.player = this._upsert({ uid: id, name: m.name, color: m.color, slot, seq: undefined });
    this._clients.set(slot, client);
    this._sendRoster(); this._changed();
  }

  _clientGone(client, keep = false) {
    const p = client.player;
    if (p && this._clients.get(p.slot) === client) {
      this._clients.delete(p.slot);
      if (!keep) { this._drop(p.uid); this._sendRoster(); }
    }
    client.player = null;
    setTimeout(() => client.conn.close(), 0);
  }

  _sendRoster() {
    if (!this.isHost) return;
    const players = [this.me, ...[...this._clients.values()].map(c => c.player)].map(({ uid, name, color, slot }) => ({ uid, name, color, slot }));
    if (this.game && this.clock) this.game.left = this.clock(); // milliseconds, because clocks differ between devices
    this._broadcast({ t: 'roster', v: ++this._version, players, mode: this.mode, game: this.game });
  }
  _broadcast(m) { for (const c of this._clients.values()) this._send(c.conn, m); }

  /** Send everyone the newest poses. Runs from the timer and from incoming data, because hidden tabs throttle timers. */
  _flush(force = false) {
    const now = Date.now();
    if (!this.isHost || (!force && now - (this._flushed || 0) < TICK - 5)) return;
    this._flushed = now;
    const recs = [];
    if (this._pose) recs.push({ slot: 0, seq: this._seq = (this._seq + 1) & 0xffff, pose: this._pose });
    for (const c of this._clients.values()) if (c.player.fresh) { recs.push(c.player); c.player.fresh = false; }
    const buf = new ArrayBuffer(1 + recs.length * REC_BYTES), v = new DataView(buf);
    v.setUint8(0, S_POSE);
    recs.forEach((r, i) => { const at = 1 + i * REC_BYTES; v.setUint8(at, r.slot); v.setUint16(at + 1, r.seq); packPose(v, at + 3, r.pose); });
    for (const c of this._clients.values()) this._sendBinary(c.conn, buf);
  }

  // ---------------------------------------------------------------- client side

  _fromHost(data) {
    this._heard = Date.now();
    if (typeof data !== 'string') {
      const v = asView(data);
      if (!v || v.byteLength < 1 || v.getUint8(0) !== S_POSE || (v.byteLength - 1) % REC_BYTES) return;
      for (let at = 1; at < v.byteLength; at += REC_BYTES) {
        const slot = v.getUint8(at), seq = v.getUint16(at + 1), p = this._slots?.get(slot);
        if (!p || (p.seq !== undefined && ((seq - p.seq) & 0xffff) > 0x8000)) continue;
        p.seq = seq; p.pose = unpackPose(v, at + 3);
        this._emit('pose', { player: p, pose: p.pose });
      }
      return;
    }
    const m = parse(data); if (!m) return;
    if (m.t === 'regroup' || m.t === 'bye') return this._hostLost(this._epoch, m.t === 'regroup');
    if (m.t !== 'roster' || !Array.isArray(m.players) || !(m.v > this._rosterVersion)) return;
    this._rosterVersion = m.v;
    const list = m.players.slice(0, MAX_PLAYERS).filter(p => p && typeof p.uid === 'string');
    this._order = list.map(p => p.uid);
    if (!this.isPublic && Object.hasOwn(PUBLIC, m.mode)) this.mode = m.mode;
    const g = m.game;
    const ids = l => Array.isArray(l) ? l.filter(u => typeof u === 'string').slice(0, MAX_PLAYERS) : [], id = u => typeof u === 'string' ? u.slice(0, 24) : '';
    this.game = g && ['wait', 'tag', 'infection', 'hunt', 'over'].includes(g.rule)
      ? { rule: g.rule, it: ids(g.it), dead: ids(g.dead), held: id(g.held), ripped: id(g.ripped), won: id(g.won), rips: g.rips | 0, left: Math.min(600000, Math.max(0, +g.left || 0)) } : null;
    if (this.game) this.gameEnds = Date.now() + this.game.left;
    this._slots = new Map();
    for (const p of list) if (p.uid !== this.me.uid) this._slots.set(p.slot, this._upsert(p));
    for (const p of [...this.players.values()]) if (p.confirmed && !this._order.includes(p.uid)) this._drop(p.uid);
    this._changed();
  }

  async _hostLost(epoch, hostStays = false) {
    if (epoch !== this._epoch || !this._conn) return;
    const { code } = this, rank = Math.max(0, (this._order || []).indexOf(this.me.uid) - 1);
    const next = ++this._epoch;
    if (!hostStays && this._order) this._drop(this._order[0]);
    this._teardown();
    for (const p of this.players.values()) { p.confirmed = false; p.seq = undefined; }
    this._status('joining', code, this.isPublic, 'FINDING NEW HOST');
    await sleep(150 + rank * 300); // the longest-standing player gets first go at hosting
    if (next === this._epoch) this._enter(publicIndex(code), code, true);
  }

  // ---------------------------------------------------------------- shared

  _tick() {
    const now = Date.now(), gap = now - (this._ticked || now); this._ticked = now;
    if (this.state !== 'online') return;
    if (gap > CLIENT_SILENT + 2000) return this._enter(publicIndex(this.code), this.code, true); // device slept; the room moved on without us
    if (this.isHost) {
      if (now - (this._refilled || 0) > 1000) { this._refilled = now; for (const c of this._clients.values()) c.budget = 60; }
      for (const c of [...this._clients.values()]) if (now - c.seen > CLIENT_SILENT) this._clientGone(c);
      return this._flush();
    }
    if (now - this._heard > HOST_SILENT && gap < 2000) return this._hostLost(this._epoch);
    if (this._pose && this._conn) {
      const buf = new ArrayBuffer(REC_BYTES), v = new DataView(buf);
      v.setUint8(0, S_POSE); v.setUint16(1, this._seq = (this._seq + 1) & 0xffff); packPose(v, 3, this._pose);
      this._sendBinary(this._conn, buf);
    }
  }

  _upsert({ uid, name, color, slot, ...rest }) {
    let p = this.players.get(uid); const isNew = !p;
    if (isNew) this.players.set(uid, p = { uid });
    Object.assign(p, { name: cleanName(name), color: cleanColor(color), slot: slot & 255, confirmed: true }, rest);
    this._emit(isNew ? 'join' : 'profile', p);
    return p;
  }
  _drop(uid) { const p = this.players.get(uid); if (p) { this.players.delete(uid); this._emit('leave', p); this._changed(); } }
  _dropAll() { for (const k of [...this.players.keys()]) this._drop(k); }

  _send(conn, m) { if (conn?.open) try { conn.send(JSON.stringify(m)); } catch { /* closing */ } }
  _sendBinary(conn, buf) { if (conn?.open && conn.dataChannel?.bufferedAmount < 65536) try { conn.send(buf); } catch { /* closing */ } }

  _teardown() {
    const bye = { t: 'bye' };
    if (this.isHost) this._broadcast(bye); else this._send(this._conn, bye);
    this._conn = null; this._clients.clear(); this.isHost = false; this._slots = null;
    const old = [...this._peers]; this._peers.clear();
    // Free the room id at once, but leave a moment for the goodbye to go out.
    for (const p of old) { try { p.disconnect(); } catch { /* already */ } setTimeout(() => { try { p.destroy(); } catch { /* already */ } }, 200); }
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  _status(state, code, isPublic, message) { Object.assign(this, { state, code, isPublic, message }); this._changed(); }
  _changed() { this._emit('status', { state: this.state, code: this.code, isPublic: this.isPublic, count: this.count, mode: this.mode, message: this.message }); }
}

function parse(data) {
  if (typeof data !== 'string' || data.length > 8192) return null;
  try { const m = JSON.parse(data); return m && typeof m === 'object' ? m : null; } catch { return null; }
}
const asView = d => d instanceof ArrayBuffer ? new DataView(d) : ArrayBuffer.isView(d) ? new DataView(d.buffer, d.byteOffset, d.byteLength) : null;
