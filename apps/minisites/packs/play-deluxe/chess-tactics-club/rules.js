// Squares are row-major from a8. Uppercase pieces belong to White.
const files = 'abcdefgh';
export const index = (s) => files.indexOf(s[0]) + 8 * (8 - Number(s[1]));
export const square = (i) => files[i % 8] + (8 - Math.floor(i / 8));
export const color = (p) => (!p ? 0 : p === p.toUpperCase() ? 1 : -1);
export const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export function position(setup) {
  const board = Array(64).fill('');
  if (setup) {
    for (const piece of setup.split(' ')) board[index(piece.slice(1))] = piece[0];
  } else {
    for (const [j, p] of [...'rnbqkbnrpppppppp'].entries()) {
      board[j] = p;
      board[63 - j] = p.toUpperCase();
    }
    board[59] = 'Q';
    board[60] = 'K';
  }
  return { board, castle: setup ? [] : [0, 7, 56, 63], pass: -1 };
}
const rook = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
];
const bishop = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];
const king = [...rook, ...bishop];
const knight = bishop.flatMap(([x, y]) => [
  [x * 2, y],
  [x, y * 2],
]);
function dest(i, dx, dy) {
  const x = (i % 8) + dx,
    y = Math.floor(i / 8) + dy;
  return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : x + 8 * y;
}
export function targets(state, i, attacks = false) {
  const { board, pass, castle } = state,
    p = board[i]?.toLowerCase(),
    side = color(board[i]),
    result = [];
  if (!p) return result;
  if (p === 'p') {
    for (const x of [-1, 1]) {
      const j = dest(i, x, -side);
      if (j >= 0 && (attacks || color(board[j]) === -side || j === pass)) result.push(j);
    }
    if (!attacks) {
      const j = dest(i, 0, -side),
        k = dest(i, 0, -side * 2);
      if (j >= 0 && !board[j]) {
        result.push(j);
        if (Math.floor(i / 8) === (side === 1 ? 6 : 1) && !board[k]) result.push(k);
      }
    }
    return result;
  }
  const dirs = { k: king, q: king, n: knight, b: bishop, r: rook }[p];
  for (const [x, y] of dirs) {
    let j = i;
    while ((j = dest(j, x, y)) >= 0) {
      if (color(board[j]) !== side || attacks) result.push(j);
      if (board[j] || p === 'n' || p === 'k') break;
    }
  }
  if (!attacks && p === 'k' && castle.length && !check(state, side)) {
    for (const d of [-1, 1]) {
      const corner = i + (d === 1 ? 3 : -4);
      if (
        castle.includes(corner) &&
        !board[i + d] &&
        !board[i + 2 * d] &&
        (d === 1 || !board[i - 3]) &&
        !check(move(state, i, i + d), side)
      )
        result.push(i + 2 * d);
    }
  }
  return result;
}
export function move(state, i, j, promotion = 'q') {
  const board = state.board.slice(),
    p = board[i].toLowerCase(),
    side = color(board[i]);
  let castle = state.castle.filter((v) => v !== i && v !== j);
  if (p === 'k') {
    castle = castle.filter((v) => Math.floor(v / 8) !== Math.floor(i / 8));
    if (Math.abs(i - j) === 2) {
      const rook = j > i ? i + 3 : i - 4;
      board[(i + j) / 2] = board[rook];
      board[rook] = '';
    }
  }
  if (p === 'p' && j === state.pass) board[j + 8 * side] = '';
  board[j] = board[i];
  board[i] = '';
  if (p === 'p' && (j < 8 || j >= 56)) board[j] = side === 1 ? promotion.toUpperCase() : promotion;
  return { board, castle, pass: p === 'p' && Math.abs(j - i) === 16 ? (i + j) / 2 : -1 };
}
export function check(state, side) {
  const k = state.board.indexOf(side === 1 ? 'K' : 'k');
  return state.board.some((p, i) => color(p) === -side && targets(state, i, true).includes(k));
}
export function legal(state, i) {
  const side = color(state.board[i]);
  return targets(state, i).filter(
    (j) => state.board[j].toLowerCase() !== 'k' && !check(move(state, i, j), side),
  );
}
export function moves(state, side) {
  return state.board.flatMap((p, i) => (color(p) === side ? legal(state, i).map((j) => [i, j]) : []));
}
export function bot(state) {
  let best = -Infinity,
    choice;
  for (const [i, j] of moves(state, -1)) {
    const after = move(state, i, j),
      replies = moves(after, 1);
    if (!replies.length && check(after, 1)) return [i, j];
    const loss = Math.max(0, ...replies.map(([, k]) => value[after.board[k].toLowerCase()] || 0));
    const score =
      (value[state.board[j].toLowerCase()] || 0) - loss + (check(after, 1) ? 0.35 : 0) + Math.random() * 0.15;
    if (score > best) {
      choice = [i, j];
      best = score;
    }
  }
  return choice;
}
