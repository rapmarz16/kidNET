import {
  BYO_LICENSE,
  PERSONAL_NON_COMMERCIAL_LICENSES,
  isAllowedSpdx,
  type KidpackManifest,
} from '@kidnet/shared';
import type { Issue } from './issues.js';

export interface LicenseOptions {
  /** Accept non-commercial licenses, for personal builds that are never shared (docs/04 §3.2). */
  allowPersonalNc?: boolean;
}

/** Why a license may not be packed, or `null` when it may. */
export function checkLicense(
  licenseSpdx: unknown,
  { allowPersonalNc = false }: LicenseOptions = {},
): Pick<Issue, 'code' | 'message'> | null {
  if (typeof licenseSpdx !== 'string' || licenseSpdx.trim() === '') {
    return { code: 'license-missing', message: 'licenseSpdx is missing' };
  }
  if (isAllowedSpdx(licenseSpdx) || licenseSpdx === BYO_LICENSE) return null;
  if ((PERSONAL_NON_COMMERCIAL_LICENSES as readonly string[]).includes(licenseSpdx)) {
    if (allowPersonalNc) return null;
    return {
      code: 'license-not-allowed',
      message: `${licenseSpdx} is non-commercial; use --allow-personal-nc for a build you will never share`,
    };
  }
  return { code: 'license-not-allowed', message: `${licenseSpdx} is not on the SPDX allowlist` };
}

export interface CreditNotice {
  slug: string;
  title: string;
  licenseSpdx: string;
  license: string;
  attribution: string;
  sourceUrl: string | null;
  /** What the license asks us to tell people. */
  notice: string;
  /** The license requires offering the corresponding source code. */
  sourceOffer: boolean;
}

export const NEEDS_SOURCE_OFFER = /^(?:A?GPL-|EUPL-)/;

function noticeFor(licenseSpdx: string, sourceUrl: string | null): string {
  const source = sourceUrl ?? 'the source reference supplied with this pack';
  if (NEEDS_SOURCE_OFFER.test(licenseSpdx)) {
    return `Free software under ${licenseSpdx}. The complete corresponding source code is available from ${source}.`;
  }
  if (licenseSpdx.startsWith('CC-BY-NC-')) {
    return `Shared under ${licenseSpdx}. Personal, non-commercial use only; do not redistribute this pack.`;
  }
  if (licenseSpdx.startsWith('CC-BY-SA-')) {
    return `Shared under ${licenseSpdx}. Adaptations must credit the authors and use the same license.`;
  }
  if (licenseSpdx.startsWith('CC-BY-')) return `Shared under ${licenseSpdx}. Credit the authors when sharing.`;
  if (licenseSpdx === BYO_LICENSE) return 'Supplied by this household. Not redistributed.';
  return `Used under ${licenseSpdx}.`;
}

/** The pack's `CREDITS.json`: attribution and source offers in a form that travels with the files. */
export function buildCredits(manifest: KidpackManifest): CreditNotice[] {
  return manifest.items.map((item) => {
    const sourceUrl = item.sourceUrl ?? null;
    return {
      slug: item.slug,
      title: item.title,
      licenseSpdx: item.licenseSpdx,
      license: item.license,
      attribution: item.attribution,
      sourceUrl,
      notice: noticeFor(item.licenseSpdx, sourceUrl),
      sourceOffer: NEEDS_SOURCE_OFFER.test(item.licenseSpdx),
    };
  });
}
