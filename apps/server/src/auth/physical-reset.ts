import { existsSync, unlinkSync } from 'node:fs';
import type { Database } from 'better-sqlite3';
import type { AuditLog } from '../db/audit.js';
import type { SystemConfig } from '../db/system-config.js';
import type { CaregiverStore } from './caregivers.js';

export interface PhysicalResetDeps {
  db: Database;
  systemConfig: SystemConfig;
  caregivers: CaregiverStore;
  audit: AuditLog;
}

/**
 * Forgotten-passcode recovery: whoever can put a file on the boot partition owns the appliance.
 * Runs once at startup. Returns true when a reset was carried out.
 *
 * Throws when the file cannot be deleted. Resetting anyway would clear the passcode again on
 * every boot, leaving the caregiver account open to anyone on the Wi-Fi.
 */
export function applyPhysicalReset(file: string | null, deps: PhysicalResetDeps): boolean {
  if (file === null || !existsSync(file)) return false;
  unlinkSync(file);

  deps.db.transaction(() => {
    // Always revoke any existing caregiver sessions so no prior cookie survives a physical reset.
    deps.db.prepare("DELETE FROM sessions WHERE role = 'caregiver'").run();
    // Before setup there is no passcode to recover, and the wizard will ask for one.
    if (deps.caregivers.get()) {
      deps.caregivers.clearPasscodes();
      deps.systemConfig.set('passcode_reset_required', true);
    }
    deps.audit.record({ action: 'physical_passcode_reset' });
  })();
  return true;
}
