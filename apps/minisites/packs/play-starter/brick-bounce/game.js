import { createCanvas, createGame, heldKeys, loop, roundRect } from '../shared/kidnet-play.js';

const WIDTH = 480;
const HEIGHT = 600;
const COLUMNS = 8;
const BRICK = { width: 52, height: 22, gap: 6, top: 60 };
const COLORS = ['#ff6b5e', '#ffa552', '#ffd23f', '#5dbd84', '#4aa8e0', '#a77bd8'];
const PADDLE_Y = HEIGHT - 40;
const RADIUS = 9;

let bricks, paddle, ball, lives, score, stageNumber, isStuck;

const game = createGame({
  title: 'Brick Bounce',
  how: 'Slide your finger or mouse, or use the arrow keys, to move the bat. Tap or press Space to launch.',
  levels: ['Gentle', 'Lively'],
  start(level) {
    lives = 3;
    score = 0;
    stageNumber = 1;
    paddle = { x: WIDTH / 2, width: level === 0 ? 120 : 90, speed: level === 0 ? 280 : 370 };
    buildStage();
  },
});
const { canvas, pen, locate } = createCanvas(game, WIDTH, HEIGHT, 'Bricks above a moving bat');
const keys = heldKeys();

function buildStage() {
  const rows = Math.min(3 + stageNumber, 8);
  const left = (WIDTH - COLUMNS * (BRICK.width + BRICK.gap) + BRICK.gap) / 2;
  bricks = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < COLUMNS; col++) {
      // Every other stage leaves gaps, so the walls look different.
      if (stageNumber % 2 === 0 && (row + col) % 3 === 0) continue;
      bricks.push({
        x: left + col * (BRICK.width + BRICK.gap),
        y: BRICK.top + row * (BRICK.height + BRICK.gap),
        color: COLORS[row % COLORS.length],
      });
    }
  }
  resetBall();
}

function resetBall() {
  isStuck = true;
  ball = { x: paddle.x, y: PADDLE_Y - RADIUS, dx: 0, dy: 0 };
  game.setInfo(`${'❤️'.repeat(lives)} · Wall ${stageNumber}`);
}

function launch() {
  if (!isStuck || !game.isPlaying()) return;
  isStuck = false;
  aim((Math.random() - 0.5) * 0.8);
}

/** Sends the ball up. `angle` is measured from straight up, in radians. */
function aim(angle) {
  const speed = paddle.speed * (1 + 0.06 * (stageNumber - 1));
  ball.dx = Math.sin(angle) * speed;
  ball.dy = -Math.cos(angle) * speed;
}

function step(seconds) {
  if (keys.has('left')) paddle.x -= 460 * seconds;
  if (keys.has('right')) paddle.x += 460 * seconds;
  paddle.x = Math.min(WIDTH - paddle.width / 2, Math.max(paddle.width / 2, paddle.x));

  if (isStuck) ball.x = paddle.x;
  else {
    // Small steps, so that a fast ball cannot pass through a brick.
    const steps = 4;
    for (let i = 0; i < steps && !isStuck; i++) moveBall(seconds / steps);
  }
  draw();
}

function moveBall(seconds) {
  ball.x += ball.dx * seconds;
  ball.y += ball.dy * seconds;
  if (ball.x < RADIUS) ball.dx = Math.abs(ball.dx);
  if (ball.x > WIDTH - RADIUS) ball.dx = -Math.abs(ball.dx);
  if (ball.y < RADIUS) ball.dy = Math.abs(ball.dy);

  const offset = (ball.x - paddle.x) / (paddle.width / 2);
  if (ball.dy > 0 && ball.y > PADDLE_Y - RADIUS && ball.y < PADDLE_Y + 12 && Math.abs(offset) < 1.1) {
    aim(Math.max(-1, Math.min(1, offset)) * 1.05);
  }
  if (ball.y > HEIGHT + 20) {
    lives -= 1;
    if (lives === 0) game.over({ score, meta: { walls: stageNumber } });
    else resetBall();
    return;
  }

  const hit = bricks.findIndex((brick) => {
    const nearX = Math.max(brick.x, Math.min(ball.x, brick.x + BRICK.width));
    const nearY = Math.max(brick.y, Math.min(ball.y, brick.y + BRICK.height));
    return Math.hypot(ball.x - nearX, ball.y - nearY) < RADIUS;
  });
  if (hit < 0) return;
  const [brick] = bricks.splice(hit, 1);
  const overX = BRICK.width / 2 + RADIUS - Math.abs(ball.x - (brick.x + BRICK.width / 2));
  const overY = BRICK.height / 2 + RADIUS - Math.abs(ball.y - (brick.y + BRICK.height / 2));
  if (overX < overY) ball.dx = Math.abs(ball.dx) * Math.sign(ball.x - (brick.x + BRICK.width / 2) || 1);
  else ball.dy = Math.abs(ball.dy) * Math.sign(ball.y - (brick.y + BRICK.height / 2) || 1);
  score += 10;
  game.setScore(score);
  if (bricks.length === 0) {
    score += 100;
    game.setScore(score);
    stageNumber += 1;
    buildStage();
  }
}

function draw() {
  pen.fillStyle = '#22304a';
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  for (const brick of bricks) {
    pen.fillStyle = brick.color;
    roundRect(pen, brick.x, brick.y, BRICK.width, BRICK.height, 6);
    pen.fill();
  }
  pen.fillStyle = '#ffe3a8';
  roundRect(pen, paddle.x - paddle.width / 2, PADDLE_Y, paddle.width, 14, 7);
  pen.fill();
  pen.fillStyle = '#fff';
  pen.beginPath();
  pen.arc(ball.x, ball.y, RADIUS, 0, Math.PI * 2);
  pen.fill();
  if (isStuck) {
    pen.font = '700 22px system-ui, sans-serif';
    pen.textAlign = 'center';
    pen.fillText('Tap or press Space to launch', WIDTH / 2, HEIGHT / 2 + 60);
  }
}

canvas.addEventListener('pointermove', (event) => {
  if (game.isPlaying()) paddle.x = locate(event)[0];
});
canvas.addEventListener('pointerdown', (event) => {
  if (!game.isPlaying()) return;
  paddle.x = locate(event)[0];
  launch();
});
addEventListener('keydown', (event) => {
  if ((event.key === ' ' || event.key === 'ArrowUp') && game.isPlaying()) {
    event.preventDefault();
    launch();
  }
});
loop(game, step);
