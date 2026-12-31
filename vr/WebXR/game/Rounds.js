// Game modes: runs the rules when we host the room, and turns the shared state into what you see, hear and can do.
import * as T from 'three';
import { TagRules, reach } from './TagRules.js';
import { HuntRules } from './HuntRules.js';
import { textPanel } from './MapView.js';
import { dangle } from './Gore.js';

const RULES = { tag: TagRules, monster: HuntRules }, SPEED = { it: [7.5, 1.2], normal: [6.5, 1.1] };
const PULL = .42, PULL_MIN = .66, GRAB = .42, PING_EVERY = 45, PING_FOR = 4;
const FONT = 'ui-monospace, Consolas, "Roboto Mono", monospace';
const clock = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export class Rounds {
  constructor(game) {
    this.g = game; this.rules = null; this.hosting = ''; this.wasIt = false; this.lastRule = ''; this.asked = 0; this.bannerTime = 0; this.time = 0;
    this.rips = null; this.grip = null; this.pull = 0; this.warned = 0; this.pinged = 0; this.shownStatus = '';
    const b = this.banner = textPanel(.9, .16, 700, () => {}); Object.assign(b.material, { transparent: true, depthTest: false, fog: false });
    b.renderOrder = 10; b.position.set(0, .16, -1.1); b.visible = false; game.engine.camera.add(b);
    const net = this.net = game.net;
    net.clock = () => this.rules?.left?.(Date.now()) ?? 0;
    setInterval(() => this._host(), 200); // a timer, so that a hidden tab keeps the round going
    net.addEventListener('act', ({ detail }) => this._asked(detail.uid, detail.data));
  }

  // ---------------------------------------------------------------- hosting
  _everyone() { return [this.net.me.uid, ...this.net.players.keys()]; }
  _host() {
    const n = this.net, Rules = RULES[n.mode];
    if (!n.isHost || n.state !== 'online' || !Rules) { this.hosting = ''; return; }
    if (this.hosting !== n.mode + n.code) { this.hosting = n.mode + n.code; this.rules = new Rules(); this.rules.adopt(n.game); }
    if (this.rules.update(this._everyone(), Date.now()) || !n.game) n.setGame({ ...this.rules.state });
  }
  _asked(uid, data) {
    if (!this.hosting || !data || typeof data !== 'object') return;
    const n = this.net, now = Date.now(), r = this.rules, at = u => u === n.me.uid ? n._pose : n.players.get(u)?.pose;
    // the hunter's own view decides, within what network delay can explain
    const near = target => { const a = at(uid), b = at(target); return a && b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 3.5; };
    const done = r instanceof HuntRules
      ? (typeof data.grab === 'string' && near(data.grab) && r.grab(uid, data.grab, now)) || (data.drop && r.release(uid, now)) || (typeof data.rip === 'string' && near(data.rip) && r.rip(uid, data.rip, now))
      : typeof data.tag === 'string' && near(data.tag) && r.tag(uid, data.tag, now);
    if (done) { r.update(this._everyone(), now); n.setGame({ ...r.state }); }
  }

  // ---------------------------------------------------------------- everyone
  get state() { return this.g.active && RULES[this.net.mode] ? this.net.game : null; }
  get left() { return Math.max(0, (this.net.gameEnds || 0) - Date.now()); }
  isDead(uid) { return !!this.state?.dead?.includes(uid); }
  /** World hand positions of the monster, wherever it is played. */
  _hands(uid) { const g = this.g; if (uid === this.net.me.uid) return { a: g.hands.left.position, b: g.hands.right.position, head: g.head.position }; const o = g.others.map.get(uid); return o && { a: o.left.position, b: o.right.position, head: o.head.position }; }
  /** Where the monster is holding us, or null. */
  get pinned() { const s = this.state; if (s?.rule !== 'hunt' || s.held !== this.net.me.uid) return null; const h = this._hands(s.it[0]); return h && h.a.clone().add(h.b).multiplyScalar(.5); }

  update(dt) {
    this.time += dt;
    const { g, net } = this, s = this.state, me = net.me.uid, it = !!s?.it.includes(me), hunt = net.mode === 'monster', dead = this.isDead(me);
    const look = uid => !s?.it.includes(uid) ? '' : hunt ? 'monster' : 'tagged';
    g.body.setLook(look(me)); g.body.root.visible = g.active && !dead;
    const ping = hunt && s?.rule === 'hunt' && this.left < 120000 && (120 - this.left / 1000) % PING_EVERY < PING_FOR && this.left < (120 - PING_EVERY) * 1000;
    for (const [uid, o] of g.others.map) { g.others.setLook(uid, look(uid)); o.hidden = this.isDead(uid); o.tag.material.depthTest = !ping; o.tag.scale.set(ping ? .9 : .56, ping ? .17 : .105, 1); }
    if (ping && !this.wasPing) g.engine.sound.tone(1180, .09, .7, 'sine'); this.wasPing = ping;
    [g.player.maxJumpSpeed, g.player.jumpMultiplier] = it ? SPEED.it : SPEED.normal;
    this._announce(s, it, hunt, dead);
    if (this.banner.visible && (this.bannerTime -= dt) <= 0) this.banner.visible = false;
    const line = this.status; if (line !== this.shownStatus) { this.shownStatus = line; g.onhud?.(); }

    // someone came apart
    if (!hunt || !s) this.rips = null;
    else { if (this.rips !== null && s.rips > this.rips) this._ripped(s); this.rips = s.rips; }
    if (hunt) this._stretch(s, dt);
    if (it && g.spawned) { if (hunt) this._hunt(s, dt); else if (s.rule === 'tag' || s.rule === 'infection') this._tag(s); } else this.grip = null;
    g.gore.on = g.settings.gore; g.gore.update(dt);
  }

  _announce(s, it, hunt, dead) {
    const rule = s?.rule ?? '', g = this.g;
    if (rule === 'over' && this.lastRule !== 'over') this.say(!hunt ? 'EVERYONE IS TAGGED' : s.won === 'monster' ? 'THE MONSTER WINS' : 'THE MONKEYS SURVIVE', [523, 659, 784]);
    else if (hunt && rule === 'hunt' && this.lastRule !== 'hunt') { this.warned = 0; g.gore.clear(); this.say(it ? 'YOU ARE THE MONSTER' : dead ? 'WATCHING THIS ROUND' : 'RUN AND HIDE', it ? [110, 98, 82] : [392, 330]); }
    else if (hunt && dead && !this.wasDead && this.lastRule === 'hunt') this.say(g.settings.gore ? 'YOU GOT CHEESE PULLED' : 'YOU WERE CAUGHT', [196, 147, 98]);
    else if (!hunt && it && (!this.wasIt || this.lastRule === 'over') && rule !== 'over') { this.say(rule === 'infection' ? 'YOU ARE INFECTED' : 'YOU ARE IT', [392, 294]); this._buzz(1, 250); }
    else if (!hunt && !it && this.wasIt && rule && rule !== 'wait') this.say(this.lastRule === 'over' ? 'NEW ROUND. RUN' : 'TAGGED', [523, 784]);
    if (rule === 'hunt') for (const sec of [30, 10]) if (this.left < sec * 1000 && this.left > 0 && (this.warned || 99) > sec) { this.warned = sec; this.say(`${sec} SECONDS LEFT`, [660]); }
    this.wasIt = it; this.lastRule = rule; this.wasDead = dead;
  }
  _buzz(k, ms) { for (const side of ['left', 'right']) this.g.engine.input.pulse(side, k, ms); }

  _tag(s) {
    const { g, net } = this, now = performance.now(), vr = g.mode === 'vr'; if (now < this.asked) return;
    for (const uid of g.others.map.keys()) {
      const head = g.others.headOf(uid); if (!head || s.it.includes(uid)) continue;
      const from = vr ? [g.hands.left.position, g.hands.right.position] : [g.head.position]; // flat-screen hands cannot reach out, so they get some help
      if (from.some(h => reach(h, head) < (vr ? .3 : .85))) { this.asked = now + 250; net.act({ tag: uid }); return; }
    }
  }

  /** The monster's side: squeeze both grips on someone, then pull your hands apart. */
  _hunt(s, dt) {
    const { g, net } = this, { left, right } = g.hands, curl = g.engine.input.hands, now = performance.now(), gap = left.position.distanceTo(right.position);
    const closed = ['left', 'right'].every(k => Math.max(curl[k].curl.middle, curl[k].curl.index) > .5);
    if (s.held) {
      this.grip ??= { start: gap, since: now };
      if (!closed && now - this.grip.since > 200) { if (now > this.asked) { this.asked = now + 300; net.act({ drop: 1 }); } return; }
      const want = Math.max(PULL_MIN, this.grip.start + PULL), k = (gap - this.grip.start) / (want - this.grip.start);
      this._buzz(Math.min(1, .15 + Math.max(0, k) * .8), 20);
      if (gap > want && now > this.asked) { this.asked = now + 200; net.act({ rip: s.held }); this._buzz(1, 300); }
      return;
    }
    this.grip = null; if (!closed || s.rule !== 'hunt' || now < this.asked) return;
    const range = g.mode === 'vr' ? GRAB : 1.7;
    for (const uid of g.others.map.keys()) {
      const head = g.others.headOf(uid); if (!head || this.isDead(uid)) continue;
      const ok = g.mode === 'vr' ? reach(left.position, head) < range && reach(right.position, head) < range : reach(g.head.position, head) < range;
      if (ok) { this.asked = now + 300; net.act({ grab: uid }); return; }
    }
  }

  /** Everyone sees the one being held stretch between the monster's hands. */
  _stretch(s, dt) {
    const { g } = this, uid = s?.rule === 'hunt' ? s.held : '', hands = uid && this._hands(s.it[0]);
    if (this.stretching && this.stretching !== uid) { const o = g.others.map.get(this.stretching); if (o) { o.monkey.root.position.set(0, 0, 0); o.monkey.root.quaternion.identity(); o.monkey.root.scale.setScalar(1); o.monkey.bodyYaw = null; } this.stretching = ''; this.from = null; }
    if (!hands) return;
    const gap = hands.a.distanceTo(hands.b); this.stretching = uid; this.from ??= gap;
    const k = this.pull = T.MathUtils.clamp((gap - this.from) / (Math.max(PULL_MIN, this.from + PULL) - this.from), 0, 1), o = g.others.map.get(uid);
    if (o) dangle(o.monkey, hands.a, hands.b, hands.head, k, this.time, dt);
    g.gore.strain(hands.a.clone().add(hands.b).multiplyScalar(.5), k);
    if (this.time > (this.nextCreak || 0) && hands.head.distanceTo(g.head.position) < 14) { this.nextCreak = this.time + .28 - k * .18; g.gore.creak(k); }
    if (uid === this.net.me.uid) this._buzz(.2 + k * .6, 20);
  }
  _ripped(s) {
    const { g, net } = this, hands = this._hands(s.it[0]), me = s.ripped === net.me.uid; if (!hands) return;
    g.gore.rip(me ? g.settings.color : net.players.get(s.ripped)?.color ?? [5, 5, 5], hands.a, hands.b, hands.head);
    if (me) this._buzz(1, 500);
  }

  say(text, notes = []) {
    this.banner.redraw((c, W, H) => { c.fillStyle = '#14181f'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffd27a'; c.font = `700 50px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, W / 2, H / 2 + 4, W - 30); });
    this.banner.visible = true; this.bannerTime = 2.5;
    notes.forEach((f, i) => setTimeout(() => this.g.engine.sound.tone(f, .07, .18), i * 130));
  }
  stop() { this.banner.visible = false; this.g.gore.clear(); this.lastRule = ''; }

  /** One line for the flat-screen HUD. */
  get status() {
    const s = this.state, me = this.net.me.uid; if (!s) return '';
    if (s.rule === 'wait') return 'Waiting for players'; if (s.rule === 'over') return 'Round over';
    if (s.rule === 'hunt') return `${s.it.includes(me) ? 'You are the monster' : this.isDead(me) ? 'Ghost' : 'Hide'} · ${clock(this.left)}`;
    return s.it.includes(me) ? 'You are it' : 'Run';
  }
}
