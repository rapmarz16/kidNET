import { createGame, el, pick } from '../shared/kidnet-play.js';

const SIZE = 8;
const YOU = 1;
const ROBOT = 2;
const WAYS = [-1, 0, 1].flatMap((dr) => [-1, 0, 1].map((dc) => [dr, dc])).filter(([dr, dc]) => dr || dc);
/** Corners are precious, and the squares next to them give corners away. */
const VALUE = [
  [100, -20, 10, 5, 5, 10, -20, 100],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [10, -2, 1, 1, 1, 1, -2, 10],
  [5, -2, 1, 0, 0, 1, -2, 5],
  [5, -2, 1, 0, 0, 1, -2, 5],
  [10, -2, 1, 1, 1, 1, -2, 10],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [100, -20, 10, 5, 5, 10, -20, 100],
];
const ROBOT_MS = 700;

let board = [];
let turn = YOU;
let skill = 0;
let isPaused = false;
let robotTimer;

const game = createGame({
  title: 'Reversi',
  how: 'Trap the robot’s discs between two of yours to flip them. Dots show where you can play. Most discs wins!',
  levels: ['Beginner', 'Clever', 'Expert'],
  start(level) {
    skill = level;
    board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
    board[3][3] = board[4][4] = ROBOT;
    board[3][4] = board[4][3] = YOU;
    turn = YOU;
    isPaused = false;
    clearTimeout(robotTimer);
    draw();
    squares[2][3].focus({ preventScroll: true });
  },
  onPause(paused) {
    isPaused = paused;
    if (!paused && turn === ROBOT) planRobot();
  },
});

const squares = Array.from({ length: SIZE }, (_, row) =>
  Array.from({ length: SIZE }, (_, col) => el('button', { type: 'button', onclick: () => play(row, col) })),
);
const grid = el('div', { className: 'grid', role: 'group', 'aria-label': 'Reversi board', style: '--columns: 8; gap: 3px; background: #14532d; padding: 6px' }, squares.flat());
for (const square of squares.flat()) square.style.borderRadius = '6px';
game.stage.append(grid);

grid.addEventListener('keydown', (event) => {
  const [dr, dc] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key] ?? [];
  if (dr === undefined) return;
  event.preventDefault();
  const at = squares.flat().indexOf(document.activeElement);
  squares[Math.floor(at / SIZE) + dr]?.[(at % SIZE) + dc]?.focus();
});

/** The discs that a move would flip. */
function flips(position, row, col, player) {
  if (position[row][col]) return [];
  return WAYS.flatMap(([dr, dc]) => {
    const line = [];
    let [r, c] = [row + dr, col + dc];
    while (position[r]?.[c] === 3 - player) {
      line.push([r, c]);
      [r, c] = [r + dr, c + dc];
    }
    return position[r]?.[c] === player ? line : [];
  });
}

const movesFor = (position, player) =>
  position.flatMap((cells, row) => cells.flatMap((_, col) => (flips(position, row, col, player).length > 0 ? [[row, col]] : [])));

function after(position, [row, col], player) {
  const next = position.map((cells) => [...cells]);
  for (const [r, c] of [[row, col], ...flips(position, row, col, player)]) next[r][c] = player;
  return next;
}

const count = (player) => board.flat().filter((cell) => cell === player).length;

function play(row, col) {
  if (!game.isPlaying() || turn !== YOU || flips(board, row, col, YOU).length === 0) return;
  board = after(board, [row, col], YOU);
  endTurn();
}

function endTurn() {
  const other = 3 - turn;
  if (movesFor(board, other).length > 0) {
    turn = other;
    game.say('');
  } else if (movesFor(board, turn).length > 0) {
    game.say(other === YOU ? 'You cannot move, so the robot goes again' : 'The robot cannot move. Go again!');
  } else {
    draw();
    return finish();
  }
  draw();
  if (turn === ROBOT) planRobot();
}

function planRobot() {
  clearTimeout(robotTimer);
  robotTimer = setTimeout(() => {
    if (isPaused || !game.isPlaying() || turn !== ROBOT) return;
    board = after(board, chooseMove(), ROBOT);
    endTurn();
  }, ROBOT_MS);
}

function chooseMove() {
  const moves = movesFor(board, ROBOT);
  if (skill === 0) return pick(moves);
  const rated = moves.map((move) => {
    const next = after(board, move, ROBOT);
    let value = rate(next);
    // Looking ahead: how good is the best answer?
    if (skill === 2) value = Math.min(value, ...movesFor(next, YOU).map((reply) => rate(after(next, reply, YOU))));
    return { move, value };
  });
  const best = Math.max(...rated.map(({ value }) => value));
  return pick(rated.filter(({ value }) => value === best)).move;
}

/** How good a position is for the robot. */
function rate(position) {
  let value = 0;
  position.forEach((cells, row) => cells.forEach((cell, col) => {
    if (cell) value += cell === ROBOT ? VALUE[row][col] : -VALUE[row][col];
  }));
  return value + 3 * (movesFor(position, ROBOT).length - movesFor(position, YOU).length);
}

function draw() {
  const hints = turn === YOU ? new Set(movesFor(board, YOU).map(String)) : new Set();
  board.forEach((cells, row) => cells.forEach((cell, col) => {
    const square = squares[row][col];
    const canPlay = hints.has(`${row},${col}`);
    const disc = cell === YOU ? 'radial-gradient(circle, #ff8552 62%, #1f7a43 64%)' : cell === ROBOT ? 'radial-gradient(circle, #f4f7fb 62%, #1f7a43 64%)' : canPlay ? 'radial-gradient(circle, #ffd23f 14%, #1f7a43 16%)' : '#1f7a43';
    square.style.background = disc;
    square.setAttribute('aria-label', `Row ${row + 1}, column ${col + 1}: ${cell === YOU ? 'yours' : cell === ROBOT ? 'robot' : canPlay ? 'you can play here' : 'empty'}`);
  }));
  game.setScore(count(YOU));
  game.setInfo(`🟠 ${count(YOU)} · ⚪ ${count(ROBOT)} ${turn === YOU ? '' : '· 🤖 …'}`);
}

function finish() {
  const [mine, theirs] = [count(YOU), count(ROBOT)];
  const won = mine > theirs;
  game.over({
    score: mine + (won ? 50 * (skill + 1) : 0),
    message: won ? 'You won!' : mine === theirs ? 'A draw!' : 'The robot won this time',
    meta: { mine, theirs },
  });
}
