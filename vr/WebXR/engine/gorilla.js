// Gorilla Tag style movement: push off solid objects with your hands to run, jump and climb.
// The hand logic and settings are ported from GorillaLocomotion (Player.cs and its Gorilla Rig prefab).
// The collisions, body physics and keyboard controls are written for this engine.
//
// GorillaLocomotion - MIT License - Copyright (c) 2021 Another-Axiom
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
// associated documentation files (the "Software"), to deal in the Software without restriction,
// including without limitation the rights to use, copy, modify, merge, publish, distribute,
// sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included in all copies or
// substantial portions of the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
// NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
// NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
// DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
// OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
import * as THREE from 'three';
import { createMonkey } from './monkey.js';

// From the original prefab
const MAX_ARM = 1.5;
const UNSTICK = 1;
const MIN_LAUNCH = 0.4;     // slower pushes than this do not throw you
const MAX_LAUNCH = 6.5;
const LAUNCH_BOOST = 1.1;
const HAND_RADIUS = 0.05;
const BODY_RADIUS = 0.15;
const SLIDE_ONE_HAND = 0.001;
const SLIDE_TWO_HANDS = 0.03;
const LAUNCH_WINDOW = 0.11; // seconds of movement averaged into a launch (8 frames at 72 Hz)

const GRAVITY = 9.8;
const FRICTION = 6;         // m/s lost per second while the body slides on the ground
const MAX_FALL = 20;
const BODY = [0, -0.2, -0.4]; // spheres below the head; your head rests about 0.55 m off the ground
const SKIN = 0.001;

// Without a headset
const RUN = 5;
const CLIMB = 3;
const JUMP = 5.5;

const UP = new THREE.Vector3(0, 1, 0);

// solids: meshes made with g.box() or g.ball() that do not move. model: the player's body, see monkey.js.
// spawn: where the player's feet start.
export function createGorilla(g, { solids, model, spawn = [0, 0, 0] }) {
  const shapes = solids.map(mesh => {
    mesh.updateWorldMatrix(true, false);
    const { width, height, depth, radius } = mesh.geometry.parameters;
    const shape = { centre: new THREE.Vector3(), turn: new THREE.Quaternion() };
    mesh.matrixWorld.decompose(shape.centre, shape.turn, new THREE.Vector3());
    if (radius) shape.radius = radius;
    else {
      shape.half = new THREE.Vector3(width, height, depth).multiplyScalar(0.5);
      shape.back = shape.turn.clone().invert();
    }
    shape.bound = radius ?? shape.half.length();
    return shape;
  });

  // Moves a sphere out of everything it overlaps and returns the surface directions it touched.
  const local = new THREE.Vector3();
  function pushOut(position, radius) {
    const normals = [];
    for (const shape of shapes) {
      local.subVectors(position, shape.centre);
      if (local.length() > shape.bound + radius + SKIN) continue;
      const normal = new THREE.Vector3();
      let gap;
      if (shape.radius) {
        gap = local.length() - shape.radius;
        normal.copy(local).normalize();
      } else {
        const { half } = shape;
        local.applyQuaternion(shape.back);
        const nearest = local.clone().clamp(half.clone().negate(), half);
        normal.subVectors(local, nearest);
        gap = normal.length();
        if (gap > 1e-9) normal.divideScalar(gap);
        else {
          // The centre is inside the box: leave through the closest side.
          const axis = ['x', 'y', 'z'].reduce((a, b) =>
            half[b] - Math.abs(local[b]) < half[a] - Math.abs(local[a]) ? b : a);
          gap = Math.abs(local[axis]) - half[axis];
          normal.set(0, 0, 0)[axis] = Math.sign(local[axis]) || 1;
        }
        normal.applyQuaternion(shape.turn);
      }
      if (gap > radius + SKIN) continue;
      if (gap < radius) position.addScaledVector(normal, radius - gap);
      normals.push(normal);
    }
    return normals;
  }

  // Moves a hand until it touches something. There it sticks, apart from a small slide.
  function moveHand(from, to, slide) {
    const move = new THREE.Vector3().subVectors(to, from);
    const steps = Math.max(1, Math.ceil(move.length() / (HAND_RADIUS * 0.8)));
    const position = new THREE.Vector3();
    for (let i = 1; i <= steps; i++) {
      position.copy(from).addScaledVector(move, i / steps);
      // Only surfaces the hand moves into count, so lifting a hand off lets go at once.
      const normal = pushOut(position, HAND_RADIUS).find(n => n.dot(move) < 0);
      if (!normal) continue;
      position.add(new THREE.Vector3().subVectors(to, position).projectOnPlane(normal).multiplyScalar(slide));
      pushOut(position, HAND_RADIUS);
      return { position, hit: true };
    }
    return { position: to.clone(), hit: false };
  }

  function moveBody(from, to) {
    const move = new THREE.Vector3().subVectors(to, from);
    const steps = Math.max(1, Math.ceil(move.length() / (BODY_RADIUS * 0.6)));
    const position = from.clone();
    let normals = [];
    for (let i = 0; i < steps; i++) {
      position.addScaledVector(move, 1 / steps);
      const touched = [];
      for (let pass = 0; pass < 2; pass++) {
        for (const offset of BODY) {
          position.y += offset;
          touched.push(...pushOut(position, BODY_RADIUS));
          position.y -= offset;
        }
      }
      if (touched.length) normals = touched;
    }
    return { position, normals };
  }

  const { player, camera } = g;
  const velocity = new THREE.Vector3();
  let history = [];
  let normals = [];
  let lastHead = null;
  let lastHeadLocal = new THREE.Vector3();
  let lastYaw = player.rotation.y;
  const arms = new Map(); // where each hand really is
  const monkey = createMonkey(model, { firstPerson: true });
  g.scene.add(monkey.object);

  function getArm(hand) {
    let arm = arms.get(hand);
    if (!arm) {
      arm = { last: null, touching: false };
      arms.set(hand, arm);
    }
    return arm;
  }

  function handPosition(hand, head) {
    const reach = hand.grip.getWorldPosition(new THREE.Vector3()).sub(head).clampLength(0, MAX_ARM);
    return reach.add(head);
  }

  function respawn() {
    const head = camera.getWorldPosition(new THREE.Vector3());
    lastHead = new THREE.Vector3(spawn[0], spawn[1] + 0.6, spawn[2]);
    player.position.add(lastHead).sub(head);
    velocity.set(0, 0, 0);
    history = [];
    for (const arm of arms.values()) { arm.last = null; arm.touching = false; }
  }

  // Keyboard: run with WASD, run into something to climb it, Space jumps off whatever you touch.
  function keyboard(dt) {
    const x = g.key('KeyD', 'ArrowRight') - g.key('KeyA', 'ArrowLeft');
    const z = g.key('KeyW', 'ArrowUp') - g.key('KeyS', 'ArrowDown');
    const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const wish = new THREE.Vector3().crossVectors(forward, UP).multiplyScalar(x)
      .addScaledVector(forward, z).clampLength(0, 1);
    const grounded = normals.some(n => n.y > 0.6);
    const wall = normals.find(n => Math.abs(n.y) <= 0.6);
    if (wish.lengthSq()) {
      const grip = 1 - Math.exp(-(grounded || wall ? 12 : 2) * dt);
      velocity.x += (wish.x * RUN - velocity.x) * grip;
      velocity.z += (wish.z * RUN - velocity.z) * grip;
      if (wall && wish.dot(wall) < -0.3) velocity.y = Math.max(velocity.y, CLIMB);
    }
    if (g.keyPressed('Space') && (grounded || wall)) {
      velocity.y = JUMP;
      if (!grounded) velocity.addScaledVector(wall, JUMP);
    }
  }

  function update(dt) {
    if (dt <= 0) return;
    const head = camera.getWorldPosition(new THREE.Vector3());
    if (!lastHead) { respawn(); head.copy(lastHead); }
    // Entering or leaving VR, or recentring, moves the camera in one jump. Stay where we were.
    else if (camera.position.distanceTo(lastHeadLocal) > 0.5) {
      player.position.add(lastHead).sub(head);
      head.copy(lastHead);
      for (const arm of arms.values()) { arm.last = null; arm.touching = false; }
    }
    lastHeadLocal.copy(camera.position);

    // Snap turning goes round the head, so take the hands and momentum along.
    const turned = player.rotation.y - lastYaw;
    lastYaw = player.rotation.y;
    if (turned) {
      velocity.applyAxisAngle(UP, turned);
      for (const entry of history) entry.move.applyAxisAngle(UP, turned);
      for (const arm of arms.values()) {
        arm.last?.sub(head).applyAxisAngle(UP, turned).add(head);
        arm.touching = false;
      }
    }

    const hands = g.inXR ? g.hands.filter(hand => hand.grip.visible) : [];
    for (const [hand, arm] of arms) {
      if (hands.includes(hand)) continue;
      arm.touching = false;
      arm.last = null;
    }

    // 1. How far does each touching hand push the body?
    const push = new THREE.Vector3();
    let braced = 0;
    let anyHit = false;
    for (const hand of hands) {
      const arm = getArm(hand);
      const now = handPosition(hand, head);
      arm.last ??= moveHand(head, now, 0).position;
      const target = now.clone();
      target.y -= 2 * GRAVITY * dt * dt;
      const { position, hit } = moveHand(arm.last, target, SLIDE_ONE_HAND);
      arm.hit = hit;
      if (hit) {
        // A hand that was already touching stays put, and the body moves instead.
        push.add(arm.touching ? arm.last : position).sub(now);
        anyHit = true;
      }
      if (hit || arm.touching) braced++;
    }
    if (braced > 1) push.divideScalar(braced);

    // 2. Move the body: by the hands if they touch, otherwise by momentum and gravity.
    if (!anyHit) {
      if (!g.inXR) keyboard(dt);
      velocity.y = Math.max(velocity.y - GRAVITY * dt, -MAX_FALL);
      if (normals.some(n => n.y > 0.6)) {
        const speed = Math.hypot(velocity.x, velocity.z);
        const keep = speed ? Math.max(0, speed - FRICTION * dt) / speed : 0;
        velocity.x *= keep;
        velocity.z *= keep;
      }
      push.copy(velocity).multiplyScalar(dt);
    }
    const body = moveBody(lastHead, head.clone().add(push));
    normals = body.normals;
    const moved = body.position.clone().sub(head);
    player.position.add(moved);
    lastHead = body.position;
    if (lastHead.y < -20) return respawn();

    // 3. Put the visible hands where they really are: on the surface, not inside it.
    let touching = false;
    for (const hand of hands) {
      const arm = getArm(hand);
      const now = handPosition(hand, lastHead);
      const { position, hit } = moveHand(arm.last, now, braced > 1 ? SLIDE_TWO_HANDS : SLIDE_ONE_HAND);
      arm.last = position;
      let touch = arm.hit || hit;
      if (touch && arm.last.distanceTo(now) > UNSTICK) {
        const free = moveHand(lastHead, now, 0);
        if (!free.hit) { arm.last = now; touch = false; }
      }
      if (touch && !arm.touching) { hand.pulse(0.3, 30); g.beep(110, 0.06, 'triangle', 0.15); }
      arm.touching = touch;
      touching ||= touch;
    }

    // 4. The recent body speed becomes the launch when the hands let go.
    history.push({ move: moved, dt });
    let time = history.reduce((sum, entry) => sum + entry.dt, 0);
    while (history.length > 1 && time - history[0].dt >= LAUNCH_WINDOW) time -= history.shift().dt;
    if (touching) {
      velocity.set(0, 0, 0);
      for (const entry of history) velocity.add(entry.move);
      velocity.divideScalar(Math.max(time, LAUNCH_WINDOW));
      if (velocity.length() > MIN_LAUNCH) velocity.multiplyScalar(LAUNCH_BOOST).clampLength(0, MAX_LAUNCH);
      else velocity.set(0, 0, 0);
    }
    for (const normal of normals) {
      const into = velocity.dot(normal);
      if (into < 0) velocity.addScaledVector(normal, -into);
    }
    drawMonkey(hands, dt);
  }

  // The level direction the player faces, also when looking straight up or down.
  function facing() {
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const top = UP.clone().applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    return forward.addScaledVector(top, -forward.y).setY(0).normalize();
  }

  // Paw position for a hand that is being tracked.
  function trackedPaw(hand, side) {
    const turn = hand.pointer.getWorldQuaternion(new THREE.Quaternion());
    return {
      palm: arms.get(hand).last,
      fingers: new THREE.Vector3(0, 0, -1).applyQuaternion(turn),
      back: new THREE.Vector3(side === 'left' ? -1 : 1, 0, 0).applyQuaternion(turn), // palms face each other
    };
  }

  // Paw position without a controller: knuckle-run, climb or fall, depending on what the body does.
  let stride = 0;
  function animatedPaw(side, forward) {
    const sign = side === 'left' ? -1 : 1;
    const swing = stride + (side === 'left' ? 0 : Math.PI);
    const speed = Math.min(Math.hypot(velocity.x, velocity.z) / 2, 1);
    const grounded = normals.some(n => n.y > 0.6);
    const climbing = !grounded && normals.length > 0;
    let ahead = 0.4 + 0.25 * speed * Math.cos(swing);
    let height = -0.5 + 0.25 * speed * Math.max(0, -Math.sin(swing));
    if (climbing) { ahead = 0.5; height = 0.2 * Math.cos(swing); }
    else if (!grounded) { ahead = 0.5; height = -0.2; }
    // Out to the side first, then ahead, so the paws do not end up in front of the eyes.
    const beside = lastHead.clone()
      .addScaledVector(new THREE.Vector3().crossVectors(forward, UP), sign * (climbing ? 0.42 : 0.25));
    beside.y += climbing ? height : -0.1;
    const start = moveHand(lastHead, beside, 0).position;
    const target = beside.clone().addScaledVector(forward, ahead);
    target.y = lastHead.y + height;
    return {
      palm: moveHand(start, target, 0).position,
      fingers: climbing ? UP.clone() : forward.clone(),
      back: climbing ? forward.clone().negate() : UP.clone(),
    };
  }

  function drawMonkey(hands, dt) {
    const forward = facing();
    stride += velocity.length() * dt * 3;
    const paw = side => {
      const hand = hands.find(h => (h.side === 'left' ? 'left' : 'right') === side);
      return hand ? trackedPaw(hand, side) : animatedPaw(side, forward);
    };
    monkey.pose({ head: lastHead, forward, left: paw('left'), right: paw('right') });
  }

  return { update, respawn, velocity, isTouching: hand => arms.get(hand)?.touching ?? false };
}
