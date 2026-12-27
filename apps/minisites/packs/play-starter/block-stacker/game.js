import { createCanvas, createGame, loop, roundRect } from '../shared/kidnet-play.js';

const WIDTH = 400;
const HEIGHT = 600;
const BLOCK = 30;
const PERFECT = 6;

let tower, block, view, score, streak, speed, falling, gentle;

const game = createGame({
  title: 'Block Stacker',
  how: 'Tap, click or press Space to drop the sliding block. The part that hangs over falls off!',
  levels: ['Gentle', 'Quick'],
  start(level) {
    gentle = level === 0;
    speed = gentle ? 110 : 190;
    tower = [{ x: 100, width: 200 }];
    falling = [];
    view = 0;
    score = 0;
    streak = 0;
    nextBlock();
  },
});
const { canvas, pen } = createCanvas(game, WIDTH, HEIGHT, 'A tower of blocks');

const colour = (index) => `hsl(${(index * 23 + 10) % 360} 75% 62%)`;

function nextBlock() {
  const { width } = tower.at(-1);
  const fromLeft = tower.length % 2 === 0;
  block = { x: fromLeft ? 0 : WIDTH - width, width, direction: fromLeft ? 1 : -1 };
}

function drop() {
  if (!game.isPlaying()) return;
  const below = tower.at(-1);
  let { x, width } = block;
  const offset = x - below.x;
  if (Math.abs(offset) <= PERFECT) {
    // Close enough counts as perfect, and a few in a row win some width back.
    streak += 1;
    x = below.x;
    if (streak % 3 === 0) {
      width = Math.min(200, width + 20);
      x = Math.max(0, Math.min(WIDTH - width, x - 10));
    }
    game.say(streak > 1 ? `Perfect × ${streak}!` : 'Perfect!');
  } else {
    streak = 0;
    game.say('');
    const left = Math.max(x, below.x);
    const right = Math.min(x + width, below.x + below.width);
    const level = tower.length;
    if (right <= left) {
      return game.over({ score, message: `${score} ${score === 1 ? 'block' : 'blocks'} high!` });
    }
    const cut = offset > 0 ? { x: right, width: x + width - right } : { x, width: left - x };
    falling.push({ ...cut, y: 0, level });
    [x, width] = [left, right - left];
  }
  tower.push({ x, width });
  score += 1;
  game.setScore(score);
  speed = Math.min(gentle ? 260 : 420, speed + (gentle ? 4 : 8));
  nextBlock();
}

function step(seconds) {
  block.x += block.direction * speed * seconds;
  if (block.x < 0) [block.x, block.direction] = [0, 1];
  if (block.x > WIDTH - block.width) [block.x, block.direction] = [WIDTH - block.width, -1];
  for (const piece of falling) piece.y += 420 * seconds;
  falling = falling.filter((piece) => piece.y < HEIGHT);
  // The view climbs with the tower.
  const wanted = Math.max(0, tower.length * BLOCK - HEIGHT * 0.55);
  view += (wanted - view) * Math.min(1, seconds * 5);
  draw();
}

function draw() {
  const sky = pen.createLinearGradient(0, 0, 0, HEIGHT);
  const height = Math.min(1, tower.length / 60);
  sky.addColorStop(0, `hsl(${210 + height * 30} 70% ${82 - height * 50}%)`);
  sky.addColorStop(1, `hsl(${200 + height * 20} 80% ${92 - height * 40}%)`);
  pen.fillStyle = sky;
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  const top = (level) => HEIGHT - 20 - (level + 1) * BLOCK + view;
  pen.fillStyle = '#7cb66c';
  pen.fillRect(0, HEIGHT - 20 + view, WIDTH, 40);
  const paint = (piece, level, y) => {
    if (y > HEIGHT || y < -BLOCK) return;
    pen.fillStyle = colour(level);
    roundRect(pen, piece.x, y, piece.width, BLOCK - 2, Math.min(6, piece.width / 2));
    pen.fill();
  };
  tower.forEach((piece, level) => paint(piece, level, top(level)));
  for (const piece of falling) paint(piece, piece.level, top(piece.level) + piece.y);
  paint(block, tower.length, top(tower.length));
}

canvas.addEventListener('pointerdown', drop);
addEventListener('keydown', (event) => {
  if (event.repeat || !game.isPlaying() || (event.key !== ' ' && event.key !== 'Enter')) return;
  if (document.activeElement?.tagName === 'BUTTON') return;
  event.preventDefault();
  drop();
});
loop(game, step);
