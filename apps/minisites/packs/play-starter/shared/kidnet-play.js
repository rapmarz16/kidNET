/** Start, pause and score screens, household leaderboards and input helpers for the starter games. */
import { api, appSlug, el, startSession } from './kidnet-session.js';

export { el } from './kidnet-session.js';

const scoresPath = `/api/arcade/scores/${appSlug}`;

/**
 * Sets up a game page. `start(level)` begins a new game. `onPause(isPaused)` is for games that keep
 * their own timers; `loop` below already stops by itself.
 *
 * `levels` is an optional list of names to choose from, for example `['Easy', 'Hard']`.
 */
export function createGame({ title, how, levels = [], start, onPause = () => {} }) {
  let state = 'ready'; // ready, playing, paused, over
  let isResting = false;
  let level = 0;
  let board = null;
  let overlay = null;

  const hud = el('div', { className: 'hud' });
  const scoreText = el('strong', {}, '0');
  const info = el('span', { className: 'hud-info' });
  const pauseButton = el('button', { type: 'button', onclick: () => pause(), 'aria-label': 'Pause' }, '⏸');
  hud.append(el('span', {}, 'Score ', scoreText), info, pauseButton);
  const stage = el('section', { className: 'stage' });
  const live = el('p', { className: 'live', role: 'status' });
  document.body.append(el('main', { className: 'play' }, hud, stage, live));

  const session = startSession({
    title,
    onRest(resting) {
      isResting = resting;
      if (resting) pause();
    },
  });

  // --- Screens ---------------------------------------------------------------------

  function show(...content) {
    overlay?.remove();
    overlay = el('div', { className: 'kn-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, el('div', { className: 'kn-card' }, content));
    document.body.append(overlay);
    overlay.querySelector('.primary')?.focus();
  }

  function hide() {
    overlay?.remove();
    overlay = null;
  }

  const levelPicker = () =>
    levels.length > 0 &&
    el('div', { className: 'row', role: 'group', 'aria-label': 'Level' },
      levels.map((name, index) =>
        el('button', {
          type: 'button', className: 'level', 'aria-pressed': String(index === level),
          onclick: ({ currentTarget }) => {
            level = index;
            for (const button of currentTarget.parentNode.children) button.setAttribute('aria-pressed', String(button === currentTarget));
          },
        }, name),
      ),
    );

  function showStart() {
    show(
      el('h2', {}, title),
      el('p', {}, how),
      levelPicker(),
      el('button', { type: 'button', className: 'primary big', onclick: begin }, '▶ Play'),
      boardView(),
    );
  }

  function begin() {
    if (isResting) return;
    hide();
    state = 'playing';
    setScore(0);
    setInfo('');
    live.textContent = '';
    start(level);
  }

  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    onPause(true);
    show(
      el('h2', {}, 'Paused'),
      el('button', { type: 'button', className: 'primary big', onclick: resume }, '▶ Keep playing'),
      el('button', { type: 'button', onclick: begin }, '↺ Start again'),
    );
  }

  function resume() {
    if (isResting) return;
    hide();
    state = 'playing';
    onPause(false);
  }

  document.addEventListener('visibilitychange', () => document.hidden && pause());
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape' || (event.key.toLowerCase() === 'p' && !event.target.matches('input'))) {
      if (state === 'playing') pause();
      else if (state === 'paused') resume();
    }
  });

  // --- Scores ----------------------------------------------------------------------

  function setScore(value) {
    scoreText.textContent = String(value);
  }

  function setInfo(text) {
    info.textContent = text;
  }

  /** The household's best, or in Cozy Mode only a switch to leave it. */
  function boardView() {
    if (!board) return el('div', { className: 'board' });
    const best = board.personalBest;
    return el('div', { className: 'board' },
      best && el('p', {}, 'Your best: ', el('strong', {}, String(best.score))),
      !board.cozyMode && board.scores.length > 0 &&
        el('ol', { 'aria-label': 'Best at home' },
          board.scores.map((entry) =>
            el('li', { style: `border-color: ${/^#[0-9a-f]{6}$/i.test(entry.accentColor) ? entry.accentColor : 'transparent'}` },
              el('span', {}, `${['🥇', '🥈', '🥉'][entry.rank - 1] ?? `${entry.rank}.`} ${entry.name}`),
              el('strong', {}, String(entry.score)),
            ),
          ),
        ),
      el('button', { type: 'button', className: 'cozy', 'aria-pressed': String(board.cozyMode), onclick: toggleCozy },
        board.cozyMode ? '🧸 Cozy Mode is on: just playing' : '🧸 Cozy Mode: hide everyone’s scores'),
    );
  }

  function refreshBoard() {
    const old = overlay?.querySelector('.board');
    const hadFocus = old?.contains(document.activeElement);
    old?.replaceWith(boardView());
    if (hadFocus) overlay.querySelector('.cozy')?.focus();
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

  /** Ends the game, saves the score and offers another go. */
  async function over({ score, message = 'Good game!', meta }) {
    if (state === 'over') return;
    state = 'over';
    const points = Math.max(0, Math.round(score));
    setScore(points);
    const previous = board?.personalBest?.score ?? null;
    const isBest = points > 0 && board !== null && (previous === null || points > previous);
    const note = el('p', { className: 'muted', role: 'status' });
    show(
      el('h2', {}, message),
      el('p', { className: 'final' }, String(points), el('small', {}, points === 1 ? ' point' : ' points')),
      isBest && el('p', {}, '🌟 Your best yet!'),
      levelPicker(),
      el('button', { type: 'button', className: 'primary big', onclick: begin }, '↺ Play again'),
      note,
      boardView(),
    );
    try {
      board = await api('POST', scoresPath, { score: points, meta: { ...meta, ...(levels.length > 0 && { level: levels[level] }) } });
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
  // The game file has finished setting itself up by then.
  queueMicrotask(showStart);

  return {
    stage,
    isPlaying: () => state === 'playing',
    setScore,
    setInfo,
    /** Shown under the game and read out by screen readers. `isQuiet` text is only read out. */
    say(text, { isQuiet = false } = {}) {
      live.classList.toggle('only-read', isQuiet);
      live.textContent = text;
    },
    over,
  };
}

// --- Drawing -------------------------------------------------------------------------

/** A canvas with its own fixed units, sharp on every screen. */
export function createCanvas(game, width, height, label) {
  const canvas = el('canvas', { role: 'img', 'aria-label': label, tabIndex: 0 });
  canvas.style.aspectRatio = `${width} / ${height}`;
  canvas.style.setProperty('--ratio', String(width / height));
  game.stage.append(canvas);
  const pen = canvas.getContext('2d');
  const fit = () => {
    const scale = Math.min(3, Math.max(1, ((canvas.clientWidth || width) * devicePixelRatio) / width));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    pen.setTransform(scale, 0, 0, scale, 0, 0);
  };
  fit();
  let onResize = () => {};
  new ResizeObserver(() => {
    fit();
    onResize();
  }).observe(canvas);
  return {
    canvas,
    pen,
    /** Resizing clears a canvas, so games without a loop draw again here. */
    onResize: (redraw) => (onResize = redraw),
    /** Where a pointer is, in the canvas's own units. */
    locate(event) {
      const box = canvas.getBoundingClientRect();
      return [((event.clientX - box.left) / box.width) * width, ((event.clientY - box.top) / box.height) * height];
    },
  };
}

/** Calls `step(seconds)` every frame while the game is being played. */
export function loop(game, step) {
  let last = 0;
  const frame = (now) => {
    // A long gap, such as after a pause, must not make things jump.
    const seconds = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game.isPlaying()) step(seconds);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export function roundRect(pen, x, y, width, height, radius) {
  pen.beginPath();
  pen.moveTo(x + radius, y);
  pen.arcTo(x + width, y, x + width, y + height, radius);
  pen.arcTo(x + width, y + height, x, y + height, radius);
  pen.arcTo(x, y + height, x, y, radius);
  pen.arcTo(x, y, x + width, y, radius);
  pen.closePath();
}

// --- Input ---------------------------------------------------------------------------

const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right',
};
const SWIPE_PX = 24;

/** Arrow keys, WASD and swipes. A long swipe repeats, so a finger can steer without lifting. */
export function onDirection(game, target, handle) {
  addEventListener('keydown', (event) => {
    const direction = KEYS[event.key] ?? KEYS[event.key.toLowerCase()];
    if (!direction || !game.isPlaying() || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    handle(direction);
  });
  let from = null;
  target.style.touchAction = 'none';
  target.addEventListener('pointerdown', (event) => {
    if (event.isPrimary) from = [event.clientX, event.clientY];
  });
  addEventListener('pointermove', (event) => {
    if (!from || !event.isPrimary || !game.isPlaying()) return;
    const [dx, dy] = [event.clientX - from[0], event.clientY - from[1]];
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    from = [event.clientX, event.clientY];
    handle(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up', true);
  });
  const lift = () => (from = null);
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
}

/** Which of these keys are held down right now. */
export function heldKeys() {
  const held = new Set();
  addEventListener('keydown', (event) => {
    const direction = KEYS[event.key];
    if (!direction) return;
    if (event.key.startsWith('Arrow') && document.activeElement?.tagName !== 'BUTTON') event.preventDefault();
    held.add(direction);
  });
  addEventListener('keyup', (event) => held.delete(KEYS[event.key]));
  addEventListener('blur', () => held.clear());
  return held;
}

export const pick = (items) => items[Math.floor(Math.random() * items.length)];

export function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
