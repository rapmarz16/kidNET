import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, coral, near, tau } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

const tasks = [
  [480, 60],
  [600, 30],
  [720, 15],
  [845, 10],
  [960, 45],
  [1065, 30],
  [690, 90],
  [1395, 65],
  [345, 100],
  [1170, 135],
];
let time, goal, hand, last;
function clock(n) {
  const h = Math.floor(n / 60);
  return (h % 12 || 12) + ':' + String(n % 60).padStart(2, '0') + (h < 12 ? ' am' : ' pm');
}
function adjust(u, delta) {
  time = (time + delta + 1440) % 1440;
  if (time === goal && !u.free) {
    tone(620, 0.9);
    tone(1240, 0.5, 'sine', 0.1);
    u.win('Right on time!');
  } else u.say(clock(time));
}
function angle(x, y) {
  return Math.atan2(x - 480, 218 - y);
}
function drag(u, x, y) {
  if (!hand || near(x, y, 480, 218, 25)) return;
  const a = angle(x, y),
    tick = tau / hand;
  const diff = Math.round((((a - last + tau * 1.5) % tau) - tau / 2) / tick);
  if (diff) {
    last += diff * tick;
    adjust(u, diff * (hand === 12 ? 60 : 1));
  }
}
academy({
  count: tasks.length,
  start(u) {
    const [start, n] = tasks[u.level];
    time = start;
    hand = 0;
    goal = (start + n) % 1440;
    u.task(
      u.free ? 'Move the hands' : u.level < 5 ? 'Show ' + clock(goal) : clock(start) + ' + ' + n + ' minutes',
      ['Short hand • hours. Long hand • minutes.', 'Each big number is 5 minutes.', 'Aim for ' + clock(goal)],
      'Drag a hand or tap the buttons.',
    );
    for (const n of [-60, -5, -1, 1, 5, 60])
      u.button((n < 0 ? '−' : '+') + (Math.abs(n) === 60 ? '1 h' : Math.abs(n) + ' m'), () => adjust(u, n));
    u.button('Bell', () => {
      tone(520, 1);
      tone(780, 0.8, 'sine', 0.04);
    });
  },
  press(u, x, y) {
    if (!near(x, y, 480, 218, 197)) return;
    const a = angle(x, y);
    const dist = (n) => Math.abs(Math.sin((a - (tau * time) / n) / 2));
    hand = near(x, y, 480, 218, 107) && dist(720) <= dist(60) + 0.1 ? 12 : 60;
    last = a;
  },
  move: drag,
  release(u, x, y) {
    drag(u, x, y);
    hand = 0;
  },
  draw({ d }, t) {
    const { dot, rect, turn, line, brass, text } = d;
    const daylight = Math.sin(((time - 360) * tau) / 1440);
    rect(0, 0, 960, 440, 0, 'rgba(16,24,72,' + (0.38 - 0.36 * daylight) + ')');
    const y = 162 - Math.abs(daylight) * 98;
    dot(143, y, 50, daylight > 0 ? gold : paper);
    if (daylight < 0) {
      dot(164, y - 16, 40, '#374366');
      for (let j = 0; j < 20; j++) dot(12 + j * 49, 16 + ((j * 81) % 117), 1.8 + Math.sin(t + j), paper);
    }
    rect(304, 114, 352, 340, 14, '#8b4d38', gold, 6);
    for (let j = 0; j < 2; j++)
      turn(246 + 468 * j, 321, t * (j ? -0.24 : 0.24), () => {
        for (let i = 0; i < 16; i++)
          turn(0, 0, (i * tau) / 16, () => rect(-9, -81, 18, 35, 2, brass(-80, 35)));
        dot(0, 0, 68, brass(-70, 140));
        dot(0, 0, 53, ink);
        for (let i = 0; i < 6; i++) turn(0, 0, (i * tau) / 6, () => line(0, 0, 0, 55, gold, 8));
        dot(0, 0, 16, coral);
      });
    dot(480, 218, 204, brass(10, 404), ink, 4);
    dot(480, 218, 181, paper, ink, 5);
    for (let j = 0; j < 60; j++)
      turn(480, 218, (j * tau) / 60, () => line(0, -173, 0, j % 5 ? -167 : -159, ink, j % 5 ? 2 : 5));
    for (let j = 1; j <= 12; j++)
      text(j, 480 + 133 * Math.sin((j * tau) / 12), 218 - 133 * Math.cos((j * tau) / 12), 33);
    for (const [n, l, color] of [
      [720, 95, ink],
      [60, 149, '#c45135'],
    ])
      turn(480, 218, (time * tau) / n, () => {
        line(0, 13, 0, -l, color, l === 95 ? 15 : 9);
        dot(0, -l, 11, color);
      });
    dot(480, 218, 13, gold, ink, 3);
    d.glass(702, 108, 234, 82);
    text(clock(time), 819, 150, 42, gold);
  },
});
