import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, aqua, coral, near, tau } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

const orders = [
  [0, 2],
  [0, 4],
  [0, 5],
  [2, 3],
  [5, -2],
  [0, 8],
  [4, 3],
  [8, -4],
  [6, 4],
  [10, -3],
];
let tray, total, slots, drag;
function food(d, x, y, type, k = 1) {
  d.turn(
    x,
    y,
    0,
    () => {
      const { dot, path, oval, line } = d;
      oval(0, 29, 39, 9, '#5829204d');
      if (!type) {
        dot(0, 0, 38, d.shade(-38, 76, '#fff0aa', '#dd843a'), '#914728', 3);
        for (let j = 0; j < 7; j++)
          dot(j ? 23 * Math.sin((j * tau) / 6) : 0, j ? 22 * Math.cos((j * tau) / 6) : 0, 5, '#733f32');
      } else {
        path([-34, -4, 34, -4, 24, 36, -24, 36], aqua, ink);
        for (let j = -2; j <= 2; j++) line(10 * j, 0, 8 * j, 29, '#218a7a', 3);
        for (let j = 0; j < 3; j++) oval(0, -7 - j * 12, 38 - j * 9, 13, j === 1 ? paper : '#ffabc0');
        dot(0, -42, 9, coral);
      }
    },
    k,
  );
}
const pos = (i) => [344 + (i % 5) * 106, (slots === 5 ? 248 : 188) + Math.floor(i / 5) * 114];
function add(u, type) {
  if (type === -1) tray.pop();
  else if (tray.length < slots) tray.push(type);
  else return u.say('The tray is full.');
  tone(315 + tray.length * 38);
  u.say(tray.length + ' on the tray');
}
function serve(u) {
  if (u.free)
    return u.say(
      tray.filter((x) => !x).length + ' cookies + ' + tray.filter(Boolean).length + ' cakes = ' + tray.length,
    );
  if (tray.length === total) u.win('Just right!  ' + total + ' treats.');
  else
    u.say(
      tray.length < total
        ? 'Add ' + (total - tray.length) + ' more.'
        : 'Take away ' + (tray.length - total) + '.',
    );
}
academy({
  count: orders.length,
  start(u) {
    const [n, m] = orders[u.level];
    total = n + m;
    tray = Array(n).fill(0);
    slots = u.free || u.level > 4 ? 10 : 5;
    drag = null;
    u.task(
      u.free
        ? 'Fill a tray'
        : n
          ? n + (m > 0 ? ' + ' : ' − ') + Math.abs(m) + ' = ?'
          : 'Serve ' + m + ' treats',
      ['Count the spots.', 'Make ' + total + ' treats.'],
      'Drag a treat or tap +.',
    );
    u.button('+ Cookie', () => add(u, 0));
    u.button('+ Cake', () => add(u, 1));
    u.button('− 1', () => add(u, -1));
    u.button(u.free ? 'Count' : 'Serve', () => serve(u), 'primary');
  },
  press(u, x, y) {
    for (let i = 0; i < 2; i++) if (near(x, y, 111, 131 + i * 166, 78)) drag = { x, y, type: i };
    tray.forEach((_, i) => {
      if (near(x, y, ...pos(i), 52)) tray.splice(i, 1);
    });
  },
  move(u, x, y) {
    if (drag) Object.assign(drag, { x, y });
  },
  release(u, x, y) {
    if (drag && (x > 258 || near(x, y, 111, 131 + drag.type * 166, 78))) add(u, drag.type);
    drag = null;
  },
  draw({ d, level, free }, t) {
    const { rect, dot, text, animal } = d;
    animal(['rabbit', 'fox', 'bear'][level % 3], 858, 142 + Math.sin(t * 3) * 4, 0.98);
    rect(278, slots === 5 ? 182 : 120, 554, slots === 5 ? 132 : 248, 28, '#d7bd91', gold, 6);
    for (let i = 0; i < slots; i++) {
      const [x, y] = pos(i);
      rect(x - 48, y - 50, 96, 100, 18, '#744537');
      if (i < tray.length) food(d, x, y, tray[i]);
      else dot(x, y, 8, '#ecc189');
    }
    for (let j = 0; j < 2; j++) {
      dot(111, 131 + j * 166, 69, paper, gold, 5);
      food(d, 111, 131 + j * 166, j, 1.36);
    }
    text(tray.length + ' / ' + slots, 513, 397, 34, paper);
    if (!free) {
      rect(285, 69, 430, 42, 18, ink);
      for (let j = 0; j < total; j++) dot(500 + (j - (total - 1) / 2) * 38, 90, 13, gold);
    }
    if (drag) food(d, drag.x, drag.y, drag.type, 1.27);
  },
});
