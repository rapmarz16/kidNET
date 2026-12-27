import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { registerCreationAdminRoutes } from './admin-routes.js';
import { registerCreationRoutes } from './routes.js';
import { CreationStore } from './store.js';

/** The Create Wing's saved projects, for children and for their caregivers. */
export function registerCreationsModule(app: FastifyInstance, ctx: AppContext): void {
  const store = new CreationStore(ctx.db, ctx.clock, ctx.config.creationsDir);
  registerCreationRoutes(app, ctx, store);
  registerCreationAdminRoutes(app, ctx, store);
}
