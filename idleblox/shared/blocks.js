// Block catalogue. The array index is the id stored in saved worlds, so only append.
// pat selects a surface pattern in the renderer; kind gives gameplay behaviour.
export const PAT = { PLAIN: 0, GRASS: 1, BRICK: 2, WOOD: 3, WINDOWS: 4, TILE: 5, NEON: 6, LAVA: 7, SPEED: 8, BOUNCE: 9, CHECKER: 10, ICE: 11, FLAG: 12, GLASS: 13, SAND: 14, HEDGE: 15 };

export const PALETTE = [
  0xffffff, 0xc4ccd8, 0x8c95a8, 0x4a5268, 0x262c45, 0x7b4a2d, 0xb98050, 0xf2d3a0,
  0xff5a4f, 0xc22f3d, 0xff9130, 0xffc93c, 0xfff07a, 0x7ed957, 0x3fa34d, 0x1f6b45,
  0x19b5a5, 0x6fe3dc, 0x3d9bff, 0x2456c9, 0x5b5bf0, 0xa35bf0, 0xff7ac0, 0xffc2dd,
];

const full = [0, 0, 0, 1, 1, 1];
export const BLOCKS = [
  { name: 'Block', pat: PAT.PLAIN, tip: 'Plain building block' },
  { name: 'Brick', pat: PAT.BRICK, tip: 'Brick wall' },
  { name: 'Planks', pat: PAT.WOOD, tip: 'Wooden planks' },
  { name: 'Tile', pat: PAT.TILE, tip: 'Tiled floor' },
  { name: 'Glass', pat: PAT.GLASS, tip: 'See-through' },
  { name: 'Neon', pat: PAT.NEON, tip: 'Glows in the dark' },
  { name: 'Slab', pat: PAT.PLAIN, box: [0, 0, 0, 1, 0.5, 1], tip: 'Half height. Walk straight up it' },
  { name: 'Pillar', pat: PAT.PLAIN, box: [0.28, 0, 0.28, 0.72, 1, 0.72], tip: 'Thin column' },
  { name: 'Hedge', pat: PAT.HEDGE, tip: 'Leafy block' },
  { name: 'Ice', pat: PAT.ICE, kind: 'ice', color: 17, tip: 'Slippery' },
  { name: 'Bounce', pat: PAT.BOUNCE, kind: 'bounce', color: 22, tip: 'Launches players up' },
  { name: 'Boost', pat: PAT.SPEED, kind: 'speed', color: 16, tip: 'Speed boost for 2 seconds' },
  { name: 'Lava', pat: PAT.LAVA, kind: 'lava', color: 10, tip: 'Sends players back to their checkpoint' },
  { name: 'Start', pat: PAT.CHECKER, kind: 'start', color: 13, tip: 'Starts the run timer' },
  { name: 'Checkpoint', pat: PAT.FLAG, kind: 'checkpoint', color: 11, tip: 'Players respawn here' },
  { name: 'Finish', pat: PAT.CHECKER, kind: 'finish', color: 0, tip: 'Stops the timer and awards coins' },
  { name: 'Coin', pat: PAT.NEON, kind: 'coin', solid: false, color: 11, tip: 'Collectable. Comes back after 20 seconds' },
  { name: 'Spawn', pat: PAT.TILE, kind: 'spawn', color: 18, tip: 'Players start here' },
];
export const BLOCK_ID = Object.fromEntries(BLOCKS.map((b, i) => [b.name.toUpperCase(), i]));
export const blockBox = (id) => BLOCKS[id].box || full;

export const cellKey = (x, y, z) => (x + 128) + (z + 128) * 256 + y * 65536;
export const keyCell = (k) => [(k & 255) - 128, k >> 16, ((k >> 8) & 255) - 128];
