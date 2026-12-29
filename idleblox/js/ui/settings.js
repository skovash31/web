// Settings controls, shared by the main menu and the pause menu.
import { h, field, select } from './dom.js';
import { settings, saveSettings } from '../storage.js';
import { applyVolume } from '../audio.js';

export function settingsForm(app) {
  const slide = (key, label, min, max, stepBy, fmt, after) => {
    const out = h('span', { style: { float: 'right', margin: 0 } }, fmt(settings[key]));
    return h('label.f', {}, h('span', {}, label, out), h('input', { type: 'range', min, max, step: stepBy, value: settings[key], oninput: (e) => { settings[key] = +e.target.value; out.textContent = fmt(settings[key]); saveSettings(); after?.(); } }));
  };
  const check = (key, label) => h('label.check', {}, h('input', { type: 'checkbox', checked: settings[key], onchange: (e) => { settings[key] = e.target.checked; saveSettings(); } }), label);
  const pct = (v) => Math.round(v * 100) + '%';
  return h('div.two', {},
    slide('master', 'Overall volume', 0, 1, 0.01, pct, applyVolume), slide('music', 'Music', 0, 1, 0.01, pct, applyVolume),
    slide('sfx', 'Sound effects', 0, 1, 0.01, pct, applyVolume), slide('sens', 'Look sensitivity', 0.2, 3, 0.05, (v) => v.toFixed(2) + 'x'),
    slide('fov', 'Field of view', 55, 100, 1, (v) => v + '°'),
    field('Graphics', select([['auto', 'Auto (adjusts to your computer)'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low (no shadows)']], settings.quality, (v) => { settings.quality = v; if (v === 'auto') app.engine.level = 2; saveSettings(); app.engine.applyQuality(); })),
    h('div', {}, check('invert', 'Invert vertical look'), check('names', 'Show player names')), h('div', {}, check('fps', 'Show frame rate')));
}
const EDIT_KEYS = [['Right mouse', 'Look around'], ['W A S D', 'Fly'], ['E and Q', 'Up and down'], ['Shift', 'Fly faster'], ['Wheel', 'Forward and back'], ['1 to 6', 'Tools'], ['Delete', 'Delete selection'], ['Ctrl D', 'Duplicate'], ['Ctrl Z, Y', 'Undo, redo'], ['Ctrl S', 'Save'], ['Middle click', 'Copy block type'], ['Esc', 'Clear selection, menu']];
const PLAY_KEYS = [['W A S D', 'Move'], ['Space', 'Jump'], ['Shift', 'Sprint'], ['Mouse', 'Look'], ['Wheel', 'Zoom'], ['Click or 1', 'Swing your sword'], ['E', 'Open doors'], ['/', 'Chat'], ['Tab', 'Leaderboard'], ['G', 'Emotes'], ['R', 'Reset character'], ['Esc', 'Menu']];
export const controlsHelp = (mode) => h('div.keys', {}, (mode === 'edit' ? EDIT_KEYS : PLAY_KEYS).map(([k, t]) => h('div', {}, h('kbd', {}, k), ' ', t)));
