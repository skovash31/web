// Bakes sun shadow and ambient occlusion for the map into assets/map-light.bin (2 bytes per vertex).
// Run again after editing game/MapData.js:  node tools/bake-map.js
import fs from 'node:fs';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { buildMap, SUN, rng } from '../game/MapData.js';
import { Vec3 } from '../gorilla-locomotion/index.js';

const t0 = Date.now(), map = buildMap(), R = rng(11);
map.world.colliders.forEach(c => { c.shadowless = !c.material; });
const cast = (o, d, len) => { // looks through the invisible boundary
  for (let guard = 0; guard < 4; guard++) {
    const h = map.world.raycast(o, d, len); if (!h) return false; if (!h.collider.shadowless) return true;
    o = h.point.add(d.mul(.01)); len -= h.distance + .01;
  } return false;
};
const suns = Array.from({ length: 6 }, () => SUN.add(new Vec3(R(-.03, .03), R(-.03, .03), R(-.03, .03))));
const dirs = Array.from({ length: 28 }, (_, i) => { const k = (i + .5) / 28, a = i * 2.39996, r = Math.sqrt(k); return [r * Math.cos(a), Math.sqrt(1 - k), r * Math.sin(a)]; });
function bake([x, y, z, nx, ny, nz]) {
  const n = new Vec3(nx, ny, nz), o = new Vec3(x, y, z).add(n.mul(.04));
  const t = (Math.abs(n.y) < .9 ? new Vec3(0, 1, 0) : new Vec3(1, 0, 0)).projectOnPlane(n).normalized;
  const u = new Vec3(n.y * t.z - n.z * t.y, n.z * t.x - n.x * t.z, n.x * t.y - n.y * t.x);
  const sun = n.dot(SUN) <= 0 ? 0 : suns.filter(s => !cast(o, s, 70)).length / suns.length;
  const sky = dirs.filter(d => !cast(o, t.mul(d[0]).add(n.mul(d[1])).add(u.mul(d[2])), 7)).length / dirs.length;
  return [Math.round(sun * 255), Math.round(sky * 255)];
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
  const n = Math.max(1, Math.min(6, os.cpus().length - 2)), size = Math.ceil(unique.length / n);
  const light = (await Promise.all(Array.from({ length: n }, (_, i) => new Promise((res, rej) =>
    new Worker(new URL(import.meta.url), { workerData: unique.slice(i * size, (i + 1) * size) }).on('message', res).on('error', rej))))).flat();
  fs.writeFileSync(new URL('../assets/map-light.bin', import.meta.url), Uint8Array.from(refs.flatMap(i => light[i])));
  console.log(`${refs.length} vertices, ${unique.length} unique, ${Object.entries(map.batches).map(([k, b]) => k + ':' + b.positions.length / 9).join(' ')} triangles, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
