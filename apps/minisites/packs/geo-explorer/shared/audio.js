/** Every sound is made on the spot with oscillators and noise. Nothing plays before the first touch or key. */

const MUTE_KEY = 'kidnet-geo-muted';
const LEVEL = 0.7;
const pitch = (note) => 440 * 2 ** ((note - 69) / 12);

const readMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
};

export class GeoAudio {
  constructor() {
    this.isMuted = readMuted();
    this.context = null;
    const unlock = () => {
      if (!this.isMuted) this.#start();
    };
    for (const type of ['pointerdown', 'keydown']) addEventListener(type, unlock, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.context?.suspend();
      else if (!this.isMuted && !this.isResting) void this.context?.resume();
    });
  }

  #start() {
    if (this.isResting) return;
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume();
      return;
    }
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context) return;
    this.context = new Context();
    this.output = this.context.createGain();
    this.output.gain.value = LEVEL;
    this.output.connect(this.context.createDynamicsCompressor()).connect(this.context.destination);
  }

  setMuted(isMuted) {
    this.isMuted = isMuted;
    try {
      localStorage.setItem(MUTE_KEY, isMuted ? '1' : '0');
    } catch {
      // The choice still counts until the page is closed.
    }
    if (isMuted) {
      this.output?.gain.setTargetAtTime(0, this.context.currentTime, 0.03);
      return;
    }
    this.#start();
    this.output?.gain.setTargetAtTime(LEVEL, this.context.currentTime, 0.05);
    this.play('tap');
  }

  /** Silence while KidNet is paused or locked. */
  rest(isResting) {
    this.isResting = isResting;
    if (isResting) void this.context?.suspend();
    else if (!this.isMuted) void this.context?.resume();
  }

  #tone({ note, at = 0, time = 0.25, level = 0.14, wave = 'sine', slide = 0, attack = 0.006 }) {
    const { context } = this;
    const start = context.currentTime + at;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(pitch(note), start);
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(pitch(note + slide), start + time);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + time);
    oscillator.connect(gain).connect(this.output);
    oscillator.start(start);
    oscillator.stop(start + time + 0.03);
  }

  #hiss({ at = 0, time = 0.2, level = 0.1, from = 400, to = 2000, sharpness = 0.8 }) {
    const { context } = this;
    if (!this.static) {
      this.static = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = this.static.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const start = context.currentTime + at;
    const source = context.createBufferSource();
    source.buffer = this.static;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = sharpness;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + time);
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + time);
    source.connect(filter).connect(gain).connect(this.output);
    source.start(start);
    source.stop(start + time + 0.03);
  }

  #notes(notes, gap, options) {
    for (const [i, note] of notes.entries()) this.#tone({ note, at: i * gap, ...options });
  }

  play(name) {
    if (this.isMuted || this.isResting || !this.context) return;
    switch (name) {
      case 'tap': this.#tone({ note: 76, time: 0.07, level: 0.07 }); break;
      case 'tick': this.#hiss({ time: 0.03, level: 0.09, from: 3200, to: 2200, sharpness: 5 }); break; // The compass
      case 'pin': this.#tone({ note: 62, time: 0.12, level: 0.2, wave: 'triangle', slide: -7 }); this.#hiss({ time: 0.05, level: 0.1, from: 1500, to: 600 }); break;
      case 'hint': this.#notes([72, 76], 0.12, { time: 0.3, level: 0.09 }); break;
      case 'travel': this.#hiss({ time: 0.8, level: 0.07, from: 240, to: 1500 }); this.#tone({ note: 55, time: 0.8, level: 0.05, slide: 12, attack: 0.2 }); break;
      case 'card': this.#hiss({ time: 0.13, level: 0.07, from: 900, to: 3200 }); break;
      case 'stamp': // A rubber stamp: a deep thump, a slap of paper and the squeak of the spring
        this.#tone({ note: 38, time: 0.26, level: 0.5, slide: -10 });
        this.#hiss({ time: 0.07, level: 0.32, from: 700, to: 220 });
        this.#tone({ note: 88, at: 0.17, time: 0.07, level: 0.03, wave: 'triangle', slide: 5 });
        break;
      case 'round': this.#notes([67, 72, 76, 79], 0.1, { time: 0.6, level: 0.12, wave: 'triangle' }); break;
      case 'far': this.#notes([67, 69, 72], 0.12, { time: 0.4, level: 0.09 }); break;
      case 'finish': this.#notes([60, 64, 67, 72, 76, 79, 84], 0.11, { time: 0.9, level: 0.11, wave: 'triangle' }); break;
      case 'windDown': this.#notes([79, 76, 72], 0.42, { time: 1.6, level: 0.09, attack: 0.03 }); break;
      default:
    }
  }
}
