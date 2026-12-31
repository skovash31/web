// Bakes the map's lamps, their shadows and ambient occlusion into assets/map-light.bin (r, g, b per vertex).
// Run again after editing game/MapData.js:  node tools/bake-map.js
import fs from 'node:fs';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { buildMap } from '../game/MapData.js';
import { rng } from '../game/MapBuilder.js';
import { Vec3 } from '../gorilla-locomotion/index.js';

const t0 = Date.now(), map = buildMap(), R = rng(11), SAMPLES = 5, REACH = 15, AMBIENT = [.075, .09, .12];
map.world.colliders.forEach(c => { c.clear ||= /^glow/.test(c.material); }); // lamps, pipes and beams cast no shadow: it would look jagged per vertex
const blocked = (o, d, len) => {
  for (let guard = 0; guard < 4; guard++) { const h = map.world.raycast(o, d, len); if (!h) return false; if (!h.collider.clear) return true; o = h.point.add(d.normalized.mul(.01)); len -= h.distance + .01; }
  return false;
};
const jitter = Array.from({ length: SAMPLES }, () => new Vec3(R(-.4, .4), R(-.05, .05), R(-.4, .4)));
const dirs = Array.from({ length: 24 }, (_, i) => { const k = (i + .5) / 24, a = i * 2.39996, r = Math.sqrt(k); return [r * Math.cos(a), Math.sqrt(1 - k), r * Math.sin(a)]; });

function bake([x, y, z, nx, ny, nz]) {
  const n = new Vec3(nx, ny, nz), o = new Vec3(x, y, z).add(n.mul(.03)), out = [0, 0, 0];
  const t = (Math.abs(n.y) < .9 ? new Vec3(0, 1, 0) : new Vec3(1, 0, 0)).projectOnPlane(n).normalized;
  const u = new Vec3(n.y * t.z - n.z * t.y, n.z * t.x - n.x * t.z, n.x * t.y - n.y * t.x);
  const open = dirs.filter(d => !blocked(o, t.mul(d[0]).add(n.mul(d[1])).add(u.mul(d[2])), 2.5)).length / dirs.length;
  for (const l of map.lights) {
    const mid = l.p.sub(o), dist = mid.magnitude; if (dist > REACH) continue;
    const lit = jitter.filter(j => { const v = l.p.add(j).sub(o); return !blocked(o, v, v.magnitude); }).length / SAMPLES;
    // wrapped a little, with a soft share for bounced light
    const face = Math.max(0, mid.dot(n) / dist * .8 + .2), fade = (1 - dist / REACH) ** 2;
    const k = l.power * fade * (lit * face / (1.6 + dist * dist * .32) + .018 * open * (lit ? 1 : .25));
    for (let i = 0; i < 3; i++) out[i] += l.color[i] * k;
  }
  return out.map((v, i) => Math.round(Math.sqrt(Math.min(2, (v + AMBIENT[i]) * (.35 + .65 * open)) / 2) * 255));
}

if (!isMainThread) parentPort.postMessage(workerData.map(bake));
else {
  const unique = [], ids = new Map(), refs = [];
  for (const name of Object.keys(map.batches).sort()) {
    const { positions: P, normals: N } = map.batches[name];
    for (let i = 0; i < P.length; i += 3) {
      const v = [P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2]], key = v.map(k => k.toFixed(2)).join();
      if (!ids.has(key)) { ids.set(key, unique.length); unique.push(v); }
      refs.push(ids.get(key));
    }
  }
  // interleave the work so every thread gets a fair share of crowded areas
  const n = Math.max(1, Math.min(6, os.cpus().length - 2)), light = new Array(unique.length);
  await Promise.all(Array.from({ length: n }, (_, w) => new Promise((res, rej) =>
    new Worker(new URL(import.meta.url), { workerData: unique.filter((_, i) => i % n === w) }).on('message', r => { r.forEach((v, i) => { light[i * n + w] = v; }); res(); }).on('error', rej))));
  fs.writeFileSync(new URL('../assets/map-light.bin', import.meta.url), Uint8Array.from(refs.flatMap(i => light[i])));
  console.log(`${refs.length} vertices, ${unique.length} unique, ${Object.entries(map.batches).map(([k, b]) => k + ':' + b.positions.length / 9).join(' ')} triangles, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
