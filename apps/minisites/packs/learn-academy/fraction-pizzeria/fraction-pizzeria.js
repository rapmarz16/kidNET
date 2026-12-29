import { academy } from '../shared/kidnet-learn.js';
import { paper, ink, aqua, gold, coral, tau, near } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

const cuts = [2, 3, 4, 6, 8];
const orders = [
  ['Top half of pizza A', 2, 0, 2, 0, 1, 2],
  ['Top one third of A', 3, 0, 3, 0, 1, 3],
  ['Top three quarters of A', 4, 0, 4, 0, 3, 4],
  ['Match A using sixths on B', 3, 2, 6, 0, 2, 3],
  ['Match A using eighths on B', 4, 3, 8, 0, 3, 4],
  ['Make B larger than A', 2, 1, 8, 0, 5, 8],
  ['Combine A and B to make 1', 3, 1, 6, 0, 4, 6],
  ['Make 1 and 1/4 in all', 2, 2, 4, 0, 1, 4],
  ['Make 1 and 1/2 in all', 4, 3, 8, 0, 6, 8],
  ['Make 1 and 1/3 in all', 3, 2, 6, 0, 4, 6],
];
let pies, active, topping, tabs;
const sum = (p) => p.s.filter(Boolean).length;
const value = (p) => sum(p) / p.s.length;
const pie = (n, m) => ({ s: Array.from({ length: n }, (_, i) => (i < m ? 1 : 0)) });
function total() {
  const n = Math.round((value(pies[0]) + value(pies[1])) * 24);
  let d = 24;
  while (n % d || 24 % d) d--;
  return (n >= 24 ? Math.floor(n / 24) + ' ' : '') + (n % 24 ? (n % 24) / d + '/' + 24 / d : n ? '' : '0');
}
function check(u) {
  const [a, b] = pies.map(value),
    [, , , , , m, n] = orders[u.level],
    target = m / n;
  const good =
    u.level < 3
      ? a === target
      : u.level < 5
        ? a === b && a === target && pies[1].s.length === orders[u.level][3]
        : u.level === 5
          ? b > a
          : Math.abs(a + b - [1, 1.25, 1.5, 4 / 3][u.level - 6]) < 0.00001;
  if (good && !u.free) u.win('Order ready! Together they make ' + total() + '.');
  else u.say('A ' + (a === b ? '=' : a > b ? '>' : '<') + ' B   •   Total ' + total());
}
function choose(j) {
  active = j;
  tabs.forEach((el, i) => el.setAttribute('aria-pressed', String(i === active)));
}
function flip(u, j, i) {
  choose(j);
  const s = pies[j].s;
  s[i] = s[i] ? 0 : topping;
  tone(330 + sum(pies[j]) * 55);
  check(u);
}
academy({
  count: orders.length,
  start(u) {
    const [title, a, b, c, e, m, n] = orders[u.level];
    active = u.level < 3 ? 0 : 1;
    topping = 1;
    pies = [pie(a, b), pie(c, e)];
    u.task(
      u.free ? 'Try two different slices' : title,
      [
        'Compare the lengths of the green bars.',
        'From the starting trays, make ' + (active ? 'B' : 'A') + ' equal ' + m + '/' + n + '.',
      ],
      'Tap a slice to add or remove a topping.',
    );
    tabs = ['A', 'B'].map((name, i) =>
      u.button(name, () => {
        choose(i);
        u.say('Slicing pizza ' + name);
      }),
    );
    choose(active);
    for (const n of cuts)
      u.button('1/' + n, () => {
        pies[active] = pie(n, 0);
        check(u);
      });
    u.button('Tomato', (el) => {
      topping = 3 - topping;
      el.textContent = topping === 1 ? 'Tomato' : 'Basil';
    });
    u.button('− Slice', () => {
      const i = pies[active].s.findLastIndex(Boolean);
      if (i >= 0) flip(u, active, i);
    });
    u.button(
      '+ Slice',
      () => {
        const i = pies[active].s.indexOf(0);
        if (i >= 0) flip(u, active, i);
      },
      'primary',
    );
  },
  press(u, x, y) {
    pies.forEach(({ s }, j) => {
      const cx = 259 + 442 * j;
      if (!near(x, y, cx, 215, 162)) return;
      const angle = (Math.atan2(y - 215, x - cx) + tau * 1.25) % tau;
      flip(u, j, Math.floor((s.length * angle) / tau));
    });
  },
  draw({ d }) {
    pies.forEach((p, j) => {
      const n = p.s.length,
        a = tau / n,
        x = 259 + 442 * j;
      d.turn(x, 215, 0, () => {
        d.dot(0, 7, 157, '#46292866');
        d.dot(0, 0, 157, paper, active === j ? aqua : ink, 6);
        d.dot(0, 0, 144, d.brass(-145, 290));
        d.dot(0, 0, 129, '#cc472a');
        d.dot(0, 0, 121, '#ffdc80');
        p.s.forEach((top, i) =>
          d.turn(0, 0, a * i, () => {
            d.line(0, 0, 0, -143, '#a95129', 3);
            d.turn(0, 0, a / 2, () => {
              for (let k = 0; k < 5; k++) d.dot(((k % 2) - 0.5) * 14, -28 - k * 20, 5, '#d68a37');
              if (top === 1) {
                d.dot(0, -86, 26, '#d23f32', coral, 3);
                d.dot(-9, -95, 6, coral);
                d.dot(6, -79, 4, coral);
              }
              if (top === 2) {
                d.oval(0, -85, 20, 34, '#218b53');
                d.line(0, -51, 0, -110, aqua);
              }
            });
          }),
        );
      });
      d.rect(x - 92, 8, 184, 44, 20, ink);
      d.text('AB'[j] + '   ' + sum(p) + ' / ' + n, x, 30, 29, paper);
      for (let i = 0; i < n; i++)
        d.rect(x - 159 + (i * 318) / n, 389, 318 / n - 3, 32, 6, i < sum(p) ? aqua : paper, ink);
    });
    d.dot(480, 218, 38, ink, gold, 4);
    d.text(
      value(pies[0]) === value(pies[1]) ? '=' : value(pies[0]) > value(pies[1]) ? '>' : '<',
      480,
      216,
      47,
      paper,
    );
  },
});
