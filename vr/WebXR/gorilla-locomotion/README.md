# gorilla-locomotion-js

JavaScript port of [Another-Axiom/GorillaLocomotion](https://github.com/Another-Axiom/GorillaLocomotion), the arm-based
movement from Gorilla Tag. Plain ES modules, no dependencies, no build step. MIT licensed, like the original.

| File | What it is |
| --- | --- |
| `Player.js` | Port of `Player.cs`: same steps, same names, tuning taken from the original rig prefab. Also stands in for the Unity Rigidbody. |
| `Physics.js` | Replaces `UnityEngine.Physics`: sphere casts and raycasts against static triangles. `slipPercentage` on a collider replaces `Surface.cs`. |
| `Vec3.js` | Small vector class. |

## Use it with three.js and WebXR

```js
import { Player, PhysicsWorld } from './gorilla-locomotion/index.js';

const world = new PhysicsWorld();
world.addBox({ x: 0, y: -0.5, z: 0 }, { x: 50, y: 1, z: 50 });                       // center, size
world.addBox({ x: 4, y: 1, z: 0 }, { x: 1, y: 3, z: 1 }, { slipPercentage: 1 });     // icy block
// or any mesh: world.addMesh(worldSpacePositions, indices, { slipPercentage })

const player = new Player(world);
player.teleport({ x: 0, y: 2, z: 0 });                                                // head position

// every frame. The camera and controllers are children of `rig`; pass their poses in rig space.
player.setTracking(
  { position: camera.position, quaternion: camera.quaternion },
  { position: leftGrip.position, quaternion: leftGrip.quaternion },
  { position: rightGrip.position, quaternion: rightGrip.quaternion });
player.update(deltaSeconds);
rig.position.copy(player.position);
rig.rotation.y = player.yaw;
leftHandModel.position.copy(player.leftHandFollower);    // world space: where the hands really are
rightHandModel.position.copy(player.rightHandFollower);
```

In WebXR, three.js writes the camera pose late in the frame. Read poses from `XRFrame.getViewerPose` and `getPose` if you
want none of that latency.

Other calls: `player.turn(45)` (positive is right), `player.isHandTouching(forLeftHand)`, `player.velocity`,
`player.disableMovement`, `player.leftHandHit.collider`. Pass overrides as the second constructor argument, for example
`new Player(world, { maxJumpSpeed: 8 })`; see `DEFAULTS` in `Player.js`.

## Differences from Unity

- Right-handed axes: forward is `-z`. The algorithm does not care; the body offset and `turn()` account for it.
- Physics runs once per rendered frame, not on a fixed 50 Hz step.
- The body capsule collides as two spheres 0.2 m apart. Only static geometry is supported.

Tests: `node --test`
