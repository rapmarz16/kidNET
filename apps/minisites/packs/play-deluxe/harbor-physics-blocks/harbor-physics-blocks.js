import { game, clamp, at, gradient, rect, oval, path, label, audio } from '../shared/game2d.js';

const slots = [-4, -3, -2, -1, 1, 2, 3, 4];
// Fixed loads as [lever arm, mass], followed by the crane queue.
const docks = [
  [[[-2, 1]], [1]],
  [[[3, 2]], [2]],
  [[[-4, 1]], [2]],
  [[[2, 3]], [2]],
  [[[-3, 2]], [1, 1]],
  [[[4, 2]], [2, 1]],
  [[[-3, 3]], [2, 1]],
  [[[4, 3]], [3, 2]],
  [
    [
      [-4, 3],
      [1, 2],
    ],
    [2, 1],
  ],
  [
    [
      [3, 3],
      [-2, 1],
    ],
    [3, 1],
  ],
  [
    [
      [-4, 2],
      [-2, 2],
    ],
    [1, 2, 3],
  ],
  [
    [
      [4, 3],
      [2, 2],
    ],
    [3, 2, 1],
  ],
];
const goods = ['', 'Wood', 'Crate', 'Stone'];
let load, queue, chosen, angle, velocity, stable, drop, swing, initial, buttons, carriage;
const torque = () => load.reduce((sum, [x, m]) => sum + x * m, 0);
const free = (x) => !load.some(([a]) => x === a);
function solution(rest = queue, goal = -torque(), open = slots.filter(free)) {
  if (!rest.length) return goal === 0 ? [] : null;
  for (const x of open) {
    const tail = solution(
      rest.slice(1),
      goal - x * rest[0],
      open.filter((a) => a !== x),
    );
    if (tail) return [x, ...tail];
  }
  return null;
}
function cargo(m) {
  const color = [null, ['#ffe6ac', '#a4592c'], ['#f2ae50', '#91442a'], ['#b5ccda', '#45536d']][m];
  rect(-40, -74, 80, 74, 9, gradient(-74, 74, ...color), '#532f29', 4);
  if (m === 2) for (const d of [-1, 1]) path([-32 * d, -65, 32 * d, -9], null, '#ffce73', 9);
  else for (let j = 0; j < 4; j++) path([-34, -61 + j * 16, 34, -55 + j * 16], null, '#34213336', 3);
  oval(0, -37, 20, 20, '#182538');
  label(m, 0, -37);
}
function markSlots() {
  buttons.forEach((button, i) => {
    button.disabled = !free(slots[i]);
  });
}
function release(g, x) {
  if (drop || !queue.length) return;
  if (!free(x)) {
    g.say('That spot is full. Choose an empty one.');
    return;
  }
  chosen = x;
  drop = { y: 214, v: 0, travel: 0.34, from: carriage };
  audio.note(60);
  g.say('Watch which way the beam tips.');
}
function undo(g) {
  if (drop || load.length <= initial) return;
  const [x, m] = load.pop();
  chosen = x;
  queue.unshift(m);
  stable = 0;
  markSlots();
  g.say('Try another spot for the ' + goods[m].toLowerCase() + '.');
}
game({
  levels: 12,
  how: 'Choose a numbered spot. Balance both sides for two seconds. A heavier load tips more, especially near the ends.',
  hints: () => [
    'Multiply each weight by its distance from the middle. Match the totals.',
    solution()?.length ? 'Next spot  ·  ' + solution()[0] : 'Undo the last load and try again.',
  ],
  start(g, i) {
    load = docks[i][0].slice();
    queue = docks[i][1].slice();
    initial = load.length;
    angle = velocity = stable = 0;
    chosen = slots.filter(free)[3];
    carriage = chosen;
    drop = null;
    buttons = slots.map((x) => g.add(String(x), () => release(g, x)));
    markSlots();
    g.add('Undo load', () => undo(g));
    g.say('First load  ·  ' + goods[queue[0]] + ' weighs ' + queue[0]);
  },
  down(g, x, y) {
    if (y < 272) return;
    const slot = Math.round((x - 480) / 94);
    if (slots.includes(slot)) release(g, slot);
  },

  update(g, dt) {
    const moment = torque();

    velocity += (moment * 0.45 - 19 * angle - 5 * velocity) * dt;
    angle = clamp(angle + velocity * dt, -0.19, 0.19);
    swing = Math.sin(g.time * 2.5) * 18;
    if (drop) {
      if (drop.travel > 0) {
        drop.travel = Math.max(0, drop.travel - dt);
        const f = drop.travel / 0.34;
        carriage = chosen + (drop.from - chosen) * f * f * (3 - 2 * f);
        return;
      }
      drop.v += 950 * dt;
      drop.y += drop.v * dt;
      if (drop.y >= 405 + chosen * 94 * Math.sin(angle)) {
        load.push([chosen, queue.shift()]);
        drop = null;
        velocity += chosen * 0.08;
        g.burst(480 + 94 * chosen, 401);
        audio.note(47);
        g.say(
          queue.length
            ? 'Next  ·  ' + goods[queue[0]] + ' weighs ' + queue[0]
            : torque()
              ? 'One side is heavier. Undo a load.'
              : 'Steady now…',
        );
        markSlots();
      }
    } else if (!queue.length && !moment && Math.abs(angle) < 0.015) {
      stable += dt;
      if (stable >= 2) g.win('Cargo balanced! Ready to sail.');
    } else stable = 0;
  },
  draw(g, t) {
    for (let i = 0; i < 18; i++)
      oval((i * 79) % 960, 512 + ((i * 43) % 80) + 6 * Math.sin(i + t), 45, 3, '#8ffaff70');
    path([389, 553, 480, 377, 571, 553], '#42324a', '#e8ac53', 8);
    at(480, 406, angle, 1, () => {
      rect(-430, 0, 860, 40, 8, gradient(0, 40, '#ffe5a8', '#b36033'), '#59382c', 4);
      for (const x of slots) {
        const a = x * 94;
        if (free(x)) rect(a - 39, -75, 78, 73, 10, '#ffffff46', chosen === x ? '#ffe54b' : 'white', 4);
        label(x, a, 22, 24, '#281829');
      }
      for (const [x, m] of load) at(x * 94, 0, 0, 1, () => cargo(m));
    });
    oval(480, 425, 27, 27, '#ffbf4d', '#4a3746', 6);
    rect(0, 28, 960, 23, 0, '#293a53');
    const x = 480 + 94 * carriage;
    if (queue.length) {
      rect(x - 44, 16, 88, 49, 10, '#ffbd39', '#56362a', 4);
      path([x, 63, x + swing, 128], null, '#493644', 7);
      at(x + swing, 141, 0, 1, () => {
        oval(0, -9, 14, 14, '#49596b');
        if (!drop || drop.travel) at(0, 74, 0, 1, () => cargo(queue[0]));
      });
      if (drop && !drop.travel) at(x, drop.y, 0, 1, () => cargo(queue[0]));
    }
    rect(257, 516, 446, 56, 20, '#18293d');
    rect(269, 558, 422 * Math.min(1, stable / 2), 7, 3, '#81ffcd');
    label(
      'Left  ' +
        load.reduce((v, [x, m]) => v + Math.max(0, -x * m), 0) +
        '      •      Right  ' +
        load.reduce((v, [x, m]) => v + Math.max(0, x * m), 0),
      480,
      540,
    );
  },
});
