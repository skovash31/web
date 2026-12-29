// Small cube particles, drawn as a single instanced mesh.
import * as THREE from 'three';
const MAX = 260, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), E = new THREE.Euler();

export class Effects {
  constructor(scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ emissive: 0xffffff, emissiveIntensity: 0.12 }), MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    scene.add(this.mesh);
    this.list = [];
  }
  burst(x, y, z, colors, { n = 12, speed = 4, up = 3, size = 0.16, life = 0.7, spread = 0.2, gravity = 14 } = {}) {
    for (let i = 0; i < n && this.list.length < MAX; i++) {
      const a = Math.random() * 6.283, v = speed * (0.4 + Math.random() * 0.6);
      this.list.push({ x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread, z: z + (Math.random() - 0.5) * spread, vx: Math.cos(a) * v, vy: up * (0.4 + Math.random()), vz: Math.sin(a) * v, c: colors[i % colors.length], s: size * (0.6 + Math.random() * 0.8), t: life, l: life, r: Math.random() * 6, gravity });
    }
  }
  dust(x, y, z, n = 5) { this.burst(x, y + 0.08, z, [0xffffff, 0xeae6da], { n, speed: 1.6, up: 0.9, size: 0.15, life: 0.45, spread: 0.4, gravity: 1 }); }
  confetti(x, y, z) { this.burst(x, y, z, [0xff5a4f, 0xffc93c, 0x19b5a5, 0x3d9bff, 0xa35bf0, 0xff7ac0], { n: 70, speed: 7, up: 9, size: 0.2, life: 1.8, spread: 1, gravity: 11 }); }
  update(dt) {
    if (!this.list.length && !this.mesh.count) return;
    this.list = this.list.filter((p) => (p.t -= dt) > 0);
    this.list.forEach((p, i) => {
      p.vy -= p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += dt * 6;
      this.mesh.setMatrixAt(i, M.compose(P.set(p.x, p.y, p.z), Q.setFromEuler(E.set(p.r, p.r * 0.7, 0)), S.setScalar(p.s * Math.min(1, (p.t / p.l) * 2))));
      C.set(p.c).toArray(this.mesh.instanceColor.array, i * 3);
    });
    this.mesh.count = this.list.length;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}
