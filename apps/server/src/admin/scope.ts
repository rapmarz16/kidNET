import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireCaregiver } from '../auth/guards.js';
import type { AppContext } from '../context.js';
import type { AuditEvent } from '../db/audit.js';

/** Logs an event as the caregiver who sent the request. */
export type RecordAudit = (request: FastifyRequest, event: Omit<AuditEvent, 'caregiverId'>) => void;

/** Caregiver-only routes under `prefix`. The guard runs before any body is parsed. */
export function registerCaregiverRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  prefix: string,
  routes: (admin: FastifyInstance, record: RecordAudit) => void,
): void {
  const callers = new WeakMap<FastifyRequest, string>();
  void app.register(
    async (admin) => {
      admin.addHook('onRequest', async (request) => {
        callers.set(request, requireCaregiver(ctx, request).caregiverId);
      });
      routes(admin, (request, event) =>
        ctx.audit.record({ ...event, caregiverId: callers.get(request)! }),
      );
    },
    { prefix },
  );
}
