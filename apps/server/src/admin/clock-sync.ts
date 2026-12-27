import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import type { VirtualClock } from '../sim/virtual-clock.js';

const COMMAND_TIMEOUT_MS = 10_000;

/** Sets the appliance's wall clock. */
export interface ClockSyncAdapter {
  setTime(time: Date): Promise<void>;
}

export function virtualClockSync(clock: VirtualClock): ClockSyncAdapter {
  return {
    async setTime(time) {
      clock.setNow(time.getTime());
    },
  };
}

/** Runs `<command> <UTC ISO time>` without a shell. The command must also update any hardware clock. */
export function commandClockSync(command: string): ClockSyncAdapter {
  return {
    async setTime(time) {
      await promisify(execFile)(command, [time.toISOString()], { timeout: COMMAND_TIMEOUT_MS });
    },
  };
}

/** Returns false when this system has no way to set its clock. */
export async function syncClock(ctx: AppContext, isoTime: string): Promise<boolean> {
  const adapter = ctx.clockSync;
  if (!adapter) return false;
  // Time already used belongs to the day it was used on.
  ctx.tracker.tickAll();
  try {
    await ctx.sessions.acrossClockChange(() => adapter.setTime(new Date(isoTime)));
  } catch (error) {
    throw new ApiError(500, 'clock_sync_failed', 'The clock could not be set', { cause: error });
  }
  return true;
}
