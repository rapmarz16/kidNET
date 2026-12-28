import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { registerExploreAdminRoutes } from './admin-routes.js';
import { FridgeStore } from './fridge-store.js';
import { registerFridgeSocket, type FridgeHub } from './fridge-ws.js';
import { GazetteStore } from './gazette-store.js';
import { registerExploreRoutes } from './routes.js';

export interface ExploreModule {
  fridgeHub: FridgeHub;
  flushFridge: () => void;
}

/** The Family Fridge and The Daily Acorn. The other Explore Wing sites need no server code. */
export function registerExploreModule(app: FastifyInstance, ctx: AppContext): ExploreModule {
  const fridge = new FridgeStore(ctx.db, ctx.clock);
  const gazette = new GazetteStore(ctx.db, ctx.clock, ctx.systemConfig);
  gazette.seed();
  const hub = registerFridgeSocket(app, ctx, fridge);
  registerExploreRoutes(app, ctx, fridge, gazette);
  registerExploreAdminRoutes(app, ctx, fridge, hub, gazette);
  return { fridgeHub: hub, flushFridge: () => fridge.flushPendingMoves() };
}
