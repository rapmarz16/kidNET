import { game, clamp, art, c, gradient, rect, oval, path, label, audio } from '../shared/game2d.js';

import { index, square, position, move, check, legal, moves, bot } from './rules.js';
const sheet = art('pieces');
const lessons = [
  ['Pawn', 'Ka1 kh8 Pe2 pd3', 'e2d3', 'Capture on d3. Pawns capture diagonally.'],
  ['Knight', 'Ka1 kh8 Nb1 pc3', 'b1c3', 'Take the pawn with an L-shaped jump.'],
  ['Bishop', 'Ka1 kh7 Bc1 pg5', 'c1g5', 'Slide diagonally to capture on g5.'],
  ['Rook', 'Ka1 kh8 Rd1 nd7', 'd1d7', 'Find a straight path to the knight.'],
  ['Queen', 'Ka1 kh7 Qb2 rf6', 'b2f6', 'Use a diagonal to take the rook.'],
  ['King', 'Ke4 kh8 pd5', 'e4d5', 'Step one square to capture the pawn.'],
  ['Knight fork', 'Kb1 kd8 qh8 Ne5', 'e5f7', 'Check the king and attack the queen with one knight jump.'],
  ['Pawn fork', 'Kh1 ka8 rd5 nf5 Pe3', 'e3e4', 'Push the pawn to attack both pieces.'],
  [
    'Bishop fork',
    'Kh1 kh8 ra5 Bd2',
    'd2c3',
    'Place the bishop on a diagonal that checks and attacks the rook.',
  ],
  ['Rook fork', 'Ka1 kg4 nb4 Rd1', 'd1d4', 'Attack both pieces on one rank.'],
  ['Bishop pin', 'Ka1 ke8 nc6 Bf1', 'f1b5', 'Pin the knight to the king along a diagonal.'],
  ['Rook pin', 'Ka1 kg8 qg6 Ra3', 'a3g3', 'Pin the queen against the king on the g-file.'],
  ['Queen pin', 'Kh1 kb8 rb6 Qe3', 'e3b3', 'Find a vertical pin on the rook.'],
  ['Rook skewer', 'Ka1 ke6 qe8 Rh2', 'h2e2', 'Check along the e-file so the king must leave the queen.'],
  ['Bishop skewer', 'Kh1 kd5 qa8 Bh5', 'h5f3', 'Check along the diagonal leading to a8.'],
  ['Queen skewer', 'Kh1 kb5 rb8 Qd2', 'd2b2', 'Check from the b-file, with the rook behind the king.'],
  ['Mate in one', 'Ka1 kg8 pf7 pg7 ph7 Re1', 'e1e8', 'Seal the back rank with your rook.'],
  ['Mate in one', 'Kf6 kh8 Qg1', 'g1g7', 'Protect the queen with your king.'],
  ['Mate in one', 'Ka1 kh8 rg8 pg7 ph7 Ne5', 'e5f7', 'The king is boxed in. Jump over the defenders.'],
  ['Mate in one', 'Kg6 kh8 Ra2', 'a2a8', 'Your king seals the second rank from the top.'],
  ['Mate in two', 'kh8 Kf6 Rf2 Rb6', 'b6b8 h8h7 f2h2', 'Start with a rook check on the back rank.'],
  ['Mate in two', 'kd8 Ke6 Ra3 Rf5', 'f5c5 d8e8 c5c8', 'Cut off the c-file before giving check.'],
  ['Mate in two', 'kg8 Kh6 Rb1 Rd2', 'd2f2 g8h8 f2f8', 'Leave the king only the corner.'],
  ['Mate in two', 'ka8 Kc6 Qe3 Ne6', 'e3b3 a8a7 b3b7', 'Move your queen to the b-file.'],
];
let state, cursor, chosen, options, line, progress, waiting, challenge, promote, last, history;
const files = 'abcdefgh',
  size = 70,
  left = 200,
  top = 20;
const describe = (n) => ({ P: 'pawn', R: 'rook', Q: 'queen', K: 'king', B: 'bishop', N: 'knight' })[n];
function select(g, i) {
  if (waiting) return;
  cursor = i;
  const piece = state.board[i];
  if (piece && piece === piece.toUpperCase()) {
    chosen = i;
    options = legal(state, i);
    g.say('White ' + describe(piece) + ' on ' + square(i) + '  ·  ' + options.length + ' legal moves');
    return;
  }
  if (!options.includes(i)) {
    g.say('Choose a white piece, then a highlighted square.');
    return;
  }
  const result = move(state, chosen, i, promote);
  if (challenge) {
    const expected = line[progress],
      mate = check(result, -1) && !moves(result, -1).length;
    if (!(lessons[g.level][0].startsWith('Mate') && mate) && square(chosen) + square(i) !== expected) {
      g.say('Legal move! Try a different idea. ' + lessons[g.level][3]);
      return;
    }
    progress++;
    if (mate) progress = line.length;
  }
  history.push(state);
  state = result;
  last = [chosen, i];
  chosen = -1;
  options = [];
  audio.note(64);
  if (challenge && progress === line.length) return g.win('Solved!  ·  ' + lessons[g.level][0]);
  if (!moves(state, -1).length)
    return g.win(check(state, -1) ? 'Checkmate!' : 'Stalemate. Good defence!', check(state, -1) ? 3000 : 500);
  waiting = g.time + 0.55;
  g.say('Black to move…');
}
game({
  levels: [...lessons.map(([name], i) => i + 1 + ' · ' + name), 'Play the club bot'],
  how: 'Play White. Select a piece, then a green square. Use arrows and Space or tap the board.',
  pan: true,
  hints: () =>
    waiting
      ? ['Watch where Black moves.']
      : challenge
        ? [
            'Try the ' +
              describe(state.board[index(line[progress])]) +
              ' on ' +
              line[progress].slice(0, 2) +
              '.',
            'Move from ' + line[progress].slice(0, 2) + ' to ' + line[progress].slice(2) + '.',
          ]
        : ['Look for checks, captures and threats.', 'Protect loose pieces before attacking.'],
  start(g, k) {
    challenge = k < lessons.length;
    progress = waiting = 0;
    cursor = 52;
    chosen = -1;
    options = [];
    history = [];
    last = [];
    promote = 'q';
    state = position(lessons[k]?.[1]);
    line = lessons[k]?.[2].split(' ');
    g.size(660);
    if (challenge) {
      g.help.textContent = lessons[k][3] + ' Select White, then a highlighted square.';
      g.say('White to move.');
    } else {
      g.add('Undo turn', () => {
        if (history.length) {
          waiting = 0;
          state = history.pop();
          last = [];
          options = [];
          chosen = -1;
          g.say('White to move.');
        }
      });
      const b = g.add('Promote to queen', () => {
        promote = 'qrbn'[('qrbn'.indexOf(promote) + 1) % 4];
        b.textContent = 'Promote to ' + describe(promote.toUpperCase());
      });
    }
  },
  down(g, x, y) {
    if (x >= left && x < left + 560 && y >= top && y < top + 560)
      select(g, Math.floor((y - top) / size) * 8 + Math.floor((x - left) / size));
  },
  key(g, k) {
    if (k === ' ' || k === 'enter') return select(g, cursor);
    const d = { arrowup: -8, arrowdown: 8, arrowleft: -1, arrowright: 1 }[k];
    if (!d) return false;
    cursor = clamp(cursor + d, 0, 63);
  },
  update(g) {
    if (!waiting || g.time < waiting) return;
    waiting = 0;
    const answer = challenge ? line[progress++] : null;
    const [i, j] = challenge ? [index(answer), index(answer.slice(2))] : bot(state);
    state = move(state, i, j);
    last = [i, j];
    audio.note(51);
    const danger = check(state, 1);
    if (!moves(state, 1).length) return g.win(danger ? 'Checkmate for Black.' : 'Stalemate.', 0, true);
    g.say(challenge ? 'Find the final checkmate.' : danger ? 'Check! Protect your king.' : 'White to move.');
  },
  draw() {
    rect(177, 2, 606, 596, 14, gradient(2, 596, '#f1be76', '#88412d', '#cd834c'), '#50251e', 4);
    for (let i = 0; i < 64; i++) {
      const a = i % 8,
        b = Math.floor(i / 8),
        x = left + a * size,
        y = top + b * size;
      rect(x, y, size, size, 0, (a + b) % 2 ? '#b16b49' : '#ffe1ad');
      for (let j = 0; j < 4; j++) path([x, y + 5 + j * 17, x + size, y + 10 + j * 17], null, '#642f1711', 3);
      if (!a) label(8 - b, x - 11, y + 35, 15, '#391d29');
      if (b === 7) label(files[a], x + 35, y + 79, 15, '#391d29');
      if (last.includes(i)) rect(x, y, size, size, 2, '#fff87775');
      if (i === chosen) rect(x, y, size, size, 1, '#a8e9a8');
      if (i === cursor) rect(x + 3, y + 3, 64, 64, 3, null, '#317875', 5);
      const piece = state.board[i];
      if (piece && sheet.naturalWidth) {
        c.drawImage(
          sheet,
          'pnbrqk'.indexOf(piece.toLowerCase()) * 100,
          piece === piece.toUpperCase() ? 0 : 100,
          100,
          100,
          x,
          y,
          size,
          size,
        );
      }
      if (options.includes(i))
        oval(x + 35, y + 35, piece ? 30 : 10, piece ? 30 : 10, piece ? null : '#156650', '#58ffbc', 4);
    }
  },
});
