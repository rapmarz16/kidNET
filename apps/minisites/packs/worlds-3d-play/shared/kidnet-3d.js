/**
 * What every game in this pack shares around its 3D picture: the bar with the ways out, the child's
 * live session, start, pause and score screens, household scores, and touch and keyboard controls.
 */
import { isSoundOff, play, setSoundOff } from './audio3d.js';

export { hum, play } from './audio3d.js';

const ACTIVITY_THROTTLE_MS = 5000;
const SESSION_ENDED = 4401;
const TOAST_MS = 1700;
/** The catalog slug this page was opened under: `/apps/<slug>/...`. */
const appSlug = decodeURIComponent(location.pathname.split('/')[2] ?? '');
const scoresPath = `/api/arcade/scores/${appSlug}`;

/** Builds an element. `props` are DOM properties, plus `on...` handlers, `aria-...` and `data-...`. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (/^(?:aria-|data-|role$|style$)/.test(name)) node.setAttribute(name, value);
    else node[name] = value;
  }
  node.append(...children.flat(3).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-6h4v6"/>',
  back: '<path d="M7 8h10a5 5 0 0 1 4.8 6.4l-.8 2.8a2.4 2.4 0 0 1-4.2.8L15 16H9l-1.8 2a2.4 2.4 0 0 1-4.2-.8l-.8-2.800A5 5 0 0 1 7 8Z"/><path d="M8 10.500v3M6.5 12h3M16 11h.01M18 13h.01"/>',
  sound: '<path d="M4 9.500v5h3.500L12 19V5L7.5 9.500Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  muted: '<path d="M4 9.500v5h3.500L12 19V5L7.5 9.500Z"/><path d="m16 9.5 5 5M21 9.500l-5 5"/>',
  pause: '<path d="M8.5 5.500v13M15.5 5.500v13"/>',
  restart: '<path d="M4.5 12a7.5 7.5 0 1 0 2.5-5.6"/><path d="M7 2.800v4h4"/>',
};

function icon(name) {
  const holder = el('span', { className: 'kn-icon', 'aria-hidden': 'true' });
  holder.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return holder;
}

/** Calls the KidNet API. Throws an `Error` whose message is written for children. */
async function api(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('KidNet did not answer. Try again in a moment.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message ?? 'Something went wrong');
  return data;
}

// --- Session -------------------------------------------------------------------------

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

/** Joins `/ws/session` and reports play while the child is active. */
function startSession({ banner, onRest }) {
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
    banner.replaceChildren(
      el('span', {}, `🌙 ${copy[hideDigits ? 1 : 0]}`),
      el('button', { type: 'button', onclick: () => banner.replaceChildren() }, 'OK'),
    );
  };

  const setRest = (reason) => {
    if ((rest?.dataset.reason ?? null) === reason) return;
    rest?.remove();
    rest = null;
    onRest(reason !== null);
    if (reason === null) return;
    banner.replaceChildren();
    const [heading, text] = REST[reason];
    rest = el('div', { className: 'kn-rest', role: 'alertdialog', 'aria-label': heading, 'data-reason': reason },
      el('div', { className: 'kn-card' }, el('h2', {}, heading), el('p', {}, text), el('a', { href: '/', className: 'kn-button primary' }, 'Go home')));
    document.body.append(rest);
    rest.querySelector('a').focus();
  };

  const connect = () => {
    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(`${scheme}//${location.host}/ws/session`);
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
  };
}

// --- The game page -------------------------------------------------------------------

/**
 * Sets up a game page.
 *
 * - `load(level)` builds a level. It is shown behind the start screen before play begins.
 * - `start(level)` begins play on the level that was just loaded.
 * - `isJourney` levels follow each other: finishing one offers the next, and the points add up.
 *   Otherwise the levels are choices, such as how hard to play.
 * - `isYoung` makes every control larger, for games open to the youngest children.
 */
export function createGame({
  title, emblem, accent, how, levels, levelWord = 'Level', isJourney = false, isYoung = false,
  load, start, onPause = () => {}, startScreen,
}) {
  document.title = `${title} · KidNet`;
  document.documentElement.style.setProperty('--accent', accent);
  document.documentElement.classList.toggle('kn-young', isYoung);

  let state = 'ready'; // ready, playing, paused, over
  let isResting = false;
  let level = 0;
  /** Points from the levels of this journey that are already finished. */
  let banked = 0;
  let board = null;
  let overlay = null;

  // --- Bar ---

  const soundButton = el('button', { type: 'button', className: 'kn-tool', onclick: toggleSound });
  const pauseButton = el('button', { type: 'button', className: 'kn-tool', onclick: () => (state === 'paused' ? resume() : pause()), 'aria-label': 'Pause' }, icon('pause'));
  const restartButton = el('button', { type: 'button', className: 'kn-tool', onclick: () => state !== 'ready' && begin(), 'aria-label': `Restart this ${levelWord.toLowerCase()}` }, icon('restart'));
  const banner = el('div', { className: 'kn-banner', role: 'status' });
  document.body.prepend(
    el('header', { className: 'kn-bar' },
      el('a', { href: '/', className: 'kn-link', 'aria-label': 'Home' }, icon('home'), el('span', {}, 'Home')),
      el('a', { href: '/wing/play', className: 'kn-link', 'aria-label': 'Back to Play Wing' }, icon('back'), el('span', {}, 'Back to Play Wing')),
      el('h1', { className: 'kn-title' }, title),
      el('div', { className: 'kn-tools' }, soundButton, restartButton, pauseButton),
    ),
    banner,
  );
  function showSound() {
    soundButton.replaceChildren(icon(isSoundOff() ? 'muted' : 'sound'));
    soundButton.setAttribute('aria-label', isSoundOff() ? 'Turn sound on' : 'Turn sound off');
    soundButton.setAttribute('aria-pressed', String(isSoundOff()));
  }
  function toggleSound() {
    setSoundOff(!isSoundOff());
    showSound();
    play('tap');
  }
  showSound();

  // --- Picture, chips and controls ---

  const scoreText = el('strong', {}, '0');
  const chips = el('div', { className: 'kn-chips' }, el('span', { className: 'kn-chip kn-score' }, 'Score ', scoreText));
  const toast = el('p', { className: 'kn-toast', 'aria-hidden': 'true' });
  const live = el('p', { className: 'only-read', role: 'status' });
  const left = el('div', { className: 'kn-side kn-left' });
  const right = el('div', { className: 'kn-side kn-right' });
  const tray = el('div', { className: 'kn-tray' });
  const stage = el('main', { className: 'kn-play' }, chips, toast, left, tray, right, live);
  document.body.append(stage);
  // Holding a finger down must not open menus or select text.
  stage.addEventListener('contextmenu', (event) => event.preventDefault());

  const session = startSession({
    banner,
    onRest(resting) {
      isResting = resting;
      if (resting) pause();
    },
  });

  // --- Screens ---

  function setState(next) {
    state = next;
    document.body.dataset.state = next;
    pauseButton.setAttribute('aria-label', next === 'paused' ? 'Keep playing' : 'Pause');
  }
  setState('ready');

  function show(...content) {
    overlay?.remove();
    overlay = el('div', { className: 'kn-overlay', role: 'dialog', 'aria-label': title }, el('div', { className: 'kn-card' }, content));
    stage.append(overlay);
    overlay.querySelector('.primary')?.focus({ preventScroll: true });
  }

  function hide() {
    overlay?.remove();
    overlay = null;
    document.activeElement?.blur();
  }

  function levelPicker() {
    if (levels.length < 2) return null;
    // Long journeys only show numbers, so that the play button stays in sight.
    const isShort = levels.length > 6;
    const chosen = el('p', { className: 'kn-chosen' }, levels[level]);
    return [
      el('div', { className: 'kn-levels', role: 'group', 'aria-label': `Choose a ${levelWord.toLowerCase()}` },
        levels.map((name, index) =>
          el('button', {
            type: 'button', className: 'kn-level', 'aria-pressed': String(index === level), 'aria-label': isShort ? `${index + 1}: ${name}` : null,
            onclick({ currentTarget }) {
              play('tap');
              banked = 0;
              level = index;
              load(level);
              chosen.textContent = name;
              for (const button of currentTarget.parentNode.children) button.setAttribute('aria-pressed', String(button === currentTarget));
            },
          }, isJourney && el('b', { 'aria-hidden': 'true' }, String(index + 1)), !isShort && name))),
      isShort && chosen,
    ];
  }

  function showStart() {
    setState('ready');
    load(level);
    if (startScreen) {
      show(startScreen({ picker: levelPicker(), board: boardView(), begin: () => begin({ isLoaded: true }) }));
      return;
    }
    show(
      el('p', { className: 'kn-emblem', 'aria-hidden': 'true' }, emblem),
      el('h2', {}, title),
      el('ul', { className: 'kn-how' }, how.map(([mark, text]) => el('li', {}, el('span', { 'aria-hidden': 'true' }, mark), text))),
      levelPicker(),
      el('button', { type: 'button', className: 'primary big', onclick: () => begin({ isLoaded: true }) }, '▶ Play'),
      boardView(),
    );
  }

  function begin({ isLoaded = false } = {}) {
    if (isResting) return;
    if (!isLoaded) load(level);
    hide();
    setState('playing');
    setScore(0);
    start(level);
    if (isJourney) say(`${levelWord} ${level + 1}: ${levels[level]}`);
  }

  function pause() {
    if (state !== 'playing') return;
    setState('paused');
    onPause(true);
    show(
      el('h2', {}, 'Paused'),
      el('button', { type: 'button', className: 'primary big', onclick: resume }, '▶ Keep playing'),
      el('div', { className: 'kn-row' },
        el('button', { type: 'button', onclick: () => begin() }, `↺ Restart ${levelWord.toLowerCase()}`),
        el('button', { type: 'button', onclick: () => { banked = 0; showStart(); } }, '☰ Menu')),
    );
  }

  function resume() {
    if (isResting || state !== 'paused') return;
    hide();
    setState('playing');
    onPause(false);
  }

  document.addEventListener('visibilitychange', () => document.hidden && pause());

  // --- Messages ---

  function setScore(points) {
    scoreText.textContent = String(banked + Math.round(points));
  }

  const chipByName = new Map();
  /** A small label at the top of the picture. An empty `text` takes it away. */
  function chip(name, text) {
    let node = chipByName.get(name);
    if (!node) {
      node = el('span', { className: 'kn-chip' });
      chipByName.set(name, node);
      chips.append(node);
    }
    if (node.textContent !== text) node.textContent = text;
    node.hidden = text === '';
  }

  let toastTimer;
  /** A short message in the middle of the picture, also read out by screen readers. */
  function say(text, { isQuiet = false } = {}) {
    live.textContent = text;
    if (isQuiet) return;
    toast.textContent = text;
    toast.classList.remove('is-shown');
    void toast.offsetWidth;
    toast.classList.add('is-shown');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-shown'), TOAST_MS);
  }

  // --- Scores ---

  /** The household's best, or in Cozy Mode only the child's own. */
  function boardView() {
    if (!board) return el('div', { className: 'kn-board' });
    const best = board.personalBest;
    return el('div', { className: 'kn-board' },
      best && el('p', {}, 'Your best: ', el('strong', {}, String(best.score))),
      !board.cozyMode && board.scores.length > 0 &&
        el('ol', { 'aria-label': 'Best at home' },
          board.scores.slice(0, 5).map((entry) =>
            el('li', { style: `border-color: ${/^#[0-9a-f]{6}$/i.test(entry.accentColor) ? entry.accentColor : 'transparent'}` },
              el('span', {}, `${['🥇', '🥈', '🥉'][entry.rank - 1] ?? `${entry.rank}.`} ${entry.name}`),
              el('strong', {}, String(entry.score))))),
      el('button', { type: 'button', className: 'kn-cozy', 'aria-pressed': String(board.cozyMode), onclick: toggleCozy },
        board.cozyMode ? '🧸 Cozy Mode is on: just playing' : '🧸 Cozy Mode: hide everyone’s scores'));
  }

  function refreshBoard() {
    const old = overlay?.querySelector('.kn-board');
    const hadFocus = old?.contains(document.activeElement);
    old?.replaceWith(boardView());
    if (hadFocus) overlay.querySelector('.kn-cozy')?.focus();
  }

  async function toggleCozy() {
    try {
      await api('PUT', '/api/arcade/cozy-mode', { enabled: !board.cozyMode });
      board = await api('GET', scoresPath);
    } catch (error) {
      live.textContent = error.message;
    }
    refreshBoard();
  }

  /** Ends the level and saves the score. `stars` is from 0 to 3, and `lines` are facts to show. */
  async function finish({ score, heading, stars = null, lines = [], isWin = true, meta = {} }) {
    if (state === 'over') return;
    setState('over');
    onPause(true);
    const points = Math.max(0, Math.round(score));
    const total = banked + points;
    setScore(points);
    const previous = board?.personalBest?.score ?? null;
    const isBest = total > 0 && board !== null && (previous === null || total > previous);
    const hasNext = isJourney && isWin && level < levels.length - 1;
    const note = el('p', { className: 'muted', role: 'status' });
    const saved = level;
    show(
      el('h2', {}, heading),
      stars !== null && el('p', { className: 'kn-stars', role: 'img', 'aria-label': `${stars} of 3 stars` }, [1, 2, 3].map((star) => el('span', { className: star <= stars ? 'is-lit' : '' }, '★'))),
      el('p', { className: 'kn-final' }, String(total), el('small', {}, total === 1 ? ' point' : ' points')),
      isBest && el('p', { className: 'kn-best' }, '🌟 Your best yet!'),
      lines.map((line) => el('p', {}, line)),
      hasNext && el('button', { type: 'button', className: 'primary big', onclick: () => { banked = total; level += 1; begin(); } }, `▶ Next: ${levels[level + 1]}`),
      el('div', { className: 'kn-row' },
        el('button', { type: 'button', className: hasNext ? '' : 'primary big', onclick: () => begin() }, '↺ Play again'),
        el('button', { type: 'button', onclick: () => { banked = 0; showStart(); } }, '☰ Menu')),
      note,
      boardView(),
    );
    try {
      board = await api('POST', scoresPath, { score: total, meta: { ...meta, level: levels[saved] } });
      refreshBoard();
    } catch (error) {
      note.textContent = `Your score was not saved. ${error.message}`;
    }
  }

  api('GET', scoresPath).then(
    (loaded) => {
      board ??= loaded;
      session.setItem(loaded.itemId);
      refreshBoard();
    },
    () => {}, // The game works without scores.
  );

  // --- Controls ---

  const held = new Set();
  const keyNames = { w: 'ArrowUp', s: 'ArrowDown', a: 'ArrowLeft', d: 'ArrowRight' };
  const presses = new Map();
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === 'Escape' || key === 'p') return state === 'paused' ? resume() : pause();
    if (key === 'm') return toggleSound();
    if (state !== 'playing') return;
    // A focused button keeps Space and Enter for itself.
    if ((key === ' ' || key === 'Enter') && document.activeElement?.matches('button, a')) return;
    const name = keyNames[key] ?? key;
    if (name.startsWith('Arrow') || name === ' ') event.preventDefault();
    held.add(name);
    if (!event.repeat || name.startsWith('Arrow')) (presses.get(key) ?? presses.get(name))?.(event);
  });
  addEventListener('keyup', (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    held.delete(keyNames[key] ?? key);
  });
  addEventListener('blur', () => held.clear());

  const sticks = [];
  const game = {
    stage, tray, chip, say, setScore, finish,
    get level() {
      return level;
    },
    isPlaying: () => state === 'playing',
    /** True while a key is down. Letters also count as their arrow keys. */
    isHeld: (key) => held.has(key),
    /** Calls `action` when a key is pressed during play. */
    onKey: (key, action) => presses.set(key, action),

    /** Left, right, forward and back from the arrow keys and every stick, from -1 to 1. */
    axis() {
      const [x, y] = [game.isHeld('ArrowRight') - game.isHeld('ArrowLeft'), game.isHeld('ArrowUp') - game.isHeld('ArrowDown')];
      const keys = x && y ? [x * 0.75, y * 0.75] : [x, y];
      return sticks.reduce(([sx, sy], stick) => [Math.max(-1, Math.min(1, sx + stick.x)), Math.max(-1, Math.min(1, sy + stick.y))], keys);
    },

    /** A large button over the picture. `isDown()` tells whether it, or its key, is held. */
    button({ label, mark, key, side = 'right', className = '', onPress = () => {} }) {
      let isPressed = false;
      const act = () => state === 'playing' && onPress();
      const node = el('button', { type: 'button', className: `kn-pad ${className}`, 'aria-label': label, title: label },
        el('span', { 'aria-hidden': 'true' }, mark));
      node.addEventListener('pointerdown', (event) => {
        // Keeps the keyboard with the game, and starts at once rather than when the finger lifts.
        event.preventDefault();
        node.setPointerCapture(event.pointerId);
        isPressed = true;
        act();
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, () => (isPressed = false));
      node.addEventListener('click', (event) => event.detail === 0 && act());
      if (key) game.onKey(key, act);
      ({ left, right, tray })[side].append(node);
      return { node, isDown: () => state === 'playing' && (isPressed || (key !== undefined && held.has(key))) };
    },

    /** A thumb stick. It also moves when a finger is dragged from anywhere on it. */
    stick({ side = 'left', label = 'Steer' } = {}) {
      const knob = el('span', { className: 'kn-knob' });
      const base = el('div', { className: 'kn-stick', role: 'img', 'aria-label': label }, knob);
      const stick = { x: 0, y: 0, node: base };
      let finger = null;
      const move = (event) => {
        const box = base.getBoundingClientRect();
        const reach = box.width / 2;
        let [x, y] = [(event.clientX - box.left) / reach - 1, 1 - (event.clientY - box.top) / reach];
        const far = Math.hypot(x, y);
        if (far > 1) [x, y] = [x / far, y / far];
        knob.style.transform = `translate(${x * reach * 0.6}px, ${-y * reach * 0.6}px)`;
        [stick.x, stick.y] = far < 0.12 ? [0, 0] : [x, y];
      };
      const drop = (event) => {
        if (event.pointerId !== finger) return;
        finger = null;
        [stick.x, stick.y] = [0, 0];
        knob.style.transform = '';
      };
      base.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        finger = event.pointerId;
        base.setPointerCapture(finger);
        move(event);
      });
      base.addEventListener('pointermove', (event) => event.pointerId === finger && move(event));
      base.addEventListener('pointerup', drop);
      base.addEventListener('pointercancel', drop);
      sticks.push(stick);
      ({ left, right })[side].append(base);
      return stick;
    },
  };
  // The game file has finished setting itself up by then.
  queueMicrotask(showStart);
  return game;
}

export const pickOne = (items) => items[Math.floor(Math.random() * items.length)];
export const clockText = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
