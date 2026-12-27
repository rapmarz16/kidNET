/**
 * Shared part of the player shells: Flash (Ruffle), Scratch (TurboWarp), TIC-80 and WASM-4.
 *
 * A shell shows one local game file with one locally installed engine. Neither ever comes from the
 * internet. The engines are too big to keep in this repository: tools/pack-builder harvests them
 * (see play-sources.lock.json) into `runtimes/engines/<name>/`. Until then a friendly card explains
 * what is missing.
 *
 * The game file is `?cart=<path>`, relative to the shell, or the path in `<meta name="kidnet-cart">`
 * when an importer writes its own copy of a shell. A copied `runtimes/` folder needs `shared/` beside it.
 */
import { appSlug, api, el, startSession } from '../shared/kidnet-session.js';

const stage = el('main', { className: 'player' });
document.body.append(stage);
const meta = (name) => document.querySelector(`meta[name="${name}"]`)?.content.trim() ?? '';
const params = new URLSearchParams(location.search);

const session = startSession({ title: params.get('title')?.slice(0, 48) || meta('kidnet-title') || document.title.split(' · ')[0] });
api('GET', `/api/arcade/scores/${appSlug}`).then(({ itemId }) => session.setItem(itemId), () => {});

function card(heading, text) {
  stage.replaceChildren(
    el('div', { className: 'kn-card', role: 'status' },
      el('p', { className: 'picture', 'aria-hidden': 'true' }, '🕹️'),
      el('h2', {}, heading),
      el('p', {}, text),
      el('a', { href: '/wing/play', className: 'kn-button' }, 'Find another game'),
    ),
  );
}

/** The game file's address, or `null` unless it is on KidNet, under `/apps/`, and of the right kind. */
export function cartUrl(extension) {
  const path = params.get('cart') ?? meta('kidnet-cart');
  if (!path) return null;
  let url;
  try {
    url = new URL(path, location.href);
  } catch {
    return null;
  }
  const isLocal = url.origin === location.origin && url.pathname.startsWith('/apps/');
  return isLocal && url.pathname.toLowerCase().endsWith(extension) ? url.href : null;
}

const exists = async (url) => {
  try {
    return (await fetch(url, { method: 'HEAD' })).ok;
  } catch {
    return false;
  }
};

export function loadScript(src) {
  return new Promise((resolve, reject) => {
    document.head.append(el('script', { src, onload: resolve, onerror: () => reject(new Error(`${src} did not load`)) }));
  });
}

/**
 * Checks that the engine and the game are here, waits for a tap (browsers need one before they play
 * sound), and then calls `launch(stage, cart)`.
 */
export async function startPlayer({ name, engine, extension, launch }) {
  if (!(await exists(new URL(engine, location.href)))) {
    return card(`The ${name} player is not installed yet`, 'A grown-up can add it with a content pack. There are plenty of other games to play!');
  }
  const cart = cartUrl(extension);
  if (!cart || !(await exists(cart))) {
    return card('There is no game in here', `The ${name} player is ready, but this page was opened without a game.`);
  }
  const play = el('button', {
    type: 'button',
    className: 'primary big',
    onclick: async () => {
      stage.replaceChildren();
      try {
        await launch(stage, cart);
      } catch (error) {
        console.error(error);
        card('This game did not start', 'Some older games do not work here. A grown-up can check it in Content Packs.');
      }
    },
  }, '▶ Play');
  stage.replaceChildren(play);
  play.focus();
}
