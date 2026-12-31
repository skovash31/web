// Tag, decided by the room's host. No DOM and no networking, so it can be tested on its own.
//   2-3 players: one is it, and tagging passes it on.
//   4 or more:   infection. Everyone tagged joins in; when nobody is left, a new round starts.
export const INFECTION_PLAYERS = 4;
const TAG_BACK = 2000, INFECT_DELAY = 1000, ROUND_BREAK = 5000;

export class TagRules {
  constructor(random = Math.random) { this.random = random; this.state = { rule: 'wait', it: [] }; this.ready = new Map(); this.until = 0; this.last = null; }

  /** Continue from the previous host's state. */
  adopt(state) { if (state) this.state = { rule: state.rule, it: [...state.it] }; this.until = 0; }

  /** Call regularly with everyone in the room. Returns true when the state changed. */
  update(uids, now) {
    const before = JSON.stringify(this.state); let { rule, it } = this.state;
    it = it.filter(u => uids.includes(u));
    if (uids.length < 2) { rule = 'wait'; it = []; }
    else if (rule === 'over' && now < (this.until ||= now + ROUND_BREAK)) { /* celebrate */ }
    else {
      if (rule === 'over' || !it.length) {
        const pool = uids.filter(u => u !== this.last), first = pool[Math.floor(this.random() * pool.length)];
        it = [this.last = first]; this.ready.set(first, now + TAG_BACK);
      }
      rule = uids.length >= INFECTION_PLAYERS ? 'infection' : 'tag';
      if (rule === 'tag') it = it.slice(0, 1);
      else if (it.length === uids.length) { rule = 'over'; this.until = now + ROUND_BREAK; }
    }
    this.state = { rule, it };
    return JSON.stringify(this.state) !== before;
  }

  /** Returns true when the tag counts. */
  tag(by, target, now) {
    const { rule, it } = this.state;
    if ((rule !== 'tag' && rule !== 'infection') || by === target || !it.includes(by) || it.includes(target) || now < (this.ready.get(by) || 0)) return false;
    this.state = { rule, it: rule === 'tag' ? [target] : [...it, target] };
    this.ready.set(target, now + (rule === 'tag' ? TAG_BACK : INFECT_DELAY));
    return true;
  }
}

/** Distance from a hand to a player's head-and-body, given the head position. Positions are {x,y,z}. */
export function reach(hand, head) {
  const y = Math.min(head.y, Math.max(head.y - .42, hand.y));
  return Math.hypot(hand.x - head.x, hand.y - y, hand.z - head.z);
}
