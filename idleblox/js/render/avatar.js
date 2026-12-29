// The player character. Its six parts follow the proportions of the project's own
// player.glb (torso 1 x 2.11 x 1, limbs 0.58 x 1.91 x 0.79, head 1 x 1 x 1, scaled by 0.375),
// rebuilt with rounded edges, drawn clothing, faces, accessories and animation.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { AVATAR } from '../../shared/constants.js';
import { clothMaterial } from './clothes.js';
import { resolveItem } from '../items.js';

const geos = new Map(), mats = new Map();
const rbox = (w, h, d, r = 0.05) => { const k = [w, h, d, r].join(); if (!geos.has(k)) geos.set(k, new RoundedBoxGeometry(w, h, d, 2, r)); return geos.get(k); };
const cyl = (a, b, h, n = 14) => { const k = ['c', a, b, h, n].join(); if (!geos.has(k)) geos.set(k, new THREE.CylinderGeometry(a, b, h, n)); return geos.get(k); };
const mat = (c) => { if (!mats.has(c)) mats.set(c, new THREE.MeshLambertMaterial({ color: c })); return mats.get(c); };
const cloth = (i) => mat(AVATAR.cloth[i]);

// Limb boxes whose UVs point at the clothing columns: 0 front, 1 back, 2 arm or leg side, 3 torso side.
function limb(w, h, d, kind, side = 0) {
  const key = ['limb', kind, side].join();
  if (geos.has(key)) return geos.get(key);
  const geo = new RoundedBoxGeometry(w, h, d, 3, 0.028), uv = geo.attributes.uv, per = uv.count / 6;
  const cols = { torso: [3, 3, 3, 3, 0, 1], arm: [2, 2, 2, 2, 2, 2], leg: [2, 2, 2, 2, 0, 1] }[kind];
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / per), cap = f === 2 || f === 3;
    let u = Math.min(1, Math.max(0, uv.getX(i))), v = Math.min(1, Math.max(0, uv.getY(i)));
    if (cap) { u = 0.5; v = f === 2 ? 0.985 : 0.015; }
    // The two legs share one front and one back picture.
    if (kind === 'leg' && f > 3) u = (u + ((side > 0) === (f === 4) ? 1 : 0)) / 2;
    uv.setXY(i, (cols[f] + 0.02 + u * 0.96) / 4, v);
  }
  geos.set(key, geo);
  return geo;
}
const pictures = new Map();
function picture(item) {      // decoded once per item
  if (!pictures.has(item)) pictures.set(item, new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = 'data:image/png;base64,' + item.data; }));
  if (pictures.size > 80) pictures.delete(pictures.keys().next().value);
  return pictures.get(item);
}
const vertexMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true });
function hatGeometry(item) {
  const { p, c } = item.data, geo = new THREE.BufferGeometry(), col = new Float32Array(c.length * 9), C = new THREE.Color();
  c.forEach((hex, i) => { C.set(hex); for (let k = 0; k < 3; k++) C.toArray(col, i * 9 + k * 3); });
  geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(p, (n) => n / 1000), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}
let serial = 0;

const faces = {};
function faceMat(kind) {
  if (faces[kind]) return faces[kind];
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 128;
  g.fillStyle = g.strokeStyle = '#1d2440'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
  const eye = (x, h = 13) => { g.beginPath(); g.ellipse(x, 52, 7.5, h, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 2.5, 47, 3, 0, 7); g.fill(); g.fillStyle = '#1d2440'; };
  const arc = (x, y, r, a, b) => { g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  const blush = () => { g.fillStyle = 'rgba(255,90,79,.32)'; for (const x of [24, 104]) { g.beginPath(); g.ellipse(x, 72, 10, 6, 0, 0, 7); g.fill(); } g.fillStyle = '#1d2440'; };
  if (kind === 'cool') { g.beginPath(); g.roundRect(18, 38, 42, 25, 8); g.roundRect(68, 38, 42, 25, 8); g.fill(); g.fillRect(56, 41, 16, 7); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(27, 43, 12, 5); g.fillRect(77, 43, 12, 5); g.beginPath(); g.moveTo(50, 86); g.quadraticCurveTo(70, 94, 82, 80); g.stroke(); }
  else if (kind === 'wink') { eye(42); arc(86, 56, 11, Math.PI * 1.1, Math.PI * 1.9); arc(64, 74, 18, 0.25, Math.PI - 0.25); blush(); }
  else if (kind === 'wow') { eye(42, 15); eye(86, 15); g.beginPath(); g.ellipse(64, 91, 10, 13, 0, 0, 7); g.fill(); }
  else if (kind === 'sleepy') { arc(42, 48, 11, 0.2, Math.PI - 0.2); arc(86, 48, 11, 0.2, Math.PI - 0.2); arc(64, 78, 9, 0.3, Math.PI - 0.3); blush(); }
  else if (kind === 'grin') { eye(42); eye(86); g.beginPath(); g.moveTo(40, 76); g.lineTo(88, 76); g.quadraticCurveTo(86, 104, 64, 104); g.quadraticCurveTo(42, 104, 40, 76); g.fill(); g.fillStyle = '#fff'; g.fillRect(46, 78, 36, 8); }
  else { eye(42); eye(86); arc(64, 72, 20, 0.3, Math.PI - 0.3); blush(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (faces[kind] = new THREE.MeshLambertMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 }));
}

export function textSprite(draw, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  s.renderOrder = 5;
  return s;
}
export const FONT = '"Nunito", system-ui, sans-serif';

const HIP = 0.7125;
const customFace = (w) => { if (!mats.has(w.key)) { const t = new THREE.Texture(w.image); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; mats.set(w.key, new THREE.MeshLambertMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 })); } return mats.get(w.key); };

export class Avatar {
  constructor(desc, name = '', armed = false) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.phase = 0; this.walk = 0; this.air = 0; this.land = 0; this.emote = ''; this.et = 0; this.swingT = 0; this.armed = armed;
    this.setAvatar(desc);
    if (name) this.setName(name);
  }

  /** trying = {kind: item} previews items that are not saved yet. */
  setAvatar(a, trying = {}) {
    const turn = (this.turn = ++serial), want = Object.entries(a.worn || {}).filter(([k]) => !trying[k]);
    this.#build(a, {});
    if (!want.length && !Object.keys(trying).length) return Promise.resolve();
    return Promise.all([...want.map(async ([k, ref]) => [k, await resolveItem(ref)]), ...Object.entries(trying)].map(async (e) => { const [k, item] = await e; return item?.kind === k ? [k, { item, key: ' custom' + (item.uid ??= ++serial), image: k === 'hat' ? null : await picture(item) }] : null; }))
      .then((list) => { if (this.turn === turn && this.body) this.#build(a, Object.fromEntries(list.filter(Boolean))); });
  }

  #build(a, worn) {
    this.body.clear();
    this.hatGeo?.dispose(); this.hatGeo = null;
    const add = (parent, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
    const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    const skin = mat(AVATAR.skin[a.skin]), hairM = cloth(a.hairColor), hatM = cloth(a.hatColor), backM = cloth(a.backColor), dark = mat('#262c45'), light = mat('#ffffff'), shoe = cloth(a.shoes);
    const top = clothMaterial('top', a.top, a.shirt, a.skin, worn.shirt?.image, worn.shirt?.key), bottom = clothMaterial('bottom', a.bottom, a.pants, a.skin, worn.pants?.image, worn.pants?.key);

    this.hips = joint(this.body, 0, HIP, 0);
    this.torso = joint(this.hips, 0, 0, 0);
    add(this.torso, limb(0.4, 0.782, 0.36, 'torso'), top, 0, 0.373, 0);
    this.legs = [-1, 1].map((s) => {
      const j = joint(this.hips, s * 0.104, 0, 0);
      add(j, limb(0.205, 0.66, 0.29, 'leg', s), bottom, 0, -0.325, 0);
      add(j, rbox(0.215, 0.11, 0.35, 0.035), shoe, 0, -0.63, 0.025); add(j, rbox(0.222, 0.035, 0.362, 0.015), light, 0, -0.692, 0.025);
      return j;
    });
    this.arms = [-1, 1].map((s) => { const j = joint(this.torso, s * 0.306, 0.68, 0); add(j, limb(0.205, 0.715, 0.285, 'arm'), top, 0, -0.277, 0); return j; });
    this.head = joint(this.torso, 0, 0.764, 0);
    add(this.head, rbox(0.4, 0.375, 0.385, 0.075), skin, 0, 0.188, 0);
    const f = add(this.head, geos.get('face') || geos.set('face', new THREE.PlaneGeometry(0.35, 0.35)).get('face'), worn.face?.image ? customFace(worn.face) : faceMat(a.face), 0, 0.186, 0.1945);
    f.castShadow = false;
    if (worn.hat) { this.hatGeo = hatGeometry(worn.hat.item); add(this.head, this.hatGeo, vertexMat); }
    a = worn.hat ? { ...a, hat: 'none' } : a;
    // Hair and hats are modelled for a head 0.6 wide and scaled to fit.
    const head = joint(this.head, 0, 0, 0), backpack = joint(this.torso, 0, 0.17, -0.045);
    head.scale.setScalar(0.69); backpack.scale.setScalar(0.82);

    const covered = ['cap', 'tophat', 'beanie'].includes(a.hat);
    if (a.hair !== 'none') {
      if (!covered) add(head, rbox(0.64, 0.16, 0.6, 0.06), hairM, 0, 0.51, -0.01);
      add(head, rbox(0.64, 0.34, 0.16, 0.05), hairM, 0, 0.36, -0.24);
      if (a.hair === 'spiky' && !covered) for (const [x, z, r] of [[-0.2, 0.1, 0.4], [0, 0.14, 0], [0.2, 0.1, -0.4], [-0.1, -0.12, 0.2], [0.12, -0.12, -0.2]]) add(head, cyl(0, 0.11, 0.24, 5), hairM, x, 0.66, z).rotation.z = r;
      if (a.hair === 'long') { add(head, rbox(0.62, 0.62, 0.14, 0.05), hairM, 0, 0.12, -0.27); for (const s of [-1, 1]) add(head, rbox(0.1, 0.5, 0.3, 0.04), hairM, s * 0.31, 0.24, -0.1); }
      if (a.hair === 'bun') add(head, rbox(0.28, 0.26, 0.28, 0.1), hairM, 0, covered ? 0.4 : 0.68, covered ? -0.4 : -0.14);
      if (a.hair === 'curly') for (let i = 0; i < 7; i++) if (!covered || i > 4) add(head, rbox(0.24, 0.22, 0.24, 0.09), hairM, Math.cos(i * 0.9) * 0.22, covered ? 0.3 : 0.6, Math.sin(i * 0.9) * -0.2);
      if (a.hair === 'short' && !covered) add(head, rbox(0.46, 0.1, 0.1, 0.04), hairM, 0.05, 0.48, 0.27);
    }
    const crown = 0.54;
    if (a.hat === 'cap') { add(head, rbox(0.65, 0.2, 0.6, 0.08), hatM, 0, crown, 0); add(head, rbox(0.5, 0.05, 0.3, 0.02), hatM, 0, crown - 0.05, 0.4); }
    if (a.hat === 'beanie') { add(head, rbox(0.66, 0.26, 0.61, 0.1), hatM, 0, crown + 0.02, 0); add(head, rbox(0.69, 0.1, 0.64, 0.04), light, 0, crown - 0.09, 0); add(head, rbox(0.17, 0.17, 0.17, 0.07), light, 0, crown + 0.2, 0); }
    if (a.hat === 'tophat') { add(head, cyl(0.44, 0.44, 0.05), hatM, 0, crown + 0.02, 0); add(head, cyl(0.29, 0.27, 0.44), hatM, 0, crown + 0.25, 0); add(head, cyl(0.285, 0.28, 0.09), light, 0, crown + 0.1, 0); }
    if (a.hat === 'crown') { const gold = mat('#ffc93c'); add(head, cyl(0.29, 0.27, 0.14, 8), gold, 0, crown + 0.12, 0); for (let i = 0; i < 6; i++) add(head, cyl(0, 0.09, 0.18, 4), gold, Math.cos(i * 1.047) * 0.24, crown + 0.27, Math.sin(i * 1.047) * 0.24); add(head, rbox(0.09, 0.09, 0.04, 0.015), hatM, 0, crown + 0.12, 0.28); }
    if (a.hat === 'party') { const h = add(head, cyl(0, 0.24, 0.5, 12), hatM, 0.05, crown + 0.28, 0); h.rotation.z = -0.15; add(head, rbox(0.13, 0.13, 0.13, 0.05), light, 0.09, crown + 0.53, 0); }
    if (a.hat === 'headphones') { add(head, rbox(0.7, 0.07, 0.12, 0.03), dark, 0, crown + 0.09, 0); for (const s of [-1, 1]) { add(head, rbox(0.1, 0.28, 0.28, 0.04), hatM, s * 0.35, 0.28, 0); add(head, rbox(0.05, 0.34, 0.09, 0.02), dark, s * 0.34, 0.46, 0); } }
    if (a.hat === 'antenna') for (const s of [-1, 1]) { const h = add(head, cyl(0.02, 0.02, 0.34, 6), dark, s * 0.15, crown + 0.18, 0); h.rotation.z = -s * 0.3; add(head, rbox(0.14, 0.14, 0.14, 0.06), hatM, s * 0.21, crown + 0.37, 0); }

    if (this.armed) {
      const sword = joint(this.arms[1], 0, -0.6, 0.1);
      add(sword, rbox(0.05, 0.05, 0.26, 0.02), dark, 0, 0, 0); add(sword, rbox(0.3, 0.07, 0.07, 0.02), mat('#ffc93c'), 0, 0, 0.15);
      add(sword, rbox(0.035, 0.13, 1.05, 0.015), mat('#dfe8f5'), 0, 0, 0.7); add(sword, rbox(0.045, 0.045, 1, 0.015), mat('#9fb4d1'), 0, 0, 0.68);
    }
    this.cape = null; this.wings = null;
    if (a.back === 'backpack') { add(backpack, rbox(0.42, 0.5, 0.22, 0.07), backM, 0, 0.32, -0.27); add(backpack, rbox(0.3, 0.18, 0.08, 0.03), light, 0, 0.24, -0.39); for (const s of [-1, 1]) add(this.torso, rbox(0.055, 0.5, 0.03, 0.012), backM, s * 0.13, 0.5, 0.182); }
    if (a.back === 'jetpack') { for (const s of [-1, 1]) { add(backpack, cyl(0.11, 0.11, 0.46), backM, s * 0.13, 0.32, -0.29); add(backpack, cyl(0, 0.11, 0.14), light, s * 0.13, 0.62, -0.29); add(backpack, cyl(0.06, 0.1, 0.1), dark, s * 0.13, 0.05, -0.29); } }
    if (a.back === 'cape') { this.cape = joint(this.torso, 0, 0.73, -0.19); add(this.cape, rbox(0.46, 0.98, 0.035, 0.015), backM, 0, -0.48, 0); }
    if (a.back === 'wings') this.wings = [-1, 1].map((s) => { const j = joint(this.torso, s * 0.06, 0.54, -0.19); add(j, rbox(0.5, 0.16, 0.05, 0.02), backM, s * 0.27, 0.14, 0); add(j, rbox(0.4, 0.16, 0.05, 0.02), light, s * 0.22, 0, 0); add(j, rbox(0.27, 0.16, 0.05, 0.02), backM, s * 0.17, -0.14, 0); return j; });
  }

  #drop(key) { const s = this[key]; if (s) { this.root.remove(s); s.material.map.dispose(); s.material.dispose(); this[key] = null; } }

  setName(name) {
    this.#drop('tag');
    this.tag = textSprite((g, w, h) => {
      g.font = `800 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const tw = Math.min(w - 40, g.measureText(name).width) + 36;
      g.fillStyle = 'rgba(29,36,64,.72)'; g.beginPath(); g.roundRect((w - tw) / 2, 6, tw, h - 12, 26); g.fill();
      g.fillStyle = '#fff'; g.fillText(name, w / 2, h / 2 + 2, w - 40);
    }, 420, 72);
    this.tag.scale.set(2.45, 0.42, 1);
    this.tag.position.y = 2.32;
    this.root.add(this.tag);
  }

  swing() { this.swingT = 1; }
  /** Health bar over the head, hidden at full health. */
  setHp(v) {
    if (this.hpShown === v) return;
    this.hpShown = v;
    if (!this.hpBar) { const mk = (c, o) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: c, depthTest: false })); s.renderOrder = o; s.center.set(0, 0.5); this.root.add(s); return s; }; this.hpBar = [mk(0x10131c, 5), mk(0x2fd06b, 6)]; this.hpBar.forEach((s, i) => { s.position.y = 2.02; s.scale.set(1.3, 0.13 - i * 0.03, 1); s.center.set(0.5, 0.5); }); }
    this.hpBar[1].scale.x = Math.max(0.01, 1.26 * v / 100); this.hpBar[1].center.x = 0.5 / Math.max(0.01, v / 100);
    this.hpBar[1].material.color.set(v > 50 ? 0x2fd06b : v > 25 ? 0xffc93c : 0xff5a4f);
    for (const s of this.hpBar) s.visible = v < 100;
  }

  say(text) {
    this.#drop('bubble');
    let H = 0;
    this.bubble = textSprite((g, w) => {
      g.font = `700 34px ${FONT}`;
      const lines = []; let line = '';
      for (const word of text.split(' ').flatMap((x) => x.match(/.{1,22}/gu) || [])) { const t = line ? line + ' ' + word : word; if (g.measureText(t).width > w - 64 && line) { lines.push(line); line = word; } else line = t; }
      lines.push(line);
      if (lines.length > 4) { lines.length = 4; lines[3] += '…'; }
      H = lines.length * 42 + 34;
      const tw = Math.max(...lines.map((l) => g.measureText(l).width)) + 48, y0 = 240 - H - 18;
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect((w - tw) / 2, y0, tw, H, 26); g.fill();
      g.beginPath(); g.moveTo(w / 2 - 14, 240 - 20); g.lineTo(w / 2 + 14, 240 - 20); g.lineTo(w / 2, 238); g.fill();
      g.fillStyle = '#1d2440'; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, w / 2, y0 + 17 + 21 + i * 42));
    }, 480, 240);
    this.bubble.scale.set(3.2, 1.6, 1);
    this.bubble.position.y = 3.4;
    this.root.add(this.bubble);
    this.bubbleT = 3 + text.length * 0.06;
  }

  /** a = {speed, vy, ground, fly}. Returns true on frames where a foot lands. */
  animate(dt, a) {
    const { speed = 0, vy = 0, ground = true, fly = false } = a;
    const ease = (v, to, r) => v + (to - v) * (1 - Math.exp(-dt * r));
    this.walk = ease(this.walk, ground ? Math.min(1, speed / 7) : 0, 12);
    this.air = ease(this.air, ground ? 0 : 1, 14);
    this.land = Math.max(0, this.land - dt * 5);
    const prev = Math.sin(this.phase);
    this.phase += dt * (4.5 + speed * 1.05);
    const stepped = ground && speed > 1.5 && Math.sign(Math.sin(this.phase)) !== Math.sign(prev);
    const sw = Math.sin(this.phase) * this.walk * (speed > 8 ? 1.05 : 0.8), t = (this.et += dt), idle = Math.sin(t * 2) * 0.025;
    const [la, ra] = this.arms, [ll, rl] = this.legs, air = this.air, up = vy > 0 ? 1 : 0.55;

    ll.rotation.set(sw * (1 - air) + air * (fly ? 0.15 : 0.55 * up), 0, 0);
    rl.rotation.set(-sw * (1 - air) - air * (fly ? -0.25 : 0.35), 0, 0);
    la.rotation.set(-sw * 0.95 * (1 - air) - air * (fly ? 0.3 : 2.3 * up), 0, -0.05 - idle - air * 0.25);
    ra.rotation.set(sw * 0.95 * (1 - air) - air * (fly ? 0.3 : 2.3 * up), 0, 0.05 + idle + air * 0.25);
    this.hips.position.y = HIP + Math.abs(Math.cos(this.phase)) * 0.05 * this.walk - this.land * 0.14;
    this.hips.rotation.y = 0;
    this.torso.rotation.set(this.walk * (speed > 8 ? 0.2 : 0.07) + (fly ? Math.min(0.5, speed * 0.025) : 0), sw * 0.08, 0);
    this.torso.scale.y = 1 + idle * 0.5;
    this.head.rotation.set(-this.torso.rotation.x * 0.7, 0, 0);
    this.body.position.y = 0;

    if (this.armed && !this.emote) {
      this.swingT = Math.max(0, this.swingT - dt * 3.4);
      const q = this.swingT, slash = q > 0 ? Math.sin((1 - q) * Math.PI) : 0;
      ra.rotation.set(-0.75 + sw * 0.25 - slash * 1.5 + (q > 0.6 ? -0.9 * (q - 0.6) : 0), q > 0 ? (0.5 - q) * 1.6 : 0, 0.05);
      if (q > 0) this.torso.rotation.y = (q - 0.5) * 0.9;
    }
    if (this.emote === 'wave') { ra.rotation.set(0, 0, 2.6 + Math.sin(t * 11) * 0.35); this.head.rotation.z = 0.1; }
    if (this.emote === 'cheer') { const j = Math.abs(Math.sin(t * 7)); la.rotation.set(0, 0, -2.7 + j * 0.3); ra.rotation.set(0, 0, 2.7 - j * 0.3); this.body.position.y = j * 0.28; }
    if (this.emote === 'dance') {
      const b = t * 7; this.hips.rotation.y = Math.sin(b / 2) * 0.55; this.hips.position.y -= Math.abs(Math.sin(b)) * 0.07;
      la.rotation.set(-1.4 + Math.sin(b) * 0.8, 0, -0.5); ra.rotation.set(-1.4 - Math.sin(b) * 0.8, 0, 0.5);
      ll.rotation.x = Math.max(0, Math.sin(b)) * -0.5; rl.rotation.x = Math.max(0, -Math.sin(b)) * -0.5; this.head.rotation.z = Math.sin(b) * 0.14;
    }
    if (this.emote === 'sit') { this.hips.position.y = 0.16; ll.rotation.x = rl.rotation.x = -1.5; la.rotation.x = ra.rotation.x = -0.45; }
    if (this.emote !== 'wave' && this.emote !== 'dance') this.head.rotation.z = 0;

    if (this.cape) this.cape.rotation.x = ease(this.cape.rotation.x, 0.1 + Math.min(1.1, speed * 0.085 + Math.max(0, -vy) * 0.06) + Math.sin(t * 5) * 0.04, 8);
    if (this.wings) this.wings.forEach((w, i) => { w.rotation.y = (i ? -1 : 1) * -(0.35 + Math.sin(t * (air > 0.5 ? 16 : 3)) * (air > 0.5 ? 0.5 : 0.12)); });
    if (this.bubble && (this.bubbleT -= dt) < 0) this.#drop('bubble');
    return stepped;
  }

  dispose() { this.turn = -1; this.hatGeo?.dispose(); this.#drop('tag'); this.#drop('bubble'); this.hpBar?.forEach((s) => s.material.dispose()); this.root.removeFromParent(); }
}
