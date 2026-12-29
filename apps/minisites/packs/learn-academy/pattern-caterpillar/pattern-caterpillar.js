import { academy } from '../shared/kidnet-learn.js';
import { paper, ink, gold, aqua, coral, near, spring } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

const patterns = [
  ['Repeat', '0101010'],
  ['Repeat', '0010010'],
  ['Repeat', '0120120'],
  ['Repeat', '0110110'],
  ['Grow', '010010001'],
  ['Grow', '2020020002'],
  ['Mirror', '0121210'],
  ['Mirror', '11022011'],
  ['Mirror', '02100120'],
];
const names = ['●', '▲', '✿'],
  colors = [aqua, coral, gold];
let seq, line, drag, pop;
function snap(u, j) {
  if (!u.free && seq[line.length] !== String(j)) return u.say('Look at the last group.');
  if (line.length === seq.length) {
    if (u.free) line = '';
    else return;
  }
  line += j;
  pop = spring(0.55);
  tone(400 + j * 110);
  if (line === seq) u.win('A perfect pattern!');
  else u.say('Keep going…');
}
function segment(d, x, y, j, k) {
  d.turn(
    x,
    y,
    0,
    () => {
      d.dot(0, 6, 47, '#214656');
      d.dot(0, 0, 46, colors[j], paper, 4);
      if (j === 0) d.dot(0, 0, 21, ink);
      if (j === 1) d.path([0, -25, 25, 18, -25, 18], ink);
      if (j === 2) d.flower(0, 0, 1, ink);
      d.oval(-14, -32, 13, 4, '#ffffffa0');
    },
    k,
  );
}
academy({
  count: patterns.length,
  start(u) {
    const [name, s] = patterns[u.level];
    seq = s;
    line = u.free ? '' : seq.slice(0, -2);
    drag = null;
    pop = spring(1);
    u.task(
      u.free ? 'Make a pattern' : name + ' the pattern',
      [
        name === 'Mirror'
          ? 'Read back from the middle.'
          : name === 'Grow'
            ? 'Add one more circle each time.'
            : 'Find the group that repeats.',
        [...seq].map((i) => names[i]).join(' '),
      ],
      'Snap in the next shape.',
    );
    names.forEach((n, i) => (u.button(n, () => snap(u, i)).style.background = colors[i]));
    u.button('↶', () => {
      if (!u.won) line = line.slice(0, -1);
    });
  },
  press(u, x, y) {
    for (let i = 0; i < 3; i++) if (near(x, y, 305 + i * 175, 335, 74)) drag = { i, x, y };
  },
  move(u, x, y) {
    if (drag) Object.assign(drag, { x, y });
  },
  release(u, x, y) {
    if (drag && (y < 260 || near(x, y, 305 + drag.i * 175, 335, 74))) snap(u, drag.i);
    drag = null;
  },
  draw({ d }, t, dt) {
    const dx = Math.min(105, 770 / seq.length),
      k = dx / 103;
    const y = 163 + 13 * Math.sin(t * 3);
    for (const s of [-1, 1]) {
      d.line(99, y, 99 + s * 47, y - 93, ink, 6);
      d.dot(99 + s * 47, y - 93, 11, coral);
    }
    d.dot(99, y, 68, aqua, ink, 4);
    d.eyes(99, y - 9, 1.6);
    for (let i = 0; i < seq.length; i++) {
      const x = 204 + i * dx,
        b = 170 + 14 * Math.sin(t * 3 - i * 0.7);
      if (i < line.length) {
        d.oval(x, b + 45 * k, 13, 20, ink);
        segment(d, x, b, +line[i], k * (i === line.length - 1 ? pop(1, dt) : 1));
      } else {
        d.dot(x, b, 44 * k, paper, i === line.length ? ink : '#93b29c', 4);
        d.text('?', x, b, 39);
      }
    }
    for (let j = 0; j < 3; j++) segment(d, 305 + j * 175, 335, j, 1.28);
    if (drag) segment(d, drag.x, drag.y, drag.i, 1.28);
  },
});
