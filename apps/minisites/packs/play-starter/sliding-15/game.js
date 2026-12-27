import { createGame, el, onDirection, pick } from '../shared/kidnet-play.js';

const DELTA = { up: [1, 0], down: [-1, 0], left: [0, 1], right: [0, -1] };

let size = 4;
let cells = [];
let moves = 0;
let par = 0;

const grid = el('div', { className: 'grid', role: 'group', 'aria-label': 'Sliding tiles' });

const game = createGame({
  title: 'Sliding 15',
  how: 'Put the numbers in order, with the gap at the end. Tap a tile next to the gap, swipe, or use the arrow keys.',
  levels: ['3 × 3', '4 × 4', '5 × 5'],
  start(level) {
    size = level + 3;
    par = size ** 3;
    moves = 0;
    cells = Array.from({ length: size * size }, (_, index) => (index + 1) % (size * size));
    // Mixing with real moves means that it can always be solved.
    let last = -1;
    do {
      for (let i = 0; i < size ** 4; i++) {
        const gap = cells.indexOf(0);
        const next = pick(neighbours(gap).filter((index) => index !== last));
        swap(gap, next);
        last = gap;
      }
    } while (isSolved());
    grid.style.setProperty('--columns', size);
    draw();
  },
});
game.stage.append(grid);

function neighbours(index) {
  const [row, col] = [Math.floor(index / size), index % size];
  return [[row - 1, col], [row + 1, col], [row, col - 1], [row, col + 1]]
    .filter(([r, c]) => r >= 0 && c >= 0 && r < size && c < size)
    .map(([r, c]) => r * size + c);
}

const swap = (a, b) => ([cells[a], cells[b]] = [cells[b], cells[a]]);
const isSolved = () => cells.every((value, index) => value === (index + 1) % cells.length);

/** Slides every tile between the chosen one and the gap. */
function slide(index) {
  if (!game.isPlaying()) return;
  const gap = cells.indexOf(0);
  const [row, col] = [Math.floor(index / size), index % size];
  const [gapRow, gapCol] = [Math.floor(gap / size), gap % size];
  if (index === gap || (row !== gapRow && col !== gapCol)) return;
  const step = row === gapRow ? Math.sign(col - gapCol) : Math.sign(row - gapRow) * size;
  for (let at = gap; at !== index; at += step) {
    swap(at, at + step);
    moves += 1;
  }
  draw();
  if (!isSolved()) return;
  // Always worth something, and more with fewer moves and a bigger board.
  const score = size * 100 + Math.max(0, Math.round((par * 4 - moves) * 2));
  game.over({ score, message: 'Solved it!', meta: { moves } });
}

function draw() {
  grid.replaceChildren(
    ...cells.map((value, index) =>
      value === 0
        ? el('div', { style: 'background: transparent', 'aria-hidden': 'true' })
        : el('button', {
            type: 'button', onclick: () => slide(index),
            style: `background: ${value === index + 1 ? '#8fd3a8' : '#fff4e0'}`,
          }, String(value)),
    ),
  );
  game.setInfo(`${moves} ${moves === 1 ? 'move' : 'moves'}`);
}

onDirection(game, grid, (direction) => {
  const gap = cells.indexOf(0);
  const [dr, dc] = DELTA[direction];
  const [row, col] = [Math.floor(gap / size) + dr, (gap % size) + dc];
  if (row >= 0 && col >= 0 && row < size && col < size) slide(row * size + col);
});
