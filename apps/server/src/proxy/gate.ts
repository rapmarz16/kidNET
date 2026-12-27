import type { PolicyReason, Wing } from '@kidnet/shared';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';

const POLICY_MESSAGES: Readonly<Partial<Record<PolicyReason, string>>> = {
  global_disabled: 'This is not available on KidNet',
  child_blocked: 'Ask a grown-up if you would like to open this',
  wing_disabled: 'This wing is closed for you right now',
  not_in_guided: 'This is not in your collection yet',
  age_gated: 'This is for when you are a little older',
};

const TIME_MESSAGES = {
  paused: 'KidNet is paused. Ask a grown-up when it starts again',
  locked_schedule: 'KidNet is asleep right now',
  locked_quota: 'Your time is up for now',
} as const;

/**
 * Throws 403 unless the child may use this wing now. The wing's own cap matters, not only the
 * session status, because that describes the wing the child was last seen in.
 */
export function requireTime(ctx: AppContext, profileId: string, wing: Wing): void {
  const denied = (code: keyof typeof TIME_MESSAGES) => new ApiError(403, code, TIME_MESSAGES[code]);
  const live = ctx.tracker.read(profileId);
  if (live.isPaused) throw denied('paused');
  if (!live.scheduleState.isOpen) throw denied('locked_schedule');

  const isExempt = ctx.profiles.require(profileId).wingQuotas[wing]?.exemptFromTotal ?? false;
  const totalLeft = isExempt ? null : live.remainingTotalSeconds;
  if (totalLeft !== 0 && live.wingRemaining[wing] !== 0) return;
  // The two extra minutes exist to save a creation, so they open nothing else.
  if (wing === 'create' && live.windDown === 'grace_2m') return;
  throw denied('locked_quota');
}

/** Throws 403 with the policy engine's reason unless the child may open this item. */
export function requirePermitted(ctx: AppContext, profileId: string, contentId: string): void {
  const { allowed, reason } = ctx.policy.evaluate(profileId, contentId);
  if (!allowed) throw new ApiError(403, reason, POLICY_MESSAGES[reason] ?? 'This is not available');
}
