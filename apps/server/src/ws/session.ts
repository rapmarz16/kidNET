import { sessionClientMessageSchema, type SessionServerMessage } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { buildFamilyBoard } from '../admin/board.js';
import type { AuthSession } from '../auth/sessions.js';
import type { AppContext } from '../context.js';
import { errorBody } from '../errors.js';

const HEARTBEAT_INTERVAL_MS = 15_000;
const TICK_INTERVAL_MS = 10_000;
/** Simulated time can run at 60x, so the readout refreshes every second. */
const SIM_TICK_INTERVAL_MS = 1_000;
/** Close code sent when a session ends while its page is still open. */
export const SESSION_ENDED_CODE = 4401;

/**
 * Live updates. A signed-in child gets their own quota and state, and a caregiver gets the family
 * board. Anyone else gets clock ticks, plus the Phase 0 quota simulator when it is enabled.
 */
export function registerSessionSocket(app: FastifyInstance, ctx: AppContext): void {
  const sockets = new Map<WebSocket, AuthSession | null>();
  const ticks = new Set<ReturnType<typeof setInterval>>();

  const sendTo = (socket: WebSocket, message: SessionServerMessage) => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  };

  const unsubscribes = [
    ctx.quotaSim?.subscribe((events) => {
      for (const [socket, session] of sockets) {
        if (!session) for (const event of events) sendTo(socket, event);
      }
    }),
    ctx.tracker.subscribe({
      onChildEvents(profileId, events) {
        for (const [socket, session] of sockets) {
          if (session?.role !== 'child' || session.profileId !== profileId) continue;
          for (const event of events) sendTo(socket, event);
        }
      },
      onBoardChange() {
        const caregivers = [...sockets].filter(([, session]) => session?.role === 'caregiver');
        if (caregivers.length === 0) return;
        const board = buildFamilyBoard(ctx);
        for (const [socket] of caregivers) sendTo(socket, { type: 'parent_board_update', board });
      },
    }),
    ctx.sessions.onRevoke((sessionId) => {
      for (const [socket, session] of sockets) {
        if (session?.id !== sessionId) continue;
        sockets.delete(socket);
        socket.close(SESSION_ENDED_CODE, 'session_ended');
      }
    }),
  ];

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    for (const unsubscribe of unsubscribes) unsubscribe?.();
    for (const interval of ticks) clearInterval(interval);
    ticks.clear();
    for (const socket of app.websocketServer.clients) socket.terminate();
    sockets.clear();
  };

  // Run before http.Server.close() waits on open tabs, and again on onClose as a safety net.
  app.addHook('preClose', async () => cleanup());
  app.addHook('onClose', async () => cleanup());

  app.get('/ws/session', { websocket: true }, (socket: WebSocket, request) => {
    if (closed) {
      socket.terminate();
      return;
    }
    const session = ctx.sessions.authenticate(request);
    if (session?.role === 'caregiver' && ctx.systemConfig.get('passcode_reset_required')) {
      ctx.sessions.revoke(session);
      socket.close(SESSION_ENDED_CODE, 'session_ended');
      return;
    }
    sockets.set(socket, session);

    const send = (message: SessionServerMessage) => sendTo(socket, message);

    socket.on('error', (error) => request.log.warn(error, 'session socket error'));
    socket.on('message', (data) => {
      // A revoked session's socket may still deliver messages while it closes.
      if (sockets.has(socket)) send(answer(String(data), session, ctx));
    });

    send({
      type: 'welcome',
      clock: ctx.clock.snapshot(),
      heartbeatIntervalMs: HEARTBEAT_INTERVAL_MS,
    });
    if (session?.role === 'child') {
      ctx.tracker.tickAll();
      for (const event of ctx.tracker.initialEvents(session.profileId)) send(event);
    } else if (session) {
      ctx.tracker.tickAll();
      send({ type: 'parent_board_update', board: buildFamilyBoard(ctx) });
    } else if (ctx.quotaSim) {
      for (const event of ctx.quotaSim.initialEvents()) send(event);
    }

    const tick = setInterval(() => {
      ctx.quotaSim?.tick();
      send({ type: 'clock_tick', clock: ctx.clock.snapshot() });
    }, ctx.config.devSim ? SIM_TICK_INTERVAL_MS : TICK_INTERVAL_MS);
    ticks.add(tick);

    socket.on('close', () => {
      clearInterval(tick);
      ticks.delete(tick);
      sockets.delete(socket);
    });
  });
}

function answer(raw: string, session: AuthSession | null, ctx: AppContext): SessionServerMessage {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { type: 'error', ...errorBody('invalid_json', 'Message is not valid JSON') };
  }
  const parsed = sessionClientMessageSchema.safeParse(json);
  if (!parsed.success) {
    return { type: 'error', ...errorBody('invalid_message', 'Unknown or malformed message') };
  }
  const message = parsed.data;
  const clock = ctx.clock.snapshot();
  if (message.type === 'ping') return { type: 'pong', nonce: message.nonce, clock };
  if (session?.role === 'child') {
    if (message.type === 'heartbeat') ctx.tracker.heartbeat(session.id, message);
    else ctx.tracker.activity(session.id);
  }
  return { type: 'ack', of: message.type, clock };
}
