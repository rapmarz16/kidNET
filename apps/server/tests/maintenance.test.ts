import { join } from 'node:path';
import type { AuditEntry } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import type { AppContext } from '../src/context.js';
import { MaintenanceWindow } from '../src/maintenance/window.js';
import { household } from './family.js';
import { tempDir, testApp } from './helpers.js';

const URL = '/api/admin/maintenance';
const COMMAND = '/bin/maintenance';

async function setup(env: NodeJS.ProcessEnv = {}) {
  const commands: string[] = [];
  const state = { failing: false };
  let ctx!: AppContext;
  const app = await testApp(
    { KIDNET_DEV_SIM: '1', KIDNET_MAINTENANCE_COMMAND: COMMAND, ...env },
    {
      runCommand: async (command, args) => {
        expect(command).toBe(COMMAND);
        commands.push(args.join(' '));
        if (state.failing) throw new Error('exit code 1');
      },
      extraRoutes: (_app, context) => (ctx = context),
    },
  );
  await app.ready();
  const home = await household(app);
  const audit = async () =>
    ((await home.parent.get('/api/admin/audit')).json().entries as AuditEntry[])
      .filter((entry) => entry.action.startsWith('maintenance'))
      .map((entry) => [entry.action, entry.actorRole, entry.detail]);
  return { ...home, commands, state, audit, ctx };
}

const CLOSED = { active: false, untilIso: null, remainingSeconds: 0, ethInterface: 'eth0', wlanAirGapped: true };

describe('Ethernet maintenance', () => {
  it('starts closed and makes sure the firewall is closed too', async () => {
    const { parent, commands } = await setup();
    const status = (await parent.get(URL)).json();
    expect(status).toEqual({ ...CLOSED, ethLinkUp: status.ethLinkUp });
    expect([true, false, null]).toContain(status.ethLinkUp);
    expect(commands).toEqual(['close']);
  });

  it('opens, counts down, and closes when a parent says so', async () => {
    const { parent, commands, audit, advance } = await setup();
    const opened = (await parent.post(`${URL}/open`, { minutes: 30 })).json();
    expect(opened).toMatchObject({ active: true, ethInterface: 'eth0', wlanAirGapped: true });
    expect(opened.remainingSeconds).toBeGreaterThan(29 * 60);
    expect(opened.untilIso).toMatch(/^2026-07-15T12:30/);
    await advance(600);
    const later = (await parent.get(URL)).json();
    expect(later.remainingSeconds).toBeLessThanOrEqual(20 * 60);
    expect(later.remainingSeconds).toBeGreaterThan(19 * 60);

    const closed = await parent.post(`${URL}/close`);
    expect(closed.json()).toMatchObject(CLOSED);
    expect((await parent.post(`${URL}/close`)).json()).toMatchObject(CLOSED);
    expect(commands).toEqual(['close', 'open 30', 'close']);
    expect(await audit()).toEqual([
      ['maintenance_closed', 'caregiver', { reason: 'manual' }],
      ['maintenance_opened', 'caregiver', { minutes: 30, untilIso: opened.untilIso }],
    ]);
  });

  it('closes by itself when the time is over', async () => {
    const { parent, commands, audit, advance, ctx } = await setup();
    await parent.post(`${URL}/open`, { minutes: 15 });
    // Keeps the parent signed in for longer than their 15 idle minutes.
    await advance(600);
    await parent.get(URL);
    await advance(301);
    expect((await parent.get(URL)).json()).toMatchObject(CLOSED);
    expect(ctx.systemConfig.get('maintenance_until')).toBeNull();
    expect(commands).toEqual(['close', 'open 15', 'close']);
    expect((await audit())[0]).toEqual(['maintenance_closed', 'system', { reason: 'expired' }]);
  });

  it('closes on time without anybody asking', async () => {
    const { parent, advance, ctx } = await setup();
    await parent.post(`${URL}/open`, { minutes: 15 });
    await advance(15 * 60);
    await expect.poll(() => ctx.systemConfig.get('maintenance_until'), { timeout: 4_000 }).toBeNull();
  });

  it('cannot be extended by turning back the clock', async () => {
    const { parent, advance } = await setup();
    await parent.post(`${URL}/open`, { minutes: 15 });
    await parent.post('/api/admin/system/clock', { isoTime: '2026-07-14T12:00:00.000Z', timezone: 'UTC' });
    expect((await parent.get(URL)).json().remainingSeconds).toBeLessThanOrEqual(15 * 60);
    await advance(600);
    await parent.get(URL);
    await advance(301);
    expect((await parent.get(URL)).json().active).toBe(false);
  });

  it('stays closed when opening fails, and open when closing fails', async () => {
    const { parent, state, audit } = await setup();
    state.failing = true;
    expect(await parent.outcome('POST', `${URL}/open`, { minutes: 15 })).toEqual([500, 'maintenance_failed']);
    expect((await parent.get(URL)).json().active).toBe(false);
    expect(await audit()).toEqual([]);
    state.failing = false;
    await parent.post(`${URL}/open`, { minutes: 15 });
    state.failing = true;
    expect(await parent.outcome('POST', `${URL}/close`)).toEqual([500, 'maintenance_failed']);
    expect((await parent.get(URL)).json().active).toBe(true);
  });

  it.each([{}, { minutes: 0 }, { minutes: 45 }, { minutes: '15' }, { minutes: '15; reboot' }])('rejects %j', async (body) => {
    const { parent, commands } = await setup();
    expect((await parent.post(`${URL}/open`, body)).statusCode).toBe(400);
    expect(commands).toEqual(['close']);
  });

  it('is for caregivers only', async () => {
    const { signIn, ada, app } = await setup();
    const child = await signIn('f0:18:98:10:00:02', ada);
    expect((await child.get(URL)).statusCode).toBe(403);
    expect((await child.post(`${URL}/open`, { minutes: 15 })).statusCode).toBe(403);
    expect((await app.inject(URL)).statusCode).toBe(401);
  });

  it('keeps an open window across a restart, but not one that is over or impossible', async () => {
    const { ctx, commands } = await setup();
    const restarted = async (untilMs: number) => {
      ctx.systemConfig.set('maintenance_until', new Date(untilMs).toISOString());
      commands.length = 0;
      const window = new MaintenanceWindow(ctx, (error) => expect.unreachable(String(error)));
      await window.start();
      await window.settled();
      return [window.status().active, [...commands]];
    };
    const now = ctx.clock.now();
    expect(await restarted(now + 10 * 60_000)).toEqual([true, []]);
    expect(await restarted(now - 1)).toEqual([false, expect.arrayContaining(['close'])]);
    expect(await restarted(now + 24 * 60 * 60_000)).toEqual([false, expect.arrayContaining(['close'])]);
  });

  it('closes when the Ethernet cable stays unplugged for 10 seconds, but ignores brief wobbles', async () => {
    const { ctx, commands, audit, advance } = await setup();
    let linkUp: boolean | null = true;
    const window = new MaintenanceWindow(ctx, (error) => expect.unreachable(String(error)), () => linkUp);
    commands.length = 0;
    await window.open(15);
    window.tick();
    expect(window.status().active).toBe(true);

    // Brief 5-second wobble must not close the window.
    linkUp = false;
    window.tick();
    await advance(5);
    window.tick();
    expect(window.status().active).toBe(true);
    linkUp = true;
    window.tick();

    // Sustained 10-second unplug closes it and logs reason='unplugged'.
    linkUp = false;
    window.tick();
    await advance(10);
    window.tick();
    await window.settled();
    expect(window.status().active).toBe(false);
    expect(commands).toEqual(['open 15', 'close']);
    expect((await audit())[0]).toEqual(['maintenance_closed', 'system', { reason: 'unplugged' }]);
  });

  it('works without a command, and stops its timer with the server', async () => {
    const app = await testApp({ KIDNET_DEV_SIM: '1', KIDNET_DB_PATH: join(tempDir(), 'k.db') });
    const { parent } = await household(app);
    expect((await parent.post(`${URL}/open`, { minutes: 60 })).json().active).toBe(true);
    await app.close();
  });
});
