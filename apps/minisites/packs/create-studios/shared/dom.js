/** Builds an element. `onclick` and friends are listeners; `false`, `null` and `undefined` are left out. */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'value') element.value = value;
    else element.setAttribute(name, value === true ? '' : String(value));
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

/** A button with a picture for children who do not read yet, and a word for everyone else. */
export function button(icon, label, onclick, props = {}) {
  return h('button', { type: 'button', onclick, ...props }, h('span', { class: 'icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'label' }, label));
}

/** Buttons of which one is chosen. Returns the group with a `choose(id)` method. */
export function choices(label, options, onpick, props = {}) {
  const group = h('div', { class: 'choices', role: 'group', 'aria-label': label, ...props });
  const buttons = new Map();
  for (const option of options) {
    const element = button(option.icon, option.label, () => {
      group.choose(option.id);
      onpick(option.id);
    });
    buttons.set(option.id, element);
    group.append(element);
  }
  group.choose = (id) => {
    for (const [key, element] of buttons) element.setAttribute('aria-pressed', String(key === id));
  };
  return group;
}

export const COLORS = [
  ['#1d2b36', 'Ink'], ['#7a8791', 'Grey'], ['#ffffff', 'White'], ['#8a4b22', 'Brown'],
  ['#d62f3a', 'Red'], ['#f27a1a', 'Orange'], ['#ffc928', 'Yellow'], ['#7fc13d', 'Lime'],
  ['#1f8a4c', 'Green'], ['#23b5b0', 'Teal'], ['#4fb3f2', 'Sky'], ['#2456c4', 'Blue'],
  ['#7443bd', 'Purple'], ['#e85aa8', 'Pink'], ['#f7c9a3', 'Peach'], ['#a9683c', 'Tan'],
];

export function palette(onpick, colors = COLORS, label = 'Colors') {
  const group = h('div', { class: 'palette', role: 'group', 'aria-label': label });
  const buttons = new Map();
  for (const [color, name] of colors) {
    const element = h('button', {
      type: 'button',
      class: 'swatch',
      style: `background:${color}`,
      'aria-label': name,
      onclick: () => {
        group.choose(color);
        onpick(color);
      },
    });
    buttons.set(color, element);
    group.append(element);
  }
  group.choose = (color) => {
    for (const [key, element] of buttons) element.setAttribute('aria-pressed', String(key === color));
  };
  return group;
}

/** A `<dialog>` that removes itself. Browser pop-ups such as `confirm` do not work in KidNet's sandbox. */
export function openDialog(title, ...content) {
  const dialog = h(
    'dialog',
    { 'aria-label': title, onclose: () => dialog.remove() },
    h('header', {}, h('h2', {}, title), button('✕', 'Close', () => dialog.close(), { class: 'close' })),
    ...content,
  );
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export function ask(question, yes, no = 'Go back') {
  return new Promise((resolve) => {
    const answer = (value) => () => {
      resolve(value);
      dialog.close();
    };
    const dialog = openDialog(
      question,
      h('div', { class: 'row' }, button('↩', no, answer(false)), button('✓', yes, answer(true), { class: 'primary' })),
    );
    dialog.addEventListener('close', () => resolve(false));
  });
}

export function canvasOf(width, height) {
  return h('canvas', { width, height });
}

/** Text that is safe between tags and inside quoted attributes, in both HTML and SVG. */
export function escapeXml(text) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(text)
    // Characters that XML forbids would make the whole picture fail to load.
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Surrogate}/gu, '')
    .replace(/[&<>"']/g, (char) => entities[char]);
}

export async function loadImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

export function svgImage(svg) {
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}
