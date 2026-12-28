import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { chmod, constants, copyFile, mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** The dot keeps ContentRegistry and kiwix-serve from loading unfinished work. */
const PREFIX = '.usb-';
const NEW = 'new';
const PREVIOUS = 'previous';

const exists = async (path: string) => (await stat(path).catch(() => null)) !== null;

/**
 * Prepares files on the same disk as `root`, then swaps them in with renames. Whatever they replace
 * is kept until the end, so a failed install puts everything back.
 */
export class Staging {
  readonly #swapped: string[] = [];

  private constructor(
    private readonly root: string,
    private readonly dir: string,
  ) {}

  /** Runs `work`, and undoes every swap if it throws. */
  static async run<T>(roots: readonly string[], work: (...areas: Staging[]) => Promise<T>): Promise<T> {
    const areas: Staging[] = [];
    try {
      for (const root of roots) {
        const area = new Staging(root, join(root, `${PREFIX}${randomUUID()}`));
        await mkdir(area.newDir, { recursive: true });
        areas.push(area);
        await mkdir(join(area.dir, PREVIOUS));
      }
      return await work(...areas);
    } catch (error) {
      for (const area of areas) await area.#rollback();
      throw error;
    } finally {
      for (const area of areas) await rm(area.dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  get newDir(): string {
    return join(this.dir, NEW);
  }

  /** Moves `<newDir>/<name>` to `<root>/<name>`. */
  async swapIn(name: string): Promise<void> {
    const target = join(this.root, name);
    if (await exists(target)) await rename(target, join(this.dir, PREVIOUS, name));
    this.#swapped.push(name);
    await rename(join(this.newDir, name), target);
  }

  async #rollback(): Promise<void> {
    for (const name of this.#swapped.reverse()) {
      const target = join(this.root, name);
      const previous = join(this.dir, PREVIOUS, name);
      await rm(target, { recursive: true, force: true, maxRetries: 3 });
      if (await exists(previous)) await rename(previous, target);
    }
  }
}

/** After a power cut: puts back anything that was moved aside, then removes unfinished work. */
export function recoverInterruptedInstalls(
  roots: readonly string[],
  onError: (error: unknown) => void,
): void {
  for (const root of roots) {
    if (!existsSync(root)) continue;
    try {
      for (const folder of readdirSync(root).filter((name) => name.startsWith(PREFIX))) {
        const previous = join(root, folder, PREVIOUS);
        for (const name of existsSync(previous) ? readdirSync(previous) : []) {
          if (!existsSync(join(root, name))) renameSync(join(previous, name), join(root, name));
        }
        rmSync(join(root, folder), { recursive: true, force: true, maxRetries: 3 });
      }
    } catch (error) {
      onError(error);
    }
  }
}

/** Copies a file and waits until it is on the disk. Permissions never come from the USB drive. */
export async function copyDurably(source: string, target: string): Promise<void> {
  await copyFile(source, target, constants.COPYFILE_EXCL);
  await chmod(target, 0o640);
  const handle = await open(target, 'r+');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Runs tasks one after another, so two installs can never fight over the same pack or disk space. */
export function createQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (task) => {
    const result = last.then(task);
    last = result.catch(() => {});
    return result;
  };
}
