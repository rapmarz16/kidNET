import { readFileSync, readdirSync, readlinkSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';

export interface UsbDrive {
  id: string;
  label: string;
  mountPath: string;
  simulated: boolean;
  ejected: boolean;
}

export const DRIVE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const MOCK_DRIVE_ID = 'mock-usb';
const LABELS_DIR = '/dev/disk/by-label';

/** Volume labels by device name, e.g. `sda1`. udev writes unusual characters as `\x20`. */
function volumeLabels(): Map<string, string> {
  const labels = new Map<string, string>();
  try {
    for (const name of readdirSync(LABELS_DIR)) {
      const bytes = name.replace(/\\x([0-9a-f]{2})/gi, (_, hex: string) => `%${hex}`);
      labels.set(basename(readlinkSync(join(LABELS_DIR, name))), safeDecode(bytes) ?? name);
    }
  } catch {
    // Labels are only a convenience.
  }
  return labels;
}

function safeDecode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/** Mounted USB drives: one folder each under `usbRoot`, plus the simulator's mock drive. */
export class UsbDrives {
  /** Drives ejected without a command that unmounts them, with the mount they were ejected from. */
  readonly #ejected = new Map<string, string>();

  constructor(private readonly ctx: AppContext) {}

  list(): UsbDrive[] {
    const { usbRoot, devSim, mockUsbDir } = this.ctx.config;
    const drives: UsbDrive[] = [];
    if (usbRoot !== null) {
      const labels = volumeLabels();
      for (const id of mountedIds(usbRoot)) {
        const label = labels.get(id) ?? `USB drive (${id})`;
        drives.push(this.#drive(id, label, join(usbRoot, id), false));
      }
    }
    if (devSim && isDirectory(mockUsbDir)) {
      drives.push(this.#drive(MOCK_DRIVE_ID, 'Mock USB drive', mockUsbDir, true));
    }
    return drives;
  }

  require(id: string): UsbDrive {
    const drive = this.list().find((candidate) => candidate.id === id);
    if (!drive) throw new ApiError(404, 'usb_drive_not_found', 'That USB drive is not plugged in');
    if (drive.ejected) {
      throw new ApiError(409, 'usb_ejected', 'That USB drive was ejected. Unplug it and plug it in again');
    }
    return drive;
  }

  /** Returns whether a program was run to unmount the drive. */
  async eject(drive: UsbDrive): Promise<boolean> {
    const command = this.ctx.config.usbEjectCommand;
    if (command === null || drive.simulated) {
      this.#ejected.set(drive.id, mountMarker(drive.mountPath));
      return false;
    }
    try {
      await this.ctx.runCommand(command, [drive.id]);
    } catch (error) {
      throw new ApiError(500, 'usb_eject_failed', 'The USB drive could not be ejected', { cause: error });
    }
    return true;
  }

  #drive(id: string, label: string, mountPath: string, simulated: boolean): UsbDrive {
    // The same name can come back as a different mount after the drive is plugged in again.
    const ejected = this.#ejected.get(id) === mountMarker(mountPath);
    if (!ejected) this.#ejected.delete(id);
    return { id, label, mountPath, simulated, ejected };
  }
}

function mountedIds(root: string): string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && DRIVE_ID.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return []; // Nothing has been plugged in since boot.
  }
}

function isDirectory(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

function mountMarker(path: string): string {
  const stats = statSync(path, { throwIfNoEntry: false });
  return `${stats?.dev}:${stats?.ino}:${stats?.birthtimeMs}:${mountId(path)}`;
}

/** The kernel's number for the mount at `path`. Always empty outside Linux. */
function mountId(path: string): string {
  try {
    const line = readFileSync('/proc/self/mountinfo', 'utf8')
      .split('\n')
      .find((entry) => entry.split(' ')[4] === path);
    return line?.split(' ')[0] ?? '';
  } catch {
    return '';
  }
}
