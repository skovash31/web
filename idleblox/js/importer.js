// Turns files people pick into safe, compact game data. Pictures are redrawn to
// fixed-size PNGs and 3D models are reduced to plain coloured triangles, so the
// original file is never shared with anyone.
import * as THREE from 'three';
import { PALETTE } from '../shared/blocks.js';
import { HAT_MAX_TRIS, HAT_RANGE } from '../shared/validate.js';
import { MAX_BLOCKS } from '../shared/constants.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const toB64 = (c) => c.toDataURL('image/png').split(',')[1];

async function bitmap(file) {
  if (file.size > 12e6) throw new Error('That picture is too large. The limit is 12 MB.');
  let b;
  try { b = await createImageBitmap(file); } catch { throw new Error('That file is not a picture this browser can read. Use PNG or JPG.'); }
  if (b.width > 6000 || b.height > 6000) throw new Error('That picture is too large. The limit is 6000 pixels.');
  return b;
}
/** Clothing: a 2:1 picture is treated as a filled-in template, anything else becomes a print. */
export async function clothImage(file, kind) {
  const b = await bitmap(file), c = canvas(512, 256), g = c.getContext('2d'), r = b.width / b.height;
  if (Math.abs(r - 2) < 0.04) g.drawImage(b, 0, 0, 512, 256);
  else if (kind === 'shirt') { const w = Math.min(100, 118 * r * 1.05), h = w / r / 1.05; g.drawImage(b, 64 - w / 2, 92 - h / 2, w, h); }
  else for (const x of [0, 128, 256]) { const s = Math.max(128 / b.width, 256 / b.height); g.save(); g.beginPath(); g.rect(x, 0, 128, 256); g.clip(); g.drawImage(b, x + 64 - (b.width * s) / 2, 128 - (b.height * s) / 2, b.width * s, b.height * s); g.restore(); }
  return toB64(c);
}
export async function faceImage(file) {
  const b = await bitmap(file), c = canvas(128, 128), s = Math.min(128 / b.width, 128 / b.height);
  c.getContext('2d').drawImage(b, 64 - (b.width * s) / 2, 64 - (b.height * s) / 2, b.width * s, b.height * s);
  return toB64(c);
}
export function clothTemplate(kind) {
  const c = canvas(1024, 512), g = c.getContext('2d'), names = kind === 'shirt' ? ['FRONT', 'BACK', 'ARMS', 'SIDES'] : ['FRONT', 'BACK', 'LEG SIDES', 'unused'];
  names.forEach((n, i) => {
    g.fillStyle = ['#ff8a7f', '#7fc4ff', '#a5e887', '#d9dbe3'][i]; g.fillRect(i * 256, 0, 256, 512);
    g.strokeStyle = '#1d2440'; g.lineWidth = 4; g.strokeRect(i * 256 + 2, 2, 252, 508);
    if (kind === 'pants' && i < 2) { g.setLineDash([12, 10]); g.beginPath(); g.moveTo(i * 256 + 128, 0); g.lineTo(i * 256 + 128, 512); g.stroke(); g.setLineDash([]); }
    g.fillStyle = '#1d2440'; g.font = '700 34px Fredoka, sans-serif'; g.textAlign = 'center'; g.fillText(n, i * 256 + 128, 260);
  });
  return c.toDataURL('image/png');
}

// ---- GLB ----
/** Reads a self-contained .glb into [{a, b, c, color}] triangles. Never loads anything from the network. */
export async function readGlb(file, maxTris = 200000) {
  const bad = (m) => { throw new Error(m); };
  if (file.size > 25e6) bad('That model is too large. The limit is 25 MB.');
  const buf = await file.arrayBuffer(), v = new DataView(buf);
  if (buf.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67 || v.getUint32(4, true) !== 2) bad('That is not a GLB file. Export your model as .glb (glTF binary).');
  let json, bin = null;
  for (let o = 12; o + 8 <= buf.byteLength;) { const n = v.getUint32(o, true), t = v.getUint32(o + 4, true); if (o + 8 + n > buf.byteLength) bad('That GLB file is cut off.'); if (t === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o + 8, n))); else if (t === 0x004e4942 && !bin) bin = { at: o + 8, n }; o += 8 + n; }
  if (!json || !bin) bad('That GLB file has no geometry in it.');
  if ((json.extensionsRequired || []).some((e) => /draco|meshopt|quantization/i.test(e))) bad('That model is compressed. Export it again with compression turned off.');

  const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, GET = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }, DIM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const accessor = (i) => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], dim = DIM[a.type], sz = SIZE[a.componentType];
    if (!bv || bv.buffer || !dim || !sz || a.count > 2e6) bad('That model uses features IdleBlox cannot read.');
    const at = bin.at + (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || dim * sz, scale = a.normalized ? { 5121: 255, 5123: 65535 }[a.componentType] || 1 : 1;
    return { n: a.count, get: (k, d) => v[GET[a.componentType]](at + k * stride + d * sz, true) / scale };
  };
  const pictures = await Promise.all((json.images || []).map(async (im) => {
    if (im.bufferView === undefined) return null;
    const bv = json.bufferViews[im.bufferView];
    try { const b = await createImageBitmap(new Blob([new Uint8Array(buf, bin.at + (bv.byteOffset || 0), bv.byteLength)], { type: im.mimeType })), c = canvas(256, 256), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0, 256, 256); return g.getImageData(0, 0, 256, 256).data; } catch { return null; }
  }));
  const tris = [], col = new THREE.Color(), tex = new THREE.Color(), V = () => new THREE.Vector3();
  const visit = (ni, parent, depth) => {
    const n = json.nodes[ni];
    if (!n || depth > 64) return;
    const m = new THREE.Matrix4();
    if (n.matrix) m.fromArray(n.matrix); else m.compose(V().fromArray(n.translation || [0, 0, 0]), new THREE.Quaternion().fromArray(n.rotation || [0, 0, 0, 1]), V().fromArray(n.scale || [1, 1, 1]));
    m.premultiply(parent);
    for (const p of json.meshes?.[n.mesh]?.primitives || []) {
      if ((p.mode ?? 4) !== 4 || p.attributes.POSITION === undefined) continue;
      const pos = accessor(p.attributes.POSITION), idx = p.indices === undefined ? null : accessor(p.indices), pbr = json.materials?.[p.material]?.pbrMetallicRoughness || {};
      const picture = pictures[json.textures?.[pbr.baseColorTexture?.index]?.source], uv = picture && p.attributes.TEXCOORD_0 !== undefined ? accessor(p.attributes.TEXCOORD_0) : null, [r, g, b] = pbr.baseColorFactor || [1, 1, 1];
      const count = idx ? idx.n : pos.n;
      for (let i = 0; i + 2 < count; i += 3) {
        if (tris.length >= maxTris) bad(`That model has too many triangles. The limit is ${maxTris.toLocaleString()}.`);
        const k = [0, 1, 2].map((j) => (idx ? idx.get(i + j, 0) : i + j)), [a, bb, c] = k.map((q) => V().set(pos.get(q, 0), pos.get(q, 1), pos.get(q, 2)).applyMatrix4(m));
        if (![a, bb, c].every((q) => Number.isFinite(q.x + q.y + q.z))) continue;
        col.setRGB(r, g, b);
        if (uv) { const w = (d) => { const t = (uv.get(k[0], d) + uv.get(k[1], d) + uv.get(k[2], d)) / 3; return Math.min(255, Math.floor((t - Math.floor(t)) * 256)); }, o = (w(1) * 256 + w(0)) * 4; col.multiply(tex.setRGB(picture[o] / 255, picture[o + 1] / 255, picture[o + 2] / 255, THREE.SRGBColorSpace)); }
        tris.push({ a, b: bb, c, color: col.getHex() });
      }
    }
    for (const c of n.children || []) visit(c, m, depth + 1);
  };
  for (const i of json.scenes?.[json.scene ?? 0]?.nodes || json.nodes?.map((_, i) => i) || []) visit(i, new THREE.Matrix4(), 0);
  if (!tris.length) bad('No solid shapes were found in that model.');
  const box = new THREE.Box3();
  for (const t of tris) for (const q of [t.a, t.b, t.c]) box.expandByPoint(q);
  return { tris, box, size: box.getSize(V()), center: box.getCenter(V()) };
}

/** Fits a model onto the head. o = {size, up, forward, turn}. */
export function hatFromModel(model, o) {
  if (model.tris.length > HAT_MAX_TRIS) throw new Error(`Hats can have up to ${HAT_MAX_TRIS} triangles. This one has ${model.tris.length.toLocaleString()}. Simplify it and try again.`);
  const s = (0.5 * o.size) / Math.max(model.size.x, model.size.z, model.size.y * 0.6, 1e-6), cos = Math.cos(o.turn), sin = Math.sin(o.turn), p = [];
  const q = (n) => Math.max(-HAT_RANGE, Math.min(HAT_RANGE, Math.round(n * 1000)));
  for (const t of model.tris) for (const k of [t.a, t.b, t.c]) { const x = (k.x - model.center.x) * s, z = (k.z - model.center.z) * s; p.push(q(x * cos + z * sin), q((k.y - model.box.min.y) * s + 0.36 + o.up), q(z * cos - x * sin + o.forward)); }
  return { p, c: model.tris.map((t) => t.color) };
}

/** Rebuilds a model out of blocks. `size` is its longest side in blocks. */
export function blocksFromModel(model, size) {
  const s = size / Math.max(model.size.x, model.size.y, model.size.z, 1e-6), cells = new Map(), pal = PALETTE.map((c) => new THREE.Color(c).convertLinearToSRGB()), near = new Map(), C = new THREE.Color(), P = new THREE.Vector3();
  const color = (hex) => { if (!near.has(hex)) { C.set(hex).convertLinearToSRGB(); let best = 0, d = 9; pal.forEach((p, i) => { const e = (p.r - C.r) ** 2 + (p.g - C.g) ** 2 + (p.b - C.b) ** 2; if (e < d) { d = e; best = i; } }); near.set(hex, best); } return near.get(hex); };
  for (const t of model.tris) {
    const n = Math.min(400, Math.max(1, Math.ceil(Math.max(t.a.distanceTo(t.b), t.b.distanceTo(t.c), t.c.distanceTo(t.a)) * s * 1.6))), col = color(t.color);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, w = j / n;
      P.copy(t.a).multiplyScalar(1 - u - w).addScaledVector(t.b, u).addScaledVector(t.c, w);
      const e = 1e-3, x = Math.floor(Math.min((P.x - model.center.x) * s, size / 2 - e)), y = Math.max(0, Math.min(63, Math.floor((P.y - model.box.min.y) * s - e))), z = Math.floor((P.z - model.box.max.z) * s - e) - 5;
      cells.set(`${x},${y},${z}`, [x, y, z, 0, col]);
    }
    if (cells.size > MAX_BLOCKS) throw new Error(`At that size the model needs more than ${MAX_BLOCKS} blocks. Choose a smaller size.`);
  }
  return [...cells.values()].flat();
}
