import { createCanvas, createGame, loop, pick } from '../shared/kidnet-play.js';

const WIDTH = 600;
const HEIGHT = 600;
const SECONDS = 60;
const COLORS = ['#ff8fa3', '#ffc27a', '#ffe066', '#95e0a4', '#8fd0ff', '#c9a7ff'];
const FRIENDS = ['🐠', '🐙', '🦀', '⭐', '🐬'];

let bubbles, pops, score, left, nextBubble, isGentle;

const game = createGame({
  title: 'Bubble Pop',
  how: 'Tap the bubbles to pop them. Bubbles with a friend inside are worth more!',
  levels: ['Big bubbles', 'All sizes'],
  start(level) {
    isGentle = level === 0;
    bubbles = [];
    pops = [];
    score = 0;
    left = SECONDS;
    nextBubble = 0;
  },
});
const { canvas, pen, locate } = createCanvas(game, WIDTH, HEIGHT, 'Bubbles floating up through the sea');

function step(seconds) {
  left -= seconds;
  if (left <= 0) return game.over({ score, message: 'Pop-tastic!' });
  game.setInfo(`⏳ ${Math.ceil(left)}`);
  nextBubble -= seconds;
  if (nextBubble <= 0) {
    nextBubble = 0.55;
    const radius = isGentle ? 48 + Math.random() * 18 : 26 + Math.random() * 36;
    bubbles.push({
      x: radius + Math.random() * (WIDTH - radius * 2), y: HEIGHT + radius, radius,
      rise: (isGentle ? 60 : 90) + Math.random() * 50, sway: Math.random() * 6,
      color: pick(COLORS), friend: Math.random() < 0.2 ? pick(FRIENDS) : null,
    });
  }
  for (const bubble of bubbles) {
    bubble.y -= bubble.rise * seconds;
    bubble.sway += seconds;
    bubble.x += Math.sin(bubble.sway * 2) * 14 * seconds;
  }
  bubbles = bubbles.filter((bubble) => bubble.y > -bubble.radius);
  for (const pop of pops) pop.age += seconds;
  pops = pops.filter((pop) => pop.age < 0.4);
  draw();
}

canvas.addEventListener('pointerdown', (event) => {
  if (!game.isPlaying()) return;
  const [x, y] = locate(event);
  // The newest bubble is on top. Little fingers get a little extra room.
  let index = bubbles.length - 1;
  while (index >= 0 && Math.hypot(bubbles[index].x - x, bubbles[index].y - y) > bubbles[index].radius + 12) index -= 1;
  if (index < 0) return;
  const [bubble] = bubbles.splice(index, 1);
  const points = bubble.friend ? 5 : bubble.radius < 40 ? 2 : 1;
  score += points;
  game.setScore(score);
  pops.push({ ...bubble, points, age: 0 });
});

function draw() {
  const sea = pen.createLinearGradient(0, 0, 0, HEIGHT);
  sea.addColorStop(0, '#d5f3ff');
  sea.addColorStop(1, '#4aa8e0');
  pen.fillStyle = sea;
  pen.fillRect(0, 0, WIDTH, HEIGHT);
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  for (const { x, y, radius, color, friend } of bubbles) {
    pen.globalAlpha = 0.8;
    pen.fillStyle = color;
    pen.beginPath();
    pen.arc(x, y, radius, 0, Math.PI * 2);
    pen.fill();
    pen.globalAlpha = 1;
    pen.strokeStyle = '#fff';
    pen.lineWidth = 3;
    pen.stroke();
    if (friend) {
      pen.font = `${radius}px system-ui, sans-serif`;
      pen.fillStyle = '#1d2b36';
      pen.fillText(friend, x, y + 3);
    }
    pen.fillStyle = 'rgb(255 255 255 / 75%)';
    pen.beginPath();
    pen.ellipse(x - radius * 0.4, y - radius * 0.45, radius * 0.22, radius * 0.13, -0.7, 0, Math.PI * 2);
    pen.fill();
  }
  for (const { x, y, radius, age, points } of pops) {
    pen.globalAlpha = 1 - age / 0.4;
    pen.strokeStyle = '#fff';
    pen.lineWidth = 5;
    pen.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const [from, to] = [radius * (0.6 + age), radius * (0.9 + age * 1.5)];
      pen.moveTo(x + Math.cos(angle) * from, y + Math.sin(angle) * from);
      pen.lineTo(x + Math.cos(angle) * to, y + Math.sin(angle) * to);
    }
    pen.stroke();
    pen.font = '800 32px system-ui, sans-serif';
    pen.fillStyle = '#1d2b36';
    pen.fillText(`+${points}`, x, y);
    pen.globalAlpha = 1;
  }
}

loop(game, step);
