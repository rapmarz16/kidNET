import { el } from '../shared/kidnet-session.js';
import { loadScript, startPlayer } from './runtime.js';

/** Engine: tic80.js and tic80.wasm from the TIC-80 web build. */
const ENGINE = 'engines/tic80/';

startPlayer({
  name: 'TIC-80',
  engine: `${ENGINE}tic80.js`,
  extension: '.tic',
  async launch(stage, cart) {
    const canvas = el('canvas', { id: 'canvas', className: 'engine', tabIndex: 0, oncontextmenu: (event) => event.preventDefault() });
    canvas.style.imageRendering = 'pixelated';
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', () => canvas.focus());
    stage.append(canvas);
    window.Module = {
      canvas,
      // TIC-80 downloads a cartridge named by its first argument.
      arguments: [new URL(cart).pathname],
      locateFile: (file) => new URL(ENGINE + file, location.href).href,
    };
    await loadScript(`${ENGINE}tic80.js`);
    canvas.focus();
  },
});
