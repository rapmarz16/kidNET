import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS } from '@kidnet/shared';
import { z } from 'zod';

/** Both src/config and dist/config sit four levels below the repository root. */
const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

export interface ServerConfig {
  host: string;
  port: number;
  dbPath: string;
  /** Gates every simulator feature. Only the exact value `KIDNET_DEV_SIM=1` enables it. */
  devSim: boolean;
  mockUsbDir: string;
  /** Mirror of the simulated DHCP leases, in dnsmasq's own format. */
  mockLeaseFile: string;
  /** Leases written by the real dnsmasq, or `null` to identify clients by IP only. */
  leaseFile: string | null;
  /** Cookie-signing key, created on first boot. */
  secretKeyPath: string;
  /** Creating this file asks for a parent passcode reset at the next start. `null` disables that. */
  resetPinFile: string | null;
  /** Program that sets the system clock from an ISO time argument, or `null` when there is none. */
  clockCommand: string | null;
  /** Installed content packs, one folder per pack slug. */
  packsDir: string;
  /** Saved Create Wing project payloads and thumbnails. */
  creationsDir: string;
  /** Where kiwix-serve listens. Only kidnet-server may talk to it. */
  kiwixUrl: string;
  /** Let nginx send pack files (`X-Accel-Redirect`) instead of streaming them from Node. */
  useXAccel: boolean;
}

const PI_LEASE_FILE = '/run/kidnet/dnsmasq.leases';
const PI_RESET_PIN_FILE = '/boot/firmware/KIDNET_RESET_PIN';
const PI_PACKS_DIR = '/srv/kidnet/packs';
const PI_CREATIONS_DIR = '/srv/kidnet/creations';

const envSchema = z.object({
  KIDNET_HOST: z.string().min(1).default('127.0.0.1'),
  KIDNET_PORT: z.coerce.number().int().min(0).max(65535).default(PORTS.server),
  KIDNET_DB_PATH: z.string().min(1).default('.dev-data/kidnet.db'),
  KIDNET_DEV_SIM: z.string().optional(),
  KIDNET_MOCK_USB_DIR: z.string().min(1).default('.dev-data/mock-usb'),
  KIDNET_MOCK_LEASE_FILE: z.string().min(1).default('.dev-data/dnsmasq.leases'),
  KIDNET_LEASE_FILE: z.string().min(1).optional(),
  KIDNET_SECRET_KEY_PATH: z.string().min(1).optional(),
  KIDNET_RESET_PIN_FILE: z.string().min(1).optional(),
  KIDNET_CLOCK_COMMAND: z.string().min(1).optional(),
  KIDNET_PACKS_DIR: z.string().min(1).optional(),
  KIDNET_CREATIONS_DIR: z.string().min(1).optional(),
  KIDNET_KIWIX_URL: z.url({ protocol: /^http$/ }).default(`http://127.0.0.1:${PORTS.kiwix}`),
  KIDNET_USE_X_ACCEL: z.string().default('0'),
});

/** Relative paths resolve from the repository root, whichever directory npm runs in. */
export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): ServerConfig {
  const parsed = envSchema.parse(env);
  const devSim = parsed.KIDNET_DEV_SIM === '1';
  const isAppliance = platform === 'linux' && !devSim;
  const defaultLeaseFile = isAppliance ? PI_LEASE_FILE : null;
  const dbPath = resolve(REPO_ROOT, parsed.KIDNET_DB_PATH);
  return {
    host: parsed.KIDNET_HOST,
    port: parsed.KIDNET_PORT,
    dbPath,
    devSim,
    mockUsbDir: resolve(REPO_ROOT, parsed.KIDNET_MOCK_USB_DIR),
    mockLeaseFile: resolve(REPO_ROOT, parsed.KIDNET_MOCK_LEASE_FILE),
    leaseFile: parsed.KIDNET_LEASE_FILE
      ? resolve(REPO_ROOT, parsed.KIDNET_LEASE_FILE)
      : defaultLeaseFile,
    secretKeyPath: parsed.KIDNET_SECRET_KEY_PATH
      ? resolve(REPO_ROOT, parsed.KIDNET_SECRET_KEY_PATH)
      : join(dirname(dbPath), 'secret.key'),
    resetPinFile: parsed.KIDNET_RESET_PIN_FILE
      ? resolve(REPO_ROOT, parsed.KIDNET_RESET_PIN_FILE)
      : isAppliance
        ? PI_RESET_PIN_FILE
        : null,
    clockCommand: parsed.KIDNET_CLOCK_COMMAND ?? null,
    packsDir: resolve(
      REPO_ROOT,
      parsed.KIDNET_PACKS_DIR ?? (isAppliance ? PI_PACKS_DIR : '.dev-data/packs'),
    ),
    creationsDir: resolve(
      REPO_ROOT,
      parsed.KIDNET_CREATIONS_DIR ?? (isAppliance ? PI_CREATIONS_DIR : '.dev-data/creations'),
    ),
    kiwixUrl: parsed.KIDNET_KIWIX_URL.replace(/\/+$/, ''),
    useXAccel: parsed.KIDNET_USE_X_ACCEL === '1',
  };
}
