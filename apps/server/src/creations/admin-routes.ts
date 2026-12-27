import { idSchema } from '@kidnet/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireCaregiver, type CaregiverAuth } from '../auth/guards.js';
import type { AppContext } from '../context.js';
import { creationNotFound, creationParams, studioKindFilter } from './routes.js';
import type { CreationStore, HouseholdCreation } from './store.js';

const listQuery = z.object({
  profileId: z.preprocess((value) => (value === '' ? undefined : value), idSchema.optional()),
  studioKind: studioKindFilter,
});

export interface CreationExport extends HouseholdCreation {
  data: unknown;
  export: { fileName: string; exportedAt: string; formatVersion: 1 };
}

/** Safe on every file system, and still readable in any language. */
function fileName(title: string, kind: string): string {
  const words = title.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  return `${words || 'creation'}.${kind}.json`;
}

/** `/api/admin/creations`: the caregiver's gallery of everything the household has made. */
export function registerCreationAdminRoutes(app: FastifyInstance, ctx: AppContext, store: CreationStore): void {
  const callers = new WeakMap<FastifyRequest, CaregiverAuth>();
  const creationOf = (request: FastifyRequest): HouseholdCreation => {
    const creation = store.findHousehold(creationParams.parse(request.params).id);
    if (!creation) throw creationNotFound();
    return creation;
  };

  void app.register(async (admin) => {
    admin.addHook('onRequest', async (request) => {
      callers.set(request, requireCaregiver(ctx, request));
    });

    admin.get('/', (request): { creations: HouseholdCreation[] } => ({
      creations: store.household(listQuery.parse(request.query)),
    }));

    admin.get('/:id', (request): CreationExport => {
      const creation = creationOf(request);
      return {
        ...creation,
        data: store.read(store.find(creation.id)!).data,
        export: {
          fileName: fileName(creation.title, creation.studioKind),
          exportedAt: new Date(ctx.clock.now()).toISOString(),
          formatVersion: 1,
        },
      };
    });

    admin.delete('/:id', (request) => {
      const { id, title, studioKind, child } = creationOf(request);
      store.remove(store.find(id)!, () =>
        ctx.audit.record({
          caregiverId: callers.get(request)!.caregiverId,
          action: 'creation_deleted',
          target: ['creation', id],
          detail: { title, studioKind, profileId: child.id },
        }),
      );
      return { ok: true };
    });
  }, { prefix: '/api/admin/creations' });
}
