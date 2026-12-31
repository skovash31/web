// JavaScript port of GorillaLocomotion/Player.cs (c) 2021 Another-Axiom, MIT License.
// https://github.com/Another-Axiom/GorillaLocomotion
//
// update() follows Player.Update() step for step and keeps its names, so the two files can be read
// side by side. What Unity did around that script is here as well: the transform hierarchy
// (tracked head and hands under a moving rig) and the Rigidbody (see _physicsStep).
import { Vec3 } from './Vec3.js';

const DOWN = new Vec3(0, -1, 0);

/** Values serialized in the original "Gorilla Rig" prefab. */
export const DEFAULTS = {
  velocityHistorySize: 8,
  maxArmLength: 1.5,
  unStickDistance: 1,
  velocityLimit: 0.4,
  maxJumpSpeed: 6.5,
  jumpMultiplier: 1.1,
  minimumRaycastDistance: 0.05,
  defaultSlideFactor: 0.03,
  defaultPrecision: 0.995,
  leftHandOffset: { x: 0, y: 0, z: 0 },
  rightHandOffset: { x: 0, y: 0, z: 0 },
  headRadius: 0.15,       // SphereCollider on the camera
  bodyRadius: 0.15,       // CapsuleCollider under the camera
  bodyHeight: 0.5,
  bodyOffset: { x: 0, y: -0.24, z: 0.06 }, // z is mirrored: forward is -z here, +z in Unity
  gravity: 9.81,
  friction: 0.6,          // Unity's default physic material
  disableMovement: false,
};

export class Player {
  /** @param world PhysicsWorld @param options overrides for DEFAULTS */
  constructor(world, options = {}) {
    Object.assign(this, structuredClone(DEFAULTS), options);
    this.world = world;
    this.position = new Vec3();  // transform.position of the rig
    this.yaw = 0;                // rig rotation about +Y, radians
    this.velocity = new Vec3();  // playerRigidBody.velocity
    const pose = y => ({ position: new Vec3(0, y, 0), quaternion: { x: 0, y: 0, z: 0, w: 1 } });
    this.tracking = { head: pose(1.6), left: pose(1.2), right: pose(1.2) };
    this.leftHandFollower = new Vec3();
    this.rightHandFollower = new Vec3();
    this.initializeValues();
  }

  /** Feed raw tracked poses, in rig space, once per frame. Each is { position, quaternion }; omit one to keep its last pose. */
  setTracking(head, left, right) {
    for (const [k, p] of [['head', head], ['left', left], ['right', right]]) if (p) {
      this.tracking[k].position = Vec3.from(p.position);
      const q = p.quaternion; this.tracking[k].quaternion = { x: q.x, y: q.y, z: q.z, w: q.w };
    }
  }

  get headPosition() { return this._toWorld(this.tracking.head.position); }
  _toWorld(p) { return p.rotateY(this.yaw).add(this.position); }

  initializeValues() {
    this.velocityHistory = Array.from({ length: this.velocityHistorySize }, () => new Vec3());
    this.velocityIndex = 0;
    this.denormalizedVelocityAverage = new Vec3();
    this.lastLeftHandPosition = this._currentHandPosition('left');
    this.lastRightHandPosition = this._currentHandPosition('right');
    this.leftHandFollower = this.lastLeftHandPosition;
    this.rightHandFollower = this.lastRightHandPosition;
    this.lastHeadPosition = this.headPosition;
    this.lastPosition = this.position;
    this.wasLeftHandTouching = false;
    this.wasRightHandTouching = false;
    this.leftHandHit = this.rightHandHit = null; // extra: surface last touched, handy for sounds and haptics
  }

  /** Put the head at a world position and forget all motion. */
  teleport(headWorld, yaw = this.yaw) {
    this.yaw = yaw;
    this.position = Vec3.from(headWorld).sub(this.tracking.head.position.rotateY(yaw));
    this.velocity = new Vec3();
    this.initializeValues();
  }

  // CurrentLeftHandPosition / CurrentRightHandPosition
  _currentHandPosition(side) {
    const t = this.tracking[side], offset = Vec3.from(side === 'left' ? this.leftHandOffset : this.rightHandOffset);
    const hand = this._toWorld(t.position.add(offset.applyQuat(t.quaternion))), head = this.headPosition;
    const fromHead = hand.sub(head);
    return fromHead.magnitude < this.maxArmLength ? hand : head.add(fromHead.normalized.mul(this.maxArmLength));
  }

  /** Advance one rendered frame. */
  update(deltaTime) {
    const dt = Math.min(Math.max(deltaTime, 1e-3), 0.05);
    this._physicsStep(dt);

    let leftHandColliding = false, rightHandColliding = false;
    let firstIterationLeftHand = new Vec3(), firstIterationRightHand = new Vec3(), hit;
    const gravityReach = DOWN.mul(2 * 9.8 * dt * dt);

    // left hand
    let distanceTraveled = this._currentHandPosition('left').sub(this.lastLeftHandPosition).add(gravityReach);
    if ((hit = this._iterativeCollisionSphereCast(this.lastLeftHandPosition, this.minimumRaycastDistance, distanceTraveled, this.defaultPrecision, true))) {
      // this lets you stick to the position you touch; as long as you keep touching the surface this is the zero point for that hand
      firstIterationLeftHand = (this.wasLeftHandTouching ? this.lastLeftHandPosition : hit.end).sub(this._currentHandPosition('left'));
      this.velocity = new Vec3();
      leftHandColliding = true;
      this.leftHandHit = hit.hit;
    }

    // right hand
    distanceTraveled = this._currentHandPosition('right').sub(this.lastRightHandPosition).add(gravityReach);
    if ((hit = this._iterativeCollisionSphereCast(this.lastRightHandPosition, this.minimumRaycastDistance, distanceTraveled, this.defaultPrecision, true))) {
      firstIterationRightHand = (this.wasRightHandTouching ? this.lastRightHandPosition : hit.end).sub(this._currentHandPosition('right'));
      this.velocity = new Vec3();
      rightHandColliding = true;
      this.rightHandHit = hit.hit;
    }

    // average or add: averaging lets you grab with both hands at the same time
    let rigidBodyMovement = firstIterationLeftHand.add(firstIterationRightHand);
    if ((leftHandColliding || this.wasLeftHandTouching) && (rightHandColliding || this.wasRightHandTouching)) rigidBodyMovement = rigidBodyMovement.mul(0.5);

    // check valid head movement
    const head = this.headPosition;
    if ((hit = this._iterativeCollisionSphereCast(this.lastHeadPosition, this.headRadius, head.add(rigidBodyMovement).sub(this.lastHeadPosition), this.defaultPrecision, false))) {
      rigidBodyMovement = hit.end.sub(this.lastHeadPosition);
      // last check to make sure the head won't phase through geometry
      const path = head.sub(this.lastHeadPosition).add(rigidBodyMovement);
      if (this.world.raycast(this.lastHeadPosition, path, path.magnitude + this.headRadius * this.defaultPrecision * 0.999)) {
        rigidBodyMovement = this.lastHeadPosition.sub(head);
      }
    }

    this.position = this.position.add(rigidBodyMovement);
    this.lastHeadPosition = this.headPosition;

    // final left hand position
    const bothHands = () => (leftHandColliding || this.wasLeftHandTouching) && (rightHandColliding || this.wasRightHandTouching);
    distanceTraveled = this._currentHandPosition('left').sub(this.lastLeftHandPosition);
    if ((hit = this._iterativeCollisionSphereCast(this.lastLeftHandPosition, this.minimumRaycastDistance, distanceTraveled, this.defaultPrecision, !bothHands()))) {
      this.lastLeftHandPosition = hit.end;
      leftHandColliding = true;
      this.leftHandHit = hit.hit;
    } else this.lastLeftHandPosition = this._currentHandPosition('left');

    // final right hand position
    distanceTraveled = this._currentHandPosition('right').sub(this.lastRightHandPosition);
    if ((hit = this._iterativeCollisionSphereCast(this.lastRightHandPosition, this.minimumRaycastDistance, distanceTraveled, this.defaultPrecision, !bothHands()))) {
      this.lastRightHandPosition = hit.end;
      rightHandColliding = true;
      this.rightHandHit = hit.hit;
    } else this.lastRightHandPosition = this._currentHandPosition('right');

    this._storeVelocities(dt);

    if ((rightHandColliding || leftHandColliding) && !this.disableMovement) {
      const speed = this.denormalizedVelocityAverage.magnitude;
      if (speed > this.velocityLimit) {
        this.velocity = speed * this.jumpMultiplier > this.maxJumpSpeed
          ? this.denormalizedVelocityAverage.normalized.mul(this.maxJumpSpeed)
          : this.denormalizedVelocityAverage.mul(this.jumpMultiplier);
      }
    }

    // check to see if a hand is stuck and we should unstick it
    if (leftHandColliding && this._shouldUnstick('left', this.lastLeftHandPosition)) {
      this.lastLeftHandPosition = this._currentHandPosition('left');
      leftHandColliding = false;
    }
    if (rightHandColliding && this._shouldUnstick('right', this.lastRightHandPosition)) {
      this.lastRightHandPosition = this._currentHandPosition('right');
      rightHandColliding = false;
    }

    this.leftHandFollower = this.lastLeftHandPosition;
    this.rightHandFollower = this.lastRightHandPosition;
    this.wasLeftHandTouching = leftHandColliding;
    this.wasRightHandTouching = rightHandColliding;
  }

  _shouldUnstick(side, last) {
    const current = this._currentHandPosition(side), head = this.headPosition, reach = current.sub(head);
    return current.sub(last).magnitude > this.unStickDistance &&
      !this.world.sphereCast(head, this.minimumRaycastDistance * this.defaultPrecision, reach, reach.magnitude - this.minimumRaycastDistance);
  }

  /** Returns { end, hit } or null. */
  _iterativeCollisionSphereCast(startPosition, sphereRadius, movementVector, precision, singleHand) {
    // first spherecast from the starting position to the final position
    const first = this._collisionsSphereCast(startPosition, sphereRadius * precision, movementVector, precision);
    if (first) {
      // If we hit a surface, slide a bit along it, so two-handed grabs don't stick 100% and a hand pushing along a wall
      // while your head is braced slips a little.
      const target = startPosition.add(movementVector);
      const slipPercentage = first.hit.collider.slipPercentage ?? (!singleHand ? this.defaultSlideFactor : 0.001);
      const slide = target.sub(first.end).projectOnPlane(first.hit.normal).mul(slipPercentage);

      // hit something while sliding: stop there
      const second = this._collisionsSphereCast(first.end, sphereRadius, slide, precision * precision);
      if (second) return second;
      // otherwise move closer to the true point, since sliding could have moved us off the surface
      const from = slide.add(first.end);
      const third = this._collisionsSphereCast(from, sphereRadius, target.sub(from), precision * precision * precision);
      if (third) return third;
      // sliding got us around a corner or something strange; just don't do the slide
      return first;
    }
    // sanity check with a smaller sphere, for when the first one was already touching a surface and so didn't trigger
    const small = this._collisionsSphereCast(startPosition, sphereRadius * precision * 0.66,
      movementVector.normalized.mul(movementVector.magnitude + sphereRadius * precision * 0.34), precision * 0.66);
    return small && { end: startPosition, hit: small.hit };
  }

  /** A souped-up spherecast that also keeps the sphere a full radius off whatever it touches. Returns { end, hit } or null. */
  _collisionsSphereCast(startPosition, sphereRadius, movementVector, precision) {
    const w = this.world;
    const hit = w.sphereCast(startPosition, sphereRadius * precision, movementVector, movementVector.magnitude + sphereRadius * (1 - precision));
    if (hit) {
      // aim for a position one sphereRadius away from the surface along its normal
      const end = hit.point.add(hit.normal.mul(sphereRadius)), move = end.sub(startPosition), p2 = precision * precision;
      // check the path from the original position to that intended final position
      let inner = w.sphereCast(startPosition, sphereRadius * p2, move, move.magnitude + sphereRadius * (1 - p2));
      if (inner) return { end: startPosition.add(move.normalized.mul(Math.max(0, hit.distance - sphereRadius * (1 - p2)))), hit: inner };
      // bonus raycast in case something odd happened with the spherecast; helps prevent clipping through geometry
      inner = w.raycast(startPosition, move, move.magnitude + sphereRadius * p2 * 0.999);
      if (inner) return { end: startPosition, hit: inner };
      return { end, hit };
    }
    // anti-clipping through geometry check
    const ray = w.raycast(startPosition, movementVector, movementVector.magnitude + sphereRadius * precision * 0.999);
    return ray && { end: startPosition, hit: ray };
  }

  isHandTouching(forLeftHand) { return forLeftHand ? this.wasLeftHandTouching : this.wasRightHandTouching; }

  /** Turn around the head. Positive is clockwise seen from above, as in Unity. */
  turn(degrees) {
    const rad = -degrees * Math.PI / 180, head = this.headPosition;
    this.position = this.position.sub(head).rotateY(rad).add(head);
    this.yaw += rad;
    this.denormalizedVelocityAverage = this.denormalizedVelocityAverage.rotateY(rad);
    this.velocityHistory = this.velocityHistory.map(v => v.rotateY(rad));
  }

  _storeVelocities(dt) {
    this.velocityIndex = (this.velocityIndex + 1) % this.velocityHistorySize;
    const oldestVelocity = this.velocityHistory[this.velocityIndex];
    const currentVelocity = this.position.sub(this.lastPosition).mul(1 / dt);
    this.denormalizedVelocityAverage = this.denormalizedVelocityAverage.add(currentVelocity.sub(oldestVelocity).mul(1 / this.velocityHistorySize));
    this.velocityHistory[this.velocityIndex] = currentVelocity;
    this.lastPosition = this.position;
  }

  /** Body physics only, no hands: for flat-screen players who move by setting `velocity`. */
  stepBody(deltaTime) {
    this._physicsStep(Math.min(Math.max(deltaTime, 1e-3), 0.05));
    this.lastHeadPosition = this.headPosition;
    this.lastPosition = this.position;
  }

  // Stand-in for the Unity Rigidbody (gravity on, rotation frozen, continuous collision) with the prefab's
  // head sphere and body capsule. The capsule is swept as its two end spheres, 0.2 m apart.
  _physicsStep(dt) {
    this.velocity = this.velocity.add(DOWN.mul(this.gravity * dt));
    const q = this.tracking.head.quaternion;
    const f = new Vec3(0, 0, -1).applyQuat(q), headYaw = this.yaw + Math.atan2(-f.x, -f.z);
    const body = Vec3.from(this.bodyOffset).rotateY(headYaw), half = Math.max(0, this.bodyHeight / 2 - this.bodyRadius);
    const spheres = [[new Vec3(), this.headRadius], [body.add(new Vec3(0, half, 0)), this.bodyRadius], [body.add(new Vec3(0, -half, 0)), this.bodyRadius]];

    const steps = Math.max(1, Math.ceil(this.velocity.magnitude * dt / (Math.min(this.headRadius, this.bodyRadius) * 0.5)));
    for (let s = 0; s < steps; s++) {
      this.position = this.position.add(this.velocity.mul(dt / steps));
      for (let i = 0; i < 6; i++) {
        let moved = false;
        for (const [offset, radius] of spheres) {
          const c = this.world.deepestContact(this.headPosition.add(offset), radius);
          if (!c) continue;
          moved = true;
          this.position = this.position.add(c.normal.mul(c.depth));
          const vn = this.velocity.dot(c.normal);
          if (vn < 0) {
            const tangent = this.velocity.sub(c.normal.mul(vn)), speed = tangent.magnitude;
            this.velocity = speed > 1e-6 ? tangent.mul(Math.max(0, 1 - this.friction * -vn / speed)) : new Vec3();
          }
        }
        if (!moved) break;
      }
    }
  }
}
