/* Signing in. This is the same account as IDLE OS and Bird Quest X, so
   signing in or out here does it for the whole site. */
(function () {
  const btn = document.getElementById('acctBtn'), dlg = document.getElementById('dlg');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const PICTURE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  const ERRORS = {
    'invalid-credential': 'Wrong email or password.', 'wrong-password': 'Wrong email or password.', 'user-not-found': 'Wrong email or password.',
    'email-already-in-use': 'That email already has an account. Sign in instead.', 'weak-password': 'Use a password with at least 6 characters.',
    'invalid-email': 'That email doesn’t look right.', 'too-many-requests': 'Too many tries. Wait a bit and try again.',
    'network-request-failed': 'No connection. Check your internet and try again.', 'popup-blocked': 'Your browser blocked the Google window. Allow pop-ups and try again.',
    'popup-closed-by-user': '', 'cancelled-popup-request': '', 'user-disabled': 'This account has been turned off.'
  };
  /* One-way codes for the Owner and CoOwners, the same as in IDLE OS. This only shows
     the staff buttons; the database and storage rules decide what they can do. */
  const STAFF = ['bb76fafa3d5cd9397a18faacfde7f4237f5d1c0201e62118b549f8d1c3e5fbb3', 'c4df231c9c7d527818f08586b223fddf965771a84187ac930483c2ee5b226339', 'f9161ea75107a674febeddf2155b18357f6d0af54afb93496522f7441ed409b0'];
  async function isStaff(u) {
    if (!u.email || !u.emailVerified || !crypto.subtle) return false;
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('idleos:' + u.email.trim().toLowerCase()));
    return STAFF.includes([...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''));
  }
  const why = e => { const c = String(e?.code || '').replace('auth/', ''); return c in ERRORS ? ERRORS[c] : 'Something went wrong. Try again.'; };
  let fb, failed = false, profile = null, picture = '', cloud = null, sync = 'off', timer, begun;

  const A = window.Account = {
    user: null, staff: false, onchange: null,
    get fb() { return fb; }, onsync: null, show,
    get uid() { return A.user ? A.user.uid : ''; },
    get name() { return A.user ? profile?.name || A.user.displayName || (A.user.email || '').split('@')[0] || 'Player' : ''; }
  };
  A.ready = new Promise(ok => begun = ok);

  function paint() {
    btn.innerHTML = A.user ? `${face()}<span class="nm">${esc(A.name)}</span>` : 'Sign in';
    btn.setAttribute('aria-label', A.user ? `Account: ${A.name}` : 'Sign in');
    btn.classList.toggle('in', !!A.user);
  }
  function face() {
    const ok = picture.length <= 60000 && PICTURE.test(picture);
    return `<span class="face" aria-hidden="true"${ok ? ` style="background-image:url('${picture}')"` : ''}>${ok ? '' : esc([...A.name][0].toUpperCase())}</span>`;
  }

  /* ---------- keeping the library in step across devices ---------- */
  function push() {
    clearTimeout(timer); timer = 0;
    if (!cloud || sync !== 'on' || !Store.changed()) return;
    const pack = Store.pack(); if (pack.data.length > 500000) { console.warn('Library too large to sync'); return; }
    Store.markSynced(pack.at);
    fb.set(cloud, pack).catch(e => { console.warn('Library not synced', e); sync = 'off'; });
  }
  Store.onsave = () => { if (cloud && sync === 'on' && !timer) timer = setTimeout(push, 4000); };
  addEventListener('pagehide', push);
  function connect(user) {
    if (cloud) fb.off(cloud);
    clearTimeout(timer); timer = 0; cloud = null; sync = 'off'; if (!user) return;
    const here = cloud = fb.ref(fb.database, `idleTube/${user.uid}`);
    fb.onValue(here, snap => {
      if (cloud !== here) return;
      sync = 'on'; const v = snap.val();
      if (v && Store.receive(v) && A.onsync) A.onsync();
      push();
    }, e => { if (cloud === here) sync = 'off'; console.warn('Library sync is off. Publish the database rules to turn it on.', e); });
  }

  /* ---------- the window ---------- */
  function show(tab = 'in') {
    if (A.user) return signedIn();
    const up = tab === 'up';
    dlg.innerHTML = `<h2>${up ? 'Create an account' : 'Sign in'}</h2><p>One account for the whole site, including Bird Quest X.</p>
      <div class="row tabs"><button class="btn" data-tab="in" aria-pressed="${!up}">Sign in</button><button class="btn" data-tab="up" aria-pressed="${up}">Create account</button></div>
      <form>${up ? '<label class="field">Name<input name="nick" maxlength="16" autocomplete="nickname" required></label>' : ''}
        <label class="field">Email<input type="email" name="email" autocomplete="email" required></label>
        <label class="field">Password<input type="password" name="pass" autocomplete="${up ? 'new' : 'current'}-password" ${up ? 'minlength="6"' : ''} required></label>
        ${up ? '<label class="field">Confirm password<input type="password" name="again" autocomplete="new-password" minlength="6" required></label>' : '<button type="button" class="link" data-reset>Forgot your password?</button>'}
        <p class="err" role="alert"></p>
        <div class="row"><button class="btn sun">${up ? 'Create account' : 'Sign in'}</button><button type="button" class="btn" data-google>Continue with Google</button><button type="button" class="btn" data-close>Cancel</button></div></form>`;
    const f = dlg.querySelector('form'), v = n => f.elements[n].value;
    if (!dlg.open) dlg.showModal();
    dlg.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => show(b.dataset.tab));
    f.onsubmit = e => {
      e.preventDefault();
      if (!up) return run(() => fb.signInWithEmailAndPassword(fb.auth, v('email').trim(), v('pass')));
      const nick = v('nick').replace(/\s+/g, ' ').trim();
      if (!nick) return say('Pick a name.');
      if (v('pass') !== v('again')) return say('The passwords don’t match.');
      run(async () => {
        const made = await fb.createUserWithEmailAndPassword(fb.auth, v('email').trim(), v('pass'));
        await fb.updateProfile(made.user, { displayName: nick });
        paint(); if (A.onchange) A.onchange();
      });
    };
    dlg.querySelector('[data-google]').onclick = () => run(() => fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider()));
    const reset = dlg.querySelector('[data-reset]');
    if (reset) reset.onclick = () => {
      if (!v('email').trim() || !f.elements.email.checkValidity()) { say('Type your email above first.'); f.elements.email.focus(); return; }
      run(async () => { await fb.sendPasswordResetEmail(fb.auth, v('email').trim()); return 'If that email has an account, a reset link is on its way.'; });
    };
    close();
  }
  function signedIn() {
    dlg.innerHTML = `<h2>Account</h2><div class="row">${face()}<div><b>${esc(A.name)}</b><p class="meta">${esc(A.user.email)}</p></div></div>
      <p class="meta" style="margin-top:16px">${sync === 'on' ? 'Your likes, lists, follows, notes and history are synced to your account.' : 'Your library is saved in this browser. Syncing is not available right now.'} Videos and comments you post are public.</p>
      <p class="meta" style="margin-top:8px">You can change your name and picture in Bird Quest X.</p><p class="err" role="alert"></p>
      <div class="row"><a class="btn" href="#/channel/${encodeURIComponent(A.name)}">Your channel</a>${A.staff ? '<a class="btn" href="#/reports">Reports</a>' : ''}<button class="btn" data-out>Sign out of the whole site</button><button class="btn sun" data-close>Done</button></div>`;
    if (!dlg.open) dlg.showModal();
    dlg.querySelectorAll('a').forEach(a => a.onclick = () => dlg.close());
    dlg.querySelector('[data-out]').onclick = () => run(async () => {
      push(); await fb.signOut(fb.auth);
      for (const k of ['birdQuestXName', 'birdQuestXAvatar', 'birdQuestXGuest', 'birdQuestXAccount']) try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ }
    });
    close();
  }
  const close = () => dlg.querySelectorAll('[data-close]').forEach(b => b.onclick = () => dlg.close());
  const say = t => { const p = dlg.querySelector('.err'); if (p) p.textContent = t; };
  async function run(job) {
    if (!fb) return say(failed ? 'Accounts couldn’t load. Check your connection and reload.' : 'Still loading. Try again in a second.');
    const all = [...dlg.querySelectorAll('button, input')]; all.forEach(x => x.disabled = true); say('');
    try { say(await job().then(r => typeof r === 'string' ? r : '')); } catch (e) { console.warn(e); say(why(e)); } finally { all.forEach(x => x.disabled = false); }
  }

  btn.onclick = () => show();
  paint();
  import('../../../BirdQuestX/accounts/firebase.js?v=6').then(m => {
    fb = m;
    let first = true;
    fb.onAuthStateChanged(fb.auth, async user => {
      const swap = (user?.uid || '') !== A.uid;
      if (swap) push();
      A.user = user; A.staff = false; profile = null; picture = '';
      if (swap) { Store.use(user?.uid); connect(user); }
      paint();
      if (swap && !first && dlg.open) dlg.close();
      if (swap && A.onchange) A.onchange();
      first = false; begun();
      if (!user) return;
      isStaff(user).then(y => { if (y && A.user === user) { A.staff = true; if (A.onsync) A.onsync(); } });
      try {
        const [p, a] = await Promise.all(['profile', 'avatar'].map(k => fb.get(fb.ref(fb.database, `users/${user.uid}/${k}`))));
        if (A.user !== user) return;
        const before = A.name; profile = p.val(); picture = a.val() || ''; paint();
        if (A.name !== before && A.onsync) A.onsync();
      } catch (e) { console.warn('Could not load profile', e); }
    });
  }).catch(e => { console.warn('Accounts could not load', e); failed = true; begun(); });
})();
