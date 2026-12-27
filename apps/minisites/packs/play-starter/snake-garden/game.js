import { createCanvas, createGame, loop, onDirection, pick } from '../shared/kidnet-play.js';

const COUNT = 17;
const CELL = 32;
const SIZE = COUNT * CELL;
const STEPS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const FRUIT = ['🍎', '🍓', '🍐', '🍊', '🍇'];

let snake, heading, queue, fruit, score, wait, pace, hasWalls;

const game = createGame({
  title: 'Snake Garden',
  how: 'Swipe, or use the arrow keys, to turn. Eat the fruit to grow, and do not bite your tail!',
  levels: ['Open garden', 'Hedges'],
  start(level) {
    hasWalls = level === 1;
    snake = [[8, 9], [7, 9], [6, 9]];
    heading = 'right';
    queue = [];
    score = 0;
    pace = hasWalls ? 0.15 : 0.18;
    wait = 0.6;
    placeFruit();
    game.setInfo(hasWalls ? 'Mind the hedges' : 'The edges join up');
  },
});
const { canvas, pen } = createCanvas(game, SIZE, SIZE, 'A snake in a garden');

const isSnake = ([x, y], body = snake) => body.some(([bx, by]) => bx === x && by === y);

function placeFruit() {
  const free = Array.from({ length: COUNT * COUNT }, (_, index) => [index % COUNT, Math.floor(index / COUNT)]).filter((spot) => !isSnake(spot));
  fruit = { spot: pick(free), picture: pick(FRUIT) };
}

onDirection(game, canvas, (direction) => {
  // Two quick turns in a row both count, one step after the other.
  const last = queue.at(-1) ?? heading;
  const isSameLine = STEPS[last][0] === 0 ? STEPS[direction][0] === 0 : STEPS[direction][1] === 0;
  if (!isSameLine && queue.length < 2) queue.push(direction);
});

function step(seconds) {
  wait -= seconds;
  if (wait <= 0) {
    wait += pace;
    move();
  }
  draw();
}

function move() {
  heading = queue.shift() ?? heading;
  let [x, y] = snake[0];
  x += STEPS[heading][0];
  y += STEPS[heading][1];
  const isOutside = x < 0 || y < 0 || x >= COUNT || y >= COUNT;
  if (!hasWalls) [x, y] = [(x + COUNT) % COUNT, (y + COUNT) % COUNT];
  // The tail moves out of the way, so its square is free.
  if ((isOutside && hasWalls) || isSnake([x, y], snake.slice(0, -1))) {
    return game.over({ score, message: 'Oops! A bump', meta: { length: snake.length } });
  }
  snake.unshift([x, y]);
  if (x !== fruit.spot[0] || y !== fruit.spot[1]) {
    snake.pop();
    return;
  }
  score += 10;
  game.setScore(score);
  pace = Math.max(0.085, pace - 0.002);
  if (snake.length === COUNT * COUNT) return game.over({ score: score + 1000, message: 'You filled the garden!' });
  placeFruit();
}

function draw() {
  for (let y = 0; y < COUNT; y++) {
    for (let x = 0; x < COUNT; x++) {
      pen.fillStyle = (x + y) % 2 ? '#bfe3a8' : '#cdebb8';
      pen.fillRect(x * CELL, y * CELL, CELL, CELL);
    }
  }
  if (hasWalls) {
    pen.strokeStyle = '#2f6b3a';
    pen.lineWidth = 8;
    pen.strokeRect(2, 2, SIZE - 4, SIZE - 4);
  }
  pen.font = `${CELL * 0.85}px system-ui, sans-serif`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = '#1d2b36';
  pen.fillText(fruit.picture, (fruit.spot[0] + 0.5) * CELL, (fruit.spot[1] + 0.56) * CELL);

  snake.forEach(([x, y], index) => {
    pen.fillStyle = index === 0 ? '#6a3fb0' : index % 2 ? '#8a5fd0' : '#7a4fc0';
    pen.beginPath();
    pen.arc((x + 0.5) * CELL, (y + 0.5) * CELL, CELL * (index === 0 ? 0.52 : 0.45), 0, Math.PI * 2);
    pen.fill();
  });
  const [hx, hy] = snake[0];
  const [dx, dy] = STEPS[heading];
  for (const side of [-1, 1]) {
    const ex = (hx + 0.5 + dx * 0.16 + dy * side * 0.2) * CELL;
    const ey = (hy + 0.5 + dy * 0.16 + dx * side * 0.2) * CELL;
    pen.fillStyle = '#fff';
    pen.beginPath();
    pen.arc(ex, ey, 5, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = '#1d2b36';
    pen.beginPath();
    pen.arc(ex + dx * 2, ey + dy * 2, 2.5, 0, Math.PI * 2);
    pen.fill();
  }
}

loop(game, step);
