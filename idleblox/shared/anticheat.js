// Scores behaviour that the real client never produces. Movement itself cannot be
// faked because the room simulates it; this catches and removes people who try.
import { Bucket } from './validate.js';

const COOL = 0.4;                 // suspicion that fades per second
export const WARN_AT = 12, KICK_AT = 30, BAN_MS = 10 * 60_000;
const WEIGHT = {
  'speed hacking': 6,             // sustained input faster than real time
  'modified movement': 3,         // impossible stick values
  'fly hacking': 0.25,            // fly button without permission (may briefly race a settings change)
  'replayed input': 1,
  'malformed data': 4,
  'illegal building': 5,          // out of bounds, unknown block, oversized edit
  'building out of reach': 1,
  'building without permission': 1,
  'message flooding': 1,
};

export class Suspicion {
  constructor() {
    this.heat = 0; this.at = 0; this.warned = false; this.counts = {};
    // Ten seconds of credit covers a stalled connection that catches up in a burst.
    this.inputs = new Bucket(66, 660);
  }
  /** Returns 'warn', 'kick' or ''. */
  add(kind, now) {
    this.heat = Math.max(0, this.heat - ((now - (this.at || now)) / 1000) * COOL) + WEIGHT[kind];
    this.at = now;
    this.counts[kind] = (this.counts[kind] || 0) + 1;
    if (this.heat >= KICK_AT) return 'kick';
    if (this.heat >= WARN_AT && !this.warned) { this.warned = true; return 'warn'; }
    return '';
  }
}
