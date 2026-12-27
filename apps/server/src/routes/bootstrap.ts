import {
  setupCompleteSchema,
  type Bootstrap,
  type NewProfile,
  type SetupResult,
} from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { syncClock } from '../admin/clock-sync.js';
import { hashSecret } from '../auth/hashing.js';
import type { AppContext } from '../context.js';
import { effectiveApproval } from '../db/devices.js';
import { toPublicProfile } from '../db/profiles.js';
import { ApiError } from '../errors.js';

export function registerBootstrapRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { profiles, devices, systemConfig, caregivers, audit, tracker, sessions, db } = ctx;

  app.get('/api/bootstrap', (request): Bootstrap => {
    const device = devices.touch(ctx.identify(request));
    const policy = systemConfig.get('unknown_device_policy');
    const approvalStatus = effectiveApproval(device, policy);
    const mayRead = approvalStatus === 'approved';
    const bound = device?.boundProfileId ? profiles.find(device.boundProfileId) : null;
    const visible = !mayRead ? [] : bound ? [bound] : profiles.list();
    return {
      setupCompleted: systemConfig.get('setup_completed'),
      passcodeResetRequired: systemConfig.get('passcode_reset_required'),
      device: device && {
        id: device.id,
        nickname: device.nickname,
        approvalStatus,
        bindingMode: device.bindingMode,
      },
      boundProfile: mayRead && bound ? toPublicProfile(bound) : null,
      profilesPublic: visible.map(toPublicProfile),
      unknownDevicePolicy: policy,
      pairingCode: approvalStatus === 'pending' ? (device?.pairingCode ?? null) : null,
      timezone: systemConfig.get('timezone'),
    };
  });

  const requireNotSetUp = () => {
    if (systemConfig.get('setup_completed')) {
      throw new ApiError(409, 'setup_already_completed', 'KidNet is already set up');
    }
  };

  let setupLock: Promise<void> = Promise.resolve();
  const withSetupLock = async <T>(work: () => Promise<T>): Promise<T> => {
    const previous = setupLock;
    let release!: () => void;
    setupLock = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await work();
    } finally {
      release();
    }
  };

  app.post('/api/setup/complete', async (request, reply): Promise<SetupResult> => {
    requireNotSetUp();
    const input = setupCompleteSchema.parse(request.body);
    // Hashing is asynchronous, so it cannot happen inside the transaction.
    const passcodeHash = await hashSecret(input.passcode);
    const newProfiles: Array<{ profile: NewProfile; pinHash: string }> = [];
    for (const profile of input.profiles) {
      newProfiles.push({ profile, pinHash: await hashSecret(profile.pin) });
    }

    const { caregiver, created, clockApplied } = await withSetupLock(async () => {
      // Checked inside the lock before mutating the wall clock, so a losing concurrent request
      // returns 409 without touching system time.
      requireNotSetUp();
      const clockApplied = input.isoTime !== undefined && (await syncClock(ctx, input.isoTime));
      const { caregiver, created } = db.transaction(() => {
        requireNotSetUp();
        const caregiver = caregivers.create(input.caregiverName, passcodeHash);
        systemConfig.set('ssid', input.ssid);
        systemConfig.set('timezone', input.timezone);
        const created = newProfiles.map(({ profile, pinHash }) => profiles.create(profile, pinHash));
        systemConfig.set('setup_completed', true);
        audit.record({
          caregiverId: caregiver.id,
          action: 'setup_completed',
          detail: { timezone: input.timezone, profiles: created.length, clockApplied },
        });
        return { caregiver, created };
      })();
      return { caregiver, created, clockApplied };
    });
    tracker.tickAll();

    const device = devices.touch(ctx.identify(request));
    const session = sessions.signIn(
      request,
      reply,
      { role: 'caregiver', caregiverId: caregiver.id },
      device?.id ?? null,
    );
    return {
      ok: true,
      caregiver: { id: caregiver.id, displayName: caregiver.displayName },
      expiresAt: session.expiresAt,
      profiles: created.map(toPublicProfile),
      clockApplied,
    };
  });
}
