import type { EventEmitter } from 'node:events';

const FORCE_EXIT_MS = 5_000;

export interface Closable {
  close(): PromiseLike<unknown>;
}

/** Closes WebSockets, HTTP and SQLite (via the app's close hooks) on SIGINT or SIGTERM. */
export function installShutdownHandlers(
  app: Closable,
  signals: Pick<EventEmitter, 'on'> = process,
  exit: (code: number) => void = (code) => process.exit(code),
): void {
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    setTimeout(() => exit(1), FORCE_EXIT_MS).unref();
    try {
      await app.close();
      exit(0);
    } catch (error) {
      console.error('Shutdown failed', error);
      exit(1);
    }
  };
  signals.on('SIGINT', shutdown);
  signals.on('SIGTERM', shutdown);
}
