import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { registerCaregiverRoutes } from '../admin/scope.js';
import type { AppContext } from '../context.js';
import { MAINTENANCE_MINUTES, MaintenanceWindow } from './window.js';

const TICK_MS = 1_000;
const openSchema = z.object({ minutes: z.literal(MAINTENANCE_MINUTES) });

/** `/api/admin/maintenance`: lets the appliance itself use Ethernet for a limited time. */
export function registerMaintenanceModule(app: FastifyInstance, ctx: AppContext): void {
  const maintenance = new MaintenanceWindow(ctx, (error) =>
    app.log.error(error, 'Ethernet maintenance could not be closed'),
  );
  const timer = setInterval(() => {
    try {
      maintenance.tick();
    } catch (error) {
      app.log.error(error, 'maintenance tick failed');
    }
  }, TICK_MS);
  timer.unref();
  // The server starts listening without waiting for the firewall.
  app.addHook('onReady', async () => {
    void maintenance.start();
  });
  app.addHook('preClose', async () => clearInterval(timer));
  app.addHook('onClose', async () => {
    clearInterval(timer);
    await maintenance.settled();
  });

  registerCaregiverRoutes(app, ctx, '/api/admin/maintenance', (admin, record) => {
    admin.get('/', () => maintenance.status());

    admin.post('/open', async (request) => {
      const { minutes } = openSchema.parse(request.body);
      const untilIso = await maintenance.open(minutes);
      record(request, { action: 'maintenance_opened', detail: { minutes, untilIso } });
      return maintenance.status();
    });

    admin.post('/close', async (request) => {
      if (await maintenance.close()) {
        record(request, { action: 'maintenance_closed', detail: { reason: 'manual' } });
      }
      return maintenance.status();
    });
  });
}
