import type {
  ApiErrorBody,
  CapportAck,
  CapportStatus,
  Health,
  SimAddDevice,
  SimSetClock,
  SimSetQuota,
  SimState,
  UsbListing,
} from '@kidnet/shared';

async function request<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    method,
    signal,
    ...(body !== undefined && {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) {
    const failure = (await response.json().catch(() => null)) as Partial<ApiErrorBody> | null;
    throw new Error(failure?.error?.message ?? 'KidNet is not answering. Is the server running?');
  }
  return (await response.json()) as T;
}

export const api = {
  health: (signal?: AbortSignal) => request<Health>('/api/health', undefined, 'GET', signal),
  capport: (signal?: AbortSignal) => request<CapportStatus>('/api/capport', undefined, 'GET', signal),
  ackCapport: () => request<CapportAck>('/api/capport/ack', undefined, 'POST'),
};

export const simApi = {
  state: () => request<SimState>('/api/dev/sim/state'),
  selectClient: (mac: string) => request<SimState>('/api/dev/sim/active-client', { mac }),
  addDevice: (device: SimAddDevice) => request<SimState>('/api/dev/sim/devices', device),
  resetCapport: (mac?: string) => request<SimState>('/api/dev/sim/capport/reset', { mac }),
  setClock: (change: SimSetClock) => request<SimState>('/api/dev/sim/clock', change),
  advanceClock: (seconds: number) => request<SimState>('/api/dev/sim/clock/advance', { seconds }),
  resetClock: () => request<SimState>('/api/dev/sim/clock/reset', undefined, 'POST'),
  setQuota: (change: SimSetQuota) => request<SimState>('/api/dev/sim/quota', change),
  usb: (path: string) => request<UsbListing>(`/api/dev/sim/usb?path=${encodeURIComponent(path)}`),
};

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
