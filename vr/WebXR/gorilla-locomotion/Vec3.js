// Small immutable-style vector helpers. Mirrors the bits of UnityEngine.Vector3 the port needs.
export class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  static from(v) { return new Vec3(v.x, v.y, v.z); }
  add(v) { return new Vec3(this.x + v.x, this.y + v.y, this.z + v.z); }
  sub(v) { return new Vec3(this.x - v.x, this.y - v.y, this.z - v.z); }
  mul(s) { return new Vec3(this.x * s, this.y * s, this.z * s); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  get magnitude() { return Math.hypot(this.x, this.y, this.z); }
  /** Like Unity, vectors too small to normalise become zero. */
  get normalized() { const m = this.magnitude; return m > 1e-5 ? this.mul(1 / m) : new Vec3(); }
  projectOnPlane(n) { const d = n.dot(n); return d < 1e-12 ? this : this.sub(new Vec3(n.x, n.y, n.z).mul(this.dot(n) / d)); }
  rotateY(rad) {
    const c = Math.cos(rad), s = Math.sin(rad);
    return new Vec3(this.x * c + this.z * s, this.y, this.z * c - this.x * s);
  }
  /** Rotate by a quaternion {x,y,z,w}. */
  applyQuat(q) {
    const tx = 2 * (q.y * this.z - q.z * this.y), ty = 2 * (q.z * this.x - q.x * this.z), tz = 2 * (q.x * this.y - q.y * this.x);
    return new Vec3(
      this.x + q.w * tx + q.y * tz - q.z * ty,
      this.y + q.w * ty + q.z * tx - q.x * tz,
      this.z + q.w * tz + q.x * ty - q.y * tx);
  }
}
