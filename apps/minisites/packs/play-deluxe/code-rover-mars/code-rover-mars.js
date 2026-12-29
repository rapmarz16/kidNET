import {
  game,
  tau,
  list,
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

const rover = art('hero');
const blocks = ['Move', 'Left', 'Right', 'Drill', '2×', '3×', 'If boulder'];
const keys = 'mlrd23i';
// Start facing east. Trail corners specify the safe route through each crater field.
const trails = [
  [0, 2],
  [0, 3, 9],
  [0, 12, 14],
  [0, 4, 16, 14],
  [0, 6, 10, 22],
  [0, 3, 15, 13, 25],
  [0, 18, 21, 9, 11],
  [0, 5, 17, 14, 26],
  [0, 2, 20, 23, 35],
  [0, 12, 16, 28, 25],
  [0, 4, 10, 7, 19, 23],
  [0, 18, 20, 8, 11, 35],
  [0, 2, 14, 12, 30, 34],
  [0, 5, 17, 13, 25, 29, 35],
  [0, 12, 15, 9, 11, 29, 25, 31],
];
const ahead = (pos, dir) =>
  (dir === 0 && pos % 6 === 5) || (dir === 2 && pos % 6 === 0) ? -1 : pos + [1, 6, -1, -6][dir];
let rocks, target, pos, dir, code, running, pc, repeat, wait, prev, travel, route;
function reset() {
  pos = prev = dir = pc = travel = 0;
  repeat = 1;
  running = false;
}
function add(g, b) {
  if (running) return;
  if (code.length === 32) {
    g.say('Tape full. Try a repeat block.');
    return;
  }
  code.push(b);
  audio.note(65 + b);
  g.say(blocks[b] + (b >= 4 ? ' applies to the next action.' : ' added.'));
}
function run(g) {
  if (!code.length || running) return;
  reset();
  running = true;
  wait = 0;
  g.say('Following your program…');
}
function fail(g, msg) {
  running = false;
  g.say(msg);
  audio.note(50);
}
function step(g) {
  const b = code[pc],
    next = ahead(pos, dir);
  if (b === undefined)
    return fail(g, pos === target ? 'Add Drill to take a sample.' : 'Add more blocks and run again.');
  if (b >= 4) {
    if (!(code[pc + 1] < 4)) return fail(g, 'Put one action after ' + blocks[b] + '.');
    if (b === 6 && !rocks.has(next)) {
      pc += 2;
      return;
    }
    repeat = b === 4 ? 2 : b === 5 ? 3 : 1;
    pc++;
    return;
  }
  if (b === 0) {
    if (next < 0 || next >= 36 || rocks.has(next))
      return fail(g, 'Blocked! Check action ' + (pc + 1) + ' and try a turn.');
    prev = pos;
    pos = next;
    travel = 1;
    g.burst(87 + (prev % 6) * 84, 101 + Math.floor(prev / 6) * 84, '#ffb164', 10);
  } else if (b === 3) {
    if (pos === target)
      g.win('Core collected!  ·  ' + code.length + ' blocks', 500 + g.level * 60 - code.length * 5);
    else fail(g, 'Drill only on the shining crystal.');
    return;
  } else dir = (dir + (b === 1 ? 3 : 1)) % 4;
  audio.note(57 + b * 5);
  if (--repeat === 0) {
    repeat = 1;
    pc++;
  }
}
game({
  levels: 15,
  how: 'Reach the crystal, then drill. M moves, L and R turn, D drills. Repeat or If boulder controls the next action. Enter runs.',
  hints: () => [
    'The little arrow shows which way Move goes. Try 2× then Move to cross two squares.',
    'One route  ·  ' + route.map((i) => blocks[i]).join(' › '),
  ],
  start(g, k) {
    reset();
    code = [];
    rocks = new Set(list(35, (i) => i + 1));
    route = [];
    const corners = trails[k];
    let facing = 0;
    target = corners.at(-1);
    for (let j = 1; j < corners.length; j++) {
      let a = corners[j - 1],
        b = corners[j];
      const delta = Math.sign(b - a) * (Math.abs(b - a) >= 6 ? 6 : 1);
      const d = [1, 6, -1, -6].indexOf(delta);
      if (facing !== d) route.push((d - facing + 4) % 4 === 1 ? 2 : 1);
      facing = d;
      while (a !== b) {
        a += delta;
        rocks.delete(a);
        route.push(0);
      }
    }
    route.push(3);
    blocks.forEach((s, b) => g.add(s, () => add(g, b)));
    g.add('▶ Run', () => run(g), 'primary');
    g.add('Undo', () => {
      reset();
      code.pop();
      g.say('Last block removed.');
    });
    g.add('Clear', () => g.begin(k));
  },
  key(g, k) {
    if (k === 'enter') return run(g);
    if (k === 'backspace') {
      reset();
      code.pop();
      return;
    }
    const b = keys.indexOf(k);
    if (b < 0) return false;
    add(g, b);
  },
  update(g, dt) {
    travel = Math.max(0, travel - dt * 3);
    if (running && (wait -= dt) <= 0) {
      wait = 0.48;
      step(g);
    }
  },
  draw(g, t) {
    for (let i = 0; i < 36; i++) {
      const x = 87 + (i % 6) * 84,
        y = 90 + Math.floor(i / 6) * 84;
      rect(x - 41, y - 41, 82, 82, 13, rocks.has(i) ? '#722f4188' : '#ffca8691', '#ffddb366');
      if (rocks.has(i)) {
        oval(x, y + 9, 33, 21, '#391f3360');
        path(
          [x - 30, y + 9, x - 15, y - 21, x + 7, y - 28, x + 30, y - 2, x + 20, y + 15, x - 9, y + 21],
          gradient(y - 28, 50, '#cb795b', '#713349'),
        );
        path([x - 30, y + 9, x - 15, y - 21, x + 7, y - 28, x - 3, y - 2], '#ec9871');
      }
      if (i === target) {
        glow(x, y, 52 + Math.sin(t * 4) * 8, '#9bfff9');
        path([x - 21, y, x, y - 29, x + 21, y, x, y + 29], '#48eadf', 'white', 3);
      }
    }
    const x = 87 + 84 * ((pos % 6) + ((prev % 6) - (pos % 6)) * travel),
      y = 90 + 84 * (Math.floor(pos / 6) + (Math.floor(prev / 6) - Math.floor(pos / 6)) * travel);
    sprite(rover, x, y, 80, 80);
    at(x, y, (dir * tau) / 4, 1, () => path([26, -12, 44, 0, 26, 12], '#ffe241', '#58343a', 3));
    rect(572, 46, 355, 510, 23, '#172539ed', '#ffc494', 3);
    label('PROGRAM    /    ' + code.length + ' of 32', 750, 82, 21);
    for (let i = 0; i < 32; i++) {
      const a = 587 + (i % 4) * 82,
        b = 112 + Math.floor(i / 4) * 54;
      rect(
        a,
        b,
        77,
        48,
        10,
        i === pc && running
          ? '#fff4b9'
          : code[i] === undefined
            ? '#ffffff10'
            : code[i] >= 4
              ? '#e9ad5f'
              : '#86e0d7',
      );
      if (code[i] !== undefined) label(blocks[code[i]], a + 38, b + 24, code[i] === 6 ? 14 : 18, '#132235');
    }
  },
});
