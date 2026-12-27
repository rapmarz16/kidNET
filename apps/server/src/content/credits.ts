import type { CreditEntry, CreditsResponse } from '@kidnet/shared';
import type { ContentItem, ContentPack } from './store.js';

/** What a license asks us to tell people, beyond naming the author. */
function noticeFor({ licenseSpdx, sourceUrl }: ContentItem): string | null {
  if (/^(?:A?GPL-|EUPL-)/.test(licenseSpdx)) {
    const where = sourceUrl ? `from ${sourceUrl}` : 'on request from the person who runs this KidNet';
    return `Free software under ${licenseSpdx}. The complete corresponding source code is available ${where}.`;
  }
  if (licenseSpdx.startsWith('CC-BY-NC-')) {
    return `Shared under ${licenseSpdx}. Personal, non-commercial use only.`;
  }
  if (licenseSpdx.startsWith('CC-BY-SA-')) {
    return `Shared under ${licenseSpdx}. Adaptations must credit the authors and use the same license.`;
  }
  return licenseSpdx.startsWith('CC-BY-') ? `Shared under ${licenseSpdx}.` : null;
}

/** Credits for everything switched on, each pack followed by its items. */
export function buildCredits(packs: readonly ContentPack[], items: readonly ContentItem[]): CreditsResponse {
  const entries: CreditEntry[] = [];
  for (const pack of packs) {
    const own = items.filter((item) => item.packId === pack.id && item.isEnabledGlobal);
    if (!pack.isEnabled || own.length === 0) continue;
    const licenses = [...new Set(own.map((item) => item.licenseSpdx))].sort();
    entries.push({
      id: pack.id,
      slug: pack.slug,
      title: pack.title,
      kind: 'pack',
      wing: null,
      licenseSpdx: licenses.join(' AND '),
      license: pack.license,
      attribution: pack.attribution,
      sourceUrl: null,
    });
    for (const item of own) {
      const { id, slug, title, wing, licenseSpdx, license, sourceUrl } = item;
      const attribution = [item.attribution, noticeFor(item)].filter(Boolean).join(' — ') || null;
      entries.push({ id, slug, title, kind: 'item', wing, licenseSpdx, license, attribution, sourceUrl });
    }
  }
  return { entries };
}
