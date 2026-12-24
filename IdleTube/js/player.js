/* The video player. Works with real video files and with drawn scenes. */
(function () {
  const I = {
    play: '<path d="M7 4.5v15l12-7.5z"/>',
    pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
    vol: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9q2 3 0 6M18.5 6.5q4 5.500 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.500 9.500l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    loop: '<path d="M4 11V9a3 3 0 013-3h11m-3-3l3 3-3 3M20 13v2a3 3 0 01-3 3H6m3 3l-3-3 3-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    moon: '<path d="M19 14.500A8 8 0 019.500 5 8 8 0 1019 14.500z"/>',
    full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    wide: '<rect x="3" y="7" width="18" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>'
  };
  const svg = n => `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">${I[n]}</svg>`;
  const time = s => {
    s = Math.max(0, Math.floor(s || 0));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
  };

  function create(host, video, opts) {
    const S = Store.data, off = new AbortController(), on = (el, ev, fn) => el.addEventListener(ev, fn, { signal: off.signal });
    let m, el, sleepAt = 0, hideT, saved = 0;
    if (video.scene) { m = new Scenes.SceneMedia(video); el = m.el; }
    else { m = el = document.createElement('video'); m.src = video.url || video.src; m.playsInline = true; m.preload = 'metadata'; if (video.thumb) m.poster = video.thumb; }

    host.innerHTML = `<div class="stage" tabindex="0" aria-label="Video player">
      <button class="bigplay" aria-label="Play">${svg('play')}</button>
      <p class="playerr" hidden></p>
      <div class="controls">
        <div class="seekwrap"><input class="seek" type="range" min="0" max="1000" step="1" value="0" aria-label="Seek">
          <div class="peek" hidden>${video.scene ? '<canvas width="192" height="108"></canvas>' : ''}<span></span></div></div>
        <div class="bar">
          <button data-a="play" aria-label="Play">${svg('play')}</button>
          <button data-a="mute" aria-label="Mute">${svg('vol')}</button>
          <input class="vol" type="range" min="0" max="1" step=".05" aria-label="Volume">
          <span class="time"></span><span class="grow"></span>
          <span class="sleepnote" aria-live="polite"></span>
          <button data-a="sleep" aria-label="Sleep timer" title="Sleep timer">${svg('moon')}</button>
          <button data-a="loop" aria-label="Loop" aria-pressed="false" title="Loop (L)">${svg('loop')}</button>
          <select class="rate" aria-label="Speed">${[.5, .75, 1, 1.25, 1.5, 2].map(r => `<option value="${r}" ${r === 1 ? 'selected' : ''}>${r}×</option>`).join('')}</select>
          <button data-a="wide" class="widebtn" aria-label="Wide view" title="Wide view (T)">${svg('wide')}</button>
          <button data-a="full" aria-label="Full screen" title="Full screen (F)">${svg('full')}</button>
        </div></div></div>`;
    const stage = host.firstElementChild, $ = q => stage.querySelector(q), seek = $('.seek'), peek = $('.peek'), vol = $('.vol');
    stage.prepend(el); el.classList.add('media');
    m.volume = S.volume; vol.value = S.volume;

    const dur = () => isFinite(m.duration) && m.duration ? m.duration : 0;
    const paint = () => {
      const p = dur() ? m.currentTime / dur() : 0;
      if (!seek.matches(':active')) seek.value = p * 1000;
      seek.style.setProperty('--p', p * 100 + '%');
      seek.setAttribute('aria-valuetext', `${time(m.currentTime)} of ${time(dur())}`);
      $('.time').textContent = `${time(m.currentTime)} / ${time(dur())}`;
    };
    const state = () => {
      stage.classList.toggle('paused', m.paused);
      const b = $('[data-a=play]'); b.innerHTML = svg(m.paused ? 'play' : 'pause'); b.setAttribute('aria-label', m.paused ? 'Play' : 'Pause');
      const q = m.muted || !m.volume; $('[data-a=mute]').innerHTML = svg(q ? 'mute' : 'vol'); $('[data-a=mute]').setAttribute('aria-label', q ? 'Unmute' : 'Mute');
      vol.value = m.muted ? 0 : m.volume; vol.style.setProperty('--p', vol.value * 100 + '%');
    };
    const wake = () => { stage.classList.add('awake'); clearTimeout(hideT); hideT = setTimeout(() => stage.classList.remove('awake'), 2600); };
    const keep = () => { const t = m.currentTime; if (dur() && t > 5 && t < dur() - 5) S.progress[video.id] = t; else delete S.progress[video.id]; Store.save(); };

    const act = {
      play: () => m.paused ? m.play().catch(() => {}) : m.pause(),
      mute: () => { if (!m.volume) m.volume = .5; else m.muted = !m.muted; },
      loop: () => { m.loop = !m.loop; $('[data-a=loop]').setAttribute('aria-pressed', m.loop); },
      sleep: () => {
        const steps = [0, 10, 20, 30, 60], left = sleepAt ? Math.ceil((sleepAt - Date.now()) / 60000) : 0, next = steps.find(s => s > left) || 0;
        sleepAt = next ? Date.now() + next * 60000 : 0; sleepText();
      },
      wide: () => opts.onWide && opts.onWide(),
      full: () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
        else if (m.webkitEnterFullscreen) m.webkitEnterFullscreen();
      }
    };
    function sleepText() { $('.sleepnote').textContent = sleepAt ? `Stops in ${Math.max(1, Math.ceil((sleepAt - Date.now()) / 60000))} min` : ''; $('[data-a=sleep]').setAttribute('aria-pressed', !!sleepAt); }
    const jump = d => { m.currentTime = Math.min(dur(), Math.max(0, m.currentTime + d)); paint(); };
    const louder = d => { m.muted = false; m.volume = Math.min(1, Math.max(0, Math.round((m.volume + d) * 20) / 20)); };

    stage.querySelectorAll('[data-a]').forEach(b => on(b, 'click', () => act[b.dataset.a]()));
    on($('.bigplay'), 'click', act.play);
    let touch = false; on(el, 'pointerdown', e => touch = e.pointerType === 'touch');
    on(el, 'click', () => { if (touch && !m.paused && !stage.classList.contains('awake')) wake(); else act.play(); });
    on(el, 'dblclick', act.full);
    on(stage, 'pointermove', wake); on(stage, 'focusin', wake);
    on(seek, 'input', () => { if (dur()) m.currentTime = seek.value / 1000 * dur(); paint(); });
    on(vol, 'input', () => { m.muted = false; m.volume = +vol.value; });
    on($('.rate'), 'change', e => m.playbackRate = +e.target.value);
    on(seek, 'pointermove', e => {
      const r = seek.getBoundingClientRect(), p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), t = p * dur();
      peek.hidden = !dur(); peek.style.left = Math.min(r.width - 90, Math.max(90, p * r.width)) + 'px'; peek.lastElementChild.textContent = time(t);
      if (video.scene) Scenes.draw(video.scene, peek.querySelector('canvas'), t);
    });
    on(seek, 'pointerleave', () => peek.hidden = true);
    for (const ev of ['play', 'pause', 'volumechange']) on(m, ev, state);
    on(m, 'volumechange', () => { S.volume = m.volume; Store.save(); });
    on(m, 'pause', keep);
    on(m, 'timeupdate', () => {
      paint();
      if (Date.now() - saved > 5000) { saved = Date.now(); keep(); }
      if (sleepAt) { if (Date.now() > sleepAt) { sleepAt = 0; m.pause(); } sleepText(); }
    });
    on(m, 'ended', () => { delete S.progress[video.id]; Store.save(); opts.onEnded && opts.onEnded(); });
    on(m, 'error', () => { const p = $('.playerr'); p.hidden = false; p.textContent = 'This video could not be loaded. Check that the file exists and is an MP4 or WebM.'; $('.bigplay').hidden = true; });
    on(document, 'keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || document.querySelector('.idle')) return;
      const tag = e.target.tagName, k = e.key.toLowerCase();
      if (/^(TEXTAREA|SELECT)$/.test(tag) || (tag === 'INPUT' && e.target.type !== 'range')) return;
      if (k === ' ' && /^(BUTTON|A)$/.test(tag)) return;
      if (tag === 'INPUT' && k.startsWith('arrow')) return;
      const map = { ' ': act.play, k: act.play, m: act.mute, f: act.full, l: act.loop, t: act.wide, arrowleft: () => jump(-5), arrowright: () => jump(5), j: () => jump(-10), ';': () => jump(10) };
      if (stage.contains(e.target)) { map.arrowup = () => louder(.05); map.arrowdown = () => louder(-.05); }
      if (/^\d$/.test(k)) map[k] = () => { m.currentTime = dur() * k / 10; paint(); };
      if (map[k]) { e.preventDefault(); map[k](); wake(); }
    });

    const begin = () => { const p = S.progress[video.id]; if (p && p < dur() - 5) m.currentTime = p; paint(); };
    if (video.scene) begin(); else on(m, 'loadedmetadata', begin);
    state(); paint();
    /* Browsers block sound until the visitor has interacted with the page. */
    if (!navigator.userActivation || navigator.userActivation.hasBeenActive) m.play().catch(() => {});

    return {
      media: m,
      destroy() { keep(); off.abort(); clearTimeout(hideT); if (m.destroy) m.destroy(); else { m.pause(); m.removeAttribute('src'); m.load(); } }
    };
  }
  window.Player = { create, time };
})();
