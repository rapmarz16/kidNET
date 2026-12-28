import { PackError, type Issue } from '@kidnet/pack-builder';
import { ApiError } from '../errors.js';

export interface UsbIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  file?: string;
}

export function toUsbIssue({ severity, code, message, path }: Issue): UsbIssue {
  return { severity, code, message, ...(path !== undefined && { file: path }) };
}

export const errorIssue = (code: string, message: string): UsbIssue => ({ severity: 'error', code, message });

/** Turns a rejected pack into an answer that says what is wrong with it. */
export function rejected(error: PackError): ApiError {
  const [first, ...rest] = error.issues.filter(({ severity }) => severity === 'error');
  const where = first?.path === undefined ? '' : `${first.path}: `;
  const more = rest.length === 0 ? '' : ` (and ${rest.length} more)`;
  return new ApiError(422, first?.code ?? 'archive-invalid', `${where}${first?.message ?? 'the pack is damaged'}${more}`, {
    cause: error,
  });
}

export function requireSpace(requiredBytes: number, freeBytes: number): void {
  if (freeBytes < requiredBytes) {
    throw new ApiError(507, 'insufficient_space', 'There is not enough free space to install this');
  }
}
