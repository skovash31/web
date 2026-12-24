/* Animated backgrounds for idle mode, drawn in code.
   Each scene is a pure function of time on a 640x360 stage, so seeking,
   thumbnails and scrub previews all work by drawing a different t. */
(function () {
  const TAU = Math.PI * 2;
  const rnd = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const fract = x => x - Math.floor(x);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

  function sky(c, stops, h = 360) {
    const g = c.createLinearGradient(0, 0, 0, h);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    c.fillStyle = g;
    c.fillRect(0, 0, 640, 360);
  }
  function dot(c, x, y, r, fill) {
    c.fillStyle = fill; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill();
  }
  function box(c, x, y, w, h, r, fill) {
    c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
  }
  function glow(c, x, y, r, rgb, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function ridge(c, base, amp, freq, shift, fill) {
    c.fillStyle = fill; c.beginPath(); c.moveTo(0, 360);
    for (let x = 0; x <= 640; x += 8) {
      const u = (x + shift) * freq;
      c.lineTo(x, base - amp * (Math.sin(u) * .5 + Math.sin(u * 2.3 + 1) * .3 + Math.sin(u * 4.1 + 2) * .2));
    }
    c.lineTo(640, 360); c.fill();
  }

  const scenes = {
    rain(c, t) {
      sky(c, ['#141a3c', '#33285e', '#5b3767']);
      const lights = ['255,190,92', '255,120,110', '120,190,255', '190,255,214'];
      for (let i = 0; i < 34; i++) {
        const a = .22 + .1 * Math.sin(t * (.3 + rnd(i)) + i);
        dot(c, rnd(i) * 640, 170 + rnd(i + 50) * 170, 12 + rnd(i + 90) * 24, `rgba(${lights[i % 4]},${a})`);
      }
      for (let i = 0; i < 130; i++) dot(c, rnd(i + 200) * 640, rnd(i + 400) * 360, .8 + rnd(i + 600) * 2.4, 'rgba(225,235,255,.38)');
      for (let i = 0; i < 26; i++) {
        const p = 5 + rnd(i + 20) * 9, k = t / p + rnd(i + 40), n = Math.floor(k), f = fract(k);
        const x = rnd(i * 31 + n) * 640, y = f * f * 420 - 20;
        const g = c.createLinearGradient(0, y - 90, 0, y);
        g.addColorStop(0, 'rgba(210,225,255,0)'); g.addColorStop(1, 'rgba(210,225,255,.45)');
        c.strokeStyle = g; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x + Math.sin(y * .03) * 3, y - 90); c.lineTo(x, y); c.stroke();
        dot(c, x, y, 3.8, 'rgba(235,242,255,.85)');
      }
      c.fillStyle = '#17122b';
      c.fillRect(0, 0, 640, 14); c.fillRect(0, 0, 14, 360); c.fillRect(626, 0, 14, 360); c.fillRect(313, 0, 14, 360);
      c.fillRect(0, 326, 640, 34);
      box(c, 470, 292, 40, 36, 6, '#e8b04a');
      c.strokeStyle = '#e8b04a'; c.lineWidth = 6; c.beginPath(); c.arc(512, 309, 10, -1.4, 1.4); c.stroke();
      for (let i = 0; i < 6; i++) { const f = fract(t * .22 + i / 6); dot(c, 490 + Math.sin(f * 6 + i) * 7, 288 - f * 52, 4 + f * 9, `rgba(255,255,255,${.16 * (1 - f)})`); }
    },

    lighthouse(c, t) {
      sky(c, ['#0c1433', '#1f2f63', '#54598f'], 250);
      for (let i = 0; i < 80; i++) dot(c, rnd(i) * 640, rnd(i + 99) * 190, .6 + rnd(i + 7), `rgba(255,255,255,${.35 + .35 * Math.sin(t * (1 + rnd(i)) + i)})`);
      dot(c, 120, 74, 24, '#f2ecd4'); dot(c, 131, 67, 21, '#17224c');
      const a = t * .55, reach = Math.cos(a), front = .5 + .5 * Math.sin(a), len = reach * 720;
      const g = c.createLinearGradient(452, 0, 452 + len, 0);
      g.addColorStop(0, `rgba(255,236,160,${.5 + front * .3})`); g.addColorStop(1, 'rgba(255,236,160,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(452, 112); c.lineTo(452 + len, 74 - front * 26); c.lineTo(452 + len, 158 + front * 36); c.fill();
      const cols = ['#263a70', '#1e305f', '#17264e', '#101c3d'];
      cols.forEach((col, i) => {
        c.fillStyle = col; c.beginPath(); c.moveTo(0, 360);
        for (let x = 0; x <= 640; x += 10) c.lineTo(x, 246 + i * 27 + Math.sin(x * .018 * (1 + i * .15) + t * (.5 + i * .22) * (i % 2 ? -1 : 1)) * (3 + i * 2));
        c.lineTo(640, 360); c.fill();
      });
      c.fillStyle = '#0b1229'; c.beginPath(); c.moveTo(360, 360); c.bezierCurveTo(384, 262, 410, 250, 440, 246); c.lineTo(500, 244); c.bezierCurveTo(560, 250, 600, 230, 640, 224); c.lineTo(640, 360); c.fill();
      c.fillStyle = '#eee6da'; c.beginPath(); c.moveTo(430, 248); c.lineTo(438, 126); c.lineTo(466, 126); c.lineTo(474, 248); c.fill();
      c.fillStyle = '#5a7fd0'; c.fillRect(435.5, 160, 33, 22); c.fillRect(432.5, 206, 39, 22);
      box(c, 432, 120, 40, 7, 2, '#26305a'); box(c, 440, 100, 24, 21, 2, '#ffe9a0');
      c.fillStyle = '#26305a'; c.beginPath(); c.moveTo(435, 101); c.lineTo(452, 84); c.lineTo(469, 101); c.fill();
      glow(c, 452, 111, 30 + front * 60, '255,240,180', .35 + front * .5);
    },

    tank(c, t) {
      sky(c, ['#2fb3b8', '#137d96', '#0b4668']);
      for (let i = 0; i < 6; i++) {
        const x = 60 + i * 110 + Math.sin(t * .2 + i) * 30;
        c.fillStyle = `rgba(230,255,245,${.06 + .04 * Math.sin(t * .5 + i * 2)})`;
        c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 44, 0); c.lineTo(x + 130, 360); c.lineTo(x + 10, 360); c.fill();
      }
      ridge(c, 322, 12, .012, 0, '#d9b77c'); ridge(c, 338, 9, .02, 300, '#c29a5e');
      for (let i = 0; i < 13; i++) {
        const x = 26 + i * 49 + rnd(i) * 20, h = 60 + rnd(i + 5) * 120, s = Math.sin(t * .7 + i) * 16;
        c.strokeStyle = i % 3 ? '#1f8a5b' : '#7fc05a'; c.lineWidth = 7 + rnd(i + 8) * 5; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x, 338); c.bezierCurveTo(x - s, 338 - h * .4, x + s, 338 - h * .7, x + s * 1.6, 338 - h); c.stroke();
      }
      const cols = ['#ff9f45', '#ffd84d', '#f56f86', '#c9b6ff', '#fff3d9'];
      for (let i = 0; i < 11; i++) {
        const sp = 14 + rnd(i) * 24, dir = i % 2 ? 1 : -1, size = 11 + rnd(i + 3) * 15;
        let x = (rnd(i + 11) * 800 + t * sp) % 800 - 80; if (dir < 0) x = 640 - x;
        const y = 46 + rnd(i + 17) * 230 + Math.sin(t * .6 + i * 2) * 10, wag = Math.sin(t * 6 + i) * .35;
        c.save(); c.translate(x, y); c.scale(dir, 1); c.fillStyle = cols[i % 5];
        c.beginPath(); c.moveTo(-size * .8, 0); c.lineTo(-size * 1.7, -size * (.6 + wag)); c.lineTo(-size * 1.7, size * (.6 - wag)); c.fill();
        c.beginPath(); c.ellipse(0, 0, size, size * .58, 0, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(-size * .15, -size * .52, size * .2, size * 1.04);
        dot(c, size * .55, -size * .1, size * .13, '#17223a'); c.restore();
      }
      for (let i = 0; i < 24; i++) {
        const f = fract(t * (.05 + rnd(i) * .06) + rnd(i + 70));
        c.strokeStyle = `rgba(255,255,255,${.5 * (1 - f * .5)})`; c.lineWidth = 1.2;
        c.beginPath(); c.arc(500 + (i % 3) * 14 + Math.sin(f * 20 + i) * 6, 330 - f * 330, 2 + f * 5, 0, TAU); c.stroke();
      }
    },

    train(c, t) {
      sky(c, ['#6f7fd6', '#f2a7a0', '#ffd79a'], 240);
      dot(c, 430, 170, 30, '#fff0c2'); glow(c, 430, 170, 130, '255,240,190', .5);
      ridge(c, 200, 46, .011, t * 5, '#8d7fc0'); ridge(c, 232, 30, .014, t * 16, '#6a6aa8'); ridge(c, 264, 20, .012, t * 45, '#4b6b74');
      for (let i = 0; i < 10; i++) {
        const w = 900, x = ((i * 90 + rnd(i) * 50 - t * 105) % w + w) % w - 120, h = 40 + rnd(i + 4) * 34;
        c.fillStyle = '#2d4e52'; c.fillRect(x - 2, 280 - 12, 4, 26);
        c.beginPath(); c.ellipse(x, 268 - h * .4, h * .34, h * .6, 0, 0, TAU); c.fill();
      }
      ridge(c, 296, 8, .02, t * 130, '#243d42');
      const off = (t * 330) % 420;
      c.strokeStyle = 'rgba(25,22,40,.75)'; c.lineWidth = 1.5;
      for (let i = -1; i < 3; i++) {
        const x = i * 420 - off + 420;
        for (const y of [66, 82]) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 210, y + 42, x + 420, y); c.stroke(); }
        c.fillStyle = '#1d1a2b'; c.fillRect(x - 4, 40, 8, 320); c.fillRect(x - 24, 64, 48, 5);
      }
      const j = Math.sin(t * 17) * .5 + Math.sin(t * 5.3) * .7;
      c.fillStyle = '#e9e2f2'; c.beginPath(); c.rect(-10, -10, 660, 380); c.roundRect(48, 28 + j, 544, 264, 34); c.fill('evenodd');
      c.strokeStyle = '#a99fc0'; c.lineWidth = 5; c.beginPath(); c.roundRect(48, 28 + j, 544, 264, 34); c.stroke();
      box(c, 0, 312, 640, 60, 0, '#7a5a8c'); box(c, 0, 306, 640, 9, 0, '#977aa8');
      box(c, 108, 266 + j * 1.5, 38, 42, 7, '#3f6fd8');
      c.strokeStyle = '#3f6fd8'; c.lineWidth = 6; c.beginPath(); c.arc(148, 286 + j * 1.5, 10, -1.4, 1.4); c.stroke();
      c.save(); c.translate(500, 303 + j); c.rotate(-.05); box(c, -60, -8, 96, 10, 2, '#ffcf4a'); box(c, -56, -16, 88, 9, 2, '#e96a7c'); c.restore();
    },

    fire(c, t) {
      c.fillStyle = '#3a2233'; c.fillRect(0, 0, 640, 360);
      for (let r = 0; r < 12; r++) for (let i = -1; i < 11; i++) box(c, i * 64 + (r % 2) * 32 + 2, r * 30 + 2, 60, 26, 3, `hsl(${345 + rnd(r * 12 + i) * 14} 30% ${25 + rnd(r + i * 7) * 7}%)`);
      const fl = .75 + .15 * Math.sin(t * 7) + .1 * Math.sin(t * 13.7);
      box(c, 110, 24, 420, 28, 4, '#8a5a3c');
      c.fillStyle = '#160c14'; c.beginPath(); c.roundRect(150, 84, 340, 246, [120, 120, 0, 0]); c.fill();
      c.save(); c.clip(); glow(c, 320, 290, 210, '255,120,40', .55 * fl);
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 90; i++) {
        const f = fract(t * (.45 + rnd(i) * .5) + rnd(i + 33)), side = (rnd(i + 66) - .5) * 2;
        const x = 320 + side * 92 * (1 - f * .75) + Math.sin(t * 3 + i + f * 5) * 9 * f, y = 304 - f * (170 - Math.abs(side) * 80);
        const r = (1 - f) * 25 + 2;
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,${Math.round(190 - f * 130)},${Math.round(70 - f * 60)},${.42 * (1 - f)})`); g.addColorStop(1, 'rgba(255,60,0,0)');
        c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (let i = 0; i < 14; i++) { const f = fract(t * .3 + rnd(i + 5)); dot(c, 320 + (rnd(i) - .5) * 160 + Math.sin(f * 9 + i) * 14, 290 - f * 220, 1.6 * (1 - f), '#ffc46b'); }
      c.restore();
      for (const [x, y, r] of [[250, 306, .12], [262, 300, -.14], [236, 318, 0]]) { c.save(); c.translate(x + 70, y); c.rotate(r); box(c, -92, -10, 184, 20, 10, '#5a3426'); dot(c, 88, 0, 9, '#c98a55'); c.restore(); }
      box(c, 90, 328, 460, 40, 0, '#6b4a5b'); glow(c, 320, 330, 280, '255,140,60', .22 * fl);
    },

    lava(c, t) {
      sky(c, ['#26164a', '#4a2470']); glow(c, 320, 190, 260, '255,110,140', .38);
      if (!scenes._goo) { scenes._goo = document.createElement('canvas'); scenes._goo.width = 48; scenes._goo.height = 72; }
      const G = scenes._goo, gc = G.getContext('2d'), im = gc.createImageData(48, 72), b = [];
      for (let i = 0; i < 9; i++) b.push([24 + Math.sin(t * .13 * (1 + rnd(i)) + i * 2) * 9, 36 + Math.sin(t * (.1 + rnd(i + 9) * .14) + i * 1.7) * 32, 9 + rnd(i + 4) * 20]);
      b.push([24, 80, 110]);
      for (let y = 0; y < 72; y++) for (let x = 0; x < 48; x++) {
        let s = 0; for (const p of b) s += p[2] / ((x - p[0]) ** 2 + (y - p[1]) ** 2 + 1);
        const k = (y * 48 + x) * 4; im.data[k] = 255; im.data[k + 1] = 70 + y * 1.9; im.data[k + 2] = 120 - y; im.data[k + 3] = clamp((s - .85) * 4) * 255;
      }
      gc.putImageData(im, 0, 0);
      const shape = () => { c.beginPath(); c.moveTo(286, 44); c.lineTo(354, 44); c.lineTo(394, 270); c.lineTo(246, 270); c.closePath(); };
      shape(); c.fillStyle = '#7b2f8f'; c.fill(); c.save(); c.clip(); c.imageSmoothingEnabled = true; c.drawImage(G, 240, 40, 160, 234);
      c.fillStyle = 'rgba(255,255,255,.13)'; c.beginPath(); c.moveTo(296, 44); c.lineTo(308, 44); c.lineTo(282, 270); c.lineTo(260, 270); c.fill(); c.restore();
      c.fillStyle = '#c9cbe8'; c.beginPath(); c.moveTo(292, 22); c.lineTo(348, 22); c.lineTo(355, 46); c.lineTo(285, 46); c.fill();
      c.beginPath(); c.moveTo(243, 268); c.lineTo(397, 268); c.lineTo(362, 304); c.lineTo(386, 334); c.lineTo(254, 334); c.lineTo(278, 304); c.fill();
      c.fillStyle = '#1b0f36'; c.fillRect(0, 332, 640, 28);
    },

    snow(c, t) {
      sky(c, ['#243266', '#5a6aa8', '#b7b9dd'], 280);
      ridge(c, 210, 40, .012, 80, '#7f8dc2'); ridge(c, 250, 22, .01, 400, '#c3cbea');
      [[70, 238, 82, '#a1465a'], [190, 226, 70, '#3f6b7c'], [300, 240, 96, '#b8793f'], [440, 228, 76, '#5b4a8c'], [545, 242, 70, '#40705a']].forEach(([x, y, w, col], i) => {
        const h = 52;
        for (let k = 0; k < 7; k++) { const f = fract(t * .08 + k / 7 + rnd(i)); dot(c, x + w * .76 + f * 26 + Math.sin(f * 7) * 4, y - 40 - f * 74, 4 + f * 10, `rgba(235,238,255,${.4 * (1 - f)})`); }
        c.fillStyle = '#5b4350'; c.fillRect(x + w * .7, y - 36, 11, 30);
        c.fillStyle = col; c.fillRect(x, y, w, h);
        c.fillStyle = '#f5f7ff'; c.beginPath(); c.moveTo(x - 9, y + 4); c.lineTo(x + w / 2, y - 38); c.lineTo(x + w + 9, y + 4); c.fill();
        const lit = Math.sin(t * .05 + i * 2) > -.6;
        for (const q of [.16, .6]) box(c, x + w * q, y + 14, 17, 18, 2, lit ? '#ffdf7a' : '#2e3358');
        if (lit) glow(c, x + w / 2, y + 24, 60, '255,214,110', .28);
      });
      ridge(c, 292, 14, .009, 0, '#eef1ff'); ridge(c, 326, 10, .012, 300, '#ffffff');
      for (let i = 0; i < 170; i++) {
        const d = .4 + rnd(i) * 1.1, y = (rnd(i + 200) * 380 + t * 24 * d) % 380 - 10;
        dot(c, ((rnd(i + 400) * 680 + Math.sin(t * .5 * d + i) * 22 + t * 5) % 680) - 20, y, 1 + d * 1.6, `rgba(255,255,255,${.45 + d * .3})`);
      }
    },

    orrery(c, t) {
      sky(c, ['#101a2c', '#1b2b3d']);
      for (let i = 0; i < 90; i++) dot(c, rnd(i) * 640, rnd(i + 31) * 360, .5 + rnd(i + 8), `rgba(255,240,210,${.2 + rnd(i + 2) * .4})`);
      const P = [[60, 1, 6, '#c9b49a'], [95, .64, 9, '#efc06a'], [136, .42, 10, '#5fb0d8'], [178, .3, 8, '#dc6e4e'], [232, .15, 20, '#e0b284'], [288, .09, 16, '#8fd0c4']].map(([r, s, z, col], i) => {
        const a = t * s + i * 1.9; return { r, z, col, a, x: 320 + Math.cos(a) * r, y: 184 + Math.sin(a) * r * .46, i };
      });
      c.lineWidth = 1.2; P.forEach(p => { c.strokeStyle = 'rgba(232,190,110,.38)'; c.beginPath(); c.ellipse(320, 184, p.r, p.r * .46, 0, 0, TAU); c.stroke(); });
      const sun = () => { glow(c, 320, 184, 100, '255,196,80', .5); dot(c, 320, 184, 27, '#ffcf5c'); dot(c, 313, 177, 13, 'rgba(255,255,255,.3)'); };
      let done = false;
      P.sort((a, b) => a.y - b.y).forEach(p => {
        if (!done && p.y > 184) { sun(); done = true; }
        c.strokeStyle = 'rgba(232,190,110,.65)'; c.lineWidth = 2; c.beginPath(); c.moveTo(320, 184); c.lineTo(p.x, p.y); c.stroke();
        dot(c, p.x, p.y, p.z, p.col); dot(c, p.x - p.z * .25, p.y - p.z * .3, p.z * .4, 'rgba(255,255,255,.28)');
        if (p.i === 2) dot(c, p.x + Math.cos(t * 2.4) * 18, p.y + Math.sin(t * 2.4) * 9, 3, '#e8e8ee');
        if (p.i === 5) { c.strokeStyle = '#d8f0e6'; c.lineWidth = 3; c.beginPath(); c.ellipse(p.x, p.y, 28, 8, -.3, 0, TAU); c.stroke(); }
      });
      if (!done) sun();
    },

    pendulum(c, t) {
      sky(c, ['#f3d9c9', '#e8b9c0']); box(c, 200, 22, 240, 12, 6, '#4b2e59');
      const N = 15;
      for (let i = N - 1; i >= 0; i--) {
        const L = 78 + i * 15.5, a = .62 * Math.cos(TAU * (30 - i) * t / 90), x = 320 + Math.sin(a) * L, y = 34 + Math.cos(a) * L;
        c.strokeStyle = 'rgba(75,46,89,.28)'; c.lineWidth = 1; c.beginPath(); c.moveTo(320, 34); c.lineTo(x, y); c.stroke();
        dot(c, x, y, 10, `hsl(${262 + i * 9} 58% ${44 + i * 1.6}%)`); dot(c, x - 3, y - 3, 3, 'rgba(255,255,255,.5)');
      }
    },

    spiro(c, t) {
      c.fillStyle = '#f3efe2'; c.fillRect(0, 0, 640, 360);
      c.strokeStyle = 'rgba(80,110,160,.12)'; c.lineWidth = 1;
      for (let x = 0; x < 640; x += 20) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 360); c.stroke(); }
      for (let y = 0; y < 360; y += 20) { c.beginPath(); c.moveTo(0, y); c.lineTo(640, y); c.stroke(); }
      const S = [[105, 40, 62, '#3557c9', 8], [96, 36, 58, '#c2417c', 3], [100, 65, 50, '#14806f', 13], [105, 75, 60, '#d1702a', 5]];
      const n = Math.floor(t / 45) % 4, u = t % 45, [R, r, d, col, turns] = S[n];
      const end = Math.min(1, u / 38) * TAU * turns, k = 150 / (R - r + d);
      const at = a => [320 + k * ((R - r) * Math.cos(a) + d * Math.cos((R - r) / r * a)), 180 + k * ((R - r) * Math.sin(a) - d * Math.sin((R - r) / r * a))];
      c.strokeStyle = col; c.lineWidth = 1.7; c.lineJoin = 'round'; c.globalAlpha = clamp((45 - u) / 2);
      c.beginPath(); for (let a = 0; a < end; a += .035) c.lineTo(...at(a)); c.lineTo(...at(end)); c.stroke();
      if (u < 38) {
        const [x, y] = at(end); c.save(); c.translate(x, y); c.rotate(.6);
        box(c, -5, -84, 10, 66, 2, '#ffcb3d'); c.fillStyle = '#e8c79a'; c.beginPath(); c.moveTo(-5, -18); c.lineTo(5, -18); c.lineTo(0, 0); c.fill(); box(c, -5, -92, 10, 10, 3, '#e96a7c'); c.restore();
      }
      c.globalAlpha = 1;
    },

    sort(c, t) {
      c.fillStyle = '#123c3a'; c.fillRect(0, 0, 640, 360);
      const N = 32, a = Array.from({ length: N }, (_, i) => i);
      for (let i = N - 1; i > 0; i--) { const j = Math.floor(rnd(i + 77) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      let left = Math.floor(t * 2.2), hot = -1, fixed = N;
      for (let e = N - 1; e > 0 && left > 0; e--) { for (let j = 0; j < e && left > 0; j++, left--) { if (a[j] > a[j + 1]) [a[j], a[j + 1]] = [a[j + 1], a[j]]; hot = j + 1; fixed = e + 1; } }
      const over = left > 0;
      a.forEach((v, i) => {
        const hop = over ? Math.max(0, Math.sin(t * 3 - i * .3)) * 14 : 0;
        box(c, 34 + i * 18, 324 - (14 + v * 8.4) - hop, 14, 14 + v * 8.4, 5, over || i >= fixed ? '#9be38a' : i === hot || i === hot - 1 ? '#ffd24a' : '#e9f1e4');
      });
      c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(28, 328, 584, 3);
    },

    laundry(c, t) {
      c.fillStyle = '#bfe0dc'; c.fillRect(0, 0, 640, 360);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 13; x++) box(c, x * 50 + 1, y * 40 + 1, 48, 38, 2, (x + y) % 2 ? '#c9e8e3' : '#b5dad5');
      box(c, 0, 318, 640, 50, 0, '#8b7a9e');
      const sp = clamp((t - 130) / 20), shake = sp * Math.sin(t * 40) * 1.6;
      c.save(); c.translate(shake, 0); box(c, 186, 26, 268, 306, 16, '#f7f7fb'); box(c, 186, 26, 268, 52, [16, 16, 0, 0], '#dfe0ec');
      dot(c, 224, 52, 13, '#6a5b9a'); box(c, 330, 38, 98, 28, 6, '#1b2438');
      const s = Math.ceil(clamp(180 - t, 0, 180)); c.fillStyle = '#8ff0c0'; c.font = '600 20px ui-monospace,Consolas,monospace'; c.textAlign = 'center'; c.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 379, 59);
      dot(c, 320, 204, 104, '#c8cadb'); dot(c, 320, 204, 88, '#2b3a58');
      c.save(); c.beginPath(); c.arc(320, 204, 84, 0, TAU); c.clip();
      const lvl = 226 + sp * 90; c.fillStyle = '#5fa9d6'; c.beginPath(); c.moveTo(220, 300); for (let x = 220; x <= 420; x += 8) c.lineTo(x, lvl + Math.sin(x * .06 + t * 4) * 5); c.lineTo(420, 300); c.fill();
      const ang = Math.sin(t * .28) * 16 + sp * (t - 130) * 9, cols = ['#ff8b6b', '#ffd24a', '#8a6fe0', '#f2f2ff', '#ef6fa0', '#54c08a'];
      cols.forEach((col, i) => { const a = ang + i * TAU / 6, r = 44 + sp * 20 + Math.sin(t * 2 + i) * 9 * (1 - sp); c.save(); c.translate(320 + Math.cos(a) * r, 204 + Math.sin(a) * r); c.rotate(a * 1.5 + i); box(c, -25, -15, 50, 30, 12, col); c.fillStyle = 'rgba(0,0,0,.1)'; c.fillRect(-14, -15, 6, 30); c.restore(); });
      for (let i = 0; i < 26; i++) { const x = 244 + rnd(i) * 152; c.globalAlpha = .7 * (1 - sp); dot(c, x, lvl - 3 + Math.sin(t * 3 + i) * 5, 5 + rnd(i + 3) * 8, '#fff'); } c.globalAlpha = 1;
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 9; c.beginPath(); c.arc(320, 204, 68, 3.5, 4.5); c.stroke(); c.restore(); c.restore();
      box(c, 500, 236, 78, 84, 8, '#ffb35c'); box(c, 516, 214, 44, 24, 6, '#5a3fd6');
    },

    toast(c, t) {
      c.fillStyle = '#ffe2a8'; c.fillRect(0, 0, 640, 360);
      for (let i = 0; i < 14; i++) { c.fillStyle = i % 2 ? '#ffd98f' : '#ffe6b6'; c.fillRect(i * 48, 0, 48, 262); }
      box(c, 0, 260, 640, 100, 0, '#6d8f7b'); box(c, 0, 256, 640, 12, 0, '#86a893');
      const up = t < 112 ? 0 : Math.min(1, (t - 112) * 5), hop = up ? Math.abs(Math.sin(Math.min(1, (t - 112) / 1.1) * Math.PI)) * 62 : 0, brown = clamp(t / 112);
      for (const x of [258, 330]) {
        const y = 144 - up * 58 - hop, l = 82 - brown * 34;
        box(c, x, y, 58, 78, [22, 22, 6, 6], `hsl(30 60% ${l - 16}%)`); box(c, x + 6, y + 6, 46, 72, [17, 17, 4, 4], `hsl(35 68% ${l}%)`);
        if (up && t > 113) { c.fillStyle = '#4b2a1c'; dot(c, x + 20, y + 24, 3, '#4b2a1c'); dot(c, x + 38, y + 24, 3, '#4b2a1c'); c.strokeStyle = '#4b2a1c'; c.lineWidth = 2.5; c.beginPath(); c.arc(x + 29, y + 28, 7, .3, 2.8); c.stroke(); }
      }
      const j = up ? 0 : Math.sin(t * 30) * .4;
      glow(c, 324, 156, 110, '255,110,40', up ? 0 : .3 + brown * .3);
      box(c, 208 + j, 150, 232, 124, 30, '#d9576b'); box(c, 208 + j, 150, 232, 34, [30, 30, 0, 0], '#ea7484');
      box(c, 226, 274, 28, 9, 3, '#3b2436'); box(c, 394, 274, 28, 9, 3, '#3b2436');
      box(c, 446, up ? 176 : 226, 24, 13, 5, '#3b2436'); dot(c, 324, 228, 19, '#fff2e0');
      c.strokeStyle = '#3b2436'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(324, 228); const a = -Math.PI / 2 + (1 - brown) * 4.6; c.lineTo(324 + Math.cos(a) * 13, 228 + Math.sin(a) * 13); c.stroke();
      box(c, 70, 262, 96, 12, 6, '#fff'); dot(c, 530, 246, 24, '#8a6fe0'); box(c, 514, 218, 32, 10, 3, '#f7f7fb');
      for (let i = 0; i < 6; i++) { const f = fract(t * .3 + i / 6); dot(c, 324 + Math.sin(f * 7 + i) * 26, 130 - f * 100, 4 + f * 9, `rgba(255,255,255,${.35 * brown * (1 - f)})`); }
    }
  };

  function draw(name, canvas, t) {
    const c = canvas.getContext('2d');
    c.save();
    c.setTransform(canvas.width / 640, 0, 0, canvas.height / 360, 0, 0);
    c.lineCap = 'butt'; c.textAlign = 'left';
    scenes[name](c, t);
    c.restore();
  }

  /* Sound: eight seconds per scene, built sample by sample, then looped. */
  let ac; const bufs = {};
  function ctx() { return ac || (ac = new (window.AudioContext || window.webkitAudioContext)()); }
  const chord = (...f) => t => f.reduce((s, x, i) => s + Math.sin(TAU * Math.round(x * 8) / 8 * t) * (.5 + .5 * Math.sin(TAU * t / 8 + i * 1.6)), 0) / f.length * .3;
  const sounds = {
    rain: (t, w, b) => w * .07 + b * .35 + (rnd(Math.floor(t * 40)) > .93 ? w * .12 * Math.exp(-fract(t * 40) * 6) : 0),
    waves: (t, w, b) => (b * .9 + w * .04) * (.35 + .65 * Math.sin(Math.PI * t / 8) ** 2),
    bubbles: (t, w, b) => b * .3 + (rnd(Math.floor(t * 6)) > .55 ? Math.sin(TAU * (300 + 400 * rnd(Math.floor(t * 6) + 9)) * t * (1 + fract(t * 6) * .02)) * Math.exp(-fract(t * 6) * 9) * .1 : 0),
    train: (t, w, b) => { const f = fract(t), k = Math.exp(-f * 22) + (f > .2 ? Math.exp(-(f - .2) * 22) : 0); return b * .7 + (w * .1 + b * .7) * k; },
    fire: (t, w, b) => b * .55 + (rnd(Math.floor(t * 28) + 3) > .8 ? w * .35 * Math.exp(-fract(t * 28) * 14) * rnd(Math.floor(t * 28)) : 0),
    hum: (t, w, b) => Math.sin(TAU * 60 * t) * .07 + Math.sin(TAU * 120 * t) * .03 + b * .6 * (.6 + .4 * Math.sin(TAU * t * .5)),
    toast: (t, w, b) => Math.sin(TAU * 100 * t) * .025 + b * .15 + Math.exp(-fract(t) * 90) * w * .12,
    pad: chord(110, 164.8, 220, 277.2, 329.6), deep: chord(73.4, 110, 146.8, 174.6), bright: chord(196, 246.9, 293.7, 392)
  };
  function buffer(kind) {
    if (bufs[kind]) return bufs[kind];
    const a = ctx(), sr = a.sampleRate, n = sr * 8, buf = a.createBuffer(1, n, sr), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b = (b + .02 * w) / 1.02; d[i] = sounds[kind](i / sr, w, b * 3.5); }
    const f = Math.floor(sr * .02);
    for (let i = 0; i < f; i++) { d[i] *= i / f; d[n - 1 - i] *= i / f; }
    return bufs[kind] = buf;
  }

  /* Behaves enough like a <video> that the player can treat both the same. */
  class SceneMedia extends EventTarget {
    constructor(video) {
      super();
      this.el = document.createElement('canvas'); this.el.width = 1280; this.el.height = 720;
      this.scene = video.scene; this.sound = video.sound; this.duration = video.duration;
      this._t = 0; this._rate = 1; this._vol = 1; this._muted = false; this.loop = false; this.paused = true; this.ended = false;
      this._ro = new ResizeObserver(() => this._size()); this._ro.observe(this.el);
      this._paint();
    }
    _size() {
      const w = Math.round(Math.min(1920, Math.max(320, this.el.clientWidth * (window.devicePixelRatio || 1))));
      if (w !== this.el.width) { this.el.width = w; this.el.height = Math.round(w * 9 / 16); this._paint(); }
    }
    _paint() { draw(this.scene, this.el, this._t); }
    _say(n) { this.dispatchEvent(new Event(n)); }
    get currentTime() { this._tick(); return this._t; }
    set currentTime(v) { this._t = clamp(v, 0, this.duration); this._last = performance.now(); this.ended = false; this._paint(); this._say('timeupdate'); }
    get playbackRate() { return this._rate; }
    set playbackRate(v) { this._tick(); this._rate = v; }
    get volume() { return this._vol; }
    set volume(v) { this._vol = v; this._gain(); this._say('volumechange'); }
    get muted() { return this._muted; }
    set muted(v) { this._muted = v; this._gain(); this._say('volumechange'); }
    _gain() { if (this._g) this._g.gain.setTargetAtTime(this._muted ? 0 : this._vol, ctx().currentTime, .05); }
    _tick() {
      if (this.paused) return;
      const now = performance.now(); this._t += (now - this._last) / 1000 * this._rate; this._last = now;
      if (this._t >= this.duration) {
        if (this.loop) this._t %= this.duration;
        else { this._t = this.duration; this.ended = true; this.pause(); this._say('ended'); }
      }
    }
    play() {
      if (!this.paused) return Promise.resolve();
      if (this._t >= this.duration) this._t = 0;
      this.paused = false; this.ended = false; this._last = performance.now();
      const loop = () => { if (this.paused) return; this._tick(); this._paint(); this._raf = requestAnimationFrame(loop); };
      this._raf = requestAnimationFrame(loop);
      this._iv = setInterval(() => { this._tick(); if (!this.paused) this._say('timeupdate'); }, 250);
      try {
        const a = ctx(); a.resume();
        this._g = a.createGain(); this._g.gain.value = 0; this._g.connect(a.destination); this._gain();
        this._src = a.createBufferSource(); this._src.buffer = buffer(this.sound); this._src.loop = true; this._src.connect(this._g); this._src.start();
      } catch (e) { console.warn('Sound unavailable', e); }
      this._say('play');
      return Promise.resolve();
    }
    pause() {
      if (this.paused) return;
      this.paused = true; cancelAnimationFrame(this._raf); clearInterval(this._iv);
      if (this._src) { const s = this._src, g = this._g; g.gain.setTargetAtTime(0, ctx().currentTime, .04); setTimeout(() => { s.stop(); g.disconnect(); }, 250); this._src = this._g = null; }
      this._say('pause');
    }
    destroy() { this.pause(); this._ro.disconnect(); }
  }

  const v = (id, scene, sound, title, channel, topic, duration, desc) => ({ id, scene, sound, title, channel, topic, duration, desc, poster: { toast: 114, sort: 95, spiro: 36, pendulum: 7, laundry: 9, fire: 5 }[scene] ?? 21 });
  window.Scenes = {
    draw, SceneMedia,
    videos: [
      v('evening-train', 'train', 'train', 'Window seat, evening train', 'Long Way Round', 'Travel', 600, 'Ten minutes of hills going by. The tea is still warm and nobody has taken the seat next to you.'),
      v('rain-window', 'rain', 'rain', 'Rain on the kitchen window', 'Slow Weather', 'Weather', 900, 'Fifteen minutes of steady rain with the city out of focus behind it.'),
      v('toast', 'toast', 'toast', 'Waiting for toast (it does pop)', 'House Noises', 'Around the house', 120, 'Two slices, medium setting. Skipping ahead is allowed but you will feel bad about it.'),
      v('pendulum-wave', 'pendulum', 'pad', 'Fifteen pendulums fall out of step', 'Desk Toys', 'Loops', 180, 'Every pendulum is slightly longer than the last. They line up again every ninety seconds.'),
      v('fish-tank', 'tank', 'bubbles', 'Eleven fish with nowhere to be', 'Long Way Round', 'Animals', 600, 'A tank, a bubbler and eleven fish. The yellow ones are in charge.'),
      v('fireplace', 'fire', 'fire', 'Small fire in a brick hearth', 'House Noises', 'Around the house', 1200, 'Twenty minutes of a fire that never needs another log.'),
      v('lighthouse', 'lighthouse', 'waves', 'Lighthouse, second shift', 'Slow Weather', 'Weather', 720, 'The lamp goes round. The sea comes in. That is the whole job.'),
      v('bubble-sort', 'sort', 'bright', 'Bubble sort, taking its time', 'Desk Toys', 'Loops', 240, 'Thirty-two bars, one comparison at a time. There is a small celebration at the end.'),
      v('laundry', 'laundry', 'hum', 'Laundry, the full cycle', 'House Noises', 'Around the house', 180, 'Wash, then spin. The spin starts just after two minutes.'),
      v('lava-lamp', 'lava', 'deep', 'Lava lamp, already warmed up', 'Desk Toys', 'Loops', 900, 'We did the forty-minute warm-up so you do not have to.'),
      v('snow-village', 'snow', 'deep', 'Snow over five houses', 'Slow Weather', 'Weather', 720, 'Lights go on and off as people decide whether to go to bed.'),
      v('spirograph', 'spiro', 'bright', 'Four spirals, one pencil', 'Desk Toys', 'Drawing', 180, 'Four drawings on graph paper, forty-five seconds each.'),
      v('orrery', 'orrery', 'pad', 'Brass orrery, unwound', 'Long Way Round', 'Travel', 600, 'Six small planets on brass arms. Not to scale.')
    ]
  };
})();
