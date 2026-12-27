import { DRUMS, SCALES } from './pattern.js';

const LOOK_AHEAD_S = 0.12;
const WAKE_MS = 25;

/** Makes every sound from oscillators and noise. Nothing is recorded, loaded or sampled. */
export class Synth {
  #audio = null;
  #out = null;
  #noise = null;
  #timer = null;
  #step = 0;
  #nextAt = 0;
  #queue = [];

  get isPlaying() {
    return this.#timer !== null;
  }

  /** Browsers only allow sound to start from a tap, so call this from one. */
  #wake() {
    if (this.#audio === null) {
      this.#audio = new AudioContext();
      const limiter = this.#audio.createDynamicsCompressor();
      this.#out = this.#audio.createGain();
      this.#out.gain.value = 0.55;
      this.#out.connect(limiter).connect(this.#audio.destination);
      this.#noise = this.#audio.createBuffer(1, this.#audio.sampleRate / 2, this.#audio.sampleRate);
      const samples = this.#noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    if (this.#audio.state !== 'running') void this.#audio.resume();
  }

  /** `getState()` is read at every step, so changes are heard straight away. */
  play(getState) {
    if (this.isPlaying) return;
    this.#wake();
    this.#step = 0;
    this.#queue = [];
    this.#nextAt = this.#audio.currentTime + 0.06;
    this.#timer = setInterval(() => this.#schedule(getState), WAKE_MS);
  }

  stop() {
    clearInterval(this.#timer);
    this.#timer = null;
    this.#queue = [];
  }

  /** The step being heard now, or `null`. */
  heardStep() {
    if (!this.isPlaying) return null;
    const now = this.#audio.currentTime;
    while (this.#queue.length > 1 && this.#queue[1].at <= now) this.#queue.shift();
    return this.#queue[0]?.at <= now ? this.#queue[0].step : null;
  }

  tryDrum(row) {
    this.#wake();
    this.#drum(DRUMS[row][0], this.#audio.currentTime);
  }

  tryNote(state, row) {
    this.#wake();
    this.#note(state, row, this.#audio.currentTime);
  }

  #schedule(getState) {
    const now = this.#audio.currentTime;
    // After a long stall, carry on from here instead of playing every missed step at once.
    if (this.#nextAt < now - 0.25) this.#nextAt = now;
    while (this.#nextAt < now + LOOK_AHEAD_S) {
      const state = getState();
      const at = Math.max(this.#nextAt, now);
      state.drums.forEach((steps, row) => steps[this.#step] === '1' && this.#drum(DRUMS[row][0], at));
      state.melody.forEach((steps, row) => steps[this.#step] === '1' && this.#note(state, row, at));
      this.#queue.push({ step: this.#step, at });
      this.#step = (this.#step + 1) % 16;
      this.#nextAt += 60 / state.bpm / 4;
    }
  }

  /** A volume that jumps up and fades away. */
  #fade(at, volume, seconds) {
    const gain = this.#audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    gain.connect(this.#out);
    return gain;
  }

  #tone(at, { type = 'sine', from, to = from, volume, seconds }) {
    const oscillator = this.#audio.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(to, at + seconds * 0.7);
    oscillator.connect(this.#fade(at, volume, seconds));
    oscillator.start(at);
    oscillator.stop(at + seconds + 0.02);
  }

  #hiss(at, { filter, frequency, volume, seconds }) {
    const source = this.#audio.createBufferSource();
    source.buffer = this.#noise;
    const shape = this.#audio.createBiquadFilter();
    shape.type = filter;
    shape.frequency.value = frequency;
    source.connect(shape).connect(this.#fade(at, volume, seconds));
    source.start(at);
    source.stop(at + seconds + 0.02);
  }

  #drum(kind, at) {
    if (kind === 'kick') this.#tone(at, { from: 150, to: 45, volume: 1, seconds: 0.35 });
    else if (kind === 'tom') this.#tone(at, { from: 220, to: 95, volume: 0.7, seconds: 0.3 });
    else if (kind === 'hat') this.#hiss(at, { filter: 'highpass', frequency: 7500, volume: 0.3, seconds: 0.06 });
    else if (kind === 'snare') {
      this.#tone(at, { type: 'triangle', from: 210, to: 150, volume: 0.4, seconds: 0.12 });
      this.#hiss(at, { filter: 'highpass', frequency: 1500, volume: 0.5, seconds: 0.18 });
    } else {
      for (const delay of [0, 0.012, 0.026]) {
        this.#hiss(at + delay, { filter: 'bandpass', frequency: 1300, volume: 0.6, seconds: delay === 0.026 ? 0.16 : 0.02 });
      }
    }
  }

  #note({ scale, voice }, row, at) {
    const from = 440 * 2 ** ((SCALES[scale].notes[row] - 69) / 12);
    if (voice === 'flute') this.#tone(at, { type: 'triangle', from, volume: 0.35, seconds: 0.4 });
    else if (voice === 'robot') this.#tone(at, { type: 'square', from, volume: 0.13, seconds: 0.2 });
    else {
      this.#tone(at, { from, volume: 0.35, seconds: 0.7 });
      this.#tone(at, { from: from * 3, volume: 0.07, seconds: 0.25 });
    }
  }
}
