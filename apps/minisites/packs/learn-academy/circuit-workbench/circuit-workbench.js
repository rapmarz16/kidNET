import { academy } from '../shared/kidnet-learn.js';
import { ink, paper, gold, aqua, coral, tau, near } from '../shared/craft2d.js';
import { tone } from '../shared/audio.js';

// Ideal supply, two parallel branches, three series sockets on each.
// Loads have fixed equivalent resistances. Empty and open switches break a path.
const parts = ['Empty', 'Wire', 'Bulb', 'Switch', 'Motor', 'Buzzer', 'Resistor'];
const ohms = [Infinity, 0, 12, 0, 18, 24, 36];
const tasks = [
  ['Connect a bulb', 'Bulb, Wire, Wire', (s) => s.lit === 1],
  [
    'Light a bulb through a switch',
    'Put a switch in a wired socket and close it.',
    (s) => s.rows.some((r) => r.i && r.parts.includes(3) && r.parts.includes(2)),
  ],
  [
    'Light two bulbs in series',
    'Two bulbs and one wire in the same row.',
    (s) => s.rows.some((r) => r.i && r.parts.filter((x) => x === 2).length === 2),
  ],
  [
    'Light two bulbs in parallel',
    'Build a bulb path in each row.',
    (s) => s.rows.every((r) => r.i && r.parts.includes(2)),
  ],
  ['Start a motor', 'Give a motor a complete path.', (s) => s.live(4)],
  ['Sound a buzzer', 'Wire a buzzer and close its path.', (s) => s.live(5)],
  [
    'Limit a bulb with a resistor',
    'Put a resistor and bulb in one row.',
    (s) => s.rows.some((r) => r.i && r.parts.includes(6) && r.parts.includes(2)),
  ],
  [
    'Run a motor beside a lamp in parallel',
    'Give the motor and lamp separate rows.',
    (s) =>
      s.rows.every((r) => r.i) &&
      s.rows.some((r, j) => r.parts.includes(4) && s.rows[1 - j].parts.includes(2)),
  ],
  [
    'Draw 0.25 A with one bulb at 3 V',
    'Use a 12 Ω bulb and two wires at 3 V.',
    (s) => volts === 3 && s.lit === 1 && s.total === 0.25,
  ],
  [
    'Draw 1 A with two parallel lamps',
    'Try a 6 V battery and one bulb in each row.',
    (s) => s.total === 1 && s.rows.every((r) => r.i && r.parts.includes(2)),
  ],
];
let grid, volts, closed, part, selection, buzz;
function circuit() {
  const rows = [0, 1].map((j) => {
    const parts = grid.slice(j * 3, j * 3 + 3);
    const r = parts.reduce((sum, p) => sum + (p === 3 && !closed ? Infinity : ohms[p]), 0);
    return { parts, r, i: r ? volts / r : 0 };
  });
  const short = rows.some((r) => r.r === 0);
  if (short) rows.forEach((r) => (r.i = 0));
  return {
    rows,
    short,
    total: rows[0].i + rows[1].i,
    lit: rows.reduce((n, r) => n + (r.i ? r.parts.filter((x) => x === 2).length : 0), 0),
    live: (p) => rows.some((r) => r.i && r.parts.includes(p)),
  };
}
function test(u) {
  const s = circuit();
  if (s.short) return u.say('Safety cutout. Add a load to the all-wire path.');
  if (s.live(5)) tone(240, 0.44, 'square');
  if (!u.free && tasks[u.level][2](s))
    u.win('Circuit complete! ' + s.total.toFixed(3) + ' A from the battery.');
  else
    u.say(
      s.total
        ? 'Current splits between connected rows. I = V ÷ R.'
        : 'Bridge every gap in a row. Include a load.',
    );
}
const socket = (i) => [317 + (i % 3) * 194, 137 + Math.floor(i / 3) * 154];
function place(u, i) {
  grid[i] = part;
  test(u);
}
academy({
  count: tasks.length,
  start(u) {
    grid = [1, 0, 1, 0, 0, 0];
    volts = 6;
    closed = false;
    part = 2;
    buzz = 0;
    const [title, hint] = tasks[u.level];
    u.task(
      u.free ? 'Build two branches' : title,
      ['Connect the + and − rails through a load.', hint],
      'Pick a part, then tap a socket. Each row is a series path.',
    );
    selection = u.select(
      'Part',
      parts.map((p, i) => p + (ohms[i] && i ? ' · ' + ohms[i] + ' Ω' : '')),
      (i) => {
        part = i;
      },
      2,
    );
    u.select(
      'Battery',
      [3, 6, 9, 12].map((v) => v + ' V'),
      (i) => {
        volts = 3 * (i + 1);
        test(u);
      },
      1,
    );
    u.button('Switch • open', (el) => {
      closed = !closed;
      el.textContent = 'Switch • ' + (closed ? 'closed' : 'open');
      test(u);
    });
    u.button('Clear', () => {
      grid.fill(0);
      selection.selectedIndex = part = 1;
      test(u);
    });
    u.button('Test', () => test(u), 'primary');
  },
  press(u, x, y) {
    grid.forEach((_, i) => {
      if (near(x, y, ...socket(i), 74)) place(u, i);
    });
  },
  draw({ d }, t, dt) {
    const { rect, line, dot, text, turn, path } = d,
      s = circuit();
    if (s.live(5) && (buzz -= dt) <= 0) {
      tone(225, 0.21, 'triangle');
      buzz = 1;
    }
    d.glass(118, 31, 799, 345);
    for (let i = 0; i < 24; i++) for (let j = 0; j < 10; j++) dot(166 + i * 30, 59 + j * 31, 3, '#081a30');
    line(163, 137, 163, 291, coral, 9);
    line(809, 137, 809, 291, aqua, 9);
    path([163, 137, 163, 66, 493, 66], null, coral, 7);
    path([809, 137, 809, 66, 530, 66], null, aqua, 7);
    rect(393, 31, 190, 71, 12, ink, gold, 3);
    text('+  ' + volts + ' V  −', 488, 66, 32, gold);
    for (const [j, row] of s.rows.entries()) {
      const y = 137 + 154 * j;
      line(163, y, 809, y, row.i ? aqua : '#91a4b1', 6);
      if (row.i)
        for (let h = 0; h < 21; h++) dot(809 - ((h * 31 + t * (40 + row.i * 120)) % 646), y, 4, paper);
      text(row.i.toFixed(3) + ' A', 865, y, 19, paper, 82);
      text(
        (row.r === Infinity ? 'Open' : row.r + ' Ω') + '   •   ' + (row.i * volts).toFixed(2) + ' W',
        490,
        y + 60,
        21,
        paper,
      );
      row.parts.forEach((p, k) =>
        turn(317 + k * 194, y, 0, () => {
          rect(-73, -32, 146, 72, 13, ink, p ? gold : '#9db8bd', 3);
          for (const dir of [-1, 1]) dot(dir * 64, 0, 6, paper);
          if (!p) text('+', 0, 1, 30, paper);
          if (p === 1) line(-57, 0, 57, 0, row.i ? aqua : paper, 5);
          if (p === 2) {
            const brightness = Math.min(1, (12 * row.i ** 2) / 3);
            if (row.i) dot(0, 0, 53, 'rgba(255,214,74,' + brightness * 0.45 + ')');
            dot(
              0,
              0,
              26,
              'rgb(' + (87 + 168 * brightness) + ',' + (113 + 119 * brightness) + ',95)',
              paper,
              3,
            );
            path([-9, 18, -13, -6, 0, 2, 13, -6, 9, 18], null, paper, 3);
          }
          if (p === 3) {
            line(-41, 9, 43, closed ? 9 : -22, coral, 7);
            dot(43, 9, 6, paper);
          }
          if (p === 4)
            turn(0, 0, t * row.i * 25, () => {
              for (let l = 0; l < 3; l++) turn(0, 0, (tau * l) / 3, () => d.oval(0, -15, 9, 16, aqua));
              dot(0, 0, 6, gold);
            });
          if (p === 5) text(row.i ? '♪ )))' : '♪', 0, 1, 33, aqua);
          if (p === 6) path([-45, 0, -33, -15, -15, 15, 0, -15, 15, 15, 32, -15, 44, 0], null, coral, 6);
        }),
      );
    }
    text(s.short ? 'Cutout active' : s.total.toFixed(3) + ' A   •   Battery current', 480, 392, 24, gold);
  },
});
