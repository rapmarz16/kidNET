import { countdown, el, scoreStrip, startArcade } from '../shared/kidnet-arcade.js';

const SHAPES = [['▲', '#c23b22'], ['◆', '#17568f'], ['●', '#9a6700'], ['■', '#1d7a45']];

startArcade({
  game: 'family_trivia',
  title: 'Family Trivia',
  how: 'Everybody answers at the same time. The questions suit the youngest player in the room.',
  createMatch(stage, link) {
    let view = null;
    const top = el('p', { className: 'status' });
    const timer = countdown();
    const question = el('h2', { className: 'question', 'aria-live': 'polite' });
    const choices = SHAPES.map((_, index) =>
      el('button', { type: 'button', className: 'choice', onclick: () => link.move({ kind: 'answer', choiceIndex: index }) }),
    );
    const message = el('p', { className: 'status', role: 'status' });
    const next = el('button', { type: 'button', className: 'primary big', onclick: () => link.move({ kind: 'next' }) }, 'Next');
    const scores = el('div');
    stage.append(top, timer.node, question, el('div', { className: 'choices' }, choices), message, el('div', { className: 'row' }, next), scores);

    addEventListener('keydown', (event) => {
      const index = ['1', '2', '3', '4'].indexOf(event.key);
      if (index >= 0 && view?.status === 'playing' && !choices[index].disabled) choices[index].click();
    });

    const messageFor = ({ match, youId, players }) => {
      const answered = match.answeredIds.length;
      if (match.phase === 'question') {
        return match.yourChoice === null ? '' : `Locked in! ${answered} of ${players.length} have answered`;
      }
      if (match.yourChoice === match.correctIndex) return `Yes! +${match.gained[youId]} points`;
      return match.yourChoice === null ? 'Time ran out. Here is the answer' : 'Good try! Here is the answer';
    };

    return {
      update(nextView) {
        view = nextView;
        const { match } = view;
        const isRevealed = match.correctIndex !== null;
        top.textContent = `Question ${match.questionNumber} of ${match.totalQuestions} · ${match.topic}`;
        timer.set(`${view.matchNumber}-${match.questionNumber}-${match.phase}`, view.status === 'playing' ? match.secondsLeft : 0);
        if (question.textContent !== match.question) question.textContent = match.question;
        choices.forEach((button, index) => {
          const [shape, colour] = SHAPES[index];
          const pickers = isRevealed
            ? view.players.filter((player) => match.answers[player.id] === index).map((player) => view.nameOf(player.id))
            : [];
          button.className = ['choice', match.yourChoice === index && 'picked', isRevealed && (index === match.correctIndex ? 'right' : 'wrong')].filter(Boolean).join(' ');
          button.disabled = isRevealed || match.yourChoice !== null;
          button.replaceChildren(
            el('span', { className: 'shape', 'aria-hidden': 'true', style: isRevealed && index === match.correctIndex ? '' : `color: ${colour}` }, isRevealed && index === match.correctIndex ? '✔' : shape),
            el('span', {}, match.choices[index]),
            el('span', { className: 'pickers' }, pickers.join(', ')),
          );
        });
        message.textContent = messageFor(view);
        const isReady = match.readyIds.includes(view.youId);
        next.hidden = !isRevealed || view.status !== 'playing';
        next.disabled = isReady;
        next.textContent = isReady ? 'Waiting for the others…' : 'Next';
        scores.replaceChildren(scoreStrip(view, isRevealed ? [] : match.answeredIds));
      },
    };
  },
});
