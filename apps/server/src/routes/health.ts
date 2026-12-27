import type { Health } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { isWalMode } from '../db/index.js';

export function registerHealthRoute(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/health', (): Health => {
    const clock = ctx.clock.snapshot();
    return {
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      clockIso: clock.clockIso,
      realClockIso: clock.realClockIso,
      clockOffsetMs: clock.offsetMs,
      clockMultiplier: clock.multiplier,
      walMode: isWalMode(ctx.db),
      devSimEnabled: ctx.config.devSim,
      schemaVersion: ctx.schemaVersion,
    };
  });
}
