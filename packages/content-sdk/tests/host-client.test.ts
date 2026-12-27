import type { SessionServerMessage } from '@kidnet/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KidnetHostClient } from '../src/index.js';

const iso = '2026-01-01T00:00:00.000Z';
const clock = { clockIso: iso, realClockIso: iso, offsetMs: 0, multiplier: 1 };
const grace: SessionServerMessage = { type: 'wind_down', level: 'grace_2m' };

class FakeSocket extends EventTarget {
  sent: unknown[] = [];
  closed = false;
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
    this.dispatchEvent(new Event('close'));
  }
  receive(data: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
}

function setup(extra: Partial<ConstructorParameters<typeof KidnetHostClient>[0]> = {}) {
  const sockets: FakeSocket[] = [];
  const onHandlerError = vi.fn();
  const client = new KidnetHostClient({
    url: 'ws://test/ws/session',
    reconnectDelayMs: 1000,
    onHandlerError,
    ...extra,
    createSocket: () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
  });
  return { client, sockets, onHandlerError };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('onSaveGrace', () => {
  it('fires only for grace_2m, once per grace window', () => {
    const { client } = setup();
    const save = vi.fn();
    client.onSaveGrace(save);
    for (const level of ['10m', '5m', '1m'] as const) client.dispatch({ type: 'wind_down', level });
    expect(save).not.toHaveBeenCalled();
    client.dispatch(grace);
    client.dispatch(grace);
    expect(save).toHaveBeenCalledTimes(1);

    client.dispatch({ type: 'state_change', status: 'active' }); // e.g. bonus time
    client.dispatch(grace);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('runs every callback even when one throws or rejects', async () => {
    const { client, onHandlerError } = setup();
    const save = vi.fn();
    client.onSaveGrace(() => {
      throw new Error('sync');
    });
    client.onSaveGrace(() => Promise.reject(new Error('async')));
    client.onSaveGrace(save);
    client.dispatch(grace);
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledOnce();
    expect(onHandlerError).toHaveBeenCalledTimes(2);
  });

  it('stops after unsubscribing', () => {
    const { client } = setup();
    const save = vi.fn();
    client.onSaveGrace(save)();
    client.dispatch(grace);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('connection', () => {
  it('dispatches socket messages by type and ignores junk', () => {
    const { client, sockets } = setup();
    const onQuota = vi.fn();
    client.on('quota_tick', onQuota);
    client.connect();
    const tick = { type: 'quota_tick', remainingTotal: 60, wingRemaining: {} };
    sockets[0]!.receive('not json');
    sockets[0]!.receive('null');
    sockets[0]!.receive(JSON.stringify({ type: 'clock_tick', clock }));
    sockets[0]!.receive(JSON.stringify(tick));
    expect(onQuota.mock.calls).toEqual([[tick]]);
  });

  it('sends heartbeats after welcome, reporting activity since the last one', () => {
    const { client, sockets } = setup();
    client.setLocation('create', 'paint');
    client.connect();
    expect(client.send({ type: 'ping' })).toBe(false);
    const socket = sockets[0]!;
    socket.dispatchEvent(new Event('open'));
    client.dispatch({ type: 'welcome', clock, heartbeatIntervalMs: 100 });
    client.reportActivity();
    vi.advanceTimersByTime(200);
    const heartbeat = { type: 'heartbeat', wing: 'create', itemId: 'paint' };
    expect(socket.sent).toEqual([
      { type: 'activity' },
      { ...heartbeat, active: true },
      { ...heartbeat, active: false },
    ]);
  });

  it('reconnects after a drop but not after close()', () => {
    const { client, sockets } = setup();
    const states: string[] = [];
    client.onConnectionChange((state) => states.push(state));
    client.connect();
    sockets[0]!.dispatchEvent(new Event('open'));
    sockets[0]!.dispatchEvent(new Event('close'));
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
    expect(states).toEqual(['connecting', 'open', 'closed', 'connecting']);

    client.close();
    vi.advanceTimersByTime(10_000);
    expect(sockets[1]!.closed).toBe(true);
    expect(sockets).toHaveLength(2);
  });

  it('throttles outbound activity frames while still marking heartbeats active immediately', () => {
    let now = 1_000;
    const { client, sockets } = setup({ activityThrottleMs: 5_000, now: () => now });
    client.setLocation('play', 'puzzles');
    client.connect();
    const socket = sockets[0]!;
    socket.dispatchEvent(new Event('open'));
    client.dispatch({ type: 'welcome', clock, heartbeatIntervalMs: 1_000 });

    // First interaction sends immediately; burst calls inside the throttle window are suppressed.
    expect(client.reportActivity()).toBe(true);
    now += 100;
    expect(client.reportActivity()).toBe(false);
    now += 900;
    vi.advanceTimersByTime(1_000); // heartbeat 1 consumes active=true and resets it to false

    // Still inside the 5s throttle window, so no activity frame goes out, yet heartbeat 2 must see active=true.
    now += 500;
    expect(client.reportActivity()).toBe(false);
    vi.advanceTimersByTime(1_000); // heartbeat 2

    // Once throttle window elapses (>= 5000 ms since first sent at t=1000), activity sends again.
    now = 6_000;
    expect(client.reportActivity()).toBe(true);

    expect(socket.sent).toEqual([
      { type: 'activity' },
      { type: 'heartbeat', wing: 'play', itemId: 'puzzles', active: true },
      { type: 'heartbeat', wing: 'play', itemId: 'puzzles', active: true },
      { type: 'activity' },
    ]);
  });

  it('cancels pending reconnect and heartbeat timers when close() is called', () => {
    const { client, sockets } = setup({ reconnectDelayMs: 1_000 });
    client.connect();
    sockets[0]!.dispatchEvent(new Event('open'));
    client.dispatch({ type: 'welcome', clock, heartbeatIntervalMs: 100 });
    sockets[0]!.dispatchEvent(new Event('close'));

    // Close while a reconnect timer is pending — must never open a second socket or emit heartbeats.
    client.close();
    vi.advanceTimersByTime(10_000);
    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.sent).toEqual([]);
  });
});
