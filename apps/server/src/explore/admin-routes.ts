import { idSchema } from '@kidnet/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireCaregiver, type CaregiverAuth } from '../auth/guards.js';
import type { AppContext } from '../context.js';
import type { AuditEvent } from '../db/audit.js';
import type { FridgeStore, FridgeView } from './fridge-store.js';
import type { FridgeHub } from './fridge-ws.js';
import { GAZETTE_STATUSES, type GazetteArticle, type GazetteStore } from './gazette-store.js';

const paramsSchema = z.object({ id: idSchema });
const gazetteQuerySchema = z.object({
  status: z.preprocess((value) => (value === '' ? undefined : value), z.enum(GAZETTE_STATUSES).optional()),
});

/** Caregiver moderation of the fridge and the newspaper. The guard runs before any body is parsed. */
export function registerExploreAdminRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  fridge: FridgeStore,
  hub: FridgeHub,
  gazette: GazetteStore,
): void {
  const callers = new WeakMap<FastifyRequest, CaregiverAuth>();
  const record = (request: FastifyRequest, event: Omit<AuditEvent, 'caregiverId'>) =>
    ctx.audit.record({ ...event, caregiverId: callers.get(request)!.caregiverId });
  const idOf = (request: FastifyRequest) => paramsSchema.parse(request.params).id;

  void app.register(
    async (admin) => {
      admin.addHook('onRequest', async (request) => {
        callers.set(request, requireCaregiver(ctx, request));
      });

      // --- The Family Fridge -----------------------------------------------------

      admin.get('/fridge', (): { items: FridgeView[] } => ({ items: fridge.list() }));

      admin.delete('/fridge/:id', (request): { ok: true } => {
        const id = idOf(request);
        ctx.db.transaction(() => {
          const { kind, authorProfileId } = fridge.remove(id);
          record(request, {
            action: 'fridge_item_removed',
            target: ['fridge_item', id],
            detail: { kind, authorProfileId },
          });
        })();
        hub.broadcastDeleted([id]);
        return { ok: true };
      });

      admin.post('/fridge/clear', (request): { removed: number } => {
        const ids = ctx.db.transaction(() => {
          const removed = fridge.clear();
          record(request, { action: 'fridge_cleared', detail: { count: removed.length } });
          return removed;
        })();
        hub.broadcastDeleted(ids);
        return { removed: ids.length };
      });

      // --- The Daily Acorn -------------------------------------------------------

      admin.get('/gazette', (request): { articles: GazetteArticle[] } => ({
        articles: gazette.list(gazetteQuerySchema.parse(request.query).status),
      }));

      const decide = (path: string, status: 'published' | 'archived', action: string) =>
        admin.post(`/gazette/:id/${path}`, (request): { article: GazetteArticle } =>
          ctx.db.transaction(() => {
            const article = gazette.setStatus(idOf(request), status);
            record(request, { action, target: ['gazette_article', article.id], detail: { title: article.title } });
            return { article };
          })(),
        );
      decide('approve', 'published', 'gazette_approved');
      decide('archive', 'archived', 'gazette_archived');

      admin.delete('/gazette/:id', (request): { ok: true } => {
        ctx.db.transaction(() => {
          const { id, title } = gazette.remove(idOf(request));
          record(request, { action: 'gazette_deleted', target: ['gazette_article', id], detail: { title } });
        })();
        return { ok: true };
      });
    },
    { prefix: '/api/admin' },
  );
}
