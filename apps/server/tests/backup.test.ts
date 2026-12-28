import { existsSync } from 'node:fs';
import type { AuditEntry } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { mountTypeOf } from '../src/backup/health.js';
import { canonicalJson, checksumOf } from '../src/backup/schema.js';
import type { AppContext } from '../src/context.js';
import { addContent } from './content.js';
import { MAC, PASSCODE, household } from './family.js';
import { testApp } from './helpers.js';

const RESTORE = '/api/admin/backup/restore';

async function setup() {
  let ctx!: AppContext;
  const app = await testApp({ KIDNET_DEV_SIM: '1' }, { extraRoutes: (_app, context) => (ctx = context) });
  const home = await household(app);
  const { db } = ctx;
  addContent(db, 'game-one');
  const { parent, ada } = home;
  const now = '2026-07-15T12:00:00.000Z';
  db.prepare("INSERT INTO profile_content_overrides VALUES (?, 'game-one', 'block', 'too loud', ?)").run(ada, now);
  db.prepare("INSERT INTO profile_favorites VALUES (?, 'game-one', ?)").run(ada, now);
  db.prepare("INSERT INTO arcade_scores VALUES ('score', 'game-one', ?, 120, '{\"level\":3}', ?)").run(ada, now);
  db.prepare("INSERT INTO fridge_items VALUES ('note', ?, 'note', '{\"text\":\"Hi\",\"color\":\"blue\"}', 10, 20, 0, 1, ?)").run(ada, now);
  const backup = async () => (await parent.get('/api/admin/backup')).json();
  const actions = async () =>
    ((await parent.get('/api/admin/audit')).json().entries as AuditEntry[]).map((entry) => entry.action);
  const count = (table: string) => db.prepare(`SELECT count(*) FROM ${table}`).pluck().get();
  return { ...home, ctx, db, backup, actions, count };
}

describe('backup', () => {
  it('exports everything with a checksum, and no caregiver secrets', async () => {
    const { parent, ada, db, actions } = await setup();
    const response = await parent.get('/api/admin/backup');
    expect(response.headers['content-disposition']).toBe('attachment; filename="kidnet-backup-2026-07-15.json"');
    const backup = response.json();
    expect(Object.keys(backup)).toEqual(['schemaVersion', 'exportedAt', 'kidnetDbSchemaVersion', 'checksumSha256', 'data']);
    expect(backup).toMatchObject({ schemaVersion: 1, kidnetDbSchemaVersion: 2, checksumSha256: checksumOf(backup.data) });
    expect(Object.keys(backup.data)).toEqual([
      'systemConfig', 'profiles', 'devices', 'contentOverrides', 'favorites', 'fridgeItems', 'gazetteArticles', 'arcadeScores',
    ]);
    expect(backup.data.profiles).toHaveLength(2);
    expect(backup.data.contentOverrides).toEqual([
      { profileId: ada, contentId: 'game-one', contentSlug: 'game-one', decision: 'block', note: 'too loud', updatedAt: expect.any(String) },
    ]);
    expect(backup.data.arcadeScores[0]).toMatchObject({ score: 120, meta: { level: 3 } });

    const { passcode_hash: hash, id } = db.prepare('SELECT * FROM caregivers').get() as Record<string, string>;
    const token = db.prepare('SELECT token_hash FROM sessions').pluck().get() as string;
    for (const secret of [hash!, id!, token, PASSCODE, 'passcode']) expect(response.body).not.toContain(secret);
    expect(await actions()).toContain('backup_exported');
  });

  it('has the same checksum whatever order the keys are in', () => {
    expect(canonicalJson({ b: [{ d: 1, c: 2 }], a: null })).toBe('{"a":null,"b":[{"c":2,"d":1}]}');
    expect(checksumOf({ x: 1, y: { p: 1, q: 2 } })).toBe(checksumOf({ y: { q: 2, p: 1 }, x: 1 }));
  });

  it('restores everything, keeps the parent signed in and signs children out', async () => {
    const { parent, ada, ben, db, backup, actions, signIn, browser, count } = await setup();
    const child = await signIn(MAC.ipad, ada);
    const saved = await backup();

    await parent.request('PUT', `/api/admin/profiles/${ada}`, { name: 'Changed', pin: '9999' });
    await parent.request('DELETE', `/api/admin/profiles/${ben}`);
    const added = (await parent.post('/api/admin/profiles', { name: 'Cleo', avatarKey: 'cat', ageTier: 1, pin: '1111' })).json();
    db.exec("DELETE FROM profile_content_overrides; DELETE FROM profile_favorites; DELETE FROM fridge_items; DELETE FROM arcade_scores; DELETE FROM gazette_articles; DELETE FROM devices WHERE id NOT IN (SELECT device_id FROM sessions WHERE device_id IS NOT NULL)");
    db.prepare("INSERT INTO profile_content_overrides VALUES (?, 'game-one', 'allow', NULL, 'now')").run(ada);
    const passcode = db.prepare('SELECT passcode_hash FROM caregivers').pluck().get();

    const response = await parent.post(RESTORE, saved);
    expect(response.json()).toEqual({
      ok: true,
      restored: {
        profiles: 2, devices: saved.data.devices.length, overrides: 1, favorites: 1, fridgeItems: 1,
        gazetteArticles: saved.data.gazetteArticles.length,
      },
    });
    expect((await child.get('/api/session/me')).statusCode).toBe(401);
    expect(db.prepare('SELECT passcode_hash FROM caregivers').pluck().get()).toBe(passcode);
    expect(await actions()).toContain('backup_restored');

    const profiles = (await parent.get('/api/admin/profiles')).json().profiles as Array<{ id: string; name: string }>;
    expect(profiles.map(({ name }) => name).sort()).toEqual(['Ada', 'Ben', 'Cleo']);
    expect(profiles.some(({ id }) => id === added.id)).toBe(true);
    expect(db.prepare('SELECT decision FROM profile_content_overrides').pluck().all()).toEqual(['block']);
    expect(count('arcade_scores')).toBe(1);
    // The old PIN works again.
    expect((await browser(MAC.ipad).post('/api/auth/kid/login', { profileId: ada, pin: '1234' })).statusCode).toBe(200);
    expect((await parent.get('/api/admin/overview')).statusCode).toBe(200);
    // Restoring twice changes nothing more, and a new export equals the old one for what it held.
    expect((await parent.post(RESTORE, saved)).statusCode).toBe(200);
    const after = await backup();
    expect(after.data.contentOverrides).toEqual(saved.data.contentOverrides);
    expect(after.data.fridgeItems).toEqual(saved.data.fridgeItems);
    expect(after.data.gazetteArticles).toEqual(saved.data.gazetteArticles);
  });

  it('moves to another KidNet, where ids differ and some packs are missing', async () => {
    const saved = await (await setup()).backup();
    const other = await setup();
    other.db.exec("DELETE FROM content_items; DELETE FROM fridge_items");
    addContent(other.db, 'other-id', { slug: 'game-one' });
    saved.data.favorites.push({ ...saved.data.favorites[0], contentId: 'gone', contentSlug: 'not-installed' });
    saved.data.fridgeItems.push({ ...saved.data.fridgeItems[0], id: 'pin', kind: 'creation_pin', payload: { creationId: 'gone', title: 'Lost' } });
    saved.checksumSha256 = checksumOf(saved.data);
    const { restored } = (await other.parent.post(RESTORE, saved)).json();
    expect(restored).toMatchObject({ profiles: 2, overrides: 1, favorites: 1, fridgeItems: 1 });
    expect(other.db.prepare('SELECT DISTINCT content_id FROM profile_favorites').pluck().all()).toEqual(['other-id']);
    expect(other.count('child_profiles')).toBe(4);
  });

  it('refuses damaged, foreign and invalid files without changing anything', async () => {
    const { parent, backup, signIn, ada, actions } = await setup();
    const child = await signIn(MAC.ipad, ada);
    const saved = await backup();
    const edited = (change: (copy: typeof saved) => void, resign = false) => {
      const copy = structuredClone(saved);
      change(copy);
      if (resign) copy.checksumSha256 = checksumOf(copy.data);
      return copy;
    };
    const cases: Array<[object, string]> = [
      [edited((copy) => (copy.data.profiles[0].name = 'Mallory')), 'backup_checksum_mismatch'],
      [edited((copy) => (copy.checksumSha256 = '0'.repeat(64))), 'backup_checksum_mismatch'],
      [edited((copy) => (copy.schemaVersion = 2)), 'backup_unsupported'],
      [edited((copy) => delete copy.data.devices, true), 'backup_invalid'],
      [edited((copy) => (copy.data.profiles[0].ageTier = 9), true), 'backup_invalid'],
      [edited((copy) => (copy.data.profiles[0].pinHash = 'plain'), true), 'backup_invalid'],
      [edited((copy) => (copy.data.fridgeItems[0].payload = { html: '<b>' }), true), 'invalid_payload'],
      [{ hello: 'world' }, 'backup_invalid'],
    ];
    for (const [body, code] of cases) expect(await parent.outcome('POST', RESTORE, body)).toEqual([400, code]);
    expect((await child.get('/api/session/me')).statusCode).toBe(200);
    expect((await backup()).data).toEqual(saved.data);
    expect(await actions()).not.toContain('backup_restored');
  });

  it('rolls everything back when the database refuses a row', async () => {
    const { parent, backup, db, actions } = await setup();
    const saved = await backup();
    db.exec("UPDATE child_profiles SET name = 'Now'; CREATE TRIGGER refuse BEFORE INSERT ON gazette_articles BEGIN SELECT RAISE(ABORT, 'no'); END");
    expect((await parent.post(RESTORE, saved)).statusCode).toBe(500);
    expect(db.prepare('SELECT DISTINCT name FROM child_profiles').pluck().all()).toEqual(['Now']);
    expect(await actions()).not.toContain('backup_restored');
  });

  it('accepts backups larger than Fastify’s 1 MiB default body limit', async () => {
    const { parent, backup } = await setup();
    const saved = await backup();
    const article = saved.data.gazetteArticles[0];
    for (let i = 0; i < 60; i++) saved.data.gazetteArticles.push({ ...article, id: `big-${i}`, bodyMd: 'x'.repeat(40_000) });
    saved.checksumSha256 = checksumOf(saved.data);
    expect(Buffer.byteLength(JSON.stringify(saved))).toBeGreaterThan(2 * 1024 * 1024);
    expect((await parent.post(RESTORE, saved)).statusCode).toBe(200);
  });

  it('is for caregivers only', async () => {
    const { signIn, ada, app } = await setup();
    const child = await signIn(MAC.ipad, ada);
    for (const url of ['/api/admin/backup', '/api/admin/system/health']) {
      expect((await child.get(url)).statusCode).toBe(403);
      expect((await app.inject(url)).statusCode).toBe(401);
    }
    expect((await child.post(RESTORE, {})).statusCode).toBe(403);
  });
});

describe('system health', () => {
  it('reports the state of the host', async () => {
    const { parent } = await setup();
    const health = (await parent.get('/api/admin/system/health')).json();
    const bytes = expect.any(Number);
    expect(health).toEqual({
      uptimeSeconds: bytes, nodeVersion: process.version, platform: process.platform, arch: process.arch,
      memory: { rssBytes: bytes, heapUsedBytes: bytes, totalBytes: bytes, freeBytes: bytes },
      loadAvg: [bytes, bytes, bytes],
      cpuTempC: existsSync('/sys/class/thermal/thermal_zone0/temp') ? bytes : null,
      storage: { dbBytes: bytes, walBytes: bytes, packsFreeBytes: bytes, packsTotalBytes: bytes, creationsBytes: 0 },
      wear: {
        walMode: true, journalMode: 'wal', heartbeatFlushSeconds: 30, fridgeDragThrottled: true,
        tmpfsRunKidnet: health.wear.tmpfsRunKidnet, nginxAccessLogOff: health.wear.nginxAccessLogOff,
      },
    });
    expect(health.storage.dbBytes).toBeGreaterThan(0);
    if (process.platform !== 'linux') expect(health.wear).toMatchObject({ tmpfsRunKidnet: null, nginxAccessLogOff: null });
  });

  it('finds the file system that holds a folder', () => {
    const mounts = '/dev/root / ext4 rw 0 0\ntmpfs /run tmpfs rw 0 0\n/dev/sda1 /run/kid vfat ro 0 0\n';
    expect(mountTypeOf(mounts, '/run/kidnet')).toBe('tmpfs');
    expect(mountTypeOf(mounts, '/srv/kidnet')).toBe('ext4');
    expect(mountTypeOf(`${mounts}/dev/sdb /run/kidnet ext4 rw 0 0\n`, '/run/kidnet')).toBe('ext4');
    expect(mountTypeOf('', '/run/kidnet')).toBeNull();
  });
});
