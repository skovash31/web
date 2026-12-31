import test from 'node:test';
import assert from 'node:assert/strict';
import { ComputerOS, PAGES, randomCode } from '../game/ComputerOS.js';
import { packPose, unpackPose, cleanCode, POSE_LENGTH } from '../engine/Net.js';

const make = () => {
  const calls = [], net = { state: 'offline', message: '', join: c => calls.push('join ' + c), joinPublic: () => calls.push('public'), leave: () => calls.push('leave') };
  const voice = { micOn: false, hear: true, error: '', muted: new Set(), setMic: v => voice.micOn = v, setHear: v => voice.hear = v, toggleMute: u => voice.muted.add(u) };
  Object.assign(net, { players: new Map(Array.from({ length: 9 }, (_, i) => ['u' + i, { uid: 'u' + i, name: 'TWELVELETTER' }])), mode: 'casual' });
  net.joinPublic = m => calls.push(m ? 'public ' + m : 'public');
  const settings = { mode: 'casual', name: 'A', color: [1, 2, 3], turn: 'SNAP', turnAmount: 4 }; let saves = 0;
  const os = new ComputerOS({ net, voice, settings, save: () => saves++ });
  return { net, voice, os, calls, settings, type: s => [...s].forEach(k => os.press(k)), saves: () => saves };
};
test('codes: type, delete, enter, options', () => {
  const c = make(); c.type('ABCD'); c.os.press('DEL'); c.os.press('ENTER'); c.os.press('OPT1'); c.os.press('OPT3');
  assert.deepEqual(c.calls, ['join ABC', 'public', 'leave']);
  c.os.press('OPT2'); assert.match(c.calls.at(-1), /^join [A-Z]{5}$/);
});
test('colour: digits fill red, green, blue in turn, letters pick a channel', () => {
  const c = make(); c.os.press('COLOR'); c.type('907'); assert.deepEqual(c.settings.color, [9, 0, 7]);
  c.type('G5'); assert.deepEqual(c.settings.color, [9, 5, 7]); assert.equal(c.saves(), 4);
});
test('name and turn settings', () => {
  const c = make(); c.os.press('NAME'); c.type('KONG'); c.os.press('ENTER'); assert.equal(c.settings.name, 'KONG');
  c.os.press('TURN'); c.os.press('OPT2'); c.type('9'); assert.deepEqual([c.settings.turn, c.settings.turnAmount], ['SMOOTH', 9]);
});
test('every page fits the 9-line screen', () => { const c = make(); for (const p of PAGES) { c.os.press(p); assert.ok(c.os.screen().length <= 8); assert.ok(c.os.screen().every(l => l.text.length <= 36), p); } });
test('pose survives packing', () => {
  const p = Array.from({ length: POSE_LENGTH }, (_, i) => i < 9 ? i * 7.013 - 30 : i < 21 ? Math.sin(i) : i / 30), v = new DataView(new ArrayBuffer(60));
  packPose(v, 5, p); unpackPose(v, 5).forEach((x, i) => assert.ok(Math.abs(x - p[i]) < (i < 9 ? .0013 : i < 21 ? .0001 : .003), `value ${i}`));
});
test('codes are cleaned', () => { assert.equal(cleanCode(' ab-c!12 '), 'ABC12'); assert.equal(randomCode().length, 5); });
test('mode: public players switch lobby, private rooms are left alone', () => {
  const c = make(); c.os.press('MODE'); Object.assign(c.net, { state: 'online', isPublic: true }); c.os.press('OPT2');
  assert.deepEqual([c.calls.at(-1), c.settings.mode], ['public tag', 'tag']);
  c.net.isPublic = false; c.os.press('OPT1'); assert.equal(c.calls.length, 1); assert.equal(c.settings.mode, 'casual');
});
test('voice: mic, hearing and muting one player', () => {
  const c = make(); c.os.press('VOICE'); c.os.press('OPT1'); c.os.press('OPT2'); c.type('3');
  assert.deepEqual([c.voice.micOn, c.voice.hear, [...c.voice.muted]], [true, false, ['u2']]);
});
test('blood can be switched off', () => { const c = make(); c.settings.gore = true; c.os.press('MODE'); c.type('G'); assert.equal(c.settings.gore, false); c.os.press('OPT3'); assert.equal(c.settings.mode, 'monster'); });
