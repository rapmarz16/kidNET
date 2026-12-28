import websocket from '@fastify/websocket';
import type { Database } from 'better-sqlite3';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { commandClockSync, virtualClockSync, type ClockSyncAdapter } from './admin/clock-sync.js';
import { registerAdminRoutes } from './admin/routes.js';
import { registerArcadeModule } from './arcade/index.js';
import { registerBackupModule } from './backup/index.js';
import { CaregiverStore } from './auth/caregivers.js';
import { applyPhysicalReset } from './auth/physical-reset.js';
import { loadSecretKey } from './auth/secret-key.js';
import { SessionStore } from './auth/sessions.js';
import { AckStore } from './capport/ack-store.js';
import { identifyByConnection, type IdentifyClient } from './capport/client-identity.js';
import { createDnsmasqIdentity } from './capport/dnsmasq-leases.js';
import { registerCapportRoutes } from './capport/routes.js';
import { systemClock, type Clock } from './clock.js';
import { execCommand, type CommandRunner } from './commands.js';
import type { ServerConfig } from './config/index.js';
import { ContentRegistry } from './content/registry.js';
import { registerContentRoutes } from './content/routes.js';
import { ContentStore } from './content/store.js';
import type { AppContext } from './context.js';
import { registerCreationsModule } from './creations/index.js';
import { AuditLog } from './db/audit.js';
import { DeviceStore } from './db/devices.js';
import { openDatabase } from './db/index.js';
import { ProfileStore } from './db/profiles.js';
import { SystemConfig } from './db/system-config.js';
import { registerErrorHandling } from './errors.js';
import { registerExploreModule } from './explore/index.js';
import { registerMaintenanceModule } from './maintenance/index.js';
import { PolicyService } from './policy/service.js';
import { registerAppsRoutes } from './proxy/apps.js';
import { registerKiwixRoutes } from './proxy/kiwix.js';
import { QuotaTracker } from './quota/tracker.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerBootstrapRoutes } from './routes/bootstrap.js';
import { registerHealthRoute } from './routes/health.js';
import { createSimIdentity } from './sim/identity.js';
import { LeaseRegistry } from './sim/lease-registry.js';
import { ensureMockUsbDir } from './sim/mock-usb.js';
import { QuotaSimulator } from './sim/quota-sim.js';
import { registerSimRoutes, type Simulator } from './sim/routes.js';
import { VirtualClock } from './sim/virtual-clock.js';
import { recoverInterruptedInstalls, registerUsbModule } from './usb/index.js';
import { registerSessionSocket } from './ws/session.js';

const PROD_CONNECT_SRC = "'self' ws://kid.net";
const DEV_CONNECT_SRC =
  "'self' ws://127.0.0.1:3000 ws://127.0.0.1:5173 ws://localhost:3000 ws://localhost:5173";

export function buildContentSecurityPolicy(devSim: boolean): string {
  return [
    "default-src 'self'",
    `connect-src ${devSim ? DEV_CONNECT_SRC : PROD_CONNECT_SRC}`,
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export const CONTENT_SECURITY_POLICY = buildContentSecurityPolicy(false);

const MAX_WS_MESSAGE_BYTES = 64 * 1024;
const TRACKER_TICK_MS = 1_000;

export interface BuildAppOptions extends Pick<FastifyServerOptions, 'logger'> {
  /** Replaces how the wall clock is set. By default this follows the configuration. */
  clockSync?: ClockSyncAdapter;
  /** Replaces how helper programs are run. */
  runCommand?: CommandRunner;
  /** Optional extension hook for registering extra routes or WebSockets. */
  extraRoutes?: (app: FastifyInstance, ctx: AppContext) => void;
}

/** Everything that stores or enforces identity and rules. */
function createServices(db: Database, clock: Clock, config: ServerConfig) {
  const systemConfig = new SystemConfig(db, clock);
  const profiles = new ProfileStore(db, clock);
  const tracker = new QuotaTracker(db, clock, profiles, systemConfig);
  const policy = new PolicyService(db, clock, profiles, systemConfig);
  return {
    systemConfig,
    profiles,
    tracker,
    policy,
    audit: new AuditLog(db, clock),
    devices: new DeviceStore(db, clock, systemConfig),
    caregivers: new CaregiverStore(db, clock),
    sessions: new SessionStore(db, clock, loadSecretKey(config.secretKeyPath), tracker),
    content: new ContentStore(db, clock, policy),
    registry: new ContentRegistry(db, clock, config.packsDir),
  };
}

export async function buildApp(
  config: ServerConfig,
  { clockSync, runCommand = execCommand, extraRoutes, ...options }: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    ...options,
    // nginx on the same host supplies the client address; nobody else may.
    trustProxy: 'loopback',
  });
  const { db, schemaVersion } = openDatabase(config.dbPath);
  let tracker: QuotaTracker | undefined;
  // Runs after open sockets are closed, so nothing can still be using the database.
  app.addHook('onClose', () => {
    try {
      tracker?.close();
    } finally {
      db.close();
    }
  });

  try {
    let simulator: Simulator | null = null;
    if (config.devSim) {
      await ensureMockUsbDir(config.mockUsbDir);
      const clock = new VirtualClock();
      simulator = {
        clock,
        leases: new LeaseRegistry(config.mockLeaseFile, clock),
        quota: new QuotaSimulator(clock),
      };
    }
    const clock = simulator?.clock ?? systemClock;
    let identify: IdentifyClient = identifyByConnection;
    if (simulator) identify = createSimIdentity(simulator.leases);
    else if (config.leaseFile) identify = createDnsmasqIdentity(config.leaseFile, clock);
    const services = createServices(db, clock, config);
    const ctx: AppContext = {
      ...services,
      config,
      db,
      schemaVersion,
      clock,
      clockSync:
        clockSync ??
        (simulator
          ? virtualClockSync(simulator.clock)
          : config.clockCommand
            ? commandClockSync(config.clockCommand)
            : null),
      runCommand,
      acks: new AckStore(clock),
      identify,
      ...(simulator && { quotaSim: simulator.quota }),
    };

    try {
      if (applyPhysicalReset(config.resetPinFile, ctx)) {
        app.log.warn('Parent passcode cleared by the reset file on the boot partition');
      }
    } catch (error) {
      app.log.error(error, `Passcode reset skipped: ${config.resetPinFile} could not be deleted`);
    }
    recoverInterruptedInstalls([config.packsDir, config.zimsDir], (error) =>
      app.log.error(error, 'An interrupted USB import could not be tidied up'),
    );
    for (const { folder, reason } of ctx.registry.loadAll().skipped) {
      app.log.warn(`Content pack "${folder}" was not loaded: ${reason}`);
    }
    ctx.sessions.revokeExpired();
    ctx.tracker.restore();
    tracker = ctx.tracker;

    const tick = (announce?: boolean) => {
      ctx.tracker.tickAll(announce);
      ctx.sessions.revokeExpired();
    };
    const ticker = setInterval(() => {
      try {
        tick();
      } catch (error) {
        app.log.error(error, 'quota tick failed');
      }
    }, TRACKER_TICK_MS);
    ticker.unref();
    app.addHook('preClose', async () => clearInterval(ticker));

    const csp = buildContentSecurityPolicy(config.devSim);
    app.addHook('onRequest', async (request, reply) => {
      // Pack and article routes replace this once a request has passed the gate.
      if (/^\/(?:api|apps|kiwix)(?:[/?]|$)/.test(request.url)) reply.header('cache-control', 'no-store');
      reply.header('content-security-policy', csp);
      reply.header('referrer-policy', 'no-referrer');
      reply.header('x-content-type-options', 'nosniff');
    });
    registerErrorHandling(app);
    await app.register(websocket, { options: { maxPayload: MAX_WS_MESSAGE_BYTES } });

    registerHealthRoute(app, ctx);
    registerCapportRoutes(app, ctx);
    registerBootstrapRoutes(app, ctx);
    registerAuthRoutes(app, ctx);
    registerAdminRoutes(app, ctx);
    registerContentRoutes(app, ctx);
    registerAppsRoutes(app, ctx);
    registerKiwixRoutes(app, ctx);
    registerSessionSocket(app, ctx);
    const explore = registerExploreModule(app, ctx);
    registerCreationsModule(app, ctx, { fridge: explore.fridgeHub });
    registerArcadeModule(app, ctx);
    registerUsbModule(app, ctx);
    registerMaintenanceModule(app, ctx);
    registerBackupModule(app, ctx, { beforeExport: explore.flushFridge });
    extraRoutes?.(app, ctx);
    if (simulator) registerSimRoutes(app, simulator, ctx.acks, config.mockUsbDir, tick);
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
