import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach } from 'vitest';
import { buildApp, type BuildAppOptions } from '../src/app.js';
import { loadConfig } from '../src/config/index.js';

const cleanups: Array<() => unknown> = [];

/** Runs after the test, newest first, so apps close before their folders are removed. */
export function onCleanup(cleanup: () => unknown): void {
  cleanups.push(cleanup);
}

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()!();
});

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'kidnet-test-'));
  onCleanup(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

export async function testApp(
  env: NodeJS.ProcessEnv = {},
  options?: BuildAppOptions,
): Promise<FastifyInstance> {
  const dir = tempDir();
  const app = await buildApp(
    loadConfig({
      KIDNET_DB_PATH: join(dir, 'kidnet.db'),
      KIDNET_MOCK_USB_DIR: join(dir, 'usb'),
      KIDNET_MOCK_LEASE_FILE: join(dir, 'dnsmasq.leases'),
      KIDNET_PACKS_DIR: join(dir, 'packs'),
      KIDNET_CREATIONS_DIR: join(dir, 'creations'),
      KIDNET_ZIMS_DIR: join(dir, 'zims'),
      ...env,
    }),
    options,
  );
  onCleanup(() => app.close());
  return app;
}

export const simApp = () => testApp({ KIDNET_DEV_SIM: '1' });
