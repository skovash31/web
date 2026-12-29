// Everything a game shows on top of its map: buy pads, conveyor goods, rising lava, the summit.
import * as THREE from 'three';
import { PAT } from '../../shared/blocks.js';
import { lavaY } from '../../shared/games.js';
import { PLOTS, COLLECT, CLAIM, LINE_V, LINE_END, spotAt, available, priceOf, itemById } from '../../shared/tycoon.js';
import { BoxBatch } from './worldview.js';
import { surfaceMat } from './materials.js';
import { textSprite, FONT } from './avatar.js';

export const money = (n) => '$' + (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'K' : Math.floor(n).toLocaleString('en-US'));
const label = (lines, scale = 1) => {
  const s = textSprite((g, w, h) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#10131c';
    lines.forEach(([t, c], i) => { g.font = `800 ${i ? 50 : 42}px ${FONT}`; const y = h / 2 + (i - (lines.length - 1) / 2) * 56; g.strokeText(t, w / 2, y, w - 20); g.fillStyle = c; g.fillText(t, w / 2, y, w - 20); });
  }, 512, 128);
  s.scale.set(4.2 * scale, 1.05 * scale, 1);
  return s;
};
const drop = (s) => { s.removeFromParent(); s.material.map.dispose(); s.material.dispose(); };
const M = new THREE.Matrix4(), padGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.14, 24), goodsGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
const padMat = Object.fromEntries([['buy', 0x2ecc71], ['wait', 0xe05548], ['claim', 0x3d9bff], ['cash', 0xffc93c]].map(([k, c]) => [k, new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.35 })]));
const goodsMat = new THREE.MeshLambertMaterial();

export class ModeView {
  constructor(game) {
    this.game = game;
    this.root = new THREE.Group();
    game.engine.scene.add(this.root);
    this.pads = new Map(); this.signs = new Map();
    if (game.mode === 'lava') { this.lava = new BoxBatch(this.root, surfaceMat, 1, false); }
    if (game.mode === 'tycoon') {
      this.goods = new THREE.InstancedMesh(goodsGeo, goodsMat, 400);
      this.goods.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(1200), 3);
      this.goods.castShadow = true; this.goods.frustumCulled = false; this.goods.count = 0;
      this.root.add(this.goods);
    }
    if (game.mode === 'hill') {
      this.beam = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 60, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false }));
      this.beam.position.set(0, 48, -34);
      const s = label([['HOLD THE SUMMIT', '#ffd34d']], 1.8); s.position.set(0, 25.5, -34);
      this.root.add(this.beam, s); this.signs.set('top', { s });
    }
  }

  #pad(key, kind, [x, z], lines) {
    const sig = kind + JSON.stringify(lines), old = this.pads.get(key);
    this.seen.add(key);
    if (old?.sig === sig) return;
    if (old) this.#remove(old);
    const m = new THREE.Mesh(padGeo, padMat[kind]), s = label(lines);
    m.position.set(x, 0.07, z); s.position.set(x, 1.7, z); m.receiveShadow = true;
    this.root.add(m, s);
    this.pads.set(key, { sig, m, s });
  }
  #remove(p) { p.m?.removeFromParent(); drop(p.s); }

  update(now) {
    const { game } = this;
    if (this.lava) { const y = lavaY(game.phase, now); if (y !== this.y) { this.y = y; this.lava.set('l', { x0: -260, x1: 260, z0: -260, z1: 260, y0: y - 3, y1: y }, 0xff9130, PAT.LAVA); } }
    if (this.beam) this.beam.material.opacity = 0.13 + Math.sin(now * 0.003) * 0.05;
    if (!this.goods) return;
    const w = game.wallet, taken = new Set(game.plots.map((p) => p.plot));
    this.seen = new Set();
    if (w && w.plot >= 0) {
      this.#pad('cash', 'cash', spotAt(w.plot, ...COLLECT), [['Collect', '#fff'], [money(w.bank), '#ffd34d']]);
      for (const it of available(w.owned)) { const price = priceOf(it, w.rebirths); this.#pad(it.id, w.cash >= price ? 'buy' : 'wait', spotAt(w.plot, ...it.pad), [[it.name, '#fff'], [price ? money(price) : 'Free', w.cash >= price ? '#5dff9b' : '#ff9d92']]); }
    } else PLOTS.forEach((_, n) => { if (!taken.has(n)) this.#pad('c' + n, 'claim', spotAt(n, ...CLAIM), [['Claim this plot', '#fff']]); });
    for (const [k, p] of this.pads) if (!this.seen.has(k)) { this.#remove(p); this.pads.delete(k); }
    for (const p of game.plots) if (this.signs.get(p.plot)?.by !== p.by) { const old = this.signs.get(p.plot); if (old) drop(old.s); const s = label([[`${p.by}'s Tycoon`, '#ffd34d']], 1.7), [x, z] = spotAt(p.plot, 0, 23); s.position.set(x, 6.2, z); this.root.add(s); this.signs.set(p.plot, { s, by: p.by }); }
    for (const [n, e] of this.signs) if (!taken.has(n)) { drop(e.s); this.signs.delete(n); }
    // Goods fall from each dropper and ride the conveyor to the collector.
    let i = 0;
    const C = new THREE.Color(), t = now / 1000;
    for (const p of game.plots) for (const id of p.owned) {
      const it = itemById(id);
      if (!it.rate) continue;
      const every = 1.5, ride = (LINE_END + 0.5 - it.u) / 3.2, life = ride + 0.5;
      for (let a = t % every; a < life && i < 400; a += every) {
        const u = it.u + Math.max(0, a - 0.5) * 3.2, [x0, z] = spotAt(p.plot, 0, LINE_V);
        M.makeTranslation(x0 + u, a < 0.5 ? 2.9 - a * a * 8.6 : 0.76, z);
        this.goods.setMatrixAt(i, M);
        C.set(u > 5 && p.owned.includes('up2') ? 0xffc93c : u > 4 && p.owned.includes('up1') ? 0x6fe3dc : [0xc4ccd8, 0x3d9bff, 0x7ed957, 0xa35bf0, 0xbff6ff][+id[1] - 1]).toArray(this.goods.instanceColor.array, i++ * 3);
      }
    }
    this.goods.count = i; this.goods.instanceMatrix.needsUpdate = this.goods.instanceColor.needsUpdate = true;
  }

  dispose() {
    for (const p of this.pads.values()) this.#remove(p);
    for (const e of this.signs.values()) drop(e.s);
    this.lava?.dispose(); this.goods?.dispose();
    if (this.beam) { this.beam.geometry.dispose(); this.beam.material.dispose(); }
    this.root.removeFromParent();
  }
}
