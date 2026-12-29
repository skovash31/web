// Signing in, the account window, and the staff list of reported uploads.
import { h, btn, dialog, confirmBox, field, toast } from './dom.js';
import { account, signIn, signUp, signInGoogle, signOut, resetPassword, reports, clearReports } from '../cloud.js';
import { catalog } from '../items.js';

/** Runs then() straight away when signed in, otherwise after signing in. */
export function needAccount(why, then) { if (account.uid) then(); else signInDialog({ why, then }); }

export function signInDialog({ up = false, why = 'One account for the whole site, including Bird Quest X.', then } = {}) {
  const input = (type, autocomplete, o) => h('input', { type, autocomplete, required: true, ...o });
  const name = input('text', 'nickname', { maxLength: 16 }), email = input('email', 'email'), pass = input('password', up ? 'new-password' : 'current-password', up ? { minLength: 6 } : {}), again = input('password', 'new-password');
  const err = h('p.err', { role: 'alert' }), go = h('button.btn.go', { type: 'submit' }, up ? 'Create account' : 'Sign in');
  const run = async (job) => {
    go.disabled = true; err.textContent = '';
    try { const said = await job(); if (typeof said === 'string') toast(said, 5); else { close(); toast(`Signed in as ${account.name || 'you'}`); then?.(); } } catch (e) { err.textContent = e.message; } finally { go.disabled = false; }
  };
  const close = dialog({ title: up ? 'Create an account' : 'Sign in' }, h('p.dim', {}, why),
    h('div.tabs', { role: 'tablist' }, [['Sign in', false], ['Create account', true]].map(([t, v]) => h('button.tab', { type: 'button', role: 'tab', 'aria-selected': String(v === up), onclick: () => { close(); signInDialog({ up: v, why, then }); } }, t))),
    h('form.stack', { onsubmit: (e) => {
      e.preventDefault();
      const nick = name.value.replace(/\s+/g, ' ').trim();
      if (up && !nick) { err.textContent = 'Pick a name.'; return; }
      if (up && pass.value !== again.value) { err.textContent = 'The passwords do not match.'; return; }
      run(() => (up ? signUp(nick, email.value.trim(), pass.value) : signIn(email.value.trim(), pass.value)));
    } }, up && field('Name (other players see this)', name), field('Email', email), field('Password', pass), up && field('Password again', again), err, go,
      btn('Continue with Google', '', () => run(signInGoogle)),
      !up && btn('Forgot your password?', 'small', () => { if (!email.value.trim() || !email.checkValidity()) { err.textContent = 'Type your email above first.'; email.focus(); return; } run(async () => { await resetPassword(email.value.trim()); return 'If that email has an account, a reset link is on its way.'; }); }),
      btn('Not now', '', () => close(), { 'data-sound': 'back' })));
}

export function accountDialog(menu) {
  if (!account.uid) return signInDialog();
  const mine = [...catalog.data.maps, ...catalog.data.items].filter((e) => e.uid === account.uid).length;
  const close = dialog({ title: 'Account' }, h('div', {}, h('h3', {}, account.name), h('p.dim', {}, account.email)),
    h('p', {}, `Your avatar is saved to your account. ${mine ? `You have ${mine} shared upload${mine > 1 ? 's' : ''}.` : 'Maps and clothes you share show your name.'}`),
    h('p.dim', {}, 'You can change your name in Bird Quest X.'),
    h('div.stack', {}, account.staff && btn('Reported uploads', '', () => { close(); reportsDialog(menu); }),
      btn('Sign out of the whole site', '', async () => { try { await signOut(); close(); toast('Signed out'); } catch (e) { toast(e.message); } }), btn('Done', 'go', () => close(), { 'data-sound': 'back' })));
}

async function reportsDialog(menu) {
  const list = h('div.list', {}, h('p.dim', {}, 'Loading…'));
  const close = dialog({ title: 'Reported uploads', wide: true }, list, btn('Close', '', () => close(), { 'data-sound': 'back' }));
  try {
    const [all] = await Promise.all([reports(), catalog.load()]);
    const rows = ['maps', 'items'].flatMap((kind) => catalog.data[kind].filter((e) => all[kind][e.id]).map((e) => ({ kind, e, n: all[kind][e.id] }))).sort((a, b) => b.n - a.n);
    const none = () => { if (!list.children.length) list.append(h('p.dim', {}, 'Nothing is reported.')); };
    list.replaceChildren(...rows.map(({ kind, e, n }) => {
      const act = (fn) => async () => { try { await fn(); row.remove(); none(); menu.refresh(); } catch (x) { toast(x.message); } };
      const row = h('div.item', {}, h('img', { src: e.thumb, alt: '' }), h('div.grow', {}, h('h3', {}, e.name), h('p.dim', {}, `By ${e.by}, reported by ${n}`)), h('div.row', {},
        btn('Keep', 'small', act(() => clearReports(kind, e.id))), btn('Delete', 'small', () => confirmBox(`Delete ${e.name}?`, 'It is removed for everyone. This cannot be undone.', 'Delete', act(async () => { await catalog.remove(kind, e.id); await clearReports(kind, e.id); })))));
      return row;
    }));
    none();
  } catch (e) { list.replaceChildren(h('p.err', {}, e.message)); }
}
