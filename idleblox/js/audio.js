// All sound is synthesised here with Web Audio, so there are no audio files.
import { settings } from './storage.js';

let ctx, master, music, sfx, noiseBuf, timer, song = null, nextBeat = 0, beat = 0;
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

/** Browsers only allow sound after a click or key press. */
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); music = ctx.createGain(); sfx = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  music.connect(master); sfx.connect(master); master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolume();
  timer = setInterval(schedule, 60);
}
export function applyVolume() {
  if (!ctx) return;
  master.gain.setTargetAtTime(settings.master, ctx.currentTime, 0.03);
  music.gain.setTargetAtTime(settings.music * 0.5, ctx.currentTime, 0.03);
  sfx.gain.setTargetAtTime(settings.sfx, ctx.currentTime, 0.03);
}
document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });

function tone(out, { f, to = f, at = 0, len = 0.15, type = 'sine', vol = 0.3, attack = 0.005 }) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02);
}
function noise(out, { at = 0, len = 0.1, f = 1200, q = 0.8, vol = 0.2, type = 'bandpass' }) {
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; b.type = type; b.frequency.value = f; b.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * 0.8, len + 0.02);
}

const arp = (o, notes, gap, base) => notes.forEach((n, i) => tone(o, { f: hz(n), at: i * gap, ...base }));
const SOUNDS = {
  hover: (o) => tone(o, { f: 900, to: 1000, len: 0.04, vol: 0.05 }),
  click: (o) => { tone(o, { f: 520, to: 760, len: 0.08, type: 'triangle', vol: 0.22 }); },
  back: (o) => tone(o, { f: 620, to: 380, len: 0.1, type: 'triangle', vol: 0.2 }),
  jump: (o) => tone(o, { f: 260, to: 620, len: 0.16, type: 'triangle', vol: 0.24 }),
  land: (o) => { noise(o, { f: 300, len: 0.09, vol: 0.25, type: 'lowpass' }); tone(o, { f: 130, to: 60, len: 0.1, vol: 0.25 }); },
  step: (o) => noise(o, { f: 500 + Math.random() * 500, len: 0.05, vol: 0.09, type: 'lowpass' }),
  bounce: (o) => tone(o, { f: 180, to: 980, len: 0.32, type: 'triangle', vol: 0.3 }),
  boost: (o) => { noise(o, { f: 1800, len: 0.4, vol: 0.12 }); tone(o, { f: 300, to: 1200, len: 0.3, type: 'sawtooth', vol: 0.07 }); },
  place: (o) => { tone(o, { f: 330, to: 440, len: 0.07, type: 'square', vol: 0.09 }); noise(o, { f: 900, len: 0.05, vol: 0.14 }); },
  remove: (o) => { tone(o, { f: 300, to: 130, len: 0.12, type: 'square', vol: 0.09 }); noise(o, { f: 600, len: 0.09, vol: 0.16 }); },
  swing: (o) => noise(o, { f: 2400, len: 0.16, vol: 0.16, q: 0.6 }),
  hit: (o) => { noise(o, { f: 900, len: 0.1, vol: 0.3 }); tone(o, { f: 420, to: 140, len: 0.12, type: 'square', vol: 0.1 }); },
  buy: (o) => { arp(o, [76, 83, 88], 0.06, { len: 0.22, type: 'square', vol: 0.09 }); noise(o, { f: 1400, len: 0.12, vol: 0.12 }); },
  cash: (o) => { arp(o, [88, 95], 0.05, { len: 0.16, type: 'triangle', vol: 0.2 }); noise(o, { f: 5200, len: 0.07, vol: 0.08 }); },
  denied: (o) => { tone(o, { f: 210, len: 0.1, type: 'square', vol: 0.08 }); tone(o, { f: 160, at: 0.09, len: 0.14, type: 'square', vol: 0.08 }); },
  coin: (o) => arp(o, [83, 88], 0.07, { len: 0.2, type: 'triangle', vol: 0.2 }),
  checkpoint: (o) => arp(o, [72, 76, 79], 0.08, { len: 0.25, type: 'triangle', vol: 0.22 }),
  win: (o) => arp(o, [72, 76, 79, 84, 79, 84, 88], 0.1, { len: 0.35, type: 'triangle', vol: 0.24 }),
  die: (o) => { tone(o, { f: 480, to: 90, len: 0.4, type: 'sawtooth', vol: 0.13 }); noise(o, { f: 700, len: 0.2, vol: 0.18 }); },
  chat: (o) => tone(o, { f: 880, to: 1100, len: 0.07, vol: 0.12 }),
  join: (o) => arp(o, [76, 81], 0.09, { len: 0.18, vol: 0.16 }),
  leave: (o) => arp(o, [81, 74], 0.09, { len: 0.18, vol: 0.13 }),
  door: (o) => { noise(o, { f: 420, len: 0.14, vol: 0.25 }); tone(o, { f: 150, to: 210, len: 0.16, type: 'triangle', vol: 0.16 }); },
  goal: (o) => { arp(o, [67, 72, 76, 79, 84], 0.08, { len: 0.4, type: 'square', vol: 0.09 }); noise(o, { f: 1500, q: 0.4, len: 0.9, vol: 0.13 }); },
};
export function play(name, volume = 1) {
  if (!ctx || ctx.state !== 'running' || volume < 0.03) return;
  let out = sfx;
  if (volume < 1) { out = ctx.createGain(); out.gain.value = volume; out.connect(sfx); setTimeout(() => out.disconnect(), 1500); }
  SOUNDS[name]?.(out);
}

// Generative music: a chord loop with bass, soft pads, plucked melody and light drums.
const SONGS = [
  { bpm: 104, chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]], scale: [72, 74, 76, 79, 81, 84], drums: true, pluck: 'triangle' },
  { bpm: 122, chords: [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 67]], scale: [74, 76, 78, 81, 83, 86], drums: true, pluck: 'square' },
  { bpm: 78, chords: [[57, 60, 64, 71], [53, 57, 60, 67], [60, 64, 67, 74], [55, 59, 62, 69]], scale: [69, 72, 76, 79, 81, 84], drums: false, pluck: 'sine' },
];
let mel = 2;
export function setSong(i) { if (song === SONGS[i]) return; song = SONGS[i] || null; beat = 0; nextBeat = 0; }
function schedule() {
  if (!song || ctx.state !== 'running' || settings.music === 0) { nextBeat = 0; return; }
  const len = 60 / song.bpm / 2;                       // eighth notes
  if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.05;
  for (; nextBeat < ctx.currentTime + 0.25; nextBeat += len, beat++) {
    const at = nextBeat - ctx.currentTime, b = beat % 8, chord = song.chords[Math.floor(beat / 8) % song.chords.length], section = Math.floor(beat / 64) % 4;
    if (b === 0) for (const n of chord) tone(music, { f: hz(n), at, len: len * 8.2, vol: 0.085, attack: 0.25 });
    if (b === 0 || b === 3 || b === 6) tone(music, { f: hz(chord[0] - 24), at, len: len * 2, type: 'triangle', vol: 0.3 });
    if (song.drums && section) { if (b % 4 === 0) tone(music, { f: 120, to: 42, at, len: 0.14, vol: 0.4 }); if (b % 4 === 2) noise(music, { at, f: 2200, len: 0.09, vol: 0.09 }); if (b % 2) noise(music, { at, f: 7000, len: 0.03, vol: 0.045, type: 'highpass' }); }
    if (section !== 1 && Math.random() < (b % 2 ? 0.3 : 0.62)) { mel = Math.max(0, Math.min(song.scale.length - 1, mel + Math.round(Math.random() * 3 - 1.5))); tone(music, { f: hz(song.scale[mel]), at, len: len * 2.4, type: song.pluck, vol: song.pluck === 'square' ? 0.045 : 0.13 }); }
  }
}
