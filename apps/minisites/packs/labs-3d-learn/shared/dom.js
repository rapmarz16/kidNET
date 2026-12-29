/** Element and API helpers for the labs. Text is always added as text, never as markup. */

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polygon', 'polyline', 'text', 'defs']);

export function el(tag, props = {}, ...children) {
  const node = SVG_TAGS.has(tag) ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'style') node.style.cssText = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat(3).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

const stroke = (d, width = 2.2) =>
  `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ICONS = {
  home: stroke('M4 12 12 5l8 7M6.5 10.5V19h11v-8.5'),
  back: stroke('M14.5 5.5 8 12l6.5 6.5', 2.5),
  time: `<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/>${stroke('M12 7.5V12l3 2')}`,
  sound: `<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>${stroke('M15 9a4 4 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11')}`,
  muted: `<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>${stroke('M15.5 9.5l5 5M20.5 9.5l-5 5')}`,
  plus: stroke('M12 5v14M5 12h14', 2.6),
  minus: stroke('M5 12h14', 2.6),
  reset: stroke('M5 12a7 7 0 1 0 2.2-5.1M7 3.5v4h4'),
  spin: `${stroke('M20 12c0 2-3.6 3.6-8 3.6S4 14 4 12s3.6-3.6 8-3.6c2 0 3.9.3 5.3.9')}${stroke('M17.8 5.5v4h-4')}`,
  hint: `<path d="M12 3.5a6 6 0 0 0-3.4 10.9c.6.5.9 1.1.9 1.9h5c0-.8.3-1.4.9-1.9A6 6 0 0 0 12 3.5z" fill="currentColor"/>${stroke('M10 19.5h4')}`,
  star: '<path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z" fill="currentColor"/>',
  speak: `${stroke('M5 6h14v9h-7l-4 4v-4H5z')}`,
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M7 5.5h3.6v13H7zM13.4 5.5H17v13h-3.6z" fill="currentColor"/>',
  undo: stroke('M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3'),
  redo: stroke('M16 5l4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h3'),
  close: stroke('M6.5 6.5l11 11M17.5 6.5l-11 11', 2.6),
};

/** One of the pack's own drawings. Never pass it anything a person typed. */
export function drawing(markup, viewBox = '0 0 24 24', label = '') {
  const svg = el('svg', { viewBox, ...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' }) });
  svg.innerHTML = markup;
  return svg;
}
export const icon = (name) => drawing(ICONS[name]);

export const button = (text, onclick, { icon: name, ...props } = {}) =>
  el('button', { type: 'button', class: 'chip', onclick, ...props }, name && icon(name), text && el('span', {}, text));

/** Remembers which button of a group is chosen, for people and for screen readers. */
export function pressOnly(buttons, chosen) {
  for (const one of buttons) one.setAttribute('aria-pressed', String(one === chosen));
}

/** A labeled slider. `show(value)` writes the value next to the label. */
export function slider(label, { min, max, step = 1, value, show = String, onInput, ...props }) {
  const output = el('output', {}, show(value));
  const input = el('input', {
    type: 'range', min, max, step, value, 'aria-label': label, 'aria-valuetext': show(value), ...props,
    oninput: () => {
      set(Number(input.value));
      onInput(Number(input.value));
    },
  });
  const fill = (next) => input.style.setProperty('--fill', `${((next - min) / (max - min)) * 100}%`);
  const set = (next) => {
    input.value = next;
    const text = show(next);
    output.textContent = text;
    input.setAttribute('aria-valuetext', text);
    fill(next);
  };
  fill(value);
  const element = el('div', { class: 'slider' }, el('span', { class: 'slider-label' }, label, output), input);
  return { element, input, set };
}

/** A row of buttons where one is chosen. `options` are `[value, label, icon-or-emoji]`. */
export function choices(label, options, value, onChoose, className = '') {
  const buttons = options.map(([key, text, mark]) =>
    el('button', { type: 'button', class: 'chip', onclick: () => choose(key) }, mark && el('span', { class: 'chip-mark', 'aria-hidden': 'true' }, mark), el('span', {}, text)));
  const mark = (key) => pressOnly(buttons, buttons[options.findIndex(([one]) => one === key)]);
  const choose = (key) => {
    mark(key);
    onChoose(key);
  };
  mark(value);
  return { element: el('div', { class: `chips ${className}`, role: 'group', 'aria-label': label }, buttons), mark, choose, buttons };
}

export class ApiFailure extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Calls this KidNet's own API. */
export async function api(path, { method = 'GET', body, timeout = 20_000 } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      signal: AbortSignal.timeout?.(timeout),
      ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiFailure(0, 'offline', 'KidNet did not answer. Try again soon.');
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiFailure(response.status, json?.error?.code ?? 'http_error', json?.error?.message ?? 'Something went wrong. Try again soon.');
  }
  return json;
}
