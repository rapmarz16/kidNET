import { createGame, el, onDirection, pick } from '../shared/kidnet-play.js';

const SIZE = 4;
const COLORS = {
  2: '#fff4e0', 4: '#ffe3b3', 8: '#ffc27a', 16: '#ffa552', 32: '#ff8552', 64: '#f2643d', 128: '#8fd3a8',
  256: '#5dbd84', 512: '#2f9e8f', 1024: '#2478cc', 2048: '#8a4fbf',
};
const DARK_FROM = 512;

let cells = [];
let score = 0;
let hasWon = false;

const game = createGame({
  title: '2048 Tiles',
  how: 'Swipe, or use the arrow keys. Two tiles with the same number join into one.',
  start() {
    cells = Array(SIZE * SIZE).fill(0);
    score = 0;
    hasWon = false;
    addTile();
    addTile();
    draw();
  },
});

const tiles = Array.from({ length: SIZE * SIZE }, () => el('div', { style: 'background: #e8d9cb' }));
const grid = el('div', { className: 'grid', role: 'img', 'aria-label': 'Four by four tiles' }, tiles);
game.stage.append(grid);

function addTile() {
  const empty = cells.flatMap((value, index) => (value === 0 ? [index] : []));
  cells[pick(empty)] = Math.random() < 0.9 ? 2 : 4;
}

/** The cells of each row or column, starting from the side the tiles move towards. */
function lines(direction) {
  return Array.from({ length: SIZE }, (_, line) => {
    const indexes = Array.from({ length: SIZE }, (_, step) =>
      direction === 'left' || direction === 'right' ? line * SIZE + step : step * SIZE + line,
    );
    return direction === 'right' || direction === 'down' ? indexes.reverse() : indexes;
  });
}

function slide(direction) {
  const next = [...cells];
  let gained = 0;
  for (const indexes of lines(direction)) {
    const values = indexes.map((index) => cells[index]).filter(Boolean);
    const merged = [];
    while (values.length > 0) {
      const value = values.shift();
      if (value === values[0]) {
        values.shift();
        merged.push(value * 2);
        gained += value * 2;
      } else merged.push(value);
    }
    indexes.forEach((index, step) => (next[index] = merged[step] ?? 0));
  }
  return { next, gained, moved: next.some((value, index) => value !== cells[index]) };
}

function draw() {
  tiles.forEach((tile, index) => {
    const value = cells[index];
    tile.textContent = value || '';
    tile.style.background = value ? (COLORS[value] ?? '#1d2b36') : '#e8d9cb';
    tile.style.color = value >= DARK_FROM ? '#fff' : '#1d2b36';
    tile.style.fontSize = value >= 1000 ? 'clamp(1rem, 5vmin, 2.2rem)' : '';
  });
  grid.setAttribute('aria-label', Array.from({ length: SIZE }, (_, row) => cells.slice(row * SIZE, (row + 1) * SIZE).map((value) => value || 'empty').join(' ')).join('; '));
  game.setScore(score);
}

onDirection(game, grid, (direction) => {
  const { next, gained, moved } = slide(direction);
  if (!moved) return;
  cells = next;
  score += gained;
  addTile();
  draw();
  const top = Math.max(...cells);
  if (top >= 2048 && !hasWon) {
    hasWon = true;
    game.say('🎉 You made 2048! Keep going if you like.');
  }
  if (!['up', 'left', 'down', 'right'].some((way) => slide(way).moved)) {
    game.over({ score, message: hasWon ? 'Amazing!' : 'No more moves', meta: { biggest: top } });
  }
});
