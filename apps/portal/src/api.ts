import type {
  AdminContentBulkPatch,
  AdminContentBulkResult,
  AdminContentItem,
  AdminContentResponse,
  ApiErrorBody,
  AuditPage,
  Bootstrap,
  CapportAck,
  CapportStatus,
  CaregiverSession,
  CatalogItem,
  CatalogQueryInput,
  CatalogResponse,
  ChildProfile,
  ChildSession,
  ClockSync,
  ClockSyncResult,
  CreateProfile,
  CreditsResponse,
  Device,
  DeviceList,
  FamilyBoard,
  FavoritesResponse,
  Health,
  KidLogin,
  OverrideDecision,
  ProfileList,
  SetOverride,
  SetupComplete,
  SetupResult,
  SimAddDevice,
  SimSetClock,
  SimSetQuota,
  SimState,
  Story,
  StoryBookmark,
  StudioKind,
  UnknownDevicePolicy,
  UpdateDevice,
  UpdateProfile,
  UsbListing,
} from '@kidnet/shared';
import { catalogUrl } from './lib/catalog.js';
import {
  backupFileName,
  type BackupFile,
  type BackupRestored,
  type ByoInstall,
  type ByoInstalled,
  type KidpackInstalled,
  type MaintenanceMinutes,
  type MaintenanceStatus,
  type SystemHealth,
  type UsbBrowse,
  type UsbDrives,
  type UsbEjected,
  type UsbInspection,
  type UsbTarget,
  type ZimInstall,
  type ZimInstalled,
} from './lib/phase6.js';

export interface HouseholdCreation {
  id: string;
  studioKind: StudioKind;
  title: string;
  thumbnailUrl: string | null;
  sizeBytes: number;
  isPinnedFridge: boolean;
  createdAt: string;
  updatedAt: string;
  child: { id: string; name: string; avatarKey: string; accentColor: string };
}

export interface CreationExport extends HouseholdCreation {
  data: unknown;
  export: { fileName: string; exportedAt: string; formatVersion: 1 };
}

export interface AdminFridgeItem {
  id: string;
  authorProfileId: string | null;
  authorName: string | null;
  kind: 'magnet_word' | 'sticker' | 'note' | 'creation_pin';
  payload: Record<string, unknown>;
  posX: number;
  posY: number;
  rotationDeg: number;
  zIndex: number;
  updatedAt: string;
  thumbnailUrl: string | null;
}

export type GazetteStatus = 'pending' | 'published' | 'archived';

export interface AdminGazetteArticle {
  id: string;
  issueDate: string;
  category: 'fun_fact' | 'trivia' | 'riddle' | 'featured_article' | 'kid_submission';
  title: string;
  bodyMd: string;
  answerMd: string | null;
  minAge: number;
  authorLabel: string;
  authorProfileId: string | null;
  status: GazetteStatus;
  createdAt: string;
}

export class ApiFailure extends Error {
  constructor(
    /** `0` when KidNet could not be reached at all. */
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'ApiFailure';
  }
}

const UNREACHABLE = 'KidNet is not answering. Check that this device is still on the KidNet Wi-Fi.';

/** Fired when a dashboard request finds that the caregiver's session has ended. */
export const SIGNED_OUT_EVENT = 'kidnet:signed-out';

interface RequestOptions {
  body?: unknown;
  method?: string;
  signal?: AbortSignal;
  keepalive?: boolean;
}

/** Sends the request, and turns every kind of refusal into an `ApiFailure`. */
async function send(path: string, options: RequestOptions): Promise<Response> {
  const { body, signal, keepalive } = options;
  const method = options.method ?? (body === undefined ? 'GET' : 'POST');
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      signal,
      ...(keepalive && { keepalive: true }),
      ...(body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiFailure(0, 'unreachable', UNREACHABLE);
  }
  if (!response.ok) {
    const json = (await response.json().catch(() => null)) as unknown;
    if (path.startsWith('/api/admin/') && (response.status === 401 || response.status === 403)) {
      window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
    }
    const failure = (json as Partial<ApiErrorBody> | null)?.error;
    const retryAfter = Number(response.headers.get('retry-after'));
    throw new ApiFailure(
      response.status,
      failure?.code ?? 'unknown',
      failure?.message ?? UNREACHABLE,
      retryAfter > 0 ? retryAfter : null,
    );
  }
  return response;
}

const notInstalled = () => new ApiFailure(404, 'not_found', 'KidNet does not have this yet');

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options);
  if (response.status === 204) return undefined as T;
  const json = (await response.json().catch(() => null)) as unknown;
  // Without a matching route, a web server may answer with the portal page itself.
  if (json === null) throw notInstalled();
  return json as T;
}

const post = <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body });

export const api = {
  health: (signal?: AbortSignal) => request<Health>('/api/health', { signal }),
  bootstrap: (signal?: AbortSignal) => request<Bootstrap>('/api/bootstrap', { signal }),
  capport: (signal?: AbortSignal) => request<CapportStatus>('/api/capport', { signal }),
  ackCapport: () => post<CapportAck>('/api/capport/ack'),
  completeSetup: (setup: SetupComplete) => post<SetupResult>('/api/setup/complete', setup),

  me: () => request<ChildSession>('/api/session/me'),
  kidLogin: (login: KidLogin) => post<ChildSession>('/api/auth/kid/login', login),
  parentLogin: (passcode: string) => post<CaregiverSession>('/api/auth/parent/login', { passcode }),
  resetPasscode: (passcode: string) =>
    post<CaregiverSession>('/api/auth/parent/reset-passcode', { passcode }),
  logout: () => post<{ ok: true }>('/api/auth/logout'),

  catalog: (query: CatalogQueryInput, signal?: AbortSignal) =>
    request<CatalogResponse>(catalogUrl(query), { signal }),
  surprise: (signal?: AbortSignal) => request<CatalogItem>('/api/catalog/surprise', { signal }),
  setFavorite: (contentId: string, isFavorite: boolean) =>
    request<FavoritesResponse>(`/api/favorites/${encodeURIComponent(contentId)}`, {
      method: isFavorite ? 'POST' : 'DELETE',
    }),
  story: (slug: string, signal?: AbortSignal) =>
    request<Story>(`/api/stories/${encodeURIComponent(slug)}`, { signal }),
  saveStoryBookmark: (
    slug: string,
    body: { chapterIndex: number; position: number },
    options: { keepalive?: boolean } = {},
  ) =>
    request<{ bookmark: StoryBookmark }>(`/api/stories/${encodeURIComponent(slug)}/bookmark`, {
      method: 'PUT',
      body,
      keepalive: options.keepalive,
    }),
  credits: (signal?: AbortSignal) => request<CreditsResponse>('/api/credits', { signal }),
};

const profilePath = (id: string, action = '') =>
  `/api/admin/profiles/${encodeURIComponent(id)}${action && `/${action}`}`;

export const adminApi = {
  overview: () => request<FamilyBoard>('/api/admin/overview'),
  pauseAll: () => post<FamilyBoard>('/api/admin/pause-all'),
  setPaused: (id: string, paused: boolean) => post(profilePath(id, paused ? 'pause' : 'resume')),
  addBonus: (id: string, minutes: number) => post(profilePath(id, 'bonus'), { minutes }),
  overrideBedtime: (id: string, untilIso: string | null) =>
    post(profilePath(id, 'bedtime-override'), { untilIso }),

  profiles: (signal?: AbortSignal) => request<ProfileList>('/api/admin/profiles', { signal }),
  createProfile: (profile: CreateProfile) => post<ChildProfile>('/api/admin/profiles', profile),
  updateProfile: (id: string, body: UpdateProfile) =>
    request<ChildProfile>(profilePath(id), { method: 'PUT', body }),
  archiveProfile: (id: string) => request<{ ok: true }>(profilePath(id), { method: 'DELETE' }),

  devices: (signal?: AbortSignal) => request<DeviceList>('/api/admin/devices', { signal }),
  updateDevice: (body: UpdateDevice) => request<Device>('/api/admin/devices', { method: 'PATCH', body }),
  setDevicePolicy: (unknownDevicePolicy: UnknownDevicePolicy) =>
    request<DeviceList>('/api/admin/devices/policy', { method: 'PATCH', body: { unknownDevicePolicy } }),

  content: (signal?: AbortSignal) => request<AdminContentResponse>('/api/admin/content', { signal }),
  updateContent: (body: AdminContentBulkPatch) =>
    request<AdminContentBulkResult>('/api/admin/content/bulk', { method: 'PATCH', body }),
  updateContentItem: (id: string, body: Omit<AdminContentBulkPatch, 'itemIds'>) =>
    request<AdminContentItem>(`/api/admin/content/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  setOverride: (body: SetOverride) =>
    request<{ profileId: string; contentId: string; decision: OverrideDecision; note: string | null }>(
      '/api/admin/overrides',
      { method: 'PUT', body },
    ),
  removeOverride: (profileId: string, contentId: string) =>
    request<{ ok: true }>(`/api/admin/overrides?${new URLSearchParams({ profileId, contentId })}`, {
      method: 'DELETE',
    }),

  syncClock: (body: ClockSync) => post<ClockSyncResult>('/api/admin/system/clock', body),
  audit: (before?: number, signal?: AbortSignal) =>
    request<AuditPage>(`/api/admin/audit?limit=25${before === undefined ? '' : `&before=${before}`}`, { signal }),

  creations: (query: { profileId?: string; studioKind?: StudioKind } = {}, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (query.profileId) params.set('profileId', query.profileId);
    if (query.studioKind) params.set('studioKind', query.studioKind);
    const qs = params.toString();
    return request<{ creations: HouseholdCreation[] }>(`/api/admin/creations${qs ? `?${qs}` : ''}`, { signal });
  },
  creationDetail: (id: string) => request<CreationExport>(`/api/admin/creations/${encodeURIComponent(id)}`),
  deleteCreation: (id: string) =>
    request<{ ok: true }>(`/api/admin/creations/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  fridge: (signal?: AbortSignal) => request<{ items: AdminFridgeItem[] }>('/api/admin/fridge', { signal }),
  deleteFridgeItem: (id: string) =>
    request<{ ok: true }>(`/api/admin/fridge/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearFridge: () => post<{ removed: number }>('/api/admin/fridge/clear'),

  gazette: (status?: GazetteStatus, signal?: AbortSignal) =>
    request<{ articles: AdminGazetteArticle[] }>(
      `/api/admin/gazette${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      { signal },
    ),
  approveGazette: (id: string) =>
    post<{ article: AdminGazetteArticle }>(`/api/admin/gazette/${encodeURIComponent(id)}/approve`),
  archiveGazette: (id: string) =>
    post<{ article: AdminGazetteArticle }>(`/api/admin/gazette/${encodeURIComponent(id)}/archive`),
  deleteGazette: (id: string) =>
    request<{ ok: true }>(`/api/admin/gazette/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  usbDrives: (signal?: AbortSignal) => request<UsbDrives>('/api/admin/usb/drives', { signal }),
  usbBrowse: ({ drive, path }: UsbTarget, signal?: AbortSignal) =>
    request<UsbBrowse>(`/api/admin/usb/browse?${new URLSearchParams({ drive, path })}`, { signal }),
  usbInspect: (body: UsbTarget & { allowPersonalNonCommercial?: boolean }, signal?: AbortSignal) =>
    request<UsbInspection>('/api/admin/usb/inspect', { method: 'POST', body, signal }),
  usbInstallKidpack: (body: UsbTarget & { allowPersonalNonCommercial?: boolean }) =>
    post<KidpackInstalled>('/api/admin/usb/install/kidpack', body),
  usbInstallZim: (body: ZimInstall) => post<ZimInstalled>('/api/admin/usb/install/zim', body),
  usbInstallByo: (body: ByoInstall) => post<ByoInstalled>('/api/admin/usb/install/byo', body),
  usbEject: (drive: string) => post<UsbEjected>('/api/admin/usb/eject', { drive }),
  usbPreviewBytes: async ({ drive, path }: UsbTarget, signal?: AbortSignal): Promise<{ buffer: ArrayBuffer; contentType: string }> => {
    const response = await send(`/api/admin/usb/preview?${new URLSearchParams({ drive, path })}`, { signal });
    return {
      buffer: await response.arrayBuffer(),
      contentType: response.headers.get('content-type') ?? 'application/octet-stream',
    };
  },
  usbPreviewRuntimeBytes: async (
    assetPath: string,
    signal?: AbortSignal,
  ): Promise<{ buffer: ArrayBuffer; contentType: string }> => {
    const safePath = assetPath.split('/').map(encodeURIComponent).join('/');
    const response = await send(`/api/admin/usb/preview-runtime/${safePath}`, { signal });
    return {
      buffer: await response.arrayBuffer(),
      contentType: response.headers.get('content-type') ?? 'application/octet-stream',
    };
  },

  maintenance: (signal?: AbortSignal) => request<MaintenanceStatus>('/api/admin/maintenance', { signal }),
  openMaintenance: (minutes: MaintenanceMinutes) =>
    post<MaintenanceStatus>('/api/admin/maintenance/open', { minutes }),
  closeMaintenance: () => post<MaintenanceStatus>('/api/admin/maintenance/close'),

  /** The backup exactly as the server wrote it, so that its checksum stays true. */
  backup: async (): Promise<{ fileName: string; blob: Blob }> => {
    const response = await send('/api/admin/backup', {});
    if (!response.headers.get('content-type')?.includes('json')) throw notInstalled();
    return {
      fileName: backupFileName(response.headers.get('content-disposition')),
      blob: await response.blob(),
    };
  },
  restoreBackup: (backup: BackupFile) => post<BackupRestored>('/api/admin/backup/restore', backup),

  systemHealth: (signal?: AbortSignal) => request<SystemHealth>('/api/admin/system/health', { signal }),
};

export const simApi = {
  state: () => request<SimState>('/api/dev/sim/state'),
  selectClient: (mac: string) => post<SimState>('/api/dev/sim/active-client', { mac }),
  addDevice: (device: SimAddDevice) => post<SimState>('/api/dev/sim/devices', device),
  resetCapport: (mac?: string) => post<SimState>('/api/dev/sim/capport/reset', { mac }),
  setClock: (change: SimSetClock) => post<SimState>('/api/dev/sim/clock', change),
  advanceClock: (seconds: number) => post<SimState>('/api/dev/sim/clock/advance', { seconds }),
  resetClock: () => post<SimState>('/api/dev/sim/clock/reset'),
  setQuota: (change: SimSetQuota) => post<SimState>('/api/dev/sim/quota', change),
  usb: (path: string) => request<UsbListing>(`/api/dev/sim/usb?path=${encodeURIComponent(path)}`),
};

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const statusOf = (error: unknown): number | null =>
  error instanceof ApiFailure ? error.status : null;

/** True for features whose server part is not installed yet. */
export const isMissing = (error: unknown): boolean => statusOf(error) === 404;

/** The answer, or `fallback` when this KidNet does not have the route yet. */
export async function orWhenMissing<T, F>(answer: Promise<T>, fallback: F): Promise<T | F> {
  try {
    return await answer;
  } catch (error) {
    if (isMissing(error)) return fallback;
    throw error;
  }
}
