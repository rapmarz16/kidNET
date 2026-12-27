import { join } from 'node:path';
import { auditPageSchema, familyBoardSchema, profileListSchema, type FamilyBoard } from '@kidnet/shared';
import BetterSqlite3 from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { commandClockSync } from '../src/admin/clock-sync.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/index.js';
import { addContent } from './content.js';
import { ADA, Browser, MAC, PASSCODE, PIN, WEDNESDAY_NOON, household } from './family.js';
import { onCleanup, simApp, tempDir, testApp } from './helpers.js';

const CLOCK = '/api/admin/system/clock';

describe('family board', () => {
  it('shows every child with live state', async () => {
    const { parent, signIn, ada } = await household();
    await signIn(MAC.ipad, ada);
    const board = familyBoardSchema.parse((await parent.get('/api/admin/overview')).json());
    expect(board).toMatchObject({
      children: [
        { profile: { name: 'Ada' }, isSignedIn: true, status: 'active', remainingTotalSeconds: 1200, currentWing: null },
        { profile: { name: 'Ben' }, isSignedIn: false, status: 'active', remainingTotalSeconds: 5400 },
      ],
      system: { timezone: 'UTC' },
    });
    expect(board.system.clockIso.slice(0, 16)).toBe('2026-07-15T12:00');
  });
});

describe('profiles', () => {
  it('creates, updates, resets a PIN and archives', async () => {
    const { parent, browser, signIn, ada } = await household();
    const created = await parent.post('/api/admin/profiles', { name: 'Cy', avatarKey: 'bee', birthYear: 2015, pin: '4321' });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ ageTier: 3, dailyQuotaWeekdayMinutes: 90 });

    const updated = await parent.request('PUT', `/api/admin/profiles/${ada}`, {
      pin: '8765', dyslexiaFont: true, enabledWings: ['learn'], schedule: { wed: [['08:00', '20:00']] },
      wingQuotas: { play: { minutes: 45 } },
    });
    expect(updated.json()).toMatchObject({
      name: 'Ada', dyslexiaFont: true, enabledWings: ['learn'], schedule: { wed: [['08:00', '20:00']] },
      wingQuotas: { play: { minutes: 45, exemptFromTotal: false } },
    });
    expect(await browser(MAC.ipad).outcome('POST', '/api/auth/kid/login', { profileId: ada, pin: PIN })).toEqual([401, 'invalid_pin']);
    const child = await signIn(MAC.ipad, ada, '8765');
    expect(await child.me()).toMatchObject({ accessibility: { dyslexiaFont: true } });

    const { devices } = (await parent.get('/api/admin/devices')).json();
    const ipad = devices.find((device: { macAddress: string }) => device.macAddress === MAC.ipad);
    await parent.request('PATCH', '/api/admin/devices', { id: ipad.id, boundProfileId: ada, bindingMode: 'auto_login' });
    expect((await parent.request('DELETE', `/api/admin/profiles/${ada}`)).statusCode).toBe(200);
    expect((await child.get('/api/session/me')).statusCode).toBe(401);
    expect((await child.get('/api/bootstrap')).json()).toMatchObject({ boundProfile: null, device: { bindingMode: 'none' } });
    const { profiles } = profileListSchema.parse((await parent.get('/api/admin/profiles')).json());
    expect(profiles.map((profile) => profile.name)).toEqual(['Ben', 'Cy']);
    expect(await parent.outcome('POST', `/api/admin/profiles/${ada}/pause`)).toEqual([404, 'profile_not_found']);
    const log = (await parent.get('/api/admin/audit')).body;
    expect(log).toContain('profile_archived');
    expect(log).not.toContain('8765');
  });

  it.each([
    {},
    { pin: 'abcd' },
    { schedule: { wed: [['20:00', '08:00']] } },
    { schedule: { someday: [] } },
    { dailyQuotaWeekdayMinutes: -5 },
    { enabledWings: ['play', 'play'] },
  ])('rejects the update %j', async (changes) => {
    const { parent, ada } = await household();
    expect(await parent.outcome('PUT', `/api/admin/profiles/${ada}`, changes)).toEqual([400, 'bad_request']);
  });
});

describe('instant overrides', () => {
  it('pauses and resumes one child or everyone', async () => {
    const { parent, signIn, ada } = await household();
    const child = await signIn(MAC.ipad, ada);
    await parent.post(`/api/admin/profiles/${ada}/pause`);
    expect(await child.me()).toMatchObject({ status: 'paused', isPaused: true });
    await parent.post(`/api/admin/profiles/${ada}/resume`);
    expect(await child.me()).toMatchObject({ status: 'active', isPaused: false });
    const board: FamilyBoard = (await parent.post('/api/admin/pause-all')).json();
    expect(board.children.map((card) => card.status)).toEqual(['paused', 'paused']);
  });

  it('grants bonus time for today only', async () => {
    const { parent, signIn, ada, advance } = await household();
    const granted = await parent.post(`/api/admin/profiles/${ada}/bonus`, { minutes: 15 });
    expect(granted.json()).toMatchObject({ remainingTotalSeconds: 2100, bonusMinutesToday: 15 });
    expect((await parent.outcome('POST', `/api/admin/profiles/${ada}/bonus`, { minutes: 0 }))[0]).toBe(400);
    await advance(11 * 3600);
    const child = await signIn(MAC.ipad, ada);
    expect((await child.me()).remainingTotalSeconds).toBe(2100);
    await advance(3600); // midnight
    expect((await child.me()).remainingTotalSeconds).toBe(1200);
  });

  it('overrides bedtime until a future time', async () => {
    const { parent, signIn, ada } = await household(undefined, [{ ...ADA, schedule: { wed: [] } }]);
    const child = await signIn(MAC.ipad, ada);
    expect(await child.me()).toMatchObject({ status: 'locked_schedule', scheduleState: { isOpen: false } });
    const url = `/api/admin/profiles/${ada}/bedtime-override`;
    expect(await parent.outcome('POST', url, { untilIso: '2026-07-15T11:00:00Z' })).toEqual([400, 'bad_request']);
    await parent.post(url, { untilIso: '2026-07-15T21:00:00+02:00' });
    expect(await child.me()).toMatchObject({
      status: 'active', scheduleState: { source: 'override', closesAt: '2026-07-15T19:00:00.000Z' },
    });
    await parent.post(url, { untilIso: null });
    expect((await child.me()).status).toBe('locked_schedule');
  });
});

describe('devices', () => {
  it('keeps binding fields consistent and signs out other children', async () => {
    const { parent, signIn, ada, ben } = await household();
    const child = await signIn(MAC.ipad, ben, '5678');
    const { devices } = (await parent.get('/api/admin/devices')).json();
    const { id } = devices.find((device: { macAddress: string }) => device.macAddress === MAC.ipad);
    const patch = (changes: object) => parent.outcome('PATCH', '/api/admin/devices', { id, ...changes });
    expect(await patch({ bindingMode: 'auto_login' })).toEqual([400, 'bad_request']);
    expect(await patch({ boundProfileId: ada })).toEqual([400, 'bad_request']);
    expect(await patch({ boundProfileId: ada, bindingMode: 'none' })).toEqual([400, 'bad_request']);
    expect(await patch({ boundProfileId: 'ghost', bindingMode: 'auto_login' })).toEqual([404, 'profile_not_found']);
    expect(await parent.outcome('PATCH', '/api/admin/devices', { id: 'ghost' })).toEqual([404, 'device_not_found']);
    await child.me();
    expect((await patch({ boundProfileId: ada, bindingMode: 'pin_locked', nickname: 'iPad' }))[0]).toBe(200);
    expect((await child.get('/api/session/me')).statusCode).toBe(401);
    const unbound = await parent.request('PATCH', '/api/admin/devices', { id, boundProfileId: null });
    expect(unbound.json()).toMatchObject({ nickname: 'iPad', bindingMode: 'none', boundProfileId: null });
  });

  it('does not sign the parent out of a device they block', async () => {
    const { parent } = await household();
    const { devices } = (await parent.get('/api/admin/devices')).json();
    await parent.request('PATCH', '/api/admin/devices', { id: devices[0].id, approvalStatus: 'blocked' });
    expect((await parent.get('/api/admin/devices')).json().devices[0].approvalStatus).toBe('blocked');
  });
});

describe('content overrides', () => {
  it('sets, replaces and removes', async () => {
    const dir = tempDir();
    const app = await testApp({ KIDNET_DEV_SIM: '1', KIDNET_DB_PATH: join(dir, 'kidnet.db') });
    const db = new BetterSqlite3(join(dir, 'kidnet.db'));
    onCleanup(() => db.close());
    addContent(db, 'game');
    const { parent, ada } = await household(app);
    const url = '/api/admin/overrides';
    const key = { profileId: ada, contentId: 'game' };
    const stored = () => db.prepare('SELECT decision, note FROM profile_content_overrides').all();
    await parent.request('PUT', url, { ...key, decision: 'block', note: 'Too loud' });
    expect(stored()).toEqual([{ decision: 'block', note: 'Too loud' }]);
    await parent.request('PUT', url, { ...key, decision: 'allow' });
    expect(stored()).toEqual([{ decision: 'allow', note: null }]);
    expect((await parent.request('DELETE', `${url}?profileId=${ada}&contentId=game`)).statusCode).toBe(200);
    expect(stored()).toEqual([]);
    expect(await parent.outcome('DELETE', url, key)).toEqual([404, 'override_not_found']);
    expect(await parent.outcome('PUT', url, { ...key, contentId: 'none', decision: 'allow' })).toEqual([404, 'content_not_found']);
  });
});

describe('clock sync', () => {
  it('sets the virtual clock and time zone, keeping everyone signed in', async () => {
    const { parent, signIn, ada } = await household();
    const child = await signIn(MAC.ipad, ada);
    for (const isoTime of ['2027-03-01T09:00:00+01:00', '2026-07-15T12:00:00Z']) {
      const response = await parent.post(CLOCK, { isoTime, timezone: 'Europe/Paris' });
      expect(response.json()).toMatchObject({ applied: true, timezone: 'Europe/Paris' });
      expect(Math.abs(Date.parse(response.json().clock.clockIso) - Date.parse(isoTime))).toBeLessThan(5000);
      expect((await parent.get('/api/admin/overview')).json().system.timezone).toBe('Europe/Paris');
      await child.me();
    }
    const { entries } = (await parent.get('/api/admin/audit')).json();
    expect(entries[0]).toMatchObject({ action: 'clock_sync', actorRole: 'caregiver', detail: { timezone: 'Europe/Paris' } });
  });

  it.each([
    { isoTime: 'yesterday', timezone: 'UTC' },
    { isoTime: '2026-07-15T12:00:00', timezone: 'UTC' },
    { isoTime: '1970-01-01T00:00:00Z', timezone: 'UTC' },
    { isoTime: WEDNESDAY_NOON, timezone: 'Narnia/Lantern' },
    { isoTime: WEDNESDAY_NOON, timezone: '+02:00' },
    { isoTime: WEDNESDAY_NOON },
  ])('rejects %j', async (payload) => {
    const { parent } = await household();
    expect(await parent.outcome('POST', CLOCK, payload)).toEqual([400, 'bad_request']);
  });

  /** An appliance without the simulator, where the clock is set through an adapter or not at all. */
  async function appliance(clockSync?: { setTime(time: Date): Promise<void> }) {
    const dir = tempDir();
    const app = await buildApp(loadConfig({ KIDNET_DB_PATH: join(dir, 'kidnet.db') }), clockSync && { clockSync });
    onCleanup(() => app.close());
    const parent = new Browser(app, MAC.parent);
    const setup = await parent.post('/api/setup/complete', { passcode: PASSCODE, ssid: 'KidNet', timezone: 'UTC' });
    expect(setup.statusCode).toBe(200);
    return parent;
  }

  it('calls an injected adapter, and reports its failure without changing the zone', async () => {
    const setTime = vi.fn<(time: Date) => Promise<void>>(async () => {});
    const parent = await appliance({ setTime });
    const payload = { isoTime: WEDNESDAY_NOON, timezone: 'Asia/Tokyo' };
    expect((await parent.post(CLOCK, payload)).json().applied).toBe(true);
    expect(setTime).toHaveBeenCalledExactlyOnceWith(new Date(WEDNESDAY_NOON));
    setTime.mockRejectedValueOnce(new Error('no permission'));
    expect(await parent.outcome('POST', CLOCK, { ...payload, timezone: 'UTC' })).toEqual([500, 'clock_sync_failed']);
    expect((await parent.get('/api/bootstrap')).json().timezone).toBe('Asia/Tokyo');
  });

  it('says so when there is no way to set the clock', async () => {
    const parent = await appliance();
    const response = await parent.post(CLOCK, { isoTime: WEDNESDAY_NOON, timezone: 'Asia/Tokyo' });
    expect(response.json()).toMatchObject({ applied: false, timezone: 'Asia/Tokyo' });
  });

  it('fails when the configured command cannot run', async () => {
    await expect(commandClockSync(join(tempDir(), 'missing')).setTime(new Date())).rejects.toThrow();
  });
});

describe('audit log', () => {
  it('pages from newest to oldest', async () => {
    const { parent } = await household(await simApp());
    for (let i = 0; i < 4; i++) await parent.post('/api/admin/pause-all');
    const page = async (query: string) => auditPageSchema.parse((await parent.get(`/api/admin/audit?${query}`)).json());
    const first = await page('limit=3');
    expect(first.entries.map((entry) => entry.action)).toEqual(['all_paused', 'all_paused', 'all_paused']);
    const second = await page(`limit=3&before=${first.nextBefore}`);
    expect(second.entries.map((entry) => entry.action)).toEqual(['all_paused', 'setup_completed']);
    expect(second.nextBefore).toBeNull();
    expect((await parent.get('/api/admin/audit?limit=0')).statusCode).toBe(400);
  });
});
