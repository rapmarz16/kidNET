import {
  AGE_TIERS,
  AGE_TIER_INFO,
  INPUT_MODES,
  type AccessLevel,
  type AgeTier,
  type InputMode,
  type ItemType,
  type Wing,
} from '@kidnet/shared';

// --- What the caregiver routes answer ------------------------------------------------

export type ByoExtension = 'swf' | 'sb3' | 'tic' | 'wasm';
export type UsbContentKind = 'kidpack' | 'zim' | ByoExtension;

export interface UsbDrive {
  id: string;
  label: string;
  mountPath: string;
  simulated: boolean;
  ejected: boolean;
}

export interface UsbDrives {
  drives: UsbDrive[];
  storage: { packsFreeBytes: number; packsTotalBytes: number };
}

export interface UsbBrowseEntry {
  name: string;
  /** Forward-slash path relative to the drive. */
  path: string;
  type: 'directory' | 'file';
  sizeBytes: number;
  /** `null` for folders and files KidNet does not import. */
  contentKind: UsbContentKind | null;
}

export interface UsbBrowse {
  drive: string;
  path: string;
  entries: UsbBrowseEntry[];
}

export interface UsbTarget {
  drive: string;
  path: string;
}

export interface UsbIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  file?: string;
}

interface SpaceCheck extends UsbTarget {
  requiredBytes: number;
  freeBytes: number;
  hasSpace: boolean;
  canInstall: boolean;
}

export interface KidpackInspection extends SpaceCheck {
  kind: 'kidpack';
  sizeBytes: number;
  pack: {
    slug: string;
    title: string;
    version: string;
    license: string;
    attribution: string | null;
    itemCount: number;
  };
  items: Array<{
    slug: string;
    title: string;
    wing: Wing;
    type: ItemType;
    minAge: number;
    maxAge: number;
    ageTiers: AgeTier[];
    licenseSpdx: string;
  }>;
  issues: UsbIssue[];
}

export interface ZimInspection extends SpaceCheck {
  kind: 'zim';
  sizeBytes: number;
  suggestedZimId: string;
  suggestedTitle: string;
  validMagic: boolean;
  issues: UsbIssue[];
}

export interface ByoFile {
  path: string;
  name: string;
  ext: ByoExtension;
  itemType: Extract<ItemType, 'ruffle_swf' | 'scratch_sb3' | 'tic80_cart' | 'wasm4_cart'>;
  sizeBytes: number;
  suggestedSlug: string;
  suggestedTitle: string;
  defaultInputModes: InputMode[];
  previewUrl: string;
}

export interface ByoInspection extends SpaceCheck {
  kind: 'byo';
  files: ByoFile[];
}

export type UsbInspection = KidpackInspection | ZimInspection | ByoInspection;

interface AudienceRules {
  minAge: number;
  maxAge: number;
  ageTiers: AgeTier[];
  accessLevelDefault: AccessLevel;
}

export interface KidpackInstalled {
  packId: string;
  slug: string;
  title: string;
  itemCount: number;
}

export interface ZimInstall extends UsbTarget, AudienceRules {
  title: string;
  summary?: string;
  license?: string;
  attribution?: string;
}

export interface ZimInstalled {
  packId: string;
  slug: string;
  zimId: string;
  kiwixReloaded: boolean;
}

export interface ByoInstallItem extends AudienceRules {
  path: string;
  title: string;
  wing?: Wing;
  genre?: string | null;
  inputModes: InputMode[];
}

export interface ByoInstall {
  drive: string;
  items: ByoInstallItem[];
}

export interface ByoInstalled {
  packId: string;
  slug: string;
  packs?: Array<{ packId: string; slug: string }>;
  installedCount: number;
  items: Array<{ slug: string; title: string; itemType: ItemType }>;
}

export interface UsbEjected {
  ok: true;
  drive: string;
  ejected: boolean;
  commandRan: boolean;
}

export const MAINTENANCE_MINUTES = [15, 30, 60] as const;
export type MaintenanceMinutes = (typeof MAINTENANCE_MINUTES)[number];

export interface MaintenanceStatus {
  active: boolean;
  untilIso: string | null;
  remainingSeconds: number;
  ethInterface: string;
  /** `null` when KidNet cannot tell. */
  ethLinkUp: boolean | null;
  wlanAirGapped: true;
}

export interface BackupFile {
  schemaVersion: 1;
  exportedAt: string;
  kidnetDbSchemaVersion: number;
  checksumSha256: string;
  data: Record<string, unknown>;
}

export interface BackupRestored {
  ok: true;
  restored: {
    profiles: number;
    devices: number;
    overrides: number;
    favorites: number;
    fridgeItems: number;
    gazetteArticles: number;
  };
}

export interface SystemHealth {
  uptimeSeconds: number;
  nodeVersion: string;
  platform: string;
  arch: string;
  memory: { rssBytes: number; heapUsedBytes: number; totalBytes: number; freeBytes: number };
  loadAvg: [number, number, number];
  cpuTempC: number | null;
  storage: {
    dbBytes: number;
    walBytes: number;
    packsFreeBytes: number;
    packsTotalBytes: number;
    creationsBytes: number;
  };
  wear: {
    walMode: boolean;
    journalMode: string;
    heartbeatFlushSeconds: number;
    tmpfsRunKidnet: boolean | null;
    nginxAccessLogOff: boolean | null;
    fridgeDragThrottled: boolean;
  };
}

// --- Sizes ---------------------------------------------------------------------------

/** `512 B`, `12 KB`, `3.5 MB`, `28.1 GB` */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kilobytes = Math.round(bytes / 1024);
  if (kilobytes < 1024) return `${kilobytes} KB`;
  const megabytes = bytes / 1024 ** 2;
  // Anything that would round up to `1024.0 MB` is shown as a gigabyte.
  if (megabytes < 1023.95) return `${megabytes.toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

// --- Maintenance window --------------------------------------------------------------

export interface MaintenanceReading {
  /** `null` when this KidNet does not have maintenance mode yet. */
  status: MaintenanceStatus | null;
  /** This device's time when `status` arrived. */
  receivedAt: number;
}

/** Seconds left in the window, or `0` when closed. Does not depend on the two clocks agreeing. */
export function maintenanceSecondsLeft(reading: MaintenanceReading | null, now: number): number {
  if (!reading?.status?.active) return 0;
  const elapsed = Math.max(0, now - reading.receivedAt) / 1000;
  return Math.max(0, Math.ceil(reading.status.remainingSeconds - elapsed));
}

// --- Import forms --------------------------------------------------------------------

export const BYO_EXTENSIONS: readonly ByoExtension[] = ['swf', 'sb3', 'tic', 'wasm'];

export const CONTENT_KIND_LABELS: Record<UsbContentKind, string> = {
  kidpack: 'Content pack',
  zim: 'Encyclopedia (ZIM)',
  swf: 'Flash game',
  sb3: 'Scratch project',
  tic: 'TIC-80 cartridge',
  wasm: 'WASM-4 cartridge',
};

export const INPUT_MODE_LABELS: Record<InputMode, string> = {
  touch: 'Touch',
  mouse: 'Mouse',
  keyboard: 'Keyboard',
};

/** True when looking for games in this folder could find some, here or one level down. */
export const mayHoldGames = (entries: readonly UsbBrowseEntry[]): boolean =>
  entries.some((entry) => entry.type === 'directory' || BYO_EXTENSIONS.some((ext) => ext === entry.contentKind));

export const parentFolder = (path: string): string => path.split('/').slice(0, -1).join('/');

export function previewShellUrl(ext: ByoExtension, { drive, path }: UsbTarget): string {
  return `/api/admin/usb/preview-shell/${ext}?${new URLSearchParams({ drive, path })}`;
}

/** Uses the server-provided previewUrl when valid, falling back to the canonical shell URL. */
export function resolvePreviewShellUrl(file: Pick<ByoFile, 'ext' | 'path' | 'previewUrl'>, drive: string): string {
  return file.previewUrl.startsWith('/api/admin/usb/preview-shell/')
    ? file.previewUrl
    : previewShellUrl(file.ext, { drive, path: file.path });
}

/** Who an import is for. Ages are text because they are typed. */
export interface AudienceDraft {
  ageTiers: AgeTier[];
  minAge: string;
  maxAge: string;
  accessLevel: AccessLevel;
}

/** 18 is the oldest age the server takes, and the oldest tier has no upper end. */
const OLDEST_AGE = 18;

/** Chooses tiers and moves the ages to match, so the two never start out disagreeing. */
export function withTiers(draft: AudienceDraft, tiers: readonly AgeTier[]): AudienceDraft {
  const ageTiers = AGE_TIERS.filter((tier) => tiers.includes(tier));
  if (ageTiers.length === 0) return { ...draft, ageTiers };
  return {
    ...draft,
    ageTiers,
    minAge: String(AGE_TIER_INFO[ageTiers[0]!].minAge),
    maxAge: String(AGE_TIER_INFO[ageTiers.at(-1)!].maxAge ?? OLDEST_AGE),
  };
}

export const defaultAudience = (): AudienceDraft =>
  withTiers({ ageTiers: [], minAge: '', maxAge: '', accessLevel: 'standard' }, [2, 3, 4]);

function parseAge(text: string): number | null {
  const age = /^\d{1,2}$/.test(text.trim()) ? Number(text) : NaN;
  return age <= OLDEST_AGE ? age : null;
}

export function audienceProblem(draft: AudienceDraft): string | null {
  if (draft.ageTiers.length === 0) return 'Choose at least one age group.';
  const min = parseAge(draft.minAge);
  const max = parseAge(draft.maxAge);
  if (min === null || max === null) return `Ages must be whole numbers from 0 to ${OLDEST_AGE}.`;
  return min > max ? 'The youngest age cannot be above the oldest age.' : null;
}

/** Call only when `audienceProblem` finds nothing. */
export const audienceRules = (draft: AudienceDraft): AudienceRules => ({
  minAge: Number(draft.minAge),
  maxAge: Number(draft.maxAge),
  ageTiers: draft.ageTiers,
  accessLevelDefault: draft.accessLevel,
});

export interface ByoDraft {
  file: ByoFile;
  selected: boolean;
  title: string;
  inputModes: InputMode[];
}

export const byoDrafts = (files: readonly ByoFile[]): ByoDraft[] =>
  files.map((file) => ({
    file,
    selected: true,
    title: file.suggestedTitle,
    inputModes: INPUT_MODES.filter((mode) => file.defaultInputModes.includes(mode)),
  }));

/** Adds or removes one mode, keeping the usual order. */
export const toggleInputMode = (modes: readonly InputMode[], mode: InputMode, on: boolean): InputMode[] =>
  INPUT_MODES.filter((each) => (each === mode ? on : modes.includes(each)));

export const selectedBytes = (drafts: readonly ByoDraft[]): number =>
  drafts.reduce((sum, { selected, file }) => sum + (selected ? file.sizeBytes : 0), 0);

export function byoProblem(
  drafts: readonly ByoDraft[],
  audience: AudienceDraft,
  freeBytes: number,
): string | null {
  const chosen = drafts.filter((draft) => draft.selected);
  if (chosen.length === 0) return 'Choose at least one game.';
  const untitled = chosen.find((draft) => draft.title.trim() === '');
  if (untitled) return `Give ${untitled.file.name} a title.`;
  const inputless = chosen.find((draft) => draft.inputModes.length === 0);
  if (inputless) return `Choose how ${inputless.title.trim()} is played: touch, mouse or keyboard.`;
  if (selectedBytes(drafts) > freeBytes) return 'These games need more space than KidNet has free.';
  return audienceProblem(audience);
}

/** Call only when `byoProblem` finds nothing. An empty genre is left for the server to choose. */
export function byoInstallBody(
  drive: string,
  drafts: readonly ByoDraft[],
  audience: AudienceDraft,
  { wing, genre }: { wing: Wing; genre: string },
): ByoInstall {
  return {
    drive,
    items: drafts
      .filter((draft) => draft.selected)
      .map(({ file, title, inputModes }) => ({
        path: file.path,
        title: title.trim(),
        wing,
        ...(genre.trim() !== '' && { genre: genre.trim() }),
        inputModes,
        ...audienceRules(audience),
      })),
  };
}

// --- Backups -------------------------------------------------------------------------

/** Matches Nginx `client_max_body_size 32m` and Fastify's `MAX_BACKUP_BYTES` (32 MiB). */
export const MAX_BACKUP_BYTES = 32 * 1024 ** 2;

const BACKUP_LISTS = [
  ['profiles', 'Children'],
  ['devices', 'Devices'],
  ['contentOverrides', 'Activity overrides'],
  ['favorites', 'Favorites'],
  ['fridgeItems', 'Family Fridge items'],
  ['gazetteArticles', 'Daily Acorn stories'],
] as const;

export const RESTORED_LABELS: ReadonlyArray<readonly [keyof BackupRestored['restored'], string]> = [
  ['profiles', 'Children'],
  ['devices', 'Devices'],
  ['overrides', 'Activity overrides'],
  ['favorites', 'Favorites'],
  ['fridgeItems', 'Family Fridge items'],
  ['gazetteArticles', 'Daily Acorn stories'],
];

export type BackupCheck = { ok: true; backup: BackupFile } | { ok: false; problem: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Catches a wrong or damaged file before anything is sent. The server verifies the checksum itself. */
export function readBackup(text: string): BackupCheck {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, problem: 'This file is not a KidNet backup, or it was cut short.' };
  }
  if (!isObject(json) || !('schemaVersion' in json) || !isObject(json.data)) {
    return { ok: false, problem: 'This file is not a KidNet backup.' };
  }
  if (json.schemaVersion !== 1) {
    return { ok: false, problem: 'This backup was made by a different version of KidNet and cannot be read here.' };
  }
  const { data } = json;
  const isComplete =
    typeof json.exportedAt === 'string' &&
    !Number.isNaN(Date.parse(json.exportedAt)) &&
    typeof json.kidnetDbSchemaVersion === 'number' &&
    typeof json.checksumSha256 === 'string' &&
    /^[0-9a-f]{64}$/i.test(json.checksumSha256) &&
    BACKUP_LISTS.every(([key]) => Array.isArray(data[key]));
  return isComplete
    ? { ok: true, backup: json as unknown as BackupFile }
    : { ok: false, problem: 'This backup is missing some of its parts.' };
}

/** What a checked backup holds, for the confirmation step. */
export const backupContents = ({ data }: BackupFile): Array<{ label: string; count: number }> =>
  BACKUP_LISTS.map(([key, label]) => ({ label, count: (data[key] as unknown[]).length }));

/** The name the server gave the download, or one with today's date. */
export function backupFileName(contentDisposition: string | null, now = new Date()): string {
  const named = /filename="?([\w.-]+\.json)"?/i.exec(contentDisposition ?? '')?.[1];
  return named ?? `kidnet-backup-${now.toISOString().slice(0, 10)}.json`;
}
