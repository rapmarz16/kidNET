import { arcadeClientMessageSchema, arcadeRoomIdSchema, type ArcadeServerMessage } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import type { ChildAuth } from '../auth/guards.js';
import type { AppContext } from '../context.js';
import { ApiError, errorBody } from '../errors.js';
import { requirePermitted, requireTime } from '../proxy/gate.js';
import { SESSION_ENDED_CODE } from '../ws/session.js';
import { GAMES, type GameKind } from './games.js';
import type { Room, RoomConnection, RoomManager } from './rooms.js';

/** Close code for a room that has ended, or never existed. */
export const ROOM_NOT_FOUND_CODE = 4404;
/** Drawing sends about 20 messages a second. */
const MAX_MESSAGES_PER_SECOND = 60;
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;
const HEARTBEAT_THROTTLE_MS = 5_000;

/** Throws 403 unless the child may be in the Play Wing now. */
function requirePlayWing(ctx: AppContext, profileId: string): void {
  if (!ctx.profiles.require(profileId).enabledWings.includes('play')) {
    throw new ApiError(403, 'wing_disabled', 'This wing is closed for you right now');
  }
  requireTime(ctx, profileId, 'play');
}

/**
 * Throws 403 unless the child may play this kind of game now. When its catalog item is installed,
 * the parent's rules for that item apply as well.
 */
export function requireGame(ctx: AppContext, profileId: string, kind: GameKind): void {
  requirePlayWing(ctx, profileId);
  const item = ctx.content.findBySlug(GAMES[kind].slug);
  if (item) requirePermitted(ctx, profileId, item.id);
}

export function mayPlay(ctx: AppContext, profileId: string, kind: GameKind): boolean {
  try {
    requireGame(ctx, profileId, kind);
    return true;
  } catch (error) {
    if (error instanceof ApiError) return false;
    throw error;
  }
}

interface Client extends RoomConnection {
  auth: ChildAuth;
  room: Room;
}

/** `/ws/arcade/:roomId`: players' devices cannot reach each other, so the server is the table. */
export function registerArcadeSocket(app: FastifyInstance, ctx: AppContext, rooms: RoomManager): void {
  const clients = new Map<WebSocket, Client>();

  const drop = (socket: WebSocket, client: Client) => {
    clients.delete(socket);
    client.room.disconnect(client);
    socket.close(SESSION_ENDED_CODE, 'session_ended');
  };

  const unsubscribes = [
    // Pauses, bedtime, used-up time and rule changes all arrive here.
    ctx.tracker.subscribe({
      onChildEvents(profileId) {
        for (const [socket, client] of clients) {
          if (client.auth.profileId === profileId && !mayPlay(ctx, profileId, client.room.kind)) drop(socket, client);
        }
      },
    }),
    ctx.sessions.onRevoke((sessionId) => {
      for (const [socket, client] of clients) if (client.auth.id === sessionId) drop(socket, client);
    }),
  ];

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    for (const unsubscribe of unsubscribes) unsubscribe();
    rooms.close();
    for (const socket of clients.keys()) socket.terminate();
    clients.clear();
  };
  app.addHook('preClose', async () => cleanup());
  app.addHook('onClose', async () => cleanup());

  app.get('/ws/arcade/:roomId', { websocket: true }, (socket: WebSocket, request) => {
    if (closed) {
      socket.terminate();
      return;
    }
    socket.on('error', (error) => request.log.warn(error, 'arcade socket error'));

    const send = (message: ArcadeServerMessage) => {
      if (socket.readyState !== socket.OPEN) return;
      // A device that has stopped reading must not fill the Pi's memory.
      if (socket.bufferedAmount > MAX_BUFFERED_BYTES) socket.terminate();
      else socket.send(JSON.stringify(message));
    };
    const fail = (code: string, message: string) => send({ type: 'error', ...errorBody(code, message) });
    const refuse = (closeCode: number, code: string, message: string) => {
      fail(code, message);
      socket.close(closeCode, code);
    };

    const auth = ctx.sessions.authenticate(request);
    if (auth?.role !== 'child') return refuse(SESSION_ENDED_CODE, 'unauthenticated', 'Please sign in');
    const { profileId } = auth;
    const roomId = arcadeRoomIdSchema.safeParse((request.params as { roomId: string }).roomId);
    const room = roomId.success ? rooms.find(roomId.data) : null;
    try {
      ctx.tracker.tickAll();
      // A child who may not play at all must hear that first, not whether the room exists.
      if (room) requireGame(ctx, profileId, room.kind);
      else requirePlayWing(ctx, profileId);
    } catch (error) {
      if (error instanceof ApiError) return refuse(SESSION_ENDED_CODE, error.code, error.message);
      throw error;
    }
    if (!room) return refuse(ROOM_NOT_FOUND_CODE, 'room_not_found', 'That room has closed');

    const { name, ageTier } = ctx.profiles.require(profileId);
    const client: Client = {
      auth,
      room,
      child: { id: profileId, name, ageTier },
      send,
      close: (code, reason) => {
        clients.delete(socket);
        socket.close(code, reason);
      },
    };
    clients.set(socket, client);

    let beatAt = -Infinity;
    const beat = () => {
      const now = ctx.clock.monotonicMs();
      if (now - beatAt < HEARTBEAT_THROTTLE_MS) return;
      beatAt = now;
      const itemId = ctx.content.findBySlug(room.info.slug)?.id ?? null;
      ctx.tracker.heartbeat(auth.id, { wing: 'play', itemId, active: true });
    };

    let windowStart = 0;
    let messagesInWindow = 0;
    const isFlooding = () => {
      const now = performance.now();
      if (now - windowStart >= 1000) [windowStart, messagesInWindow] = [now, 0];
      return ++messagesInWindow > MAX_MESSAGES_PER_SECOND;
    };

    socket.on('message', (data) => {
      if (!clients.has(socket)) return;
      if (isFlooding()) return fail('too_fast', 'Slow down a little');
      // Counting this moment as play may be what uses up the last of the time.
      beat();
      if (!clients.has(socket)) return;
      room.touch();
      handle(String(data));
    });
    socket.on('close', () => {
      if (clients.delete(socket)) room.disconnect(client);
    });

    const handle = (raw: string) => {
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        return fail('invalid_json', 'Message is not valid JSON');
      }
      const parsed = arcadeClientMessageSchema.safeParse(json);
      if (!parsed.success) return fail('invalid_message', 'Unknown or malformed message');
      const message = parsed.data;
      try {
        if (message.type === 'join') room.join(client);
        else if (message.type === 'ready') room.setReady(client, message.ready);
        else if (message.type === 'start') room.start(client);
        else if (message.type === 'move') room.move(client, message.move);
        else room.leave(client);
      } catch (error) {
        if (error instanceof ApiError) return fail(error.code, error.message);
        request.log.error(error, 'arcade message failed');
        fail('internal_error', 'Something went wrong');
      }
    };

    room.connect(client);
    beat();
  });
}
