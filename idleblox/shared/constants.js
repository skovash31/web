// Values the browser and the server must agree on.
export const TICK = 1 / 60;            // physics step, seconds
export const NET_HZ = 20;              // room updates per second
export const PLAYER_HALF = 0.36;       // half width of the collision box
export const PLAYER_H = 1.85;
export const STEP_H = 0.56;            // ledges this low are walked up
export const WALK = 7, SPRINT = 11, FLY = 15, FLY_FAST = 28;
export const GRAVITY = 32, JUMP_V = 11.8, BOUNCE_V = 19, TERMINAL_V = 42;
export const KILL_Y = -14;

export const BOUNDS = { min: -100, max: 99, minY: 0, maxY: 63 }; // build volume (cells)
export const MAX_BLOCKS = 8000;
export const MAX_CELLS_PER_EDIT = 400;
export const BUILD_REACH = 60;
export const MAX_PLAYERS = 16;
export const SWORD = { reach: 3.7, damage: 20, botDamage: 9, cooldown: 480 };
export const CHAT_MAX = 160;
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LEN = 6;

// Accounts, shared maps and shared items (Firebase Realtime Database).
export const CLOUD_DB = 'https://bird-quest-x-default-rtdb.firebaseio.com';

// Input button bits
export const BTN = { JUMP: 1, SPRINT: 2, FLY: 4, DOWN: 8 };

export const SKIES = ['day', 'sunset', 'night', 'candy'];
export const GRAVITIES = { normal: 1, low: 0.5, heavy: 1.35 };
export const BUILD_MODES = ['everyone', 'host', 'off'];
export const EMOTES = ['wave', 'dance', 'cheer', 'sit'];

export const AVATAR = {
  skin: ['#ffd9b8', '#f2b98a', '#d99565', '#a86a42', '#74452b', '#4b2d1e', '#8fd3ff', '#a5e887', '#c9a7ff', '#c4ccd8'],
  cloth: ['#ff5a4f', '#ff9130', '#ffc93c', '#7ed957', '#19b5a5', '#3d9bff', '#5b5bf0', '#a35bf0', '#ff7ac0', '#ffffff', '#8c95a8', '#262c45', '#7b4a2d'],
  hair: ['none', 'short', 'spiky', 'long', 'bun', 'curly'],
  hat: ['none', 'cap', 'tophat', 'crown', 'party', 'headphones', 'antenna', 'beanie'],
  face: ['smile', 'grin', 'cool', 'wink', 'wow', 'sleepy'],
  top: ['plain', 'hoodie', 'jacket', 'stripes', 'varsity', 'overalls'],
  bottom: ['plain', 'jeans', 'shorts', 'joggers'],
  back: ['none', 'backpack', 'cape', 'wings', 'jetpack'],
};
export const DEFAULT_AVATAR = {
  skin: 1, shirt: 5, pants: 11, shoes: 9, top: 'hoodie', bottom: 'jeans', hair: 'short', hairColor: 12, hat: 'none', hatColor: 0, face: 'smile', back: 'none', backColor: 2,
};
