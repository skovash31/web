// Community maps and avatar items, one JSON file each under DATA_DIR.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LIMIT = { maps: 500, items: 2000 }, HIDE_AT = 3;
export const isId = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/.test(v);
const sha = (v) => createHash('sha256').update(String(v)).digest('hex');

export class Store {
  constructor(dir, adminKey = '') {
    this.dir = dir;
    this.adminHash = adminKey ? sha(adminKey) : '';
    this.maps = new Map(); this.items = new Map();
    for (const kind of ['maps', 'items']) {
      mkdirSync(join(dir, kind), { recursive: true });
      for (const f of readdirSync(join(dir, kind))) {
        if (!isId(f.slice(0, -5)) || !f.endsWith('.json')) continue;
        try { const e = JSON.parse(readFileSync(join(dir, kind, f), 'utf8')); this[kind].set(e.id, e); } catch (err) { console.error('Skipping unreadable upload', f, err.message); }
      }
    }
  }
  #write(kind, e) {
    const file = join(this.dir, kind, e.id + '.json');
    writeFileSync(file + '.tmp', JSON.stringify(e));
    renameSync(file + '.tmp', file);
  }
  add(kind, data, secret) {
    if (this[kind].size >= LIMIT[kind]) return null;
    const e = { id: randomBytes(12).toString('hex'), ...data, owner: sha(secret), at: Date.now(), plays: 0, reports: [], hidden: false };
    this[kind].set(e.id, e);
    this.#write(kind, e);
    return e;
  }
  get(kind, id) { const e = isId(id) ? this[kind].get(id) : null; return e && !e.hidden ? e : null; }
  may(e, secret) {
    const h = Buffer.from(sha(secret));
    return timingSafeEqual(h, Buffer.from(e.owner)) || (this.adminHash !== '' && timingSafeEqual(h, Buffer.from(this.adminHash)));
  }
  remove(kind, id, secret) {
    const e = isId(id) ? this[kind].get(id) : null;
    if (!e || typeof secret !== 'string' || !this.may(e, secret)) return false;
    this[kind].delete(id);
    rmSync(join(this.dir, kind, id + '.json'), { force: true });
    return true;
  }
  /** Hidden after several different people report it, until an admin deletes it. */
  report(kind, id, who) {
    const e = this.get(kind, id), h = sha('report:' + who).slice(0, 16);
    if (!e || e.reports.includes(h)) return;
    e.reports.push(h);
    if (e.reports.length >= HIDE_AT) { e.hidden = true; console.warn(`Hidden after ${HIDE_AT} reports: ${kind}/${id} "${e.name}"`); }
    this.#write(kind, e);
  }
  played(id) { const e = this.get('maps', id); if (e) { e.plays++; this.#write('maps', e); } }
  catalog() {
    const list = (kind, fn) => [...this[kind].values()].filter((e) => !e.hidden).sort((a, b) => b.at - a.at).map((e) => ({ id: e.id, name: e.name, by: e.by, at: e.at, ...fn(e) }));
    return { maps: list('maps', (e) => ({ about: e.about, map: e.world.map, mode: e.world.mode || 'adventure', blocks: e.world.blocks.length / 5, plays: e.plays })), items: list('items', (e) => ({ kind: e.kind })) };
  }
}
