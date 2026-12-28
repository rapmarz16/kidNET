import type { Database } from 'better-sqlite3';
import type { ClockSyncAdapter } from './admin/clock-sync.js';
import type { CaregiverStore } from './auth/caregivers.js';
import type { SessionStore } from './auth/sessions.js';
import type { AckStore } from './capport/ack-store.js';
import type { IdentifyClient } from './capport/client-identity.js';
import type { Clock } from './clock.js';
import type { CommandRunner } from './commands.js';
import type { ServerConfig } from './config/index.js';
import type { ContentRegistry } from './content/registry.js';
import type { ContentStore } from './content/store.js';
import type { AuditLog } from './db/audit.js';
import type { DeviceStore } from './db/devices.js';
import type { ProfileStore } from './db/profiles.js';
import type { SystemConfig } from './db/system-config.js';
import type { PolicyService } from './policy/service.js';
import type { QuotaTracker } from './quota/tracker.js';
import type { QuotaSimulator } from './sim/quota-sim.js';

/** Dependencies shared by route modules. */
export interface AppContext {
  config: ServerConfig;
  db: Database;
  schemaVersion: number;
  clock: Clock;
  /** `null` when this system has no configured way to set its clock. */
  clockSync: ClockSyncAdapter | null;
  /** Runs the appliance's helper programs, never through a shell. */
  runCommand: CommandRunner;
  acks: AckStore;
  identify: IdentifyClient;
  systemConfig: SystemConfig;
  audit: AuditLog;
  profiles: ProfileStore;
  devices: DeviceStore;
  caregivers: CaregiverStore;
  sessions: SessionStore;
  tracker: QuotaTracker;
  /** Gates the catalog and every content request. */
  policy: PolicyService;
  content: ContentStore;
  registry: ContentRegistry;
  quotaSim?: QuotaSimulator;
}
