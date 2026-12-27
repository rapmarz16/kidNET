/**
 * What every Explore Wing site shares: the KidNet bar, the live session, and a few small helpers.
 * Pack pages run in a sandbox without forms, pop-ups or browser dialogs, so buttons do all the work.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set([
  'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polygon', 'polyline', 'text', 'defs', 'clipPath',
]);

/** Builds an element. Children are added as text, never as markup. */
export function el(tag, props = {}, ...children) {
  const node = SVG_TAGS.has(tag) ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'style') node.style.cssText = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

/** Turns one of the pack's own drawings into an element. Never pass it anything a person typed. */
export function drawing(markup, viewBox, label) {
  const svg = el('svg', { viewBox, ...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' }) });
  svg.innerHTML = markup;
  return svg;
}

export const byId = (id) => document.getElementById(id);

export class ApiFailure extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Calls this KidNet's own API. */
export async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiFailure(0, 'offline', 'KidNet did not answer. Try again soon.');
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiFailure(
      response.status,
      json?.error?.code ?? 'http_error',
      json?.error?.message ?? 'Something went wrong. Try again soon.',
    );
  }
  return json;
}

// --- Messages ------------------------------------------------------------------------

let toastTimer;

export function toast(message) {
  let region = byId('kn-toast');
  if (!region) {
    region = el('div', { id: 'kn-toast', role: 'status' });
    document.body.append(region);
  }
  region.replaceChildren(el('span', {}, message));
  region.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => region.classList.remove('is-visible'), 5000);
}

// --- Links to the encyclopedia -------------------------------------------------------

/** A search in the local encyclopedia. If there is none to open, the child stays here and is told so. */
export function lookUp(term, label = `Look up “${term}”`) {
  return el(
    'a',
    {
      class: 'kn-lookup',
      href: `/kiwix/search?pattern=${encodeURIComponent(term)}`,
      onclick: (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        void openLookup(event.currentTarget.getAttribute('href'));
      },
    },
    label,
  );
}

async function openLookup(path) {
  try {
    // The search page opens even with no books behind it, so first ask what this child can read.
    const [library, response] = await Promise.all([
      api('/api/catalog?runtime=zim_archive'),
      fetch(path, { credentials: 'same-origin' }),
    ]);
    if (library.total > 0 && response.ok) {
      location.assign(path);
      return;
    }
  } catch {
    // The same answer as a library that is not there.
  }
  toast('The encyclopedia is not open right now. There is still plenty to explore here!');
}

// --- Session -------------------------------------------------------------------------

const REST_COPY = {
  paused: ['KidNet is paused', 'Ask a grown-up when it starts again.'],
  locked_schedule: ['KidNet is asleep', 'See you when it wakes up!'],
  locked_quota: ['That’s all for now', 'Your time is up. See you next time!'],
};
const WIND_DOWN_COPY = {
  '10m': ['10 minutes left. Time to finish what you’re doing.', 'A little while left. Time to finish what you’re doing.'],
  '5m': ['5 minutes left. Start wrapping up.', 'Nearly time to stop. Start wrapping up.'],
  '1m': ['1 minute left. Say goodbye for now!', 'Just a moment left. Say goodbye for now!'],
  grace_2m: ['Time is up. See you next time!', 'Time is up. See you next time!'],
};
const ACTIVITY_THROTTLE_MS = 5000;
const RECONNECT_MS = 2000;
const SESSION_ENDED = 4401;

export function socketUrl(path) {
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${path}`;
}

function connectSession({ onMessage, onEnded, getItemId }) {
  let socket;
  let heartbeat;
  let isActive = true;
  let lastActivity = -Infinity;
  const send = (message) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };
  const beat = () => {
    const itemId = getItemId();
    if (itemId === null) return;
    send({ type: 'heartbeat', wing: 'explore', itemId, active: isActive });
    isActive = false;
  };
  const connect = () => {
    socket = new WebSocket(socketUrl('/ws/session'));
    socket.addEventListener('message', ({ data }) => {
      let message;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      if (message.type === 'welcome') {
        clearInterval(heartbeat);
        heartbeat = setInterval(beat, message.heartbeatIntervalMs);
        beat();
      }
      onMessage(message);
    });
    socket.addEventListener('close', ({ code }) => {
      clearInterval(heartbeat);
      if (code === SESSION_ENDED) onEnded();
      else setTimeout(connect, RECONNECT_MS);
    });
  };
  const onActivity = () => {
    isActive = true;
    const now = performance.now();
    if (now - lastActivity < ACTIVITY_THROTTLE_MS) return;
    lastActivity = now;
    send({ type: 'activity' });
  };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchmove']) {
    addEventListener(type, onActivity, { passive: true, capture: true });
  }
  connect();
  return { beat };
}

// --- The KidNet bar ------------------------------------------------------------------

const ICONS = {
  home: '<path d="M4 12 12 5l8 7M6.5 10.5V19h11v-8.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  surprise: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" fill="currentColor"/><circle cx="19" cy="18.5" r="1.8" fill="currentColor"/>',
  time: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
};
const icon = (name) => drawing(ICONS[name], '0 0 24 24');

/** Mirrors the portal's rules for what a catalog tile opens. */
function launchPath(item) {
  if (item.itemType === 'story_book') return `/story/${encodeURIComponent(item.slug)}`;
  if (item.zimId) return `/kiwix/content/${encodeURIComponent(item.zimId)}/`;
  return `/apps/${encodeURIComponent(item.slug)}/`;
}

async function surprise(currentSlug, button) {
  button.disabled = true;
  try {
    let item = await api('/api/catalog/surprise');
    for (let i = 0; i < 4 && item.slug === currentSlug; i++) item = await api('/api/catalog/surprise');
    if (item.slug === currentSlug) toast('This is the only surprise today. Lucky it is a good one!');
    else location.assign(launchPath(item));
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
}

function showRest(status) {
  byId('kn-rest')?.remove();
  const copy = REST_COPY[status];
  document.body.classList.toggle('kn-resting', Boolean(copy));
  if (!copy) return;
  const home = el('a', { class: 'kn-button', href: '/' }, 'Go to KidNet Home');
  document.body.append(
    el(
      'div',
      { id: 'kn-rest', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'kn-rest-title' },
      drawing(
        '<circle cx="60" cy="40" r="26" fill="#ffe9a8"/><circle cx="71" cy="32" r="23" fill="#1c2c46"/>' +
          '<path d="M18 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM100 54l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#fff4cf"/>',
        '0 0 120 80',
      ),
      el('h2', { id: 'kn-rest-title' }, copy[0]),
      el('p', {}, copy[1]),
      home,
    ),
  );
  home.focus();
}

/**
 * Adds the KidNet bar and joins the live session.
 * Resolves with what this child may open in the Explore Wing, or an empty list if that is unknown.
 */
export async function startExplore({ slug, title }) {
  let hideDigits = false;
  let itemId = null;

  const surpriseButton = el(
    'button',
    { type: 'button', class: 'kn-surprise', onclick: () => void surprise(slug, surpriseButton) },
    icon('surprise'),
    el('span', {}, 'Surprise Me!'),
  );
  const time = el('span', { class: 'kn-time', hidden: true });
  const banner = el('div', { class: 'kn-banner', role: 'status' });
  document.body.prepend(
    el(
      'header',
      { class: 'kn-bar' },
      el('a', { class: 'kn-link', href: '/', 'aria-label': 'Home' }, icon('home'), el('span', {}, 'Home')),
      el(
        'a',
        { class: 'kn-link', href: '/wing/explore', 'aria-label': 'Back to Explore Wing' },
        icon('back'),
        el('span', {}, 'Back to Explore Wing'),
      ),
      el('span', { class: 'kn-title' }, title),
      time,
      surpriseButton,
    ),
    banner,
  );

  const showTime = ({ remainingTotal, wingRemaining }) => {
    const limits = [remainingTotal, wingRemaining.explore].filter((seconds) => typeof seconds === 'number');
    time.hidden = limits.length === 0 || hideDigits;
    if (!time.hidden) time.replaceChildren(icon('time'), `${Math.ceil(Math.min(...limits) / 60)} min`, el('span', {}, ' left'));
  };
  let lastTick = null;
  const session = connectSession({
    getItemId: () => itemId,
    onEnded: () => location.assign('/'),
    onMessage: (message) => {
      if (message.type === 'quota_tick') showTime((lastTick = message));
      if (message.type === 'wind_down') {
        const copy = WIND_DOWN_COPY[message.level];
        banner.replaceChildren(copy ? copy[hideDigits ? 1 : 0] : '');
      }
      if (message.type === 'state_change') {
        banner.replaceChildren();
        showRest(message.status);
      }
    },
  });

  const [me, catalog] = await Promise.all([
    api('/api/session/me').catch(() => null),
    api('/api/catalog?wing=explore').catch(() => null),
  ]);
  if (me) {
    hideDigits = me.accessibility.hideTimerDigits;
    document.body.classList.toggle('kn-dyslexia', me.accessibility.dyslexiaFont);
    if (lastTick) showTime(lastTick);
  }
  const items = catalog?.items ?? [];
  itemId = items.find((item) => item.slug === slug)?.id ?? slug;
  session.beat();
  return items;
}

// --- Dialogs -------------------------------------------------------------------------

/** Opens a dialog. Returns a function that closes it. Escape and the backdrop close it too. */
export function openDialog(title, ...content) {
  const opener = document.activeElement;
  const heading = el('h2', { id: 'kn-dialog-title' }, title);
  const dialog = el(
    'dialog',
    { class: 'kn-dialog', 'aria-labelledby': 'kn-dialog-title' },
    el(
      'div',
      { class: 'kn-dialog-head' },
      heading,
      el('button', { type: 'button', class: 'kn-close', 'aria-label': 'Close', onclick: () => dialog.close() }, '✕'),
    ),
    ...content,
  );
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    opener?.focus?.();
  });
  document.body.append(dialog);
  dialog.showModal();
  return () => dialog.close();
}

/** Remembers which button of a group is chosen, for people and for screen readers. */
export function pressOnly(buttons, chosen) {
  for (const button of buttons) button.setAttribute('aria-pressed', String(button === chosen));
}
