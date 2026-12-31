// Small synthesised sounds, so there is nothing to download.
export class Sound {
  unlock() {
    this.ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    this.ctx.resume();
    if (!this.noise) {
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate / 2, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
  }
  /** Filtered noise burst: a hand landing on something. */
  thud(freq, volume, length = .12, pan = 0) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(), t = c.currentTime;
    s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq * (.9 + Math.random() * .2); f.Q.value = 1.1; p.pan.value = pan;
    g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(.001, t + length);
    s.connect(f).connect(g).connect(p).connect(c.destination); s.start(t, Math.random() * .3, length + .02);
  }
  tone(freq, volume = .08, length = .09, type = 'square') {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(.001, t + length);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + length);
  }
}
