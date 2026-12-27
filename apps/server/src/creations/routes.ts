import { STUDIO_KINDS, idSchema } from '@kidnet/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireCaregiver, requireChild, type ChildAuth } from '../auth/guards.js';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requireTime } from '../proxy/gate.js';
import { MAX_PROJECT_BYTES, type Creation, type CreationRow, type CreationStore, type CreationSummary } from './store.js';
import { MAX_THUMBNAIL_BYTES, parseThumbnail } from './thumbnail.js';

/** A full project and preview, with room for base64 and the JSON around them. */
const BODY_LIMIT = MAX_PROJECT_BYTES + Math.ceil((MAX_THUMBNAIL_BYTES * 4) / 3) + 64 * 1024;

export const creationParams = z.object({ id: idSchema });
export const studioKindFilter = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.enum(STUDIO_KINDS).optional(),
);
const listQuery = z.object({ studioKind: studioKindFilter });

const title = z.string().trim().min(1).max(80);
const data = z.unknown().refine((value) => value !== undefined && value !== null, 'is required');
const thumbnail = z.string().transform(parseThumbnail).optional();
const createSchema = z.object({ studioKind: z.enum(STUDIO_KINDS), title, data, thumbnail });
const updateSchema = z.object({
  title: title.optional(),
  data: z.unknown().refine((value) => value !== null, 'must not be null').optional(),
  thumbnail,
});

/** Lets a gallery show the picture, and nothing in it run or load anything, even in its own tab. */
const THUMBNAIL_CSP = "default-src 'none'; frame-ancestors 'self'; sandbox";

export const creationNotFound = () => new ApiError(404, 'creation_not_found', 'No such creation');

/** `/api/creations`: a child's own saved studio projects. */
export function registerCreationRoutes(app: FastifyInstance, ctx: AppContext, store: CreationStore): void {
  const callers = new WeakMap<FastifyRequest, ChildAuth>();
  const profileIdOf = (request: FastifyRequest) => callers.get(request)!.profileId;
  /** Another child's creation looks exactly like one that does not exist. */
  const ownCreation = (request: FastifyRequest): CreationRow => {
    const row = store.find(creationParams.parse(request.params).id);
    if (row?.profile_id !== profileIdOf(request)) throw creationNotFound();
    return row;
  };

  void app.register(async (own) => {
    // Runs before the body is read. `requireTime` also allows the two-minute save grace.
    own.addHook('onRequest', async (request) => {
      const child = requireChild(ctx, request);
      if (!ctx.profiles.require(child.profileId).enabledWings.includes('create')) {
        throw new ApiError(403, 'wing_disabled', 'This wing is closed for you right now');
      }
      requireTime(ctx, child.profileId, 'create');
      callers.set(request, child);
    });

    own.get('/', (request): { creations: CreationSummary[] } => ({
      creations: store.list(profileIdOf(request), listQuery.parse(request.query).studioKind),
    }));

    own.get('/:id', (request): Creation => store.read(ownCreation(request)));

    own.post('/', { bodyLimit: BODY_LIMIT }, (request, reply) => {
      const input = createSchema.parse(request.body);
      return reply.code(201).send(store.create(profileIdOf(request), input));
    });

    own.put('/:id', { bodyLimit: BODY_LIMIT }, (request): Creation => {
      const row = ownCreation(request);
      return store.update(row, updateSchema.parse(request.body));
    });

    own.delete('/:id', (request) => {
      store.remove(ownCreation(request));
      return { ok: true };
    });

    own.post('/:id/pin', (request): CreationSummary => store.setPinned(ownCreation(request), true));
    own.delete('/:id/pin', (request): CreationSummary => store.setPinned(ownCreation(request), false));
  }, { prefix: '/api/creations' });

  /** Outside the guard above, because the fridge and the caregiver's gallery show these too. */
  app.get('/api/creations/:id/thumbnail', (request, reply) => {
    const session = ctx.sessions.authenticate(request);
    if (session?.role === 'caregiver') requireCaregiver(ctx, request);
    const viewer = session?.role === 'caregiver' ? null : requireChild(ctx, request);
    const row = store.find(creationParams.parse(request.params).id);
    const isVisible = row && (!viewer || row.profile_id === viewer.profileId || row.is_pinned_fridge === 1);
    const picture = isVisible ? store.openThumbnail(row) : null;
    if (!picture) throw creationNotFound();
    return reply
      .header('content-security-policy', THUMBNAIL_CSP)
      .header('x-content-type-options', 'nosniff')
      .header('content-length', picture.size)
      .type(picture.format === 'svg' ? 'image/svg+xml' : 'image/png')
      .send(picture.stream);
  });
}
