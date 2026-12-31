import test from 'node:test';
import assert from 'node:assert/strict';
import { TagRules, reach } from '../game/TagRules.js';
const mk = () => new TagRules(() => 0);
test('needs two players, then one is it', () => { const r = mk(); r.update(['a'], 0); assert.equal(r.state.rule, 'wait'); r.update(['a', 'b'], 0); assert.deepEqual(r.state, { rule: 'tag', it: ['a'] }); });
test('tag passes on, with no instant tag back', () => {
  const r = mk(); r.update(['a', 'b', 'c'], 0); assert.ok(!r.tag('b', 'c', 5000), 'only who is it can tag'); assert.ok(r.tag('a', 'b', 5000)); assert.deepEqual(r.state.it, ['b']);
  assert.ok(!r.tag('b', 'a', 5500)); assert.ok(r.tag('b', 'a', 7100));
});
test('infection spreads, ends and restarts with someone else', () => {
  const r = mk(), all = ['a', 'b', 'c', 'd']; r.update(all, 0); assert.equal(r.state.rule, 'infection');
  assert.ok(r.tag('a', 'b', 3000)); assert.ok(r.tag('b', 'c', 5000)); assert.ok(r.tag('a', 'd', 6000)); r.update(all, 6000); assert.equal(r.state.rule, 'over');
  assert.ok(!r.update(all, 9000)); r.update(all, 11001); assert.deepEqual(r.state, { rule: 'infection', it: ['b'] });
});
test('someone else becomes it when they leave; shrinking to three leaves one it', () => {
  const r = mk(); r.update(['a', 'b', 'c'], 0); r.update(['b', 'c'], 10); assert.deepEqual(r.state.it, ['b']);
  const s = mk(); s.adopt({ rule: 'infection', it: ['a', 'b'] }); s.update(['a', 'b', 'c'], 0); assert.deepEqual(s.state, { rule: 'tag', it: ['a'] });
});
test('a new host keeps the game going', () => { const r = mk(); r.adopt({ rule: 'infection', it: ['c'] }); assert.equal(r.update(['a', 'b', 'c', 'd'], 0), false); assert.deepEqual(r.state.it, ['c']); });
test('reach covers head and body', () => { const h = { x: 0, y: 1, z: 0 }; assert.ok(reach({ x: .2, y: .7, z: 0 }, h) < .21); assert.ok(reach({ x: 0, y: 0, z: 0 }, h) > .5); });

import { HuntRules, ROUND, HEAD_START, BREAK } from '../game/HuntRules.js';
const hunt = (uids = ['a', 'b', 'c']) => { const r = new HuntRules(() => 0); r.update(uids, 1000); return r; };
test('hunt: one monster, a head start, then grab and rip', () => {
  const r = hunt(); assert.deepEqual([r.state.rule, r.state.it], ['hunt', ['a']]);
  assert.ok(!r.grab('a', 'b', 2000), 'head start'); const t = 1000 + HEAD_START; assert.ok(!r.grab('b', 'c', t), 'only the monster grabs');
  assert.ok(!r.rip('a', 'b', t), 'no rip without a grab'); assert.ok(r.grab('a', 'b', t)); assert.ok(!r.rip('a', 'c', t + 900), 'only the one held'); assert.ok(r.rip('a', 'b', t + 900));
  assert.deepEqual([r.state.dead, r.state.ripped, r.state.rips, r.state.held], [['b'], 'b', 1, '']); assert.ok(!r.grab('a', 'b', t + 5000), 'ghosts are safe');
  r.grab('a', 'c', t + 5000); r.rip('a', 'c', t + 6000); r.update(['a', 'b', 'c'], t + 6000); assert.deepEqual([r.state.rule, r.state.won], ['over', 'monster']);
  r.update(['a', 'b', 'c'], t + 6000 + BREAK); assert.deepEqual([r.state.rule, r.state.it, r.state.dead], ['hunt', ['b'], []]);
});
test('hunt: letting go, holding too long, time running out', () => {
  const r = hunt(), t = 1000 + HEAD_START; r.grab('a', 'b', t); assert.ok(r.release('a', t + 100)); assert.ok(!r.grab('a', 'b', t + 200)); assert.ok(r.grab('a', 'b', t + 2000));
  r.update(['a', 'b', 'c'], t + 9500); assert.equal(r.state.held, ''); r.update(['a', 'b', 'c'], t + ROUND + 1); assert.deepEqual([r.state.rule, r.state.won], ['over', 'monkeys']);
});
test('hunt: latecomers watch, a leaving monster ends it, a new host carries on', () => {
  const r = hunt(); r.update(['a', 'b', 'c', 'd'], 2000); assert.deepEqual(r.state.dead, ['d']); r.update(['b', 'c', 'd'], 3000); assert.equal(r.state.won, 'monkeys');
  const n = new HuntRules(); n.adopt({ rule: 'hunt', it: ['a'], dead: ['b'], left: 40000 }); n.update(['a', 'b', 'c'], 0); assert.deepEqual([n.state.rule, n.state.dead, n.left(1000)], ['hunt', ['b'], 39000]);
});
