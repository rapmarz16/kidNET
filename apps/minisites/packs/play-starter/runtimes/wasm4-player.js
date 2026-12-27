import { el } from '../shared/kidnet-session.js';
import { loadScript, startPlayer } from './runtime.js';

/** Engine: wasm4.js and wasm4.css from `assets/runtime/slim` in the `wasm4` package. */
const ENGINE = 'engines/wasm4/';

startPlayer({
  name: 'WASM-4',
  engine: `${ENGINE}wasm4.js`,
  extension: '.wasm',
  async launch(stage, cart) {
    // The engine reads its cartridge from the page's own `url` parameter.
    const page = new URL(location.href);
    page.searchParams.set('url', cart);
    page.searchParams.set('disk-prefix', cart.split('/').at(-1));
    // Online play would need a server on the internet.
    page.searchParams.delete('netplay');
    history.replaceState(null, '', page);
    document.head.append(el('link', { rel: 'stylesheet', href: `${ENGINE}wasm4.css` }));
    await loadScript(`${ENGINE}wasm4.js`);
    const app = el('wasm4-app', { className: 'engine' });
    stage.append(app);
  },
});
