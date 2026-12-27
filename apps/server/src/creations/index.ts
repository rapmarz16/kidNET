import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { registerCreationAdminRoutes } from './admin-routes.js';
import { registerCreationRoutes } from './routes.js';
import { CreationStore, type CreationFridgeSync } from './store.js';

export interface CreationsModuleOptions {
  fridge?: CreationFridgeSync;
}

/** The Create Wing's saved projects, for children and for their caregivers. */
export function registerCreationsModule(
  app: FastifyInstance,
  ctx: AppContext,
  options: CreationsModuleOptions = {},
): void {
  const store = new CreationStore(ctx.db, ctx.clock, ctx.config.creationsDir, options.fridge);
  registerCreationRoutes(app, ctx, store);
  registerCreationAdminRoutes(app, ctx, store);
}
