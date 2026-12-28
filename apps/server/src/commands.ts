import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const COMMAND_TIMEOUT_MS = 30_000;

/** Runs `<command> <args...>` and rejects when it fails. */
export type CommandRunner = (command: string, args: readonly string[]) => Promise<void>;

/** Without a shell, so no argument can ever be read as more than one word. */
export const execCommand: CommandRunner = async (command, args) => {
  await promisify(execFile)(command, [...args], { timeout: COMMAND_TIMEOUT_MS, windowsHide: true });
};
