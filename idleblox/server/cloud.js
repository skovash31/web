// Reads shared maps and items from the site's Firebase database, which anyone may read.
import { cleanChat, cleanItem, cleanWorld } from '../shared/validate.js';
import { isId } from './store.js';

const KEEP_MS = 60_000, MAX = 200;
export class Cloud {
  constructor(url = '') { this.url = url; this.cache = new Map(); }
  async #read(path) {
    const r = await fetch(`${this.url}/${path}.json`, { signal: AbortSignal.timeout(8000) });
    return r.ok ? r.json() : null;
  }
  /** Remembers each answer for a minute, so deleted uploads soon stop working here too. */
  #get(key, make) {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < KEEP_MS) return hit.value;
    if (this.cache.size >= MAX) this.cache.delete(this.cache.keys().next().value);
    const value = make().catch(() => { this.cache.delete(key); return null; });
    this.cache.delete(key); this.cache.set(key, { at: Date.now(), value });
    return value;
  }
  /** {name, world} or null */
  async map(id) {
    if (!this.url || !isId(id)) return null;
    return this.#get('m' + id, async () => {
      const [world, name] = await Promise.all([this.#read('idleBloxWorlds/' + id), this.#read(`idleBloxMaps/${id}/name`)]);
      const w = typeof world === 'string' && name ? cleanWorld(JSON.parse(world)) : null;
      return w && { name: cleanChat(name, 32) || w.name, world: w };
    });
  }
  /** The kind of a shared item, or null. Its data is checked again by every browser that shows it. */
  async itemKind(id) {
    if (!this.url || !isId(id)) return null;
    return this.#get('i' + id, async () => { const v = await this.#read('idleBloxItemData/' + id); return typeof v === 'string' ? cleanItem(JSON.parse(v))?.kind || null : null; });
  }
}
