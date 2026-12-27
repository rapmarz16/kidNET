import type { ApiErrorBody, StudioKind } from '@kidnet/shared';

export interface CreationSummary {
  id: string;
  studioKind: StudioKind;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface Creation<T = unknown> extends CreationSummary {
  /** Studio-specific project JSON. */
  data: T;
}

export interface CreationInput<T = unknown> {
  studioKind: StudioKind;
  title: string;
  data: T;
  /** `data:image/png;base64,...` preview. */
  thumbnail?: string;
}

export type CreationUpdate<T = unknown> = Partial<Omit<CreationInput<T>, 'studioKind'>>;

export interface CreationsClient {
  list(): Promise<CreationSummary[]>;
  get<T = unknown>(id: string): Promise<Creation<T>>;
  create<T>(input: CreationInput<T>): Promise<Creation<T>>;
  update<T>(id: string, changes: CreationUpdate<T>): Promise<Creation<T>>;
  delete(id: string): Promise<void>;
}

export class KidnetApiError extends Error {
  override readonly name = 'KidnetApiError';
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function toApiError(response: Response): Promise<KidnetApiError> {
  const body = (await response.json().catch(() => null)) as Partial<ApiErrorBody> | null;
  return new KidnetApiError(
    response.status,
    body?.error?.code ?? 'http_error',
    body?.error?.message ?? `Request failed with status ${response.status}`,
  );
}

export interface CreationsClientOptions {
  /** Defaults to the current origin. */
  baseUrl?: string;
  fetch?: typeof fetch;
}

/** Client for `/api/creations`. The server side of this contract arrives with a later phase. */
export function createCreationsClient(options: CreationsClientOptions = {}): CreationsClient {
  const root = `${options.baseUrl ?? ''}/api/creations`;
  // Looked up per call and called unbound: browsers reject fetch with a foreign `this`.
  const doFetch: typeof fetch = (input, init) => (options.fetch ?? globalThis.fetch)(input, init);

  async function request(method: string, url: string, body?: unknown): Promise<Response> {
    const init: RequestInit = { method, credentials: 'same-origin' };
    if (body !== undefined) {
      init.headers = { 'content-type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    const response = await doFetch(url, init);
    if (!response.ok) throw await toApiError(response);
    return response;
  }

  const itemUrl = (id: string) => `${root}/${encodeURIComponent(id)}`;

  return {
    async list() {
      const body = (await (await request('GET', root)).json()) as { creations: CreationSummary[] };
      return body.creations;
    },
    async get<T>(id: string) {
      return (await (await request('GET', itemUrl(id))).json()) as Creation<T>;
    },
    async create<T>(input: CreationInput<T>) {
      return (await (await request('POST', root, input)).json()) as Creation<T>;
    },
    async update<T>(id: string, changes: CreationUpdate<T>) {
      return (await (await request('PUT', itemUrl(id), changes)).json()) as Creation<T>;
    },
    async delete(id) {
      await request('DELETE', itemUrl(id));
    },
  };
}
