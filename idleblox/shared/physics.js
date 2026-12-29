// Deterministic character controller. The server runs it as the authority and the
// client runs the same code to predict its own movement.
import { TICK, PLAYER_HALF as H, PLAYER_H, STEP_H, WALK, SPRINT, FLY, FLY_FAST, GRAVITY, JUMP_V, BOUNCE_V, TERMINAL_V, BTN } from './constants.js';

const EPS = 1e-4;
export const EV = { JUMP: 1, LAND: 2, BOUNCE: 4, LAVA: 8, BOOST: 16 };

export const newState = (x = 0, y = 0, z = 0, face = 0) => ({ x, y, z, vx: 0, vy: 0, vz: 0, g: 0, cy: 0, bt: 0, fly: 0, face, foot: '', ev: 0 });

const FIELDS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'g', 'cy', 'bt', 'fly', 'face', 'foot'];
export const packState = (s) => FIELDS.map((f) => s[f]);
export const unpackState = (a) => { const s = newState(); FIELDS.forEach((f, i) => { s[f] = a[i]; }); return s; };

const hits = (w, x, y, z) => w.query(x - H, y, z - H, x + H, y + PLAYER_H, z + H);

function moveH(s, axis, d, world) {
  if (!d) return;
  const lo = axis + '0', hi = axis + '1', old = s[axis];
  s[axis] = old + d;
  let limit = s[axis], blocked = false, top = -Infinity;
  for (const b of hits(world, s.x, s.y + EPS, s.z)) {
    // Boxes we already overlapped are ignored so nobody gets wedged inside geometry.
    if (d > 0) { if (old + H > b[lo] + 1e-3) continue; limit = Math.min(limit, b[lo] - H - EPS); }
    else { if (old - H < b[hi] - 1e-3) continue; limit = Math.max(limit, b[hi] + H + EPS); }
    blocked = true;
    top = Math.max(top, b.y1);
  }
  if (!blocked) return;
  if (s.g && !s.fly && top - s.y <= STEP_H && hits(world, s.x, top + EPS, s.z).length === 0) {
    s.y = top + EPS;
    return;
  }
  s[axis] = limit;
  s['v' + axis] = 0;
}

function moveY(s, d, world) {
  const old = s.y;
  s.y += d;
  let foot = null, best = Infinity, hit = false;
  for (const b of hits(world, s.x, s.y, s.z)) {
    if (d <= 0) {
      if (old < b.y1 - 1e-3) continue;
      const dist = Math.max(b.x0 - s.x, s.x - b.x1, 0) + Math.max(b.z0 - s.z, s.z - b.z1, 0);
      if (!hit || b.y1 > foot.y1 + 1e-3 || (b.y1 > foot.y1 - 1e-3 && dist < best)) { foot = b; best = dist; }
      hit = true;
    } else {
      if (old + PLAYER_H > b.y0 + 1e-3) continue;
      s.y = Math.min(s.y, b.y0 - PLAYER_H - EPS);
      hit = true;
    }
  }
  if (hit && d <= 0) s.y = foot.y1 + EPS;
  return hit ? foot || true : null;
}

/** Advance one player by one tick. inp = {mx, mz, yaw, b}; env = {gravity, canFly}. */
export function step(s, inp, world, env) {
  s.ev = 0;
  let { mx, mz } = inp;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const sin = Math.sin(inp.yaw), cos = Math.cos(inp.yaw);
  const dx = mx * cos - mz * sin, dz = -mx * sin - mz * cos;
  if (len > 0.05) s.face = Math.atan2(dx, dz);

  s.fly = inp.b & BTN.FLY && env.canFly ? 1 : 0;
  const sprint = inp.b & BTN.SPRINT;
  let speed = s.fly ? (sprint ? FLY_FAST : FLY) : sprint ? SPRINT : WALK;
  if (s.bt > 0) { s.bt--; if (!s.fly) speed *= 1.7; }

  const accel = (s.fly ? 110 : s.g ? (s.foot === 'ice' ? 9 : 85) : 42) * TICK;
  const ex = dx * speed - s.vx, ez = dz * speed - s.vz, el = Math.hypot(ex, ez);
  const k = el > accel ? accel / el : 1;
  s.vx += ex * k;
  s.vz += ez * k;

  const wasGround = s.g, fallV = s.vy;
  let jumped = false;
  if (s.fly) {
    const up = (inp.b & BTN.JUMP ? 1 : 0) - (inp.b & BTN.DOWN ? 1 : 0);
    s.vy += (up * (sprint ? 20 : 12) - s.vy) * 0.25;
  } else {
    if (inp.b & BTN.JUMP && (s.g || s.cy > 0) && s.vy <= 0.01) { s.vy = JUMP_V; s.cy = 0; jumped = true; s.ev |= EV.JUMP; }
    else s.vy = Math.max(s.vy - GRAVITY * env.gravity * TICK, -TERMINAL_V);
  }

  if (jumped) s.g = 0;
  moveH(s, 'x', s.vx * TICK, world);
  moveH(s, 'z', s.vz * TICK, world);
  const hit = moveY(s, s.vy * TICK, world);
  let foot = null;
  if (hit) {
    if (s.vy <= 0) foot = hit;
    s.vy = 0;
  } else if (wasGround && !jumped && !s.fly && s.vy <= 0) {
    // Stick to stairs and slabs when walking down them.
    const y = s.y;
    foot = moveY(s, -STEP_H, world);
    if (foot) s.vy = 0; else s.y = y;
  }

  s.g = foot ? 1 : 0;
  s.cy = foot ? 6 : Math.max(0, s.cy - 1);
  if (foot) {
    s.foot = foot.kind || '';
    if (!wasGround && fallV < -6) s.ev |= EV.LAND;
    if (s.foot === 'bounce') { s.vy = BOUNCE_V; s.g = 0; s.cy = 0; s.ev |= EV.BOUNCE; }
    if (s.foot === 'speed') { if (s.bt < 100) s.ev |= EV.BOOST; s.bt = 120; }
  } else s.foot = '';

  const m = 0.05;
  for (const b of world.query(s.x - H - m, s.y - m, s.z - H - m, s.x + H + m, s.y + PLAYER_H + m, s.z + H + m))
    if (b.kind === 'lava') s.ev |= EV.LAVA;
  return s;
}

/** Bouncy sphere used for footballs. */
export function stepBall(b, world, gravity) {
  b.vy -= 24 * gravity * TICK;
  const drag = b.rest ? 0.985 : 0.998;
  b.vx *= drag; b.vz *= drag;
  const sp = Math.hypot(b.vx, b.vy, b.vz);
  if (sp > 30) { b.vx *= 30 / sp; b.vy *= 30 / sp; b.vz *= 30 / sp; }
  b.x += b.vx * TICK; b.y += b.vy * TICK; b.z += b.vz * TICK;
  b.rest = false;
  const r = b.r;
  for (const q of world.query(b.x - r, b.y - r, b.z - r, b.x + r, b.y + r, b.z + r)) {
    const cx = Math.min(Math.max(b.x, q.x0), q.x1), cy = Math.min(Math.max(b.y, q.y0), q.y1), cz = Math.min(Math.max(b.z, q.z0), q.z1);
    let nx = b.x - cx, ny = b.y - cy, nz = b.z - cz;
    const d = Math.hypot(nx, ny, nz);
    if (d >= r) continue;
    if (d < 1e-6) { nx = 0; ny = 1; nz = 0; b.y = q.y1 + r; } else {
      nx /= d; ny /= d; nz /= d;
      b.x += nx * (r - d); b.y += ny * (r - d); b.z += nz * (r - d);
    }
    const vn = b.vx * nx + b.vy * ny + b.vz * nz;
    if (vn < 0) {
      const e = q.kind === 'bounce' ? 1.5 : vn < -1.5 ? 0.62 : 0;
      b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; b.vz -= (1 + e) * vn * nz;
    }
    if (ny > 0.7) b.rest = true;
  }
}
