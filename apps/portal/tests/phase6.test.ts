import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailure, adminApi, orWhenMissing } from '../src/api.js';
import { auditLabel } from '../src/lib/board.js';
import {
  MAINTENANCE_MINUTES,
  MAX_BACKUP_BYTES,
  audienceProblem,
  audienceRules,
  backupContents,
  backupFileName,
  byoDrafts,
  byoInstallBody,
  byoProblem,
  defaultAudience,
  formatBytes,
  maintenanceSecondsLeft,
  mayHoldGames,
  parentFolder,
  previewShellUrl,
  readBackup,
  resolvePreviewShellUrl,
  selectedBytes,
  toggleInputMode,
  withTiers,
  type ByoFile,
  type MaintenanceStatus,
  type UsbBrowseEntry,
} from '../src/lib/phase6.js';
import { formatCountdown } from '../src/lib/time.js';

afterEach(() => vi.unstubAllGlobals());

it('formats sizes', () => {
  expect(
    [0, -5, NaN, 512, 1024, 12_600, 1024 ** 2 - 1, 3.5 * 1024 ** 2, 1024 ** 3 - 1, 28.1 * 1024 ** 3].map(formatBytes),
  ).toEqual(['0 B', '0 B', '0 B', '512 B', '1 KB', '12 KB', '1.0 MB', '3.5 MB', '1.0 GB', '28.1 GB']);
});

describe('the maintenance countdown', () => {
  const status: MaintenanceStatus = {
    active: true,
    untilIso: '2026-01-01T00:15:00Z',
    remainingSeconds: 900,
    ethInterface: 'eth0',
    ethLinkUp: true,
    wlanAirGapped: true,
  };
  const left = (now: number, change: Partial<MaintenanceStatus> = {}) =>
    maintenanceSecondsLeft({ status: { ...status, ...change }, receivedAt: 10_000 }, now);

  it('runs from when the answer arrived, whatever the two clocks say', () => {
    expect(formatCountdown(left(10_000))).toBe('15:00');
    expect(formatCountdown(left(71_000))).toBe('13:59');
    expect(formatCountdown(left(10_000, { remainingSeconds: 3600 }))).toBe('60:00');
  });
  it('never shows more than the server said', () => expect(left(4_000)).toBe(900));
  it('ends by itself', () => expect(left(10_000 + 901_000)).toBe(0));
  it('is zero when closed, unknown or missing', () => {
    expect(left(10_000, { active: false })).toBe(0);
    expect(maintenanceSecondsLeft(null, 0)).toBe(0);
    expect(maintenanceSecondsLeft({ status: null, receivedAt: 0 }, 0)).toBe(0);
  });
});

describe('browsing a drive', () => {
  const entry = (change: Partial<UsbBrowseEntry>): UsbBrowseEntry => ({
    name: 'x',
    path: 'x',
    type: 'file',
    sizeBytes: 1,
    contentKind: null,
    ...change,
  });
  it('finds the folder above', () => {
    expect(['a/b/c', 'a', ''].map(parentFolder)).toEqual(['a/b', '', '']);
  });
  it('offers to look for games only where there could be some', () => {
    expect(mayHoldGames([entry({}), entry({ contentKind: 'zim' })])).toBe(false);
    expect(mayHoldGames([entry({ contentKind: 'swf' })])).toBe(true);
    expect(mayHoldGames([entry({ type: 'directory' })])).toBe(true);
  });
  it('escapes preview paths and prefers valid server previewUrl', () => {
    expect(previewShellUrl('swf', { drive: 'usb-1', path: 'my games/a&b=c#1.swf' })).toBe(
      '/api/admin/usb/preview-shell/swf?drive=usb-1&path=my+games%2Fa%26b%3Dc%231.swf',
    );
    expect(
      resolvePreviewShellUrl(
        { ext: 'swf', path: 'a.swf', previewUrl: '/api/admin/usb/preview-shell/swf?drive=sda1&path=a.swf' },
        'sda1',
      ),
    ).toBe('/api/admin/usb/preview-shell/swf?drive=sda1&path=a.swf');
    expect(
      resolvePreviewShellUrl({ ext: 'swf', path: 'a.swf', previewUrl: 'javascript:alert(1)' }, 'sda1'),
    ).toBe('/api/admin/usb/preview-shell/swf?drive=sda1&path=a.swf');
  });
  it('matches the server and nginx 32 MiB backup upload limit and allowed maintenance durations', () => {
    expect(MAX_BACKUP_BYTES).toBe(32 * 1024 * 1024);
    expect(MAINTENANCE_MINUTES).toEqual([15, 30, 60]);
  });
});

describe('who an import is for', () => {
  it('moves the ages with the chosen tiers', () => {
    expect(withTiers(defaultAudience(), [3, 1])).toMatchObject({ ageTiers: [1, 3], minAge: '4', maxAge: '12' });
    expect(withTiers(defaultAudience(), [4])).toMatchObject({ minAge: '13', maxAge: '18' });
  });
  it('explains what is wrong', () => {
    expect(audienceProblem(defaultAudience())).toBeNull();
    expect(audienceProblem(withTiers(defaultAudience(), []))).toMatch(/age group/);
    for (const minAge of ['', '-1', '19', '7.5', 'x']) {
      expect(audienceProblem({ ...defaultAudience(), minAge })).toMatch(/whole numbers/);
    }
    expect(audienceProblem({ ...defaultAudience(), minAge: '12', maxAge: '9' })).toMatch(/youngest/);
  });
  it('becomes numbers', () => {
    expect(audienceRules(defaultAudience())).toEqual({
      minAge: 7,
      maxAge: 18,
      ageTiers: [2, 3, 4],
      accessLevelDefault: 'standard',
    });
  });
});

describe('importing your own games', () => {
  const file = (name: string, change: Partial<ByoFile> = {}): ByoFile => ({
    path: `games/${name}.swf`,
    name: `${name}.swf`,
    ext: 'swf',
    itemType: 'ruffle_swf',
    sizeBytes: 100,
    suggestedSlug: name,
    suggestedTitle: name,
    defaultInputModes: ['keyboard', 'mouse'],
    previewUrl: '',
    ...change,
  });
  const drafts = () => byoDrafts([file('maze'), file('duck')]);
  const audience = defaultAudience();

  it('starts with everything selected and the usual controls', () => {
    expect(drafts().map(({ selected, title, inputModes }) => ({ selected, title, inputModes }))).toEqual([
      { selected: true, title: 'maze', inputModes: ['mouse', 'keyboard'] },
      { selected: true, title: 'duck', inputModes: ['mouse', 'keyboard'] },
    ]);
  });
  it('switches one kind of control at a time', () => {
    expect(toggleInputMode(['keyboard'], 'touch', true)).toEqual(['touch', 'keyboard']);
    expect(toggleInputMode(['touch', 'keyboard'], 'keyboard', false)).toEqual(['touch']);
  });
  it('checks only what is selected', () => {
    const [maze, duck] = drafts() as [ReturnType<typeof drafts>[0], ReturnType<typeof drafts>[0]];
    expect(byoProblem([maze, duck], audience, 1000)).toBeNull();
    expect(byoProblem([{ ...maze, title: ' ' }, duck], audience, 1000)).toMatch(/maze\.swf a title/);
    expect(byoProblem([{ ...maze, inputModes: [] }, duck], audience, 1000)).toMatch(/how maze is played/);
    expect(byoProblem([maze, duck], audience, 150)).toMatch(/more space/);
    const off = { ...maze, title: '', inputModes: [], selected: false };
    expect(byoProblem([off, duck], audience, 150)).toBeNull();
    expect(selectedBytes([off, duck])).toBe(100);
    expect(byoProblem([off], audience, 1000)).toMatch(/at least one game/);
  });
  it('sends the selected games with the shared rules', () => {
    const [maze, duck] = drafts() as [ReturnType<typeof drafts>[0], ReturnType<typeof drafts>[0]];
    const chosen = [{ ...maze, title: ' The Maze ' }, { ...duck, selected: false }];
    const body = byoInstallBody('usb-1', chosen, audience, { wing: 'play', genre: ' puzzle ' });
    expect(body).toEqual({
      drive: 'usb-1',
      items: [
        {
          path: 'games/maze.swf',
          title: 'The Maze',
          wing: 'play',
          genre: 'puzzle',
          inputModes: ['mouse', 'keyboard'],
          minAge: 7,
          maxAge: 18,
          ageTiers: [2, 3, 4],
          accessLevelDefault: 'standard',
        },
      ],
    });
    expect(byoInstallBody('usb-1', chosen, audience, { wing: 'play', genre: ' ' }).items[0]).not.toHaveProperty('genre');
  });
});

describe('backup files', () => {
  const backup = {
    schemaVersion: 1,
    exportedAt: '2026-03-01T10:00:00.000Z',
    kidnetDbSchemaVersion: 5,
    checksumSha256: 'ab'.repeat(32),
    data: {
      systemConfig: {},
      profiles: [{}, {}],
      devices: [{}],
      contentOverrides: [],
      favorites: [],
      fridgeItems: [],
      gazetteArticles: [],
      arcadeScores: [],
    },
  };
  const problem = (value: unknown) => {
    const check = readBackup(typeof value === 'string' ? value : JSON.stringify(value));
    return check.ok ? null : check.problem;
  };

  it('accepts a whole backup and counts what it holds', () => {
    const check = readBackup(JSON.stringify(backup));
    expect(check).toEqual({ ok: true, backup });
    if (check.ok) expect(backupContents(check.backup).slice(0, 2)).toEqual([
      { label: 'Children', count: 2 },
      { label: 'Devices', count: 1 },
    ]);
  });
  it('refuses anything else, and says why', () => {
    expect(problem(JSON.stringify(backup).slice(0, -9))).toMatch(/cut short/);
    for (const other of [null, 7, [], {}, { schemaVersion: 1 }, { schemaVersion: 1, data: [] }]) {
      expect(problem(other)).toMatch(/not a KidNet backup/);
    }
    expect(problem({ ...backup, schemaVersion: 2 })).toMatch(/different version/);
    expect(problem({ ...backup, checksumSha256: 'nope' })).toMatch(/missing/);
    expect(problem({ ...backup, exportedAt: 'yesterday' })).toMatch(/missing/);
    expect(problem({ ...backup, data: { ...backup.data, profiles: undefined } })).toMatch(/missing/);
  });
  it('are named by the server, or by date', () => {
    const now = new Date('2026-03-01T10:00:00Z');
    expect(backupFileName('attachment; filename="kidnet-backup-2026-02-28.json"', now)).toBe(
      'kidnet-backup-2026-02-28.json',
    );
    for (const header of [null, 'attachment', 'attachment; filename="../../evil.json"']) {
      expect(backupFileName(header, now)).toBe('kidnet-backup-2026-03-01.json');
    }
  });
  it('download without a change to their text', async () => {
    const text = '{ "schemaVersion": 1,\n "data": {} }';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(text, { headers: { 'content-type': 'application/json' } })));
    expect(await (await adminApi.backup()).blob.text()).toBe(text);
  });
  it('are missing when the web server answers with the portal page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })),
    );
    await expect(adminApi.backup()).rejects.toMatchObject({ status: 404 });
  });
});

it('copes with a server that has none of the Phase 6 routes', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":{"code":"not_found","message":"No"}}', { status: 404 })));
  for (const call of [adminApi.usbDrives, adminApi.maintenance, adminApi.systemHealth]) {
    await expect(orWhenMissing<unknown, null>(call(), null)).resolves.toBeNull();
  }
  await expect(adminApi.backup()).rejects.toBeInstanceOf(ApiFailure);
});

it('names every Phase 6 action in the audit log', () => {
  const labels = [
    'usb_kidpack_installed',
    'usb_zim_installed',
    'usb_byo_installed',
    'usb_ejected',
    'maintenance_opened',
    'maintenance_closed',
    'backup_exported',
    'backup_restored',
  ].map(auditLabel);
  expect(labels).toEqual([
    'Installed a content pack from USB',
    'Installed an encyclopedia from USB',
    'Installed your own games from USB',
    'Ejected a USB drive',
    'Opened an Ethernet maintenance window',
    'Closed the Ethernet maintenance window',
    'Downloaded a backup',
    'Restored a backup',
  ]);
});
