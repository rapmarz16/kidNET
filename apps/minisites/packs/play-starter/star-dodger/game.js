import { createCanvas, createGame, heldKeys, loop } from '../shared/kidnet-play.js';

const WIDTH = 480;
const HEIGHT = 600;
const SHIP = 18;

let ship, target, rocks, stars, time, score, collected, shields, safeUntil, nextRock, nextStar;

const game = createGame({
  title: 'Star Dodger',
  how: 'Drag anywhere, or use the arrow keys, to fly. Collect the stars and keep away from the rocks.',
  start() {
    ship = { x: WIDTH / 2, y: HEIGHT - 100 };
    target = null;
    rocks = [];
    stars = [];
    time = 0;
    score = 0;
    collected = 0;
    shields = 3;
    safeUntil = 2;
    nextRock = 1.2;
    nextStar = 0.8;
    showShields();
  },
});
const { canvas, pen, locate } = createCanvas(game, WIDTH, HEIGHT, 'A small spaceship among stars and rocks');
const keys = heldKeys();
const backdrop = Array.from({ length: 60 }, () => ({ x: Math.random() * WIDTH, y: Math.random() * HEIGHT, depth: 0.3 + Math.random() * 0.7 }));

const showShields = () => game.setInfo(shields > 0 ? '🛡️'.repeat(shields) : 'Last chance!');

function step(seconds) {
  time += seconds;
  fly(seconds);

  // It gets busier slowly, and stops getting harder after two minutes.
  const pace = 1 + Math.min(time, 120) / 60;
  nextRock -= seconds * pace;
  if (nextRock < 0) {
    nextRock = 0.75 + Math.random() * 0.4;
    const radius = 14 + Math.random() * 22;
    rocks.push({
      x: Math.random() * WIDTH, y: -radius, radius,
      dx: (Math.random() - 0.5) * 60, dy: (90 + Math.random() * 70) * Math.sqrt(pace),
      turn: 0, spin: (Math.random() - 0.5) * 3,
      shape: Array.from({ length: 9 }, () => 0.78 + Math.random() * 0.22),
    });
  }
  nextStar -= seconds;
  if (nextStar < 0) {
    nextStar = 1.1;
    stars.push({ x: 30 + Math.random() * (WIDTH - 60), y: -20, dy: 130 });
  }

  for (const thing of [...rocks, ...stars]) {
    thing.x += (thing.dx ?? 0) * seconds;
    thing.y += thing.dy * seconds;
  }
  for (const rock of rocks) rock.turn += rock.spin * seconds;
  const distance = (thing) => Math.hypot(thing.x - ship.x, thing.y - ship.y);

  stars = stars.filter((star) => {
    if (distance(star) < SHIP + 18) {
      collected += 1;
      return false;
    }
    return star.y < HEIGHT + 30;
  });
  rocks = rocks.filter((rock) => rock.y < HEIGHT + 50);
  if (time > safeUntil && rocks.some((rock) => distance(rock) < SHIP * 0.75 + rock.radius * 0.85)) {
    shields -= 1;
    safeUntil = time + 2;
    if (shields < 0) {
      draw();
      return game.over({ score, message: 'What a flight!', meta: { stars: collected, seconds: Math.floor(time) } });
    }
    showShields();
  }
  score = collected * 25 + Math.floor(time) * 2;
  game.setScore(score);
  draw(seconds);
}

function fly(seconds) {
  const speed = 330 * seconds;
  if (target) {
    const [dx, dy] = [target[0] - ship.x, target[1] - ship.y];
    const far = Math.hypot(dx, dy);
    const part = far === 0 ? 0 : Math.min(1, (speed * 1.8) / far);
    ship.x += dx * part;
    ship.y += dy * part;
  }
  if (keys.has('left')) ship.x -= speed;
  if (keys.has('right')) ship.x += speed;
  if (keys.has('up')) ship.y -= speed;
  if (keys.has('down')) ship.y += speed;
  ship.x = Math.min(WIDTH - SHIP, Math.max(SHIP, ship.x));
  ship.y = Math.min(HEIGHT - SHIP, Math.max(SHIP, ship.y));
}

function draw(seconds = 0) {
  pen.fillStyle = '#121a33';
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  for (const dot of backdrop) {
    dot.y = (dot.y + 40 * dot.depth * seconds) % HEIGHT;
    pen.fillStyle = `rgb(255 255 255 / ${dot.depth * 60}%)`;
    pen.fillRect(dot.x, dot.y, 2, 2);
  }
  for (const star of stars) drawStar(star.x, star.y);
  for (const rock of rocks) {
    pen.fillStyle = '#9b8f86';
    pen.strokeStyle = '#6d625a';
    pen.lineWidth = 3;
    pen.beginPath();
    rock.shape.forEach((size, index) => {
      const angle = rock.turn + (index / rock.shape.length) * Math.PI * 2;
      pen.lineTo(rock.x + Math.cos(angle) * rock.radius * size, rock.y + Math.sin(angle) * rock.radius * size);
    });
    pen.closePath();
    pen.fill();
    pen.stroke();
  }
  drawShip();
}

function drawStar(x, y) {
  pen.fillStyle = '#ffd23f';
  pen.beginPath();
  for (let i = 0; i < 10; i++) {
    const size = i % 2 ? 7 : 16;
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2 + Math.sin(time * 2) * 0.2;
    pen.lineTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size);
  }
  pen.closePath();
  pen.fill();
}

function drawShip() {
  const { x, y } = ship;
  if (time < safeUntil) {
    pen.strokeStyle = '#7fd6ff';
    pen.lineWidth = 3;
    pen.beginPath();
    pen.arc(x, y, SHIP + 12, 0, Math.PI * 2);
    pen.stroke();
  }
  pen.fillStyle = '#ff8552';
  pen.beginPath();
  pen.moveTo(x - 7, y + SHIP - 2);
  pen.lineTo(x, y + SHIP + 12 + Math.sin(time * 30) * 4);
  pen.lineTo(x + 7, y + SHIP - 2);
  pen.fill();
  pen.fillStyle = '#e8f1ff';
  pen.beginPath();
  pen.moveTo(x, y - SHIP - 4);
  pen.quadraticCurveTo(x + SHIP, y, x + SHIP, y + SHIP);
  pen.lineTo(x - SHIP, y + SHIP);
  pen.quadraticCurveTo(x - SHIP, y, x, y - SHIP - 4);
  pen.fill();
  pen.fillStyle = '#2478cc';
  pen.beginPath();
  pen.arc(x, y + 2, 6, 0, Math.PI * 2);
  pen.fill();
}

canvas.addEventListener('pointerdown', (event) => {
  canvas.setPointerCapture(event.pointerId);
  target = locate(event);
});
canvas.addEventListener('pointermove', (event) => {
  if (event.buttons > 0) target = locate(event);
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => (target = null));
loop(game, step);
