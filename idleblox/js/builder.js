// Building tools. Only sends requests: the room decides, then everyone (this
// player included) sees the resulting edit.
import * as THREE from 'three';
import { BLOCKS, PALETTE, cellKey } from '../shared/blocks.js';
import { BUILD_REACH, MAX_CELLS_PER_EDIT } from '../shared/constants.js';
import { World } from '../shared/world.js';
import { makeCursor } from './render/worldview.js';

export const TOOLS = [
  { id: 'select', name: 'Select', hint: 'Click a block to select it' },
  { id: 'move', name: 'Move', hint: 'Drag a block to a new place' },
  { id: 'place', name: 'Place', hint: 'Click to place a block' },
  { id: 'paint', name: 'Paint', hint: 'Click a block to recolour it' },
  { id: 'remove', name: 'Delete', hint: 'Click a block to delete it' },
  { id: 'fill', name: 'Fill', hint: 'Click two corners to fill the space between them' },
];

export class Builder {
  constructor(game, scene, input) {
    Object.assign(this, { game, input, on: false, tool: 'place', type: 0, color: 8, corner: null, undoStack: [], redoStack: [], last: 0, sel: [], selType: null, grab: null });
    this.outline = makeCursor(scene, 0.12);
    this.onSelect = () => {};
    this.cursor = makeCursor(scene);
    this.ray = new THREE.Raycaster();
    this.v = new THREE.Vector2();
    this.onChange = () => {};
    this.onMessage = () => {};
  }
  set(patch) { Object.assign(this, patch); this.corner = null; this.onChange(); }
  toggle(on = !this.on) { this.on = on; this.corner = null; if (!on) { this.cursor.hide(); this.outline.hide(); this.sel = []; } this.onChange(); }
  setType(t) { this.set({ type: t, color: BLOCKS[t].color ?? this.color, tool: this.tool === 'fill' ? 'fill' : 'place' }); }
  reset() { this.undoStack = []; this.redoStack = []; this.sel = []; this.selType = null; this.grab = null; this.corner = null; this.toggle(false); }

  target(camera) {
    const p = this.input.pointer, lock = this.input.locked;
    this.ray.setFromCamera(this.v.set(lock ? 0 : p.x, lock ? 0 : p.y), camera);
    const { origin: o, direction: d } = this.ray.ray, hit = this.game.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 60, { coins: true });
    if (!hit) return null;
    const f = hit.p.map((v, i) => Math.floor(v + hit.n[i] * 0.01)), b = hit.box, res = { hit: b.t === undefined ? null : [b.x, b.y, b.z], block: b };
    if (res.hit) {      // half blocks: the free cell is next to the one that was hit
      res.place = b.x === f[0] && b.y === f[1] && b.z === f[2] ? f.map((v, i) => v + hit.n[i]) : f;
    } else res.place = f;
    // Surfaces that end part-way through a cell: build in the next free one.
    if (this.game.world.cellBlocked(...res.place)) res.place = res.place.map((v, i) => v + hit.n[i]);
    const s = this.game.state, [x, y, z] = res.place;
    res.far = Math.hypot(x + 0.5 - s.x, y - 0.5 - s.y, z + 0.5 - s.z) > BUILD_REACH - 1;
    res.ok = !res.far && World.inBounds(x, y, z) && !this.game.world.getBlock(x, y, z) && !this.game.world.cellBlocked(x, y, z);
    return res;
  }

  // ---- selection ----
  select(cells, type = null) { this.sel = cells; this.selType = type; this.corner = null; this.onSelect(); this.onChange(); }
  #limit() { if (this.sel.length <= MAX_CELLS_PER_EDIT) return true; this.onMessage(`Only ${MAX_CELLS_PER_EDIT} blocks can change at once.`); return false; }
  changeSel(patch) { if (this.#limit()) this.send(this.sel.map((p) => { const b = this.game.world.getBlock(...p); return b && [...p, patch.t ?? b.t, patch.c ?? (patch.t !== undefined ? BLOCKS[patch.t].color ?? b.c : b.c)]; }).filter(Boolean)); this.selType = null; }
  deleteSel() { if (this.sel.length && this.#limit()) { this.send(this.sel.map((p) => [...p, -1, 0])); this.select([]); } }
  /** Moves or copies the selection by whole blocks. */
  moveSel(d, copy = false) {
    if (!this.sel.length || this.sel.length * (copy ? 1 : 2) > MAX_CELLS_PER_EDIT) return this.#limit() && this.onMessage('That is too many blocks to move at once.');
    const w = this.game.world, own = new Set(copy ? [] : this.sel.map((p) => cellKey(...p))), next = this.sel.map((p) => p.map((v, i) => v + d[i]));
    if (next.some((p) => !World.inBounds(...p) || w.cellBlocked(...p) || (w.getBlock(...p) && !own.has(cellKey(...p))))) return this.onMessage('Something is in the way there.');
    const put = next.map((p, i) => { const b = w.getBlock(...this.sel[i]); return [...p, b.t, b.c]; });
    this.send([...(copy ? [] : this.sel.map((p) => [...p, -1, 0])), ...put]);
    this.select(next);
  }
  duplicate() {
    if (!this.sel.length) return;
    const ys = this.sel.map((p) => p[1]);
    this.moveSel([0, Math.max(...ys) - Math.min(...ys) + 1, 0], true);
  }

  update(camera) {
    if (!this.on) return;
    if (this.sel.length) { const lo = [0, 1, 2].map((i) => Math.min(...this.sel.map((p) => p[i]))), hi = [0, 1, 2].map((i) => Math.max(...this.sel.map((p) => p[i]))); this.outline.show(lo, hi, 0x35b5ff); } else this.outline.hide();
    const t = (this.current = this.target(camera));
    if (!t || t.far) return this.cursor.hide();
    const color = PALETTE[this.color];
    if (this.tool === 'select' || (this.tool === 'move' && !this.grab)) t.hit ? this.cursor.show(t.hit, t.hit, 0x35b5ff) : this.cursor.hide();
    else if (this.tool === 'move') t.ok ? this.cursor.show(t.place, t.place, 0x35b5ff) : this.cursor.hide();
    else if (this.tool === 'remove') t.hit ? this.cursor.show(t.hit, t.hit, 0xff5a4f) : this.cursor.hide();
    else if (this.tool === 'paint') t.hit ? this.cursor.show(t.hit, t.hit, color) : this.cursor.hide();
    else if (this.tool === 'fill' && this.corner) this.cursor.show(this.corner, t.place, this.count(this.corner, t.place) > MAX_CELLS_PER_EDIT ? 0xff5a4f : color);
    else t.ok ? this.cursor.show(t.place, t.place, color, this.tool === 'place' ? this.type : undefined) : this.cursor.hide();
    // Holding the button keeps placing or removing.
    if (this.input.held >= 0 && ['place', 'paint', 'remove'].includes(this.tool) && performance.now() - this.last > 190) this.act(this.input.held);
  }
  count(a, b) { return a.reduce((n, v, i) => n * (Math.abs(v - b[i]) + 1), 1); }

  act(button, kind = 'down') {
    const t = this.current;
    if (!this.on) return;
    if (kind === 'up') { if (this.grab && t?.ok) this.moveSel(t.place.map((v, i) => v - this.grab[i])); this.grab = null; return; }
    if (!t) { if (this.tool === 'select') this.select([]); return; }
    if (this.tool === 'select' && button === 0) return this.select(t.hit ? [t.hit] : []);
    if (this.tool === 'move' && button === 0) {
      // On a touch screen the first tap picks a block and the second puts it down.
      if (kind === 'tap' && this.sel.length === 1 && !t.hit && t.ok) return this.moveSel(t.place.map((v, i) => v - this.sel[0][i]));
      this.select(t.hit ? [t.hit] : []); this.grab = kind === 'tap' ? null : t.hit; return;
    }
    this.last = performance.now();
    if (button === 1) { if (t.hit) this.set({ type: t.block.t, color: t.block.c, tool: 'place' }); return; }
    if (t.far) return this.onMessage('That is too far away.');
    const tool = button === 2 ? 'remove' : this.tool;
    if (button === 2 && this.corner) { this.corner = null; return; }
    if (tool === 'remove') { if (t.hit) this.send([[...t.hit, -1, 0]]); }
    else if (tool === 'paint') { if (t.hit && t.block.c !== this.color) this.send([[...t.hit, t.block.t, this.color]]); }
    else if (tool === 'place') { if (t.ok) this.send([[...t.place, this.type, this.color]]); }
    else if (!this.corner) this.corner = t.place;
    else {
      const a = this.corner, b = t.place;
      if (this.count(a, b) > MAX_CELLS_PER_EDIT) return this.onMessage(`That is ${this.count(a, b)} blocks. The most you can fill at once is ${MAX_CELLS_PER_EDIT}.`);
      const cells = [], r = (i) => [Math.min(a[i], b[i]), Math.max(a[i], b[i])], [x0, x1] = r(0), [y0, y1] = r(1), [z0, z1] = r(2);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++)
        if (World.inBounds(x, y, z) && !this.game.world.getBlock(x, y, z) && !this.game.world.cellBlocked(x, y, z)) cells.push([x, y, z, this.type, this.color]);
      this.corner = null;
      if (cells.length) this.send(cells);
    }
  }
  send(cells) { if (cells.length) { this.#push(this.undoStack, cells); this.redoStack = []; this.game.net.emit('edit', cells); this.onChange(); } }
  #push(stack, cells) {
    stack.push(cells.map(([x, y, z]) => { const b = this.game.world.blocks.get(cellKey(x, y, z)); return b ? [x, y, z, b.t, b.c] : [x, y, z, -1, 0]; }));
    if (stack.length > 60) stack.shift();
  }
  #step(from, to, none) {
    const cells = from.pop();
    if (!cells) return this.onMessage(none);
    this.select([]);
    this.#push(to, cells);
    this.game.net.emit('edit', [...cells].sort((a, b) => a[3] - b[3]));
    this.onChange();
  }
  undo() { this.#step(this.undoStack, this.redoStack, 'Nothing to undo.'); }
  redo() { this.#step(this.redoStack, this.undoStack, 'Nothing to redo.'); }
}
