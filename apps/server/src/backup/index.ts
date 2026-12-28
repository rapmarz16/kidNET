import type { FastifyInstance } from 'fastify';
import { registerCaregiverRoutes } from '../admin/scope.js';
import type { AppContext } from '../context.js';
import { readHealth } from './health.js';
import { exportBackup, parseBackup, restoreBackup } from './store.js';

/** The same limit as `/api/admin/backup/` in system/pi-os/templates/nginx/kidnet.conf. */
const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

export interface BackupModuleOptions {
  beforeExport?: () => void;
}

/** `/api/admin/backup` and `/api/admin/system/health`. */
export function registerBackupModule(
  app: FastifyInstance,
  ctx: AppContext,
  options: BackupModuleOptions = {},
): void {
  registerCaregiverRoutes(app, ctx, '/api/admin/backup', (admin, record) => {
    admin.get('/', (request, reply) => {
      options.beforeExport?.();
      const backup = exportBackup(ctx);
      record(request, { action: 'backup_exported', detail: { profiles: backup.data.profiles.length } });
      const date = backup.exportedAt.slice(0, 10);
      return reply
        .header('content-disposition', `attachment; filename="kidnet-backup-${date}.json"`)
        .send(backup);
    });

    admin.post('/restore', { bodyLimit: MAX_BACKUP_BYTES }, (request) => {
      const data = parseBackup(request.body);
      const restored = restoreBackup(ctx, data, (counts) =>
        record(request, { action: 'backup_restored', detail: { ...counts } }),
      );
      return { ok: true, restored };
    });
  });

  registerCaregiverRoutes(app, ctx, '/api/admin/system/health', (admin) => {
    admin.get('/', () => readHealth(ctx));
  });
}
