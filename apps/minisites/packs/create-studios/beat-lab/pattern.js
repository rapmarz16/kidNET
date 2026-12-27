export const STEPS = 16;
export const DRUMS = [
  ['kick', 'Kick', '#d62f3a'], ['snare', 'Snare', '#f27a1a'], ['hat', 'Hi-hat', '#e0a100'],
  ['clap', 'Clap', '#7443bd'], ['tom', 'Tom', '#8a4b22'],
];
/** Highest note first, like on paper. MIDI note numbers. */
export const SCALES = {
  pentatonic: { label: 'Pentatonic', notes: [76, 74, 72, 69, 67, 64, 62, 60], names: ['E', 'D', 'C', 'A', 'G', 'E', 'D', 'C'] },
  major: { label: 'Major', notes: [72, 71, 69, 67, 65, 64, 62, 60], names: ['C', 'B', 'A', 'G', 'F', 'E', 'D', 'C'] },
};
export const NOTE_COLORS = ['#e85aa8', '#d62f3a', '#f27a1a', '#e0a100', '#1f8a4c', '#23b5b0', '#2456c4', '#7443bd'];
export const VOICES = { bell: 'Bells', flute: 'Flute', robot: 'Robot' };
export const TEMPO = { min: 60, max: 180 };

/** A row is a string of sixteen `0`s and `1`s. */
const EMPTY = '0'.repeat(STEPS);
const ROW = /^[01]{16}$/;

export const blankPattern = () => ({
  bpm: 110, scale: 'pentatonic', voice: 'bell', drums: DRUMS.map(() => EMPTY), melody: NOTE_COLORS.map(() => EMPTY),
});

export function restorePattern(data) {
  if (!Array.isArray(data?.drums) || !Array.isArray(data.melody)) throw new Error('Not a beat');
  const rows = (saved, count) => Array.from({ length: count }, (_, i) => (ROW.test(saved[i]) ? saved[i] : EMPTY));
  return {
    bpm: Number.isInteger(data.bpm) ? Math.min(TEMPO.max, Math.max(TEMPO.min, data.bpm)) : 110,
    scale: Object.hasOwn(SCALES, data.scale) ? data.scale : 'pentatonic',
    voice: Object.hasOwn(VOICES, data.voice) ? data.voice : 'bell',
    drums: rows(data.drums, DRUMS.length),
    melody: rows(data.melody, NOTE_COLORS.length),
  };
}

export const isSilent = ({ drums, melody }) => [...drums, ...melody].every((row) => row === EMPTY);

export function toggleStep(state, part, row, step) {
  const steps = state[part][row];
  const flipped = steps.slice(0, step) + (steps[step] === '1' ? '0' : '1') + steps.slice(step + 1);
  return { ...state, [part]: state[part].map((other, i) => (i === row ? flipped : other)) };
}

/** Plain shapes only, which is all that `/api/creations` accepts in an SVG preview. */
export function patternSvg({ drums, melody }) {
  const row = (steps, y, color) =>
    [...steps].map((step, i) =>
      `<rect x="${16 + i * 28 + Math.floor(i / 4) * 3}" y="${y}" width="24" height="19" rx="5" fill="${step === '1' ? color : '#46305c'}"/>`).join('');
  const notes = melody.map((steps, i) => row(steps, 18 + i * 24, NOTE_COLORS[i])).join('');
  const beats = drums.map((steps, i) => row(steps, 226 + i * 24, DRUMS[i][2])).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360" width="480" height="360"><rect width="480" height="360" rx="16" fill="#2b1a3d"/>${notes}${beats}</svg>`;
}
