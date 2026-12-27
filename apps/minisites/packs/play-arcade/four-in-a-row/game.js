import { el, startArcade } from '../shared/kidnet-arcade.js';

const COLUMNS = 7;
const ROWS = 6;
/** Marks as well as colours, so nobody needs to tell red from yellow. */
const MARKS = ['', '●', '▲'];

startArcade({
  game: 'four_in_a_row',
  title: 'Four in a Row',
  how: 'Take turns dropping a disc. Line up four across, down or slanting to win.',
  canAddBot: true,
  createMatch(stage, link) {
    const status = el('p', { className: 'status', role: 'status' });
    const cells = Array.from({ length: ROWS }, () => []);
    const columns = Array.from({ length: COLUMNS }, (_, col) => {
      const column = el('button', { type: 'button', className: 'column', onclick: () => link.move({ kind: 'drop', col }) });
      for (let row = 0; row < ROWS; row++) {
        const cell = el('span', { className: 'cell' });
        cells[row].push(cell);
        column.append(cell);
      }
      return column;
    });
    const board = el('div', { className: 'four', role: 'group', 'aria-label': 'Board with seven columns' }, columns);
    // Arrow keys move along the columns, and Enter or Space drops.
    board.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      const number = Number(event.key);
      if (step) {
        const from = Math.max(0, columns.indexOf(document.activeElement));
        columns[(from + step + COLUMNS) % COLUMNS].focus();
      } else if (number >= 1 && number <= COLUMNS) columns[number - 1].click();
    });
    stage.append(status, board);

    return {
      update(view, isFresh) {
        const { board: discs, discs: owners, lastMove, winningCells } = view.match;
        const isWin = (row, col) => winningCells?.some(([r, c]) => r === row && c === col) ?? false;
        for (let row = 0; row < ROWS; row++) {
          for (let col = 0; col < COLUMNS; col++) {
            const disc = discs[row][col];
            const isLast = lastMove?.[0] === row && lastMove[1] === col;
            const names = ['cell', disc && `d${disc}`, isLast && 'last', isWin(row, col) && 'win'].filter(Boolean).join(' ');
            // Setting the same class again would replay the drop.
            if (cells[row][col].className !== names) cells[row][col].className = names;
            cells[row][col].textContent = MARKS[disc];
          }
        }
        const isPlaying = view.status === 'playing';
        const yourMark = MARKS[owners[view.youId]] ?? '';
        columns.forEach((column, col) => {
          const stack = discs.map((row) => row[col]).filter(Boolean).reverse();
          // Columns stay enabled on the other player's turn, so the keyboard focus is not lost.
          column.disabled = !isPlaying;
          column.setAttribute('aria-disabled', String(!view.isYourTurn || stack.length === ROWS));
          const description = stack.length === 0 ? 'empty' : `from the bottom: ${stack.map((disc) => (disc === owners[view.youId] ? 'yours' : 'theirs')).join(', ')}`;
          column.setAttribute('aria-label', `Column ${col + 1}, ${description}`);
        });
        if (!isPlaying) status.textContent = '';
        else if (view.awayIds.length > 0) status.textContent = `${view.nameOf(view.awayIds[0])} lost the connection. Waiting a moment…`;
        else {
          const colour = owners[view.turnPlayerId] === 1 ? '#ffd23f' : '#ff6b5e';
          status.replaceChildren(
            el('span', { className: 'turn-chip', style: `background: ${colour}` }),
            view.isYourTurn ? `Your turn! You are ${yourMark}` : `${view.nameOf(view.turnPlayerId)} is thinking…`,
          );
        }
        if (isFresh && view.isYourTurn) columns[3].focus({ preventScroll: true });
      },
    };
  },
});
