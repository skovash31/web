// Helpers shared by the 2D engine (engine.js) and the WebXR engine (xr.js).
export function createHelpers(game) {
  let audio;
  const sounds = {};
  for (const [name, src] of Object.entries(game.sounds ?? {})) sounds[name] = new Audio(src);
  const saveKey = key => `${game.name ?? document.title}:${key}`;

  // Browsers only allow sound after the first key press or click.
  const unlockAudio = () => { audio ??= new AudioContext(); audio.resume(); };
  addEventListener('keydown', unlockAudio);
  addEventListener('pointerdown', unlockAudio);

  return {
    play(name, volume = 1) {
      if (!sounds[name]) throw new Error(`Unknown sound: ${name}`);
      const sound = sounds[name].cloneNode();
      sound.volume = volume;
      sound.play().catch(() => {});
    },
    beep(frequency = 440, seconds = 0.1, type = 'square', volume = 0.05) {
      if (!audio) return;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + seconds);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + seconds);
    },
    random: (min, max) => min + Math.random() * (max - min),
    clamp: (value, min, max) => Math.max(min, Math.min(max, value)),
    save(key, value) { try { localStorage.setItem(saveKey(key), JSON.stringify(value)); } catch { /* storage blocked */ } },
    load(key, fallback) {
      try { return JSON.parse(localStorage.getItem(saveKey(key))) ?? fallback; } catch { return fallback; }
    },
  };
}
