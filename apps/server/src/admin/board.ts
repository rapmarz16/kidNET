import type { FamilyBoard } from '@kidnet/shared';
import type { AppContext } from '../context.js';
import { toPublicProfile } from '../db/profiles.js';

export function buildFamilyBoard(ctx: AppContext): FamilyBoard {
  return {
    children: ctx.profiles
      .list()
      .map((profile) => ({ profile: toPublicProfile(profile), ...ctx.tracker.read(profile.id) })),
    system: {
      clockIso: ctx.clock.snapshot().clockIso,
      timezone: ctx.systemConfig.get('timezone'),
      uptimeSeconds: Math.floor(process.uptime()),
    },
  };
}
