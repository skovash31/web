// Be the Monster, decided by the room's host. No DOM and no networking, so it can be tested on its own.
// One player is the monster and hunts the rest for two minutes. To catch someone it grabs them with both
// hands and pulls until they come apart. Caught players haunt the place as ghosts until the next round.
export const ROUND = 120000, BREAK = 7000, HOLD_LIMIT = 7000, HEAD_START = 6000;

export class HuntRules {
  constructor(random = Math.random) {
    this.random = random; this.last = null; this.known = null; this.holdSince = 0; this.graceUntil = 0;
    this.state = { rule: 'wait', it: [], dead: [], held: '', ripped: '', rips: 0, won: '', left: 0 }; this.ends = 0;
  }
  adopt(s) { if (s) { this.state = { ...this.state, ...s, it: [...s.it], dead: [...(s.dead || [])] }; this.known = null; this.pending = s.left; } }
  /** Milliseconds left in this phase. */
  left(now) { return Math.max(0, this.ends - now); }

  update(uids, now) {
    if (this.pending !== undefined) { this.ends = now + this.pending; this.pending = undefined; }
    const s = this.state, before = JSON.stringify(s);
    s.dead = s.dead.filter(u => uids.includes(u)); if (!uids.includes(s.held)) s.held = '';
    if (uids.length < 2) Object.assign(s, { rule: 'wait', it: [], dead: [], held: '', won: '' });
    else if (s.rule === 'wait' || (s.rule === 'over' && now >= this.ends)) this._begin(uids, now);
    else if (s.rule === 'hunt') {
      for (const u of uids) if (this.known && !this.known.has(u)) s.dead.push(u); // latecomers watch until the next round
      if (s.held && now - this.holdSince > HOLD_LIMIT) this.release(s.it[0], now);
      if (!uids.includes(s.it[0])) this._end('monkeys', now);
      else if (uids.every(u => u === s.it[0] || s.dead.includes(u))) this._end('monster', now);
      else if (now >= this.ends && !s.held) this._end('monkeys', now);
    }
    this.known = new Set(uids);
    return JSON.stringify(s) !== before;
  }
  _begin(uids, now) {
    const pool = uids.filter(u => u !== this.last), monster = pool[Math.floor(this.random() * pool.length)];
    this.last = monster; this.graceUntil = now + HEAD_START; this.ends = now + HEAD_START + ROUND;
    Object.assign(this.state, { rule: 'hunt', it: [monster], dead: [], held: '', won: '' });
  }
  _end(won, now) { this.ends = now + BREAK; Object.assign(this.state, { rule: 'over', won, held: '' }); }

  grab(by, target, now) {
    const s = this.state;
    if (s.rule !== 'hunt' || s.it[0] !== by || by === target || s.held || s.dead.includes(target) || !this.known?.has(target) || now < this.graceUntil) return false;
    s.held = target; this.holdSince = now; return true;
  }
  release(by, now) { const s = this.state; if (!s.held || s.it[0] !== by) return false; s.held = ''; this.graceUntil = now + 1200; return true; }
  /** The pull is finished. Only counts for whoever is being held, and not in the very instant of the grab. */
  rip(by, target, now) {
    const s = this.state;
    if (s.rule !== 'hunt' || s.it[0] !== by || s.held !== target || !target || now - this.holdSince < 250) return false;
    s.held = ''; s.dead.push(target); s.ripped = target; s.rips++; return true;
  }
}
