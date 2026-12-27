export interface Issue {
  /** Errors stop a pack from being built, verified or extracted. Warnings are only reported. */
  severity: 'error' | 'warning';
  code:
    | 'manifest-invalid'
    | 'license-missing'
    | 'license-not-allowed'
    | 'source-url-missing'
    | 'external-url'
    | 'executable'
    | 'unsafe-path'
    | 'file-missing'
    | 'thumbnail-too-large'
    | 'checksum-missing'
    | 'checksum-mismatch'
    | 'checksum-invalid'
    | 'archive-invalid';
  message: string;
  path?: string;
  line?: number;
}

export function errorsIn(issues: readonly Issue[]): Issue[] {
  return issues.filter((issue) => issue.severity === 'error');
}

export function formatIssue({ severity, code, message, path, line }: Issue): string {
  const where = path === undefined ? '' : ` ${path}${line === undefined ? '' : `:${line}`}`;
  return `${severity} [${code}]${where}: ${message}`;
}

/** A pack that must not be used, with every reason why. */
export class PackError extends Error {
  constructor(readonly issues: readonly Issue[]) {
    super(issues.map(formatIssue).join('\n'));
    this.name = 'PackError';
  }
}

export function packError(code: Issue['code'], message: string, path?: string): PackError {
  return new PackError([{ severity: 'error', code, message, ...(path !== undefined && { path }) }]);
}
