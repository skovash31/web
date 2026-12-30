// The game that the Play button starts: a jungle clearing to run, jump and climb in.
import { createGorilla } from '../engine/gorilla.js';

export default {
  name: 'Monkey Tag',
  xr: 'vr',
  background: '#8fd0f0',
  models: { monkey: 'games/models/Monkey.glb' },
  view: [0, 0.6, 0],
  walk: false,       // you move by pushing with your hands instead
  turn: true,        // right stick still turns
  showHands: false,  // the monkey's own hands show instead

  init(g) {
    const solids = [];
    const solid = (mesh, x, y, z) => {
      mesh.position.set(x, y, z);
      g.scene.add(mesh);
      solids.push(mesh);
      return mesh;
    };

    solid(g.box(40, 10, 40, '#4f8f45'), 0, -5, 0); // ground, top at y = 0
    for (const side of [-1, 1]) {
      solid(g.box(40, 7, 1, '#7d8078'), 0, 3.5, side * 20);
      solid(g.box(1, 7, 40, '#8a8d84'), side * 20, 3.5, 0);
    }

    // Trees. Trunks and branches are solid, leaves are not.
    for (const [x, z] of [[-4, -6], [3, -8], [7, -3], [-8, -1], [-5, 6], [5, 7], [0, -14]]) {
      solid(g.box(0.7, 6, 0.7, '#7a5230'), x, 3, z);
      // Branches only on two sides, so the other two are clear to climb.
      solid(g.box(1.6, 0.35, 0.5, '#6b4728'), x + 1.1, 2.6, z);
      solid(g.box(1.6, 0.35, 0.5, '#6b4728'), x - 1.1, 4.2, z);
      const leaves = g.ball(1.6, '#2f7a3a');
      leaves.position.set(x, 7, z);
      g.scene.add(leaves);
    }

    // Rocks and stumps to jump between
    for (const [x, z, r] of [[-1.5, -4, 0.7], [10, 4, 1.6], [-11, 8, 2], [12, -11, 2.2], [-13, -12, 1.8]]) {
      solid(g.ball(r, '#85888c'), x, r * 0.3, z);
    }
    for (const [x, z, h] of [[2, -3, 0.5], [3.6, -4.4, 0.9], [-2, 3, 0.6], [0, 5, 1.1], [2, 7, 1.6]]) {
      solid(g.box(0.9, h, 0.9, '#94683f'), x, h / 2, z);
    }

    g.state.gorilla = createGorilla(g, { solids, model: g.model('monkey') });
  },

  update(g, dt) { g.state.gorilla.update(dt); },
};
