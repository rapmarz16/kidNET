import { slugSchema } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireChild } from '../auth/guards.js';
import type { ContentItem } from '../content/store.js';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requirePermitted, requireTime } from '../proxy/gate.js';
import { GAME_KINDS } from './games.js';
import { RoomManager, type RoomSummary } from './rooms.js';
import { ScoreStore, type Leaderboard } from './scores.js';
import { mayPlay, registerArcadeSocket, requireGame } from './ws.js';

const MAX_SCORE = 1_000_000_000;
const MAX_META_CHARS = 1024;

const scoreParams = z.object({ slug: slugSchema });
const scoreBody = z.object({
  score: z.int().min(0).max(MAX_SCORE),
  meta: z
    .record(z.string().min(1).max(40), z.json())
    .refine((meta) => JSON.stringify(meta).length <= MAX_META_CHARS, `must be at most ${MAX_META_CHARS} characters`)
    .nullish(),
});
const cozyBody = z.object({ enabled: z.boolean() });
const roomQuery = z.object({ game: z.enum(GAME_KINDS).optional() });
const roomBody = z.object({ game: z.enum(GAME_KINDS) });

/** The Play Wing's server side: household leaderboards and LAN multiplayer rooms. */
export function registerArcadeModule(app: FastifyInstance, ctx: AppContext): void {
  const scores = new ScoreStore(ctx.db, ctx.clock);
  const rooms = new RoomManager((error) => app.log.error(error, 'arcade room timer failed'));

  const findGame = (params: unknown): ContentItem => {
    const item = ctx.content.findBySlug(scoreParams.parse(params).slug);
    if (item?.wing !== 'play') throw new ApiError(404, 'content_not_found', 'No such game');
    return item;
  };

  // --- Leaderboards --------------------------------------------------------------

  app.get('/api/arcade/scores/:slug', (request): Leaderboard => {
    const { profileId } = requireChild(ctx, request);
    const item = findGame(request.params);
    requirePermitted(ctx, profileId, item.id);
    return scores.leaderboard(item, profileId);
  });

  app.post('/api/arcade/scores/:slug', (request): Leaderboard => {
    const { profileId } = requireChild(ctx, request);
    const item = findGame(request.params);
    requireTime(ctx, profileId, 'play');
    requirePermitted(ctx, profileId, item.id);
    const { score, meta } = scoreBody.parse(request.body);
    scores.submit(item.id, profileId, score, meta ?? null);
    return scores.leaderboard(item, profileId);
  });

  app.put('/api/arcade/cozy-mode', (request): { cozyMode: boolean } => {
    const { profileId } = requireChild(ctx, request);
    const { enabled } = cozyBody.parse(request.body);
    scores.setCozy(profileId, enabled);
    return { cozyMode: enabled };
  });

  // --- Multiplayer rooms ---------------------------------------------------------

  app.get('/api/arcade/rooms', (request): { rooms: RoomSummary[] } => {
    const { profileId } = requireChild(ctx, request);
    const { game } = roomQuery.parse(request.query);
    if (game) requireGame(ctx, profileId, game);
    return {
      rooms: rooms
        .list()
        .filter((room) => (!game || room.game === game) && mayPlay(ctx, profileId, room.game)),
    };
  });

  app.post('/api/arcade/rooms', (request, reply) => {
    const { profileId } = requireChild(ctx, request);
    const { game } = roomBody.parse(request.body);
    requireGame(ctx, profileId, game);
    const { id, name, ageTier } = ctx.profiles.require(profileId);
    const room = rooms.create(game, { id, name, ageTier });
    return reply.code(201).send({ room: room.summary() });
  });

  registerArcadeSocket(app, ctx, rooms);
}
