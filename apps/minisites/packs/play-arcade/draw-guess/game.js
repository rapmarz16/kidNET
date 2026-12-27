import { countdown, el, scoreStrip, startArcade } from '../shared/kidnet-arcade.js';

/** The server's canvas size. Every screen scales it. */
const UNITS = 1000;
const SEND_MS = 50;
const MAX_POINTS = 150;
const COLORS = [
  ['#1d2b36', 'Black'], ['#d7263d', 'Red'], ['#f58a07', 'Orange'], ['#ffd23f', 'Yellow'], ['#2a9d4a', 'Green'],
  ['#2478cc', 'Blue'], ['#8a4fbf', 'Purple'], ['#f29ac0', 'Pink'], ['#8b5a2b', 'Brown'], ['#ffffff', 'Eraser'],
];
const BRUSHES = [[8, 'Thin'], [20, 'Medium'], [48, 'Thick']];

startArcade({
  game: 'draw_guess',
  title: 'Draw & Guess',
  how: 'One player draws a secret word. Everybody else types what they think it is. Then you swap!',
  createMatch(stage, link) {
    let view = null;
    let strokes = [];
    let drawingKey = null;
    let color = COLORS[0][0];
    let width = BRUSHES[1][0];
    /** The part of the current line that has not been sent. */
    let pending = [];
    let isDown = false;

    const timer = countdown();
    const status = el('p', { className: 'status', role: 'status' });
    const word = el('p', { className: 'word' });
    const paper = el('canvas', { className: 'paper', width: UNITS, height: UNITS, role: 'img', 'aria-label': 'Drawing' });
    const pen = paper.getContext('2d');

    const swatches = COLORS.map(([value, name]) =>
      el('button', {
        type: 'button', className: 'swatch', 'aria-label': name, style: `background: ${value}`,
        onclick: () => { color = value; showTools(); },
      }, value === '#ffffff' ? '🧽' : ''),
    );
    const brushes = BRUSHES.map(([value, name]) =>
      el('button', {
        type: 'button', className: 'brush', 'aria-label': `${name} brush`,
        onclick: () => { width = value; showTools(); },
      }, el('span', { style: `width: ${8 + value / 2}px; height: ${8 + value / 2}px` })),
    );
    const skip = el('button', { type: 'button', onclick: () => link.move({ kind: 'skip' }) }, '🔄 New word');
    const tools = el('div', { className: 'tools' }, swatches, brushes,
      el('button', { type: 'button', onclick: () => { strokes = []; pending = []; redraw(); link.move({ kind: 'clear' }); } }, '🗑️ Clear'),
      skip,
    );
    const showTools = () => {
      swatches.forEach((button, index) => button.setAttribute('aria-pressed', String(COLORS[index][0] === color)));
      brushes.forEach((button, index) => button.setAttribute('aria-pressed', String(BRUSHES[index][0] === width)));
    };
    showTools();

    const guesses = el('ul', { className: 'guesses', 'aria-live': 'polite', 'aria-label': 'Guesses' });
    const input = el('input', {
      type: 'text', maxLength: 40, autocomplete: 'off', autocapitalize: 'none', spellcheck: false,
      placeholder: 'What is it?', 'aria-label': 'Your guess',
      onkeydown: (event) => event.key === 'Enter' && !event.isComposing && guess(),
    });
    const guess = () => {
      const text = input.value.trim();
      if (text) link.move({ kind: 'guess', text });
      input.value = '';
      input.focus();
    };
    const guessBox = el('div', { className: 'guess-box' }, input, el('button', { type: 'button', className: 'primary', onclick: guess }, 'Guess'));
    const next = el('button', { type: 'button', className: 'primary big', onclick: () => link.move({ kind: 'next' }) }, 'Next');
    const scores = el('div');
    stage.append(
      status, word, timer.node,
      el('div', { className: 'draw' }, el('div', {}, paper), el('div', { className: 'side' }, tools, next, guessBox, guesses)),
      scores,
    );

    // --- Drawing -------------------------------------------------------------------

    const canDraw = () => view?.status === 'playing' && view.match.phase === 'drawing' && view.isYourTurn;

    function paint(stroke) {
      const [first, ...rest] = stroke.points;
      pen.strokeStyle = stroke.color;
      pen.fillStyle = stroke.color;
      pen.lineWidth = stroke.width;
      pen.lineCap = 'round';
      pen.lineJoin = 'round';
      pen.beginPath();
      if (rest.length === 0) {
        pen.arc(...first, stroke.width / 2, 0, Math.PI * 2);
        pen.fill();
        return;
      }
      pen.moveTo(...first);
      for (const point of rest) pen.lineTo(...point);
      pen.stroke();
    }

    function redraw() {
      pen.clearRect(0, 0, UNITS, UNITS);
      strokes.forEach(paint);
    }

    const place = (event) => {
      const box = paper.getBoundingClientRect();
      const at = (value, start, size) => Math.round(Math.min(1, Math.max(0, (value - start) / size)) * UNITS);
      return [at(event.clientX, box.left, box.width), at(event.clientY, box.top, box.height)];
    };

    /** Sends what has been drawn since the last time, and keeps the end so that the line stays joined. */
    function flush() {
      if (pending.length === 0) return;
      const stroke = { color, width, points: pending };
      strokes.push(stroke);
      link.move({ kind: 'stroke', ...stroke });
      pending = isDown ? [pending.at(-1)] : [];
    }

    paper.addEventListener('pointerdown', (event) => {
      if (!canDraw() || !event.isPrimary) return;
      event.preventDefault();
      paper.setPointerCapture(event.pointerId);
      isDown = true;
      pending = [place(event)];
      paint({ color, width, points: pending });
    });
    paper.addEventListener('pointermove', (event) => {
      if (!isDown || !event.isPrimary) return;
      const point = place(event);
      const last = pending.at(-1);
      if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 3) return;
      paint({ color, width, points: [last, point] });
      pending.push(point);
      if (pending.length >= MAX_POINTS) flush();
    });
    const lift = () => {
      if (!isDown) return;
      isDown = false;
      flush();
    };
    paper.addEventListener('pointerup', lift);
    paper.addEventListener('pointercancel', lift);
    // A dot alone waits for the finger to lift, so it is not sent twice.
    setInterval(() => isDown && pending.length > 1 && flush(), SEND_MS);

    // --- Updates -------------------------------------------------------------------

    function headline({ match, status: roomStatus, isYourTurn }) {
      if (roomStatus !== 'playing') return 'The end!';
      const drawer = view.nameOf(match.drawerId);
      if (match.phase === 'reveal') return `Round ${match.round} of ${match.totalRounds}: the word was`;
      if (isYourTurn) return `Round ${match.round} of ${match.totalRounds}: you draw`;
      if (match.word) return 'You got it! Shh…';
      return `Round ${match.round} of ${match.totalRounds}: ${drawer} is drawing`;
    }

    return {
      patch(state) {
        // The person drawing has already seen their own lines.
        if (canDraw()) return;
        if (state.patch === 'clear') {
          strokes = [];
          redraw();
        } else if (state.patch === 'stroke') {
          strokes.push(state.stroke);
          paint(state.stroke);
        }
      },
      update(nextView, isFresh) {
        view = nextView;
        const { match } = view;
        const key = `${match.round}:${match.hint.length}:${view.isYourTurn ? match.word : ''}`;
        // Own lines may still be on their way, so the server's copy only wins at a new start.
        if (isFresh || key !== drawingKey || !canDraw()) {
          strokes = [...match.strokes];
          if (isFresh || key !== drawingKey) {
            pending = [];
            isDown = false;
          }
          redraw();
        }
        const isNewRound = key !== drawingKey;
        drawingKey = key;

        status.textContent = headline(view);
        word.textContent = match.word ? `${match.wordPicture ? `${match.wordPicture} ` : ''}${match.word}` : match.hint.replace(/ /g, '   ');
        word.setAttribute('aria-label', match.word ?? `A word with ${match.hint.replace(/ /g, '').length} letters: ${match.hint.replace(/_/g, 'blank ')}`);
        timer.set(`${view.matchNumber}-${match.round}-${match.phase}`, view.status === 'playing' ? match.secondsLeft : 0);

        const drawing = canDraw();
        paper.classList.toggle('can-draw', drawing);
        tools.hidden = !drawing;
        skip.hidden = !match.canSkip;
        guessBox.hidden = view.status !== 'playing' || match.phase !== 'drawing' || view.isYourTurn || match.word !== null;
        if (isNewRound && !guessBox.hidden) input.focus({ preventScroll: true });
        const isReady = match.readyIds.includes(view.youId);
        next.hidden = view.status !== 'playing' || match.phase !== 'reveal';
        next.disabled = isReady;
        next.textContent = isReady ? 'Waiting for the others…' : 'Next';

        guesses.replaceChildren(
          ...[...match.guesses].reverse().map((entry) =>
            el('li', { className: entry.correct ? 'correct' : '' },
              entry.correct ? `${view.nameOf(entry.playerId)} guessed it!` : `${view.nameOf(entry.playerId)}: ${entry.text}`),
          ),
        );
        scores.replaceChildren(scoreStrip(view, match.solvedIds));
      },
    };
  },
});
