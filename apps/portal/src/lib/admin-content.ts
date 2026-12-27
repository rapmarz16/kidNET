import {
  ACCESS_LEVELS,
  INPUT_MODES,
  ITEM_TYPES,
  WINGS,
  type AccessLevel,
  type AdminContentResponse,
  type InputMode,
  type ItemType,
  type OverrideDecision,
  type Wing,
} from '@kidnet/shared';

export interface AdminContentItem {
  id: string;
  title: string;
  pack: string;
  wing: Wing;
  itemType: ItemType | null;
  genre: string | null;
  inputModes: InputMode[];
  licenseSpdx: string;
  minAge: number;
  maxAge: number;
  accessLevelDefault: AccessLevel;
  isEnabledGlobal: boolean;
}

export interface AdminContent {
  items: AdminContentItem[];
  /** Decision by `overrideKey(profileId, contentId)`. */
  overrides: Map<string, OverrideDecision>;
}

export const overrideKey = (profileId: string, contentId: string): string => `${profileId}|${contentId}`;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const age = (value: unknown, fallback: number) => (typeof value === 'number' ? value : fallback);

function oneOf<T extends string>(options: readonly T[], value: unknown): T | null {
  return options.find((option) => option === value) ?? null;
}

/**
 * Normalizes `GET /api/admin/content` (`AdminContentResponse`) into flat items and a quick
 * override lookup map for the parent Content Library tab.
 */
export function readAdminContent(raw: AdminContentResponse | unknown): AdminContent {
  const body = isObject(raw) ? raw : {};
  const packTitles = new Map(
    list(body.packs).map((pack) => [text(pack.id), text(pack.title) ?? text(pack.slug)] as const),
  );
  const overrides: AdminContent['overrides'] = new Map();
  const addOverride = (override: Json, fallbackContentId?: string) => {
    const profileId = text(override.profileId);
    const contentId = text(override.contentId) ?? fallbackContentId;
    const decision = oneOf(['allow', 'block'] as const, override.decision);
    if (profileId && contentId && decision) overrides.set(overrideKey(profileId, contentId), decision);
  };
  list(body.overrides).forEach((override) => addOverride(override));

  const items = list(Array.isArray(raw) ? raw : body.items).flatMap((item): AdminContentItem[] => {
    const id = text(item.id);
    const wing = oneOf(WINGS, item.wing);
    if (!id || !wing) return [];
    list(item.overrides).forEach((override) => addOverride(override, id));
    const packId = text(item.packId);
    return [
      {
        id,
        wing,
        title: text(item.title) ?? id,
        pack: text(item.packTitle) ?? packTitles.get(packId) ?? packId ?? 'Unknown pack',
        itemType: oneOf(ITEM_TYPES, item.itemType),
        genre: text(item.genre),
        inputModes: INPUT_MODES.filter((mode) => Array.isArray(item.inputModes) && item.inputModes.includes(mode)),
        licenseSpdx: text(item.licenseSpdx) ?? 'Unknown',
        minAge: age(item.minAge, 0),
        maxAge: age(item.maxAge, 18),
        accessLevelDefault: oneOf(ACCESS_LEVELS, item.accessLevelDefault) ?? 'standard',
        isEnabledGlobal: item.isEnabledGlobal !== false,
      },
    ];
  });
  return { items, overrides };
}
