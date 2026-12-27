import { button, canvasOf, choices, h, palette } from '../shared/dom.js';
import { cleanMarks, drawMarks, inkPad, inkSize } from '../shared/ink.js';
import { showPicture, startStudio } from '../shared/kidnet-studio.js';

const WIDTH = 640;
const HEIGHT = 480;
const MAX_FRAMES = 60;
/** Keeps a full flipbook small enough to save. */
const MAX_INK = 120_000;
const NO_STAMPS = new Map();

let index = 0;
let color = '#1d2b36';
let brushSize = 8;
let tool = 'pen';
let hasOnion = true;
let playTimer = null;

const blankFrame = () => ({ marks: [] });

// --- Page ------------------------------------------------------------------------------

const onionCanvas = canvasOf(WIDTH, HEIGHT);
onionCanvas.className = 'onion';
const canvas = canvasOf(WIDTH, HEIGHT);
canvas.setAttribute('aria-label', 'Drawing for this frame');
const strip = h('div', { class: 'strip', role: 'group', 'aria-label': 'Frames' });

const tools = choices('Drawing tools', [
  { id: 'pen', icon: '✏', label: 'Pen' },
  { id: 'erase', icon: '🧽', label: 'Eraser' },
], (id) => (tool = id));
tools.choose(tool);
const colors = palette((picked) => {
  color = picked;
  tool = 'pen';
  tools.choose(tool);
});
colors.choose(color);
const sizeSlider = h('input', { type: 'range', min: 2, max: 40, value: brushSize, oninput: () => (brushSize = Number(sizeSlider.value)) });
const fpsLabel = h('output', {});
const fpsSlider = h('input', {
  type: 'range', min: 2, max: 12, step: 1,
  oninput: () => {
    app.change({ ...app.state, fps: Number(fpsSlider.value) }, 'fps');
    showSpeed(app.state);
  },
});
const playButton = button('▶', 'Play', () => (playTimer === null ? play() : stop()));
const onionButton = button('🧅', 'See last frame', () => {
  hasOnion = !hasOnion;
  onionButton.setAttribute('aria-pressed', String(hasOnion));
  drawFrame(app.state);
}, { 'aria-pressed': 'true' });
const addButton = button('➕', 'Add frame', () => insertFrame(blankFrame()));
const copyButton = button('⧉', 'Copy frame', () => insertFrame(app.state.frames[index]));
const deleteButton = button('🗑', 'Delete frame', () => {
  stop();
  const frames = app.state.frames.filter((_, i) => i !== index);
  commit({ ...app.state, frames: frames.length > 0 ? frames : [blankFrame()] });
});
const earlierButton = button('⬅', 'Move earlier', () => moveFrame(-1));
const laterButton = button('➡', 'Move later', () => moveFrame(1));

document.querySelector('main').append(
  h('div', { class: 'tools' }, tools, h('label', {}, 'Size', sizeSlider), colors),
  h('div', { class: 'stage', style: '--stage-width:800px' }, onionCanvas, canvas),
  h('div', { class: 'tools' }, playButton, h('label', {}, 'Speed', fpsSlider, fpsLabel), onionButton),
  strip,
  h('div', { class: 'tools' }, addButton, copyButton, earlierButton, laterButton, deleteButton),
);

// --- Drawing ---------------------------------------------------------------------------

function paint(target, frame) {
  const context = target.getContext('2d');
  context.clearRect(0, 0, WIDTH, HEIGHT);
  if (frame) drawMarks(context, frame.marks, NO_STAMPS);
}

function drawFrame(state) {
  paint(canvas, state.frames[index]);
  paint(onionCanvas, hasOnion && playTimer === null ? state.frames[index - 1] : null);
}

function onWhite(frame, width, height) {
  const full = canvasOf(WIDTH, HEIGHT);
  paint(full, frame);
  const result = canvasOf(width, height);
  const context = result.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(full, 0, 0, width, height);
  return result;
}

/** Frames never change once made, so each needs only one small picture. */
const smallPictures = new WeakMap();
function smallPicture(frame) {
  if (!smallPictures.has(frame)) smallPictures.set(frame, onWhite(frame, 128, 96));
  return smallPictures.get(frame);
}

function showStrip({ frames }) {
  strip.replaceChildren(...frames.map((frame, i) => {
    const picture = canvasOf(128, 96);
    picture.getContext('2d').drawImage(smallPicture(frame), 0, 0);
    return h('button', {
      type: 'button', 'aria-label': `Frame ${i + 1}`, 'aria-current': String(i === index),
      onclick: () => {
        stop();
        index = i;
        showAll(app.state);
      },
    }, picture, h('span', { class: 'number', 'aria-hidden': 'true' }, String(i + 1)));
  }));
  strip.children[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  addButton.disabled = copyButton.disabled = frames.length >= MAX_FRAMES;
  earlierButton.disabled = index === 0;
  laterButton.disabled = index === frames.length - 1;
}

function showSpeed({ fps }) {
  fpsSlider.value = fps;
  fpsLabel.textContent = `${fps} a second`;
}

function showAll(state) {
  index = Math.min(index, state.frames.length - 1);
  drawFrame(state);
  showStrip(state);
  showSpeed(state);
}

function commit(state) {
  app.change(state);
  showAll(state);
}

const totalInk = (frames) => frames.reduce((sum, { marks }) => sum + inkSize(marks), 0);

function insertFrame(frame) {
  stop();
  const { frames } = app.state;
  if (totalInk([...frames, frame]) > MAX_INK) return app.toast('This flipbook is full. Time to start another!');
  index++;
  // A new object, so that the copy is a frame of its own.
  commit({ ...app.state, frames: frames.toSpliced(index, 0, { ...frame }) });
}

function moveFrame(by) {
  stop();
  const frames = [...app.state.frames];
  const [frame] = frames.splice(index, 1);
  index += by;
  frames.splice(index, 0, frame);
  commit({ ...app.state, frames });
}

inkPad(canvas, {
  stamps: NO_STAMPS,
  tool: () => {
    if (playTimer !== null) stop();
    if (totalInk(app.state.frames) > MAX_INK) {
      app.toast('This flipbook is full. Time to start another!');
      return null;
    }
    return tool === 'erase' ? { t: 'erase', w: brushSize * 1.5 } : { t: 'pen', c: color, w: brushSize };
  },
  commit: (mark) => {
    const { frames } = app.state;
    commit({ ...app.state, frames: frames.with(index, { marks: [...frames[index].marks, mark] }) });
  },
});

// --- Playing ---------------------------------------------------------------------------

function play() {
  let shown = 0;
  const next = () => {
    const { frames, fps } = app.state;
    paint(canvas, frames[shown % frames.length]);
    shown++;
    playTimer = setTimeout(next, 1000 / fps);
  };
  next();
  paint(onionCanvas, null);
  showPlaying();
}

function stop() {
  if (playTimer === null) return;
  clearTimeout(playTimer);
  playTimer = null;
  showPlaying();
  drawFrame(app.state);
}

function showPlaying() {
  const isPlaying = playTimer !== null;
  playButton.querySelector('.icon').textContent = isPlaying ? '⏸' : '▶';
  playButton.querySelector('.label').textContent = isPlaying ? 'Pause' : 'Play';
}

/** Every frame on one page, in reading order. */
function frameSheet({ frames }) {
  const columns = Math.ceil(Math.sqrt(frames.length));
  const gap = 8;
  const sheet = canvasOf(columns * (320 + gap) + gap, Math.ceil(frames.length / columns) * (240 + gap) + gap);
  const context = sheet.getContext('2d');
  context.fillStyle = '#c3d1d6';
  context.fillRect(0, 0, sheet.width, sheet.height);
  frames.forEach((frame, i) => {
    const x = gap + (i % columns) * (320 + gap);
    const y = gap + Math.floor(i / columns) * (240 + gap);
    context.drawImage(onWhite(frame, 320, 240), x, y);
  });
  return sheet;
}

const app = startStudio({
  slug: 'studio-flipbook',
  name: 'Flipbook Animator',
  kinds: { flipbook: 'My flipbook' },
  blank: () => ({ fps: 6, frames: [blankFrame()] }),
  restore(_kind, data) {
    if (!Array.isArray(data?.frames) || data.frames.length === 0) throw new Error('Not a flipbook');
    const fps = Number.isInteger(data.fps) ? Math.min(12, Math.max(2, data.fps)) : 6;
    index = 0;
    return { fps, frames: data.frames.slice(0, MAX_FRAMES).map((frame) => ({ marks: cleanMarks(frame?.marks) })) };
  },
  show: showAll,
  isEmpty: ({ frames }) => frames.every(({ marks }) => marks.length === 0),
  picture: ({ frames }) => onWhite(frames.find(({ marks }) => marks.length > 0) ?? frames[0], 480, 360).toDataURL('image/png'),
  exportWork: (state, _kind, title) => showPicture(frameSheet(state), title),
  quiet: stop,
});
