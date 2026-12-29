import {
  game,
  tau,
  list,
  random,
  art,
  at,
  gradient,
  rect,
  oval,
  path,
  label,
  glow,
  sprite,
  audio,
} from '../shared/game2d.js';

const flower = art('hero');
// Clockwise ports, starting at north. The generator grows a connected tree,
// so every terminal flower has a path to the fountain before scrambling.
const turn = (mask) => ((mask << 1) & 15) | (mask >> 3);
let n,
  size,
  ports,
  answer,
  wet,
  reached,
  age,
  cursor,
  moves,
  seed = 0;
function neighbors(i) {
  return [i >= n ? i - n : -1, i % n < n - 1 ? i + 1 : -1, i < n * (n - 1) ? i + n : -1, i % n ? i - 1 : -1];
}
function flow() {
  wet = list(n * n, () => -1);
  wet[0] = 0;
  const queue = [0];
  let leaks = 0;
  for (const i of queue) {
    neighbors(i).forEach((j, d) => {
      if (!(ports[i] & (1 << d))) return;
      if (j < 0 || !(ports[j] & (1 << ((d + 2) % 4)))) {
        leaks++;
        return;
      }
      if (wet[j] < 0) {
        wet[j] = wet[i] + 1;
        queue.push(j);
      }
    });
  }
  age = 0;
  reached = queue.length === n * n && !leaks;
}
function rotate(g, i) {
  if (i < 0 || i >= ports.length || reached) return;
  cursor = i;
  ports[i] = turn(ports[i]);
  moves++;
  audio.note(61 + (i % 8));
  flow();
  g.say('Water reaches ' + wet.filter((v) => v >= 0).length + ' of ' + ports.length + ' pots.');
}
game({
  levels: [...list(20, (i) => 'Garden ' + (i + 1)), 'Endless garden'],
  pan: true,
  how: 'Turn the brass joints until every pot has water. Blue pipes are wet. Use arrows and Space or tap.',
  hints: () => {
    const i = ports.findIndex((m, i) => answer[i] !== m);
    return [
      'Start with corners. No pipe should point out of the garden.',
      i < 0
        ? 'Wait for the water.'
        : 'Check row ' + (1 + Math.floor(i / n)) + ', column ' + (1 + (i % n)) + '.',
    ];
  },
  start(g, k) {
    n = k === 20 ? 5 + (seed % 3) : 3 + Math.floor(k / 5);
    size = 528 / n;
    g.size(Math.ceil((960 * 64) / size));
    const rand = random(k === 20 ? Date.now() + seed++ : 458 + k * 643);
    answer = list(n * n, () => 0);
    const growing = [0];
    while (growing.length) {
      const a = growing.at(-1);
      const options = neighbors(a)
        .map((j, d) => [j, d])
        .filter(([j]) => j > 0 && !answer[j]);
      if (!options.length) {
        growing.pop();
        continue;
      }
      const [j, d] = options[Math.floor(rand() * options.length)];
      answer[a] |= 1 << d;
      answer[j] |= 1 << ((d + 2) % 4);
      growing.push(j);
    }
    ports = answer.map((m) => {
      const count = Math.floor(rand() * 4);
      for (let i = 0; i < count; i++) m = turn(m);
      return m;
    });
    if (ports.every((m, i) => m === answer[i])) ports[0] = turn(ports[0]);
    cursor = moves = 0;
    flow();
    g.add('Turn  ↻', () => rotate(g, cursor), 'primary');
    if (k === 20) g.add('New garden', () => g.begin(20));
  },
  down(g, x, y) {
    x = Math.floor((x - 216) / size);
    y = Math.floor((y - 36) / size);
    if (x >= 0 && x < n && y >= 0 && y < n) rotate(g, y * n + x);
  },
  key(g, k) {
    if (k === ' ' || k === 'enter') return rotate(g, cursor);
    const d = ['arrowup', 'arrowright', 'arrowdown', 'arrowleft'].indexOf(k);
    if (d < 0) return false;
    if (neighbors(cursor)[d] >= 0) cursor = neighbors(cursor)[d];
  },
  update(g, dt) {
    age += dt;
    if (reached && age > 0.45 + Math.max(...wet) * 0.055) {
      g.win(
        'Every flower is blooming!  ·  ' + moves + ' turns',
        Math.max(10, n * n * 20 - moves),
        false,
        g.level === 20 ? 'Grow another' : undefined,
      );
    }
  },
  draw(g, t) {
    rect(202, 22, 556, 556, 22, '#2e473b', '#e9b064', 7);
    ports.forEach((mask, i) => {
      const x = 216 + ((i % n) + 0.5) * size,
        y = 36 + (Math.floor(i / n) + 0.5) * size;
      const full = wet[i] >= 0 && age >= wet[i] * 0.055;
      at(x, y, 0, size / 100, () => {
        rect(-49, -49, 98, 98, 8, gradient(-49, 98, '#377366', '#144342'), '#6b9176');
        for (let d = 0; d < 4; d++)
          if (mask & (1 << d))
            at(0, 0, (d * tau) / 4, 1, () => {
              for (const [w, color] of [
                [34, '#583c2a'],
                [29, '#e9a558'],
                [21, '#ffdc91'],
                [15, full ? '#3cdfff' : '#745543'],
              ])
                path([0, 0, 0, -50], null, color, w);
              rect(-19, -44, 38, 7, 2, '#bb7d42');
              if (full) oval(0, -((t * 37) % 46), 4, 5, 'white');
            });
        oval(0, 0, 23, 23, gradient(-23, 46, '#ffecaa', '#b56125'), '#683719', 2);
        oval(0, 0, 15, 15, full ? '#3cdfff' : '#6e4a2c');
        if (!i) {
          glow(0, 0, 38, '#72ffff');
          label('♨', 0, 0, 30, '#123958');
        } else if (!(mask & (mask - 1))) {
          if (full) sprite(flower, 0, 0, 81, 81);
          else oval(0, 0, 14, 21, '#91cf6c', '#def7a2', 3);
        }
        if (i === cursor) rect(-47, -47, 94, 94, 8, null, '#fff995', 4);
      });
    });
  },
});
