/**
 * What every KidNet game page shares: the bar with the ways out, the child's live session, and the
 * messages about time running out. No dependencies, and no address outside this server.
 *
 * Packs cannot load files from each other, so play-arcade and play-starter each hold a copy of this
 * file and of kidnet-base.css. A test keeps the copies identical.
 */

const ACTIVITY_THROTTLE_MS = 5000;
const SESSION_ENDED = 4401;

/** The catalog slug this page was opened under: `/apps/<slug>/...`. */
export const appSlug = decodeURIComponent(location.pathname.split('/')[2] ?? '');

/** Builds an element. `props` are DOM properties, plus `on...` handlers, `aria-...` and `data-...`. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (/^(?:aria-|data-|role$|style$)/.test(name)) node.setAttribute(name, value);
    else node[name] = value;
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

/** Calls the KidNet API. Throws an `Error` whose message is written for children. */
export async function api(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      ...(body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw new Error('KidNet did not answer. Try again in a moment.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.error?.message ?? 'Something went wrong');
    error.code = data?.error?.code;
    throw error;
  }
  return data;
}

export function socketUrl(path) {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}${path}`;
}

const WIND_DOWN = {
  '10m': ['10 minutes left today', 'Time to start finishing up'],
  '5m': ['5 minutes left today', 'Nearly time to stop'],
  '1m': ['1 minute left today', 'Last turn!'],
};

const REST = {
  paused: ['KidNet is paused', 'A grown-up pressed pause. Your game will wait here.'],
  locked_schedule: ['KidNet is asleep', 'See you when it wakes up.'],
  locked_quota: ['That is all for now', 'Your time is up. Well played!'],
  signed_out: ['You are signed out', 'Go home to sign in again.'],
};

/**
 * Adds the top bar, joins `/ws/session`, and reports play while the child is active.
 * `onRest(isResting)` tells a game to stop its clocks.
 */
export function startSession({ title, onRest = () => {} }) {
  document.title = `${title} · KidNet`;
  const banner = el('div', { className: 'kn-banner', role: 'status' });
  document.body.prepend(
    el(
      'header',
      { className: 'kn-bar' },
      el('a', { href: '/', className: 'kn-link' }, el('span', { 'aria-hidden': 'true' }, '🏠 '), 'Home'),
      el('a', { href: '/wing/play', className: 'kn-link' }, el('span', { 'aria-hidden': 'true' }, '🎮 '), 'Back to Play Wing'),
      el('h1', { className: 'kn-title' }, title),
    ),
    banner,
  );

  let socket = null;
  let beatTimer;
  let isActive = true;
  let activitySentAt = -Infinity;
  let itemId = null;
  let hideDigits = false;
  let retryMs = 1000;
  let rest = null;

  const send = (message) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };
  const beat = () => {
    send({ type: 'heartbeat', wing: 'play', itemId, active: isActive });
    isActive = false;
  };

  const showBanner = (level) => {
    const copy = WIND_DOWN[level];
    if (!copy) return;
    const text = copy[hideDigits ? 1 : 0];
    banner.replaceChildren(
      el('span', {}, `🌙 ${text}`),
      el('button', { type: 'button', onclick: () => banner.replaceChildren() }, 'OK'),
    );
  };

  const setRest = (reason) => {
    if (rest?.dataset.reason === reason) return;
    rest?.remove();
    rest = null;
    onRest(reason !== null);
    if (reason === null) return;
    banner.replaceChildren();
    const [heading, text] = REST[reason];
    rest = el(
      'div',
      { className: 'kn-rest', role: 'alertdialog', 'aria-label': heading, 'data-reason': reason },
      el('div', { className: 'kn-card' }, el('h2', {}, heading), el('p', {}, text), el('a', { href: '/', className: 'kn-button' }, 'Go home')),
    );
    document.body.append(rest);
    rest.querySelector('a').focus();
  };

  const connect = () => {
    socket = new WebSocket(socketUrl('/ws/session'));
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.type === 'welcome') {
        retryMs = 1000;
        clearInterval(beatTimer);
        beatTimer = setInterval(beat, message.heartbeatIntervalMs);
        beat();
      } else if (message.type === 'wind_down') showBanner(message.level);
      else if (message.type === 'state_change') setRest(message.status === 'active' ? null : message.status);
    });
    socket.addEventListener('close', ({ code }) => {
      clearInterval(beatTimer);
      if (code === SESSION_ENDED) return setRest('signed_out');
      setTimeout(connect, retryMs);
      retryMs = Math.min(retryMs * 2, 15_000);
    });
  };

  const onActivity = () => {
    isActive = true;
    const now = performance.now();
    if (now - activitySentAt < ACTIVITY_THROTTLE_MS) return;
    activitySentAt = now;
    send({ type: 'activity' });
  };
  for (const type of ['pointerdown', 'pointermove', 'keydown']) {
    addEventListener(type, onActivity, { passive: true, capture: true });
  }

  api('GET', '/api/session/me').then(
    ({ accessibility }) => {
      hideDigits = accessibility.hideTimerDigits;
      document.documentElement.classList.toggle('kn-dyslexia', accessibility.dyslexiaFont);
    },
    () => {}, // Only preferences: the socket reports a missing session.
  );
  connect();

  return {
    /** Tells the family board which game is open. */
    setItem(id) {
      if (id === itemId) return;
      itemId = id;
      beat();
    },
    /** The socket for a game room can be the first to hear that a session has ended. */
    signedOut: () => setRest(rest?.dataset.reason ?? 'signed_out'),
  };
}
