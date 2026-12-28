import { readFileSync } from 'node:fs';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';

export const MAINTENANCE_MINUTES = [15, 30, 60] as const;
export type MaintenanceMinutes = (typeof MAINTENANCE_MINUTES)[number];

const MAX_WINDOW_MS = Math.max(...MAINTENANCE_MINUTES) * 60_000;
/** Routers restart and cables wobble, so a short break does not end the window. */
const UNPLUGGED_AFTER_MS = 10_000;

export interface MaintenanceStatus {
  active: boolean;
  untilIso: string | null;
  remainingSeconds: number;
  ethInterface: string;
  /** `null` when this system cannot tell. */
  ethLinkUp: boolean | null;
  wlanAirGapped: true;
}

type CloseReason = 'expired' | 'manual' | 'unplugged';

interface OpenWindow {
  /** Wall-clock deadline, kept across restarts. */
  untilMs: number;
  /** The same deadline on the clock that never jumps, so setting the time cannot extend a window. */
  monotonicEnd: number;
  linkWasUp: boolean;
  linkDownSince: number | null;
}

/** The time-limited Ethernet uplink of docs/04 §4.2. The kids' Wi-Fi is never part of it. */
export class MaintenanceWindow {
  #open: OpenWindow | null = null;
  /** Firewall commands run one after another, so a late "close" cannot undo a newer "open". */
  #commands: Promise<unknown> = Promise.resolve();

  readonly #readLinkUp: () => boolean | null;

  constructor(
    private readonly ctx: AppContext,
    private readonly onError: (error: unknown) => void,
    readLinkUp?: () => boolean | null,
  ) {
    this.#readLinkUp = readLinkUp ?? (() => this.#sysfsLinkUp());
    const stored = ctx.systemConfig.get('maintenance_until');
    if (stored === null) return;
    const now = ctx.clock.now();
    const untilMs = Date.parse(stored);
    // Further away than any window can be: the clock went backwards, so the deadline means nothing.
    const isPlausible = untilMs - now <= MAX_WINDOW_MS;
    const left = isPlausible ? Math.max(0, untilMs - now) : 0;
    this.#open = {
      untilMs,
      monotonicEnd: ctx.clock.monotonicMs() + left,
      linkWasUp: false,
      linkDownSince: null,
    };
  }

  /** Makes the firewall agree with the stored state after a start, when it may say anything. */
  async start(): Promise<void> {
    this.tick();
    if (this.#open === null) await this.#run('close').catch(this.onError);
  }

  /** Closes the window if its time is over or the cable has been pulled out. */
  tick(): void {
    const open = this.#open;
    if (!open) return;
    if (this.#msLeft(open) <= 0) return this.#expire('expired');

    const now = this.ctx.clock.monotonicMs();
    const linkUp = this.#linkUp();
    if (linkUp === true) open.linkWasUp = true;
    if (linkUp !== false || !open.linkWasUp) open.linkDownSince = null;
    else {
      open.linkDownSince ??= now;
      if (now - open.linkDownSince >= UNPLUGGED_AFTER_MS) this.#expire('unplugged');
    }
  }

  status(): MaintenanceStatus {
    this.tick();
    const open = this.#open;
    return {
      active: open !== null,
      untilIso: open && new Date(open.untilMs).toISOString(),
      remainingSeconds: open ? Math.ceil(this.#msLeft(open) / 1000) : 0,
      ethInterface: this.ctx.config.ethInterface,
      ethLinkUp: this.#linkUp(),
      wlanAirGapped: true,
    };
  }

  /** Starts a window, or restarts the countdown of an open one. */
  async open(minutes: MaintenanceMinutes): Promise<string> {
    await this.#run('open', String(minutes)).catch((error: unknown) => {
      throw new ApiError(500, 'maintenance_failed', 'Ethernet maintenance could not be started', { cause: error });
    });
    const untilMs = this.ctx.clock.now() + minutes * 60_000;
    this.#open = {
      untilMs,
      monotonicEnd: this.ctx.clock.monotonicMs() + minutes * 60_000,
      linkWasUp: false,
      linkDownSince: null,
    };
    const untilIso = new Date(untilMs).toISOString();
    this.ctx.systemConfig.set('maintenance_until', untilIso);
    return untilIso;
  }

  /** Returns false when nothing was open. If the uplink cannot be closed, the window stays open. */
  async close(): Promise<boolean> {
    this.tick();
    if (!this.#open) return false;
    await this.#run('close').catch((error: unknown) => {
      throw new ApiError(500, 'maintenance_failed', 'Ethernet maintenance could not be closed', { cause: error });
    });
    // It may have expired while the command was running.
    if (!this.#open) return false;
    this.#forget();
    return true;
  }

  /** Waits for firewall commands that are still running. */
  async settled(): Promise<void> {
    await this.#commands;
  }

  #expire(reason: CloseReason): void {
    this.#forget();
    this.ctx.audit.record({ action: 'maintenance_closed', detail: { reason } });
    // maintenance-mode.sh also gives the firewall rule its own timeout, in case this fails.
    this.#run('close').catch(this.onError);
  }

  #forget(): void {
    this.#open = null;
    this.ctx.systemConfig.set('maintenance_until', null);
  }

  #msLeft({ untilMs, monotonicEnd }: OpenWindow): number {
    const { clock } = this.ctx;
    return Math.min(untilMs - clock.now(), monotonicEnd - clock.monotonicMs());
  }

  #run(...args: ['open', string] | ['close']): Promise<void> {
    const command = this.ctx.config.maintenanceCommand;
    if (command === null) return Promise.resolve();
    const result = this.#commands.then(() => this.ctx.runCommand(command, args));
    this.#commands = result.catch(() => {});
    return result;
  }

  #linkUp(): boolean | null {
    return this.#readLinkUp();
  }

  #sysfsLinkUp(): boolean | null {
    if (process.platform !== 'linux') return null;
    try {
      return readFileSync(`/sys/class/net/${this.ctx.config.ethInterface}/carrier`, 'utf8').trim() === '1';
    } catch (error) {
      // An interface that is switched off has no readable carrier state.
      return (error as NodeJS.ErrnoException).code === 'EINVAL' ? false : null;
    }
  }
}
