import { button, drawing, el, icon } from '../shared/kidnet-lab3d.js';
import { clamp } from '../shared/engine3d.js';
import { SWATCHES } from './beams.js';
import { lookOf } from './canyon.js';
import { LEVELS, PLAYGROUND, WORLDS } from './levels.js';
import { cellOf, sagLimit } from './truss.js';

/** Everything around the 3D view that is not a control: the coach, the strength check, the map and the results. */

export const money = (amount) => `$${amount.toLocaleString('en')}`;

export const bix = () => drawing(
  '<ellipse cx="50" cy="92" rx="30" ry="6" fill="#000" opacity=".15"/><path d="M22 88c-2-24 8-38 28-38s30 14 28 38z" fill="#8a5a34"/><path d="M34 88c0-16 6-24 16-24s16 8 16 24z" fill="#c99a68"/>'
  + '<circle cx="24" cy="36" r="8" fill="#7a4c2a"/><circle cx="76" cy="36" r="8" fill="#7a4c2a"/><circle cx="50" cy="44" r="27" fill="#9a683d"/><ellipse cx="50" cy="54" rx="16" ry="11" fill="#dcb488"/>'
  + '<path d="M45 58h10v9a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2z" fill="#fff"/><path d="M50 58v11" stroke="#cbb" stroke-width="1"/><ellipse cx="50" cy="48" rx="5.500" ry="4" fill="#2b1a10"/>'
  + '<circle cx="39" cy="41" r="4.200" fill="#20160f"/><circle cx="61" cy="41" r="4.200" fill="#20160f"/><circle cx="40.500" cy="39.500" r="1.400" fill="#fff"/><circle cx="62.500" cy="39.500" r="1.400" fill="#fff"/>'
  + '<path d="M22 31c0-17 12-26 28-26s28 9 28 26z" fill="#ffc928"/><path d="M44 5h12v26H44z" fill="#ffb400"/><rect x="16" y="28" width="68" height="7" rx="3.500" fill="#f0a500"/>', '0 0 100 100');

// --- The strength check --------------------------------------------------------------------

/** What the check found, in words a child can use. `mood` picks the color. */
export function verdictOf(level, check) {
  if (Object.values(check.worst).length <= level.panels && !check.isStable) return { mood: 'idle', title: 'Ready to build', text: 'The road alone folds up. Add beams to hold it.' };
  if (!check.isStable) {
    const count = check.looseJoints.length;
    return { mood: 'bad', title: 'Wobbly!', text: count === 0 ? 'Something can still move. Make more triangles.' : `${count} ${count === 1 ? 'joint' : 'joints'} can still swing (orange rings). Make triangles.` };
  }
  if (check.isFloppy) return { mood: 'bad', title: 'Floppy cables!', text: 'A cable goes slack when the train comes. Cables cannot push, so add a beam that can.' };
  const strength = 1 / check.stress;
  if (check.stress > 1) {
    const count = Object.values(check.worst).filter(({ ratio }) => ratio > 1).length;
    return { mood: 'bad', title: 'Too weak', text: `${count} ${count === 1 ? 'beam' : 'beams'} would break (red). Use a stronger material, or add more triangles.` };
  }
  if (strength < 1.2) return { mood: 'close', title: 'Just holds', text: 'It will hold, but only just. Watch the yellow beams.' };
  if (strength < 2.2) return { mood: 'good', title: 'Strong!', text: 'Every beam has some strength to spare.' };
  return { mood: 'good', title: 'Super strong!', text: 'Much stronger than it needs to be. Could it be cheaper?' };
}

const spot = (angle, reach) => `${(60 - Math.cos(angle) * reach).toFixed(1)} ${(58 - Math.sin(angle) * reach).toFixed(1)}`;
const arc = (from, to, color) => `<path d="M${spot(from * Math.PI, 46)}A46 46 0 0 1 ${spot(to * Math.PI, 46)}" fill="none" stroke="${color}" stroke-width="11"/>`;

export function strengthCheck() {
  const gauge = drawing(
    `${arc(0, 0.49, '#e8513f')}${arc(0.51, 0.62, '#f2b632')}${arc(0.64, 1, '#3da866')}<g class="needle"><path d="M57 58 60 18 63 58z" fill="currentColor"/><circle cx="60" cy="58" r="6" fill="currentColor"/></g>`, '0 0 120 68');
  const needle = gauge.querySelector('.needle');
  const title = el('strong', { class: 'check-title' });
  const amount = el('span', { class: 'check-amount' });
  const text = el('p', { class: 'check-text' });
  const goals = el('ul', { class: 'goals' });
  const element = el('div', { class: 'check', role: 'status' }, el('div', { class: 'check-head' }, gauge, el('div', {}, title, amount)), text, goals);
  return {
    element,
    show(level, check) {
      const { mood, title: heading, text: words } = verdictOf(level, check);
      element.dataset.mood = mood;
      title.textContent = heading;
      text.textContent = words;
      const isKnown = check.isStable && !check.isFloppy;
      const strength = isKnown ? 1 / check.stress : 0;
      // The middle of the dial is exactly strong enough.
      const turn = strength <= 1 ? strength * 0.5 : 0.5 + 0.5 * clamp(Math.log(strength) / Math.log(4));
      needle.style.transform = `rotate(${(turn * 180 - 90).toFixed(1)}deg)`;
      amount.textContent = isKnown ? `Holds ${strength >= 10 ? '10+' : strength.toFixed(1)} × this train` : 'Holds nothing yet';
      const shaken = level.wind ? ' in the wind' : level.quake ? ' in the earthquake' : '';
      const goal = (isWon, words2, star = true) => el('li', { class: isWon ? 'is-won' : '' }, el('i', { 'aria-hidden': 'true' }, star ? icon('star') : isWon ? '✓' : '✗'), el('span', {}, words2), el('b', {}, isWon ? 'Yes' : 'Not yet'));
      goals.replaceChildren(...[
        goal(check.isStable && !check.isFloppy, 'Nothing wobbles', false),
        goal(check.isSafe, `Carries the train${shaken}`),
        !level.isFree && goal(check.isSafe && check.cost <= level.budget, `Costs ${money(level.budget)} or less`),
        !level.isFree && goal(check.isSafe && check.sag <= sagLimit(level), `Road sags under ${Math.round(sagLimit(level) * 1000)} mm${isKnown ? ` (${(check.sag * 1000).toFixed(1)})` : ''}`),
      ].filter(Boolean));
    },
  };
}

// --- The coach --------------------------------------------------------------------------------

export function coach() {
  const words = el('p', {});
  const actions = el('div', { class: 'chips' });
  const element = el('div', { class: 'coach', role: 'status', hidden: true }, bix(), el('div', { class: 'coach-bubble' }, words, actions));
  let shown = '';
  return {
    element,
    say(text, buttons = []) {
      element.hidden = false;
      actions.replaceChildren(...buttons);
      actions.hidden = buttons.length === 0;
      if (shown === text) return;
      shown = text;
      words.textContent = text;
      element.classList.remove('is-new');
      void element.offsetWidth;
      element.classList.add('is-new');
    },
    hide() {
      element.hidden = true;
      shown = '';
    },
  };
}

// --- The map ------------------------------------------------------------------------------------

/** A tiny drawing of a level: its banks, its supports and whatever the child has built there. */
function sketch(level, beams = {}) {
  const { panels, up, down } = level;
  const unit = 84 / panels;
  const base = 34;
  const at = (key) => {
    const [column, row] = cellOf(key);
    return [18 + column * unit, base - row * Math.min(unit, 30 / Math.max(up, down, 1.6))];
  };
  const look = lookOf(level);
  const lines = Object.entries(beams).map(([id]) => {
    const [[ax, ay], [bx, by]] = id.split('|').map(at);
    return `<path d="M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
  });
  const holds = Object.keys(level.supports).map(at).map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.200" fill="#ffd23e"/>`);
  const svg = drawing(`<path d="M0 62h120v10H0z" fill="${look.water}"/><path d="M0 34h18l5 38H0zM120 34h-18l-5 38h23z" fill="${look.rock[0]}"/><path d="M0 34h18v4H0zM102 34h18v4h-18z" fill="${look.ground[0]}"/>`
    + `<path d="M0 34h120" stroke="#3f4854" stroke-width="2.500"/>${lines.join('')}${holds.join('')}`, '0 0 120 72');
  svg.style.background = `linear-gradient(${look.sky[0]}, ${look.sky[1]})`;
  return svg;
}

/** The screen where a level is chosen. */
export function levelMap({ onChoose, onClose }) {
  const list = el('div', { class: 'map-worlds' });
  const total = el('span', { class: 'map-total' });
  const closeButton = button('', onClose, { icon: 'close', class: 'chip round', 'aria-label': 'Close the map' });
  const element = el('section', { class: 'map', 'aria-label': 'Level map', hidden: true },
    el('header', { class: 'map-head' }, bix(), el('div', {}, el('h2', {}, 'Where shall we build?'), el('p', {}, 'Go in order, or jump to any bridge you like.')), total, closeButton), list);
  const cardFor = (level, saved, nextId) => {
    const count = saved.stars[level.id] ?? 0;
    const number = LEVELS.indexOf(level) + 1;
    return el('button', {
      type: 'button', class: `level-card ${level.id === nextId ? 'is-next' : ''} ${count ? 'is-done' : ''}`, onclick: () => onChoose(level.id),
      'aria-label': `${number ? `Level ${number}, ` : ''}${level.name}${level.isFree ? '' : `, ${count} of 3 stars`}${level.id === nextId ? ', next' : ''}`,
    },
    sketch(level, saved.designs[level.id]),
    el('span', { class: 'level-name' }, el('b', {}, number || level.mark), level.name),
    level.isFree ? el('span', { class: 'level-extra' }, 'No budget, every material') : el('span', { class: 'level-stars', 'aria-hidden': 'true' }, [0, 1, 2].map((i) => el('i', { class: i < count ? 'is-won' : '' }, icon('star')))),
    level.id === nextId && el('span', { class: 'level-next' }, 'Next'));
  };
  return {
    element,
    open(saved, canClose) {
      closeButton.hidden = !canClose;
      const nextId = LEVELS.find(({ id }) => !saved.stars[id])?.id;
      const won = LEVELS.reduce((sum, { id }) => sum + (saved.stars[id] ?? 0), 0);
      total.replaceChildren(icon('star'), `${won} / ${LEVELS.length * 3}`);
      list.replaceChildren(...WORLDS.map((world) => el('section', { class: 'map-world' },
        el('h3', {}, el('span', { 'aria-hidden': 'true' }, world.mark), world.name, el('small', {}, world.about)),
        el('div', { class: 'map-cards' }, LEVELS.filter((level) => level.world === world.id).map((level) => cardFor(level, saved, nextId))))),
      el('section', { class: 'map-world' }, el('h3', {}, el('span', { 'aria-hidden': 'true' }, '🏗️'), 'Playground', el('small', {}, PLAYGROUND.about)), el('div', { class: 'map-cards' }, cardFor(PLAYGROUND, saved, null))));
      element.hidden = false;
      (list.querySelector('.is-next') ?? list.querySelector('.level-card')).focus({ preventScroll: true });
      list.querySelector('.is-next')?.scrollIntoView({ block: 'center' });
    },
    close() {
      element.hidden = true;
    },
  };
}

// --- Results ----------------------------------------------------------------------------------------

export function finishCard() {
  const element = el('section', { class: 'finish', role: 'dialog', 'aria-label': 'Result', hidden: true });
  const show = (mood, ...content) => {
    element.dataset.mood = mood;
    element.replaceChildren(...content.flat().filter(Boolean));
    element.hidden = false;
    element.querySelector('.chip.primary')?.focus({ preventScroll: true });
  };
  return {
    element,
    hide() {
      element.hidden = true;
    },
    won({ level, check, count, best, buttons }) {
      const line = (isWon, text) => el('li', { class: isWon ? 'is-won' : '' }, el('span', { 'aria-hidden': 'true' }, isWon ? '★' : '☆'), text);
      const over = check.cost - level.budget;
      show('good',
        !level.isFree && el('div', { class: 'finish-stars', role: 'img', 'aria-label': `${count} of 3 stars` }, [0, 1, 2].map((i) => el('i', { class: i < count ? 'is-won' : '', style: `--i:${i}` }, icon('star')))),
        el('h2', {}, level.isFree ? 'It works!' : count === 3 ? 'Perfect bridge!' : 'The train made it!'),
        !level.isFree && el('ul', {},
          line(true, 'The bridge holds'),
          line(over <= 0, over <= 0 ? `Inside the budget: ${money(check.cost)}${best < check.cost ? ` (your best: ${money(best)})` : ''}` : `${money(over)} over the budget. Swap green beams for something cheaper`),
          line(check.sag <= sagLimit(level), check.sag <= sagLimit(level) ? 'Stiff: the road hardly sags' : 'The road sags too far. Build taller, or use stiffer beams')),
        level.learn && el('div', { class: 'finish-learn' }, bix(), el('p', {}, el('strong', {}, 'Did you know? '), level.learn)),
        el('div', { class: 'chips' }, buttons));
    },
    lost({ title, text, buttons }) {
      show('bad', el('h2', {}, title), el('p', {}, text), el('div', { class: 'chips' }, buttons));
    },
    gift(name, about, kind, facts, onDone) {
      show('gift', el('p', { class: 'finish-kicker' }, 'New material!'), el('div', { class: 'gift-swatch', style: `background:${SWATCHES[kind]}` }), el('h2', {}, name), el('p', {}, about),
        el('div', { class: 'gift-bars' }, facts.map(([label, value]) => el('div', {}, el('span', {}, label), el('div', { class: 'gift-bar', role: 'img', 'aria-label': `${Math.round(value * 5)} of 5` }, el('i', { style: `width:${Math.max(3, value * 100)}%` }))))),
        el('div', { class: 'chips' }, button('Let’s build!', onDone, { class: 'chip primary' })));
    },
  };
}
