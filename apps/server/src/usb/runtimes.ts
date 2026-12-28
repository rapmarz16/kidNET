import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { InputMode, ItemType } from '@kidnet/shared';
import { REPO_ROOT } from '../config/index.js';
import { ApiError } from '../errors.js';
import { escapeHtml } from '../html.js';
import { resolvePackFile, type ResolvedFile } from '../proxy/pack-files.js';
import { folderBytes } from '../storage.js';

export const BYO_EXTENSIONS = ['swf', 'sb3', 'tic', 'wasm'] as const;
export type ByoExtension = (typeof BYO_EXTENSIONS)[number];

interface Runtime {
  itemType: ItemType;
  genre: string;
  inputModes: readonly InputMode[];
  /** `<player>.html` and `<player>.js` in play-starter/runtimes. */
  player: string;
  /** Folder under `runtimes/engines`, and the file that shows it is installed. */
  engine: string;
  engineEntry: string;
}

export const RUNTIMES: Readonly<Record<ByoExtension, Runtime>> = {
  swf: {
    itemType: 'ruffle_swf', genre: 'retro_flash', inputModes: ['mouse', 'keyboard'],
    player: 'ruffle-player', engine: 'ruffle', engineEntry: 'ruffle.js',
  },
  sb3: {
    itemType: 'scratch_sb3', genre: 'coding', inputModes: ['touch', 'mouse', 'keyboard'],
    player: 'scratch-player', engine: 'turbowarp', engineEntry: 'embed.html',
  },
  tic: {
    itemType: 'tic80_cart', genre: 'arcade', inputModes: ['touch', 'keyboard'],
    player: 'tic80-player', engine: 'tic80', engineEntry: 'tic80.js',
  },
  wasm: {
    itemType: 'wasm4_cart', genre: 'arcade', inputModes: ['touch', 'keyboard'],
    player: 'wasm4-player', engine: 'wasm4', engineEntry: 'wasm4.js',
  },
};

/** Packs that come with KidNet. A USB drive can never replace these. */
export const SHIPPED_PACKS_DIR = join(REPO_ROOT, 'apps', 'minisites', 'packs');
/** Has the player shells for every kind of game file. */
const PLAYER_PACK = 'play-starter';
const SHARED_FILES = ['kidnet-base.css', 'kidnet-session.js'] as const;

/** The name every imported game file gets inside its own folder. */
export const cartName = (extension: ByoExtension) => `game.${extension}`;

async function shellSource(path: string): Promise<string> {
  try {
    return await readFile(join(SHIPPED_PACKS_DIR, PLAYER_PACK, path), 'utf8');
  } catch (error) {
    throw new ApiError(500, 'player_missing', 'The game players are not installed', { cause: error });
  }
}

/** Replaces text that must be there, so a change to the shells cannot silently break imports. */
function swap(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`The player shell no longer contains ${from}`);
  return text.replace(from, () => to);
}

/** A player script that loads its engine from `enginesUrl`, wherever the page itself is. */
async function playerScript(extension: ByoExtension, enginesUrl: string): Promise<string> {
  const source = await shellSource(`runtimes/${RUNTIMES[extension].player}.js`);
  return swap(source, "ENGINE = 'engines/", `ENGINE = '${enginesUrl}`);
}

/**
 * Where a player's engine is installed, or `null`. Engines run with the visitor's own session, so
 * they are only taken from the pack that ships with KidNet, never from one that came by USB.
 */
async function findEngine(packsDir: string, extension: ByoExtension): Promise<string | null> {
  const { engine, engineEntry } = RUNTIMES[extension];
  for (const root of [packsDir, SHIPPED_PACKS_DIR]) {
    const path = `runtimes/engines/${engine}`;
    try {
      await resolvePackFile(root, PLAYER_PACK, `${path}/${engineEntry}`);
      return join(root, PLAYER_PACK, path);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
    }
  }
  return null;
}

export async function engineBytes(packsDir: string, extension: ByoExtension): Promise<number> {
  const engine = await findEngine(packsDir, extension);
  return engine === null ? 0 : folderBytes(engine);
}

/** Writes the player shell that all games in one BYO pack share. */
export async function writePlayer(packDir: string, extension: ByoExtension): Promise<void> {
  const { player } = RUNTIMES[extension];
  await mkdir(join(packDir, 'runtimes'), { recursive: true });
  await mkdir(join(packDir, 'shared'), { recursive: true });
  // Pages live in `<slug>/`, beside `runtimes/`.
  await writeFile(
    join(packDir, 'runtimes', `${player}.js`),
    await playerScript(extension, '../runtimes/engines/'),
  );
  for (const name of ['runtime.css', 'runtime.js']) {
    await writeFile(join(packDir, 'runtimes', name), await shellSource(`runtimes/${name}`));
  }
  for (const name of SHARED_FILES) {
    await writeFile(join(packDir, 'shared', name), await shellSource(`shared/${name}`));
  }
}

/** Copies the engine into a BYO pack, because packs cannot load files from each other. */
export async function copyEngine(packsDir: string, packDir: string, extension: ByoExtension): Promise<void> {
  const engine = await findEngine(packsDir, extension);
  if (engine === null) return; // The shell then explains that the player is not installed yet.
  await cp(engine, join(packDir, 'runtimes', 'engines', RUNTIMES[extension].engine), {
    recursive: true,
    force: true,
  });
}

/** The page that opens one imported game. */
export async function gamePage(extension: ByoExtension, title: string): Promise<string> {
  const { player } = RUNTIMES[extension];
  let page = await shellSource(`runtimes/${player}.html`);
  page = swap(page, 'name="kidnet-title" content=""', `name="kidnet-title" content="${escapeHtml(title)}"`);
  page = swap(page, 'name="kidnet-cart" content=""', `name="kidnet-cart" content="${cartName(extension)}"`);
  page = swap(page, 'href="runtime.css"', 'href="../runtimes/runtime.css"');
  return swap(page, `src="${player}.js"`, `src="../runtimes/${player}.js"`);
}

// --- Testing a game before it is installed ---------------------------------------------

export const PREVIEW_ASSETS = '/api/admin/usb/preview-runtime/';

/**
 * Strict opaque-origin CSP for untrusted BYO preview pages.
 * `sandbox allow-scripts` omits `allow-same-origin`, so the preview runs in a unique opaque origin
 * with zero access to kid.net's DOM, storage, caregiver cookies, or network (`connect-src blob: data:`).
 */
export const PREVIEW_SHELL_CSP = [
  'sandbox allow-scripts',
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'unsafe-inline' blob:",
  'connect-src blob: data:',
  'img-src blob: data:',
  'media-src blob: data:',
  'font-src data: blob:',
  'worker-src blob:',
  'frame-src blob:',
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ');

/** Strict CSP for raw BYO bytes and preview runtime assets fetched by the caregiver UI. */
export const PREVIEW_DATA_CSP = "sandbox; default-src 'none'; frame-ancestors 'none'";

const PLAYER_NAMES: Readonly<Record<ByoExtension, string>> = {
  swf: 'Flash',
  sb3: 'Scratch',
  tic: 'TIC-80',
  wasm: 'WASM-4',
};

const query = (drive: string, path: string) =>
  `drive=${encodeURIComponent(drive)}&path=${encodeURIComponent(path)}`;

export const previewShellUrl = (extension: ByoExtension, drive: string, path: string) =>
  `/api/admin/usb/preview-shell/${extension}?${query(drive, path)}`;

/** Lists files inside an installed engine folder as forward-slash paths, or `[]` if not installed. */
async function listEngineFiles(packsDir: string, extension: ByoExtension): Promise<string[]> {
  const folder = await findEngine(packsDir, extension);
  if (folder === null) return [];
  const files: string[] = [];
  const walk = async (prefix: string): Promise<void> => {
    for (const entry of await readdir(join(folder, prefix), { withFileTypes: true })) {
      const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) await walk(rel);
      else if (entry.isFile()) files.push(rel);
    }
  };
  await walk('');
  return files.sort();
}

const escapeInline = (text: string, tag: 'style' | 'script') =>
  text.replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`);

/**
 * Self-contained opaque-origin preview page for testing an untrusted BYO file.
 * Receives the raw game ArrayBuffer (and any installed engine files) from the caregiver UI via
 * `postMessage` so it never needs `allow-same-origin`, caregiver cookies, or network access.
 */
export async function previewPage(packsDir: string, extension: ByoExtension, fileName: string): Promise<string> {
  const [baseCss, runtimeCss, engineFiles] = await Promise.all([
    shellSource('shared/kidnet-base.css'),
    shellSource('runtimes/runtime.css'),
    listEngineFiles(packsDir, extension),
  ]);
  const config = JSON.stringify({
    ext: extension,
    name: PLAYER_NAMES[extension],
    engine: RUNTIMES[extension].engine,
    engineEntry: RUNTIMES[extension].engineEntry,
    engineFiles,
    cartName: cartName(extension),
  });
  const bootScript = `(() => {
  const CONFIG = ${config};
  const stage = document.createElement('main');
  stage.className = 'player';
  document.body.append(stage);

  function notify(status, extra) {
    try {
      window.parent.postMessage({ type: 'kidnet-preview-status', status, ...extra }, '*');
    } catch {}
  }

  function card(heading, text) {
    const box = document.createElement('div');
    box.className = 'kn-card';
    box.setAttribute('role', 'status');
    const h2 = document.createElement('h2');
    h2.textContent = heading;
    const p = document.createElement('p');
    p.textContent = text;
    box.append(h2, p);
    stage.replaceChildren(box);
  }

  function missingRuntimeMessage() {
    return 'The ' + CONFIG.name + ' player is not installed yet';
  }

  function showMissingRuntime(bytesReceived) {
    const heading = missingRuntimeMessage();
    card(heading, 'This game can be imported now, but it will not run until the player is added.');
    notify('no-engine', { message: heading, bytesReceived });
  }

  function loadBlobScript(url) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Player script did not load'));
      document.head.append(script);
    });
  }

  async function launchGame(gameBuffer, gameMime, engineBlobs) {
    const gameBytes = new Uint8Array(gameBuffer);
    const blobUrl = (name) => engineBlobs.get(name) || null;
    if (CONFIG.ext === 'swf') {
      window.RufflePlayer = window.RufflePlayer || {};
      window.RufflePlayer.config = {
        polyfills: false,
        autoplay: 'on',
        unmuteOverlay: 'hidden',
        splashScreen: false,
        letterbox: 'on',
        allowNetworking: 'none',
        openUrlMode: 'deny',
        allowScriptAccess: false,
        upgradeToHttps: false,
      };
      const entryUrl = blobUrl(CONFIG.engineEntry);
      if (!entryUrl) throw new Error('Ruffle engine missing');
      await loadBlobScript(entryUrl);
      const player = window.RufflePlayer.newest().createPlayer();
      player.className = 'engine';
      stage.append(player);
      await player.ruffle().load({ data: gameBytes });
      player.focus();
      return;
    }
    if (CONFIG.ext === 'sb3') {
      const entryUrl = blobUrl(CONFIG.engineEntry);
      if (!entryUrl) throw new Error('Scratch engine missing');
      const cartUrl = URL.createObjectURL(new Blob([gameBytes], { type: gameMime || 'application/x.scratch.sb3' }));
      const frame = document.createElement('iframe');
      frame.className = 'engine';
      frame.title = 'Scratch project';
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.src = entryUrl + '#project_url=' + encodeURIComponent(cartUrl);
      stage.append(frame);
      frame.focus();
      return;
    }
    if (CONFIG.ext === 'tic') {
      const entryUrl = blobUrl(CONFIG.engineEntry);
      if (!entryUrl) throw new Error('TIC-80 engine missing');
      const canvas = document.createElement('canvas');
      canvas.id = 'canvas';
      canvas.className = 'engine';
      canvas.tabIndex = 0;
      canvas.style.imageRendering = 'pixelated';
      canvas.style.touchAction = 'none';
      canvas.addEventListener('contextmenu', (event) => event.preventDefault());
      canvas.addEventListener('pointerdown', () => canvas.focus());
      stage.append(canvas);
      window.Module = {
        canvas,
        arguments: ['/' + CONFIG.cartName],
        preRun: [() => { window.Module.FS.writeFile('/' + CONFIG.cartName, gameBytes); }],
        locateFile: (file) => blobUrl(file) || file,
      };
      await loadBlobScript(entryUrl);
      canvas.focus();
      return;
    }
    if (CONFIG.ext === 'wasm') {
      const entryUrl = blobUrl(CONFIG.engineEntry);
      if (!entryUrl) throw new Error('WASM-4 engine missing');
      const cssUrl = blobUrl('wasm4.css');
      if (cssUrl) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = cssUrl;
        document.head.append(link);
      }
      const cartUrl = URL.createObjectURL(new Blob([gameBytes], { type: 'application/wasm' }));
      await loadBlobScript(entryUrl);
      const app = document.createElement('wasm4-app');
      app.className = 'engine';
      app.setAttribute('cart', cartUrl);
      stage.append(app);
    }
  }

  let received = false;
  if (CONFIG.engineFiles.length === 0) {
    card(missingRuntimeMessage(), 'This game can be imported now, but it will not run until the player is added.');
  } else {
    card('Loading preview…', 'Preparing isolated sandbox.');
  }

  window.addEventListener('message', (event) => {
    if (received || event.source !== window.parent) return;
    const data = event.data;
    if (!data || data.type !== 'kidnet-preview-data' || !(data.buffer instanceof ArrayBuffer)) return;
    received = true;
    const bytesReceived = data.buffer.byteLength;
    if (CONFIG.engineFiles.length === 0) {
      showMissingRuntime(bytesReceived);
      return;
    }
    const engineBlobs = new Map();
    const files = Array.isArray(data.engineFiles) ? data.engineFiles : [];
    for (const entry of files) {
      if (entry && typeof entry.name === 'string' && entry.buffer instanceof ArrayBuffer) {
        engineBlobs.set(entry.name, URL.createObjectURL(new Blob([entry.buffer], { type: entry.contentType || 'application/octet-stream' })));
      }
    }
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'primary big';
    play.textContent = '▶ Test this game';
    play.addEventListener('click', async () => {
      stage.replaceChildren();
      try {
        await launchGame(data.buffer, data.contentType, engineBlobs);
      } catch (error) {
        console.error(error);
        const msg = 'This game did not start';
        card(msg, 'It may not work with the ' + CONFIG.name + ' player.');
        notify('error', { message: msg, bytesReceived });
      }
    });
    stage.replaceChildren(play);
    play.focus();
    notify('ready', { bytesReceived });
  });

  const pingReady = () => {
    if (received) return;
    try {
      window.parent.postMessage({
        type: 'kidnet-preview-ready',
        ext: CONFIG.ext,
        engine: CONFIG.engine,
        engineFiles: CONFIG.engineFiles,
      }, '*');
    } catch {}
  };
  pingReady();
  setTimeout(pingReady, 100);
})();`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>Test: ${escapeHtml(fileName)}</title>
    <style>${escapeInline(`${baseCss}\n${runtimeCss}`, 'style')}</style>
  </head>
  <body>
    <noscript>This player needs JavaScript.</noscript>
    <script>${escapeInline(bootScript, 'script')}</script>
  </body>
</html>
`;
}

/** A script or style for the preview page, or a file of an installed engine. */
export async function previewAsset(packsDir: string, path: string): Promise<string | ResolvedFile> {
  if (path === 'runtimes/runtime.css') return shellSource(path);
  if (SHARED_FILES.some((name) => path === `shared/${name}`)) return shellSource(path);
  for (const extension of BYO_EXTENSIONS) {
    const { player, engine } = RUNTIMES[extension];
    if (path === `runtimes/${player}.js`) {
      return playerScript(extension, `${PREVIEW_ASSETS}engines/`);
    }
    const prefix = `engines/${engine}/`;
    if (path.startsWith(prefix)) {
      const folder = await findEngine(packsDir, extension);
      if (folder !== null) return resolvePackFile(folder, '.', path.slice(prefix.length));
    }
  }
  throw new ApiError(404, 'not_found', 'That file is not part of the game players');
}
