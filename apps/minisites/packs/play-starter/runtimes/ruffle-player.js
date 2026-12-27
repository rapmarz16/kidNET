import { loadScript, startPlayer } from './runtime.js';

/** Engine: the files of the `@ruffle-rs/ruffle` package. */
const ENGINE = 'engines/ruffle/';

startPlayer({
  name: 'Flash',
  engine: `${ENGINE}ruffle.js`,
  extension: '.swf',
  async launch(stage, cart) {
    window.RufflePlayer = window.RufflePlayer ?? {};
    window.RufflePlayer.config = {
      publicPath: new URL(ENGINE, location.href).href,
      polyfills: false,
      autoplay: 'on',
      unmuteOverlay: 'hidden',
      splashScreen: false,
      letterbox: 'on',
      // Old games may try to open their makers' websites, which cannot work here.
      allowNetworking: 'none',
      openUrlMode: 'deny',
      allowScriptAccess: false,
      upgradeToHttps: false,
    };
    await loadScript(`${ENGINE}ruffle.js`);
    const player = window.RufflePlayer.newest().createPlayer();
    player.className = 'engine';
    stage.append(player);
    await player.ruffle().load({ url: cart });
    player.focus();
  },
});
