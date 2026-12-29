/** Sound effects made from scratch with Web Audio. Silent until the first touch, and when muted. */

const MUTE_KEY = 'kidnet-3d-muted';
/** A pentatonic scale: any two of these notes sound friendly together. */
const SCALE = [0, 2, 4, 7, 9];
const note = (step) => 392 * 2 ** ((SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

let isMuted = readMuted();
let context = null;
let output = null;
let hiss = null;

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Browsers only allow sound after a touch, click or key. */
function wake() {
  if (!context) {
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (!Audio) return;
    context = new Audio();
    const soften = context.createDynamicsCompressor();
    output = context.createGain();
    output.gain.value = isMuted ? 0 : 0.5;
    output.connect(soften).connect(context.destination);
    hiss = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = hiss.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  if (context.state === 'suspended') context.resume().catch(() => {});
}
for (const type of ['pointerdown', 'keydown', 'touchend']) addEventListener(type, wake, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) context?.suspend().catch(() => {});
  else if (context) wake();
});

const isReady = () => context !== null && context.state === 'running' && !isMuted;

/** One note that slides from `from` to `to` hertz and fades away. */
function tone(from, { to = from, at = 0, length = 0.18, volume = 0.3, shape = 'sine' } = {}) {
  const start = context.currentTime + at;
  const voice = context.createOscillator();
  const loudness = context.createGain();
  voice.type = shape;
  voice.frequency.setValueAtTime(from, start);
  voice.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + length);
  loudness.gain.setValueAtTime(0.0001, start);
  loudness.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.015, length / 4));
  loudness.gain.exponentialRampToValueAtTime(0.0001, start + length);
  voice.connect(loudness).connect(output);
  voice.start(start);
  voice.stop(start + length + 0.02);
}

/** A puff of noise, for wind, water, sand and stone. */
function puff({ from = 1200, to = from, at = 0, length = 0.2, volume = 0.25, sharp = 1, type = 'bandpass' } = {}) {
  const start = context.currentTime + at;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const loudness = context.createGain();
  source.buffer = hiss;
  source.loop = true;
  filter.type = type;
  filter.Q.value = sharp;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + length);
  loudness.gain.setValueAtTime(0.0001, start);
  loudness.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.03, length / 3));
  loudness.gain.exponentialRampToValueAtTime(0.0001, start + length);
  source.connect(filter).connect(loudness).connect(output);
  source.start(start, Math.random() * 0.5);
  source.stop(start + length + 0.02);
}

/** Every sound. `step` raises the pitch, so that a run of pick-ups climbs a scale. */
const SOUNDS = {
  tap: () => tone(620, { to: 760, length: 0.07, volume: 0.14, shape: 'triangle' }),
  coin(step = 0) {
    tone(note(step + 5), { length: 0.16, volume: 0.22, shape: 'triangle' });
    tone(note(step + 7), { at: 0.06, length: 0.3, volume: 0.2 });
  },
  gem(step = 0) {
    [0, 2, 4].forEach((up, i) => tone(note(step + up + 5), { at: i * 0.055, length: 0.42, volume: 0.16 }));
  },
  jump: () => tone(260, { to: 620, length: 0.2, volume: 0.2, shape: 'triangle' }),
  spring() {
    tone(180, { to: 980, length: 0.34, volume: 0.24, shape: 'triangle' });
    tone(360, { to: 1500, at: 0.04, length: 0.3, volume: 0.08 });
  },
  boost() {
    puff({ from: 300, to: 2600, length: 0.5, volume: 0.3 });
    tone(140, { to: 520, length: 0.45, volume: 0.16, shape: 'sawtooth' });
  },
  bump(power = 1) {
    tone(170, { to: 70, length: 0.12, volume: 0.3 * Math.min(1, power) });
    puff({ from: 900, to: 300, length: 0.05, volume: 0.14 * Math.min(1, power) });
  },
  knock(power = 1) {
    tone(880, { to: 620, length: 0.07, volume: 0.24 * Math.min(1, power), shape: 'triangle' });
    tone(1420, { length: 0.04, volume: 0.1 * Math.min(1, power) });
  },
  land: () => puff({ from: 420, to: 160, length: 0.13, volume: 0.3, type: 'lowpass' }),
  splash() {
    puff({ from: 1800, to: 420, length: 0.5, volume: 0.32 });
    tone(520, { to: 180, at: 0.05, length: 0.22, volume: 0.12 });
  },
  whoosh: () => puff({ from: 500, to: 1600, length: 0.28, volume: 0.2 }),
  fall: () => tone(520, { to: 130, length: 0.5, volume: 0.2, shape: 'triangle' }),
  crash() {
    puff({ from: 900, to: 90, length: 0.55, volume: 0.5, type: 'lowpass' });
    tone(130, { to: 42, length: 0.4, volume: 0.32, shape: 'sawtooth' });
  },
  chip() {
    puff({ from: 2600 + Math.random() * 900, to: 900, length: 0.07, volume: 0.32, sharp: 2 });
    tone(330 + Math.random() * 90, { to: 210, length: 0.06, volume: 0.14, shape: 'square' });
  },
  brush: () => puff({ from: 3200, to: 4200, length: 0.12, volume: 0.09, sharp: 0.7 }),
  snap() {
    tone(note(3), { length: 0.09, volume: 0.24, shape: 'triangle' });
    tone(note(8), { at: 0.07, length: 0.32, volume: 0.22, shape: 'triangle' });
  },
  turn: () => tone(480, { to: 640, length: 0.09, volume: 0.16, shape: 'triangle' }),
  beam: () => tone(740, { to: 1480, length: 0.32, volume: 0.1, shape: 'sawtooth' }),
  paper: () => puff({ from: 2100, to: 3400, length: 0.16, volume: 0.17, sharp: 0.8 }),
  putt: () => tone(1050, { to: 520, length: 0.08, volume: 0.3, shape: 'triangle' }),
  cup() {
    [340, 290, 250, 225].forEach((pitch, i) => tone(pitch, { to: pitch * 0.8, at: i * 0.085, length: 0.08, volume: 0.26 - i * 0.05, shape: 'triangle' }));
  },
  giggle: () => [7, 9, 8, 10].forEach((step, i) => tone(note(step), { to: note(step) * 1.12, at: i * 0.075, length: 0.08, volume: 0.15, shape: 'triangle' })),
  oops: () => [4, 2, 0].forEach((step, i) => tone(note(step) / 2, { at: i * 0.13, length: 0.2, volume: 0.2, shape: 'triangle' })),
  win() {
    [0, 2, 4, 5, 7, 10].forEach((step, i) => tone(note(step), { at: i * 0.1, length: 0.5, volume: 0.2, shape: 'triangle' }));
    [0, 4, 7].forEach((step) => tone(note(step), { at: 0.62, length: 1.1, volume: 0.13 }));
  },
};

/** Plays a sound by name, if sound is on. */
export function play(name, detail) {
  if (isReady()) SOUNDS[name](detail);
}

/** A long sound, such as rolling. Call `set(volume, pitch)` as often as you like. */
export function hum({ from = 200, sharp = 1, isTone = false } = {}) {
  let voice = null;
  return {
    set(volume, pitch = 1) {
      if (!isReady()) return;
      if (!voice) {
        const source = isTone ? context.createOscillator() : context.createBufferSource();
        const filter = context.createBiquadFilter();
        const loudness = context.createGain();
        if (isTone) source.type = 'sawtooth';
        else {
          source.buffer = hiss;
          source.loop = true;
        }
        filter.type = isTone ? 'lowpass' : 'bandpass';
        filter.Q.value = sharp;
        loudness.gain.value = 0;
        source.connect(filter).connect(loudness).connect(output);
        source.start();
        voice = { source, filter, loudness };
      }
      const now = context.currentTime;
      voice.loudness.gain.setTargetAtTime(volume, now, 0.06);
      voice.filter.frequency.setTargetAtTime(from * pitch * (isTone ? 5 : 1), now, 0.06);
      if (isTone) voice.source.frequency.setTargetAtTime(from * pitch, now, 0.06);
    },
  };
}

export const isSoundOff = () => isMuted;

export function setSoundOff(off) {
  isMuted = off;
  if (output) output.gain.setTargetAtTime(off ? 0 : 0.5, context.currentTime, 0.01);
  try {
    localStorage.setItem(MUTE_KEY, off ? '1' : '0');
  } catch {
    // Private windows may refuse. The choice then lasts until the page closes.
  }
}
