// Everything that arrives from another machine or a file passes through here.
import { AVATAR, DEFAULT_AVATAR, SKIES, GRAVITIES, BUILD_MODES, MAX_BLOCKS, MAX_PLAYERS } from './constants.js';
import { BLOCKS, PALETTE, cellKey } from './blocks.js';
import { World } from './world.js';
import { MAP_INFO } from './maps.js';

export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
const pick = (v, list, d) => (list.includes(v) ? v : d);

// Control characters, zero-width characters and text-direction overrides.
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028-\u202f\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\ufff0-\uffff]/g;
export function cleanText(v, max) {
  if (typeof v !== 'string') return '';
  const s = v.slice(0, max * 8).normalize('NFC').replace(HIDDEN, ' ').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, max).join('').trim();
}
const BAD = /\b(f+u+c+k+\w*|s+h+i+t+\w*|b+i+t+c+h+\w*|c+u+n+t+\w*|n+i+g+g+\w*|f+a+g+(g+o+t+)?s?|r+a+p+e+\w*|w+h+o+r+e+\w*|a+s+s+h+o+l+e+\w*)\b/gi;
export const cleanChat = (v, max) => cleanText(v, max).replace(BAD, (m) => '*'.repeat(m.length));
export const cleanName = (v) => cleanChat(v, 16).replace(/[<>]/g, '') || 'Guest';

// A worn upload is 'S<server id>' or 'L<id in this browser>'. Servers only accept the first.
export const ITEM_REF = /^(S[a-f0-9]{24}|L[a-z0-9]{6,20})$/;
export function cleanAvatar(a) {
  if (!isObj(a)) a = {};
  const D = DEFAULT_AVATAR, c = AVATAR.cloth.length - 1;
  return {
    skin: int(a.skin, 0, AVATAR.skin.length - 1, D.skin),
    shirt: int(a.shirt, 0, c, D.shirt), pants: int(a.pants, 0, c, D.pants), shoes: int(a.shoes, 0, c, D.shoes),
    top: pick(a.top, AVATAR.top, D.top), bottom: pick(a.bottom, AVATAR.bottom, D.bottom),
    hair: pick(a.hair, AVATAR.hair, D.hair), hairColor: int(a.hairColor, 0, c, D.hairColor),
    hat: pick(a.hat, AVATAR.hat, D.hat), hatColor: int(a.hatColor, 0, c, D.hatColor),
    face: pick(a.face, AVATAR.face, D.face),
    back: pick(a.back, AVATAR.back, D.back), backColor: int(a.backColor, 0, c, D.backColor),
    worn: Object.fromEntries(ITEM_KINDS.filter((k) => isObj(a.worn) && typeof a.worn[k] === 'string' && ITEM_REF.test(a.worn[k])).map((k) => [k, a.worn[k]])),
  };
}

export function cleanSettings(v, base = {}) {
  if (!isObj(v)) v = {};
  return {
    name: (v.name !== undefined && cleanChat(v.name, 32)) || base.name || 'Untitled room',
    isPublic: typeof v.isPublic === 'boolean' ? v.isPublic : base.isPublic ?? false,
    build: pick(v.build, BUILD_MODES, base.build || 'everyone'),
    maxPlayers: int(v.maxPlayers, 1, MAX_PLAYERS, base.maxPlayers || 8),
    sky: pick(v.sky, SKIES, base.sky || 'day'),
    gravity: pick(v.gravity, Object.keys(GRAVITIES), base.gravity || 'normal'),
  };
}

export function validCell(x, y, z, t, c) {
  return Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && World.inBounds(x, y, z)
    && Number.isInteger(t) && t >= -1 && t < BLOCKS.length && Number.isInteger(c) && c >= 0 && c < PALETTE.length;
}

/** Returns a safe copy of a saved world, or null when it is not a world at all. */
export function cleanWorld(w) {
  if (!isObj(w) || !MAP_INFO.some((m) => m.id === w.map) || !Array.isArray(w.blocks) || w.blocks.length % 5 || w.blocks.length > MAX_BLOCKS * 5) return null;
  const blocks = [], seen = new Set();
  for (let i = 0; i < w.blocks.length; i += 5) {
    const [x, y, z, t, c] = w.blocks.slice(i, i + 5);
    if (!validCell(x, y, z, t, c) || t < 0) return null;
    const k = cellKey(x, y, z);
    if (!seen.has(k)) { seen.add(k); blocks.push(x, y, z, t, c); }
  }
  const s = cleanSettings(w);
  return { v: 1, name: cleanChat(w.name, 32) || 'Untitled world', map: w.map, sky: s.sky, gravity: s.gravity, mode: w.mode === 'swords' ? 'swords' : 'adventure', blocks };
}

/** Token bucket: allows bursts, then `rate` per second. */
export class Bucket {
  constructor(rate, burst) { this.rate = rate; this.burst = burst; this.n = burst; this.at = 0; }
  take(now, cost = 1) {
    this.n = Math.min(this.burst, this.n + ((now - (this.at || now)) / 1000) * this.rate);
    this.at = now;
    if (this.n < cost) return false;
    this.n -= cost;
    return true;
  }
}

// ---- avatar items -------------------------------------------------------
export const ITEM_KINDS = ['shirt', 'pants', 'face', 'hat'];
export const HAT_MAX_TRIS = 1500, HAT_RANGE = 1600;       // thousandths of a unit
const itemSize = { shirt: [512, 256], pants: [512, 256], face: [128, 128] };
const CHUNKS = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'sRGB', 'gAMA', 'cHRM', 'pHYs', 'sBIT', 'cICP']);

/** Decodes base64 and confirms it really is a plain PNG of exactly w by h. */
export function pngBytes(b64, w, h, max = 400_000) {
  if (typeof b64 !== 'string' || b64.length > max || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  let s;
  try { s = atob(b64); } catch { return null; }
  const u32 = (i) => ((s.charCodeAt(i) << 24) | (s.charCodeAt(i + 1) << 16) | (s.charCodeAt(i + 2) << 8) | s.charCodeAt(i + 3)) >>> 0;
  if (!s.startsWith('\x89PNG\r\n\x1a\n') || s.slice(12, 16) !== 'IHDR' || u32(16) !== w || u32(20) !== h) return null;
  let i = 8, type = '';
  while (i + 12 <= s.length && type !== 'IEND') { type = s.slice(i + 4, i + 8); if (!CHUNKS.has(type)) return null; i += 12 + u32(i); }
  return type === 'IEND' && i === s.length ? s : null;
}

/** An item is {kind, data}: a base64 PNG, or for hats {p: ints, c: colours} triangles. */
export function cleanItem(v) {
  if (!isObj(v) || !ITEM_KINDS.includes(v.kind)) return null;
  if (v.kind !== 'hat') return pngBytes(v.data, ...itemSize[v.kind]) ? { kind: v.kind, data: v.data } : null;
  const d = v.data;
  if (!isObj(d) || !Array.isArray(d.p) || !Array.isArray(d.c) || !d.c.length || d.c.length > HAT_MAX_TRIS || d.p.length !== d.c.length * 9) return null;
  if (!d.p.every((n) => Number.isInteger(n) && Math.abs(n) <= HAT_RANGE) || !d.c.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffffff)) return null;
  return { kind: 'hat', data: { p: [...d.p], c: [...d.c] } };
}
