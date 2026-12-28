import {
  fridgeClientMessageSchema,
  type FridgeClientMessage,
  type FridgeItem,
  type FridgeServerMessage,
} from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import type { AuthSession } from '../auth/sessions.js';
import type { AppContext } from '../context.js';
import { ApiError, errorBody } from '../errors.js';
import { SESSION_ENDED_CODE } from '../ws/session.js';
import { FRIDGE_ITEM_SLUG, requireExplore } from './access.js';
import type { FridgeStore, FridgeView } from './fridge-store.js';

/** Enough to drag with several fingers or tidy a full fridge, but not to wear out the SD card. */
const RATE_WINDOW_MS = 10_000;
const MAX_MESSAGES_PER_WINDOW = 400;
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;
const HEARTBEAT_THROTTLE_MS = 5_000;
/** Coalesces rapid drag moves into batched SQLite writes to spare SD/eMMC flash. */
const MOVE_FLUSH_MS = 1_000;

export interface FridgeHub {
  /** Tells every open fridge about items added or changed outside `/ws/fridge`. */
  broadcastUpserted(ids: readonly string[]): void;
  /** Tells every open fridge that these items are gone. */
  broadcastDeleted(ids: readonly string[]): void;
}

/** The exact shared `FridgeItem`. Names travel in the payload, where the schema leaves room for them. */
function toWire({ authorName, thumbnailUrl, ...item }: FridgeView): FridgeItem {
  return {
    ...item,
    payload: { ...item.payload, authorName, ...(thumbnailUrl !== null && { thumbnailUrl }) },
  };
}

/** `/ws/fridge`: one shared door, live on every device in the house. */
export function registerFridgeSocket(app: FastifyInstance, ctx: AppContext, store: FridgeStore): FridgeHub {
  const sockets = new Map<WebSocket, AuthSession>();
  let flushTimer: NodeJS.Timeout | null = null;
  let closed = false;

  const scheduleFlush = () => {
    if (flushTimer !== null || closed) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      try {
        store.flushPendingMoves();
      } catch (error) {
        app.log.error(error, 'fridge drag flush failed');
      }
    }, MOVE_FLUSH_MS);
    flushTimer.unref();
  };

  const flushNow = () => {
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    store.flushPendingMoves();
  };

  const sendTo = (socket: WebSocket, message: FridgeServerMessage) => {
    if (socket.readyState !== socket.OPEN) return;
    if (socket.bufferedAmount > MAX_BUFFERED_BYTES) socket.terminate();
    else socket.send(JSON.stringify(message));
  };
  const broadcast = (message: FridgeServerMessage) => {
    for (const socket of sockets.keys()) sendTo(socket, message);
  };
  const reject = (socket: WebSocket, reason: string) => {
    sockets.delete(socket);
    socket.close(SESSION_ENDED_CODE, reason);
  };

  /** Why this person may not use the fridge now, or `null`. */
  const denial = (session: AuthSession): string | null => {
    if (session.role === 'caregiver') {
      return ctx.systemConfig.get('passcode_reset_required') ? 'session_ended' : null;
    }
    try {
      requireExplore(ctx, session.profileId, FRIDGE_ITEM_SLUG);
      return null;
    } catch (error) {
      if (error instanceof ApiError) return error.code;
      throw error;
    }
  };

  const unsubscribes = [
    // Runs whenever a child's time or rules change, so the door closes even while nobody touches it.
    ctx.tracker.subscribe({
      onChildEvents(profileId) {
        for (const [socket, session] of [...sockets]) {
          if (session.role !== 'child' || session.profileId !== profileId) continue;
          const reason = denial(session);
          if (reason) reject(socket, reason);
        }
      },
    }),
    ctx.sessions.onRevoke((sessionId) => {
      for (const [socket, session] of [...sockets]) if (session.id === sessionId) reject(socket, 'session_ended');
    }),
  ];

  const cleanup = () => {
    if (closed) return;
    closed = true;
    for (const unsubscribe of unsubscribes) unsubscribe();
    for (const socket of sockets.keys()) socket.terminate();
    sockets.clear();
    flushNow();
  };
  app.addHook('preClose', async () => cleanup());
  app.addHook('onClose', async () => cleanup());

  const apply = (session: AuthSession, message: FridgeClientMessage): FridgeServerMessage => {
    const actor = { profileId: session.role === 'child' ? session.profileId : null };
    switch (message.type) {
      case 'add':
        return { type: 'upsert', item: toWire(store.add(actor, message)) };
      case 'move': {
        const view = store.moveDeferred(message.id, message);
        scheduleFlush();
        return { type: 'upsert', item: toWire(view) };
      }
      case 'edit':
        return { type: 'upsert', item: toWire(store.edit(actor, message.id, message.payload)) };
      case 'delete':
        return { type: 'delete', id: store.remove(message.id).id };
    }
  };

  app.get('/ws/fridge', { websocket: true }, (socket: WebSocket, request) => {
    if (closed) {
      socket.terminate();
      return;
    }
    socket.on('error', (error) => request.log.warn(error, 'fridge socket error'));
    const session = ctx.sessions.authenticate(request);
    const reason = session ? denial(session) : 'unauthenticated';
    if (!session || reason) {
      reject(socket, reason ?? 'unauthenticated');
      return;
    }
    sockets.set(socket, session);

    let windowStart = ctx.clock.monotonicMs();
    let received = 0;
    let beatAt = -Infinity;
    const beat = () => {
      if (session.role !== 'child') return;
      const now = ctx.clock.monotonicMs();
      if (now - beatAt < HEARTBEAT_THROTTLE_MS) return;
      beatAt = now;
      const itemId = ctx.content.findBySlug(FRIDGE_ITEM_SLUG)?.id ?? null;
      ctx.tracker.heartbeat(session.id, { wing: 'explore', itemId, active: true });
    };
    const fail = (code: string, message: string) => sendTo(socket, { type: 'error', ...errorBody(code, message) });

    socket.on('message', (data) => {
      // A rejected socket may still deliver messages while it closes.
      if (!sockets.has(socket)) return;
      const now = ctx.clock.monotonicMs();
      if (now - windowStart >= RATE_WINDOW_MS) {
        windowStart = now;
        received = 0;
      }
      if (++received > MAX_MESSAGES_PER_WINDOW) return fail('slow_down', 'The fridge needs a moment to catch up');

      beat();
      if (!sockets.has(socket)) return;
      const denied = denial(session);
      if (denied) return reject(socket, denied);

      let json: unknown;
      try {
        json = JSON.parse(String(data));
      } catch {
        return fail('invalid_json', 'Message is not valid JSON');
      }
      const parsed = fridgeClientMessageSchema.safeParse(json);
      if (!parsed.success) return fail('invalid_message', 'Unknown or malformed message');
      try {
        broadcast(apply(session, parsed.data));
      } catch (error) {
        if (error instanceof ApiError) return fail(error.code, error.message);
        request.log.error(error, 'fridge message failed');
        fail('internal_error', 'Something went wrong');
      }
    });
    socket.on('close', () => {
      sockets.delete(socket);
      try {
        flushNow();
      } catch (error) {
        request.log.error(error, 'fridge flush on disconnect failed');
      }
    });

    beat();
    if (!sockets.has(socket)) return;
    sendTo(socket, { type: 'snapshot', items: store.list().map(toWire) });
  });

  return {
    broadcastUpserted(ids) {
      for (const id of ids) {
        const view = store.find(id);
        if (view) broadcast({ type: 'upsert', item: toWire(view) });
      }
    },
    broadcastDeleted(ids) {
      for (const id of ids) broadcast({ type: 'delete', id });
    },
  };
}
