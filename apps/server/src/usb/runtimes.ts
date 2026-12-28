import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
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

/** Stands in for runtimes/runtime.js, which needs a signed-in child and an installed game. */
const PREVIEW_RUNTIME = `import { el } from '../shared/kidnet-session.js';

const stage = el('main', { className: 'player' });
document.body.append(stage);

function card(heading, text) {
  stage.replaceChildren(
    el('div', { className: 'kn-card', role: 'status' }, el('h2', {}, heading), el('p', {}, text)),
  );
}

export function loadScript(src) {
  return new Promise((resolve, reject) => {
    document.head.append(el('script', { src, onload: resolve, onerror: () => reject(new Error(src + ' did not load')) }));
  });
}

export async function startPlayer({ name, engine, launch }) {
  const { ok } = await fetch(new URL(engine, location.href), { method: 'HEAD' }).catch(() => ({ ok: false }));
  if (!ok) {
    return card('The ' + name + ' player is not installed yet', 'This game can be imported now, but it will not run until the player is added.');
  }
  const cart = new URL(document.querySelector('meta[name="kidnet-cart"]').content, location.href).href;
  const play = el('button', {
    type: 'button',
    className: 'primary big',
    onclick: async () => {
      stage.replaceChildren();
      try {
        await launch(stage, cart);
      } catch (error) {
        console.error(error);
        card('This game did not start', 'It may not work with the ' + name + ' player.');
      }
    },
  }, '▶ Test this game');
  stage.replaceChildren(play);
  play.focus();
}
`;

const query = (drive: string, path: string) =>
  `drive=${encodeURIComponent(drive)}&path=${encodeURIComponent(path)}`;

export const previewShellUrl = (extension: ByoExtension, drive: string, path: string) =>
  `/api/admin/usb/preview-shell/${extension}?${query(drive, path)}`;

/** A page for the caregiver that runs a game straight from the USB drive. */
export function previewPage(extension: ByoExtension, drive: string, path: string): string {
  // TIC-80 only accepts an address that ends in its file extension.
  const cart = `/api/admin/usb/preview?${query(drive, path)}&as=${cartName(extension)}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>Test: ${escapeHtml(path.split('/').at(-1)!)}</title>
    <meta name="kidnet-cart" content="${escapeHtml(cart)}">
    <link rel="stylesheet" href="${PREVIEW_ASSETS}shared/kidnet-base.css">
    <link rel="stylesheet" href="${PREVIEW_ASSETS}runtimes/runtime.css">
    <script type="module" src="${PREVIEW_ASSETS}runtimes/${RUNTIMES[extension].player}.js"></script>
  </head>
  <body>
    <noscript>This player needs JavaScript.</noscript>
  </body>
</html>
`;
}

/** A script or style for the preview page, or a file of an installed engine. */
export async function previewAsset(packsDir: string, path: string): Promise<string | ResolvedFile> {
  if (path === 'runtimes/runtime.js') return PREVIEW_RUNTIME;
  if (path === 'runtimes/runtime.css') return shellSource(path);
  if (SHARED_FILES.some((name) => path === `shared/${name}`)) return shellSource(path);
  for (const extension of BYO_EXTENSIONS) {
    const { player, engine } = RUNTIMES[extension];
    if (path === `runtimes/${player}.js`) {
      const script = await playerScript(extension, `${PREVIEW_ASSETS}engines/`);
      // The preview address carries the drive and path in its query.
      return extension === 'tic'
        ? swap(script, 'new URL(cart).pathname', 'new URL(cart).pathname + new URL(cart).search')
        : script;
    }
    const prefix = `engines/${engine}/`;
    if (path.startsWith(prefix)) {
      const folder = await findEngine(packsDir, extension);
      if (folder !== null) return resolvePackFile(folder, '.', path.slice(prefix.length));
    }
  }
  throw new ApiError(404, 'not_found', 'That file is not part of the game players');
}
