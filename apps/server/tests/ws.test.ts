import { EventEmitter, once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { sessionServerMessageSchema, type SessionServerMessage } from '@kidnet/shared';
import BetterSqlite3 from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { installShutdownHandlers } from '../src/shutdown.js';
import { MAC, household } from './family.js';
import { onCleanup, simApp, tempDir, testApp } from './helpers.js';

async function connectClient(port: number, cookie?: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/session`, { headers: cookie ? { cookie } : {} });
  onCleanup(() => socket.terminate());

  const inbox = new EventEmitter();
  const received: SessionServerMessage[] = [];
  socket.on('message', (data) => {
    received.push(sessionServerMessageSchema.parse(JSON.parse(String(data))));
    inbox.emit('message');
  });
  const next = async <T extends SessionServerMessage['type']>(
    type: T,
    predicate?: (message: Extract<SessionServerMessage, { type: T }>) => boolean,
  ): Promise<Extract<SessionServerMessage, { type: T }>> => {
    for (;;) {
      const index = received.findIndex(
        (message) =>
          message.type === type &&
          (!predicate || predicate(message as Extract<SessionServerMessage, { type: T }>)),
      );
      if (index >= 0) return received.splice(index, 1)[0] as Extract<SessionServerMessage, { type: T }>;
      await once(inbox, 'message');
    }
  };
  return { socket, received, next, send: (message: unknown) => socket.send(JSON.stringify(message)) };
}

async function connect(app: FastifyInstance) {
  await app.listen({ host: '127.0.0.1', port: 0 });
  const { port } = app.server.address() as AddressInfo;
  return { port, ...(await connectClient(port)) };
}

describe('/ws/session', () => {
  it('welcomes, acknowledges heartbeats and activity, and answers pings', async () => {
    const { next, send } = await connect(await simApp());
    expect(await next('welcome')).toMatchObject({ clock: { offsetMs: 0, multiplier: 1 } });
    send({ type: 'heartbeat', wing: 'play', itemId: null, active: true });
    expect(await next('ack')).toMatchObject({ of: 'heartbeat' });
    send({ type: 'activity' });
    expect(await next('ack')).toMatchObject({ of: 'activity' });
    send({ type: 'ping', nonce: 'n1' });
    expect(await next('pong')).toMatchObject({ nonce: 'n1' });
  });

  it('pushes clock ticks that follow the simulated clock', async () => {
    const app = await simApp();
    const { next } = await connect(app);
    await next('welcome');
    await app.inject({ method: 'POST', url: '/api/dev/sim/clock/advance', payload: { seconds: 60 } });
    expect(await next('clock_tick')).toMatchObject({ clock: { offsetMs: 60_000 } });
  });

  it('pushes simulated quota_tick, wind_down (10m/5m/1m/grace_2m), and locked_quota events', async () => {
    const app = await simApp();
    const { next } = await connect(app);
    await next('welcome');

    await app.inject({
      method: 'POST',
      url: '/api/dev/sim/quota',
      payload: { remainingSeconds: 660, inCreateWing: true },
    });
    expect(await next('quota_tick', (m) => m.remainingTotal === 660)).toMatchObject({
      remainingTotal: 660,
    });

    await app.inject({ method: 'POST', url: '/api/dev/sim/clock/advance', payload: { seconds: 60 } });
    expect(await next('wind_down', (m) => m.level === '10m')).toEqual({
      type: 'wind_down',
      level: '10m',
    });

    await app.inject({ method: 'POST', url: '/api/dev/sim/clock/advance', payload: { seconds: 300 } });
    expect(await next('wind_down', (m) => m.level === '5m')).toEqual({
      type: 'wind_down',
      level: '5m',
    });

    await app.inject({ method: 'POST', url: '/api/dev/sim/clock/advance', payload: { seconds: 240 } });
    expect(await next('wind_down', (m) => m.level === '1m')).toEqual({
      type: 'wind_down',
      level: '1m',
    });

    await app.inject({ method: 'POST', url: '/api/dev/sim/clock/advance', payload: { seconds: 60 } });
    expect(await next('wind_down', (m) => m.level === 'grace_2m')).toEqual({
      type: 'wind_down',
      level: 'grace_2m',
    });

    await app.inject({ method: 'POST', url: '/api/dev/sim/clock/advance', payload: { seconds: 120 } });
    expect(await next('state_change', (m) => m.status === 'locked_quota')).toEqual({
      type: 'state_change',
      status: 'locked_quota',
    });
  });

  it('reports bad messages without dropping the connection', async () => {
    const { socket, next, send } = await connect(await simApp());
    await next('welcome');
    socket.send('not json');
    expect(await next('error')).toMatchObject({ error: { code: 'invalid_json' } });
    send({ type: 'format_disk' });
    expect(await next('error')).toMatchObject({ error: { code: 'invalid_message' } });
    send({ type: 'ping' });
    await next('pong');
  });
});

describe('/ws/session for signed-in people', () => {
  async function live(on?: FastifyInstance) {
    const family = await household(on);
    await family.app.listen({ host: '127.0.0.1', port: 0 });
    const { port } = family.app.server.address() as AddressInfo;
    const kid = await family.signIn(MAC.ipad, family.ada);
    const child = await connectClient(port, kid.cookie);
    const parent = await connectClient(port, family.parent.cookie);
    await Promise.all([child.next('welcome'), parent.next('parent_board_update')]);
    const enter = async (wing: string) => {
      child.send({ type: 'heartbeat', wing, itemId: 'app', active: true });
      await child.next('ack');
    };
    /** Advances in steps shorter than the idle limit, with a touch at each. */
    const play = async (seconds: number) => {
      for (let left = seconds; left > 0; left -= 240) {
        child.send({ type: 'activity' });
        await child.next('ack', (message) => message.of === 'activity');
        await family.advance(Math.min(240, left));
        await family.parent.get('/api/admin/overview'); // stay signed in
      }
    };
    return { ...family, kid, child, parentSocket: parent, enter, play };
  }

  it('drives a child through wind-down, grace, lock and bonus unlock', async () => {
    const { child, parentSocket, parent, enter, play, ada } = await live();
    expect(await child.next('state_change')).toMatchObject({ status: 'active' });
    expect(await child.next('quota_tick')).toMatchObject({ remainingTotal: 1200 });
    await enter('create');
    await parentSocket.next('parent_board_update', ({ board }) => board.children[0]!.currentWing === 'create');

    await play(600);
    await child.next('wind_down', (message) => message.level === '10m');
    await play(300);
    await child.next('wind_down', (message) => message.level === '5m');
    await play(240);
    await child.next('wind_down', (message) => message.level === '1m');
    await play(60);
    await child.next('wind_down', (message) => message.level === 'grace_2m');
    await play(120);
    await child.next('state_change', (message) => message.status === 'locked_quota');
    await parentSocket.next('parent_board_update', ({ board }) => board.children[0]!.status === 'locked_quota');

    await parent.post(`/api/admin/profiles/${ada}/bonus`, { minutes: 15 });
    await child.next('state_change', (message) => message.status === 'active');
    await child.next('quota_tick', (message) => message.remainingTotal === 900);
  });

  it('pushes pauses, and keeps simulator and other children\'s events away', async () => {
    const { app, child, parentSocket, parent, ada, ben } = await live();
    await app.inject({ method: 'POST', url: '/api/dev/sim/quota', payload: { remainingSeconds: 42 } });
    await parent.post(`/api/admin/profiles/${ben}/pause`);
    await parent.post(`/api/admin/profiles/${ada}/pause`);
    await child.next('state_change', (message) => message.status === 'paused');
    child.send({ type: 'ping' });
    await child.next('pong');
    const ticks = child.received.filter((message) => message.type === 'quota_tick');
    expect(ticks.every((message) => message.remainingTotal === 1200)).toBe(true);
    expect(child.received.filter((message) => message.type === 'state_change' && message.status === 'paused')).toEqual([]);
    expect(child.received.some((message) => message.type === 'parent_board_update')).toBe(false);
    await parentSocket.next('parent_board_update', ({ board }) => board.children.every((card) => card.isPaused));
    expect(parentSocket.received.some((message) => message.type === 'quota_tick')).toBe(false);
  });

  it('marks a quiet child idle', async () => {
    const { parentSocket, enter, advance, kid } = await live();
    await enter('play');
    await advance(400);
    await parentSocket.next('parent_board_update', ({ board }) => board.children[0]!.isIdle);
    const me = await kid.me();
    expect(me.isIdle).toBe(true);
    // Real time also passes during the test, but the idle limit caps the count at 300 s.
    expect(me.remainingTotalSeconds).toBeGreaterThanOrEqual(900);
    expect(me.remainingTotalSeconds).toBeLessThan(905);
  });

  it('closes a caregiver /ws/session with code 4401 on 15-minute idle expiry even across pings', async () => {
    const { parentSocket, parent, advance } = await live();
    await advance(10 * 60);
    parentSocket.send({ type: 'ping', nonce: 'keep-checking' });
    expect(await parentSocket.next('pong')).toMatchObject({ nonce: 'keep-checking' });

    const parentClosed = once(parentSocket.socket, 'close');
    await advance(5 * 60 + 1);
    expect((await parentClosed)[0]).toBe(4401);
    expect(await parent.outcome('GET', '/api/admin/overview')).toEqual([401, 'unauthenticated']);
  });

  it('closes the socket when its session ends', async () => {
    const { child, parentSocket, kid, advance } = await live();
    const childClosed = once(child.socket, 'close');
    await kid.post('/api/auth/logout');
    expect((await childClosed)[0]).toBe(4401);
    await parentSocket.next('parent_board_update', ({ board }) => !board.children[0]!.isSignedIn);
    const parentClosed = once(parentSocket.socket, 'close');
    await advance(16 * 60); // an open socket does not keep the parent signed in
    expect((await parentClosed)[0]).toBe(4401);
  });

  it('saves unflushed time when the server closes', async () => {
    const dbPath = join(tempDir(), 'kidnet.db');
    const { app, enter, advance } = await live(await testApp({ KIDNET_DEV_SIM: '1', KIDNET_DB_PATH: dbPath }));
    await enter('play');
    await advance(12);
    await app.close();
    const db = new BetterSqlite3(dbPath, { readonly: true });
    onCleanup(() => db.close());
    expect(db.prepare('SELECT seconds_play FROM usage_daily').pluck().get()).toBeGreaterThanOrEqual(12);
  });
});

describe('graceful shutdown', () => {
  it('closes sockets, HTTP and SQLite once, then exits 0', async () => {
    const app = await simApp();
    const { socket, next } = await connect(app);
    await next('welcome');
    const signals = new EventEmitter();
    const exit = vi.fn();
    const close = vi.spyOn(app, 'close');
    installShutdownHandlers(app, signals, exit);

    const closed = once(socket, 'close');
    signals.emit('SIGTERM');
    signals.emit('SIGINT');
    await closed;
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
    expect(close).toHaveBeenCalledOnce();
    expect(app.server.listening).toBe(false);
  });

  it('completes app.close() promptly with multiple active /ws/session clients connected', async () => {
    const app = await simApp();
    const first = await connect(app);
    const second = await connectClient(first.port);
    await Promise.all([first.next('welcome'), second.next('welcome')]);

    const bothClosed = Promise.all([once(first.socket, 'close'), once(second.socket, 'close')]);
    const startedAt = Date.now();
    await app.close();
    await bothClosed;

    expect(Date.now() - startedAt).toBeLessThan(1_000);
    expect(app.server.listening).toBe(false);
  });
});
