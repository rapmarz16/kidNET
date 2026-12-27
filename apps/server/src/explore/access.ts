import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requirePermitted, requireTime } from '../proxy/gate.js';

/** Slugs of the `explore-starter` items that these APIs belong to. */
export const FRIDGE_ITEM_SLUG = 'family-fridge';
export const GAZETTE_ITEM_SLUG = 'daily-acorn';

/**
 * Throws 403 unless the child may use this part of the Explore Wing now. A parent who blocks the
 * item also closes its API. Without the pack installed, the wing's own switch still counts.
 */
export function requireExplore(ctx: AppContext, profileId: string, itemSlug: string): void {
  requireTime(ctx, profileId, 'explore');
  if (!ctx.profiles.require(profileId).enabledWings.includes('explore')) {
    throw new ApiError(403, 'wing_disabled', 'This wing is closed for you right now');
  }
  const item = ctx.content.findBySlug(itemSlug);
  if (item) requirePermitted(ctx, profileId, item.id);
}
