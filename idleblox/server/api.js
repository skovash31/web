// HTTP API for browsing and uploading community content.
import express from 'express';
import { Bucket, cleanItem, cleanText, cleanChat, cleanName, cleanWorld, isObj, pngBytes } from '../shared/validate.js';

export function catalogApi({ store, origins, addressOf, manager }) {
  const api = express.Router(), buckets = new Map();
  const limited = (req, name, rate, burst) => {
    const k = name + '|' + (addressOf(req) || 'proxy');
    if (buckets.size > 5000) buckets.clear();
    if (!buckets.has(k)) buckets.set(k, new Bucket(rate, burst));
    return !buckets.get(k).take(Date.now());
  };
  api.use((req, res, next) => {
    const o = req.headers.origin;
    if (!origins.length) res.set('Access-Control-Allow-Origin', '*');
    else if (origins.includes(o)) res.set({ 'Access-Control-Allow-Origin': o, Vary: 'Origin' });
    res.set({ 'Access-Control-Allow-Headers': 'content-type, x-creator-key', 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    // Uploads must be JSON, which browsers never send cross-site without the check above.
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ error: 'Send JSON.' });
    next();
  });
  api.get('/catalog', (_q, res) => {
    const c = store.catalog(), live = manager.liveCounts();
    for (const m of c.maps) m.players = live['c:' + m.id] || 0;
    res.set('Cache-Control', 'no-store').json({ ...c, live });
  });
  const KIND = { maps: 1, items: 1 };
  api.param('kind', (_q, res, next, k) => (KIND[k] ? next() : res.sendStatus(404)));

  api.get('/:kind/:id', (req, res) => {
    const e = store.get(req.params.kind, req.params.id);
    if (!e) return res.status(404).json({ error: 'That upload is no longer available.' });
    const { id, name, by, about, world, kind, data } = e;
    res.set('Cache-Control', 'public, max-age=300').json(req.params.kind === 'maps' ? { id, name, by, about, world } : { id, name, by, kind, data });
  });
  api.get('/:kind/:id/thumb.png', (req, res) => {
    const e = store.get(req.params.kind, req.params.id);
    if (!e) return res.sendStatus(404);
    res.set({ 'Cache-Control': 'public, max-age=86400', 'Content-Security-Policy': "default-src 'none'" }).type('png').send(Buffer.from(e.thumb, 'base64'));
  });

  api.post('/:kind', express.json({ limit: '700kb' }), (req, res) => {
    const b = req.body, kind = req.params.kind;
    if (limited(req, 'upload', 12 / 3600, 12)) return res.status(429).json({ error: 'You have uploaded a lot recently. Try again later.' });
    if (!isObj(b) || typeof b.secret !== 'string' || b.secret.length < 20 || b.secret.length > 100) return res.status(400).json({ error: 'Bad request.' });
    if (!pngBytes(b.thumb, 480, 252, 260_000)) return res.status(400).json({ error: 'The preview picture is not valid.' });
    const name = cleanChat(b.name, 32), by = cleanName(b.by);
    if (!name) return res.status(400).json({ error: 'Give it a name.' });
    let data;
    if (kind === 'maps') {
      const world = cleanWorld(b.world);
      if (!world) return res.status(400).json({ error: 'That map is not valid.' });
      if (!world.blocks.length) return res.status(400).json({ error: 'Place some blocks before publishing.' });
      data = { name, by, about: cleanChat(cleanText(b.about, 200), 200), world: { ...world, name }, thumb: b.thumb };
    } else {
      const item = cleanItem(b);
      if (!item) return res.status(400).json({ error: 'That item is not valid.' });
      data = { name, by, ...item, thumb: b.thumb };
    }
    const e = store.add(kind, data, b.secret);
    return e ? res.status(201).json({ id: e.id }) : res.status(507).json({ error: 'This server has no room for more uploads.' });
  });
  api.delete('/:kind/:id', (req, res) => {
    if (limited(req, 'delete', 0.5, 20)) return res.sendStatus(429);
    return store.remove(req.params.kind, req.params.id, req.headers['x-creator-key']) ? res.json({ ok: true }) : res.status(403).json({ error: 'Only the person who uploaded this can delete it.' });
  });
  api.post('/:kind/:id/report', (req, res) => {
    if (!limited(req, 'report', 0.05, 8)) { const who = addressOf(req); if (who) store.report(req.params.kind, req.params.id, who); else console.warn(`Report (address unknown): ${req.params.kind}/${req.params.id}`); }
    res.json({ ok: true });
  });
  api.use((err, _q, res, _n) => { res.status(err.status || 500).json({ error: err.status === 413 ? 'That upload is too large.' : 'The server could not read that upload.' }); });
  return api;
}
