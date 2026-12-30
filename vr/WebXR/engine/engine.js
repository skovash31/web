// Small 2D engine: canvas scaling, fixed-step loop, input, images, drawing.
import { createHelpers } from './common.js';

const STEP = 1 / 60;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image: ${src}`));
    image.src = src;
  });
}

export async function run(game) {
  const width = game.width ?? 800;
  const height = game.height ?? 600;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;margin:auto;touch-action:none;display:block';
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');

  function resize() {
    const scale = Math.min(innerWidth / width, innerHeight / height);
    canvas.style.width = `${width * scale}px`;
    canvas.style.height = `${height * scale}px`;
    canvas.width = Math.round(width * scale * devicePixelRatio);
    canvas.height = Math.round(height * scale * devicePixelRatio);
  }
  addEventListener('resize', resize);
  resize();

  // Input. Key names are KeyboardEvent.code values: 'ArrowLeft', 'KeyA', 'Space'...
  const down = new Set();
  const pressed = new Set();
  const pointer = { x: width / 2, y: height / 2, down: false, pressed: false };

  addEventListener('keydown', e => {
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (!e.repeat) { down.add(e.code); pressed.add(e.code); }
  });
  addEventListener('keyup', e => down.delete(e.code));
  addEventListener('blur', () => { down.clear(); pointer.down = false; });

  const movePointer = e => {
    const box = canvas.getBoundingClientRect();
    pointer.x = (e.clientX - box.left) / box.width * width;
    pointer.y = (e.clientY - box.top) / box.height * height;
  };
  canvas.addEventListener('pointermove', movePointer);
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    movePointer(e);
    pointer.down = pointer.pressed = true;
  });
  for (const type of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(type, () => { pointer.down = false; });
  }

  const images = {};
  await Promise.all(Object.entries(game.images ?? {}).map(async ([name, src]) => { images[name] = await loadImage(src); }));

  let restarting = false;

  const g = {
    ...createHelpers(game),
    ctx, width, height, images, pointer,
    state: {},
    time: 0,

    // Input
    key: (...codes) => codes.some(c => down.has(c)),
    keyPressed: (...codes) => codes.some(c => pressed.has(c)),

    // Drawing
    rect(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); },
    circle(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); },
    text(value, x, y, { size = 24, color = '#fff', align = 'left', font = 'system-ui, sans-serif' } = {}) {
      ctx.fillStyle = color; ctx.font = `${size}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
      ctx.fillText(value, x, y);
    },
    image(name, x, y, w, h) {
      const picture = images[name];
      if (!picture) throw new Error(`Unknown image: ${name}`);
      ctx.drawImage(picture, x, y, w ?? picture.width, h ?? picture.height);
    },

    // Collision: boxes are {x, y, w, h} from the top left, circles are {x, y, r} from the centre
    hitBox: (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y,
    hitCircle: (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r,

    restart() { restarting = true; },
  };

  function start() {
    restarting = false;
    g.state = {};
    g.time = 0;
    game.init?.(g);
  }
  start();

  let last = performance.now();
  let pending = 0;
  function frame(now) {
    // Cap the gap so a background tab does not fast-forward when it comes back.
    pending += Math.min(Math.max(now - last, 0) / 1000, 0.1);
    last = now;
    while (pending >= STEP) {
      pending -= STEP;
      g.time += STEP;
      game.update?.(g, STEP);
      pressed.clear();
      pointer.pressed = false;
      if (restarting) start();
    }
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    g.rect(0, 0, width, height, game.background ?? '#000');
    game.draw?.(g);
    requestAnimationFrame(frame); // last, so an error stops the game instead of repeating
  }
  requestAnimationFrame(frame);
}
