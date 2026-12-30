// WebXR engine on Three.js. Used for games that set `xr: 'vr'` or `xr: 'ar'`.
// Units are metres. The same game is playable without a headset, by mouse, touch and keys.
import * as THREE from 'three';
import { createHelpers } from './common.js';

const REACH = 0.15; // how close a hand must be to grab without pointing

export async function runXR(game) {
  const mode = game.xr === 'ar' ? 'immersive-ar' : 'immersive-vr';
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: mode === 'immersive-ar' });
  renderer.setPixelRatio(devicePixelRatio);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:fixed;inset:0;touch-action:none;display:block';
  document.body.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 500);
  const player = new THREE.Group(); // move this to move the player
  player.add(camera);
  camera.rotation.order = 'YXZ';
  // Camera placement without a headset. In a headset, the real head position is used.
  function resetView() {
    camera.position.set(...(game.view ?? [0, 1.6, 0]));
    camera.rotation.set(0, 0, 0);
    camera.scale.set(1, 1, 1);
  }

  function resize() {
    if (renderer.xr.isPresenting) return;
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  const models = {};
  if (game.models) {
    const [{ GLTFLoader }, { clone }] = await Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/utils/SkeletonUtils.js'),
    ]);
    const loader = new GLTFLoader();
    await Promise.all(Object.entries(game.models).map(async ([name, src]) => {
      const { scene: model } = await loader.loadAsync(src);
      models[name] = () => clone(model);
    }));
  }

  // Hands: one per controller, plus the mouse/touch pointer when not in a headset.
  const grabbables = new Set();
  const raycaster = new THREE.Raycaster();

  function makeHand(pointer, grip) {
    return {
      pointer, grip, side: 'none', connected: false, gamepad: null,
      trigger: false, triggerPressed: false, stick: { x: 0, y: 0 },
      held: null, heldBy: null, track: [], turned: false,
      pulse(strength = 0.5, ms = 50) { this.gamepad?.hapticActuators?.[0]?.pulse?.(strength, ms); },
    };
  }

  function raycast(hand, objects) {
    hand.pointer.updateWorldMatrix(true, false);
    raycaster.ray.origin.setFromMatrixPosition(hand.pointer.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).transformDirection(hand.pointer.matrixWorld);
    return raycaster.intersectObjects(objects, true)[0] ?? null;
  }

  function findGrabbable(hand) {
    const handPosition = hand.grip.getWorldPosition(new THREE.Vector3());
    let nearest = null;
    let nearestDistance = REACH;
    for (const object of grabbables) {
      const distance = new THREE.Box3().setFromObject(object).distanceToPoint(handPosition);
      if (distance < nearestDistance) { nearest = object; nearestDistance = distance; }
    }
    if (nearest) return nearest;
    let object = raycast(hand, [...grabbables])?.object;
    while (object && !grabbables.has(object)) object = object.parent;
    return object ?? null;
  }

  function grab(hand, button) {
    if (hand.held) return;
    const object = findGrabbable(hand);
    if (!object) return;
    for (const other of [...hands, mouse]) if (other.held === object) other.held = null; // hand to hand
    hand.pointer.attach(object);
    hand.held = object;
    hand.heldBy = button;
    hand.track = [];
    object.userData.velocity?.set(0, 0, 0);
    hand.pulse(0.3, 30);
    game.onGrab?.(g, object, hand);
  }

  function release(hand, button) {
    if (!hand.held || (button && hand.heldBy !== button)) return;
    const object = hand.held;
    hand.held = null;
    scene.attach(object);
    const velocity = object.userData.velocity ??= new THREE.Vector3();
    const first = hand.track[0];
    const last = hand.track.at(-1);
    if (first && last.time > first.time) {
      velocity.subVectors(last.position, first.position).divideScalar(last.time - first.time);
    } else velocity.set(0, 0, 0);
    if (hand === mouse) {
      // A mouse cannot move towards the screen, so a flick throws where it points.
      const flick = Math.min(velocity.length() * 2, 10);
      velocity.set(0, 0, -flick).transformDirection(hand.pointer.matrixWorld).multiplyScalar(flick);
    }
    game.onRelease?.(g, object, hand);
  }

  const isHeld = object => [...hands, mouse].some(hand => hand.held === object);

  const hands = [0, 1].map(i => {
    const pointer = renderer.xr.getController(i);
    const grip = renderer.xr.getControllerGrip(i);
    const hand = makeHand(pointer, grip);
    const ray = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -3)]),
      new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.5 }),
    );
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.04, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x5b6478 }),
    );
    ray.raycast = body.raycast = () => {};
    pointer.add(ray);
    grip.add(body);
    player.add(pointer, grip);
    const showHands = game.showHands ?? true;
    body.visible = showHands;

    pointer.addEventListener('connected', ({ data }) => {
      hand.connected = true;
      hand.side = data.handedness;
      hand.gamepad = data.gamepad ?? null;
      ray.visible = showHands && data.targetRayMode !== 'screen';
      if (!data.gripSpace) hand.grip = pointer; // phones have no controller to hold
      else hand.grip = grip;
    });
    pointer.addEventListener('disconnected', () => {
      release(hand);
      hand.connected = hand.trigger = false;
      hand.gamepad = null;
    });
    pointer.addEventListener('selectstart', () => { hand.trigger = hand.triggerPressed = true; grab(hand, 'trigger'); });
    pointer.addEventListener('selectend', () => { hand.trigger = false; release(hand, 'trigger'); });
    pointer.addEventListener('squeezestart', () => grab(hand, 'squeeze'));
    pointer.addEventListener('squeezeend', () => release(hand, 'squeeze'));
    return hand;
  });

  // Mouse and touch
  const mousePointer = new THREE.Object3D();
  camera.add(mousePointer);
  const mouse = makeHand(mousePointer, mousePointer);
  mouse.side = 'mouse';
  mouse.connected = true;
  let looking = false;

  function aimMouse(e) {
    const direction = new THREE.Vector3(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2, 0.5)
      .applyMatrix4(camera.projectionMatrixInverse).normalize();
    mousePointer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction);
  }
  canvas.addEventListener('pointerdown', e => {
    if (renderer.xr.isPresenting || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    aimMouse(e);
    mouse.trigger = mouse.triggerPressed = true;
    grab(mouse, 'trigger');
    looking = !mouse.held;
  });
  canvas.addEventListener('pointermove', e => {
    if (renderer.xr.isPresenting || !e.isPrimary) return;
    if (looking) {
      camera.rotation.y += e.movementX * 0.004;
      camera.rotation.x = helpers.clamp(camera.rotation.x + e.movementY * 0.004, -1.5, 1.5);
    }
    aimMouse(e);
  });
  function mouseUp() {
    looking = mouse.trigger = false;
    release(mouse);
  }
  canvas.addEventListener('pointerup', mouseUp);
  canvas.addEventListener('pointercancel', mouseUp);

  // Keyboard
  const down = new Set();
  const pressed = new Set();
  addEventListener('keydown', e => {
    if (e.code.startsWith('Arrow') || (e.code === 'Space' && e.target === document.body)) e.preventDefault();
    if (!e.repeat) { down.add(e.code); pressed.add(e.code); }
  });
  addEventListener('keyup', e => down.delete(e.code));
  addEventListener('blur', () => down.clear());

  // Walking: left stick or WASD/arrows. Turning: right stick, in 30 degree snaps for comfort.
  const canWalk = game.walk ?? mode === 'immersive-vr';
  const canTurn = game.turn ?? canWalk;
  const speed = game.walkSpeed ?? 2;
  const up = new THREE.Vector3(0, 1, 0);

  function walk(dt) {
    let x = g.key('KeyD', 'ArrowRight') - g.key('KeyA', 'ArrowLeft');
    let z = g.key('KeyS', 'ArrowDown') - g.key('KeyW', 'ArrowUp');
    for (const hand of hands) {
      if (!hand.connected) continue;
      if (hand.side === 'left') { x += hand.stick.x; z += hand.stick.y; }
      if (hand.side === 'right' && canTurn) {
        if (Math.abs(hand.stick.x) < 0.3) hand.turned = false;
        else if (Math.abs(hand.stick.x) > 0.7 && !hand.turned) {
          hand.turned = true;
          // Turn around the head, not the middle of the play area.
          const angle = -Math.sign(hand.stick.x) * Math.PI / 6;
          const head = camera.getWorldPosition(new THREE.Vector3());
          player.position.sub(head).applyAxisAngle(up, angle).add(head);
          player.rotation.y += angle;
        }
      }
    }
    if (!canWalk || (!x && !z)) return;
    const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const right = new THREE.Vector3().crossVectors(forward, up);
    const step = new THREE.Vector3().addScaledVector(right, x).addScaledVector(forward, -z);
    player.position.addScaledVector(step.clampLength(0, 1), speed * dt);
  }

  // Enter VR / AR button
  const button = document.createElement('button');
  const label = mode === 'immersive-ar' ? 'AR' : 'VR';
  button.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);padding:12px 24px;border:0;border-radius:8px;background:#ffce54;color:#14171f;font:600 16px system-ui,sans-serif;cursor:pointer';
  document.body.append(button);
  async function checkSupport() {
    const supported = await navigator.xr?.isSessionSupported(mode).catch(() => false);
    button.disabled = !supported;
    button.style.opacity = supported ? 1 : 0.6;
    button.textContent = supported ? `Enter ${label}`
      : isSecureContext ? `No ${label} headset found` : `${label} needs https`;
  }
  navigator.xr?.addEventListener('devicechange', checkSupport);
  checkSupport();
  button.onclick = async () => {
    const session = await navigator.xr.requestSession(mode, {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['hand-tracking'],
    });
    await renderer.xr.setSession(session);
  };
  renderer.xr.addEventListener('sessionstart', () => { mouseUp(); button.hidden = true; });
  renderer.xr.addEventListener('sessionend', () => {
    for (const hand of hands) { release(hand); hand.trigger = false; }
    button.hidden = false;
    resetView();
    resize();
  });

  const helpers = createHelpers(game);
  let restarting = false;
  const g = {
    ...helpers,
    THREE, scene, camera, renderer, player,
    state: {},
    time: 0,
    get inXR() { return renderer.xr.isPresenting; },
    // Controllers in a headset, otherwise the mouse
    get hands() { return renderer.xr.isPresenting ? hands.filter(hand => hand.connected) : [mouse]; },
    key: (...codes) => codes.some(c => down.has(c)),
    keyPressed: (...codes) => codes.some(c => pressed.has(c)),
    grabbable(object) { object.userData.velocity ??= new THREE.Vector3(); grabbables.add(object); return object; },
    isHeld,
    raycast,
    model(name) {
      if (!models[name]) throw new Error(`Unknown model: ${name}`);
      return models[name]();
    },
    remove(object) {
      for (const hand of [...hands, mouse]) if (hand.held === object) hand.held = null;
      grabbables.delete(object);
      object.removeFromParent();
    },
    // Coloured box or ball, the 3D version of rect() and circle()
    box(w, h, d, color) {
      return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color }));
    },
    ball(r, color) {
      return new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), new THREE.MeshStandardMaterial({ color }));
    },
    // Text floating in the world. Change it with sign.setText('...')
    sign(text, { width = 1, height = 0.25, color = '#fff' } = {}) {
      const picture = document.createElement('canvas');
      picture.width = 1024;
      picture.height = Math.round(1024 * height / width);
      const ctx = picture.getContext('2d');
      const map = new THREE.CanvasTexture(picture);
      map.colorSpace = THREE.SRGBColorSpace;
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide }),
      );
      let current;
      sign.setText = value => {
        if (value === current) return;
        current = value;
        const lines = String(value).split('\n');
        const size = picture.height / lines.length * 0.7;
        ctx.clearRect(0, 0, picture.width, picture.height);
        ctx.fillStyle = color;
        ctx.font = `600 ${size}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        lines.forEach((line, i) => {
          ctx.fillText(line, picture.width / 2, picture.height * (i + 0.5) / lines.length, picture.width);
        });
        map.needsUpdate = true;
      };
      sign.setText(text);
      return sign;
    },
    restart() { restarting = true; },
  };

  function start() {
    restarting = false;
    for (const hand of [...hands, mouse]) if (hand.held) g.remove(hand.held);
    scene.remove(player);
    scene.traverse(object => {
      object.geometry?.dispose();
      for (const material of [object.material].flat()) { material?.map?.dispose(); material?.dispose(); }
    });
    scene.clear();
    grabbables.clear();
    scene.background = mode === 'immersive-ar' ? null : new THREE.Color(game.background ?? '#000');
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(3, 6, 4);
    scene.add(player, new THREE.HemisphereLight(0xffffff, 0x667088, 1.5), sun);
    player.position.set(0, 0, 0);
    player.rotation.set(0, 0, 0);
    if (!renderer.xr.isPresenting) resetView();
    g.state = {};
    g.time = 0;
    game.init?.(g);
  }
  start();

  let last;
  renderer.setAnimationLoop(now => {
    try {
      const dt = Math.min(Math.max(now - (last ?? now), 0) / 1000, 0.05);
      last = now;
      g.time += dt;
      for (const hand of hands) {
        const axes = hand.gamepad?.axes ?? [];
        const offset = axes.length >= 4 ? 2 : 0; // thumbstick comes after the touchpad
        const dead = value => Math.abs(value ?? 0) < 0.15 ? 0 : value;
        hand.stick.x = dead(axes[offset]);
        hand.stick.y = dead(axes[offset + 1]);
      }
      if (canWalk || canTurn) walk(dt);
      for (const hand of [...hands, mouse]) {
        if (!hand.held) continue;
        hand.track.push({ time: now / 1000, position: hand.held.getWorldPosition(new THREE.Vector3()) });
        while (hand.track.length > 2 && now / 1000 - hand.track[0].time > 0.1) hand.track.shift();
      }
      game.update?.(g, dt);
      pressed.clear();
      for (const hand of [...hands, mouse]) hand.triggerPressed = false;
      if (restarting) start();
      renderer.render(scene, camera);
    } catch (error) {
      // Leave the headset view so the error message on the page can be read.
      renderer.setAnimationLoop(null);
      renderer.xr.getSession()?.end();
      throw error;
    }
  });
}
