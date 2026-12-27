import {
  kidLoginSchema,
  parentLoginSchema,
  resetPasscodeSchema,
  type CaregiverSession,
  type ChildSession,
} from '@kidnet/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Caregiver } from '../auth/caregivers.js';
import { requireChild } from '../auth/guards.js';
import { hashSecret, verifySecret } from '../auth/hashing.js';
import { KID_LOCKOUT_MS, Lockout, PARENT_LOCKOUT_MS } from '../auth/lockout.js';
import type { AppContext } from '../context.js';
import { effectiveApproval } from '../db/devices.js';
import { toPublicProfile } from '../db/profiles.js';
import { ApiError } from '../errors.js';

export function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { profiles, devices, systemConfig, caregivers, audit, tracker, sessions, db } = ctx;
  const kidLockout = new Lockout(ctx.clock, KID_LOCKOUT_MS);
  const parentLockout = new Lockout(ctx.clock, PARENT_LOCKOUT_MS);

  const childSession = (profileId: string): ChildSession => {
    const profile = profiles.require(profileId);
    const live = tracker.read(profileId);
    return {
      profile: {
        ...toPublicProfile(profile),
        accessLevel: profile.accessLevel,
        enabledWings: profile.enabledWings,
      },
      accessibility: {
        dyslexiaFont: profile.dyslexiaFont,
        hideTimerDigits: profile.hideTimerDigits,
        chimesEnabled: profile.chimesEnabled,
      },
      status: live.status,
      remainingTotalSeconds: live.remainingTotalSeconds,
      wingRemaining: live.wingRemaining,
      scheduleState: live.scheduleState,
      isPaused: live.isPaused,
      isIdle: live.isIdle,
      windDown: live.windDown,
      graceEndsAt: live.graceEndsAt,
    };
  };

  const signInCaregiver = (
    request: FastifyRequest,
    reply: FastifyReply,
    caregiver: Caregiver,
  ): CaregiverSession => {
    const client = ctx.identify(request);
    parentLockout.succeed(client);
    const device = devices.touch(client);
    const { expiresAt } = sessions.signIn(
      request,
      reply,
      { role: 'caregiver', caregiverId: caregiver.id },
      device?.id ?? null,
    );
    return {
      ok: true,
      caregiver: { id: caregiver.id, displayName: caregiver.displayName },
      expiresAt,
    };
  };

  /** Applies device approval and binding, and says who may sign in and whether a PIN is needed. */
  const resolveKidLogin = (request: FastifyRequest, requestedId: string | undefined) => {
    const device = devices.touch(ctx.identify(request));
    const approval = effectiveApproval(device, systemConfig.get('unknown_device_policy'));
    if (approval === 'blocked') {
      throw new ApiError(403, 'device_blocked', 'A grown-up has blocked this device');
    }
    if (approval === 'pending') {
      throw new ApiError(403, 'device_pending', 'Waiting for a grown-up to approve this device');
    }
    const boundId = device?.boundProfileId ?? null;
    if (boundId !== null && requestedId !== undefined && requestedId !== boundId) {
      throw new ApiError(403, 'device_bound', 'This device belongs to someone else');
    }
    const profileId = boundId ?? requestedId;
    if (profileId === undefined) throw new ApiError(400, 'bad_request', 'profileId is required');
    return { device, profileId, needsPin: device?.bindingMode !== 'auto_login' };
  };

  app.post('/api/auth/kid/login', async (request, reply): Promise<ChildSession> => {
    const { profileId: requestedId, pin } = kidLoginSchema.parse(request.body ?? {});
    let login = resolveKidLogin(request, requestedId);
    if (login.needsPin) {
      if (pin === undefined) throw new ApiError(400, 'pin_required', 'Please enter your PIN');
      // Reject unknown profile IDs before recording lockout state so bogus IDs cannot evict real locks.
      const pinHash = profiles.pinHash(login.profileId);
      if (pinHash === null) {
        throw new ApiError(401, 'invalid_pin', 'That PIN is not right. Try again!');
      }
      const client = ctx.identify(request);
      kidLockout.begin(client, reply, login.profileId);
      if (!(await verifySecret(pin, pinHash))) {
        throw new ApiError(401, 'invalid_pin', 'That PIN is not right. Try again!');
      }
      kidLockout.succeed(client, login.profileId);
      // A caregiver may have blocked or rebound the device while the PIN was being checked.
      login = resolveKidLogin(request, login.profileId);
    }
    const { id } = profiles.require(login.profileId);
    sessions.signIn(request, reply, { role: 'child', profileId: id }, login.device?.id ?? null);
    return childSession(id);
  });

  app.post('/api/auth/parent/login', async (request, reply): Promise<CaregiverSession> => {
    const { passcode } = parentLoginSchema.parse(request.body);
    if (systemConfig.get('passcode_reset_required')) {
      throw new ApiError(409, 'passcode_reset_required', 'Please choose a new parent passcode');
    }
    const client = ctx.identify(request);
    const isLastTry = parentLockout.begin(client, reply);
    const caregiver = caregivers.get();
    if (!caregiver || !(await verifySecret(passcode, caregiver.passcodeHash))) {
      if (isLastTry) {
        audit.record({ action: 'parent_login_lockout', detail: { ip: client.ip, mac: client.mac } });
      }
      throw new ApiError(401, 'invalid_passcode', 'That passcode is not right');
    }
    return signInCaregiver(request, reply, caregiver);
  });

  const requireResetPending = () => {
    if (!systemConfig.get('passcode_reset_required')) {
      throw new ApiError(409, 'passcode_reset_not_required', 'No passcode reset is in progress');
    }
  };

  app.post('/api/auth/parent/reset-passcode', async (request, reply): Promise<CaregiverSession> => {
    requireResetPending();
    const passcodeHash = await hashSecret(resetPasscodeSchema.parse(request.body).passcode);
    const caregiver = db.transaction(() => {
      // Checked again, so that only the first of two simultaneous resets wins.
      requireResetPending();
      const caregiver = caregivers.get();
      if (!caregiver) {
        throw new ApiError(409, 'passcode_reset_not_required', 'No passcode reset is in progress');
      }
      caregivers.setPasscodeHash(caregiver.id, passcodeHash);
      systemConfig.set('passcode_reset_required', false);
      audit.record({ caregiverId: caregiver.id, action: 'passcode_recovered' });
      return caregiver;
    })();
    return signInCaregiver(request, reply, caregiver);
  });

  app.post('/api/auth/logout', (request, reply) => {
    const session = sessions.authenticate(request);
    if (session) sessions.revoke(session);
    sessions.clearCookie(reply);
    return { ok: true };
  });

  app.get('/api/session/me', (request): ChildSession => {
    const { profileId } = requireChild(ctx, request);
    tracker.tickAll();
    return childSession(profileId);
  });
}
