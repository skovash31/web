/* =====================================================================
   Juice: everything that makes a hit FEEL like a hit.
   Particles, egg splats, damage numbers, screen shake, squash and stretch,
   shadows, the scenery and the sound effects.

   This only watches the game and draws on top of it. It never changes a
   bird, an egg or anything that is sent to other players, so online
   matches and the anti-cheat work exactly the same.
   ===================================================================== */

const SFX_KEY = 'birdQuestXSfx';
const SHAKE_KEY = 'birdQuestXShake';

let W = 800, H = 600, SIZE = 50, platforms = [], floorY = 540, eggSize = 16, eggRange = 360, eggSpeed = 9;
let treeImg = null, cloudImg = null;

const particles = [];
const texts = [];
const birdState = new Map();   // bird object -> what we saw last frame
let lastEggs = [];
let shakeAmount = 0;
let hurtFlash = 0;             // red edges when YOUR bird gets hit
let banner = { text: '', at: 0 };
let scenery = null;            // pre-drawn hills and trees
let lastFrame = 0;

export const stats = { thrown: 0, hits: 0, damage: 0, taken: 0 };
export const settings = { sound: read(SFX_KEY, true), shake: read(SHAKE_KEY, true) };

function read(key, fallback) {
    try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : v === '1';
    } catch (e) { return fallback; }
}
function write(key, on) { try { localStorage.setItem(key, on ? '1' : '0'); } catch (e) { /* storage blocked */ } }

export function setupJuice(opts) {
    ({ W, H, SIZE, platforms, floorY, eggSize, eggRange, eggSpeed } = opts);
    treeImg = opts.loadImage('Game Assets/Tree.png');
    cloudImg = opts.loadImage('Game Assets/Cloud Sprite.png');
    // Browsers only allow sound after you touch the page
    const unlock = () => { audio(); };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
}

export function toggleSound() {
    settings.sound = !settings.sound;
    write(SFX_KEY, settings.sound);
    if (settings.sound) sfx.blip(880, 0.08);
    return settings.sound;
}
export function toggleShake() {
    settings.shake = !settings.shake;
    write(SHAKE_KEY, settings.shake);
    return settings.shake;
}

export function resetStats() { stats.thrown = stats.hits = stats.damage = stats.taken = 0; }

// New round: forget old particles so nothing hangs around
export function clearJuice() {
    particles.length = 0;
    texts.length = 0;
    lastEggs = [];
    hurtFlash = 0;
    birdState.forEach(s => { s.flash = 0; s.squash = 0; });
}

/* ---------------------------------------------------------------------
   Watching the game
   --------------------------------------------------------------------- */

// birds: [{ bird, isMe, alive }]. Call once per drawn frame.
export function observe(birds, eggs, fighting) {
    const now = performance.now();
    const dt = Math.min(0.05, lastFrame ? (now - lastFrame) / 1000 : 0.016);
    lastFrame = now;

    for (const { bird, isMe, alive } of birds) {
        let s = birdState.get(bird);
        if (!s) {
            s = { health: bird.health, vy: bird.vy, x: bird.x, attacking: bird.attacking, flash: 0, squash: 0, walk: 0, alive };
            birdState.set(bird, s);
            continue;
        }
        const cx = bird.x + SIZE / 2, cy = bird.y + SIZE / 2;

        // Got hit
        if (bird.health < s.health && s.health > 0) {
            const dmg = s.health - bird.health;
            s.flash = 1;
            feathers(cx, cy, bird.health <= 0 ? 28 : 10);
            texts.push({ x: cx + (Math.random() - 0.5) * 20, y: bird.y - 6, vy: -55, life: 0.9, max: 0.9,
                text: `-${dmg}`, color: bird.blocking ? '#9fd8ff' : isMe ? '#ff5a5f' : '#ffd23f', big: dmg >= 15 });
            if (bird.health <= 0) {
                shake(16);
                sfx.ko();
                ring(cx, cy, '#ffd23f');
                texts.push({ x: cx, y: bird.y - 30, vy: -30, life: 1.4, max: 1.4, text: 'K.O.!', color: '#ff5a5f', big: true, huge: true });
            } else {
                shake(isMe ? 7 : 4);
                bird.blocking ? sfx.block() : sfx.hit();
            }
            if (isMe) { hurtFlash = 1; stats.taken += dmg; }
            else if (birds.length === 2 && fighting) { stats.hits++; stats.damage += dmg; }
        }

        // Threw an egg
        if (bird.attacking && !s.attacking) {
            sfx.throw(isMe ? 1 : 0.5);
            s.squash = -0.18;
            if (isMe) stats.thrown++;
            for (let i = 0; i < 4; i++) {
                particles.push({ x: cx + bird.facing * 22, y: cy, vx: bird.facing * (60 + Math.random() * 60), vy: (Math.random() - 0.5) * 50,
                    life: 0.25, max: 0.25, size: 3, color: '#ffffff', grav: 0, kind: 'dot' });
            }
        }

        // Jumped / landed
        const still = Math.abs(bird.vy) < 0.01;
        if (Math.abs(s.vy) < 0.01 && bird.vy < -5) {
            s.squash = -0.25;
            dust(cx, bird.y + SIZE, 6);
            sfx.jump(isMe ? 1 : 0.4);
        } else if (s.vy > 4 && still) {
            const hard = Math.min(1, s.vy / 15);
            s.squash = 0.15 + hard * 0.2;
            dust(cx, bird.y + SIZE, 4 + Math.round(hard * 8));
            sfx.land(hard * (isMe ? 1 : 0.4));
        }

        // Walking: bob and kick up a little dust
        const moved = Math.abs(bird.x - s.x);
        if (still && moved > 0.5 && alive !== false) {
            s.walk += moved * 0.18;
            if (Math.random() < 0.06) dust(cx - Math.sign(bird.x - s.x) * 14, bird.y + SIZE, 1);
        } else {
            s.walk = 0;
        }

        s.health = bird.health;
        s.vy = bird.vy;
        s.x = bird.x;
        s.attacking = bird.attacking;
        s.alive = alive;
        s.flash = Math.max(0, s.flash - dt * 6);
        s.squash *= Math.pow(0.0005, dt); // springs back to normal quickly
    }

    watchEggs(eggs);

    // Particles and floating text
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        p.vy += p.grav * dt;
        if (p.drag) { p.vx *= Math.pow(p.drag, dt); p.vy *= Math.pow(p.drag, dt); }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.spin) p.rot += p.spin * dt;
        if (p.floor && p.y > p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.6; }
    }
    if (particles.length > 400) particles.splice(0, particles.length - 400);
    for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i];
        t.life -= dt;
        if (t.life <= 0) { texts.splice(i, 1); continue; }
        t.y += t.vy * dt;
        t.vy *= Math.pow(0.15, dt);
    }
    shakeAmount *= Math.pow(0.002, dt);
    if (shakeAmount < 0.3) shakeAmount = 0;
    hurtFlash = Math.max(0, hurtFlash - dt * 2.5);
}

// Eggs that vanish before the end of their flight hit something: splat!
// Matching works even when eggs are rebuilt every update (FFA joiners).
function watchEggs(eggs) {
    const now = eggs.map(e => ({ x: e.x, y: e.y, dir: e.dir, traveled: e.traveled }));
    const used = new Set();
    for (const old of lastEggs) {
        const match = now.findIndex((e, i) => !used.has(i) && e.dir === old.dir && Math.abs(e.y - old.y) < 2 &&
            e.traveled >= old.traveled && e.traveled - old.traveled <= eggSpeed * 8 &&
            Math.abs((e.x - old.x) - old.dir * (e.traveled - old.traveled)) < 4);
        if (match >= 0) { used.add(match); continue; }
        const x = old.x + eggSize / 2 + old.dir * eggSpeed, y = old.y + eggSize / 2;
        if (old.traveled < eggRange - eggSpeed * 2 && x > 0 && x < W) splat(x, y, old.dir);
        else poof(x, y);
    }
    lastEggs = now;
}

/* ---------------------------------------------------------------------
   Particle makers
   --------------------------------------------------------------------- */

function landingFloor(x, y) {
    let best = H;
    for (const p of platforms) if (x >= p.x && x <= p.x + p.w && p.y >= y - 2 && p.y < best) best = p.y;
    return best;
}

function feathers(x, y, n) {
    const colors = ['#ffffff', '#fff3d6', '#f2e6c9', '#ffd9a0'];
    for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 180;
        particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, grav: 160, drag: 0.08, floor: landingFloor(x, y + SIZE / 2) - 2,
            life: 1 + Math.random() * 0.8, max: 1.8, size: 4 + Math.random() * 4, color: colors[i % colors.length],
            rot: Math.random() * 6, spin: (Math.random() - 0.5) * 10, kind: 'feather' });
    }
}

function splat(x, y, dir) {
    sfx.splat();
    const floor = landingFloor(x, y);
    for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
        const sp = 90 + Math.random() * 160;
        particles.push({ x, y, vx: Math.cos(a) * sp - dir * 40, vy: Math.sin(a) * sp, grav: 900, floor,
            life: 0.6 + Math.random() * 0.4, max: 1, size: 3 + Math.random() * 3,
            color: i < 3 ? '#ffc21a' : '#fff6dc', kind: 'dot' });
    }
    for (let i = 0; i < 5; i++) { // bits of shell
        particles.push({ x, y, vx: (Math.random() - 0.5) * 220, vy: -80 - Math.random() * 160, grav: 900, floor,
            life: 0.9, max: 0.9, size: 4, color: '#f4ead2', rot: Math.random() * 6, spin: (Math.random() - 0.5) * 20, kind: 'shell' });
    }
    particles.push({ x, y, vx: 0, vy: 0, grav: 0, life: 0.25, max: 0.25, size: 26, color: '#ffe680', kind: 'burst' });
}

function poof(x, y) {
    for (let i = 0; i < 5; i++) {
        particles.push({ x, y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, grav: 0, drag: 0.05,
            life: 0.35, max: 0.35, size: 5 + Math.random() * 4, color: 'rgba(255,255,255,0.8)', kind: 'puff' });
    }
}

function dust(x, y, n) {
    for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1;
        particles.push({ x: x + side * Math.random() * 14, y: y - 2, vx: side * (30 + Math.random() * 80), vy: -20 - Math.random() * 40,
            grav: 40, drag: 0.03, life: 0.4 + Math.random() * 0.3, max: 0.7, size: 4 + Math.random() * 5,
            color: 'rgba(222, 205, 170, 0.85)', kind: 'puff' });
    }
}

function ring(x, y, color) {
    particles.push({ x, y, vx: 0, vy: 0, grav: 0, life: 0.5, max: 0.5, size: 90, color, kind: 'ring' });
}

function shake(n) { if (settings.shake) shakeAmount = Math.max(shakeAmount, n); }

/* ---------------------------------------------------------------------
   Drawing
   --------------------------------------------------------------------- */

// Wrap everything drawn this frame so it can shake
export function beginFrame(ctx) {
    ctx.save();
    if (shakeAmount) ctx.translate((Math.random() - 0.5) * shakeAmount, (Math.random() - 0.5) * shakeAmount);
}
export function endFrame(ctx, myHealthPct) {
    ctx.restore();
    // Red edges: you just got hit, or you're nearly out of health
    const low = myHealthPct != null && myHealthPct > 0 && myHealthPct <= 0.3 ? (0.25 + 0.15 * Math.sin(performance.now() / 160)) : 0;
    const a = Math.max(hurtFlash * 0.55, low);
    if (a > 0.01) {
        const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
        g.addColorStop(0, 'rgba(255,0,0,0)');
        g.addColorStop(1, `rgba(220,20,40,${a})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
    }
}

// Sun, hills, trees and pixel clouds (drawn between the sky and the ground)
export function drawScenery(ctx, now, party) {
    if (!scenery && treeImg && treeImg.complete && treeImg.naturalWidth) scenery = buildScenery();
    // Sun
    if (!party) {
        const sx = W - 110, sy = 90;
        const glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 90);
        glow.addColorStop(0, 'rgba(255, 250, 200, 0.9)');
        glow.addColorStop(1, 'rgba(255, 250, 200, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(sx - 90, sy - 90, 180, 180);
        ctx.fillStyle = '#fff6b0';
        ctx.beginPath();
        ctx.arc(sx, sy, 32, 0, Math.PI * 2);
        ctx.fill();
    }
    // Clouds at two depths
    const cloudReady = cloudImg && cloudImg.complete && cloudImg.naturalWidth;
    const t = now / 1000;
    const layers = [
        { n: 3, speed: 6, scale: 0.9, y: 40, alpha: 0.65 },
        { n: 3, speed: 14, scale: 1.4, y: 120, alpha: 0.9 }
    ];
    ctx.imageSmoothingEnabled = false;
    layers.forEach((L, li) => {
        for (let i = 0; i < L.n; i++) {
            const w = (cloudReady ? cloudImg.naturalWidth : 100) * L.scale;
            const h = (cloudReady ? cloudImg.naturalHeight : 55) * L.scale;
            const span = W + w + 60;
            const x = ((t * L.speed + i * span / L.n + li * 130) % span) - w - 30;
            const y = L.y + ((i * 53 + li * 31) % 70);
            ctx.globalAlpha = L.alpha;
            if (cloudReady) ctx.drawImage(cloudImg, Math.round(x), Math.round(y), w, h);
            else {
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(x + w * 0.3, y + h * 0.6, h * 0.4, 0, 7);
                ctx.arc(x + w * 0.6, y + h * 0.45, h * 0.5, 0, 7);
                ctx.fill();
            }
        }
    });
    ctx.globalAlpha = 1;
    if (scenery) ctx.drawImage(scenery, 0, 0);
}

function buildScenery() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    // Two rows of blocky hills, far ones paler
    const hills = (base, amp, step, color, seed) => {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(0, floorY);
        for (let x = 0; x <= W; x += step) {
            const y = base - Math.abs(Math.sin(x / 140 + seed)) * amp - Math.sin(x / 53 + seed * 2) * amp * 0.25;
            g.lineTo(x, Math.round(y / 6) * 6);
            g.lineTo(x + step, Math.round(y / 6) * 6);
        }
        g.lineTo(W, floorY);
        g.closePath();
        g.fill();
    };
    hills(floorY - 70, 90, 12, '#9fd4a8', 1.3);
    hills(floorY - 20, 60, 8, '#6fbf73', 4.1);
    // Trees along the back
    const sz = 96;
    [30, 170, 250, 420, 600, 700].forEach((x, i) => {
        const s = sz * (i % 2 ? 0.8 : 1);
        g.globalAlpha = i % 2 ? 0.85 : 1;
        g.drawImage(treeImg, x, floorY - s + 6, s, s);
    });
    g.globalAlpha = 1;
    return c;
}

// Grass tufts, dirt specks and edges on top of the plain ground art (drawn once, then reused)
let groundDetail = null;
export function drawGroundDetail(ctx) {
    if (!groundDetail) groundDetail = buildGroundDetail();
    ctx.drawImage(groundDetail, 0, 0);
}

function buildGroundDetail() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    let seed = 7;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const p of platforms) {
        // Darker dirt toward the bottom, a shadow line under the grass
        const shade = g.createLinearGradient(0, p.y, 0, p.y + p.h);
        shade.addColorStop(0, 'rgba(0,0,0,0)');
        shade.addColorStop(1, 'rgba(40,20,5,0.35)');
        g.fillStyle = shade;
        g.fillRect(p.x, p.y + 4, p.w, p.h - 4);
        g.fillStyle = 'rgba(30, 90, 30, 0.55)';
        g.fillRect(p.x, p.y + 4, p.w, 3);
        // Dirt specks and little stones
        const specks = Math.round(p.w * p.h / 260);
        for (let i = 0; i < specks; i++) {
            const x = p.x + 2 + rand() * (p.w - 6), y = p.y + 9 + rand() * Math.max(1, p.h - 13);
            g.fillStyle = rand() < 0.7 ? 'rgba(70, 40, 15, 0.45)' : 'rgba(200, 170, 130, 0.5)';
            const s = rand() < 0.8 ? 2 : 4;
            g.fillRect(Math.round(x), Math.round(y), s, s - (s > 2 ? 1 : 0));
        }
        // Grass tufts poking up, and a lighter top edge
        g.fillStyle = '#5fd06a';
        g.fillRect(p.x, p.y, p.w, 1);
        for (let x = p.x + 1; x < p.x + p.w - 2; x += 3 + Math.floor(rand() * 5)) {
            const h = 2 + Math.floor(rand() * 4);
            g.fillStyle = rand() < 0.5 ? '#2E9E3E' : '#44b84f';
            g.fillRect(x, p.y - h, 2, h + 1);
            if (rand() < 0.15) { // a tiny flower
                g.fillStyle = rand() < 0.5 ? '#fff27a' : '#ffffff';
                g.fillRect(x, p.y - h - 2, 2, 2);
            }
        }
        // Floating platforms: rounded-looking ends and a drop shadow
        if (!p.floor) {
            g.fillStyle = 'rgba(0,0,0,0.12)';
            g.fillRect(p.x + 6, p.y + p.h, p.w - 12, 5);
            g.fillStyle = 'rgba(40,20,5,0.35)';
            g.fillRect(p.x, p.y + 4, 3, p.h - 4);
            g.fillRect(p.x + p.w - 3, p.y + 4, 3, p.h - 4);
        }
    }
    return c;
}

// Soft shadows on whatever each bird would land on
export function drawShadows(ctx, birds) {
    for (const { bird, alive } of birds) {
        if (alive === false) continue;
        const cx = bird.x + SIZE / 2, bottom = bird.y + SIZE;
        const fy = landingFloor(cx, bottom);
        if (fy >= H) continue;
        const k = Math.max(0.25, 1 - (fy - bottom) / 300);
        ctx.fillStyle = `rgba(0, 0, 0, ${0.25 * k})`;
        ctx.beginPath();
        ctx.ellipse(cx, fy + 2, SIZE * 0.4 * k, 6 * k, 0, 0, Math.PI * 2);
        ctx.fill();
    }
}

// How to stretch, bob and tilt a bird this frame
export function birdPose(bird) {
    const s = birdState.get(bird);
    if (!s) return { sx: 1, sy: 1, lift: 0, tilt: 0, flash: 0 };
    const sq = s.squash;
    const bob = s.walk ? Math.abs(Math.sin(s.walk)) * 3 : 0;
    const tilt = s.walk ? Math.sin(s.walk) * 0.06 : Math.max(-0.25, Math.min(0.25, bird.vy * 0.015));
    return { sx: 1 + sq, sy: 1 - sq, lift: bob, tilt, flash: s.flash };
}

// White copy of a sprite for the hit flash (made once per image)
const whiteCache = new WeakMap();
export function whiteOf(img) {
    if (!img || !img.complete || !img.naturalWidth) return null;
    let c = whiteCache.get(img);
    if (!c) {
        c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, c.width, c.height);
        whiteCache.set(img, c);
    }
    return c;
}

// Egg trails go behind the eggs
export function drawEggTrails(ctx, eggs) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    for (const e of eggs) {
        for (let i = 1; i <= 3; i++) {
            const x = e.x + eggSize / 2 - e.dir * i * 9, y = e.y + eggSize / 2;
            ctx.globalAlpha = 0.45 - i * 0.12;
            ctx.beginPath();
            ctx.arc(x, y, 4 - i * 0.8, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.globalAlpha = 1;
}

export function drawParticles(ctx) {
    for (const p of particles) {
        const k = p.life / p.max;
        ctx.globalAlpha = Math.min(1, k * 1.6);
        ctx.fillStyle = p.color;
        switch (p.kind) {
            case 'feather':
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.beginPath();
                ctx.ellipse(0, 0, p.size, p.size * 0.38, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
                break;
            case 'shell':
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
                ctx.restore();
                break;
            case 'puff':
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * (1.6 - k * 0.6), 0, Math.PI * 2);
                ctx.fill();
                break;
            case 'burst':
                ctx.globalAlpha = k;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * (1.4 - k), 0, Math.PI * 2);
                ctx.fill();
                break;
            case 'ring':
                ctx.globalAlpha = k;
                ctx.strokeStyle = p.color;
                ctx.lineWidth = 6 * k;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * (1.2 - k), 0, Math.PI * 2);
                ctx.stroke();
                break;
            default:
                ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        }
    }
    ctx.globalAlpha = 1;

    // Damage numbers
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of texts) {
        const k = t.life / t.max;
        const pop = 1 + Math.max(0, (k - 0.8) * 2.5); // starts big, settles
        ctx.globalAlpha = Math.min(1, k * 2.5);
        ctx.font = `bold ${Math.round((t.huge ? 34 : t.big ? 24 : 19) * pop)}px Arial`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#1a1a2e';
        ctx.fillStyle = t.color;
        ctx.strokeText(t.text, t.x, t.y);
        ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
}

// Health bar with a lagging "damage" part so you can see how much you lost
export function drawHealthBar(ctx, bird, x, y, max) {
    const s = birdState.get(bird);
    const pct = Math.max(0, bird.health) / max;
    if (s) {
        if (s.shown == null || pct > s.shown) s.shown = pct;
        else s.shown += (pct - s.shown) * 0.06;
    }
    const lag = s ? s.shown : pct;
    const w = SIZE + 4;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(x - 3, y - 1, w + 2, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 2, y, w * lag, 6);
    ctx.fillStyle = pct > 0.5 ? '#4CAF50' : pct > 0.25 ? '#FFC107' : '#F44336';
    ctx.fillRect(x - 2, y, w * pct, 6);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(x - 2, y, w * pct, 2);
}

// Big banner text pops in when it changes; also plays the countdown beeps
export function bannerScale(text) {
    const now = performance.now();
    if (text !== banner.text) {
        banner = { text, at: now };
        if (/^Round|^Free For All/.test(text)) sfx.blip(520, 0.12);
        else if (text === 'Fight!') sfx.fight();
    }
    const t = Math.min(1, (now - banner.at) / 220);
    return 1 + (1 - t) * (1 - t) * 0.9 - Math.sin(t * Math.PI) * 0.08;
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
