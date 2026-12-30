// Poses a rigged monkey (games/models/Monkey.glb): body under the head, arms reaching for the hands.
import * as THREE from 'three';

// Sizes in the model file. It stands at y = 0, faces +z and holds its arms out sideways.
const EYES = { height: 1.85, forward: 0.35 };
const WRIST_TO_PALM = 0.18;

const X = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

// eyeHeight: metres from the ground to the eyes. firstPerson hides the head, which would block the view.
export function createMonkey(model, { eyeHeight = 0.55, firstPerson = false } = {}) {
  const object = new THREE.Group();
  const scale = eyeHeight / EYES.height;
  object.add(model);
  object.updateMatrixWorld(true);

  const bone = name => {
    const found = model.getObjectByName(name);
    if (!found) throw new Error(`The monkey model has no bone called ${name}`);
    return found;
  };
  const at = part => part.getWorldPosition(new THREE.Vector3());
  const arms = {};
  for (const [side, letter, sign] of [['left', 'L', 1], ['right', 'R', -1]]) {
    const parts = ['UpperArm', 'LowerArm', 'Hand'].map(name => bone(name + letter));
    const [upper, lower, hand] = parts;
    arms[side] = {
      sign, upper, lower, hand,
      rest: new Map(parts.map(part => [part, part.getWorldQuaternion(new THREE.Quaternion())])),
      upperLength: at(upper).distanceTo(at(lower)) * scale,
      lowerLength: at(lower).distanceTo(at(hand)) * scale,
      lowerStart: lower.position.clone(),
      handStart: hand.position.clone(),
    };
  }
  // Bones move the mesh far from where it was loaded, so the usual off-screen check is wrong.
  model.traverse(part => { part.frustumCulled = false; });
  if (firstPerson) bone('Head').scale.setScalar(0.001);
  object.scale.setScalar(scale);

  function turnTo(part, worldTurn) {
    const parent = part.parent.getWorldQuaternion(new THREE.Quaternion());
    part.quaternion.copy(parent.invert().multiply(worldTurn));
    part.updateMatrixWorld(true);
  }

  function poseArm(arm, { palm, fingers, back }) {
    const side = X.clone().multiplyScalar(arm.sign);
    const wrist = palm.clone().addScaledVector(fingers, -WRIST_TO_PALM * scale);
    const shoulder = at(arm.upper);
    const reach = wrist.clone().sub(shoulder);
    // Your arms may be longer than the monkey's, so its arms stretch to keep the paws in place.
    const stretch = Math.max(1, reach.length() / ((arm.upperLength + arm.lowerLength) * 0.98));
    const a = arm.upperLength * stretch;
    const b = arm.lowerLength * stretch;
    const distance = Math.max(reach.length(), Math.abs(a - b) + 0.01);
    reach.normalize();

    // Bend the elbow outwards and backwards.
    const bend = new THREE.Vector3(arm.sign * 0.7, -0.3, -0.5).applyQuaternion(object.quaternion)
      .projectOnPlane(reach).normalize();
    const cos = THREE.MathUtils.clamp((a * a + distance * distance - b * b) / (2 * a * distance), -1, 1);
    const elbow = shoulder.clone().addScaledVector(reach, a * cos)
      .addScaledVector(bend, a * Math.sqrt(1 - cos * cos));

    const aim = (part, direction) => {
      const from = side.clone().applyQuaternion(object.quaternion);
      turnTo(part, new THREE.Quaternion().setFromUnitVectors(from, direction)
        .multiply(object.quaternion).multiply(arm.rest.get(part)));
    };
    arm.lower.position.copy(arm.lowerStart).multiplyScalar(stretch);
    arm.hand.position.copy(arm.handStart).multiplyScalar(stretch);
    aim(arm.upper, elbow.clone().sub(shoulder).normalize());
    aim(arm.lower, wrist.clone().sub(at(arm.lower)).normalize());

    // In the model file: fingers point sideways, the back of the hand up.
    const basis = (f, u) => new THREE.Matrix4().makeBasis(f, u, new THREE.Vector3().crossVectors(f, u));
    const turn = basis(fingers, back).multiply(basis(side, UP).transpose());
    turnTo(arm.hand, new THREE.Quaternion().setFromRotationMatrix(turn).multiply(arm.rest.get(arm.hand)));
  }

  return {
    object,
    // head: eye position. forward: level direction the body faces.
    // left and right: { palm, fingers, back }, a position and two directions at right angles.
    pose({ head, forward, left, right }) {
      object.rotation.y = Math.atan2(forward.x, forward.z);
      object.position.copy(head).addScaledVector(forward, -EYES.forward * scale);
      object.position.y -= eyeHeight;
      object.updateMatrixWorld(true);
      poseArm(arms.left, left);
      poseArm(arms.right, right);
    },
  };
}
