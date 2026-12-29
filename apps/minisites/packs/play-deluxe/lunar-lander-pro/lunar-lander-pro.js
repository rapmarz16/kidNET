import {
  game,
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
  stars,
} from '../shared/game2d.js';

const ship = art('hero');
// Metres per second squared. Screen scale is ten pixels per metre.
const gravity = [1.62, 3.71, 1.315, 1.352];
const colors = [
  ['#ddd9ce', '#595d77'],
  ['#ffaf74', '#823849'],
  ['#e3ffff', '#447dc0'],
  ['#ffc587', '#835035'],
];
let x, y, vx, vy, fuel, pad, ground, running, burning, ax, gravityY;
function fly(g) {
  running = true;
  g.say('Touch down below 3 m/s vertical and 2 m/s sideways.');
}
function meter(x, title, value, limit) {
  const safe = Math.abs(value) < limit;
  label(title + '  ' + value.toFixed(1) + ' m/s', x, 36, 21);
  rect(x - 97, 57, 194, 9, 4, '#52627d');
  rect(x - 97, 57, Math.min(194, (Math.abs(value) * 97) / limit), 9, 4, safe ? '#8ff3c7' : '#ff917d');
  rect(x - 1, 53, 3, 17, 1, 'white');
}
game({
  levels: ['Moon', 'Mars', 'Europa', 'Titan'],
  how: 'Land on the striped pad. Hold ↑ for lift and ← or → to steer. Green gauges mean a safe speed. Watch your fuel!',
  hints: [
    'Line up over the pad early. Thrust the opposite way to slow sideways motion.',
    'Use short bursts. Gravity keeps pulling even after you let go. Start braking sooner on Mars.',
  ],
  start(g, i) {
    const rand = random(i + 331);
    x = [394, 650, 231, 716][i];
    y = 136;
    vx = vy = ax = 0;
    fuel = [11, 12, 10, 9][i];
    gravityY = gravity[i];
    pad = [515, 388, 637, 239][i];
    ground = list(97, (j) =>
      Math.abs(j * 10 - pad) < 103
        ? 513
        : 385 + rand() * 42 + 42 * Math.sin(j * 0.28) + 31 * Math.cos(j * 0.5),
    );
    running = burning = false;
    g.add('Launch', () => fly(g), 'primary');
    g.hold('← Left', 'arrowleft');
    g.hold('↑ Lift', 'arrowup');
    g.hold('Right →', 'arrowright');
  },
  key(g, k) {
    if (!['arrowup', 'arrowleft', 'arrowright', ' '].includes(k)) return false;
    if (!running) fly(g);
  },
  update(g, dt) {
    if (!running) return;
    const lift = g.held.has('arrowup') || g.held.has(' ');
    ax = fuel > 0 ? Number(g.held.has('arrowright')) - Number(g.held.has('arrowleft')) : 0;
    burning = fuel > 0 && lift;
    fuel = Math.max(0, fuel - dt * (Number(burning) + Math.abs(ax) * 0.42));
    vy += (gravityY - (burning ? 7.4 : 0)) * dt;
    vx += ax * 4.8 * dt;
    x += vx * 10 * dt;
    y += vy * 10 * dt;
    if (burning) g.burst(x, y + 32, '#ffa143', 1);
    const floor = Math.min(
      ...ground.slice(Math.max(0, Math.floor((x - 24) / 10)), Math.ceil((x + 24) / 10) + 1),
    );
    if (x < 28 || x > 932 || y < 80) return g.win('Outside the landing zone. Try shorter bursts.', 0, true);
    if (y + 26 >= floor) {
      const ok = Math.abs(x - pad) <= 68 && Math.abs(vy) < 3 && Math.abs(vx) < 2;
      burning = false;
      ax = 0;
      g.win(
        ok
          ? 'Soft landing! Fuel left  ·  ' + fuel.toFixed(1) + ' s'
          : 'Rough landing. Aim for the stripes with both gauges green.',
        Math.round(500 + fuel * 100),
        !ok,
      );
    }
  },
  draw(g, t) {
    stars(t);
    const [a, b] = colors[g.level];
    path([0, 605, ...ground.flatMap((v, j) => [j * 10, v]), 960, 605], gradient(320, 284, a, b), a, 3);
    for (let j = 0; j < 96; j += 3) {
      const y = ground[j];
      path([j * 10, y, j * 10 + 20, ground[j + 2], j * 10 + 50, 585], '#17122f29');
    }
    rect(pad - 95, 513, 190, 24, 5, '#ffb438');
    for (let i = 0; i < 9; i++) path([pad - 92 + i * 21, 535, pad - 82 + i * 21, 515], null, '#24293b', 10);
    for (const d of [-1, 1]) {
      const x = pad + d * 91;
      glow(x, 508, 36, '#a5ffd2');
      oval(x, 508, 6, 6, '#95ffbb');
    }
    rect(17, 10, 926, 73, 19, '#0a1226d9');
    meter(166, 'Side', vx, 2);
    meter(472, 'Down', vy, 3);
    label('Fuel  ' + fuel.toFixed(1) + ' s', 785, 36, 21);
    rect(688, 57, 194, 9, 4, '#52627d');
    rect(688, 57, (194 * fuel) / 12, 9, 4, '#ffcc67');
    at(x, y, ax * 0.14, 1, () => {
      if (burning) {
        glow(0, 34, 43, '#ffe46b');
        path([-9, 17, 0, 46 + Math.sin(55 * t) * 7, 9, 17], '#fff2bd');
      }
      if (ax) path([-17 * ax, 1, -48 * ax, 3, -17 * ax, 9], '#ffdf72');
      sprite(ship, 0, 0, 72, 72);
    });
  },
});
