import { button, canvasOf, choices, h, palette, svgImage } from '../shared/dom.js';
import { showPicture, startStudio } from '../shared/kidnet-studio.js';
import { STICKERS, stickerSvg } from '../shared/stickers.js';
import { BUBBLES, LAYOUTS, MAX_ITEMS, PAGE, TONES, blankComic, comicSvg, panelBoxes, restoreComic } from './page.js';

let selected = { panel: 0, item: null };

// --- Page ------------------------------------------------------------------------------

const stage = h('div', {
  class: 'stage', tabindex: 0, role: 'application',
  'aria-label': 'Comic page. Arrow keys move the chosen sticker or bubble, and Delete removes it.',
});
const layouts = choices('Panels', Object.keys(LAYOUTS).map((count) => ({ id: Number(count), icon: '▦', label: `${count} panels` })), (layout) => {
  selected = { panel: Math.min(selected.panel, layout - 1), item: null };
  commit({ ...app.state, layout });
});
const tones = palette((tone) => commit(withPanel({ tone })), TONES, 'Background');
tones.classList.add('tones');
const caption = h('input', {
  class: 'panel-text', maxlength: 100, placeholder: 'Meanwhile…',
  oninput: () => commit(withPanel({ caption: caption.value }), `caption-${selected.panel}`),
});
const words = h('input', {
  class: 'panel-text', maxlength: 120, placeholder: 'What do they say?',
  oninput: () => commit(withItem({ text: words.value }), `words-${selected.panel}-${selected.item}`),
});
const wordsLabel = h('label', {}, 'Bubble words', words);

const bubbles = h('div', { class: 'choices', role: 'group', 'aria-label': 'Add a bubble' },
  Object.entries(BUBBLES).map(([shape, label]) =>
    button({ speech: '💬', think: '💭', shout: '💥' }[shape], label, () => {
      addItem({ type: 'bubble', shape, text: '', x: 0.5, y: 0.25, size: 0.45 });
      words.focus();
    })));
const stickers = h('div', { class: 'choices stickers', role: 'group', 'aria-label': 'Add a sticker' },
  Object.entries(STICKERS).map(([key, [name]]) => {
    const element = h('button', {
      type: 'button', class: 'sticker-button', 'aria-label': name,
      onclick: () => addItem({ type: 'sticker', key, flip: false, x: 0.5, y: 0.62, size: 0.5 }),
    });
    element.innerHTML = stickerSvg(key);
    return element;
  }));

const flipButton = button('⇋', 'Flip', () => commit(withItem({ flip: !chosen().flip })));
const itemTools = h('div', { class: 'choices', role: 'group', 'aria-label': 'Chosen thing' },
  button('➕', 'Bigger', () => resize(1.2)),
  button('➖', 'Smaller', () => resize(1 / 1.2)),
  flipButton,
  button('⬆', 'To front', () => {
    const { items } = app.state.panels[selected.panel];
    const reordered = [...items.filter((_, i) => i !== selected.item), chosen()];
    selected = { ...selected, item: reordered.length - 1 };
    commit(withPanel({ items: reordered }));
  }),
  button('🗑', 'Remove', () => removeItem()),
);

document.querySelector('main').append(
  h('div', { class: 'tools' }, layouts, tones),
  h('div', { class: 'tools' }, bubbles, h('label', {}, 'Caption', caption), wordsLabel),
  stage,
  h('div', { class: 'tools' }, itemTools),
  h('div', { class: 'tools' }, stickers),
);

// --- Changing the comic ------------------------------------------------------------------

const chosen = () => app.state.panels[selected.panel].items[selected.item];

function withPanel(fields) {
  return { ...app.state, panels: app.state.panels.with(selected.panel, { ...app.state.panels[selected.panel], ...fields }) };
}

function withItem(fields) {
  return withPanel({ items: app.state.panels[selected.panel].items.with(selected.item, { ...chosen(), ...fields }) });
}

function commit(state, mergeKey) {
  app.change(state, mergeKey);
  show(state);
}

function addItem(item) {
  const { items } = app.state.panels[selected.panel];
  if (items.length >= MAX_ITEMS) return app.toast('This panel is full!');
  selected = { ...selected, item: items.length };
  commit(withPanel({ items: [...items, item] }));
}

function removeItem() {
  const items = app.state.panels[selected.panel].items.filter((_, i) => i !== selected.item);
  selected = { ...selected, item: null };
  commit(withPanel({ items }));
}

function resize(factor) {
  commit(withItem({ size: Math.min(1.5, Math.max(0.1, chosen().size * factor)) }));
}

function show(state) {
  if (selected.panel >= state.layout) selected = { panel: 0, item: null };
  const panel = state.panels[selected.panel];
  const item = panel.items[selected.item] ?? null;
  if (item === null) selected = { ...selected, item: null };
  stage.innerHTML = comicSvg(state, selected);
  layouts.choose(state.layout);
  tones.choose(panel.tone);
  // Writing the same text back would move the typing cursor.
  if (caption.value !== panel.caption) caption.value = panel.caption;
  wordsLabel.hidden = item?.type !== 'bubble';
  if (item?.type === 'bubble' && words.value !== item.text) words.value = item.text;
  itemTools.hidden = item === null;
  flipButton.hidden = item?.type !== 'sticker';
}

// --- Dragging ----------------------------------------------------------------------------

let drag = null;
const pagePoint = (event) => {
  const box = stage.querySelector('svg').getBoundingClientRect();
  return [((event.clientX - box.left) / box.width) * PAGE.width, ((event.clientY - box.top) / box.height) * PAGE.height];
};

stage.addEventListener('pointerdown', (event) => {
  if (drag || event.button !== 0) return;
  const panel = event.target.closest('[data-panel]');
  if (!panel) return;
  const item = event.target.closest('[data-item]');
  selected = { panel: Number(panel.dataset.panel), item: item ? Number(item.dataset.item) : null };
  show(app.state);
  if (selected.item === null) return;
  const [x, y] = pagePoint(event);
  drag = { pointer: event.pointerId, x, y, from: chosen(), state: null };
  // The stage outlives every redraw, unlike the shape that was touched.
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener('pointermove', (event) => {
  if (event.pointerId !== drag?.pointer) return;
  const [x, y] = pagePoint(event);
  const { width, height } = panelBoxes(app.state.layout)[selected.panel];
  const inside = (value) => Math.min(1, Math.max(0, value));
  drag.state = withItem({ x: inside(drag.from.x + (x - drag.x) / width), y: inside(drag.from.y + (y - drag.y) / height) });
  stage.innerHTML = comicSvg(drag.state, selected);
});
for (const type of ['pointerup', 'pointercancel']) {
  stage.addEventListener(type, (event) => {
    if (event.pointerId !== drag?.pointer) return;
    const { state } = drag;
    drag = null;
    if (state) commit(state);
  });
}
stage.addEventListener('keydown', (event) => {
  if (selected.item === null) return;
  const step = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[event.key];
  if (step) {
    const { x, y } = chosen();
    commit(withItem({ x: Math.min(1, Math.max(0, x + step[0])), y: Math.min(1, Math.max(0, y + step[1])) }), 'nudge');
  } else if (event.key === 'Delete' || event.key === 'Backspace') removeItem();
  else return;
  event.preventDefault();
});

// --- Studio --------------------------------------------------------------------------------

async function render(state, width) {
  const canvas = canvasOf(width, (width * PAGE.height) / PAGE.width);
  canvas.getContext('2d').drawImage(await svgImage(comicSvg(state)), 0, 0, canvas.width, canvas.height);
  return canvas;
}

const app = startStudio({
  slug: 'studio-comic',
  name: 'Comic Maker',
  kinds: { comic: 'My comic' },
  blank: blankComic,
  restore: (_kind, data) => restoreComic(data),
  show(state) {
    drag = null;
    show(state);
  },
  isEmpty: ({ panels }) => panels.every(({ caption: text, items }) => text === '' && items.length === 0),
  picture: async (state) => (await render(state, 480)).toDataURL('image/png'),
  exportWork: async (state, _kind, title) => showPicture(await render(state, 1440), title),
});
