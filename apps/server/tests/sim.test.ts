import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { simStateSchema, usbListingSchema } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { LeaseRegistry } from '../src/sim/lease-registry.js';
import { listMockUsb } from '../src/sim/mock-usb.js';
import { QuotaSimulator } from '../src/sim/quota-sim.js';
import { VirtualClock } from '../src/sim/virtual-clock.js';
import { simApp, tempDir, testApp } from './helpers.js';

describe('VirtualClock', () => {
  function setup() {
    const time = { wall: 1_000_000, mono: 500 };
    const clock = new VirtualClock({ now: () => time.wall, monotonicMs: () => time.mono });
    const pass = (ms: number) => {
      time.wall += ms;
      time.mono += ms;
    };
    return { clock, pass };
  }

  it('applies a wall-clock offset without moving monotonic time', () => {
    const { clock } = setup();
    clock.setOffset(-3_600_000);
    expect(clock.now()).toBe(1_000_000 - 3_600_000);
    expect(clock.monotonicMs()).toBe(500);
  });

  it('runs at the multiplier and keeps the gained time when slowed down', () => {
    const { clock, pass } = setup();
    clock.setMultiplier(60);
    pass(1000);
    expect(clock.now()).toBe(1_060_000);
    expect(clock.monotonicMs()).toBe(60_500);
    clock.setMultiplier(1);
    pass(1000);
    expect(clock.now()).toBe(1_061_000);
  });

  it('advances by exactly the requested seconds', () => {
    const { clock } = setup();
    clock.advance(90);
    clock.advance(30);
    expect(clock.now()).toBe(1_120_000);
    expect(clock.monotonicMs()).toBe(120_500);
    expect(clock.snapshot().offsetMs).toBe(120_000);
  });

  it('resets the wall clock while monotonic time never goes back', () => {
    const { clock, pass } = setup();
    clock.setMultiplier(10);
    clock.advance(60);
    const before = clock.monotonicMs();
    clock.reset();
    expect(clock.now()).toBe(1_000_000);
    expect(clock.monotonicMs()).toBe(before);
    pass(5);
    expect(clock.snapshot()).toMatchObject({ offsetMs: 0, multiplier: 1 });
  });
});

describe('QuotaSimulator', () => {
  function setup() {
    const time = { wall: 1_000_000, mono: 1_000 };
    const clock = new VirtualClock({ now: () => time.wall, monotonicMs: () => time.mono });
    const quota = new QuotaSimulator(clock);
    return { clock, quota };
  }

  it('transitions through 10m, 5m, 1m, grace_2m (Create Wing) and locked_quota', () => {
    const { clock, quota } = setup();
    const seen: unknown[] = [];
    quota.subscribe((events) => seen.push(...events));

    quota.update({ remainingSeconds: 660, inCreateWing: true });
    expect(quota.snapshot()).toMatchObject({
      remainingSeconds: 660,
      status: 'active',
      inCreateWing: true,
      windDown: null,
    });

    // Wall-clock jump must not drain monotonic quota.
    clock.setOffset(3_600_000);
    expect(quota.snapshot().remainingSeconds).toBe(660);

    clock.advance(60); // 600s -> 10m
    expect(quota.tick()).toContainEqual({ type: 'wind_down', level: '10m' });

    clock.advance(300); // 300s -> 5m
    expect(quota.tick()).toContainEqual({ type: 'wind_down', level: '5m' });

    clock.advance(240); // 60s -> 1m
    expect(quota.tick()).toContainEqual({ type: 'wind_down', level: '1m' });

    clock.advance(60); // 0s in Create Wing -> grace_2m
    expect(quota.tick()).toContainEqual({ type: 'wind_down', level: 'grace_2m' });
    expect(quota.snapshot()).toMatchObject({
      remainingSeconds: 0,
      status: 'active',
      windDown: 'grace_2m',
      graceRemainingSeconds: 120,
    });

    clock.advance(120); // grace expires -> locked_quota
    expect(quota.tick()).toContainEqual({ type: 'state_change', status: 'locked_quota' });
    expect(quota.snapshot()).toMatchObject({
      remainingSeconds: 0,
      status: 'locked_quota',
      windDown: null,
      graceRemainingSeconds: null,
    });
    expect(seen.length).toBeGreaterThan(0);
  });

  it('locks immediately at 0 when not in Create Wing and freezes countdown while paused', () => {
    const { clock, quota } = setup();
    quota.update({ remainingSeconds: 120, inCreateWing: false });
    quota.update({ status: 'paused' });
    clock.advance(600);
    expect(quota.snapshot()).toMatchObject({ remainingSeconds: 120, status: 'paused' });

    quota.update({ status: 'active' });
    clock.advance(120);
    const events = quota.tick();
    expect(events).toContainEqual({ type: 'wind_down', level: '1m' });
    expect(events).toContainEqual({ type: 'state_change', status: 'locked_quota' });
    expect(quota.snapshot().status).toBe('locked_quota');

    quota.update({ reset: true });
    expect(quota.snapshot()).toEqual({
      remainingSeconds: null,
      status: 'active',
      inCreateWing: false,
      windDown: null,
      graceRemainingSeconds: null,
    });
  });
});

describe('LeaseRegistry', () => {
  it('writes lease expiry timestamps from the injected Clock', () => {
    const leaseFile = join(tempDir(), 'dnsmasq.leases');
    const clock = new VirtualClock({ now: () => 1_700_000_000_000, monotonicMs: () => 0 });
    new LeaseRegistry(leaseFile, clock);
    const expectedExpiry = 1_700_000_000 + 12 * 3600;
    const lines = readFileSync(leaseFile, 'utf8').trim().split('\n');
    expect(lines.length).toBe(4);
    for (const line of lines) {
      expect(line.startsWith(`${expectedExpiry} `)).toBe(true);
    }
  });
});

describe('mock USB', () => {
  function usbRoot() {
    const parent = tempDir();
    const root = join(parent, 'usb');
    mkdirSync(join(root, 'games'), { recursive: true });
    mkdirSync(join(parent, 'outside'));
    writeFileSync(join(parent, 'outside', 'secret.zim'), 'x');
    for (const name of ['a.kidpack', 'b.ZIM', 'notes.txt', 'games/c.swf', 'games/d.sb3', 'games/e.tic', 'games/f.wasm']) {
      writeFileSync(join(root, name), 'data');
    }
    return { parent, root };
  }

  it('lists folders and detects every importable kind', async () => {
    const { root } = usbRoot();
    const top = await listMockUsb(root);
    expect(top.entries.map((e) => [e.path, e.type, e.contentKind, e.sizeBytes])).toEqual([
      ['games', 'directory', null, 0],
      ['a.kidpack', 'file', 'kidpack', 4],
      ['b.ZIM', 'file', 'zim', 4],
      ['notes.txt', 'file', null, 4],
    ]);
    const games = await listMockUsb(root, 'games');
    expect(games.entries.map((e) => [e.path, e.contentKind])).toEqual([
      ['games/c.swf', 'swf'],
      ['games/d.sb3', 'sb3'],
      ['games/e.tic', 'tic'],
      ['games/f.wasm', 'wasm'],
    ]);
  });

  it.each(['..', '../outside', 'games/../../outside', '/etc', 'C:/Windows', '..\\outside', '%2e%2e/outside'])(
    'rejects %s',
    async (path) => {
      await expect(listMockUsb(usbRoot().root, path)).rejects.toMatchObject({ code: 'unsafe_path' });
    },
  );

  it('hides links and refuses to follow them out of the drive', async () => {
    const { parent, root } = usbRoot();
    // Junctions need no special rights on Windows; the type is ignored elsewhere.
    symlinkSync(join(parent, 'outside'), join(root, 'link'), 'junction');
    expect((await listMockUsb(root)).entries.map((e) => e.name)).not.toContain('link');
    await expect(listMockUsb(root, 'link')).rejects.toMatchObject({ code: 'unsafe_path' });
  });

  it('answers 404 for missing folders and files', async () => {
    const { root } = usbRoot();
    for (const path of ['nope', 'a.kidpack']) {
      await expect(listMockUsb(root, path)).rejects.toMatchObject({ statusCode: 404 });
    }
  });
});

describe('simulator routes', () => {
  const post = (url: string, payload?: object) => ({ method: 'POST' as const, url: `/api/dev/sim/${url}`, payload });

  it('seeds four devices and switches the active client', async () => {
    const app = await simApp();
    const state = simStateSchema.parse((await app.inject('/api/dev/sim/state')).json());
    expect(state.devices.map((d) => d.label)).toEqual([
      'Parent Phone',
      'Shared Family iPad',
      'Kid Personal Tablet',
      'Unknown Visitor Laptop',
    ]);

    await app.inject({ method: 'POST', url: '/api/capport/ack' }); // as the default active client
    const ipad = state.devices[1]!.mac;
    const switched = simStateSchema.parse((await app.inject(post('active-client', { mac: ipad }))).json());
    expect(switched.activeMac).toBe(ipad);
    expect(switched.devices.map((d) => d.acked)).toEqual([true, false, false, false]);
    expect((await app.inject('/api/capport')).json().captive).toBe(true);
    expect((await app.inject(post('active-client', { mac: '02:00:00:00:00:99' }))).statusCode).toBe(404);
  });

  it('adds devices with the next free IP and mirrors them to the lease file', async () => {
    const leaseFile = join(tempDir(), 'dnsmasq.leases');
    const app = await testApp({ KIDNET_DEV_SIM: '1', KIDNET_MOCK_LEASE_FILE: leaseFile });
    const device = { mac: '02-00-00-00-00-05', hostname: 'Guest', label: 'Guest' };
    const added = await app.inject(post('devices', device));
    expect(added.statusCode).toBe(201);
    expect(added.json().devices[4]).toMatchObject({ mac: '02:00:00:00:00:05', ip: '10.42.0.54' });
    expect(readFileSync(leaseFile, 'utf8')).toMatch(/^\d+ 02:00:00:00:00:05 10\.42\.0\.54 Guest /m);
    expect((await app.inject(post('devices', device))).statusCode).toBe(409);
  });

  it('resets captive state for one device or all', async () => {
    const app = await simApp();
    const macs = simStateSchema.parse((await app.inject('/api/dev/sim/state')).json()).devices.map((d) => d.mac);
    for (const mac of macs.slice(0, 3)) {
      await app.inject({ method: 'POST', url: '/api/capport/ack', headers: { 'x-kidnet-sim-mac': mac } });
    }
    const acked = async (body?: object) =>
      simStateSchema.parse((await app.inject(post('capport/reset', body))).json()).devices.map((d) => d.acked);
    expect(await acked({ mac: macs[0] })).toEqual([false, true, true, false]);
    expect(await acked()).toEqual([false, false, false, false]);
  });

  it('drives the clock reported by /api/health', async () => {
    const app = await simApp();
    const health = async () => (await app.inject('/api/health')).json();
    await app.inject(post('clock', { offsetMs: 3_600_000 }));
    await app.inject(post('clock/advance', { seconds: 900 }));
    expect(await health()).toMatchObject({ clockOffsetMs: 4_500_000, clockMultiplier: 1 });
    await app.inject(post('clock', { multiplier: 60 }));
    expect((await health()).clockMultiplier).toBe(60);
    await app.inject(post('clock/reset'));
    expect(await health()).toMatchObject({ clockOffsetMs: 0, clockMultiplier: 1 });
    expect((await app.inject(post('clock/advance', { seconds: -1 }))).statusCode).toBe(400);
  });

  it('lists the seeded USB folder and rejects traversal', async () => {
    const app = await simApp();
    const listing = usbListingSchema.parse((await app.inject('/api/dev/sim/usb?path=games')).json());
    expect(listing.entries).toHaveLength(4);
    expect((await app.inject('/api/dev/sim/usb?path=..%2F..')).statusCode).toBe(400);
  });

  it('rejects malformed simulator headers', async () => {
    const app = await simApp();
    const response = await app.inject({ url: '/api/capport', headers: { 'x-kidnet-sim-mac': 'nope' } });
    expect(response.statusCode).toBe(400);
  });

  it('updates simulated quota via /api/dev/sim/quota and reflects it in /api/dev/sim/state', async () => {
    const app = await simApp();
    const initial = simStateSchema.parse((await app.inject('/api/dev/sim/state')).json());
    expect(initial.quota).toEqual({
      remainingSeconds: null,
      status: 'active',
      inCreateWing: false,
      windDown: null,
      graceRemainingSeconds: null,
    });

    const updated = simStateSchema.parse(
      (await app.inject(post('quota', { remainingSeconds: 300, inCreateWing: true }))).json(),
    );
    expect(updated.quota).toMatchObject({
      remainingSeconds: 300,
      status: 'active',
      inCreateWing: true,
      windDown: '5m',
    });

    expect((await app.inject(post('quota', {}))).statusCode).toBe(400);
  });

  it.each([undefined, '', '0', 'true'])('registers nothing when KIDNET_DEV_SIM is %j', async (value) => {
    const app = await testApp({ KIDNET_DEV_SIM: value });
    const requests = [
      { method: 'GET' as const, url: '/api/dev/sim/state' },
      { method: 'GET' as const, url: '/api/dev/sim/usb' },
      post('active-client', { mac: '3c:22:fb:10:00:01' }),
      post('devices', {}),
      post('capport/reset', {}),
      post('clock', { multiplier: 60 }),
      post('clock/advance', { seconds: 1 }),
      post('clock/reset', {}),
      post('quota', { remainingSeconds: 60 }),
    ];
    for (const request of requests) {
      const response = await app.inject(request);
      expect([request.url, response.statusCode]).toEqual([request.url, 404]);
    }
  });
});
