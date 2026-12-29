// Settings, profile and saved worlds, kept in this browser.
import { DEFAULT_AVATAR } from '../shared/constants.js';
import { cleanAvatar, cleanWorld, isObj } from '../shared/validate.js';

const read = (k) => { try { return JSON.parse(localStorage.getItem('idleblox.' + k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem('idleblox.' + k, JSON.stringify(v)); return true; } catch { return false; } };

const DEFAULTS = { master: 0.8, music: 0.45, sfx: 0.8, sens: 1, invert: false, fov: 70, quality: 'auto', names: true, fps: false, server: '' };
const saved = read('settings');
export const settings = { ...DEFAULTS };
for (const k of Object.keys(DEFAULTS)) if (isObj(saved) && typeof saved[k] === typeof DEFAULTS[k]) settings[k] = saved[k];
export const saveSettings = () => write('settings', settings);

const p = read('profile');
export const profile = {
  name: typeof p?.name === 'string' ? p.name.slice(0, 16) : 'Player' + Math.floor(100 + Math.random() * 900),
  avatar: cleanAvatar(p?.avatar || DEFAULT_AVATAR),
};
export const hooks = { profileSaved: null };       // set by cloud.js
export const saveProfile = () => { const ok = write('profile', profile); hooks.profileSaved?.(); return ok; };

const list = () => { const w = read('worlds'); return Array.isArray(w) ? w.filter((x) => isObj(x) && typeof x.id === 'string' && cleanWorld(x)) : []; };
export const worlds = {
  list: () => list().sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)),
  get: (id) => list().find((w) => w.id === id),
  /** Returns the id, or null when the browser refused to store it. */
  save(world, id) {
    const w = cleanWorld(world);
    if (!w) return null;
    id ||= Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return write('worlds', [...list().filter((x) => x.id !== id), { ...w, id, savedAt: Date.now() }]) ? id : null;
  },
  remove: (id) => write('worlds', list().filter((w) => w.id !== id)),
};

export const recent = {
  list: () => { const r = read('recent'); return Array.isArray(r) ? r.filter((k) => typeof k === 'string') : []; },
  add: (k) => write('recent', [k, ...recent.list().filter((x) => x !== k)].slice(0, 12)),
};

// Lets a refresh or dropped connection return to the same player. Per tab.
export const session = {
  get: () => { try { return JSON.parse(sessionStorage.getItem('idleblox.session')) || {}; } catch { return {}; } },
  set: (v) => { try { sessionStorage.setItem('idleblox.session', JSON.stringify(v)); } catch { /* private mode */ } },
};
