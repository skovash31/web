// The games people can play, and the rules each kind of game runs on. Building
// only exists in 'edit' rooms, which are opened from Create.
import { PLOTS, COLLECT, CLAIM, spotAt, cellsFor, available, priceOf, income } from './tycoon.js';

export const GAMES = [
  { id: 'tycoon', map: 'tycoon', mode: 'tycoon', name: 'Block Tycoon', genre: 'Tycoon', max: 6, blurb: 'Claim a plot, buy droppers, collect your cash and grow a tiny conveyor into a skyline. Then rebirth and do it twice as fast.', how: 'Step on a blue pad to claim a plot, then buy your first dropper.' },
  { id: 'lava', map: 'lava', mode: 'lava', name: 'The Floor Is Lava', genre: 'Survival', max: 12, blurb: 'Every round, lava floods the city. Bounce from roof to roof, grab coins if you dare, and be standing when it stops.', how: 'Get as high as you can before the lava reaches you.' },
  { id: 'obby', map: 'obby', mode: 'obby', name: 'Sky Trials', genre: 'Obby', max: 12, blurb: 'Ten stages of jumps, lava, ice and bounce pads high above the clouds. How fast can you finish?', how: 'Jump from platform to platform. Flags save your place.' },
  { id: 'swords', map: 'arena', mode: 'swords', name: 'Sword Arena', genre: 'Fighting', max: 12, blurb: 'Three-minute sword fights in a stone arena. The most knockouts wins the round.', how: 'Swing your sword. The most knockouts wins.' },
  { id: 'hill', map: 'frost', mode: 'hill', name: 'King of the Mountain', genre: 'Fighting', max: 12, blurb: 'Race up the frozen mountain, knock everyone off the top and hold it for as long as you can.', how: 'Hold the summit to score. Swing to knock others off.' },
];
export const gameById = (id) => GAMES.find((g) => g.id === id);
export const STAT = { tycoon: 'Cash', lava: 'Wins', obby: 'Stage', swords: 'KOs', hill: 'Seconds', adventure: '', edit: '' };
export const FIGHT = { swords: true, hill: true };
export const RESPAWN = { swords: 3000, hill: 2500, lava: 1500 };
const ROUND = 180_000, FIGHTERS = 4, SUMMIT = { x: 0, y: 17.5, z: -34, r: 3.4 };
export const atSummit = (s) => Math.abs(s.x - SUMMIT.x) < SUMMIT.r && Math.abs(s.z - SUMMIT.z) < SUMMIT.r && s.y > SUMMIT.y;

const LAVA = { wait: 14000, rise: 42000, hold: 7000, from: -1.5, levels: [8, 13, 18] };
/** Height of the lava at a moment in time; both sides compute it from the round alone. */
export const lavaY = (ph, now) => (ph?.name === 'play' && ph.level ? LAVA.from + (ph.level - LAVA.from) * Math.max(0, Math.min(1, (now - ph.start - 3000) / LAVA.rise)) : -99);

const humans = (room) => [...room.players.values()].filter((p) => !p.bot);
const BOT_NAMES = ['Bot Maple', 'Bot Pixel', 'Bot Comet', 'Bot Waffle'];
const fight = (hill) => ({
  start(room, now) { room.setPhase({ name: 'play', start: now, until: now + ROUND }); },
  spawn(room, p) { const s = room.map.arena || room.map.spawns; return s[Math.floor(Math.random() * s.length) % s.length] || s[p.id % s.length]; },
  tick(room, now) {
    const bots = [...room.players.values()].filter((p) => p.bot), want = Math.max(0, FIGHTERS - room.humans);
    if (bots.length < want) room.addPlayer({ bot: true, name: BOT_NAMES.find((n) => !bots.some((b) => b.name === n)) }, now);
    else if (bots.length > want) room.removePlayer(bots[0].id, now);
    const ph = room.phase;
    if (hill && ph.name === 'play' && now - (room.scoredAt || 0) >= 1000) {
      room.scoredAt = now;
      for (const p of room.players.values()) if (!p.dead && atSummit(p.s)) { p.score++; room.score(p); }
    }
    if (now < ph.until) return;
    if (ph.name === 'play') {
      const top = [...room.players.values()].sort((a, b) => b.score - a.score)[0];
      if (top.score) { room.addCoins(top, 25); room.system(`${top.name} won the round`); }
      return room.setPhase({ name: 'wait', start: now, until: now + 8000, winner: top.score ? top.name : '' });
    }
    for (const p of room.players.values()) { p.score = 0; p.dead = 0; room.respawn(p); room.score(p); }
    room.setPhase({ name: 'play', start: now, until: now + ROUND });
  },
});

export const RULES = {
  edit: {}, adventure: {},
  obby: {},
  swords: fight(false), hill: { ...fight(true), noFlags: true },
  lava: {
    noFlags: true,
    start(room, now) { room.setPhase({ name: 'wait', start: now, until: now + LAVA.wait }); },
    spawn: (room, p) => { const s = p.in ? room.map.spawns : room.map.lobby; return s[p.id % s.length]; },
    died(room, p) { p.in = false; },
    tick(room, now) {
      const ph = room.phase, all = [...room.players.values()];
      if (ph.name === 'play') {
        const y = lavaY(ph, now), left = all.filter((p) => p.in);
        for (const p of left) if (!p.dead && p.s.y < y) room.kill(p, now);
        const alive = left.filter((p) => p.in && !p.dead);
        if (alive.length && now < ph.until) return;
        for (const p of alive) { p.score++; room.addCoins(p, 20); }
        room.setPhase({ name: 'wait', start: now, until: now + LAVA.wait, winner: alive.map((p) => p.name).slice(0, 6).join(', '), ended: true });
        for (const p of all) p.in = false;
        for (const p of alive) room.respawn(p);
      } else if (now >= ph.until) {
        room.round = (room.round || 0) + 1;
        for (const p of all) { p.in = true; p.dead = 0; room.respawn(p); }
        room.setPhase({ name: 'play', start: now, until: now + 3000 + LAVA.rise + LAVA.hold, level: LAVA.levels[(room.round - 1) % LAVA.levels.length] });
      }
    },
  },
  tycoon: {
    noFlags: true,
    join(room, p) { p.ty ??= { cash: 0, bank: 0, owned: [], rebirths: 0 }; p.ty.plot = -1; },
    leave(room, p) { clearPlot(room, p); },
    spawn(room, p) { if (p.ty?.plot >= 0) { const [x, z] = spotAt(p.ty.plot, 0, -3); return [x, 0.05, z, PLOTS[p.ty.plot].dir > 0 ? 0 : Math.PI]; } return room.map.spawns[p.id % room.map.spawns.length]; },
    tick(room, now, dt) {
      const report = now - (room.reportAt || 0) >= 500;
      if (report) room.reportAt = now;
      for (const p of room.players.values()) {
        const ty = p.ty, on = (n, [u, v], r = 0.95) => { const [x, z] = spotAt(n, u, v); return Math.abs(p.s.x - x) < r && Math.abs(p.s.z - z) < r && p.s.y < 0.6; };
        if (ty.plot < 0) {
          const n = PLOTS.findIndex((_, i) => ![...room.players.values()].some((q) => q.ty?.plot === i) && on(i, CLAIM));
          if (n >= 0) claimPlot(room, p, n);
          continue;
        }
        ty.bank += income(ty) * dt;
        if (ty.bank >= 1 && on(ty.plot, COLLECT, 1.45)) { const got = Math.floor(ty.bank); ty.cash += got; ty.bank -= got; room.sendTo(p.id, 'got', { cash: got }); room.wallet(p); }
        for (const it of available(ty.owned)) {
          const price = priceOf(it, ty.rebirths);
          if (ty.cash < price || !on(ty.plot, it.pad)) continue;
          ty.cash -= price;
          if (it.id === 'rebirth') {
            ty.rebirths++; ty.cash = 0; ty.bank = 0;
            const n = ty.plot;
            clearPlot(room, p); ty.owned = []; claimPlot(room, p, n);
            room.respawn(p);
            room.system(`${p.name} was reborn and now earns ${2 ** ty.rebirths}x`);
          } else { ty.owned.push(it.id); room.setCells(cellsFor(ty.plot, it.id)); room.plots(); }
          room.sendTo(p.id, 'bought', { id: it.id }); room.wallet(p);
          break;
        }
        if (report) { room.wallet(p); if (p.shown !== Math.floor(ty.cash)) { p.shown = Math.floor(ty.cash); room.score(p); } }
      }
    },
  },
};
function claimPlot(room, p, n) {
  p.ty.plot = n;
  room.setCells(['base', ...p.ty.owned].flatMap((id) => cellsFor(n, id)));
  room.plots(); room.wallet(p);
}
function clearPlot(room, p) {
  const ty = p.ty;
  if (!ty || ty.plot < 0) return;
  const cells = ['base', ...ty.owned].flatMap((id) => cellsFor(ty.plot, id));
  for (let i = 3; i < cells.length; i += 5) cells[i] = -1;
  ty.plot = -1;
  room.setCells(cells); room.plots();
}

/** Simple opponents: go for the goal or the nearest player, hop over obstacles, swing when close. */
export function botInput(room, p, now) {
  const b = (p.brain ??= { at: 0, x: 0, z: 0, wob: 0, stuck: 0 });
  if (now >= b.at) {
    b.at = now + 250 + Math.random() * 200;
    let best = null, bd = 1e9;
    for (const q of room.players.values()) if (q !== p && !q.dead) { const d = Math.hypot(q.s.x - p.s.x, q.s.z - p.s.z) + Math.abs(q.s.y - p.s.y) * 2; if (d < bd) { bd = d; best = q; } }
    b.foe = best; b.d = bd;
    const goal = room.mode === 'hill' && !atSummit(p.s) && bd > 4 ? SUMMIT : best?.s;
    // The stairs are the way up, so line up with them first.
    [b.x, b.z] = !goal ? [0, 0] : goal === SUMMIT && p.s.z > -6 && Math.abs(p.s.x) > 1.4 ? [0, -3] : [goal.x, goal.z];
    b.wob = (Math.random() - 0.5) * 0.7;
    b.stuck = Math.hypot(p.s.x - (b.lx ?? 1e9), p.s.z - (b.lz ?? 1e9)) < 0.5 ? b.stuck + 1 : 0;
    b.lx = p.s.x; b.lz = p.s.z;
    if (b.stuck > 5) { b.turn = (Math.random() - 0.5) * 3; b.until = now + 900; b.stuck = 0; }
  }
  const dx = b.x - p.s.x, dz = b.z - p.s.z, d = Math.hypot(dx, dz), yaw = Math.atan2(-dx, -dz) + b.wob * (d > 5 ? 0.4 : 1) + (now < (b.until || 0) ? b.turn : 0);
  if (room.phase?.name !== 'play') return { mx: 0, mz: 0, yaw, b: 0 };
  if (b.foe && !b.foe.dead && b.d < 3.4 && now >= (b.swing || 0)) { b.swing = now + 800 + Math.random() * 700; room.swing(p, Math.atan2(p.s.x - b.foe.s.x, p.s.z - b.foe.s.z), now); }
  return { mx: 0, mz: d > 1.6 ? 0.92 : 0, yaw, b: b.stuck > 0 && d > 1.6 || Math.random() < 0.004 ? 1 : 0 };
}
