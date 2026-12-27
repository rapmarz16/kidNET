import type { FastifyInstance } from 'fastify';
import { requireCaregiver, requireChild } from '../auth/guards.js';
import type { AppContext } from '../context.js';
import { FRIDGE_ITEM_SLUG, GAZETTE_ITEM_SLUG, requireExplore } from './access.js';
import type { FridgeStore, FridgeView } from './fridge-store.js';
import {
  submissionSchema,
  type GazetteArticle,
  type GazetteEdition,
  type GazetteStore,
} from './gazette-store.js';

export function registerExploreRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  fridge: FridgeStore,
  gazette: GazetteStore,
): void {
  app.get('/api/fridge', (request): { items: FridgeView[] } => {
    if (ctx.sessions.authenticate(request)?.role === 'caregiver') {
      requireCaregiver(ctx, request);
    } else {
      requireExplore(ctx, requireChild(ctx, request).profileId, FRIDGE_ITEM_SLUG);
    }
    return { items: fridge.list() };
  });

  app.get('/api/gazette', (request): GazetteEdition => {
    const { profileId } = requireChild(ctx, request);
    requireExplore(ctx, profileId, GAZETTE_ITEM_SLUG);
    return gazette.edition(profileId, ctx.profiles.require(profileId).ageTier);
  });

  app.post('/api/gazette/submissions', (request, reply): { article: GazetteArticle } => {
    const { profileId } = requireChild(ctx, request);
    requireExplore(ctx, profileId, GAZETTE_ITEM_SLUG);
    const article = gazette.submit(ctx.profiles.require(profileId), submissionSchema.parse(request.body));
    reply.code(201);
    return { article };
  });
}
