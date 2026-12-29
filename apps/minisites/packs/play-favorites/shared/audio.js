// Procedural Web Audio synthesizer for KidNet-Pi Play Favorites.
let context = null;
let master = null;
let quiet = false;
let paused = false;

export function unlock() {
  if (!window.AudioContext || paused) return;
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = quiet ? 0 : 0.36;
    master.connect(context.destination);
  }
  if (context.state === 'suspended') context.resume();
}

export function mute() {
  quiet = !quiet;
  if (master && context) {
    master.gain.setTargetAtTime(quiet ? 0 : 0.36, context.currentTime, 0.015);
  }
  return quiet;
}

export const muted = () => quiet;

export function pauseAudio(value) {
  paused = Boolean(value);
  if (!context) return;
  if (paused) context.suspend();
  else context.resume();
}

export const clock = () => context?.currentTime ?? performance.now() / 1000;

export function note(pitch = 72, length = 0.24, when = clock(), volume = 0.4, type = 'sine') {
  if (!context || !master || paused || quiet) return;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(440 * 2 ** ((pitch - 69) / 12), when);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.linearRampToValueAtTime(volume, when + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
  osc.connect(gain).connect(master);
  osc.onended = () => gain.disconnect();
  osc.start(when);
  osc.stop(when + length + 0.02);
}

export function pop(pitch = 68, rise = 1.45) {
  if (!context || !master || paused || quiet) return;
  const when = context.currentTime;
  const osc = context.createOscillator();
  const gain = context.createGain();
  const freq = 440 * 2 ** ((pitch - 69) / 12);
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, when);
  osc.frequency.exponentialRampToValueAtTime(freq * rise, when + 0.09);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.linearRampToValueAtTime(0.36, when + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.13);
  osc.connect(gain).connect(master);
  osc.onended = () => gain.disconnect();
  osc.start(when);
  osc.stop(when + 0.15);
}

export function splash() {
  if (!context || !master || paused || quiet) return;
  const when = context.currentTime;
  note(54, 0.12, when, 0.25, 'sine');
  note(62, 0.16, when + 0.05, 0.22, 'triangle');
  note(71, 0.18, when + 0.1, 0.16, 'sine');
}

export function chime(pitch = 72, when = clock()) {
  note(pitch, 0.65, when, 0.35, 'sine');
  note(pitch + 12, 0.26, when, 0.12, 'triangle');
}

export function errorBuzz() {
  const t = clock();
  note(46, 0.14, t, 0.28, 'sawtooth');
  note(43, 0.18, t + 0.09, 0.24, 'sawtooth');
}

export function flourish() {
  const t = clock();
  [64, 67, 71, 76, 79].forEach((p, i) => chime(p, t + i * 0.085));
}

export function fanfare() {
  const t = clock();
  [60, 64, 67, 72, 76, 79].forEach((p, i) => chime(p, t + i * 0.09));
}
