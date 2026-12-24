/* =====================================================================
   Sound effects and match stats.
   This only watches the game (it never changes a bird, an egg or anything
   sent to other players), so online matches and the anti-cheat work the same.
   ===================================================================== */

const SFX_KEY = 'birdQuestXSfx';

let eggSize = 16, eggRange = 360, eggSpeed = 9;
const birdState = new Map();   // bird object -> what we saw last frame
let lastEggs = [];
let lastBanner = '';

export const stats = { thrown: 0, hits: 0, damage: 0, taken: 0 };
export const settings = { sound: readSetting(SFX_KEY, true) };

function readSetting(key, fallback) {
    try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : v === '1';
    } catch (e) { return fallback; }
}

export function setupJuice(opts) {
    ({ eggSize, eggRange, eggSpeed } = opts);
    // Browsers only allow sound after you touch the page
    const unlock = () => { audio(); };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
}

export function toggleSound() {
    settings.sound = !settings.sound;
    try { localStorage.setItem(SFX_KEY, settings.sound ? '1' : '0'); } catch (e) { /* storage blocked */ }
    if (settings.sound) sfx.blip(880, 0.08);
    return settings.sound;
}

export function resetStats() { stats.thrown = stats.hits = stats.damage = stats.taken = 0; }

// New round: forget what we saw last round
export function clearJuice() { lastEggs = []; }

// birds: [{ bird, isMe }]. Call once per drawn frame.
export function observe(birds, eggs, fighting) {
    for (const { bird, isMe } of birds) {
        const s = birdState.get(bird);
        if (!s) { birdState.set(bird, { health: bird.health, vy: bird.vy, attacking: bird.attacking }); continue; }

        if (bird.health < s.health && s.health > 0) {
            const dmg = s.health - bird.health;
            if (bird.health <= 0) sfx.ko();
            else if (bird.blocking) sfx.block();
            else sfx.hit();
            if (isMe) stats.taken += dmg;
            else if (birds.length === 2 && fighting) { stats.hits++; stats.damage += dmg; }
        }
        if (bird.attacking && !s.attacking) {
            sfx.throw(isMe ? 1 : 0.5);
            if (isMe) stats.thrown++;
        }
        const still = Math.abs(bird.vy) < 0.01;
        if (Math.abs(s.vy) < 0.01 && bird.vy < -5) sfx.jump(isMe ? 1 : 0.4);
        else if (s.vy > 4 && still) sfx.land(Math.min(1, s.vy / 15) * (isMe ? 1 : 0.4));

        s.health = bird.health;
        s.vy = bird.vy;
        s.attacking = bird.attacking;
    }
    watchEggs(eggs);
}

// An egg that vanishes before the end of its flight hit something: splat sound.
// Matching works even when eggs are rebuilt every update (FFA joiners).
function watchEggs(eggs) {
    const now = eggs.map(e => ({ x: e.x, y: e.y, dir: e.dir, traveled: e.traveled }));
    const used = new Set();
    for (const old of lastEggs) {
        const match = now.findIndex((e, i) => !used.has(i) && e.dir === old.dir && Math.abs(e.y - old.y) < 2 &&
            e.traveled >= old.traveled && e.traveled - old.traveled <= eggSpeed * 8 &&
            Math.abs((e.x - old.x) - old.dir * (e.traveled - old.traveled)) < 4);
        if (match >= 0) { used.add(match); continue; }
        if (old.traveled < eggRange - eggSpeed * 2) sfx.splat();
    }
    lastEggs = now;
}

// Countdown beeps when the big banner text changes
export function bannerSound(text) {
    if (text === lastBanner) return;
    lastBanner = text;
    if (/^Round|^Free For All/.test(text)) sfx.blip(520, 0.12);
    else if (text === 'Fight!') sfx.fight();
}

/* ---------------------------------------------------------------------
   Sound effects: made on the fly with Web Audio, no files to download
   --------------------------------------------------------------------- */

let ac = null, master = null, noiseBuf = null;
function audio() {
    if (!settings.sound) return null;
    if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ac = new AC(); } catch (e) { return null; }
        master = ac.createGain();
        master.gain.value = 0.35;
        master.connect(ac.destination);
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
}

function tone(type, f1, f2, dur, vol, delay = 0) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + delay;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur, vol, freq, q = 1, delay = 0, type = 'bandpass') {
    const a = audio(); if (!a) return;
    const t = a.currentTime + delay;
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = noiseBuf;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.02);
}

export const sfx = {
    blip: (f = 660, d = 0.1) => tone('square', f, f, d, 0.12),
    throw: (v = 1) => { tone('triangle', 700, 260, 0.12, 0.18 * v); noise(0.08, 0.06 * v, 3000, 0.8); },
    jump: (v = 1) => tone('square', 260, 620, 0.12, 0.07 * v),
    land: (v = 1) => { if (v > 0.05) noise(0.09, 0.2 * v, 400, 0.7, 0, 'lowpass'); },
    hit: () => { tone('sine', 180, 60, 0.18, 0.4); noise(0.12, 0.25, 1600, 0.9); },
    block: () => { tone('square', 900, 700, 0.07, 0.12); noise(0.05, 0.1, 5000, 2); },
    splat: () => noise(0.14, 0.18, 900, 0.6, 0, 'lowpass'),
    ko: () => { tone('sawtooth', 520, 60, 0.6, 0.25); noise(0.4, 0.3, 700, 0.5); tone('sine', 90, 40, 0.5, 0.5); },
    fight: () => { tone('square', 660, 660, 0.08, 0.12); tone('square', 990, 990, 0.18, 0.14, 0.09); },
    win: () => [523, 659, 784, 1046].forEach((f, i) => tone('square', f, f, i === 3 ? 0.35 : 0.13, 0.12, i * 0.12)),
    lose: () => [392, 330, 262].forEach((f, i) => tone('triangle', f, f * 0.97, 0.25, 0.16, i * 0.2))
};
