import { game, tau, list, gradient, oval, path, glow, audio } from '../shared/game2d.js';

let n,
  span,
  board,
  links,
  centers,
  history,
  swap = true,
  skill = 1,
  pending,
  message,
  winning;
const costs = [1, 0, Infinity];
function neighbors(i) {
  const a = i % n,
    b = Math.floor(i / n);
  return [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, -1],
    [-1, 1],
  ].flatMap(([dx, dy]) => {
    const x = a + dx,
      y = b + dy;
    return x >= 0 && x < n && y >= 0 && y < n ? [y * n + x] : [];
  });
}
// Least empty cells needed to bridge the edges. Walking across owned stones is free.
function route(side) {
  const axis = (i) => (side === 1 ? Math.floor(i / n) : i % n);
  const cost = (i) => costs[board[i] === 0 ? 0 : board[i] === side ? 1 : 2];
  const dist = board.map((_, i) => (axis(i) === 0 ? cost(i) : Infinity));
  const seen = new Set(),
    prev = [];
  while (seen.size < board.length) {
    let at = -1,
      low = Infinity;
    for (let i = 0; i < dist.length; i++)
      if (!seen.has(i) && dist[i] < low) {
        at = i;
        low = dist[i];
      }
    if (at < 0) break;
    if (axis(at) === n - 1) {
      const cells = [];
      for (let i = at; i !== undefined; i = prev[i]) cells.push(i);
      return { low, cells };
    }
    seen.add(at);
    for (const j of links[at])
      if (low + cost(j) < dist[j]) {
        dist[j] = low + cost(j);
        prev[j] = at;
      }
  }
  return { low: Infinity, cells: [] };
}
function choose(side) {
  const own = route(side),
    other = route(3 - side);
  const empty = board.flatMap((v, i) => (v ? [] : [i]));
  if (own.low === 1) return own.cells.find((i) => !board[i]);
  if (skill === 0 && side === 2) return empty[Math.floor(Math.random() * empty.length)];
  if (other.low === 1) return other.cells.find((i) => !board[i]);
  let best = -Infinity,
    pick;
  for (const i of empty) {
    const touches = links[i].filter((j) => board[j] === side).length;
    let value =
      touches + Number(own.cells.includes(i)) * 2 + Number(other.cells.includes(i)) * 1.6 + Math.random();
    if (skill === 2 || side === 1) {
      board[i] = side;
      value += (route(3 - side).low - route(side).low) * 7;
      board[i] = 0;
    }
    if (value > best) {
      best = value;
      pick = i;
    }
  }
  return pick;
}
function check(g, side) {
  const result = route(side);
  if (result.low !== 0) return false;
  winning = result.cells;
  g.win(
    side === 1 ? 'Amber connects north to south!' : 'Blue connected west to east. Try another path.',
    n * 100 * (skill + 1),
    side === 2,
  );
  return true;
}
function play(g, i) {
  if (pending || board[i]) return;
  history.push(board.slice());
  board[i] = 1;
  audio.note(68);
  if (!check(g, 1)) {
    pending = g.time + 0.4;
    g.say('Blue is thinking…');
  }
}
game({
  levels: ['7 × 7', '9 × 9', '11 × 11'],
  pan: true,
  how: 'You are amber. Join the top and bottom edges. Block blue from linking left and right. With swap on, blue may take your opening stone across the diagonal.',
  hints: () => {
    const i = choose(1);
    return [
      'Look for two different ways to join your stones.',
      'Try row ' + (Math.floor(i / n) + 1) + ', column ' + ((i % n) + 1) + '.',
    ];
  },
  start(g, k) {
    n = 7 + k * 2;
    span = 577 / (0.866 * (n - 1) + 1.22);
    g.size(Math.ceil((960 * 50) / span));
    board = list(n * n, () => 0);
    links = board.map((_, i) => neighbors(i));
    history = [];
    pending = 0;
    winning = [];
    centers = board.map((_, i) => [
      480 + ((i % n) + Math.floor(i / n) * 0.5 - (n - 1) * 0.75) * span,
      300 + (Math.floor(i / n) - (n - 1) * 0.5) * span * 0.866,
    ]);
    message = g.add('', () => {
      skill = (skill + 1) % 3;
      g.begin(k);
    });
    message.textContent = ['Rookie', 'Clever', 'Expert'][skill];
    g.add(swap ? 'Swap on' : 'Swap off', () => {
      swap = !swap;
      g.begin(k);
    });
    g.add('Undo turn', () => {
      if (history.length) {
        pending = 0;
        board = history.pop();
        g.say('Choose another cell.');
      }
    });
  },
  down(g, x, y) {
    let best = 0.575 * span,
      index;
    centers.forEach(([a, b], i) => {
      const d = Math.hypot(a - x, b - y);
      if (d < best) {
        best = d;
        index = i;
      }
    });
    if (index !== undefined) play(g, index);
  },
  update(g) {
    if (!pending || pending > g.time) return;
    pending = 0;
    const i = board.indexOf(1),
      mid = (n - 1) / 2;
    if (swap && history.length === 1 && Math.hypot((i % n) - mid, Math.floor(i / n) - mid) < n * 0.32) {
      board[i] = 0;
      board[(i % n) * n + Math.floor(i / n)] = 2;
      g.say('Blue took your first stone. Place a new amber stone.');
    } else {
      board[choose(2)] = 2;
      if (!check(g, 2)) g.say('Your turn  ·  Amber connects top to bottom.');
    }
    audio.note(50);
  },
  draw() {
    centers.forEach(([x, y], i) => {
      const pts = list(6, (j) => [
        x + Math.sin((j * tau) / 6) * span * 0.55,
        y + Math.cos((j * tau) / 6) * span * 0.55,
      ]).flat();
      path(pts, gradient(y - span * 0.55, span, '#efc584', '#c57c46'), '#683423', 2);
      if (i < n || i >= n * n - n) path([x - span * 0.36, y, x + span * 0.36, y], null, '#ffeb78', 8);
      if (i % n === 0 || i % n === n - 1) path([x, y - span * 0.35, x, y + span * 0.35], null, '#146da3', 8);
    });
    centers.forEach(([x, y], i) => {
      if (!board[i]) return;
      for (const j of links[i])
        if (j > i && board[j] === board[i]) {
          const [a, b] = centers[j];
          path([x, y, a, b], null, board[i] === 1 ? '#ffe68a' : '#86f4ff', span * 0.3);
          glow((a + x) / 2, (b + y) / 2, span * 0.46, board[i] === 1 ? '#fff299' : '#91faff');
        }
    });
    centers.forEach(([x, y], i) => {
      if (!board[i]) return;
      const radius = span * 0.404;
      oval(x, y + 3, radius, radius, '#402638');
      oval(
        x,
        y,
        radius,
        radius,
        gradient(
          y - radius,
          2 * radius,
          ...(board[i] === 1 ? ['#fff7b8', '#ffbd31', '#b64a19'] : ['#affffd', '#28b7ea', '#184583']),
        ),
        winning.includes(i) ? 'white' : '#4d2d2a',
        winning.includes(i) ? 6 : 2,
      );
      oval(x - radius * 0.22, y - radius * 0.44, radius * 0.36, radius * 0.16, '#ffffff82');
    });
  },
});
