import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, coral, aqua, spring } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

// Each pan is the pair [coefficient, constant]. Apply the same operation to both.
const rows = [
  [1, 3, 0, 8],
  [1, -4, 0, 3],
  [3, 0, 0, 12],
  [2, 3, 0, 11],
  [4, -3, 0, 17],
  [3, -2, 1, 6],
  [5, 6, 2, 18],
  [7, -4, 3, 20],
  [2, 7, 5, -2],
  [6, 9, 2, -7],
];
function expression([a, b]) {
  const term = a === 0 ? '' : a === 1 ? 'x' : a === -1 ? '−x' : a + 'x';
  if (!a) return String(b);
  return term + (b ? (b > 0 ? ' + ' : ' − ') + Math.abs(b) : '');
}
let pans, guess, tilt, history, operation, amount, trial;
function apply(u) {
  const n = Number(amount.value),
    op = operation.selectedIndex;
  if (!Number.isInteger(n) || n < 1 || n > 99) return u.say('Choose a whole number from 1 to 99.');
  if (op === 4 && pans.flat().some((v) => v % n))
    return u.say('Use a divisor that splits every term into whole groups.');
  const next = pans.map(
    ([a, b]) =>
      [
        [a, b + n],
        [a, b - n],
        [a + n, b],
        [a - n, b],
        [a / n, b / n],
      ][op],
  );
  if (next.flat().some((v) => Math.abs(v) > 999)) return u.say('Try a smaller change.');
  history.push(pans);
  pans = next;
  const [[a, b], [c, d]] = pans;
  tone(340, 0.3, 'triangle');
  if ((a === 1 && !b && !c) || (c === 1 && !d && !a)) {
    trial.value = guess = a ? d : b;
    trial.nextElementSibling.textContent = guess;
    u.win('x = ' + guess + '. Both sides now weigh the same.');
  } else u.say('Same change on both pans. Try to leave one x alone.');
}
academy({
  count: rows.length,
  start(u) {
    const [a, b, c, d] = rows[u.level];
    pans = [
      [a, b],
      [c, d],
    ];
    guess = 1;
    tilt = spring(0);
    history = [];
    const x = (d - b) / (a - c);
    u.task(
      u.free ? 'Compare both sides as x changes' : 'Isolate x on either pan',
      [
        c ? 'Remove the smaller x term from both sides.' : 'Undo the constant before dividing.',
        'After grouping like terms, ' + Math.abs(a - c) + 'x = ' + Math.abs(a - c) * x + '.',
        'Divide both sides to get x = ' + x + '.',
      ],
      'Try a weight for x, then simplify both pans. Enter applies a change.',
    );
    if (u.free)
      u.select(
        'Starting equation',
        rows.map(([a, b, c, d]) => expression([a, b]) + ' = ' + expression([c, d])),
        (i) => {
          const [a, b, c, d] = rows[i];
          pans = [
            [a, b],
            [c, d],
          ];
          history = [];
          u.say('Change the trial weight and watch both pans.');
        },
        u.level,
      );
    operation = u.select(
      'Operation',
      ['Add', 'Subtract', 'Add x terms', 'Subtract x terms', 'Divide by'],
      () => {},
      1,
    );
    amount = document.createElement('input');
    amount.type = 'number';
    amount.min = 1;
    amount.max = 99;
    amount.value = 1;
    amount.setAttribute('aria-label', 'Amount');
    amount.onkeydown = (e) => {
      if (e.key === 'Enter') apply(u);
    };
    u.tools.append(amount);
    u.button('Apply to both', () => apply(u), 'primary');
    u.button('Undo', () => {
      if (history.length) pans = history.pop();
      u.say('One step back.');
    });
    trial = u.range('Try x', -10, 12, guess, (n) => {
      guess = n;
      u.say('Compare both pans at x = ' + n + '.');
    });
  },
  key(u, k, e) {
    if (k === 'Enter' && !e.target.matches('button')) apply(u);
  },
  draw({ d }, t, dt) {
    const { line, path, text, rect, dot, brass } = d;
    const values = pans.map(([a, b]) => a * guess + b);
    const lean = tilt(Math.tanh((values[1] - values[0]) / 7) * 46, dt);
    d.glass(196, 12, 568, 68);
    text(pans.map(expression).join('   =   '), 480, 46, 36, paper, 534);
    path([418, 369, 471, 100, 489, 100, 542, 369], brass(100, 264), ink, 4);
    rect(369, 361, 222, 34, 12, brass(361, 34), ink);
    line(192, 151 - lean, 768, 151 + lean, gold, 18);
    line(192, 145 - lean, 768, 145 + lean, paper, 3);
    dot(480, 151, 28, brass(123, 56), ink, 3);
    dot(480, 151, 12, ink);
    text('x = ' + guess, 480, 378, 23);
    pans.forEach(([a, b], j) => {
      const x = 192 + 576 * j,
        y = 151 + (j ? lean : -lean);
      dot(x, y, 11, gold);
      for (const s of [-1, 1]) line(x, y, x + s * 136, y + 147, gold, 3);
      path(
        [x - 148, y + 144, x + 148, y + 144, x + 91, y + 182, x - 91, y + 182],
        brass(y + 144, 38),
        ink,
        3,
      );
      if (a) {
        const left = x - (b ? 91 : 43);
        rect(left, y + 63, 86, 80, 8, a > 0 ? aqua : coral, ink, 3);
        line(left + 6, y + 69, left + 80, y + 137, '#ffffff66', 7);
        text(expression([a, 0]), left + 43, y + 106, 30, ink, 76);
      }
      if (b || !a) {
        const cx = x + (a ? 46 : 0);
        for (let k = 0; k < Math.min(5, Math.abs(b)); k++)
          rect(cx - 41, y + 129 - k * 12, 82, 14, 6, b > 0 ? gold : coral, ink);
        rect(cx - 37, y + 93, 74, 40, 9, paper, ink);
        text(b, cx, y + 115, 25, ink, 70);
      }
      text('= ' + values[j], x, y + 164, 23);
    });
    rect(414, 224, 132, 41, 16, ink);
    text(values[0] === values[1] ? 'Balanced' : 'Try x = ' + guess, 480, 244, 22, paper);
  },
});
