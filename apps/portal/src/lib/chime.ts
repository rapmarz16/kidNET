import type { WindDownLevel } from '@kidnet/shared';

/** Notes of a falling pentatonic phrase, which sounds restful rather than like an alarm. */
const PHRASES: Record<WindDownLevel, readonly number[]> = {
  '10m': [523.25, 659.25],
  '5m': [659.25, 523.25, 440],
  '1m': [523.25, 440, 392, 329.63],
  grace_2m: [659.25, 523.25, 440, 392, 329.63],
};

let context: AudioContext | null = null;

/** Plays a soft wooden marimba phrase. Does nothing when the browser will not allow sound. */
export function playChime(level: WindDownLevel): void {
  // Browsers keep audio blocked, and log a warning, until the page has been touched.
  if (typeof AudioContext === 'undefined' || navigator.userActivation?.hasBeenActive === false) return;
  try {
    context ??= new AudioContext();
    const audio = context;
    const play = () => PHRASES[level].forEach((note, i) => strike(audio, note, audio.currentTime + 0.05 + i * 0.28));
    if (audio.state === 'running') play();
    else audio.resume().then(play, () => {});
  } catch {
    // The banner says the same thing, so sound is optional.
  }
}

/** A marimba bar rings at its pitch plus a short-lived overtone two octaves up. */
function strike(audio: AudioContext, frequency: number, at: number): void {
  for (const [ratio, volume, length] of [
    [1, 0.16, 0.9],
    [4, 0.05, 0.18],
  ] as const) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = frequency * ratio;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + length);
  }
}
