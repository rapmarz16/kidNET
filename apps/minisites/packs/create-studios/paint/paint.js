import { button, canvasOf, choices, h, loadImage, palette } from '../shared/dom.js';
import { cleanMarks, drawMarks, inkPad, inkSize, trackPointer } from '../shared/ink.js';
import { showPicture, startStudio } from '../shared/kidnet-studio.js';
import { STICKERS, loadStamps, stickerSvg } from '../shared/stickers.js';
import { SIZES, blankPixels, fillArea, isPixels, paintLine, resizePixels, restorePixels } from './pixels.js';

const WIDTH = 1024;
const HEIGHT = 768;
/** Past this many numbers, older marks are baked into one picture to keep saves small and quick. */
const MAX_INK = 40_000;
const KEEP_MARKS = 40;

const stamps = await loadStamps();
let color = '#d62f3a';
let brushSize = 14;
let paintTool = 'brush';
let pixelTool = 'pencil';
let stamp = 'star';
/** Baked pictures by data URL, decoded and ready to draw. */
const bases = new Map();

// --- Page ------------------------------------------------------------------------------

const paintCanvas = canvasOf(WIDTH, HEIGHT);
const pixelCanvas = canvasOf(768, 768);
paintCanvas.setAttribute('aria-label', 'Painting canvas');
pixelCanvas.setAttribute('aria-label', 'Pixel canvas');
const paintStage = h('div', { class: 'stage' }, paintCanvas);
const pixelStage = h('div', { class: 'stage', style: '--stage-ratio:1;--stage-width:640px' }, pixelCanvas);

const modes = choices('Kind of picture', [
  { id: 'paint', icon: '🖌', label: 'Paint' },
  { id: 'pixel', icon: '👾', label: 'Pixels' },
], async (kind) => {
  await app.switchKind(kind);
  modes.choose(app.kind);
});

const stampRow = h('div', { class: 'choices', role: 'group', 'aria-label': 'Stamps', hidden: true });
for (const [key, [name]] of Object.entries(STICKERS)) {
  const element = h('button', {
    type: 'button', class: 'sticker-button', 'aria-label': name, 'aria-pressed': String(key === stamp),
    onclick: () => {
      stamp = key;
      for (const other of stampRow.children) other.setAttribute('aria-pressed', String(other === element));
    },
  });
  element.innerHTML = stickerSvg(key);
  stampRow.append(element);
}

const paintTools = choices('Painting tools', [
  { id: 'brush', icon: '🖌', label: 'Brush' },
  { id: 'eraser', icon: '🧽', label: 'Eraser' },
  { id: 'stamp', icon: '⭐', label: 'Stamp' },
], (id) => {
  paintTool = id;
  stampRow.hidden = id !== 'stamp';
});
paintTools.choose(paintTool);
const sizeSlider = h('input', {
  type: 'range', min: 2, max: 60, value: brushSize, oninput: () => (brushSize = Number(sizeSlider.value)),
});

const pixelTools = choices('Pixel tools', [
  { id: 'pencil', icon: '✏', label: 'Pencil' },
  { id: 'eraser', icon: '🧽', label: 'Eraser' },
  { id: 'fill', icon: '🪣', label: 'Fill' },
], (id) => (pixelTool = id));
pixelTools.choose(pixelTool);
const gridSizes = choices('Grid size', SIZES.map((size) => ({ id: size, icon: '▦', label: `${size} × ${size}` })), (size) => {
  if (size === app.state.size) return;
  commitPixels(resizePixels(app.state, size));
});

const colors = palette((picked) => {
  color = picked;
  if (paintTool !== 'brush') {
    paintTool = 'brush';
    paintTools.choose('brush');
    stampRow.hidden = true;
  }
  if (pixelTool === 'eraser') {
    pixelTool = 'pencil';
    pixelTools.choose('pencil');
  }
});
colors.choose(color);

const clear = button('🗑', 'Clear', () => {
  if (app.kind === 'pixel') commitPixels(blankPixels(app.state.size));
  else commitPaint({ base: null, marks: [] });
});
const paintRow = h('div', { class: 'tools' }, paintTools, h('label', {}, 'Size', sizeSlider), stampRow);
const pixelRow = h('div', { class: 'tools' }, pixelTools, gridSizes);
document.querySelector('main').append(
  h('div', { class: 'tools' }, modes, colors, clear), paintRow, pixelRow, paintStage, pixelStage,
);

// --- Painting --------------------------------------------------------------------------

function drawPaint(canvas, { base, marks }) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, WIDTH, HEIGHT);
  if (base !== null) context.drawImage(bases.get(base), 0, 0);
  drawMarks(context, marks, stamps);
}

function commitPaint(state) {
  drawPaint(paintCanvas, state);
  app.change(state);
}

/** Undo still works across this, because the earlier states keep their own marks. */
function bake(state) {
  if (inkSize(state.marks) <= MAX_INK) return state;
  const canvas = canvasOf(WIDTH, HEIGHT);
  drawPaint(canvas, { base: state.base, marks: state.marks.slice(0, -KEEP_MARKS) });
  const base = canvas.toDataURL('image/png');
  bases.set(base, canvas);
  return { base, marks: state.marks.slice(-KEEP_MARKS) };
}

inkPad(paintCanvas, {
  stamps,
  tool: () => {
    if (paintTool === 'stamp') return { t: 'stamp', k: stamp, s: 60 + brushSize * 4 };
    return paintTool === 'eraser' ? { t: 'erase', w: brushSize * 1.5 } : { t: 'pen', c: color, w: brushSize };
  },
  commit: (mark) => commitPaint(bake({ base: app.state.base, marks: [...app.state.marks, mark] })),
});

// --- Pixels ----------------------------------------------------------------------------

function drawPixels(canvas, { size, cells }, hasGrid) {
  const context = canvas.getContext('2d');
  const cell = canvas.width / size;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  cells.forEach((fill, i) => {
    if (fill === null) return;
    context.fillStyle = fill;
    context.fillRect((i % size) * cell, Math.floor(i / size) * cell, cell, cell);
  });
  if (!hasGrid) return;
  context.fillStyle = 'rgb(29 43 54 / 18%)';
  for (let i = 1; i < size; i++) {
    context.fillRect(i * cell - 0.5, 0, 1, canvas.height);
    context.fillRect(0, i * cell - 0.5, canvas.width, 1);
  }
}

function commitPixels(state) {
  drawPixels(pixelCanvas, state, true);
  gridSizes.choose(state.size);
  app.change(state);
}

let draft = null;
let lastCell = null;
const cellAt = (x, y) => {
  const at = (value) => Math.min(draft.size - 1, Math.max(0, Math.floor((value / pixelCanvas.width) * draft.size)));
  return [at(x), at(y)];
};
trackPointer(pixelCanvas, {
  start(x, y) {
    draft = { size: app.state.size, cells: [...app.state.cells] };
    lastCell = cellAt(x, y);
    if (pixelTool === 'fill') fillArea(draft.cells, draft.size, lastCell, color);
    else paintLine(draft.cells, draft.size, lastCell, lastCell, pixelTool === 'eraser' ? null : color);
    drawPixels(pixelCanvas, draft, true);
  },
  move(x, y) {
    if (pixelTool === 'fill') return;
    const next = cellAt(x, y);
    paintLine(draft.cells, draft.size, lastCell, next, pixelTool === 'eraser' ? null : color);
    lastCell = next;
    drawPixels(pixelCanvas, draft, true);
  },
  end() {
    if (draft.cells.some((cell, i) => cell !== app.state.cells[i])) commitPixels(draft);
  },
});

// --- Studio ----------------------------------------------------------------------------

/** A finished picture on white, `width` pixels wide. */
function render(state, kind, width) {
  const canvas = canvasOf(width, kind === 'pixel' ? width : (width * HEIGHT) / WIDTH);
  if (kind === 'pixel') {
    drawPixels(canvas, state, false);
    return canvas;
  }
  const full = canvasOf(WIDTH, HEIGHT);
  drawPaint(full, state);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(full, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const app = startStudio({
  slug: 'studio-paint',
  name: 'Paint & Pixel Studio',
  kinds: { paint: 'My painting', pixel: 'My pixel art' },
  sharedKinds: ['pixel'],
  canOpen: (kind, data) => (kind === 'pixel' ? isPixels(data) : !data?.app),
  blank: (kind) => (kind === 'pixel' ? blankPixels() : { base: null, marks: [] }),
  async restore(kind, data) {
    if (kind === 'pixel') return restorePixels(data);
    let base = null;
    if (typeof data?.base === 'string' && data.base.startsWith('data:image/png;base64,')) {
      base = data.base;
      bases.set(base, await loadImage(base));
    }
    return { base, marks: cleanMarks(data?.marks) };
  },
  show(state, kind) {
    modes.choose(kind);
    const isPixel = kind === 'pixel';
    paintRow.hidden = paintStage.hidden = isPixel;
    pixelRow.hidden = pixelStage.hidden = !isPixel;
    if (isPixel) {
      drawPixels(pixelCanvas, state, true);
      gridSizes.choose(state.size);
    } else drawPaint(paintCanvas, state);
  },
  isEmpty: (state, kind) =>
    kind === 'pixel' ? state.cells.every((cell) => cell === null) : state.base === null && state.marks.length === 0,
  picture: (state, kind) => render(state, kind, kind === 'pixel' ? 384 : 480).toDataURL('image/png'),
  exportWork: (state, kind, title) => showPicture(render(state, kind, 1024), title),
});
