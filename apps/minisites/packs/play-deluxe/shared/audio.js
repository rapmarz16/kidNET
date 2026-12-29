// The same audio clock schedules the envelope and drives the rhythm lanes.
let context,
  master,
  quiet = false,
  paused = false;
const voices = new Set();
export function unlock() {
  if (!window.AudioContext || paused) return;
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = quiet ? 0 : 0.42;
    master.connect(context.destination);
  }
  if (context.state === 'suspended') context.resume();
}
export function mute() {
  quiet = !quiet;
  if (master) master.gain.setTargetAtTime(quiet ? 0 : 0.42, context.currentTime, 0.012);
  if (quiet) window.speechSynthesis?.cancel();
  return quiet;
}
export const muted = () => quiet;
export function pauseAudio(value) {
  paused = value;
  if (paused) {
    context?.suspend();
    window.speechSynthesis?.cancel();
  } else context?.resume();
}
export const clock = () => context?.currentTime ?? performance.now() / 1000;
export function stop() {
  for (const oscillator of voices) oscillator.stop();
  voices.clear();
}
export function note(pitch = 72, length = 0.32, when = clock(), volume = 0.45, type = 'sine') {
  if (!context || paused) return;
  const oscillator = context.createOscillator(),
    gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.linearRampToValueAtTime(volume, when + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
  oscillator.connect(gain).connect(master);
  voices.add(oscillator);
  oscillator.onended = () => {
    voices.delete(oscillator);
    gain.disconnect();
  };
  oscillator.start(when);
  oscillator.stop(when + length);
}
export function chime(pitch, when = clock()) {
  note(pitch, 0.84, when);
  note(pitch + 19, 0.24, when, 0.08);
  note(pitch - 12, 0.55, when, 0.09, 'triangle');
}
export function flourish() {
  [67, 74, 76, 83].forEach((pitch, i) => chime(pitch, clock() + i * 0.115));
}
