import { el, play } from '../shared/kidnet-3d.js';
import { COURSES, HOLES, NINE } from './holes.js';

const paths = {
  play: 'M6 4L20 12 6 20Z',
  flag: 'M5 21V3Q8 1 12 4T21 4V13Q17 16 12 13T5 13M2 21H9',
  cup: 'M7 4H17V9C17 17 7 17 7 9ZM7 6H3Q3 12 8 12M17 6H21Q21 12 16 12M12 15V20M7 21H17',
  help: 'M7 8C7 2 17 2 17 8C17 12 12 11 12 15M12 20V20.2',
  back: 'M20 12H4M11 5L4 12 11 19',
  left: 'M15 5L8 12 15 19',
  right: 'M9 5L16 12 9 19',
  map: 'M3 5L9 3 15 5 21 3V19L15 21 9 19 3 21ZM9 3V19M15 5V21',
};

export function icon(name) {
  const span = el('span', { className: 'kn-icon', 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="${name === 'play' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${name === 'help' ? 3.6 : 2.4}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
  return span;
}

export function clubhouse({ picker, board, begin }, card) {
  const [grid, chosen] = picker;
  const holes = [...grid.children];
  const selected = () => holes.findIndex((button) => button.getAttribute('aria-pressed') === 'true');
  const button = (mark, label, action, show = false) => el('button', {
    type: 'button', 'aria-label': label, title: label, onclick: action,
  }, icon(mark), show && label);
  const tee = el('button', { className: 'primary big tee', onclick: begin }, icon('play'), 'Play');
  const title = el('img', { className: 'logo', src: 'title.svg', alt: 'Meadow Mini-Golf 3D', draggable: false });
  const panel = el('section', { className: 'club-panel', hidden: true });
  const lobby = el('div', { className: 'lobby' });
  const scores = el('div', { className: 'scores' }, board);
  const courses = el('h2');
  const stats = el('span');
  const update = () => {
    const index = selected();
    const course = Math.floor(index / NINE);
    courses.textContent = COURSES[course];
    stats.textContent = `Par ${HOLES[index].par}`;
    holes.forEach((button, i) => {
      button.hidden = Math.floor(i / NINE) !== course;
      button.classList.toggle('complete', card[i] !== null);
    });
  };
  grid.addEventListener('click', update);
  function turn(delta) {
    const index = (selected() + delta * NINE + holes.length) % holes.length;
    holes[index - index % NINE].click();
  }
  const chooser = el('div', { className: 'chooser' },
    el('div', { className: 'arrows' }, button('left', 'Previous course', () => turn(-1)), courses, button('right', 'Next course', () => turn(1))),
    grid, el('div', { className: 'selection', 'aria-live': 'polite' }, chosen, stats),
    el('button', { className: 'primary big', onclick: begin }, icon('play'), 'Play hole'));
  const guide = el('div', { className: 'guide' }, el('h2', {}, 'How to play'),
    el('p', {}, 'Drag back anywhere to aim. Pull farther for more power, then let go. Drag back to where you started to cancel.'),
    el('p', {}, 'Use ← → to aim, ↑ ↓ for power and Space to putt. Turn with Q and E, or press V for a bird’s-eye view.'),
    el('p', {}, 'Bank off rails, time the sails and jump over water. Gold arrows speed you up. Purple rings teleport you.'),
    el('button', { className: 'primary', onclick: begin }, icon('play'), 'Play'));
  const pages = [chooser, guide, scores];
  function open(page, trigger) {
    play('tap');
    update();
    lobby.hidden = true;
    panel.hidden = false;
    for (const item of pages) item.hidden = item !== page;
    panel.scrollTop = 0;
    back.onclick = () => {
      play('tap');
      panel.hidden = true;
      lobby.hidden = false;
      trigger.focus();
    };
    back.focus({ preventScroll: true });
  }
  const back = button('back', 'Back to title', () => {});
  const link = (name, label, page, show = false) => button(name, label, (event) => open(page, event.currentTarget), show);
  scores.prepend(el('h2', {}, 'Scores'), el('p', {}, 'Finish a hole to earn points. Play on to add to your score.'));
  const pick = link('flag', 'Choose hole', chooser, true);
  const help = link('help', 'How to play', guide);
  const trophy = link('cup', 'Scores', scores);
  trophy.className = 'trophy';
  lobby.append(title, tee, el('div', { className: 'extras' }, pick, help), trophy);
  panel.append(back, ...pages);
  const root = el('div', { className: 'clubhouse' }, lobby, panel);
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) back.click();
  });
  return root;
}
