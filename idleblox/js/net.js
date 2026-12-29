// Two interchangeable connections: LocalNet runs a room in this tab (solo play,
// works on static hosting) and SocketNet talks to a game server.
import { io } from '../vendor/socket.io.esm.min.js';
import { Room } from '../shared/room.js';
import { ITEMS } from '../shared/tycoon.js';
import { NET_HZ } from '../shared/constants.js';
import { DEFAULT_SERVER } from './config.js';
import { settings } from './storage.js';

class Emitter {
  handlers = {};
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  fire(ev, data) { this.handlers[ev]?.(data); }
}

export class LocalNet extends Emitter {
  online = false;
  start({ name, avatar, map, blocks, settings: s, mode = 'edit', game }) {
    const save = mode === 'tycoon' && !blocks ? 'idleblox.tycoon' : null;
    let ty; try { ty = cleanTycoon(JSON.parse(localStorage.getItem(save))); } catch { /* first visit */ }
    this.room = new Room({
      code: 'SOLO', map, blocks, mode, game, settings: { ...s, maxPlayers: 1, isPublic: false, build: mode === 'edit' ? 'everyone' : 'off' },
      send: (_id, ev, data) => { if (this.room) this.fire(ev, JSON.parse(JSON.stringify(data))); },
    });
    const { player, init } = this.room.addPlayer({ name, avatar, ty }, Date.now());
    this.save = () => { const t = player.ty; if (save && t) try { localStorage.setItem(save, JSON.stringify({ cash: t.cash, bank: t.bank, owned: t.owned, rebirths: t.rebirths })); } catch { /* storage full */ } };
    this.saver = setInterval(this.save, 5000);
    this.id = player.id;
    this.timer = setInterval(() => this.room.tick(Date.now()), 1000 / NET_HZ);
    return JSON.parse(JSON.stringify(init));
  }
  emit(ev, data) { this.room?.handle(this.id, ev, data, Date.now()); }
  close() { this.save?.(); clearInterval(this.timer); clearInterval(this.saver); this.room = null; this.handlers = {}; }
}

/** Solo tycoon progress from this browser, checked because anything can be in storage. */
function cleanTycoon(t) {
  const n = (v) => (Number.isFinite(v) && v >= 0 ? Math.min(v, 1e12) : 0), owned = [];
  if (!t || !Array.isArray(t.owned)) return undefined;
  for (const it of ITEMS) if (it.id !== 'rebirth' && t.owned.includes(it.id) && it.need.every((q) => owned.includes(q))) owned.push(it.id);
  return { cash: n(t.cash), bank: n(t.bank), owned, rebirths: Math.min(30, Math.floor(n(t.rebirths))) };
}

const GAME_EVENTS = ['phase', 'swing', 'hurt', 'wallet', 'plots', 'got', 'bought', 'snap', 'join', 'leave', 'host', 'chat', 'player', 'settings', 'clear', 'edit', 'denied', 'door', 'coin', 'score', 'died', 'checkpoint', 'run', 'goal'];

export class SocketNet extends Emitter {
  online = true;
  constructor(url) {
    super();
    this.url = url;
    this.socket = io(url, { transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 });
    for (const ev of GAME_EVENTS) this.socket.on(ev, (d) => this.fire(ev, d));
    this.socket.on('closed', (d) => { this.resume = null; this.fire('closed', d); });
    this.socket.on('disconnect', () => { if (this.resume) this.fire('lost'); });
    this.socket.on('connect', () => this.#rejoin());
  }
  async ask(ev, data) {
    if (!this.socket.connected) await new Promise((ok, fail) => {
      const t = setTimeout(() => { this.socket.off('connect', done); fail(new Error('Could not reach the game server.')); }, 15000);
      const done = () => { clearTimeout(t); ok(); };
      this.socket.once('connect', done);
    });
    let res;
    try { res = await this.socket.timeout(10000).emitWithAck(ev, data); } catch { throw new Error('The game server did not answer.'); }
    if (res.error) throw new Error(res.error);
    return res;
  }
  async enter(ev, req) {
    const { init } = await this.ask(ev, req);
    this.resume = { name: req.name, avatar: req.avatar, cid: req.cid, code: init.code, token: init.token };
    return init;
  }
  async #rejoin() {
    if (!this.resume) return;
    try { const { init } = await this.ask('join', this.resume); this.resume.token = init.token; this.fire('rejoined', init); }
    catch (e) { this.resume = null; this.fire('closed', { reason: e.message }); }
  }
  emit(ev, data) { if (this.socket.connected) this.socket.emit(ev, data); }
  leave() { this.resume = null; this.emit('leave'); this.handlers = {}; }
  close() { this.resume = null; this.socket.close(); this.handlers = {}; }
}

// ---- finding the server -------------------------------------------------

export function normaliseServer(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = (/^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v) ? 'http://' : 'https://') + v;
  try { return new URL(v).origin; } catch { return null; }
}
const params = new URLSearchParams(location.search);
export const linkRoom = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const linkServer = normaliseServer(params.get('server'));

export const server = { state: 'checking', url: '', lan: [], error: '', fromLink: false };

export async function findServer() {
  const chosen = linkServer || normaliseServer(settings.server) || normaliseServer(DEFAULT_SERVER);
  const url = chosen || location.origin;
  Object.assign(server, { state: 'checking', url, error: '', fromLink: Boolean(linkServer) });
  if (chosen && location.protocol === 'https:' && chosen.startsWith('http:') && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(chosen)) {
    Object.assign(server, { state: 'none', error: 'This page uses https, so the server address must start with https too.' });
    return server;
  }
  try {
    // Free hosts can take up to a minute to wake a sleeping server.
    const res = await fetch(url + '/api/info', { signal: AbortSignal.timeout(chosen ? 75000 : 5000), cache: 'no-store' });
    const info = await res.json();
    if (info.game !== 'idleblox') throw 0;
    server.state = 'ok';
    server.lan = Array.isArray(info.lan) ? info.lan : [];
  } catch {
    server.state = 'none';
    server.error = chosen ? `No game server answered at ${url}.` : 'No multiplayer server is connected to this page.';
  }
  return server;
}

export function inviteLink(code) {
  const here = location.origin + location.pathname;
  if (server.url === location.origin) {
    const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    return (local && server.lan[0] ? server.lan[0] + '/' : here) + '?room=' + code;
  }
  const known = server.url === normaliseServer(DEFAULT_SERVER);
  return `${here}?room=${code}${known ? '' : '&server=' + encodeURIComponent(server.url)}`;
}
