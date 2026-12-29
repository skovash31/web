import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { RoomManager } from './rooms.js';
import { Store } from './store.js';
import { catalogApi } from './api.js';
import { Cloud } from './cloud.js';
import { CLOUD_DB } from '../shared/constants.js';

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * ALLOWED_ORIGINS: comma separated sites that may connect, e.g. "https://me.github.io".
 * Empty means any site. The server uses no cookies or logins, so that is safe.
 */
export function startServer({ port = 3000, origins = [], dataDir = root + 'data', adminKey = '', proxies = 0, cloudUrl = '' } = {}) {
  // Behind a hosting proxy every player seems to share one address. Unless the number of
  // proxies is known, treat the address as unknown so one ban never hits everybody.
  const addressOf = (req) => {
    const via = req.headers['x-forwarded-for'], own = req.socket.remoteAddress || '';
    if (via) return proxies ? via.split(',').map((s) => s.trim()).at(-proxies) || null : null;
    return own === '::1' || own.endsWith('127.0.0.1') ? null : own;
  };
  const store = new Store(dataDir, adminKey);
  const rooms = new RoomManager(store, addressOf, new Cloud(cloudUrl));
  const app = express();
  app.disable('x-powered-by');
  const lan = () => Object.values(networkInterfaces()).flat().filter((n) => n.family === 'IPv4' && !n.internal).map((n) => `http://${n.address}:${http.address().port}`);

  app.get('/api/info', (req, res) => {
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || '');
    res.set({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }).json({ game: 'idleblox', lan: local ? lan() : [] });
  });
  app.use('/api', catalogApi({ store, origins, addressOf, manager: rooms }));
  // Only the client folders are public. Server code and node_modules are not.
  for (const dir of ['css', 'js', 'shared', 'vendor']) app.use('/' + dir, express.static(root + dir));
  app.get(['/', '/index.html'], (_req, res) => res.sendFile('index.html', { root }));
  app.get('/icon.svg', (_req, res) => res.sendFile('icon.svg', { root }));

  const http = createServer(app);
  const io = new Server(http, { cors: { origin: origins.length ? origins : '*' }, maxHttpBufferSize: 400_000, pingInterval: 10_000, pingTimeout: 8_000,
    allowRequest: (req, cb) => cb(null, !origins.length || !req.headers.origin || origins.includes(req.headers.origin) || sameHost(req)) });
  io.on('connection', (s) => rooms.attach(s));
  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(port, () => resolve({ port: http.address().port, lan: lan(), rooms, close: () => { rooms.close(); return io.close(); } }));
  });
}
const sameHost = (req) => { try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; } };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const origins = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
  const port = Number(process.env.PORT) || 3000;
  try {
    const s = await startServer({ port, origins, cloudUrl: CLOUD_DB, adminKey: process.env.ADMIN_KEY || '', dataDir: process.env.DATA_DIR || root + 'data', proxies: Number(process.env.TRUST_PROXY) || 0 });
    console.log(`\n  IdleBlox is running\n\n  On this computer:   http://localhost:${s.port}`);
    for (const url of s.lan) console.log(`  On your network:    ${url}`);
    console.log('\n  Press Ctrl+C to stop.\n');
  } catch (err) {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Set PORT to another number.` : err);
    process.exit(1);
  }
}
