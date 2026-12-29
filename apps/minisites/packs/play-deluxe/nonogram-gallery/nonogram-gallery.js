import { game, clamp, list, gradient, rect, label, audio } from '../shared/game2d.js';

const pictures = [
  ['Heart', '01010/11111/11111/01110/00100'],
  ['Pine', '00100/01110/11111/01110/00100'],
  ['Boat', '00100/00110/01111/11111/01110'],
  ['House', '00100/01110/11111/11011/11011'],
  ['Mug', '11100/10011/10011/11110/01100'],
  ['Arrow', '00100/01110/11111/00100/00100'],
  ['Cat', '10000001/11000011/11111111/10111101/11111111/01100110/01111110/00111100'],
  ['Tulip', '11011001/11011011/11111111/01111110/00011000/11011000/01111000/00011000'],
  ['Whale', '00000001/00111011/11111110/10111110/11111111/01111111/00111100/00000000'],
  ['Rocket', '00011000/00111100/00100100/01111100/01111110/11111111/10011001/00011000'],
  ['Cherry', '00001110/00011001/00101000/00101000/01111110/11111111/11111111/01100110'],
  ['Ghost', '00111100/01111110/11011011/11011011/11111111/11111111/11111111/10100101'],
  [
    'Crown',
    '1000110001/1101111011/1111111111/1111111111/0111111110/0110110110/0111111110/0011111100/0011111100/0000000000',
  ],
  [
    'Butterfly',
    '1100000001/1110000111/1111001111/1111111111/0111111110/0011111100/0111111110/1111001111/1110000111/0100000010',
  ],
  [
    'Acorn',
    '0000011000/0000110000/0011111100/0111111110/1111111111/0111111110/0111111110/0011111100/0001111000/0000110000',
  ],
  [
    'Penguin',
    '0001111000/0011111100/0110110110/0111111110/1111001111/1110000111/1110000111/0111001110/0011111100/0111001110',
  ],
  [
    'Castle',
    '1010000101/1110110111/1111111111/0101111010/0111111110/0111001110/0110000110/0110000110/1110000111/1111111111',
  ],
  [
    'Space visitor',
    '0010000100/0001001000/0011111100/0111111110/1101111011/1111111111/1011111101/1010000101/0001101100/0000000000',
  ],
];
const colors = ['#ff797e', '#7ad696', '#70ceff', '#ffbe5e', '#ff9573', '#7fe8cf'];
const clues = (line) =>
  line
    .split('0')
    .filter(Boolean)
    .map((s) => s.length);
let n, cell, x0, y0, cursor, ink, rows, cols, solution, board, hintCell, mark, undo;
function mismatch() {
  return solution.findIndex((v, i) => v !== (board[i] === 1));
}
function toggle() {
  ink = ink === 1 ? 2 : 1;
  mark.textContent = ink === 1 ? 'Mode  ·  Fill' : 'Mode  ·  X';
  mark.setAttribute('aria-pressed', String(ink === 2));
}
function tap(g, i) {
  undo.push([i, board[i]]);
  board[i] = board[i] === ink ? 0 : ink;
  cursor = i;
  hintCell = -1;
  audio.note(ink === 1 ? 66 : 58, 0.17);
  if (mismatch() < 0) g.win('Gallery unlocked  ·  ' + pictures[g.level][0], n * n * 10);
}
game({
  levels: pictures.map(([, s], i) => {
    const n = s.split('/').length;
    return n + ' × ' + n + '   ·   Picture ' + (i + 1);
  }),
  how: 'Each number counts a run of filled squares. Leave at least one blank between runs. Tap or use arrows and Space. X changes mode.',
  pan: true,
  hints: () => {
    hintCell = mismatch();
    return [
      'Try a full row or a zero first. Check the highlighted square.',
      'Row ' +
        (1 + Math.floor(hintCell / n)) +
        ', column ' +
        (1 + (hintCell % n)) +
        ' should be ' +
        (solution[hintCell] ? 'filled.' : 'empty.'),
    ];
  },
  start(g, k) {
    rows = pictures[k][1].split('/');
    n = rows.length;
    cols = rows.map((_, x) => rows.map((r) => r[x]).join(''));
    solution = [...rows.join('')].map((v) => v === '1');
    cell = Math.min(86, 470 / n);
    x0 = 535 - (n * cell) / 2;
    y0 = 119 + (470 - n * cell) / 2;
    board = list(n * n, () => 0);
    cursor = 0;
    ink = 1;
    hintCell = -1;
    undo = [];
    g.size(Math.ceil((960 * 48) / cell));
    mark = g.add('Mode  ·  Fill', toggle);
    g.add('Undo', () => {
      const last = undo.pop();
      if (last) board[last[0]] = last[1];
    });
  },
  down(g, x, y) {
    const a = Math.floor((x - x0) / cell),
      b = Math.floor((y - y0) / cell);
    if (a >= 0 && a < n && b >= 0 && b < n) tap(g, b * n + a);
  },
  key(g, k) {
    if (k === 'x') return toggle();
    if (k === ' ' || k === 'enter') return tap(g, cursor);
    const d = { arrowup: -n, arrowdown: n, arrowleft: -1, arrowright: 1 }[k];
    if (!d) return false;
    cursor = clamp(cursor + d, 0, n * n - 1);
  },
  draw(g) {
    rect(x0 - 114, y0 - 112, n * cell + 118, n * cell + 117, 18, '#122337e8');
    for (let j = 0; j < n; j++) {
      const x = x0 + (j + 0.5) * cell,
        y = y0 + (j + 0.5) * cell;
      const horizontal = clues(rows[j]),
        vertical = clues(cols[j]);
      label(horizontal.join(' ') || '0', x0 - 14, y, 21, '#ffe5ab', 'right');
      if (!vertical.length) vertical.push(0);
      vertical.forEach((v, k) => label(v, x, y0 - 18 - 22 * (vertical.length - k - 1), 21, '#ffe5ab'));
    }
    board.forEach((v, i) => {
      const x = x0 + (i % n) * cell,
        y = y0 + Math.floor(i / n) * cell;
      const hue = colors[g.level % colors.length];
      const fill = g.done
        ? v === 1
          ? gradient(y, cell, hue, ['#aa2856', '#135b66', '#34519e'][g.level % 3])
          : '#102537'
        : v === 1
          ? '#46bfb5'
          : '#f7efd7';
      rect(x + 1, y + 1, cell - 2, cell - 2, g.done ? 6 : 3, fill);
      if (v === 2 && !g.done) label('×', x + cell / 2, y + cell / 2, 32, '#8b5266');
      if (g.done && v === 1) rect(x + 6, y + 5, cell - 12, cell * 0.17, 4, '#ffffff40');
      if (!g.done && (cursor === i || hintCell === i))
        rect(x + 3, y + 3, cell - 6, cell - 6, 4, null, hintCell === i ? '#ff526c' : '#fc9d28', 5);
    });
  },
});
