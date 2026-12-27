import { button, choices, h } from '../shared/dom.js';
import { startStudio } from '../shared/kidnet-studio.js';
import {
  DRUMS, NOTE_COLORS, SCALES, STEPS, TEMPO, VOICES, blankPattern, isSilent, patternSvg, restorePattern, toggleStep,
} from './pattern.js';
import { Synth } from './synth.js';

const synth = new Synth();
/** Buttons by step, for the moving marker. */
const columns = Array.from({ length: STEPS }, () => []);

// --- Page ------------------------------------------------------------------------------

function grid(part, label, rows) {
  const names = rows.map(({ name }) => h('span', { class: 'name' }, name));
  const cells = rows.map(({ color }, row) =>
    Array.from({ length: STEPS }, (_, step) => {
      const cell = h('button', {
        type: 'button', class: step % 8 < 4 ? 'beat' : '', style: `--note:${color}`,
        onclick: () => {
          const state = toggleStep(app.state, part, row, step);
          commit(state);
          if (synth.isPlaying || state[part][row][step] === '0') return;
          if (part === 'drums') synth.tryDrum(row);
          else synth.tryNote(state, row);
        },
      });
      columns[step].push(cell);
      return cell;
    }));
  const element = h('div', { class: 'grid', role: 'group', 'aria-label': label }, rows.map((_, row) => [names[row], ...cells[row]]).flat());
  return { element, names, cells };
}

const melody = grid('melody', 'Melody', NOTE_COLORS.map((color) => ({ name: '', color })));
const drums = grid('drums', 'Drums', DRUMS.map(([, name, color]) => ({ name, color })));
const playButton = button('▶', 'Play', () => (synth.isPlaying ? stop() : play()), { class: 'primary' });
const tempoLabel = h('output', {});
const tempo = h('input', {
  type: 'range', min: TEMPO.min, max: TEMPO.max, step: 1,
  oninput: () => commit({ ...app.state, bpm: Number(tempo.value) }, 'bpm'),
});
const scales = choices('Notes', Object.entries(SCALES).map(([id, { label }]) => ({ id, icon: '🎵', label })), (scale) => commit({ ...app.state, scale }));
const voices = choices('Sound', Object.entries(VOICES).map(([id, label]) => ({ id, icon: { bell: '🔔', flute: '🎶', robot: '🤖' }[id], label })), (voice) => commit({ ...app.state, voice }));

document.querySelector('main').append(
  h('div', { class: 'tools' },
    playButton,
    h('label', {}, 'Speed', tempo, tempoLabel),
    button('🗑', 'Clear', () => commit({ ...app.state, drums: blankPattern().drums, melody: blankPattern().melody })),
  ),
  h('div', { class: 'tools' }, scales, voices),
  h('div', { class: 'grids' }, melody.element, drums.element),
);

// --- Playing -----------------------------------------------------------------------------

let marked = null;

function mark(step) {
  if (step === marked) return;
  if (marked !== null) for (const cell of columns[marked]) cell.classList.remove('now');
  if (step !== null) for (const cell of columns[step]) cell.classList.add('now');
  marked = step;
}

function follow() {
  mark(synth.heardStep());
  if (synth.isPlaying) requestAnimationFrame(follow);
}

function play() {
  synth.play(() => app.state);
  showPlaying();
  follow();
}

function stop() {
  synth.stop();
  mark(null);
  showPlaying();
}

function showPlaying() {
  playButton.querySelector('.icon').textContent = synth.isPlaying ? '⏹' : '▶';
  playButton.querySelector('.label').textContent = synth.isPlaying ? 'Stop' : 'Play';
}

// --- Studio --------------------------------------------------------------------------------

function show(state) {
  const names = SCALES[state.scale].names;
  melody.names.forEach((element, row) => (element.textContent = `Note ${names[row]}`));
  for (const [part, { cells, names: labels }] of Object.entries({ melody, drums })) {
    cells.forEach((row, i) =>
      row.forEach((cell, step) => {
        cell.setAttribute('aria-pressed', String(state[part][i][step] === '1'));
        cell.setAttribute('aria-label', `${labels[i].textContent}, step ${step + 1}`);
      }));
  }
  tempo.value = state.bpm;
  tempoLabel.textContent = `${state.bpm} BPM`;
  scales.choose(state.scale);
  voices.choose(state.voice);
}

function commit(state, mergeKey) {
  app.change(state, mergeKey);
  show(state);
}

const app = startStudio({
  slug: 'studio-beat-lab',
  name: 'Sound & Beat Lab',
  kinds: { beat_lab: 'My beat' },
  blank: blankPattern,
  restore: (_kind, data) => restorePattern(data),
  show,
  isEmpty: isSilent,
  picture: (state) => `data:image/svg+xml;base64,${btoa(patternSvg(state))}`,
  quiet: stop,
});
