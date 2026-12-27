import { createCanvas, createGame, loop, shuffle } from '../shared/kidnet-play.js';

const WIDTH = 600;
const HEIGHT = 600;
const COLORS = ['#ff8fa3', '#ffc27a', '#95e0a4', '#8fd0ff'];
const LANES = [90, 230, 370, 510];
const RADIUS = 56;
const LIVES = 3;

let level, question, balloons, height, speed, score, solved, lives, flash;

const between = (low, high) => low + Math.floor(Math.random() * (high - low + 1));

/** One maker per level. Each returns the text and its answer. */
const MAKERS = [
  () => {
    const [a, b] = [between(1, 9), between(1, 9)];
    return Math.random() < 0.6 ? [`${a} + ${b}`, a + b] : [`${a + b} − ${b}`, a];
  },
  () => {
    const [a, b] = [between(6, 45), between(4, 45)];
    return Math.random() < 0.5 ? [`${a} + ${b}`, a + b] : [`${a + b} − ${b}`, a];
  },
  () => {
    const [a, b] = [between(2, 12), between(2, 12)];
    return Math.random() < 0.6 ? [`${a} × ${b}`, a * b] : [`${a * b} ÷ ${b}`, a];
  },
];

const game = createGame({
  title: 'Math Blaster',
  how: 'Pop the balloon with the right answer. Tap it, or press 1, 2, 3 or 4.',
  levels: ['Up to 18', 'Up to 90', '× and ÷'],
  start(chosen) {
    level = chosen;
    score = 0;
    solved = 0;
    lives = LIVES;
    speed = 42;
    flash = null;
    ask();
    showLives();
  },
});
const { canvas, pen, locate } = createCanvas(game, WIDTH, HEIGHT, 'Four balloons with numbers');

const showLives = () => game.setInfo('❤️'.repeat(lives));

function ask() {
  const [text, answer] = MAKERS[level]();
  const near = new Set();
  // Wrong answers are close to the right one, so guessing by size does not work.
  while (near.size < 3) {
    const wrong = answer + between(-10, 10);
    if (wrong !== answer && wrong >= 0) near.add(wrong);
  }
  question = { text, answer };
  height = HEIGHT + RADIUS;
  balloons = shuffle([answer, ...near]).map((value, index) => ({ value, x: LANES[index], color: COLORS[index], isPopped: false }));
  game.say(`${text} = ?  ${balloons.map(({ value }, index) => `${index + 1}: ${value}`).join(', ')}`, { isQuiet: true });
}

function choose(index) {
  const balloon = balloons[index];
  if (!game.isPlaying() || flash || balloon.isPopped) return;
  balloon.isPopped = true;
  if (balloon.value === question.answer) {
    solved += 1;
    score += 10 + Math.round(Math.max(0, height / HEIGHT) * 10);
    speed = Math.min(110, speed + 2);
    game.setScore(score);
    flash = { text: 'Yes!', left: 0.6, next: true };
  } else miss();
}

function miss() {
  lives -= 1;
  showLives();
  flash = { text: `${question.text} = ${question.answer}`, left: 1.8, next: true };
}

function step(seconds) {
  if (flash) {
    flash.left -= seconds;
    if (flash.left <= 0) {
      flash = null;
      if (lives === 0) return game.over({ score, message: 'Great thinking!', meta: { solved } });
      ask();
    }
  } else {
    height -= speed * seconds;
    if (height < 70) miss();
  }
  draw();
}

function draw() {
  const sky = pen.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#bfe3ff');
  sky.addColorStop(1, '#fdf3ea');
  pen.fillStyle = sky;
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  balloons.forEach(({ value, x, color, isPopped }, index) => {
    if (isPopped) return;
    const y = height + Math.sin(height / 30 + index * 2) * 8;
    pen.strokeStyle = '#4d606e';
    pen.lineWidth = 2;
    pen.beginPath();
    pen.moveTo(x, y + RADIUS);
    pen.quadraticCurveTo(x + 10, y + RADIUS + 25, x, y + RADIUS + 50);
    pen.stroke();
    pen.fillStyle = color;
    pen.beginPath();
    pen.ellipse(x, y, RADIUS * 0.92, RADIUS, 0, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = '#1d2b36';
    pen.font = '800 38px system-ui, sans-serif';
    pen.fillText(String(value), x, y);
    pen.font = '600 16px system-ui, sans-serif';
    pen.fillText(String(index + 1), x, y + 34);
  });
  // The sum stays in front of the balloons.
  pen.fillStyle = '#1d2b36';
  pen.fillRect(0, 0, WIDTH, 70);
  pen.fillStyle = '#fff';
  pen.font = '800 40px system-ui, sans-serif';
  pen.fillText(flash ? flash.text : `${question.text} = ?`, WIDTH / 2, 37);
}

canvas.addEventListener('pointerdown', (event) => {
  if (!game.isPlaying()) return;
  const [x, y] = locate(event);
  const index = balloons.findIndex((balloon) => Math.hypot(balloon.x - x, height - y) < RADIUS + 12);
  if (index >= 0) choose(index);
});
addEventListener('keydown', (event) => {
  const index = ['1', '2', '3', '4'].indexOf(event.key);
  if (index >= 0 && game.isPlaying()) choose(index);
});
loop(game, step);
