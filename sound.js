// Sound effects made on the fly, so there are no audio files to load.
let audio = null, out = null, muted = false;
const lastPlayed = {};

// type: [wave shape, start Hz, end Hz, seconds, volume, shortest gap between two of them]
const SOUNDS = {
  bolt: ['triangle', 900, 500, 0.07, 0.12, 0],
  enemyShot: ['sawtooth', 260, 140, 0.12, 0.08, 0.08],
  hit: ['square', 220, 160, 0.05, 0.06, 0.04],
  death: ['triangle', 420, 90, 0.3, 0.25, 0.04],
  hurt: ['sawtooth', 160, 50, 0.35, 0.35, 0],
  release: ['sine', 90, 620, 0.5, 0.5, 0],
  soul: ['sine', 980, 1320, 0.09, 0.1, 0.05],
  dash: ['sine', 500, 180, 0.15, 0.2, 0],
  rise: ['sine', 70, 130, 0.5, 0.16, 0.2],
  mend: ['sine', 520, 780, 0.5, 0.15, 0.3],
  yield: ['sine', 330, 82, 2, 0.4, 0],
  windup: ['square', 300, 700, 0.5, 0.12, 0],
  wave: ['sine', 196, 98, 1.6, 0.4, 0],
};

function startSound() { // browsers only allow sound after a click
  if (audio) return;
  audio = new AudioContext();
  out = audio.createGain();
  out.gain.value = muted ? 0 : 0.5;
  out.connect(audio.destination);
}

function toggleSound() {
  muted = !muted;
  if (out) out.gain.value = muted ? 0 : 0.5;
}

function sound(type) {
  const spec = SOUNDS[type];
  if (!spec || !audio) return;
  const [shape, from, to, length, volume, gap] = spec, now = audio.currentTime;
  if (now - (lastPlayed[type] ?? -1) < gap) return;
  lastPlayed[type] = now;
  const tone = audio.createOscillator(), level = audio.createGain();
  tone.type = shape;
  tone.frequency.setValueAtTime(from, now);
  tone.frequency.exponentialRampToValueAtTime(to, now + length);
  level.gain.setValueAtTime(volume, now);
  level.gain.exponentialRampToValueAtTime(0.001, now + length);
  tone.connect(level).connect(out);
  tone.start(now);
  tone.stop(now + length);
}
