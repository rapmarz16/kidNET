import {
  auditQuerySchema,
  bedtimeOverrideSchema,
  bonusTimeSchema,
  clockSyncSchema,
  createProfileSchema,
  devicePolicySchema,
  idSchema,
  overrideKeySchema,
  setOverrideSchema,
  updateDeviceSchema,
  updateProfileSchema,
  type AuditPage,
  type ChildProfile,
  type ClockSyncResult,
  type Device,
  type DeviceList,
  type FamilyBoard,
  type ProfileList,
} from '@kidnet/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireCaregiver, type CaregiverAuth } from '../auth/guards.js';
import { hashSecret } from '../auth/hashing.js';
import { registerContentAdminRoutes } from '../content/admin-routes.js';
import type { AppContext } from '../context.js';
import type { AuditEvent } from '../db/audit.js';
import { effectiveApproval } from '../db/devices.js';
import { ApiError } from '../errors.js';
import { buildFamilyBoard } from './board.js';
import { syncClock } from './clock-sync.js';

const paramsSchema = z.object({ id: idSchema });

/** Caregiver-only routes. The guard runs before any body is parsed. */
export function registerAdminRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { profiles, devices, tracker, sessions, systemConfig, audit, db } = ctx;
  const callers = new WeakMap<FastifyRequest, CaregiverAuth>();

  const record = (request: FastifyRequest, event: Omit<AuditEvent, 'caregiverId'>) =>
    audit.record({ ...event, caregiverId: callers.get(request)!.caregiverId });
  const profileOf = (request: FastifyRequest): ChildProfile =>
    profiles.require(paramsSchema.parse(request.params).id);

  void app.register(async (admin) => {
    admin.addHook('onRequest', async (request) => {
      callers.set(request, requireCaregiver(ctx, request));
    });

    admin.get('/overview', (): FamilyBoard => {
      tracker.tickAll();
      return buildFamilyBoard(ctx);
    });

    // --- Child profiles ------------------------------------------------------

    admin.get('/profiles', (): ProfileList => ({ profiles: profiles.list() }));

    admin.post('/profiles', async (request, reply) => {
      const input = createProfileSchema.parse(request.body);
      const profile = profiles.create(input, await hashSecret(input.pin));
      record(request, { action: 'profile_created', target: ['profile', profile.id] });
      tracker.change(profile.id, () => {});
      return reply.code(201).send(profile);
    });

    admin.put('/profiles/:id', async (request): Promise<ChildProfile> => {
      const { id } = profileOf(request);
      const changes = updateProfileSchema.parse(request.body);
      const pinHash = changes.pin === undefined ? undefined : await hashSecret(changes.pin);
      tracker.change(id, () => profiles.update(id, changes, pinHash));
      // Field names only, because the values include the PIN.
      record(request, {
        action: 'profile_updated',
        target: ['profile', id],
        detail: { fields: Object.keys(changes) },
      });
      return profiles.require(id);
    });

    admin.delete('/profiles/:id', (request) => {
      const { id } = profileOf(request);
      sessions.revokeWhere((session) => session.role === 'child' && session.profileId === id);
      profiles.archive(id);
      tracker.forget(id);
      record(request, { action: 'profile_archived', target: ['profile', id] });
      return { ok: true };
    });

    const setPaused = (id: string, paused: boolean) =>
      tracker.change(id, () => profiles.setPaused(id, paused));

    for (const [path, paused] of [
      ['pause', true],
      ['resume', false],
    ] as const) {
      admin.post(`/profiles/:id/${path}`, (request) => {
        const { id } = profileOf(request);
        setPaused(id, paused);
        record(request, { action: `profile_${path}d`, target: ['profile', id] });
        return tracker.read(id);
      });
    }

    admin.post('/pause-all', (request): FamilyBoard => {
      for (const { id } of profiles.list()) setPaused(id, true);
      record(request, { action: 'all_paused' });
      return buildFamilyBoard(ctx);
    });

    admin.post('/profiles/:id/bonus', (request) => {
      const { id } = profileOf(request);
      const { minutes } = bonusTimeSchema.parse(request.body);
      tracker.addBonus(id, minutes);
      record(request, { action: 'bonus_granted', target: ['profile', id], detail: { minutes } });
      return tracker.read(id);
    });

    admin.post('/profiles/:id/bedtime-override', (request) => {
      const { id } = profileOf(request);
      const { untilIso } = bedtimeOverrideSchema.parse(request.body);
      const until = untilIso === null ? null : new Date(untilIso);
      if (until && until.getTime() <= ctx.clock.now()) {
        throw new ApiError(400, 'bad_request', 'untilIso must be in the future');
      }
      const stored = until?.toISOString() ?? null;
      tracker.change(id, () => profiles.setBedtimeOverride(id, stored));
      record(request, {
        action: 'bedtime_override',
        target: ['profile', id],
        detail: { untilIso: stored },
      });
      return tracker.read(id);
    });

    // --- Devices ---------------------------------------------------------------

    const deviceList = (): DeviceList => ({
      devices: devices.list(),
      unknownDevicePolicy: systemConfig.get('unknown_device_policy'),
    });

    /** Ends child sessions on devices that could no longer sign in under the current policy. */
    const signOutUnapproved = () => {
      const policy = systemConfig.get('unknown_device_policy');
      sessions.revokeWhere((session) => {
        if (session.role !== 'child') return false;
        const device = session.deviceId === null ? null : devices.require(session.deviceId);
        return effectiveApproval(device, policy) !== 'approved';
      });
    };

    admin.get('/devices', deviceList);

    admin.patch('/devices', (request): Device => {
      const changes = updateDeviceSchema.parse(request.body);
      const current = devices.require(changes.id);
      const binding = resolveBinding(current, changes);
      if (binding.boundProfileId !== null) profiles.require(binding.boundProfileId);
      const approvalStatus = changes.approvalStatus ?? current.approvalStatus;
      const device = devices.update(current.id, {
        ...binding,
        nickname: changes.nickname === undefined ? current.nickname : changes.nickname,
        approvalStatus,
        pairingCode: approvalStatus === 'pending' ? current.pairingCode : null,
      });

      // Never the caller's own session, so a parent cannot lock themselves out mid-click.
      const caller = callers.get(request)!;
      sessions.revokeWhere((session) => {
        if (session.deviceId !== device.id || session.id === caller.id) return false;
        if (device.approvalStatus === 'blocked') return true;
        return (
          session.role === 'child' &&
          device.boundProfileId !== null &&
          session.profileId !== device.boundProfileId
        );
      });
      signOutUnapproved();
      record(request, { action: 'device_updated', target: ['device', device.id], detail: changes });
      return device;
    });

    admin.patch('/devices/policy', (request): DeviceList => {
      const { unknownDevicePolicy } = devicePolicySchema.parse(request.body);
      systemConfig.set('unknown_device_policy', unknownDevicePolicy);
      signOutUnapproved();
      record(request, { action: 'device_policy_changed', detail: { unknownDevicePolicy } });
      return deviceList();
    });

    registerContentAdminRoutes(admin, ctx, record);

    // --- Per-child content overrides -------------------------------------------

    admin.put('/overrides', (request) => {
      const { profileId, contentId, decision, note = null } = setOverrideSchema.parse(request.body);
      profiles.require(profileId);
      if (!db.prepare('SELECT 1 FROM content_items WHERE id = ?').get(contentId)) {
        throw new ApiError(404, 'content_not_found', 'No such content item');
      }
      db.prepare(
        `INSERT INTO profile_content_overrides VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (profile_id, content_id) DO UPDATE SET
           decision = excluded.decision, note = excluded.note, updated_at = excluded.updated_at`,
      ).run(profileId, contentId, decision, note, new Date(ctx.clock.now()).toISOString());
      record(request, {
        action: 'override_set',
        target: ['content', contentId],
        detail: { profileId, decision },
      });
      tracker.change(profileId, () => {});
      return { profileId, contentId, decision, note };
    });

    /** Takes `profileId` and `contentId` from the query string or a JSON body. */
    admin.delete('/overrides', (request) => {
      const { profileId, contentId } = overrideKeySchema.parse(request.body ?? request.query);
      const { changes } = db
        .prepare('DELETE FROM profile_content_overrides WHERE profile_id = ? AND content_id = ?')
        .run(profileId, contentId);
      if (changes === 0) throw new ApiError(404, 'override_not_found', 'No such override');
      record(request, {
        action: 'override_removed',
        target: ['content', contentId],
        detail: { profileId },
      });
      tracker.change(profileId, () => {});
      return { ok: true };
    });

    // --- System ------------------------------------------------------------------

    admin.post('/system/clock', async (request): Promise<ClockSyncResult> => {
      const { isoTime, timezone } = clockSyncSchema.parse(request.body);
      const previousIso = ctx.clock.snapshot().clockIso;
      const applied = await syncClock(ctx, isoTime);
      systemConfig.set('timezone', timezone);
      tracker.tickAll(true);
      record(request, { action: 'clock_sync', detail: { previousIso, isoTime, timezone, applied } });
      return { clock: ctx.clock.snapshot(), timezone, applied };
    });

    admin.get('/audit', (request): AuditPage => {
      const { limit, before } = auditQuerySchema.parse(request.query);
      return audit.page(limit, before);
    });
  }, { prefix: '/api/admin' });
}

/** Keeps `boundProfileId` and `bindingMode` consistent: both set, or neither. */
function resolveBinding(
  current: Device,
  changes: z.output<typeof updateDeviceSchema>,
): Pick<Device, 'boundProfileId' | 'bindingMode'> {
  const unbound = { boundProfileId: null, bindingMode: 'none' } as const;
  if (changes.boundProfileId && changes.bindingMode === 'none') {
    throw new ApiError(400, 'bad_request', 'Choose auto_login or pin_locked to bind a child');
  }
  if (changes.boundProfileId === null || changes.bindingMode === 'none') {
    if (changes.bindingMode !== undefined && changes.bindingMode !== 'none') {
      throw new ApiError(400, 'bad_request', `${changes.bindingMode} needs a child to bind`);
    }
    return unbound;
  }
  const boundProfileId = changes.boundProfileId ?? current.boundProfileId;
  const bindingMode = changes.bindingMode ?? current.bindingMode;
  if (boundProfileId === null && bindingMode === 'none') return unbound;
  if (boundProfileId === null || bindingMode === 'none') {
    throw new ApiError(400, 'bad_request', 'Binding needs both a child and auto_login or pin_locked');
  }
  return { boundProfileId, bindingMode };
}
