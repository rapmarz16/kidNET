import { el } from '../shared/kidnet-session.js';
import { startPlayer } from './runtime.js';

/** Engine: the build output of TurboWarp/scratch-gui, whose embed page is a complete player. */
const ENGINE = 'engines/turbowarp/embed.html';

startPlayer({
  name: 'Scratch',
  engine: ENGINE,
  extension: '.sb3',
  launch(stage, cart) {
    const page = new URL(ENGINE, location.href);
    page.searchParams.set('project_url', cart);
    page.searchParams.set('autoplay', '');
    const frame = el('iframe', { className: 'engine', title: 'Scratch project', src: page.href });
    stage.append(frame);
    frame.focus();
  },
});
