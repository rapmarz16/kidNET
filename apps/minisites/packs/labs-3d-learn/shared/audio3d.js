/** Every sound is made on the spot with oscillators. Nothing plays before the first touch or key. */

const MUTE_KEY = 'kidnet-labs3d-muted';
const SCALE = [0, 2, 4, 7, 9];

const MOODS = {
  space: { root: 48, wave: 'sine', every: 3.4, level: 0.05, pad: [0, 7, 14] },
  earth: { root: 43, wave: 'triangle', every: 4.2, level: 0.035, pad: [0, 7, 12] },
  calm: { root: 60, wave: 'sine', every: 3.8, level: 0.03, pad: [0, 4, 7] },
  nature: { root: 57, wave: 'sine', every: 2.8, level: 0.035, pad: [0, 7] },
  workshop: { root: 52, wave: 'triangle', every: 4.6, level: 0.024, pad: [0, 7] },
};

const readMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
};

const pitch = (note) => 440 * 2 ** ((note - 69) / 12);

export class LabAudio {
  constructor(mood = 'calm') {
    this.mood = MOODS[mood];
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
    this.output.gain.value = 0.7;
    const limiter = this.context.createDynamicsCompressor();
    this.output.connect(limiter).connect(this.context.destination);
    this.#ambience();
  }

  setMuted(isMuted) {
    this.isMuted = isMuted;
    try {
      localStorage.setItem(MUTE_KEY, isMuted ? '1' : '0');
    } catch {
      // The choice still counts until the page is closed.
    }
    if (isMuted) {
      this.output?.gain.setTargetAtTime(0, this.context.currentTime, 0.04);
      setTimeout(() => {
        if (this.isMuted) void this.context?.suspend();
      }, 260);
    } else {
      this.#start();
      this.output?.gain.setTargetAtTime(0.7, this.context.currentTime, 0.08);
      this.play('tap');
    }
  }

  /** Silence while KidNet is paused or locked. */
  rest(isResting) {
    this.isResting = isResting;
    if (isResting) void this.context?.suspend();
    else if (!this.isMuted) void this.context?.resume();
  }

  #tone({ note, at = 0, time = 0.25, level = 0.14, wave = 'sine', slide = 0, attack = 0.008 }) {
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

  #hiss({ at = 0, time = 0.4, level = 0.1, from = 400, to = 2000, sharpness = 0.8 }) {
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
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + time * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + time);
    source.connect(filter).connect(gain).connect(this.output);
    source.start(start);
    source.stop(start + time + 0.03);
  }

  /** `step` raises some sounds, so a row of blocks climbs a scale. */
  play(name, step = 0) {
    if (this.isMuted || this.isResting || this.context?.state !== 'running') return;
    const climb = SCALE[((step % 5) + 5) % 5] + 12 * (Math.floor(step / 5) % 2);
    switch (name) {
      case 'tap': return this.#tone({ note: 76, time: 0.09, level: 0.08 });
      case 'select': this.#tone({ note: 67 + climb, time: 0.16 }); return this.#tone({ note: 74 + climb, at: 0.06, time: 0.24, level: 0.1 });
      case 'place': this.#tone({ note: 55 + climb, time: 0.13, wave: 'triangle', level: 0.2, slide: 5 }); return this.#hiss({ time: 0.05, level: 0.06, from: 1800, to: 900 });
      case 'paint': return this.#hiss({ time: 0.12, level: 0.05, from: 1400 + step * 60, to: 2600 });
      case 'remove': return this.#tone({ note: 62, time: 0.16, wave: 'triangle', level: 0.15, slide: -10 });
      case 'snap': this.#tone({ note: 69, time: 0.1, wave: 'triangle', level: 0.18 }); return this.#tone({ note: 81, at: 0.04, time: 0.2, level: 0.1 });
      case 'whoosh': return this.#hiss({ time: 0.8, level: 0.07, from: 260, to: 1500 });
      case 'hint': return [72, 76].forEach((note, i) => this.#tone({ note, at: i * 0.12, time: 0.3, level: 0.09 }));
      case 'tryAgain': return [64, 62].forEach((note, i) => this.#tone({ note, at: i * 0.13, time: 0.26, level: 0.1 }));
      case 'success': return [72, 76, 79, 84].forEach((note, i) => this.#tone({ note, at: i * 0.09, time: 0.5, level: 0.12, wave: 'triangle' }));
      case 'fanfare': return [60, 67, 72, 76, 79, 84, 88].forEach((note, i) => this.#tone({ note, at: i * 0.1, time: 0.8, level: 0.11, wave: 'triangle' }));
      case 'rumble': this.#tone({ note: 26, time: 1.8, wave: 'sawtooth', level: 0.1, attack: 0.2, slide: -4 }); return this.#hiss({ time: 1.8, level: 0.16, from: 70, to: 130 });
      case 'train': return this.#hiss({ time: 0.12, level: 0.05, from: 500, to: 260, sharpness: 2 });
      case 'creak': return this.#tone({ note: 44, time: 0.35, wave: 'sawtooth', level: 0.05, slide: 4 });
      case 'splash': return this.#hiss({ time: 0.7, level: 0.12, from: 2400, to: 300 });
      case 'note': return this.#tone({ note: 60 + climb, time: 0.7, level: 0.1, wave: 'triangle' });
      default: return undefined;
    }
  }

  /** A quiet chord that breathes, with a slow chime now and then. */
  #ambience() {
    const { context, mood } = this;
    for (const [i, step] of mood.pad.entries()) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const breath = context.createOscillator();
      const depth = context.createGain();
      oscillator.type = mood.wave;
      oscillator.frequency.value = pitch(mood.root + step);
      oscillator.detune.value = i * 4 - 4;
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(mood.level * 0.4, context.currentTime, 3);
      breath.frequency.value = 0.05 + i * 0.023;
      depth.gain.value = mood.level * 0.16;
      breath.connect(depth).connect(gain.gain);
      oscillator.connect(gain).connect(this.output);
      oscillator.start();
      breath.start();
    }
    const chime = () => {
      if (!this.isMuted && context.state === 'running') {
        const note = mood.root + 24 + SCALE[Math.floor(Math.random() * 5)] + (Math.random() < 0.3 ? 12 : 0);
        this.#tone({ note, time: 2.6, level: mood.level * 0.5, attack: 0.05 });
      }
      setTimeout(chime, mood.every * (700 + Math.random() * 900));
    };
    setTimeout(chime, 2500);
  }
}
