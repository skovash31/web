// Monkey Canopy: the game itself, on top of engine/ and gorilla-locomotion/.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Engine } from '../engine/Engine.js';
import { Net, cleanName, cleanCode } from '../engine/Net.js';
import { Player, Vec3 } from '../gorilla-locomotion/index.js';
import { buildMap, SPAWN, BOARD } from './MapData.js';
import { mapView, textPanel } from './MapView.js';
import { MonkeyFactory, fingertip, GRIP_TO_HAND } from './Monkey.js';
import { Computer } from './Computer.js';
import { ComputerOS, snapDegrees } from './ComputerOS.js';
import { Others } from './Others.js';
import { Voice } from '../engine/Voice.js';
import { Rounds } from './Rounds.js';
import { Gore } from './Gore.js';

const query = new URLSearchParams(location.search);
const STORE = 'monkey-canopy';
const THUD = { tile: [900, .5], plaster: [500, .5], concrete: [700, .55], dirt: [260, .55], steel: [1900, .5], metal: [1500, .5], rust: [1300, .6], grate: [2300, .45], crate: [430, .8], locker: [1100, .6], aqua: [1700, .45], slide: [2600, .4], drumYellow: [620, .7], drumBlue: [620, .7], drumRed: [620, .7] };
const FORWARD_GRIP = { // flat-screen hands: fingers forward, palms down
  left: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2).multiply(GRIP_TO_HAND.left.clone().invert()),
  right: new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -Math.PI / 2).multiply(GRIP_TO_HAND.right.clone().invert()),
};

function loadSettings() {
  let s = {}; try { s = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* private browsing */ }
  const digit = v => Number.isInteger(v) && v >= 0 && v <= 9;
  return {
    name: s.name ? cleanName(s.name) : 'MONKEY' + Math.floor(100 + Math.random() * 900),
    color: Array.isArray(s.color) && s.color.length === 3 && s.color.every(digit) ? s.color : [0, 0, 0].map(() => Math.floor(Math.random() * 10)),
    mode: ['tag', 'monster'].includes(s.mode) ? s.mode : 'casual', gore: s.gore !== false,
    turn: ['SNAP', 'SMOOTH', 'OFF'].includes(s.turn) ? s.turn : 'SNAP', turnAmount: digit(s.turnAmount) && s.turnAmount ? s.turnAmount : 4,
  };
}

export class Game {
  async load(engine) {
    this.engine = engine; const { scene } = engine;
    const [gltf, light] = await Promise.all([new GLTFLoader().loadAsync('assets/Monkey.glb'), fetch('assets/map-light.bin').then(r => r.ok ? r.arrayBuffer() : null)]);
    const map = buildMap(); map.world.build();
    const view = mapView(map, light && new Uint8Array(light)); scene.add(view.group); scene.fog = view.fog; scene.background = view.background;
    const sun = new T.DirectionalLight('#eef4ff', 1.1); sun.position.set(.25, 1, .3); // ceiling lamps, as seen by players
    scene.add(sun, new T.HemisphereLight('#c3d4ea', '#4a4e58', 1.25));

    this.settings = loadSettings();
    // ?broker=9000 points at a PeerJS server on this machine, for development
    const port = +query.get('broker');
    const broker = port ? { host: 'localhost', port, path: '/' } : {};
    this.net = new Net(window.Peer, { broker });
    this.voice = new Voice(window.Peer, this.net, engine.sound, { broker });
    this.player = new Player(map.world);
    const factory = new MonkeyFactory(gltf);
    this.body = factory.create({ firstPerson: true }); this.body.root.visible = false; scene.add(this.body.root);
    this.others = new Others(scene, factory, this.net);
    this.gore = new Gore(scene, map.world, factory, engine.sound); this.rounds = new Rounds(this);
    this.os = new ComputerOS({ net: this.net, voice: this.voice, settings: this.settings, save: () => this.save() });
    this.computer = new Computer(this.os, side => { engine.sound.tone(660, .05, .06); engine.input.pulse(side, .5, 25); });
    scene.add(this.computer.group);
    this._board(scene); this.save();
    this.head = { position: new T.Vector3(), quaternion: new T.Quaternion() };
    this.hands = { left: { position: new T.Vector3(), quaternion: new T.Quaternion() }, right: { position: new T.Vector3(), quaternion: new T.Quaternion() } };
    this.menuTime = 0; this.view = { yaw: 0, pitch: 0, bob: 0 }; this.active = false;
  }

  save() {
    this.net.wanted = this.settings.mode; this.net.setProfile(this.settings); this.body.setColor(this.settings.color);
    try { localStorage.setItem(STORE, JSON.stringify(this.settings)); } catch { /* not remembered */ }
  }

  start(mode) {
    this.mode = mode; this.active = true; this.spawned = false; this.body.root.visible = true; this.body.bodyYaw = null;
    this.engine.camera.position.set(0, 0, 0); this.engine.camera.rotation.set(0, 0, 0);
    this.voice.start();
    if (this.net.state === 'offline') { const code = cleanCode(query.get('room')); code ? this.net.join(code) : this.net.joinPublic(); }
  }
  stop() { this.active = false; this.voice.setMic(false); this.rounds.stop(); this.body.root.visible = false; this.net.setPose(null); this.net.leave(); this.onstop?.(); }

  _spawn() {
    const p = SPAWN.position; this.spawned = true; this.turnReady = true;
    // face the hall whichever way the headset happens to point
    const f = new T.Vector3(0, 0, -1).applyQuaternion(this.engine.input.head.quaternion);
    this.player.teleport(new Vec3(p.x + (Math.random() - .5) * 2, p.y, p.z + (Math.random() - .5)), this.mode === 'vr' ? SPAWN.yaw - Math.atan2(-f.x, -f.z) : 0);
    this.view.yaw = SPAWN.yaw; this.view.pitch = 0;
  }

  update(dt, input) {
    const { engine } = this;
    if (!this.active) this._menuCamera(dt);
    else if (this.mode === 'vr') { if (input.ready) this._vr(dt, input); }
    else this._screen(dt, input);
    if (this.active && this.spawned) this._shared(dt, input);
    this.others.update(dt, uid => this.voice.level(uid)); this.rounds.update(dt); this.voice.update(this.head, uid => this.others.headOf(uid)); this.computer.update(dt);
    engine.input.clicked = false;
  }

  _menuCamera(dt) {
    const { rig, camera } = this.engine, a = (this.menuTime += dt) * .05 + 2.6;
    rig.position.set(-8.6, 2.6, 6.6); rig.rotation.set(0, 0, 0); camera.position.set(0, 0, 0); camera.lookAt(4 + Math.sin(a * 3) * 3, 1.3, -4 + Math.cos(a * 2) * 2);
  }

  _vr(dt, input) {
    const p = this.player, { left, right } = input.hands;
    p.setTracking(input.head, left, right);
    if (!this.spawned) this._spawn();
    const x = right.stick.x, s = this.settings;
    if (s.turn === 'SMOOTH' && Math.abs(x) > .15) p.turn(x * s.turnAmount * 30 * dt);
    if (s.turn === 'SNAP') { if (Math.abs(x) > .7 && this.turnReady) { p.turn(Math.sign(x) * snapDegrees(s)); this.turnReady = false; } else if (Math.abs(x) < .4) this.turnReady = true; }
    const was = { left: p.wasLeftHandTouching, right: p.wasRightHandTouching };
    const pin = this.rounds.pinned; // the monster has us: go where its hands go
    if (pin) { p.teleport(new Vec3(pin.x, pin.y + .28, pin.z)); this.wasPinned = true; } else p.update(dt);
    engineRig(this.engine.rig, p);
    this._read(this.head, p.headPosition, input.head.quaternion);
    for (const side of ['left', 'right']) {
      const h = this.hands[side], old = h.position.clone(), now = side === 'left' ? p.leftHandFollower : p.rightHandFollower;
      this._read(h, now, input.hands[side].quaternion);
      const touching = p.isHandTouching(side === 'left');
      if (touching && !was[side]) this._land(side, (side === 'left' ? p.leftHandHit : p.rightHandHit)?.collider, old.distanceTo(h.position) / dt);
      this.computer.touch(side, fingertip(h.position, h.quaternion));
    }
  }
  _read(node, position, localQuat) { node.position.set(position.x, position.y, position.z); node.quaternion.setFromAxisAngle(new T.Vector3(0, 1, 0), this.player.yaw).multiply(localQuat); }

  _land(side, collider, speed) {
    const k = Math.min(1, .25 + speed * .15), [f, v] = THUD[collider?.material] ?? THUD.concrete;
    this.engine.sound.thud(f, v * k, .12, side === 'left' ? -.4 : .4); this.engine.input.pulse(side, .3 + k * .5, 30);
  }

  /** Mouse and keyboard: walk and jump with the same body physics, hands just swing along. */
  _screen(dt, input) {
    const p = this.player, v = this.view, { keys, look } = input;
    if (!this.spawned) { p.setTracking({ position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } }); this._spawn(); }
    v.yaw -= look.x * .0023; v.pitch = T.MathUtils.clamp(v.pitch - look.y * .0023, -1.5, 1.5); look.x = look.y = 0;
    const on = (...k) => k.some(c => keys.has(c)) ? 1 : 0, x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), z = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp');
    p.yaw = v.yaw; const head = p.headPosition, ground = p.world.sphereCast(head, .1, new Vec3(0, -1, 0), .5);
    const wish = new Vec3(x, 0, z).normalized.rotateY(v.yaw).mul(4.6), grip = Math.min(1, dt * (ground ? 14 : 2.5));
    let vy = p.velocity.y; if (ground && ground.normal.y > .5 && vy < 1 && keys.has('Space')) { vy = 5.6; this._land('right', ground.collider, 2); }
    p.velocity = new Vec3(p.velocity.x + (wish.x - p.velocity.x) * grip, vy, p.velocity.z + (wish.z - p.velocity.z) * grip);
    const pin = this.rounds.pinned;
    if (pin) p.teleport(new Vec3(pin.x, pin.y + .28, pin.z)); else { p.friction = 0; p.stepBody(dt); p.friction = .6; }
    engineRig(this.engine.rig, p); this.engine.camera.rotation.set(v.pitch, 0, 0, 'YXZ');
    if (input.clicked) { this.engine.camera.updateWorldMatrix(true, false); if (!this.computer.click(this.engine.camera)) this.reaching = .5; }
    this.engine.camera.getWorldQuaternion(this.head.quaternion); const h = p.headPosition; this.head.position.set(h.x, h.y, h.z);
    const speed = Math.hypot(p.velocity.x, p.velocity.z); if (ground) v.bob += speed * dt * 2.6;
    const yaw = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), v.yaw), swing = Math.min(1, speed / 4);
    for (const [side, sx] of [['left', -1], ['right', 1]]) {
      const s = Math.sin(v.bob + (sx > 0 ? Math.PI : 0)) * swing, c = Math.max(0, Math.cos(v.bob + (sx > 0 ? Math.PI : 0))) * swing;
      this.hands[side].position.set(sx * .24, -.36 + c * .16, -.3 + s * .22).applyQuaternion(yaw).add(this.head.position);
      this.hands[side].quaternion.copy(yaw).multiply(FORWARD_GRIP[side]);
    }
    this._reach(dt, yaw, input);
  }

  /** Flat-screen monsters click to grab; their hands then close and pull apart by themselves. */
  _reach(dt, yaw, input) {
    const holding = this.rounds.state?.held && this.rounds.wasIt; this.reaching = Math.max(0, (this.reaching || 0) - dt);
    this.pulling = holding ? (this.pulling || 0) + dt : 0;
    const on = holding || (this.reaching && this.rounds.wasIt && this.rounds.lastRule === 'hunt');
    for (const [side, sx] of [['left', -1], ['right', 1]]) {
      const h = input.hands[side]; h.curl.index = h.curl.middle = h.curl.thumb = on ? 1 : 0; if (!on) continue;
      const k = Math.min(1, this.pulling / 1.5), half = .16 + k * k * .42;
      this.hands[side].position.set(sx * half, -.12 + sx * half * .35, -.72).applyQuaternion(yaw).add(this.head.position);
    }
  }

  _shared(dt, input) {
    const y = this.head.position.y;
    if (!(y > -12) || Math.hypot(this.head.position.x, this.head.position.z) > 40) this._spawn();
    const { left, right } = this.hands, L = input.hands.left.curl, R = input.hands.right.curl, H = this.head;
    this.body.pose(H, left, right, { left: L, right: R }, dt);
    this.net.setPose([...[H, left, right].flatMap(n => n.position.toArray()), ...[H, left, right].flatMap(n => n.quaternion.toArray()), L.index, L.middle, L.thumb, R.index, R.middle, R.thumb]);
  }

  _board(scene) {
    const m = textPanel(2.3, 1.5, 420, (g, W, H) => {
      g.fillStyle = '#3a2c33'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffd27a'; g.font = '700 74px ui-monospace, Consolas, "Roboto Mono", monospace'; g.fillText('HOW TO MOVE', 50, 104);
      g.fillStyle = '#fff6e0'; g.font = '600 41px ui-monospace, Consolas, "Roboto Mono", monospace';
      ['Your arms are your legs.', '', 'WALK   push the ground back', 'JUMP   swing both arms down fast', 'CLIMB  press on both sides, pull', 'MONSTER  grip with both hands, pull', 'TURN   right stick', '', 'Rooms, modes, voice, color:', 'use the computer across the room.'].forEach((t, i) => g.fillText(t, 50, 180 + i * 48));
    });
    m.position.copy(BOARD.position); m.rotation.y = BOARD.yaw; scene.add(m);
  }
}
function engineRig(rig, p) { rig.position.set(p.position.x, p.position.y, p.position.z); rig.rotation.set(0, p.yaw, 0); }

// ---------------------------------------------------------------- page
const $ = id => document.getElementById(id);
async function boot() {
  const engine = new Engine($('view')), game = new Game(); window.app = { engine, game };
  await engine.run(game);
  const vr = await Engine.vrSupported(), menu = $('menu'), status = $('status');
  $('vr').disabled = !vr; $('vr').textContent = vr ? 'Enter VR' : 'No VR headset found'; $('screen').disabled = false;
  if (!vr) $('hint').textContent = isSecureContext ? 'Open this page in your headset’s browser to play in VR.' : 'VR needs an https:// address.';
  $('vr').onclick = async () => { try { await engine.startVR(); menu.hidden = true; } catch (e) { $('hint').textContent = `VR could not start: ${e.message}`; } };
  $('screen').onclick = () => { engine.startScreen(); menu.hidden = true; $('hud').hidden = false; $('view').requestPointerLock?.()?.catch?.(() => {}); };
  $('exit').onclick = () => engine.stopScreen();
  game.onstop = () => { menu.hidden = false; for (const r of document.getElementsByName('mode')) r.checked = r.value === game.settings.mode; $('gore').checked = game.settings.gore; $('hud').hidden = true; };
  const showStatus = () => { const s = game.net; status.textContent = s.state === 'online' ? `Room ${s.code} · ${s.count}/10${game.rounds.status ? ' · ' + game.rounds.status : ''}` : s.message || (s.state === 'joining' ? `Joining ${s.code}…` : 'Not in a room'); };
  game.net.addEventListener('status', showStatus); game.onhud = showStatus;
  for (const r of document.getElementsByName('mode')) { r.checked = r.value === game.settings.mode; r.onchange = () => { game.settings.mode = r.value; game.save(); }; }
  $('gore').checked = game.settings.gore; $('gore').onchange = () => { game.settings.gore = $('gore').checked; game.save(); };
  const mics = [$('mic'), $('mic2')], showMic = () => { for (const b of mics) { b.textContent = game.voice.micOn ? 'Microphone on' : 'Turn on microphone'; b.setAttribute('aria-pressed', game.voice.micOn); } };
  for (const b of mics) b.onclick = async () => { await game.voice.setMic(!game.voice.micOn); showMic(); $('hint').textContent = game.voice.error ? 'The microphone is not available. Check the permission in your browser. You can still hear others.' : ''; };
  setInterval(showMic, 500); // the in-game computer can switch it too
  addEventListener('pagehide', () => { game.net.leave(); game.voice.dispose(); });
}
boot().catch(e => { console.error(e); $('hint').textContent = `The game could not load: ${e.message}`; });
