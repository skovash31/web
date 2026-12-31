// Proximity voice chat. Every pair of players in a room shares one direct WebRTC audio call, played from
// where that player's head is. Voice ids derive from the player ids in the room list, so only people who
// are in the room with you right now are called or answered. The microphone stays off until setMic(true).
const ID = 'mkcanopy-voice-', RETRY = 4000, CONNECT = 12000;

export class Voice {
  constructor(Peer, net, sound, { broker = {} } = {}) {
    Object.assign(this, { Peer, net, sound, broker });
    this.calls = new Map(); this.waiting = new Map(); this.muted = new Set(); this.hear = true; this.micOn = false; this.error = '';
    net.addEventListener('leave', e => { this._end(e.detail.uid); this.muted.delete(e.detail.uid); });
    net.addEventListener('join', () => this._sync());
    this.timer = setInterval(() => this._sync(), 1000);
  }

  /** Call from a click, once audio is allowed. */
  start() {
    const ctx = this.ctx = this.sound.ctx;
    this.out ??= ctx.createMediaStreamDestination(); // calls always carry this; the microphone plugs in and out of it
    if (!this.master) { this.master = ctx.createGain(); this.master.connect(ctx.destination); }
    this._sync();
  }

  /** Turns the microphone on or off. Asks for permission the first time. Resolves to whether it is on. */
  async setMic(on) {
    this.error = '';
    if (!on) { this.micOn = false; this.mic?.getTracks().forEach(t => t.stop()); this.source?.disconnect(); this.mic = this.source = null; return false; } // really stops recording
    if (this.micOn || this.asking) return this.micOn;
    this.asking = true;
    try {
      this.sound.unlock(); this.start();
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      this.source = this.ctx.createMediaStreamSource(this.mic); this.source.connect(this.out);
      this.micOn = true;
    } catch (e) { this.error = e.name === 'NotAllowedError' ? 'MICROPHONE IS BLOCKED' : 'NO MICROPHONE FOUND'; }
    this.asking = false;
    return this.micOn;
  }
  setHear(on) { this.hear = on; if (this.master) this.master.gain.value = on ? 1 : 0; }
  toggleMute(uid) { this.muted.has(uid) ? this.muted.delete(uid) : this.muted.add(uid); const c = this.calls.get(uid); if (c?.gain) c.gain.gain.value = this.muted.has(uid) ? 0 : 1; }

  /** 0..1 loudness of a player right now, for moving mouths. */
  level(uid) {
    const c = this.calls.get(uid); if (!c?.meter || !this.hear || this.muted.has(uid)) return 0;
    c.meter.getFloatTimeDomainData(c.wave); let s = 0; for (const v of c.wave) s += v * v;
    return Math.min(1, Math.sqrt(s / c.wave.length) * 7);
  }

  /** head: { position, quaternion } of the listener; at(uid) gives another player's head position or null. */
  update(head, at) {
    if (!this.ctx) return;
    const set = (o, n, v) => { for (const [k, i] of [['X', 'x'], ['Y', 'y'], ['Z', 'z']]) if (o[n + k]) o[n + k].value = v[i]; };
    const turn = (x, y, z) => { const q = head.quaternion, a = 2 * (q.y * z - q.z * y), b = 2 * (q.z * x - q.x * z), c = 2 * (q.x * y - q.y * x); return { x: x + q.w * a + q.y * c - q.z * b, y: y + q.w * b + q.z * a - q.x * c, z: z + q.w * c + q.x * b - q.y * a }; };
    const l = this.ctx.listener;
    if (l.positionX) { set(l, 'position', head.position); set(l, 'forward', turn(0, 0, -1)); set(l, 'up', turn(0, 1, 0)); }
    else { const f = turn(0, 0, -1), u = turn(0, 1, 0), p = head.position; l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    for (const [uid, c] of this.calls) { const p = c.panner && at(uid); if (p) set(c.panner, 'position', p); }
  }

  dispose() { clearInterval(this.timer); for (const uid of [...this.calls.keys()]) this._end(uid); this.setMic(false); this.peer?.destroy(); this.peer = null; }

  // ---------------------------------------------------------------- calls

  _open() {
    const peer = this.peer = new this.Peer(ID + this.net.me.uid, { debug: 0, ...this.broker });
    peer.on('call', call => {
      const uid = call.peer.startsWith(ID) ? call.peer.slice(ID.length) : '';
      if (this.net.players.has(uid)) return this._accept(uid, call);
      this.waiting.set(uid, { call, since: Date.now() }); // may have joined a moment before we hear about it
    });
    peer.on('disconnected', () => { this.retryPeer = Date.now() + RETRY; });
    peer.on('error', e => { if (peer.destroyed && this.peer === peer) { this.peer = null; this.retryPeer = Date.now() + RETRY; } });
  }
  _accept(uid, call) { this._end(uid); call.answer(this.out.stream); this._track(uid, call); }

  _sync() {
    if (!this.out) return;
    const now = Date.now(), { players, me } = this.net;
    for (const [uid, w] of this.waiting) {
      if (players.has(uid)) { this.waiting.delete(uid); this._accept(uid, w.call); }
      else if (now - w.since > 5000) { this.waiting.delete(uid); w.call.close(); }
    }
    if (!players.size || now < (this.retryPeer || 0)) return;
    if (!this.peer) return this._open();
    if (this.peer.disconnected && !this.peer.destroyed) { this.retryPeer = now + RETRY; try { this.peer.reconnect(); } catch { /* next time */ } return; }
    if (!this.peer.open) return;
    this.tried ??= new Map();
    for (const [uid, c] of this.calls) if (!c.panner && now - c.since > CONNECT) this._end(uid);
    for (const uid of players.keys()) { // of each pair, the lower id calls
      if (me.uid >= uid || this.calls.has(uid) || now < (this.tried.get(uid) || 0)) continue;
      this.tried.set(uid, now + RETRY);
      const call = this.peer.call(ID + uid, this.out.stream); if (call) this._track(uid, call);
    }
  }

  _track(uid, call) {
    const c = { call, since: Date.now() }; this.calls.set(uid, c);
    call.on('stream', stream => {
      if (this.calls.get(uid) !== c || c.panner) return;
      const x = this.ctx;
      c.element = new Audio(); c.element.muted = true; c.element.srcObject = stream; c.element.play().catch(() => {}); // Chrome only decodes remote audio that is also attached to an element
      c.source = x.createMediaStreamSource(stream); c.meter = x.createAnalyser(); c.meter.fftSize = 512; c.wave = new Float32Array(512);
      c.gain = x.createGain(); c.gain.gain.value = this.muted.has(uid) ? 0 : 1;
      c.panner = new PannerNode(x, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 2, rolloffFactor: 1.1, maxDistance: 60 });
      c.source.connect(c.meter); c.source.connect(c.gain).connect(c.panner).connect(this.master);
    });
    const gone = () => { if (this.calls.get(uid) === c) this._end(uid); };
    call.on('close', gone); call.on('error', gone);
  }
  _end(uid) {
    const c = this.calls.get(uid); if (!c) return; this.calls.delete(uid);
    try { c.call.close(); } catch { /* already closed */ }
    c.source?.disconnect(); c.gain?.disconnect(); c.panner?.disconnect(); if (c.element) c.element.srcObject = null;
  }
}
