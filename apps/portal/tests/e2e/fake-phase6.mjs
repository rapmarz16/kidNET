// A stand-in for the Phase 6 caregiver routes, following their shared contract. It remembers what it was sent.
const GB = 1024 ** 3;
const GAMES = ['swf', 'sb3', 'tic', 'wasm'];
const ITEM_TYPES = { swf: 'ruffle_swf', sb3: 'scratch_sb3', tic: 'tic80_cart', wasm: 'wasm4_cart' };
const file = (path, contentKind, sizeBytes) => ({
  name: path.split('/').at(-1), path, type: 'file', sizeBytes, contentKind,
});
const LONG_NAME = `games/${'a_very_long_flash_game_name_from_an_old_disk_'.repeat(3)}.swf`;
const FOLDERS = {
  '': [
    { name: 'games', path: 'games', type: 'directory', sizeBytes: 0, contentKind: null },
    file('nature.kidpack', 'kidpack', 5_000_000),
    file('readme.txt', null, 20),
    file('vikidia.zim', 'zim', 0.7 * GB),
  ],
  games: [
    file('games/cart.tic', 'tic', 64_000),
    file('games/classic.swf', 'swf', 900_000),
    file(LONG_NAME, 'swf', 1_200_000),
    file('games/maze.sb3', 'sb3', 3_000_000),
  ],
};

export function createFakePhase6() {
  const fake = { calls: [], untilMs: 0, ejected: false, backupText: null };
  const space = { freeBytes: 20 * GB, hasSpace: true, canInstall: true };

  const maintenance = () => {
    const remainingSeconds = Math.max(0, Math.ceil((fake.untilMs - Date.now()) / 1000));
    return {
      active: remainingSeconds > 0,
      untilIso: remainingSeconds > 0 ? new Date(fake.untilMs).toISOString() : null,
      remainingSeconds,
      ethInterface: 'eth0',
      ethLinkUp: true,
      wlanAirGapped: true,
    };
  };

  const inspect = ({ drive, path, allowPersonalNonCommercial = false }) => {
    if (path.endsWith('.kidpack')) {
      return {
        kind: 'kidpack', drive, path, sizeBytes: 5_000_000, requiredBytes: 9_000_000, ...space,
        canInstall: allowPersonalNonCommercial,
        pack: { slug: 'nature', title: 'Nature Pack', version: '1.2.0', license: 'CC-BY-NC-4.0', attribution: 'Nora Reed', itemCount: 1 },
        items: [{ slug: 'pond', title: 'Pond Life', wing: 'learn', type: 'minisite', minAge: 4, maxAge: 12, ageTiers: [1, 2, 3], licenseSpdx: 'CC-BY-NC-4.0' }],
        issues: [{
          severity: allowPersonalNonCommercial ? 'warning' : 'error',
          code: 'license_non_commercial',
          message: 'This license allows personal use only.',
          file: 'kidpack.json',
        }],
      };
    }
    if (path.endsWith('.zim')) {
      return {
        kind: 'zim', drive, path, sizeBytes: 0.7 * GB, requiredBytes: 0.7 * GB, ...space,
        suggestedZimId: 'vikidia', suggestedTitle: 'Vikidia', validMagic: true, issues: [],
      };
    }
    const found = (FOLDERS[path] ?? Object.values(FOLDERS).flat().filter((entry) => entry.path === path))
      .filter((entry) => GAMES.includes(entry.contentKind));
    return {
      kind: 'byo', drive, path, requiredBytes: 5_000_000, ...space,
      files: found.map((entry) => ({
        path: entry.path, name: entry.name, ext: entry.contentKind, itemType: ITEM_TYPES[entry.contentKind],
        sizeBytes: entry.sizeBytes, suggestedSlug: 'game', suggestedTitle: entry.name.split('.')[0],
        defaultInputModes: ['mouse', 'keyboard'], previewUrl: '',
      })),
    };
  };

  const routes = {
    'GET usb/drives': () => ({
      drives: [{ id: 'usb-1', label: 'FAMILY USB', mountPath: '/run/kidnet/usb/usb-1', simulated: true, ejected: fake.ejected }],
      storage: { packsFreeBytes: 20 * GB, packsTotalBytes: 58 * GB },
    }),
    'GET usb/browse': (_body, params) => {
      const path = params.get('path');
      return { drive: params.get('drive'), path, entries: FOLDERS[path] };
    },
    'POST usb/inspect': inspect,
    'POST usb/install/kidpack': () => ({ packId: 'p1', slug: 'nature', title: 'Nature Pack', itemCount: 1 }),
    'POST usb/install/zim': () => ({ packId: 'p2', slug: 'vikidia', zimId: 'vikidia', kiwixReloaded: true }),
    'POST usb/install/byo': ({ items }) => ({ packId: 'p3', slug: 'byo', installedCount: items.length, items: [] }),
    'POST usb/eject': ({ drive }) => {
      fake.ejected = true;
      return { ok: true, drive, ejected: true, commandRan: false };
    },
    'GET maintenance': maintenance,
    'POST maintenance/open': ({ minutes }) => {
      fake.untilMs = Date.now() + minutes * 60_000;
      return maintenance();
    },
    'POST maintenance/close': () => {
      fake.untilMs = 0;
      return maintenance();
    },
    'POST backup/restore': () => ({
      ok: true,
      restored: { profiles: 2, devices: 3, overrides: 1, favorites: 4, fridgeItems: 5, gazetteArticles: 6 },
    }),
    'GET system/health': () => ({
      uptimeSeconds: 5000, nodeVersion: 'v22.13.0', platform: 'linux', arch: 'arm64',
      memory: { rssBytes: 90_000_000, heapUsedBytes: 40_000_000, totalBytes: 4 * GB, freeBytes: 2.5 * GB },
      loadAvg: [0.4, 0.3, 0.2], cpuTempC: 54.6,
      storage: { dbBytes: 2_000_000, walBytes: 400_000, packsFreeBytes: 20 * GB, packsTotalBytes: 58 * GB, creationsBytes: 7_000_000 },
      wear: { walMode: true, journalMode: 'wal', heartbeatFlushSeconds: 30, tmpfsRunKidnet: true, nginxAccessLogOff: null, fridgeDragThrottled: true },
    }),
  };

  fake.answerApi = async (req, res, url) => {
    const route = url.pathname.replace('/api/admin/', '');
    if (url.pathname === '/api/admin/backup' && req.method === 'GET') {
      const names = ['profiles', 'devices', 'contentOverrides', 'favorites', 'fridgeItems', 'gazetteArticles', 'arcadeScores'];
      fake.backupText = JSON.stringify({
        schemaVersion: 1, exportedAt: '2026-03-01T10:00:00.000Z', kidnetDbSchemaVersion: 5, checksumSha256: 'ab'.repeat(32),
        data: { systemConfig: {}, ...Object.fromEntries(names.map((name) => [name, []])), profiles: [{}, {}] },
      }, null, 1);
      res.writeHead(200, {
        'content-type': 'application/json',
        'content-disposition': 'attachment; filename="kidnet-backup-2026-03-01.json"',
      }).end(fake.backupText);
      return true;
    }
    if (route.startsWith('usb/preview-shell/')) {
      fake.calls.push({ route, params: Object.fromEntries(url.searchParams) });
      res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Player</title><p>Player is running');
      return true;
    }
    const answer = routes[`${req.method} ${route}`];
    if (!answer) return false;
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = text === '' ? null : JSON.parse(text);
    if (req.method === 'POST') fake.calls.push({ route, body });
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer(body, url.searchParams)));
    return true;
  };
  /** The newest request to `route`. */
  fake.last = (route) => fake.calls.findLast((call) => call.route === route);
  return fake;
}
