// Clothing textures, 512 x 256, drawn in four columns: front, back, arm (or leg side), torso side.
import * as THREE from 'three';
import { AVATAR } from '../../shared/constants.js';

const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const cache = new Map();

function drawTop(g, style, c, skin) {
  const R = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); }, dark = shade(c, -0.22), light = shade(c, 0.3), white = '#f4f5f8';
  R(0, 0, 512, 256, c);
  const hands = (y, cuff) => { R(256, y, 128, 256 - y, skin); if (cuff) R(256, y - 14, 128, 14, cuff); };
  if (style === 'plain') { hands(112, dark); for (const x of [0, 128]) { g.fillStyle = skin; g.beginPath(); g.ellipse(x + 64, 0, 30, x ? 10 : 20, 0, 0, 7); g.fill(); g.strokeStyle = dark; g.lineWidth = 5; g.stroke(); } }
  if (style === 'hoodie') {
    hands(218, dark); R(0, 236, 256, 20, dark); R(384, 236, 128, 20, dark);
    g.fillStyle = dark; g.beginPath(); g.moveTo(24, 0); g.quadraticCurveTo(64, 62, 104, 0); g.fill(); g.fillStyle = skin; g.beginPath(); g.ellipse(64, 0, 22, 14, 0, 0, 7); g.fill();
    g.beginPath(); g.fillStyle = dark; g.ellipse(192, 6, 48, 46, 0, 0, 7); g.fill();
    g.strokeStyle = white; g.lineWidth = 4; g.lineCap = 'round'; for (const x of [50, 78]) { g.beginPath(); g.moveTo(x, 30); g.lineTo(x, 78); g.stroke(); }
    g.fillStyle = shade(c, -0.1); g.strokeStyle = dark; g.beginPath(); g.moveTo(34, 160); g.lineTo(94, 160); g.lineTo(112, 214); g.lineTo(16, 214); g.closePath(); g.fill(); g.stroke();
  }
  if (style === 'jacket') {
    hands(220, dark); R(44, 0, 40, 256, white); g.fillStyle = skin; g.beginPath(); g.ellipse(64, 0, 20, 16, 0, 0, 7); g.fill();
    g.fillStyle = dark; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(64 + s * 20, 0); g.lineTo(64 + s * 46, 0); g.lineTo(64 + s * 22, 66); g.closePath(); g.fill(); R(s < 0 ? 40 : 84, 60, 4, 196, dark); R(64 + s * 42 - 12, 156, 24, 5, dark); }
    R(0, 240, 44, 16, dark); R(84, 240, 172, 16, dark); R(384, 240, 128, 16, dark); R(128, 0, 128, 14, dark);
  }
  if (style === 'stripes') { for (let y = 26; y < 256; y += 44) R(0, y, 512, 20, white); hands(126, dark); for (const x of [0, 128]) { g.fillStyle = skin; g.beginPath(); g.ellipse(x + 64, 0, 28, 12, 0, 0, 7); g.fill(); } }
  if (style === 'varsity') {
    R(256, 0, 128, 256, white); hands(220, c); for (const y of [230, 244]) { R(0, y, 256, 5, white); R(384, y, 128, 5, white); }
    R(62, 0, 4, 256, dark); for (let y = 24; y < 220; y += 34) { g.fillStyle = white; g.beginPath(); g.arc(64, y, 5, 0, 7); g.fill(); }
    g.font = '700 44px Fredoka, sans-serif'; g.fillStyle = white; g.textAlign = 'center'; g.fillText('B', 96, 76); g.font = '700 84px Fredoka, sans-serif'; g.fillText('B', 192, 130);
  }
  if (style === 'overalls') {
    R(0, 0, 512, 256, white); hands(112, '#d9dce5'); R(0, 128, 256, 128, c); R(384, 128, 128, 128, c); R(24, 76, 80, 60, c);
    for (const x of [22, 88, 150, 216]) R(x, 0, 18, 130, c); R(38, 92, 52, 34, dark); R(42, 96, 44, 28, c); for (const x of [31, 97]) { g.fillStyle = '#ffc93c'; g.beginPath(); g.arc(x, 84, 6, 0, 7); g.fill(); } R(0, 180, 256, 4, light); R(384, 180, 128, 4, light);
  }
  const s = g.createLinearGradient(0, 0, 0, 256); s.addColorStop(0, 'rgba(255,255,255,.06)'); s.addColorStop(1, 'rgba(10,14,40,.13)'); R(0, 0, 512, 256, s);
}
function drawBottom(g, style, c, skin) {
  const R = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); }, dark = shade(c, -0.25), light = shade(c, 0.32);
  R(0, 0, 512, 256, c);
  if (style === 'jeans') { for (const x of [0, 128]) { R(x + 61, 0, 6, 256, dark); for (const q of [14, 112]) R(x + q, 0, 2, 256, light); } R(256 + 62, 0, 4, 256, light); R(0, 206, 384, 16, light); for (const x of [140, 206]) { R(x, 30, 38, 42, dark); R(x + 3, 33, 32, 36, c); } g.strokeStyle = light; g.lineWidth = 3; for (const x of [16, 112]) { g.beginPath(); g.arc(x, 0, 30, 0, Math.PI); g.stroke(); } g.globalAlpha = 0.09; R(18, 90, 30, 60, '#fff'); R(80, 90, 30, 60, '#fff'); g.globalAlpha = 1; }
  if (style === 'shorts') { R(0, 118, 384, 138, skin); R(0, 108, 384, 10, dark); R(256, 0, 20, 108, light); R(0, 190, 384, 66, '#f4f5f8'); }
  if (style === 'joggers') { R(300, 0, 14, 256, '#f4f5f8'); R(326, 0, 14, 256, '#f4f5f8'); R(0, 206, 384, 18, dark); g.strokeStyle = '#f4f5f8'; g.lineWidth = 4; for (const x of [56, 72]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 34); g.stroke(); } }
}

/** picture is an already decoded image laid over the base colour, or null. */
export function clothMaterial(part, style, color, skin, picture, key) {
  const id = [part, style, color, skin, key].join('|');
  const hit = cache.get(id);
  if (hit) { cache.delete(id); cache.set(id, hit); return hit; }
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 512; c.height = 256;
  (part === 'top' ? drawTop : drawBottom)(g, picture ? 'plain' : style, AVATAR.cloth[color], AVATAR.skin[skin]);
  if (picture) g.drawImage(picture, 0, 0, 512, 256);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const m = new THREE.MeshLambertMaterial({ map });
  cache.set(id, m);
  if (cache.size > 120) { const [k, old] = cache.entries().next().value; cache.delete(k); old.map.dispose(); old.dispose(); }
  return m;
}
