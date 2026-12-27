import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootstrapSchema, childSessionSchema, setupResultSchema } from '@kidnet/shared';
import BetterSqlite3 from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashSecret, verifySecret } from '../src/auth/hashing.js';
import { loadSecretKey } from '../src/auth/secret-key.js';
import { loadConfig } from '../src/config/index.js';
import { ADA, BEN, Browser, MAC, PASSCODE, PIN, household } from './family.js';
import { onCleanup, simApp, tempDir, testApp } from './helpers.js';

const KID_LOGIN = '/api/auth/kid/login';
const PARENT_LOGIN = '/api/auth/parent/login';
const RESET = '/api/auth/parent/reset-passcode';

describe('secret hashing', () => {
  it('uses salted scrypt in the documented format', async () => {
    const [first, second] = await Promise.all([hashSecret('1234'), hashSecret('1234')]);
    expect(first).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(first).not.toBe(second);
    expect(await verifySecret('1234', first)).toBe(true);
    expect(await verifySecret('1235', first)).toBe(false);
  });

  it.each(['', 'plain', 'scrypt$16384$8$1$$', 'scrypt$3$8$1$00$00', 'bcrypt$1$1$1$00$00'])(
    'never matches the malformed hash "%s"',
    async (stored) => {
      expect(await verifySecret('', stored)).toBe(false);
      expect(await verifySecret('1234', stored)).toBe(false);
    },
  );
});

describe('secret key', () => {
  it('is created once, reused, and replaced when truncated', () => {
    const path = join(tempDir(), 'nested', 'secret.key');
    const key = loadSecretKey(path);
    expect(key).toHaveLength(32);
    expect(loadSecretKey(path)).toEqual(key);
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600);
    writeFileSync(path, 'short');
    expect(loadSecretKey(path)).toHaveLength(32);
    expect(readFileSync(path)).toHaveLength(32);
  });
});

describe('configuration', () => {
  it('uses appliance paths on Linux only, never with the simulator', () => {
    const pi = loadConfig({ KIDNET_DB_PATH: '/var/lib/kidnet/kidnet.db' }, 'linux');
    expect(pi.resetPinFile).toBe('/boot/firmware/KIDNET_RESET_PIN');
    expect(pi.secretKeyPath.replaceAll('\\', '/')).toMatch(/\/var\/lib\/kidnet\/secret\.key$/);
    expect(loadConfig({ KIDNET_DEV_SIM: '1' }, 'linux').resetPinFile).toBeNull();
    expect(loadConfig({}, 'win32').resetPinFile).toBeNull();
  });
});

describe('first-boot setup', () => {
  it('starts empty, then creates the family once and signs the parent in', async () => {
    const app = await simApp();
    const fresh = new Browser(app, MAC.ipad);
    expect(bootstrapSchema.parse((await fresh.get('/api/bootstrap')).json())).toMatchObject({
      setupCompleted: false, passcodeResetRequired: false, profilesPublic: [], timezone: 'UTC',
      unknownDevicePolicy: 'pin_only', device: { approvalStatus: 'approved', bindingMode: 'none' },
    });

    const { parent, setup } = await household(app, [
      { name: 'Tiny', avatarKey: 'cat', birthYear: 2021, pin: '0000' },
      { name: 'Teen', avatarKey: 'bat', ageTier: 4, pin: '0000', dailyQuotaWeekendMinutes: 10 },
    ]);
    expect(setupResultSchema.parse(setup).clockApplied).toBe(true);
    const { profiles } = (await parent.get('/api/admin/profiles')).json();
    expect(profiles).toMatchObject([
      { name: 'Tiny', ageTier: 1, accessLevel: 'guided', dailyQuotaWeekdayMinutes: 30, dailyQuotaWeekendMinutes: 45 },
      { name: 'Teen', ageTier: 4, accessLevel: 'expanded', dailyQuotaWeekdayMinutes: 120, dailyQuotaWeekendMinutes: 10 },
    ]);
    expect(JSON.stringify(profiles)).not.toMatch(/scrypt|hash/i);
    expect((await fresh.get('/api/bootstrap')).json()).toMatchObject({ setupCompleted: true, profilesPublic: [{ name: 'Tiny' }, { name: 'Teen' }] });
    expect(await fresh.outcome('POST', '/api/setup/complete', {})).toEqual([409, 'setup_already_completed']);
  });

  it('lets only one of two simultaneous setups win without letting the loser mutate the clock', async () => {
    const dir = tempDir();
    const calls: string[] = [];
    const clockSync = {
      async setTime(time: Date) {
        calls.push(time.toISOString());
        await new Promise((resolve) => setTimeout(resolve, 25));
      },
    };
    const app = await buildApp(
      loadConfig({ KIDNET_DEV_SIM: '1', KIDNET_DB_PATH: join(dir, 'kidnet.db') }),
      { clockSync },
    );
    onCleanup(() => app.close());

    const first = {
      passcode: PASSCODE,
      ssid: 'KidNet',
      timezone: 'UTC',
      isoTime: '2026-07-15T12:00:00.000Z',
      profiles: [ADA],
    };
    const second = { ...first, isoTime: '2028-01-01T00:00:00.000Z' };
    const responses = await Promise.all([
      new Browser(app, MAC.parent).post('/api/setup/complete', first),
      new Browser(app, MAC.ipad).post('/api/setup/complete', second),
    ]);
    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409]);
    expect(calls).toHaveLength(1);
    expect((await new Browser(app, MAC.ipad).get('/api/bootstrap')).json().profilesPublic).toHaveLength(1);
  });

  it.each([
    { passcode: '12345' },
    { timezone: 'Mars/Olympus' },
    { timezone: '+05:00' },
    { ssid: 'x'.repeat(33) },
    { ssid: 'é'.repeat(17) },
    { profiles: [{ ...ADA, pin: '12345' }] },
    { profiles: [{ name: 'No age', avatarKey: 'fox', pin: PIN }] },
  ])('rejects %j and changes nothing', async (bad) => {
    const app = await simApp();
    const browser = new Browser(app, MAC.parent);
    const payload = { passcode: PASSCODE, ssid: 'KidNet', timezone: 'UTC', profiles: [ADA], ...bad };
    expect(await browser.outcome('POST', '/api/setup/complete', payload)).toEqual([400, 'bad_request']);
    expect((await browser.get('/api/bootstrap')).json().setupCompleted).toBe(false);
  });
});

describe('sessions and cookies', () => {
  it('stores only a token hash, behind an HTTP-only signed cookie', async () => {
    const dir = tempDir();
    const app = await testApp({ KIDNET_DEV_SIM: '1', KIDNET_DB_PATH: join(dir, 'kidnet.db') });
    const { browser, ada } = await household(app);
    const ipad = browser(MAC.ipad);
    const login = await ipad.post(KID_LOGIN, { profileId: ada, pin: PIN });
    const header = String(login.headers['set-cookie']);
    expect(header).toMatch(/^kidnet_session=[\w-]{43}\.[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=43200$/);
    const token = /=([\w-]+)\./.exec(header)![1]!;
    const db = new BetterSqlite3(join(dir, 'kidnet.db'), { readonly: true });
    onCleanup(() => db.close());
    const sessions = JSON.stringify(db.prepare('SELECT * FROM sessions').all());
    expect(sessions).toContain('"role":"child"');
    expect(sessions).not.toContain(token);
  });

  it('rejects tampered, unsigned and foreign cookies', async () => {
    const { signIn, ada } = await household();
    const child = await signIn(MAC.ipad, ada);
    const valid = child.cookie!;
    const [token, signature] = valid.slice('kidnet_session='.length).split('.') as [string, string];
    const flip = (text: string) => (text[0] === 'A' ? 'B' : 'A') + text.slice(1);
    for (const value of [`${flip(token)}.${signature}`, `${token}.${flip(signature)}`, token, `${token}.`, '']) {
      child.cookie = `kidnet_session=${value}`;
      expect(await child.outcome('GET', '/api/session/me')).toEqual([401, 'unauthenticated']);
    }
    child.cookie = `other=1; ${valid}`;
    await child.me();
    // Correctly signed by a different appliance.
    const other = await household();
    child.cookie = (await other.signIn(MAC.ipad, other.ada)).cookie;
    expect(await child.outcome('GET', '/api/session/me')).toEqual([401, 'unauthenticated']);
  });

  it('expires a parent after 15 idle minutes, counted from the last request', async () => {
    const { parent, advance } = await household();
    for (let i = 0; i < 3; i++) {
      await advance(14 * 60);
      expect((await parent.get('/api/admin/overview')).statusCode).toBe(200);
    }
    await advance(15 * 60 + 1);
    expect(await parent.outcome('GET', '/api/admin/overview')).toEqual([401, 'unauthenticated']);
  });

  it('expires a child after 12 hours', async () => {
    const { signIn, ada, advance } = await household();
    const child = await signIn(MAC.ipad, ada);
    await advance(12 * 3600 - 60);
    await child.me();
    await advance(61);
    expect(await child.outcome('GET', '/api/session/me')).toEqual([401, 'unauthenticated']);
  });

  it('ends the old session on logout and when someone else signs in', async () => {
    const { signIn, parent, ada, ben } = await household();
    const child = await signIn(MAC.ipad, ada);
    const adaCookie = child.cookie;
    await child.post(KID_LOGIN, { profileId: ben, pin: BEN.pin });
    expect((await child.me()).profile.name).toBe('Ben');
    const benCookie = child.cookie;
    child.cookie = adaCookie;
    expect((await child.get('/api/session/me')).statusCode).toBe(401);
    child.cookie = benCookie;
    const logout = await child.post('/api/auth/logout');
    expect(logout.headers['set-cookie']).toContain('Max-Age=0');
    child.cookie = benCookie;
    expect((await child.get('/api/session/me')).statusCode).toBe(401);
    expect((await parent.get('/api/admin/overview')).json().children).toMatchObject([
      { isSignedIn: false }, { isSignedIn: false },
    ]);
  });

  it('separates the two roles', async () => {
    const { parent, signIn, browser, ada } = await household();
    const child = await signIn(MAC.ipad, ada);
    const admin: Array<['GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', string]> = [
      ['GET', '/overview'], ['GET', '/profiles'], ['POST', '/profiles'], ['PUT', `/profiles/${ada}`],
      ['DELETE', `/profiles/${ada}`], ['POST', `/profiles/${ada}/pause`], ['POST', `/profiles/${ada}/resume`],
      ['POST', '/pause-all'], ['POST', `/profiles/${ada}/bonus`], ['POST', `/profiles/${ada}/bedtime-override`],
      ['GET', '/devices'], ['PATCH', '/devices'], ['PATCH', '/devices/policy'], ['PUT', '/overrides'],
      ['DELETE', '/overrides'], ['POST', '/system/clock'], ['GET', '/audit'],
    ];
    for (const [method, path] of admin) {
      expect(await child.outcome(method, `/api/admin${path}`), path).toEqual([403, 'caregiver_required']);
      expect(await browser(MAC.visitor).outcome(method, `/api/admin${path}`), path).toEqual([401, 'unauthenticated']);
    }
    expect(await parent.outcome('GET', '/api/session/me')).toEqual([403, 'child_required']);
  });
});

describe('brute-force lockout', () => {
  it('locks PIN entry for 60 s per device and profile after 5 wrong tries', async () => {
    const { browser, ada, advance } = await household();
    const ipad = browser(MAC.ipad);
    const guess = (pin: string, profileId = ada) => ipad.outcome('POST', KID_LOGIN, { profileId, pin });
    for (let i = 0; i < 5; i++) expect(await guess('9999')).toEqual([401, 'invalid_pin']);
    const locked = await ipad.post(KID_LOGIN, { profileId: ada, pin: PIN });
    expect([locked.statusCode, locked.json().error.code]).toEqual([429, 'rate_limited']);
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(50);
    expect((await browser(MAC.tablet).post(KID_LOGIN, { profileId: ada, pin: PIN })).statusCode).toBe(200);

    // Moving only the wall clock forward does not shorten it.
    await ipad.post('/api/dev/sim/clock', { offsetMs: 365 * 86_400_000 });
    expect(await guess(PIN)).toEqual([429, 'rate_limited']);
    await advance(61);
    expect(await guess('9999')).toEqual([401, 'invalid_pin']); // a fresh set of tries
    expect((await ipad.post(KID_LOGIN, { profileId: ada, pin: PIN })).statusCode).toBe(200);
  });

  it('isolates sibling PIN lockouts on a shared device', async () => {
    const { browser, ada, ben } = await household();
    const ipad = browser(MAC.ipad);

    // 4 wrong guesses against Ada, then Ben signs into his own profile on the same device.
    for (let i = 0; i < 4; i++) {
      expect(await ipad.outcome('POST', KID_LOGIN, { profileId: ada, pin: '9999' })).toEqual([401, 'invalid_pin']);
    }
    expect((await ipad.post(KID_LOGIN, { profileId: ben, pin: BEN.pin })).statusCode).toBe(200);

    // Ben's login must NOT reset the attempt counter against Ada; the 5th wrong guess locks Ada.
    expect(await ipad.outcome('POST', KID_LOGIN, { profileId: ada, pin: '9999' })).toEqual([401, 'invalid_pin']);
    expect(await ipad.outcome('POST', KID_LOGIN, { profileId: ada, pin: PIN })).toEqual([429, 'rate_limited']);

    // Locking Ada must NOT block Ben from signing in on the same shared device.
    expect((await ipad.post(KID_LOGIN, { profileId: ben, pin: BEN.pin })).statusCode).toBe(200);
  });

  it('starts over after a success', async () => {
    const { browser, ada } = await household();
    const ipad = browser(MAC.ipad);
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) await ipad.post(KID_LOGIN, { profileId: ada, pin: '9999' });
      expect((await ipad.post(KID_LOGIN, { profileId: ada, pin: PIN })).statusCode).toBe(200);
    }
  });

  it('does not let parallel guesses past the limit', async () => {
    const { browser, ada } = await household();
    const ipad = browser(MAC.ipad);
    const codes = await Promise.all(
      Array.from({ length: 12 }, async () => (await ipad.post(KID_LOGIN, { profileId: ada, pin: '9999' })).statusCode),
    );
    expect(codes.filter((code) => code === 401)).toHaveLength(5);
    expect(codes.filter((code) => code === 429)).toHaveLength(7);
  });

  it('locks the parent passcode for 5 minutes and records it', async () => {
    const { browser, parent, advance } = await household();
    const ipad = browser(MAC.ipad);
    for (let i = 0; i < 5; i++) {
      expect(await ipad.outcome('POST', PARENT_LOGIN, { passcode: 'nope' })).toEqual([401, 'invalid_passcode']);
    }
    await advance(4 * 60);
    expect(await ipad.outcome('POST', PARENT_LOGIN, { passcode: PASSCODE })).toEqual([429, 'rate_limited']);
    await advance(61);
    expect((await ipad.post(PARENT_LOGIN, { passcode: PASSCODE })).statusCode).toBe(200);
    const { entries } = (await parent.get('/api/admin/audit')).json();
    expect(entries.filter((entry: { action: string }) => entry.action === 'parent_login_lockout')).toMatchObject([
      { actorRole: 'system', detail: { mac: MAC.ipad } },
    ]);
    expect(JSON.stringify(entries)).not.toContain('nope');
  });
});

describe('device binding and approval', () => {
  const bind = async (family: Awaited<ReturnType<typeof household>>, mac: string, bindingMode: string) => {
    await family.browser(mac).get('/api/bootstrap');
    const { devices } = (await family.parent.get('/api/admin/devices')).json();
    const { id } = devices.find((device: { macAddress: string }) => device.macAddress === mac);
    const response = await family.parent.request('PATCH', '/api/admin/devices', { id, boundProfileId: family.ada, bindingMode });
    expect(response.statusCode, response.body).toBe(200);
    return id as string;
  };

  it('auto_login needs no PIN, and admits nobody else', async () => {
    const family = await household();
    await bind(family, MAC.tablet, 'auto_login');
    const tablet = family.browser(MAC.tablet);
    expect((await tablet.get('/api/bootstrap')).json()).toMatchObject({
      boundProfile: { name: 'Ada' }, profilesPublic: [{ name: 'Ada' }], device: { bindingMode: 'auto_login' },
    });
    const login = await tablet.post(KID_LOGIN);
    expect(childSessionSchema.parse(login.json()).profile.name).toBe('Ada');
    expect(await tablet.outcome('POST', KID_LOGIN, { profileId: family.ben, pin: BEN.pin })).toEqual([403, 'device_bound']);
  });

  it('pin_locked admits only the bound child, with their PIN', async () => {
    const family = await household();
    const { ada, ben, browser } = family;
    await bind(family, MAC.tablet, 'pin_locked');
    const tablet = browser(MAC.tablet);
    expect((await tablet.get('/api/bootstrap')).json().profilesPublic).toMatchObject([{ id: ada }]);
    expect(await tablet.outcome('POST', KID_LOGIN, { profileId: ada })).toEqual([400, 'pin_required']);
    expect(await tablet.outcome('POST', KID_LOGIN, { profileId: ada, pin: '9999' })).toEqual([401, 'invalid_pin']);
    expect(await tablet.outcome('POST', KID_LOGIN, { profileId: ben, pin: BEN.pin })).toEqual([403, 'device_bound']);
    expect((await tablet.post(KID_LOGIN, { profileId: ada, pin: PIN })).statusCode).toBe(200);
    // A new random MAC falls back to the ordinary picker.
    expect((await browser(MAC.visitor).get('/api/bootstrap')).json().profilesPublic).toHaveLength(2);
  });

  it('approval_required holds new devices behind a stable pairing code, but not parents', async () => {
    const { parent, browser, ada } = await household();
    await parent.request('PATCH', '/api/admin/devices/policy', { unknownDevicePolicy: 'approval_required' });
    const visitor = browser(MAC.visitor);
    const first = (await visitor.get('/api/bootstrap')).json();
    expect(first).toMatchObject({ device: { approvalStatus: 'pending' }, profilesPublic: [] });
    expect(first.pairingCode).toMatch(/^[A-Z0-9]{4}$/);
    expect((await visitor.get('/api/bootstrap')).json().pairingCode).toBe(first.pairingCode);
    expect(await visitor.outcome('POST', KID_LOGIN, { profileId: ada, pin: PIN })).toEqual([403, 'device_pending']);

    expect((await visitor.post(PARENT_LOGIN, { passcode: PASSCODE })).statusCode).toBe(200);
    const { devices } = (await visitor.get('/api/admin/devices')).json();
    const pending = devices.find((device: { pairingCode: string }) => device.pairingCode === first.pairingCode);
    expect(pending).toMatchObject({ macAddress: MAC.visitor, hostnameHint: 'Visitor-Laptop' });
    await visitor.request('PATCH', '/api/admin/devices', { id: pending.id, approvalStatus: 'approved' });
    expect((await visitor.get('/api/bootstrap')).json()).toMatchObject({ pairingCode: null, device: { approvalStatus: 'approved' } });
    expect((await visitor.post(KID_LOGIN, { profileId: ada, pin: PIN })).statusCode).toBe(200);

    // A device with no known MAC could never be approved, so it is refused.
    const unknown = await visitor.app.inject({
      method: 'POST', url: KID_LOGIN, payload: { profileId: ada, pin: PIN }, headers: { 'x-kidnet-sim-ip': '10.42.0.199' },
    });
    expect(unknown.json().error.code).toBe('device_pending');
  });

  it('blocking a device signs it out and refuses children', async () => {
    const family = await household();
    const { signIn, parent, ada } = family;
    const id = await bind(family, MAC.tablet, 'pin_locked');
    const tablet = await signIn(MAC.tablet, ada);
    await parent.request('PATCH', '/api/admin/devices', { id, approvalStatus: 'blocked' });
    expect((await tablet.get('/api/session/me')).statusCode).toBe(401);
    expect(await tablet.outcome('POST', KID_LOGIN, { profileId: ada, pin: PIN })).toEqual([403, 'device_blocked']);
  });
});

describe('forgotten passcode', () => {
  /** Boots, sets up, and restarts the same appliance with the reset file in place. */
  async function recover() {
    const dir = tempDir();
    const resetFile = join(dir, 'KIDNET_RESET_PIN');
    const env = { KIDNET_DEV_SIM: '1', KIDNET_DB_PATH: join(dir, 'kidnet.db'), KIDNET_RESET_PIN_FILE: resetFile };
    const before = await testApp(env);
    const family = await household(before);
    const child = await family.signIn(MAC.ipad, family.ada);
    await before.close();
    const db = new BetterSqlite3(env.KIDNET_DB_PATH);
    onCleanup(() => db.close());
    return { env, resetFile, db, family, child };
  }

  it('clears only the passcode, then accepts one new passcode', async () => {
    const { env, resetFile, db, family } = await recover();
    const keep = () =>
      ['child_profiles', 'devices', 'content_packs', 'creations'].map((table) => db.prepare(`SELECT * FROM ${table}`).all());
    const kept = keep();
    writeFileSync(resetFile, '');
    const app = await testApp(env);
    expect(existsSync(resetFile)).toBe(false);
    expect(keep()).toEqual(kept);
    expect(db.prepare('SELECT passcode_hash FROM caregivers').pluck().all()).toEqual(['']);
    expect(db.prepare("SELECT count(*) FROM sessions WHERE role = 'caregiver'").pluck().get()).toBe(0);

    const parent = new Browser(app, MAC.parent);
    parent.cookie = family.parent.cookie;
    expect((await parent.get('/api/admin/overview')).statusCode).toBe(401);
    expect((await parent.get('/api/bootstrap')).json().passcodeResetRequired).toBe(true);
    expect(await parent.outcome('POST', PARENT_LOGIN, { passcode: PASSCODE })).toEqual([409, 'passcode_reset_required']);
    expect(await parent.outcome('POST', RESET, { passcode: 'short' })).toEqual([400, 'bad_request']);
    expect((await parent.post(RESET, { passcode: 'brand-new' })).statusCode).toBe(200);
    expect((await parent.get('/api/admin/profiles')).json().profiles).toHaveLength(2);
    expect(await parent.outcome('POST', RESET, { passcode: 'brand-new' })).toEqual([409, 'passcode_reset_not_required']);

    const again = new Browser(app, MAC.ipad);
    expect((await again.post(PARENT_LOGIN, { passcode: PASSCODE })).statusCode).toBe(401);
    expect((await again.post(PARENT_LOGIN, { passcode: 'brand-new' })).statusCode).toBe(200);
    const actions = db.prepare('SELECT action FROM audit_log ORDER BY id').pluck().all();
    expect(actions).toEqual(['setup_completed', 'physical_passcode_reset', 'passcode_recovered']);
  });

  it('does nothing without the file, or when the file cannot be deleted', async () => {
    const { env, db } = await recover();
    const hash = () => db.prepare('SELECT passcode_hash FROM caregivers').pluck().get();
    const original = hash();
    await (await testApp(env)).close();
    expect(hash()).toBe(original);
    // unlink() refuses a directory, which stands in for a read-only boot partition.
    const app = await testApp({ ...env, KIDNET_RESET_PIN_FILE: tempDir() });
    expect(hash()).toBe(original);
    expect((await app.inject('/api/bootstrap')).json().passcodeResetRequired).toBe(false);
  });

  it('revokes prior caregiver sessions on physical reset while preserving child sessions', async () => {
    // Use real wall time so neither session is expired when the restarted app runs revokeExpired().
    const dir = tempDir();
    const resetFile = join(dir, 'KIDNET_RESET_PIN');
    const env = { KIDNET_DEV_SIM: '1', KIDNET_DB_PATH: join(dir, 'kidnet.db'), KIDNET_RESET_PIN_FILE: resetFile };
    const before = await testApp(env);
    const parentBefore = new Browser(before, MAC.parent);
    const setupRes = await parentBefore.post('/api/setup/complete', {
      passcode: PASSCODE,
      ssid: 'KidNet',
      timezone: 'UTC',
      profiles: [ADA],
    });
    expect(setupRes.statusCode).toBe(200);
    const adaId = setupRes.json().profiles[0].id as string;
    const childBefore = new Browser(before, MAC.ipad);
    expect((await childBefore.post(KID_LOGIN, { profileId: adaId, pin: PIN })).statusCode).toBe(200);
    await before.close();

    const db = new BetterSqlite3(env.KIDNET_DB_PATH);
    onCleanup(() => db.close());
    expect(db.prepare("SELECT count(*) FROM sessions WHERE role = 'caregiver'").pluck().get()).toBe(1);
    expect(db.prepare("SELECT count(*) FROM sessions WHERE role = 'child'").pluck().get()).toBe(1);

    writeFileSync(resetFile, '');
    const app = await testApp(env);
    expect(db.prepare("SELECT count(*) FROM sessions WHERE role = 'caregiver'").pluck().get()).toBe(0);
    expect(db.prepare("SELECT count(*) FROM sessions WHERE role = 'child'").pluck().get()).toBe(1);

    const oldParent = new Browser(app, MAC.parent);
    oldParent.cookie = parentBefore.cookie;
    expect(await oldParent.outcome('GET', '/api/admin/overview')).toEqual([401, 'unauthenticated']);

    const existingChild = new Browser(app, MAC.ipad);
    existingChild.cookie = childBefore.cookie;
    expect((await existingChild.me()).profile.name).toBe('Ada');
  });

  it('denies caregiver sessions in requireCaregiver while passcode_reset_required is true', async () => {
    const dir = tempDir();
    const dbPath = join(dir, 'kidnet.db');
    const app = await testApp({ KIDNET_DEV_SIM: '1', KIDNET_DB_PATH: dbPath });
    const { parent } = await household(app);
    expect((await parent.get('/api/admin/overview')).statusCode).toBe(200);

    // Simulate a stale caregiver session somehow existing while a reset is pending.
    const db = new BetterSqlite3(dbPath);
    onCleanup(() => db.close());
    db.prepare("UPDATE system_config SET value_json = 'true' WHERE key = 'passcode_reset_required'").run();

    expect(await parent.outcome('GET', '/api/admin/overview')).toEqual([401, 'unauthenticated']);
    expect(db.prepare("SELECT count(*) FROM sessions WHERE role = 'caregiver'").pluck().get()).toBe(0);
  });

  it('is ignored before setup, apart from deleting the file', async () => {
    const dir = tempDir();
    const resetFile = join(dir, 'KIDNET_RESET_PIN');
    writeFileSync(resetFile, '');
    const app = await buildApp(loadConfig({ KIDNET_DB_PATH: join(dir, 'kidnet.db'), KIDNET_RESET_PIN_FILE: resetFile }));
    onCleanup(() => app.close());
    expect(existsSync(resetFile)).toBe(false);
    expect((await app.inject('/api/bootstrap')).json()).toMatchObject({ passcodeResetRequired: false, device: null });
    expect((await app.inject({ method: 'POST', url: RESET, payload: { passcode: 'brand-new' } })).statusCode).toBe(409);
  });
});
