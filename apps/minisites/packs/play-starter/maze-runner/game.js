import { createCanvas, createGame, onDirection, pick } from '../shared/kidnet-play.js';

const SIZE = 600;
const STEPS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
const FINAL_MAZE = 5;

let cells, count, player, goal, berries, trail, mazeNumber, score, moves, base;

const game = createGame({
  title: 'Maze Runner',
  how: 'Swipe, or use the arrow keys, to walk. Pick the berries on your way to the flag. Five mazes to solve!',
  levels: ['Small', 'Big'],
  start(level) {
    base = level === 0 ? 5 : 9;
    mazeNumber = 0;
    score = 0;
    nextMaze();
  },
});
const { canvas, pen, onResize } = createCanvas(game, SIZE, SIZE, 'A maze seen from above');
onResize(() => cells && draw());

/** Carves a maze where every square can be reached. */
function carve(n) {
  const grid = Array.from({ length: n * n }, () => new Set());
  const seen = new Set([0]);
  const path = [[0, 0]];
  while (path.length > 0) {
    const [x, y] = path.at(-1);
    const ways = Object.entries(STEPS).filter(([, [dx, dy]]) => {
      const [nx, ny] = [x + dx, y + dy];
      return nx >= 0 && ny >= 0 && nx < n && ny < n && !seen.has(ny * n + nx);
    });
    if (ways.length === 0) {
      path.pop();
      continue;
    }
    const [name, [dx, dy]] = pick(ways);
    grid[y * n + x].add(name);
    grid[(y + dy) * n + x + dx].add(OPPOSITE[name]);
    seen.add((y + dy) * n + x + dx);
    path.push([x + dx, y + dy]);
  }
  return grid;
}

function nextMaze() {
  mazeNumber += 1;
  count = base + (mazeNumber - 1) * 2;
  cells = carve(count);
  player = [0, 0];
  goal = [count - 1, count - 1];
  moves = 0;
  trail = new Set(['0,0']);
  berries = new Set();
  while (berries.size < 3) {
    const spot = [Math.floor(Math.random() * count), Math.floor(Math.random() * count)].join();
    if (spot !== '0,0' && spot !== goal.join()) berries.add(spot);
  }
  game.setInfo(`Maze ${mazeNumber} of ${FINAL_MAZE}`);
  draw();
}

const isOpen = (direction) => cells[player[1] * count + player[0]].has(direction);

function walk(direction) {
  if (!isOpen(direction)) return false;
  const [dx, dy] = STEPS[direction];
  player = [player[0] + dx, player[1] + dy];
  moves += 1;
  const spot = player.join();
  trail.add(spot);
  if (berries.delete(spot)) {
    score += 20;
    game.setScore(score);
  }
  return true;
}

onDirection(game, canvas, (direction, isSwipe) => {
  if (!walk(direction)) return;
  // A swipe runs down the corridor to the next choice. A key takes one step.
  while (isSwipe && player.join() !== goal.join() && isOpen(direction) && cells[player[1] * count + player[0]].size === 2) walk(direction);
  if (player.join() === goal.join()) {
    // Points for arriving, and some more for not wandering too far.
    score += 50 + Math.max(0, count * count - moves);
    game.setScore(score);
    if (mazeNumber === FINAL_MAZE) {
      draw();
      return game.over({ score, message: 'You solved every maze!' });
    }
    game.say(`Maze ${mazeNumber} solved!`);
    return nextMaze();
  }
  draw();
});

function draw() {
  const side = SIZE / count;
  pen.fillStyle = '#dff2d8';
  pen.fillRect(0, 0, SIZE, SIZE);
  pen.fillStyle = '#c0e3b4';
  for (const spot of trail) {
    const [x, y] = spot.split(',').map(Number);
    pen.fillRect(x * side, y * side, side, side);
  }
  pen.strokeStyle = '#2f6b3a';
  pen.lineWidth = Math.max(4, side * 0.12);
  pen.lineCap = 'round';
  pen.beginPath();
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      const open = cells[y * count + x];
      if (!open.has('up')) line(x, y, x + 1, y);
      if (!open.has('left')) line(x, y, x, y + 1);
      if (!open.has('right')) line(x + 1, y, x + 1, y + 1);
      if (!open.has('down')) line(x, y + 1, x + 1, y + 1);
    }
  }
  pen.stroke();
  for (const spot of berries) emoji('🍓', ...spot.split(',').map(Number));
  emoji('🏁', ...goal);
  emoji('🐭', ...player);

  function line(x1, y1, x2, y2) {
    pen.moveTo(x1 * side, y1 * side);
    pen.lineTo(x2 * side, y2 * side);
  }
  function emoji(text, x, y) {
    pen.font = `${side * 0.6}px system-ui, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillStyle = '#1d2b36';
    pen.fillText(text, (x + 0.5) * side, (y + 0.54) * side);
  }
}
