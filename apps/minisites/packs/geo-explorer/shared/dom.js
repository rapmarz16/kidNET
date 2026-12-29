/** Element and API helpers. Text is always added as text, never as markup. */

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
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
  home: stroke('M4 12 12 5l8 7M6.500 10.500V19h11v-8.500'),
  back: stroke('M14.500 5.500 8 12l6.500 6.500', 2.5),
  time: `<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/>${stroke('M12 7.500V12l3 2')}`,
  sound: `<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/>${stroke('M15 9a4 4 0 0 1 0 6M17.500 6.500a8 8 0 0 1 0 11')}`,
  muted: `<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/>${stroke('M15.500 9.500l5 5M20.500 9.500l-5 5')}`,
  plus: stroke('M12 5v14M5 12h14', 2.6),
  minus: stroke('M5 12h14', 2.6),
  reset: stroke('M5 12a7 7 0 1 0 2.200-5.100M7 3.500v4h4'),
  close: stroke('M6.500 6.500l11 11M17.500 6.500l-11 11', 2.6),
  hint: `<path d="M12 3.500a6 6 0 0 0-3.400 10.900c.6.5.9 1.100.9 1.900h5c0-.8.3-1.400.9-1.900A6 6 0 0 0 12 3.500z" fill="currentColor"/>${stroke('M10 19.500h4')}`,
  map: stroke('M4 6.500l5-2 6 2 5-2v13l-5 2-6-2-5 2zM9 4.500v13M15 6.500v13'),
  view: `${stroke('M3 12c3-5 6-7 9-7s6 2 9 7c-3 5-6 7-9 7s-6-2-9-7z')}<circle cx="12" cy="12" r="3" fill="currentColor"/>`,
  pin: '<path d="M12 3a6.500 6.500 0 0 0-6.500 6.500C5.500 14.500 12 21 12 21s6.500-6.500 6.500-11.500A6.500 6.500 0 0 0 12 3zm0 9a2.500 2.500 0 1 1 0-5 2.500 2.500 0 0 1 0 5z" fill="currentColor"/>',
  star: '<path d="M12 3l2.700 5.700 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.500l6.300-.8z" fill="currentColor"/>',
  globe: `<circle cx="12" cy="12" r="8.500" fill="none" stroke="currentColor" stroke-width="2.2"/>${stroke('M3.500 12h17M12 3.500c-5 5-5 12 0 17M12 3.500c5 5 5 12 0 17', 1.800)}`,
  compass: `<circle cx="12" cy="12" r="8.500" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M16 8l-2.500 5.500L8 16l2.500-5.500z" fill="currentColor"/>`,
  book: stroke('M6 4h11a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6zM6 4v16M10.500 8.500h4M10.500 12h4'),
  passport: `${stroke('M6 3.500h12v17H6z')}<circle cx="12" cy="10.500" r="3.200" fill="none" stroke="currentColor" stroke-width="1.8"/>${stroke('M9.500 17h5')}`,
  dice: `${stroke('M5 5h14v14H5z')}<circle cx="9" cy="9" r="1.500" fill="currentColor"/><circle cx="15" cy="15" r="1.500" fill="currentColor"/><circle cx="12" cy="12" r="1.500" fill="currentColor"/>`,
  jump: stroke('M4 17c1-8 9-11 14-6M18 5v6h-6', 2.4),
  search: `<circle cx="10.500" cy="10.500" r="5.500" fill="none" stroke="currentColor" stroke-width="2.2"/>${stroke('M15 15l4.500 4.500')}`,
  layers: stroke('M12 4l8 4.500-8 4.500-8-4.500zM4 12.500l8 4.500 8-4.500M4 16l8 4.500 8-4.500', 1.9),
  calendar: stroke('M5 6h14v13H5zM5 10h14M9 4v4M15 4v4'),
  leaf: stroke('M6 18C5 9 10 5 19 5c0 9-4 14-12 12M6 20c1-5 4-8 8-10'),
  check: stroke('M5 12.500l4.500 4.500L19 7.500', 2.8),
};

/** One of the pack's own drawings. Never pass it anything a person typed. */
export function drawing(markup, viewBox = '0 0 24 24', label = '') {
  const holder = document.createElement('template');
  holder.innerHTML = `<svg viewBox="${viewBox}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${markup}</svg>`;
  return holder.content.firstChild;
}
export const icon = (name) => drawing(ICONS[name]);

export const button = (text, onclick, { icon: name, ...props } = {}) =>
  el('button', { type: 'button', class: 'chip', onclick, ...props }, name && icon(name), text && el('span', {}, text));

/** A button with a long name, and a short one that takes over when there is little room. */
export const shortButton = (text, short, onclick, props) => {
  const made = button('', onclick, { 'aria-label': text, ...props });
  made.append(el('span', { class: 'is-long' }, text), el('span', { class: 'is-short' }, short));
  return made;
};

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
