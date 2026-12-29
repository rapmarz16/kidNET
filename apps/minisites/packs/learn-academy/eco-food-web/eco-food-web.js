import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, coral, aqua, clamp } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

const names = ['Grass', 'Rabbits', 'Foxes', 'Hawks'],
  colors = [aqua, paper, coral, gold];
const missions = [
  ['Grow the grass above 80', (p) => p[0] > 80, 'Choose rain and full sunlight.'],
  ['Bring rabbits back to 30', (p) => p[1] >= 30, 'Reintroduce rabbits with the + button.'],
  ['Restore at least 6 foxes', (p) => p[2] >= 6, 'Return foxes to the meadow.'],
  ['Support 4 or more hawks', (p) => p[3] >= 4, 'Bring back hawks and their prey.'],
  [
    'Keep every species for 20 days',
    (p) => day >= 20 && p.every((v) => v >= 1),
    'Try moderate rain and sunlight.',
  ],
  [
    'Keep grass above 40 and rabbits between 15 and 40 for 10 days',
    (p) => p[0] > 40 && p[1] >= 15 && p[1] <= 40,
    'Try rain and add predators if rabbits multiply.',
  ],
];
let pop, weather, sun, day, running, records, elapsed, stable, done;
function verify(u) {
  if (u.free || done) return;
  const ok = missions[u.level][1](pop);
  if (u.level === 5 ? stable >= 10 : ok) {
    done = true;
    u.win('Goal reached on day ' + day + '. Watch what happens next.');
  }
}
function step(u) {
  const [g, r, f, h] = pop;
  // Daily resource-limited growth, grazing and predation. Extinct populations
  // stay at zero until a species is deliberately reintroduced.
  pop = [
    g + 0.26 * weather * sun * g * (1 - g / 100) - 0.0021 * g * r,
    r + r * (0.0023 * g - 0.044 - 0.007 * f - 0.005 * h - 0.0012 * r),
    f + f * (0.003 * r - 0.076),
    h + h * (0.002 * r - 0.051),
  ].map((v, i) => (v < 0.5 ? 0 : Math.min(v, [100, 90, 25, 20][i])));
  day++;
  records.push(pop.slice());
  if (records.length > 80) records.shift();
  if (u.level === 5) stable = missions[5][1](pop) ? stable + 1 : 0;
  verify(u);
}
academy({
  count: missions.length,
  start(u) {
    pop = [56, u.level === 1 ? 0 : 26, u.level === 2 ? 0 : 5, 2];
    weather = 1;
    sun = 1;
    day = stable = elapsed = 0;
    running = true;
    done = false;
    records = [pop.slice()];
    u.task(
      u.free ? 'Change a living food web' : missions[u.level][0],
      ['Sun → grass → rabbits → foxes and hawks.', missions[u.level][2]],
      'One tick is one model day. Grass is % cover. Wildlife counts are estimates.',
    );
    u.select(
      'Weather',
      ['Drought', 'Mild', 'Rain'],
      (i) => {
        weather = [0.2, 1, 1.8][i];
      },
      1,
    );
    u.range('Sunlight', 10, 100, 100, (v) => {
      sun = v / 100;
    });
    names.forEach((name, i) =>
      u.button('+ ' + name, () => {
        pop[i] = clamp(pop[i] + [10, 10, 3, 2][i], 0, [100, 90, 25, 20][i]);
        tone(440 + i * 80);
        verify(u);
      }),
    );
    u.button('Pause', (el) => {
      running = !running;
      el.textContent = running ? 'Pause' : 'Run';
    });
    u.button('Day +1', () => step(u));
  },
  draw(u, t, dt) {
    const { d } = u,
      { line, rect, text, oval, path } = d;
    if (running) {
      elapsed += dt;
      if (elapsed > 0.7) {
        elapsed -= 0.7;
        step(u);
      }
    }
    const now = day + elapsed / 0.7;
    oval(205, 365, 168, 38, '#c8f5da');
    oval(205, 365, 160, 32, d.shade(333, 64, '#53a6bd', '#84e2db'));
    for (let i = 0; i < 4; i++) {
      oval(100 + 67 * i, 366 + Math.sin(now + i) * 12, 18, 4, null, '#dbfff577');
      oval(83 + i * 71, 368 + (i % 2) * 19, 18, 7, '#4c985e');
    }
    d.flower(83, 363, 0.54);
    rect(0, 0, 960, 440, 0, 'rgba(10,25,70,' + (1 - sun) * 0.56 + ')');
    if (weather > 1)
      for (let i = 0; i < 55; i++) {
        const x = (i * 79) % 960,
          y = (now * 173 + i * 37) % 410;
        line(x, y, x - 7, y + 15, '#c0e7ffbb', 3);
      }
    for (let i = 0; i < pop[0]; i++) {
      const x = 155 + ((i * 43) % 390),
        y = 238 + ((i * 23) % 94);
      path([x - 7, y, x - 6, y - 24, x, y - 4, x + 8, y - 19, x + 5, y], '#35865c');
    }
    for (let i = 0; i < Math.ceil(pop[3] / 2); i++) {
      const x = 270 + 203 * Math.sin(now * 0.15 + i),
        y = 72 + 35 * Math.sin(now * 0.2 + i * 2),
        a = 15 * Math.cos(now * 3 + i);
      path([x - 32, y - a, x, y, x + 32, y - a, x + 7, y + 10, x, y + 22, x - 7, y + 10], ink);
    }
    for (let j = 1; j < 3; j++)
      for (let i = 0; i < Math.ceil(pop[j] / (j === 1 ? 6 : 2)); i++) {
        const x = 303 + 195 * Math.sin(i * 4 + now * 0.14 + j * 2),
          y = 215 + j * 34 + 24 * Math.sin(i * 2) - Math.abs(Math.sin(now * 2 + i)) * 14;
        oval(x, y + 24, 38, 8, '#19503744');
        d.animal(j === 1 ? 'rabbit' : 'fox', x, y, j === 1 ? 0.43 : 0.52);
      }
    d.glass(541, 25, 395, 377);
    text('Day ' + day + (u.level === 5 ? '   •   ' + stable + '/10' : ''), 735, 59, 27, gold);
    for (let i = 0; i <= 4; i++) {
      const y = 262 - i * 43;
      line(596, y, 908, y, '#738ba6', 1);
      text(i * 25, 571, y, 16, paper);
    }
    colors.forEach((color, j) => {
      records.forEach((row, i) => {
        const x = 596 + i * 3.91,
          y = 262 - row[j] * 1.72;
        if (i) line(x - 3.91, 262 - records[i - 1][j] * 1.72, x, y, color, 3);
      });
      text(
        names[j] + ' ' + Math.round(pop[j]) + (j ? '' : '%'),
        647 + (j % 2) * 183,
        307 + Math.floor(j / 2) * 47,
        22,
        color,
        175,
      );
    });
  },
});
