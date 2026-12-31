import test from 'node:test';
import assert from 'node:assert/strict';
import { Player, PhysicsWorld, Vec3 } from '../index.js';

const v = (x, y, z) => new Vec3(x, y, z), Q = { x: 0, y: 0, z: 0, w: 1 }, DT = 1 / 72;
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);
const floor = (o = {}) => { const w = new PhysicsWorld(); w.addBox(v(0, -5, 0), v(200, 10, 200), o); return w; };
/** hands: t => [left, right] in rig space with the head at the rig origin */
function run(p, seconds, hands, each) {
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    const [l, r] = hands(i * DT);
    p.setTracking({ position: v(0, 0, 0), quaternion: Q }, { position: l, quaternion: Q }, { position: r, quaternion: Q });
    p.update(DT); each?.(p, i * DT);
  }
}
const spawn = (w, pos, o) => { const p = new Player(w, o); p.setTracking({ position: v(0, 0, 0), quaternion: Q }, { position: v(-.2, .3, -.2), quaternion: Q }, { position: v(.2, .3, -.2), quaternion: Q }); p.teleport(pos); return p; };
const idle = () => [v(-.2, .3, -.2), v(.2, .3, -.2)];

test('sphereCast matches a brute-force march over random boxes', () => {
  let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const boxes = Array.from({ length: 12 }, () => [v(R() * 6 - 3, R() * 6 - 3, R() * 6 - 3), v(.3 + R(), .3 + R(), .3 + R())]);
  const w = new PhysicsWorld(); boxes.forEach(([c, s]) => w.addBox(c, s));
  const sd = p => Math.min(...boxes.map(([c, s]) => { const q = ['x', 'y', 'z'].map(a => Math.abs(p[a] - c[a]) - s[a] / 2); return Math.hypot(...q.map(k => Math.max(k, 0))) + Math.min(Math.max(...q), 0); }));
  let hits = 0;
  for (let i = 0; i < 8000; i++) {
    const o = v(R() * 10 - 5, R() * 10 - 5, R() * 10 - 5), d = v(R() - .5, R() - .5, R() - .5).normalized, r = .05 + R() * .3;
    if (sd(o) < r + .001) continue;
    let t = 0; while (t < 8) { const s = sd(o.add(d.mul(t))) - r; if (s < 1e-6) break; t += s; }
    const h = w.sphereCast(o, r, d, 8);
    if (t < 7.99) { hits++; assert.ok(h, 'missed a hit'); near(h.distance, t, 2e-3, 'distance'); near(h.normal.magnitude, 1, 1e-6, 'normal'); }
    else if (t > 8.01) assert.equal(h, null);
  }
  assert.ok(hits > 300, `only ${hits} hits sampled`);
});

test('casts ignore overlapping colliders, back faces and zero directions', () => {
  const w = floor();
  assert.equal(w.sphereCast(v(0, .05, 0), .1, v(0, -1, 0), 5), null);
  assert.equal(w.raycast(v(0, -5, 0), v(0, 1, 0), 50), null);
  assert.equal(w.sphereCast(v(0, 1, 0), .1, v(0, 0, 0), 5), null);
});

test('falls and rests on the body capsule', () => {
  const p = spawn(floor(), v(0, 3, 0)); run(p, 2, idle);
  near(p.headPosition.y, 0.49, .01, 'capsule bottom is 0.49 m under the head');
  near(p.velocity.magnitude, 0, .2, 'at rest');
});

test('hands push the body up and hold it there', () => {
  const p = spawn(floor(), v(0, 1, 0)); run(p, 1, idle);
  const reach = t => .3 - Math.min(t / 1.5, 1) * 1.1;
  run(p, 3, t => [v(-.2, reach(t), -.2), v(.2, reach(t), -.2)]);
  near(p.headPosition.y, .85, .03, 'head = arm reach + hand radius');
  assert.ok(p.wasLeftHandTouching && p.wasRightHandTouching);
});

test('a fast downward swing jumps, capped at maxJumpSpeed', () => {
  const p = spawn(floor(), v(0, 1, 0)); run(p, 1, idle);
  let top = 0, vmax = 0;
  run(p, 2, t => { const y = t < .15 ? .3 - t / .15 * 1.3 : .3; return [v(-.2, y, -.2), v(.2, y, -.2)]; }, q => { top = Math.max(top, q.headPosition.y); vmax = Math.max(vmax, q.velocity.magnitude); });
  assert.ok(top > 1.5, `jump apex ${top}`); assert.ok(vmax <= 6.5 + .15, `speed ${vmax}`);
});

test('alternating arm swings run forward', () => {
  const p = spawn(floor(), v(0, .6, 0)); run(p, 1, idle);
  const arm = ph => v(0, -.45 - .25 * Math.sin(ph), -.35 * Math.cos(ph)); // down while sweeping back
  run(p, 4, t => [arm(t * 11).add(v(-.2, 0, 0)), arm(t * 11 + Math.PI).add(v(.2, 0, 0))]);
  assert.ok(Math.abs(p.headPosition.z) > 4, `travelled ${p.headPosition.z}`);
});

test('climbs a wall by alternating pinches between two walls', () => {
  const w = floor(); w.addBox(v(-.9, 5, 0), v(1, 12, 4)); w.addBox(v(.9, 5, 0), v(1, 12, 4)); // 0.8 m chimney
  const p = spawn(w, v(0, 1, 0)); run(p, 1, () => [v(-.2, 0, -.1), v(.2, 0, -.1)]);
  // press outward on both walls while pulling down, release inward while reaching up
  run(p, 6, t => { const c = (t % .5) / .5, press = c < .6, x = press ? .5 : .2, y = press ? .3 - c / .6 * .6 : -.3 + (c - .6) / .4 * .6; return [v(-x, y, -.1), v(x, y, -.1)]; });
  assert.ok(p.headPosition.y > 2.5, `height ${p.headPosition.y}`);
});

test('a planted hand drags the body by exactly the hand motion', () => {
  const p = spawn(floor(), v(0, .6, 0)); run(p, 1, idle);
  const y = t => .3 - Math.min(t, 3) * .27; // slower than velocityLimit, so planting does not launch
  run(p, 3, t => [v(-.2, y(t), -.3), v(.2, .3, 0)]); const z = p.position.z;
  run(p, .5, t => [v(-.2, y(3), -.3 + (t + DT) * .6), v(.2, .3, 0)]);
  near(z - p.position.z, .3, .012, 'body travel');
});

test('slide along a surface follows the C# slip rules', () => {
  // Press a hand 0.5 m into the floor while moving 0.5 m sideways and see how much of the sideways part survives.
  const slide = (o, single) => {
    const p = new Player(floor(o)), hit = p._iterativeCollisionSphereCast(v(0, .3, 0), .05, v(.5, -.5, 0), .995, single);
    near(hit.end.y, .05, .002, 'stays on the surface');
    const contactX = .25; // where the straight path meets the floor
    return (hit.end.x - contactX) / (.5 - contactX);
  };
  near(slide({}, true), .001, .01, 'one hand sticks');
  near(slide({}, false), .03, .01, 'two hands use defaultSlideFactor');
  near(slide({ slipPercentage: 1 }, true), 1, .02, 'full slip');
  near(slide({ slipPercentage: .5 }, true), .5, .02, 'half slip');
});

test('head and hands never pass through walls under violent random motion', () => {
  const w = new PhysicsWorld(), S = 6;
  w.addBox(v(0, -1, 0), v(20, 2, 20)); w.addBox(v(0, S + 1, 0), v(20, 2, 20));
  for (const s of [-1, 1]) { w.addBox(v(s * (S / 2 + 1), S / 2, 0), v(2, S + 4, 20)); w.addBox(v(0, S / 2, s * (S / 2 + 1)), v(20, S + 4, 2)); }
  let seed = 99; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
  const p = spawn(w, v(0, 1, 0)); let l = v(0, 0, 0), r = l;
  run(p, 60, t => { if (Math.round(t / DT) % 6 === 0) { l = v(R() * 1.6, R() * 1.8, R() * 1.6); r = v(R() * 1.6, R() * 1.8, R() * 1.6); } if (R() > .49) p.turn(45); return [l, r]; }, q => {
    for (const k of [q.headPosition, q.leftHandFollower, q.rightHandFollower]) assert.ok(Math.abs(k.x) < S / 2 && Math.abs(k.z) < S / 2 && k.y > 0 && k.y < S, `escaped to ${JSON.stringify(k)}`);
  });
});

test('turn pivots on the head, positive is clockwise', () => {
  const p = new Player(floor()); p.setTracking({ position: v(.5, 1.6, .2), quaternion: Q }); p.teleport(v(1, 2, 3)); p.turn(90);
  near(p.headPosition.x, 1, 1e-9, 'x'); near(p.headPosition.z, 3, 1e-9, 'z');
  near(v(0, 0, -1).rotateY(p.yaw).x, 1, 1e-9, 'forward now points right');
});
