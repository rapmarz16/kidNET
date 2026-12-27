import { drawing, el, lookUp } from './kidnet-explore.js';

/** A specimen label: picture, facts and a way to read more. */
export function specimenCard({ name, meaning, art, viewBox = '0 0 160 100', facts = [], story, wow, term }) {
  return el(
    'article',
    { class: 'specimen' },
    art && el('div', { class: 'specimen-art' }, drawing(art, viewBox)),
    el('h3', {}, name),
    meaning && el('p', { class: 'specimen-meaning' }, meaning),
    facts.length > 0 &&
      el('dl', { class: 'facts' }, ...facts.map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
    story && el('p', {}, story),
    wow && el('p', { class: 'wow' }, el('strong', {}, 'Wow! '), wow),
    term && lookUp(term),
  );
}

/**
 * One question at a time. Wrong answers can be tried again, and nobody keeps score.
 * `onCorrect(index)` runs once for each question.
 */
export function quiz(root, questions, { onCorrect, finished = 'You answered them all. Well explored!' } = {}) {
  let index = 0;

  const show = (moveFocus) => {
    const question = questions[index];
    if (!question) {
      const again = el('button', { type: 'button', class: 'kn-button', onclick: restart }, 'Play again');
      root.replaceChildren(el('p', { class: 'quiz-question', role: 'status' }, finished), again);
      again.focus();
      return;
    }
    const feedback = el('p', { class: 'quiz-feedback', role: 'status' });
    const choices = question.choices.map((choice) =>
      el(
        'button',
        {
          type: 'button',
          class: 'quiz-choice',
          onclick: ({ currentTarget: button }) => {
            if (choice !== question.answer) {
              button.disabled = true;
              button.classList.add('is-wrong');
              feedback.replaceChildren('Not that one. Have another go!');
              return;
            }
            for (const other of choices) other.disabled = true;
            button.classList.add('is-right');
            const next = el(
              'button',
              { type: 'button', class: 'kn-button', onclick: () => { index++; show(true); } },
              index + 1 < questions.length ? 'Next question' : 'Finish',
            );
            feedback.replaceChildren(`Yes! ${question.because} `, next);
            next.focus();
            onCorrect?.(index);
          },
        },
        choice,
      ),
    );
    const heading = el('p', { class: 'quiz-question', tabindex: '-1' }, question.ask);
    root.replaceChildren(
      el('p', { class: 'quiz-count' }, `Question ${index + 1} of ${questions.length}`),
      heading,
      el('div', { class: 'quiz-choices' }, ...choices),
      feedback,
    );
    if (moveFocus) heading.focus();
  };

  const restart = () => {
    index = 0;
    onCorrect?.(-1);
    show(true);
  };
  show(false);
}
