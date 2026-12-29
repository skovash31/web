// Tiny DOM helpers. Text always goes in as text nodes, never as HTML.
import { play } from '../audio.js';

export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k in el && k !== 'list' && !k.startsWith('aria')) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export const btn = (label, cls, onclick, props) => h('button' + (cls ? '.btn.' + cls.replaceAll(' ', '.') : '.btn'), { type: 'button', onclick, ...props }, label);

document.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && !b.disabled) play(b.dataset.sound || 'click'); });
let lastHover;
document.addEventListener('pointerover', (e) => { const b = e.target.closest?.('button'); if (b && b !== lastHover && e.pointerType === 'mouse') play('hover'); lastHover = b; });

export function toast(text, seconds = 2.6) {
  const box = document.getElementById('toasts');
  if (box.lastChild?.textContent === text) box.lastChild.remove();
  while (box.children.length > 2) box.firstChild.remove();
  const t = h('div.toast', {}, text);
  box.append(t);
  setTimeout(() => t.remove(), seconds * 1000);
}

/** Opens a modal. Returns a function that closes it. */
export function dialog({ title, wide, cls = '', onclose, dismissable = true }, ...kids) {
  const before = document.activeElement;
  const box = h('div.dialog' + (wide ? '.wide' : ''), { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, title && h('h2', {}, title), kids);
  if (cls) box.classList.add(cls);
  const scrim = h('div.scrim', { onmousedown: (e) => { if (e.target === scrim && dismissable) close(true); } }, box);
  const close = (byUser = false) => { if (!scrim.isConnected) return; scrim.remove(); before?.isConnected && before.focus?.({ preventScroll: true }); onclose?.(byUser === true); };
  scrim.close = dismissable ? () => close(true) : () => {};
  scrim.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = [...box.querySelectorAll('button,input,select,a[href]')].filter((x) => !x.disabled), a = f[0], z = f.at(-1);
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  });
  document.getElementById('overlay').append(scrim);
  (box.querySelector('[autofocus]') || box.querySelector('input[type=text],button'))?.focus({ preventScroll: true });
  return close;
}
export const topDialog = () => document.getElementById('overlay').lastElementChild;
export const closeDialogs = () => { document.getElementById('overlay').replaceChildren(); };

export const confirmBox = (title, text, yes, onYes, cls = 'hot') => {
  const close = dialog({ title }, h('p', {}, text), h('div.row', {}, btn(yes, cls, () => { close(); onYes(); }), btn('Cancel', '', () => close(), { 'data-sound': 'back' })));
};
export const field = (label, input) => h('label.f', {}, h('span', {}, label), input);
export const select = (options, value, onchange) => h('select', { onchange: (e) => onchange(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* http pages on a LAN have no clipboard API */ }
  const t = h('textarea', { value: text, style: { position: 'fixed', opacity: 0 } });
  (topDialog() || document.body).append(t); t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* ignored */ }
  t.remove();
  return ok;
}
